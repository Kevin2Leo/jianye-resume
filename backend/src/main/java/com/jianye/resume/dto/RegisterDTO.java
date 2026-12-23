package com.jianye.resume.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * 账号注册请求，只接收登录手机号和密码。
 *
 * @param phone 登录手机号
 * @param password 用户设置的密码
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public record RegisterDTO(
        @NotBlank @Pattern(regexp = "1[3-9][0-9]{9}") String phone,
        @NotBlank @Size(min = 10, max = 128) String password) {

    /** 与登录表单保持一致，仅去除手机号两端空白，密码原样交给编码器。 */
    public RegisterDTO {
        phone = phone == null ? null : phone.strip();
    }

    /** 防止记录请求对象时输出手机号和密码。 */
    @Override
    public String toString() {
        return "RegisterDTO[已脱敏]";
    }
}
