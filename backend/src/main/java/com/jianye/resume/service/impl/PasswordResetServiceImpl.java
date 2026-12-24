package com.jianye.resume.service.impl;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Set;
import java.util.UUID;

import com.jianye.resume.cache.LocalSmsInbox;
import com.jianye.resume.dto.ResetPasswordDTO;
import com.jianye.resume.entity.AccountDO;
import com.jianye.resume.exception.BusinessException;
import com.jianye.resume.mapper.AccountMapper;
import com.jianye.resume.security.LoginUser;
import com.jianye.resume.service.AccountService;
import com.jianye.resume.service.PasswordResetService;
import org.springframework.core.env.Environment;
import org.springframework.security.core.session.SessionInformation;
import org.springframework.security.core.session.SessionRegistry;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

/**
 * 使用本地模拟短信找回密码。只有登录手机号参与查询，简历联系方式不用于认证。
 *
 * @author Kevin2Leo
 * @since 2026-12-24
 */
@Service
public class PasswordResetServiceImpl implements PasswordResetService {

    private static final Set<String> LOCAL_HOSTS = Set.of("127.0.0.1", "::1", "localhost");

    private final AccountMapper accountMapper;
    private final AccountService accountService;
    private final LocalSmsInbox inbox;
    private final PasswordEncoder passwordEncoder;
    private final SessionRegistry sessions;
    private final boolean localSmsEnabled;

    /**
     * 本地模拟只在开发配置下启用，后端和 Redis 均须使用回环地址。
     *
     * @param accountMapper 账号数据访问接口
     * @param accountService 账号服务
     * @param inbox 模拟短信收件箱
     * @param passwordEncoder 账号密码编码器
     * @param sessions 当前实例的登录会话注册表
     * @param environment 当前运行环境
     */
    public PasswordResetServiceImpl(AccountMapper accountMapper, AccountService accountService,
                                    LocalSmsInbox inbox, PasswordEncoder passwordEncoder,
                                    SessionRegistry sessions, Environment environment) {
        this.accountMapper = accountMapper;
        this.accountService = accountService;
        this.inbox = inbox;
        this.passwordEncoder = passwordEncoder;
        this.sessions = sessions;
        this.localSmsEnabled = environment.matchesProfiles("local & !prod & !production")
                && LOCAL_HOSTS.contains(environment.getProperty("server.address", ""))
                && LOCAL_HOSTS.contains(environment.getProperty("spring.data.redis.host", ""))
                && !environment.containsProperty("spring.data.redis.url");
    }

    /** {@inheritDoc} */
    @Override
    public boolean isLocalSmsEnabled() {
        return localSmsEnabled;
    }

    /** {@inheritDoc} */
    @Override
    public void requestCode(String phone, String clientIp) {
        AccountDO account = findAccount(phone);
        inbox.send(phone, clientIp, version(account));
    }

    /** {@inheritDoc} */
    @Override
    public void resetPassword(ResetPasswordDTO request) {
        if (request.newPassword().length() < accountService.getPasswordMinLength()
                || !request.newPassword().equals(request.confirmPassword())) {
            throw new BusinessException(BusinessException.Reason.INVALID_NEW_PASSWORD);
        }
        AccountDO account = findAccount(request.phone());
        if (!inbox.consume(request.phone(), version(account), request.code()) || account == null) {
            throw new BusinessException(BusinessException.Reason.INVALID_RESET_CODE);
        }
        String newHash = passwordEncoder.encode(request.newPassword());
        if (accountMapper.updatePasswordHash(account.getId(), account.getPasswordHash(), newHash) != 1) {
            throw new BusinessException(BusinessException.Reason.PASSWORD_CHANGED);
        }
        // 找回时没有可保留的登录会话，原设备下一次访问必须重新认证。
        LoginUser user = new LoginUser(UUID.fromString(account.getId()), account.getPhone(), newHash);
        sessions.getAllSessions(user, false).forEach(SessionInformation::expireNow);
    }

    private AccountDO findAccount(String phone) {
        if (!localSmsEnabled) {
            throw new BusinessException(BusinessException.Reason.SMS_UNAVAILABLE);
        }
        return accountMapper.getByPhone(phone);
    }

    /** 使用凭据的指纹绑定验证码，密码变更后旧验证码不再有效。 */
    private String version(AccountDO account) {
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
