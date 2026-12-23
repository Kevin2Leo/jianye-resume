package com.jianye.resume.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * 可编辑的账号个人信息。手机号和账号标识不允许通过该接口修改。
 *
 * @param email 联系邮箱，空字符串表示未填写
 * @author Kevin2Leo
 * @since 2026-12-23
 */
public record AccountProfileDTO(@NotNull @Email @Size(max = 254) String email) {

    /** 去除复制地址时附带的空白字符，保留原有大小写。 */
    public AccountProfileDTO {
        email = email == null ? null : email.strip();
    }
}
