package com.jianye.resume.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * 通过手机验证码重置登录密码。验证码使用字符串以保留前导零。
 *
 * @param phone 登录手机号
 * @param code 短信验证码
 * @param newPassword 新密码
 * @param confirmPassword 再次输入的新密码
 * @author Kevin2Leo
 * @since 2026-12-24
 */
public record ResetPasswordDTO(
        @NotBlank @Pattern(regexp = "1[3-9][0-9]{9}") String phone,
        @NotBlank @Pattern(regexp = "[0-9]{6}") String code,
        @NotBlank @Size(min = 6, max = 128) String newPassword,
        @NotBlank @Size(min = 6, max = 128) String confirmPassword) {

    /** 禁止将验证码和密码写入请求对象的日志。 */
    @Override
    public String toString() {
        return "ResetPasswordDTO[已脱敏]";
    }
}
