package com.jianye.resume.service.impl;

import java.util.Locale;

/**
 * 根据常见客户端标识生成可读的设备名称。只返回已知标签，不将原始请求头写入数据库。
 * 设备信息由客户端声明，仅用于展示，不作为身份凭证。
 *
 * @author Kevin2Leo
 * @since 2026-12-25
 */
final class LoginDevice {

    private LoginDevice() {
    }

    /**
     * 将客户端标识转换为系统与浏览器名称。
     *
     * @param userAgent 登录请求的 User-Agent，允许为空
     * @return 降级后的可读设备描述
     */
    static String describe(String userAgent) {
        String agent = userAgent == null ? "" : userAgent.toLowerCase(Locale.ROOT);
        String system = systemName(agent);
        String browser = browserName(agent);
        if (system.isEmpty()) {
            return browser.isEmpty() ? "未知设备" : browser;
        }
        return browser.isEmpty() ? system : system + " · " + browser;
    }

    /** 移动设备标识可能同时包含 Mac OS 或 Linux，优先判断移动设备。 */
    private static String systemName(String agent) {
        if (agent.contains("ipad") || (agent.contains("macintosh") && agent.contains("mobile/"))) {
            return "iPad";
        }
        if (agent.contains("iphone") || agent.contains("ipod")) {
            return "iOS";
        }
        if (agent.contains("android")) {
            return "Android";
        }
        if (agent.contains("windows")) {
            return "Windows";
        }
        if (agent.contains("macintosh") || agent.contains("mac os x")) {
            return "macOS";
        }
        if (agent.contains("cros ")) {
            return "ChromeOS";
        }
        return agent.contains("linux") ? "Linux" : "";
    }

    /** 内嵌浏览器及 Chromium 衍生浏览器也可能携带 Chrome 和 Safari 标识。 */
    private static String browserName(String agent) {
        if (agent.contains("micromessenger/")) {
            return "微信";
        }
        if (agent.contains("edg/") || agent.contains("edga/") || agent.contains("edgios/")
                || agent.contains("edge/")) {
            return "Edge";
        }
        if (agent.contains("firefox/") || agent.contains("fxios/")) {
            return "Firefox";
        }
        if (agent.contains("opr/") || agent.contains("opera/")) {
            return "Opera";
        }
        if (agent.contains("samsungbrowser/")) {
            return "三星浏览器";
        }
        if (agent.contains("chrome/") || agent.contains("crios/")) {
            return "Chrome";
        }
        return agent.contains("safari/") && agent.contains("version/") ? "Safari" : "";
    }
}
