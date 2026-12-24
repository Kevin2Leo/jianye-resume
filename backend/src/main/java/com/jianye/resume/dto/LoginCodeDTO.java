package com.jianye.resume.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/**
 * 申请登录验证码的请求。
 *
 * @param phone 已注册的登录手机号
 * @author Kevin2Leo
 * @since 2026-12-24
 */
public record LoginCodeDTO(@NotBlank @Pattern(regexp = "1[3-9][0-9]{9}") String phone) {

    /** 与密码登录一致，去除手机号首尾空白。 */
    public LoginCodeDTO {
        phone = phone == null ? null : phone.strip();
    }

    /** 防止日志泄露手机号。 */
    @Override
    public String toString() {
        return "LoginCodeDTO[已脱敏]";
    }
}
