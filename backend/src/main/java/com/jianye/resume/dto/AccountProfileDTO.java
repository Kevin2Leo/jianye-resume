package com.jianye.resume.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * 可编辑的账号个人信息。手机号和账号标识不允许通过该接口修改。
 *
 * @param email 联系邮箱，空字符串表示未填写
 * @param nickname 单行昵称，最多 24 个 Unicode 码点，省略时保持原值
 * @param avatar JPEG 数据地址，省略时保持原值，空字符串表示移除
 * @author Kevin2Leo
 * @since 2026-12-23
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record AccountProfileDTO(
        @NotNull @Email @Size(max = 254) String email,
        @Pattern(regexp = "[^\\p{Cc}\\p{Cs}\\p{Zl}\\p{Zp}]{0,24}") String nickname,
        @Size(max = 180_000) String avatar) {

    /** 去除文本两端的空白，兼容只提交邮箱的旧客户端。 */
    public AccountProfileDTO {
        email = email == null ? null : email.strip();
        nickname = nickname == null ? null : nickname.strip();
    }

    /** 避免将个人信息和图片写入日志。 */
    @Override
    public String toString() {
        return "AccountProfileDTO[已脱敏]";
    }
}
