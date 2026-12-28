package com.jianye.resume.security;

import java.io.Serial;
import java.io.Serializable;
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

    /** 每次认证创建独立主体。设备信息只属于本次登录，不参与账号的相等性判断。 */
    private volatile Device device;

    /**
     * 会话内的设备快照，使用独立的随机标识定位设备，不向客户端提供会话 Cookie。
     *
     * @param deviceId 本次登录的设备标识
     * @param loginTime 登录时间，单位为 Unix 毫秒
     * @param ip 登录来源地址
     * @param name 系统和浏览器名称
     * @author Kevin2Leo
     * @since 2026-12-28
     */
    public record Device(UUID deviceId, long loginTime, String ip, String name) implements Serializable {
        @Serial
        private static final long serialVersionUID = 1L;
    }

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

    /**
     * 绑定与登录记录一致的展示信息，重新登录时产生新的设备标识。
     *
     * @param loginTime 登录时间戳
     * @param ip 登录来源地址
     * @param name 系统和浏览器名称
     */
    public void bindDevice(long loginTime, String ip, String name) {
        device = new Device(UUID.randomUUID(), loginTime, ip, name);
    }

    /**
     * 读取当前登录的设备信息。
     *
     * @return 设备快照，认证尚未完成时为空
     */
    public Device getDevice() {
        return device;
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
