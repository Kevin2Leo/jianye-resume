package com.jianye.resume.service.impl;

import java.io.IOException;
import java.net.InetAddress;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import java.util.zip.GZIPInputStream;

import com.jianye.resume.service.IpLocationService;
import io.netty.util.NetUtil;
import jakarta.annotation.PreDestroy;
import org.lionsoul.ip2region.service.Config;
import org.lionsoul.ip2region.service.InvalidConfigException;
import org.lionsoul.ip2region.service.Ip2Region;
import org.lionsoul.ip2region.xdb.InetAddressException;
import org.lionsoul.ip2region.xdb.XdbException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;

/**
 * 共享只读的 IPv4 和 IPv6 离线库。归属地仅描述网络出口，不用于判断用户身份。
 *
 * @author Kevin2Leo
 * @since 2026-12-29
 */
@Service
public class IpLocationServiceImpl implements IpLocationService {

    private static final Logger LOGGER = LoggerFactory.getLogger(IpLocationServiceImpl.class);
    private static final Location UNKNOWN = new Location("未知", "", "", "");
    private static final Location LOOPBACK = new Location("本机", "", "", "");
    private static final Location PRIVATE_NETWORK = new Location("内网", "", "", "");
    private static final int CACHE_SLICE_BYTES = 1024 * 1024;

    private final Ip2Region database;

    /**
     * 从应用资源加载地址库，兼容开发目录和可执行 JAR。
     *
     * @param ipv4 压缩的 IPv4 地址库
     * @param ipv6 压缩的 IPv6 地址库
     */
    public IpLocationServiceImpl(@Value("classpath:ip2region/ip2region_v4.xdb.gz") Resource ipv4,
                                 @Value("classpath:ip2region/ip2region_v6.xdb.gz") Resource ipv6) {
        database = open(ipv4, ipv6);
    }

    /** {@inheritDoc} */
    @Override
    public Location resolve(String ip) {
        // 只解析地址字面量，避免异常历史数据触发 DNS 查询。
        try {
            byte[] bytes = ip == null ? null : NetUtil.createByteArrayFromIpAddressString(ip);
            if (bytes == null) {
                return UNKNOWN;
            }
            // getByAddress 同时将 IPv4 映射的 IPv6 地址还原为 IPv4。
            InetAddress address = InetAddress.getByAddress(bytes);
            if (address.isLoopbackAddress()) {
                return LOOPBACK;
            }
            if (address.isSiteLocalAddress() || address.isLinkLocalAddress() || isPrivateRange(address.getAddress())) {
                return PRIVATE_NETWORK;
            }
            if (database == null || address.isAnyLocalAddress() || address.isMulticastAddress()) {
                return UNKNOWN;
            }
            return parse(database.search(address.getAddress()));
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return UNKNOWN;
        } catch (IOException | InetAddressException | RuntimeException ex) {
            // 归属地异常不能影响登录和设备管理，不记录原始地址。
            LOGGER.warn("离线 IP 归属地查询失败，异常类型为 {}", ex.getClass().getSimpleName());
            return UNKNOWN;
        }
    }

    /** IPv6 唯一本地地址 fc00::/7 和运营商共享地址 100.64.0.0/10 均无法定位到公网城市。 */
    private static boolean isPrivateRange(byte[] bytes) {
        return bytes.length == 16 ? (bytes[0] & 0xfe) == 0xfc
                : bytes[0] == 100 && (bytes[1] & 0xc0) == 0x40;
    }

    /** 当前库的字段顺序为国家、省、市、运营商和国家代码。直辖市去重，缺失的层级不补猜。 */
    static Location parse(String region) {
        if (region == null || region.isBlank()) {
            return UNKNOWN;
        }
        String[] fields = region.split("\\|", -1);
        if (fields.length != 5 || "Reserved".equals(fields[0])) {
            return UNKNOWN;
        }
        String country = normalize(fields[0]);
        String province = normalize(fields[1]);
        String city = normalize(fields[2]);
        String area = Stream.of(province, city).filter(name -> !name.isEmpty())
                .distinct().collect(Collectors.joining(" · "));
        if (area.isEmpty()) {
            return country.isEmpty() ? UNKNOWN : new Location(country, country, "", "");
        }
        String displayName = "CN".equals(fields[4]) || country.isEmpty() ? area : country + " · " + area;
        return new Location(displayName, country, province, city);
    }

    private static String normalize(String name) {
        String value = name.strip();
        return "0".equals(value) || "Unknown".equalsIgnoreCase(value) || "Reserved".equalsIgnoreCase(value)
                ? "" : value;
    }

    /** 两个地址库分别加载，单个文件缺失或损坏不影响另一种地址。 */
    private static Config load(Resource resource, boolean ipv4) {
        try (var source = resource.getInputStream(); var data = new GZIPInputStream(source)) {
            var builder = Config.custom().setCachePolicy(Config.BufferCache)
                    .setCacheSliceBytes(CACHE_SLICE_BYTES).setXdbInputStream(data);
            return ipv4 ? builder.asV4() : builder.asV6();
        } catch (IOException | XdbException | InvalidConfigException | RuntimeException ex) {
            LOGGER.warn("无法加载 {} 归属地库，相关公网地址将显示为未知", ipv4 ? "IPv4" : "IPv6", ex);
            return null;
        }
    }

    private static Ip2Region open(Resource ipv4, Resource ipv6) {
        try {
            return Ip2Region.create(load(ipv4, true), load(ipv6, false));
        } catch (IOException ex) {
            LOGGER.warn("无法初始化离线 IP 归属地服务，公网地址将显示为未知", ex);
            return null;
        }
    }

    /** 应用关闭时释放共享查询服务。 */
    @PreDestroy
    void close() throws InterruptedException {
        if (database != null) {
            database.close();
        }
    }
}
