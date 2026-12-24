package com.jianye.resume.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

import com.jianye.resume.entity.AccountDO;

/**
 * 将登录和找回密码的验证码绑定到账号及其当前密码，避免改密后旧验证码继续生效。
 *
 * @author Kevin2Leo
 * @since 2026-12-24
 */
public final class SmsCredentialVersion {

    private SmsCredentialVersion() {
    }

    /**
     * 获取账号凭据的版本标识，避免将密码摘要直接存入模拟短信收件箱。
     *
     * @param account 登录手机号对应的账号，未注册时为空
     * @return 凭据版本，空字符串表示不投递验证码
     */
    public static String of(AccountDO account) {
        if (account == null) {
            return "";
        }
        String value = account.getId() + ":" + account.getPasswordHash();
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("当前运行环境不支持 SHA-256", exception);
        }
    }
}
