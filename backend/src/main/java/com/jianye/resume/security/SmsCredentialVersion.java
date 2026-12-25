package com.jianye.resume.security;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

import com.jianye.resume.entity.AccountDO;

/**
 * 将验证码绑定到账号及其当前凭据，避免改密后旧验证码继续生效。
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
        return digest(account.getId() + ":" + account.getPhone() + ":" + account.getPasswordHash());
    }

    /**
     * 两侧验证码必须属于同一登录会话和同一对手机号，收件箱不保存会话标识原文。
     *
     * @param account 当前账号
     * @param newPhone 待绑定手机号
     * @param sessionId 当前会话标识
     * @return 换号验证码共用的校验标识
     */
    public static String forPhoneChange(AccountDO account, String newPhone, String sessionId) {
        return digest(of(account) + ":" + newPhone + ":" + sessionId);
    }

    /**
     * 注销验证码只能在原会话中使用，修改密码或换号后必须重新申请。
     *
     * @param account 当前登录账号
     * @param sessionId 发起注销的会话标识
     * @return 注销验证码的校验标识
     */
    public static String forCancellation(AccountDO account, String sessionId) {
        return digest("cancel:" + of(account) + ":" + sessionId);
    }

    private static String digest(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("当前运行环境不支持 SHA-256", exception);
        }
    }
}
