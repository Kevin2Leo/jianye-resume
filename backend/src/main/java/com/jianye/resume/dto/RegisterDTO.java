package com.jianye.resume.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * 账号注册请求，验证码按字符串接收以保留前导零。
 *
 * @param phone 登录手机号
 * @param code 六位注册验证码
 * @param password 用户设置的密码
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public record RegisterDTO(
        @NotBlank @Pattern(regexp = "1[3-9][0-9]{9}") String phone,
        @NotBlank @Pattern(regexp = "[0-9]{6}") String code,
        @NotBlank @Size(min = 6, max = 128) String password) {

    /** 与登录表单保持一致，仅去除手机号两端空白，密码原样交给编码器。 */
    public RegisterDTO {
        phone = phone == null ? null : phone.strip();
    }

    /** 防止记录请求对象时输出手机号、验证码和密码。 */
    @Override
    public String toString() {
        return "RegisterDTO[已脱敏]";
    }
}
