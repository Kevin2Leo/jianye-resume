package com.jianye.resume.service.impl;

import java.util.Objects;
import java.util.UUID;

import com.jianye.resume.cache.LocalSmsInbox;
import com.jianye.resume.dto.AccountProfileDTO;
import com.jianye.resume.entity.AccountDO;
import com.jianye.resume.exception.BusinessException;
import com.jianye.resume.mapper.AccountMapper;
import com.jianye.resume.security.LoginUser;
import com.jianye.resume.security.SmsCredentialVersion;
import com.jianye.resume.service.AccountService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

/**
 * 账号服务。仅通过手机号认证，个人资料独立维护。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
@Service
public class AccountServiceImpl implements AccountService {

    /** 账号数据访问接口。 */
    private final AccountMapper accountMapper;

    /** 与登录认证共用的密码编码器。 */
    private final PasswordEncoder passwordEncoder;

    /** 各用途的验证码使用独立的 Redis 键。 */
    private final LocalSmsInbox inbox;

    /** 新设置的密码需满足当前环境的最短长度，已注册账号仍能使用原密码登录。 */
    private final int passwordMinLength;

    /**
     * 创建账号服务，注册和登录共用同一套密码编码规则。
     *
     * @param accountMapper 账号持久层接口
     * @param passwordEncoder 密码编码器
     * @param inbox 本地模拟短信收件箱
     * @param passwordMinLength 注册和修改密码的最短长度
     */
    public AccountServiceImpl(AccountMapper accountMapper, PasswordEncoder passwordEncoder, LocalSmsInbox inbox,
                              @Value("${jianye.registration-min-length}") int passwordMinLength) {
        this.accountMapper = accountMapper;
        this.passwordEncoder = passwordEncoder;
        this.inbox = inbox;
        this.passwordMinLength = passwordMinLength;
    }

    /** {@inheritDoc} */
    @Override
    public int getPasswordMinLength() {
        return passwordMinLength;
    }

    /** {@inheritDoc} */
    @Override
    public boolean isLocalSmsEnabled() {
        return inbox.isEnabled();
    }

    /** {@inheritDoc} */
    @Override
    public boolean isPhoneBound(UUID accountId, String phone) {
        return accountMapper.existsBinding(accountId.toString(), phone);
    }

    /** {@inheritDoc} */
    @Override
    public void requestRegistrationCode(String phone, String clientIp) {
        inbox.sendRegistration(phone, clientIp, !accountMapper.existsByPhone(phone));
    }

    private void validatePasswordLength(String password) {
        if (password.length() < passwordMinLength) {
            throw new BusinessException(BusinessException.Reason.INVALID_NEW_PASSWORD);
        }
    }

    /** {@inheritDoc} */
    @Override
    public void register(String phone, String code, String password) {
        if (!isLocalSmsEnabled()) {
            throw new BusinessException(BusinessException.Reason.SMS_UNAVAILABLE);
        }
        // 表单校验失败不消耗验证码。核销成功后才生成密码摘要并尝试写入账号。
        validatePasswordLength(password);
        if (accountMapper.existsByPhone(phone)) {
            throw new BusinessException(BusinessException.Reason.PHONE_REGISTERED);
        }
        if (!inbox.consumeRegistration(phone, code)) {
            throw new BusinessException(BusinessException.Reason.INVALID_SMS_CODE);
        }
        AccountDO account = new AccountDO();
        account.setId(UUID.randomUUID().toString());
        account.setPhone(phone);
        account.setPasswordHash(passwordEncoder.encode(password));
        try {
            // 依靠手机号唯一索引处理并发注册，避免先查后写产生竞态。
            accountMapper.insert(account);
        } catch (DuplicateKeyException exception) {
            throw new BusinessException(BusinessException.Reason.PHONE_REGISTERED, exception);
        }
    }

    /** {@inheritDoc} */
    @Override
    public void requestLoginCode(String phone, String clientIp) {
        AccountDO account = accountMapper.getByPhone(phone);
        inbox.sendLogin(phone, clientIp, SmsCredentialVersion.of(account));
    }

    /** {@inheritDoc} */
    @Override
    public LoginUser authenticateByCode(String phone, String code) {
        AccountDO account = accountMapper.getByPhone(phone);
        // 未注册、输错和过期使用相同的错误响应，不能通过登录接口查询号码是否存在。
        if (!inbox.consumeLogin(phone, SmsCredentialVersion.of(account), code)
                || account == null || !phone.equals(account.getPhone())) {
            throw new BusinessException(BusinessException.Reason.INVALID_SMS_CODE);
        }
        LoginUser user = new LoginUser(UUID.fromString(account.getId()), phone, account.getPasswordHash());
        user.eraseCredentials();
        return user;
    }

    /** {@inheritDoc} */
    @Override
    public LoginUser loadUserByUsername(String phone) {
        String login = phone == null ? "" : phone.strip();
        if (login.isEmpty()) {
            throw new UsernameNotFoundException("手机号或密码不正确");
        }
        AccountDO account = accountMapper.getByPhone(login);
        // 仅接受原号码，避免数据库排序规则把全角数字等视为同一登录名。
        if (account == null || !login.equals(account.getPhone())) {
            throw new UsernameNotFoundException("手机号或密码不正确");
        }
        return new LoginUser(UUID.fromString(account.getId()), account.getPhone(), account.getPasswordHash());
    }

    /** {@inheritDoc} */
    @Override
    public AccountProfileDTO getProfile(UUID accountId) {
        AccountDO account = accountMapper.getProfile(accountId.toString());
        if (account == null) {
            throw new BusinessException(BusinessException.Reason.STALE_ACCOUNT);
        }
        return new AccountProfileDTO(Objects.requireNonNullElse(account.getEmail(), ""),
                account.getNickname(), AvatarCodec.toDataUrl(account.getAvatar()));
    }

    /** {@inheritDoc} */
    @Override
    public void updateProfile(UUID accountId, AccountProfileDTO profile) {
        byte[] avatar = AvatarCodec.decode(profile.avatar());
        String email = profile.email();
        accountMapper.updateProfile(accountId.toString(), email.isEmpty() ? null : email, profile.nickname(), avatar);
    }

    /** {@inheritDoc} */
    @Override
    public void changePassword(UUID accountId, String currentPassword, String newPassword, String confirmPassword) {
        if (!newPassword.equals(confirmPassword) || newPassword.equals(currentPassword)) {
            throw new BusinessException(BusinessException.Reason.INVALID_NEW_PASSWORD);
        }
        // 会话不保存原始凭据，每次改密都以数据库中的最新摘要为准。
        String id = accountId.toString();
        AccountDO account = accountMapper.selectById(id);
        if (account == null || !passwordEncoder.matches(currentPassword, account.getPasswordHash())) {
            throw new BusinessException(BusinessException.Reason.INCORRECT_PASSWORD);
        }
        validatePasswordLength(newPassword);
        String newHash = passwordEncoder.encode(newPassword);
        if (accountMapper.updatePasswordHash(account, newHash) != 1) {
            throw new BusinessException(BusinessException.Reason.PASSWORD_CHANGED);
        }
    }
}
