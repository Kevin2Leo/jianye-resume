package com.jianye.resume.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/**
 * 更换登录手机号，两条验证码均保留前导零。
 *
 * @param newPhone 待绑定的新手机号
 * @param oldCode 原手机号验证码
 * @param newCode 新手机号验证码
 * @author Kevin2Leo
 * @since 2026-12-24
 */
public record ChangePhoneDTO(
        @NotBlank @Pattern(regexp = "1[3-9][0-9]{9}") String newPhone,
        @NotBlank @Pattern(regexp = "[0-9]{6}") String oldCode,
        @NotBlank @Pattern(regexp = "[0-9]{6}") String newCode) {

    /** 避免在日志中输出手机号和验证码。 */
    @Override
    public String toString() {
        return "ChangePhoneDTO[已脱敏]";
    }
}
