package com.jianye.resume.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

/**
 * 申请换号验证码，原手机号由服务端从登录账号读取。
 *
 * @param newPhone 待绑定的新手机号
 * @param target 验证码接收方
 * @author Kevin2Leo
 * @since 2026-12-24
 */
public record PhoneChangeCodeDTO(
        @NotBlank @Pattern(regexp = "1[3-9][0-9]{9}") String newPhone,
        @NotNull Target target) {

    /** 只允许向原手机号或待绑定的新手机号发送验证码。 */
    public enum Target {
        /** 原手机号。 */
        OLD,
        /** 新手机号。 */
        NEW
    }

    /** 避免在日志中输出手机号。 */
    @Override
    public String toString() {
        return "PhoneChangeCodeDTO[已脱敏]";
    }
}
