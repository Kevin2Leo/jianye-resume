package com.jianye.resume.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 账号注册请求，只接收登录邮箱和密码。
 *
 * @param email 登录邮箱
 * @param password 用户设置的密码
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public record RegisterDTO(
        @NotBlank @Email @Size(max = 254) String email,
        @NotBlank @Size(min = 10, max = 128) String password) {

    /** 防止记录请求对象时输出密码。 */
    @Override
    public String toString() {
        return "RegisterDTO[已脱敏]";
    }
}
