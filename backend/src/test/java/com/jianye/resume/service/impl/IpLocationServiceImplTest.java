package com.jianye.resume.service.impl;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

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
        assertEquals("北京市", IpLocationServiceImpl.parse("中国|北京市|北京市|电信|CN").displayName());
        assertEquals("四川省", IpLocationServiceImpl.parse("中国|四川省|0|移动|CN").displayName());
        assertEquals("中国", IpLocationServiceImpl.parse("中国|0|0|0|CN").displayName());
        assertEquals("Japan · Tokyo", IpLocationServiceImpl.parse("Japan|Tokyo|Tokyo|0|JP").displayName());
        assertEquals("未知", IpLocationServiceImpl.parse("0|0|0|0|0").displayName());
        assertEquals("未知", IpLocationServiceImpl.parse("Reserved|Reserved|Reserved|0|0").displayName());
        assertEquals("未知", IpLocationServiceImpl.parse("invalid").displayName());
        assertEquals("未知", IpLocationServiceImpl.parse(null).displayName());
    }

    @Test
    @DisplayName("按城市字段识别同省异地，缺少城市或仅运营商变化时不提醒")
    void comparesCityFieldsInsteadOfDisplayText() {
        var shenzhen = IpLocationServiceImpl.parse("中国|广东省|深圳市|电信|CN");
        var province = IpLocationServiceImpl.parse("中国|广东省|0|电信|CN");
        assertTrue(shenzhen.isDifferentCity(IpLocationServiceImpl.parse("中国|广东省|广州市|电信|CN")));
        assertFalse(shenzhen.isDifferentCity(IpLocationServiceImpl.parse("中国|广东省|深圳市|联通|CN")));
        assertFalse(shenzhen.isDifferentCity(province));
        assertFalse(province.isDifferentCity(shenzhen));
        assertFalse(shenzhen.isDifferentCity(IpLocationServiceImpl.parse("中国|四川省|Unknown|移动|CN")));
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
