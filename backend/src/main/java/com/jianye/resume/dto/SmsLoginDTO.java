package com.jianye.resume.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/**
 * 验证码登录请求，使用字符串保留验证码开头的零。
 *
 * @param phone 登录手机号
 * @param code 六位登录验证码
 * @author Kevin2Leo
 * @since 2026-12-24
 */
public record SmsLoginDTO(
        @NotBlank @Pattern(regexp = "1[3-9][0-9]{9}") String phone,
        @NotBlank @Pattern(regexp = "[0-9]{6}") String code) {

    /** 去除手机号首尾空白，验证码必须原样符合六位数字格式。 */
    public SmsLoginDTO {
        phone = phone == null ? null : phone.strip();
    }

    /** 防止日志泄露手机号和验证码。 */
    @Override
    public String toString() {
        return "SmsLoginDTO[已脱敏]";
    }
}
