package com.jianye.resume.dto;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/**
 * 注销请求不接收账号标识或手机号，注销对象由登录会话决定。
 *
 * @param code 当前绑定手机号收到的六位注销验证码
 * @param confirmed 用户已明确确认永久删除账号及全部简历
 * @author Kevin2Leo
 * @since 2026-12-25
 */
public record CancelAccountDTO(
        @NotBlank @Pattern(regexp = "[0-9]{6}") String code,
        @AssertTrue boolean confirmed) {

    /** 防止请求对象在日志中泄露验证码。 */
    @Override
    public String toString() {
        return "CancelAccountDTO[已脱敏]";
    }
}
