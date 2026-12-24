package com.jianye.resume.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/**
 * 找回密码时只接受账号的登录手机号。
 *
 * @param phone 中国大陆手机号
 * @author Kevin2Leo
 * @since 2026-12-24
 */
public record ResetCodeDTO(@NotBlank @Pattern(regexp = "1[3-9][0-9]{9}") String phone) {

    /** 避免在日志中输出手机号。 */
    @Override
    public String toString() {
        return "ResetCodeDTO[已脱敏]";
    }
}
