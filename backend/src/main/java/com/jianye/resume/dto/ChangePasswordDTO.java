package com.jianye.resume.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * 修改当前账号的密码。原密码按原值校验，不受新密码最短长度的限制。
 *
 * @param currentPassword 原密码
 * @param newPassword 新密码
 * @param confirmPassword 再次输入的新密码
 * @author Kevin2Leo
 * @since 2026-12-23
 */
public record ChangePasswordDTO(
        @NotBlank @Size(max = 128) String currentPassword,
        @NotBlank @Size(min = 6, max = 128) String newPassword,
        @NotBlank @Size(min = 6, max = 128) String confirmPassword) {

    /** 防止记录请求对象时泄露密码。 */
    @Override
    public String toString() {
        return "ChangePasswordDTO[已脱敏]";
    }
}
