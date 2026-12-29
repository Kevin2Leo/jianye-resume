package com.jianye.resume.service.impl;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;

import static org.junit.jupiter.api.Assertions.assertEquals;

/**
 * 验证归属地显示规则及单个离线库故障时的降级行为。
 *
 * @author Kevin2Leo
 * @since 2026-12-29
 */
class IpLocationServiceImplTest {

    @Test
    @DisplayName("直辖市只显示一次，缺少城市时保留可用层级，不展示运营商和占位符")
    void formatsAvailableLocationFields() {
        assertEquals("北京市", IpLocationServiceImpl.format("中国|北京市|北京市|电信|CN"));
        assertEquals("四川省", IpLocationServiceImpl.format("中国|四川省|0|移动|CN"));
        assertEquals("中国", IpLocationServiceImpl.format("中国|0|0|0|CN"));
        assertEquals("Japan · Tokyo", IpLocationServiceImpl.format("Japan|Tokyo|Tokyo|0|JP"));
        assertEquals("未知", IpLocationServiceImpl.format("0|0|0|0|0"));
        assertEquals("未知", IpLocationServiceImpl.format("Reserved|Reserved|Reserved|0|0"));
        assertEquals("未知", IpLocationServiceImpl.format("invalid"));
        assertEquals("未知", IpLocationServiceImpl.format(null));
    }

    @Test
    @DisplayName("IPv6 库损坏时仍能解析 IPv4、回环、内网和共享地址，异常输入不当作主机名")
    void handlesLocalAddressesAndUnavailableDatabase() throws InterruptedException {
        var service = new IpLocationServiceImpl(new ClassPathResource("ip2region/ip2region_v4.xdb.gz"),
                new ByteArrayResource(new byte[0]));
        try {
            assertEquals("广东省 · 深圳市", service.locate("113.92.157.29"));
            assertEquals("浙江省 · 杭州市", service.locate("::ffff:223.5.5.5"));
            assertEquals("北京市", service.locate("180.76.76.76"));
            assertEquals("未知", service.locate("2400:3200::1"));
            assertEquals("本机", service.locate("::1"));
            assertEquals("本机", service.locate("::ffff:127.0.0.1"));
            assertEquals("内网", service.locate("192.168.1.12"));
            assertEquals("内网", service.locate("100.64.0.1"));
            assertEquals("内网", service.locate("fd00::123"));
            assertEquals("内网", service.locate("fe80::42%1"));
            assertEquals("未知", service.locate("0.0.0.0"));
            assertEquals("未知", service.locate("localhost"));
            assertEquals("未知", service.locate(null));
        } finally {
            service.close();
        }
    }
}
