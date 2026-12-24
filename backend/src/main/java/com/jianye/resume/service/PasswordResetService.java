package com.jianye.resume.service;

import com.jianye.resume.dto.ResetPasswordDTO;

/**
 * 未登录用户的手机验证码找回服务。
 *
 * @author Kevin2Leo
 * @since 2026-12-24
 */
public interface PasswordResetService {

    /**
     * 返回本机模拟短信是否启用，供登录页决定是否显示找回入口。
     *
     * @return 当前环境是否允许本地模拟
     */
    boolean isLocalSmsEnabled();

    /**
     * 对登录手机号和来源地址限流，向已注册账号发送验证码。
     *
     * @param phone 登录手机号
     * @param clientIp 请求来源地址
     */
    void requestCode(String phone, String clientIp);

    /**
     * 核销一次性验证码，更新密码并使该账号之前的登录会话失效。
     *
     * @param request 验证码和新密码
     */
    void resetPassword(ResetPasswordDTO request);
}
