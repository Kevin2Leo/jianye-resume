package com.jianye.resume.security;

import java.io.Serial;
import java.util.List;
import java.util.UUID;

import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.User;

/**
 * 登录会话中的认证主体，业务层通过账号标识确定简历归属。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public final class LoginUser extends User {

    /** Java 序列化版本号。 */
    @Serial
    private static final long serialVersionUID = 1L;

    /** 服务端认证通过的账号标识。 */
    private final UUID id;

    /**
     * 根据账号记录构建普通用户的认证信息。
     *
     * @param id 账号标识
     * @param phone 登录手机号
     * @param passwordHash 用于认证的密码摘要
     */
    public LoginUser(UUID id, String phone, String passwordHash) {
        super(phone, passwordHash, List.of(new SimpleGrantedAuthority("ROLE_USER")));
        this.id = id;
    }

    /**
     * 从已认证的会话中取得账号标识。
     *
     * @return 当前账号的 UUID
     */
    public UUID getId() {
        return id;
    }

    /** 会话注册表按账号标识分组，手机号换绑或重新注册时不会影响其他账号。 */
    @Override
    public boolean equals(Object other) {
        return other instanceof LoginUser user && id.equals(user.id);
    }

    /** 与账号标识相等规则保持一致。 */
    @Override
    public int hashCode() {
        return id.hashCode();
    }
}
