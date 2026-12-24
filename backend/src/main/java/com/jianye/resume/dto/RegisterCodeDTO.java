package com.jianye.resume.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/**
 * 请求注册验证码时只接收手机号，密码在提交注册表单时再传入。
 *
 * @param phone 待注册的中国大陆手机号
 * @author Kevin2Leo
 * @since 2026-12-24
 */
public record RegisterCodeDTO(@NotBlank @Pattern(regexp = "1[3-9][0-9]{9}") String phone) {

    /** 与注册表单保持相同的手机号处理规则。 */
    public RegisterCodeDTO {
        phone = phone == null ? null : phone.strip();
    }

    /** 避免在日志中输出手机号。 */
    @Override
    public String toString() {
        return "RegisterCodeDTO[已脱敏]";
    }
}
