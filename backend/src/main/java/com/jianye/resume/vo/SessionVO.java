package com.jianye.resume.vo;

/**
 * 浏览器会话信息，匿名访问时也返回防跨站请求令牌。
 *
 * @param user 已登录用户，匿名时为空
 * @param csrfToken 当前会话的防跨站请求令牌
 * @param legacyCount 当前浏览器可迁移的旧版简历数量
 * @param passwordMinLength 当前环境注册密码的最短长度
 * @param localSmsEnabled 是否启用注册、登录、换号、找回密码及账号注销的本地模拟短信
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public record SessionVO(UserVO user, String csrfToken, int legacyCount, int passwordMinLength,
                        boolean localSmsEnabled) {
}
