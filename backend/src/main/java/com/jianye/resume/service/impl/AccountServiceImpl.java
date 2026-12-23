package com.jianye.resume.service.impl;

import java.util.Objects;
import java.util.UUID;

import com.jianye.resume.entity.AccountDO;
import com.jianye.resume.exception.BusinessException;
import com.jianye.resume.mapper.AccountMapper;
import com.jianye.resume.security.LoginUser;
import com.jianye.resume.service.AccountService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

/**
 * 账号服务。仅通过手机号认证，联系邮箱独立维护。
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

    /** 新设置的密码需满足当前环境的最短长度，已注册账号仍能使用原密码登录。 */
    private final int passwordMinLength;

    /**
     * 创建账号服务，注册和登录共用同一套密码编码规则。
     *
     * @param accountMapper 账号持久层接口
     * @param passwordEncoder 密码编码器
     * @param passwordMinLength 注册和修改密码的最短长度
     */
    public AccountServiceImpl(AccountMapper accountMapper, PasswordEncoder passwordEncoder,
                              @Value("${jianye.registration-min-length}") int passwordMinLength) {
        this.accountMapper = accountMapper;
        this.passwordEncoder = passwordEncoder;
        this.passwordMinLength = passwordMinLength;
    }

    /** {@inheritDoc} */
    @Override
    public int getPasswordMinLength() {
        return passwordMinLength;
    }

    private String encodeNewPassword(String password) {
        if (password.length() < passwordMinLength) {
            throw new BusinessException(BusinessException.Reason.INVALID_NEW_PASSWORD);
        }
        return passwordEncoder.encode(password);
    }

    /** {@inheritDoc} */
    @Override
    public void register(String phone, String password) {
        AccountDO account = new AccountDO();
        account.setId(UUID.randomUUID().toString());
        account.setPhone(phone);
        account.setPasswordHash(encodeNewPassword(password));
        try {
            // 依靠手机号唯一索引处理并发注册，避免先查后写产生竞态。
            accountMapper.insert(account);
        } catch (DuplicateKeyException exception) {
            throw new BusinessException(BusinessException.Reason.PHONE_REGISTERED, exception);
        }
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
    public String getContactEmail(UUID accountId) {
        AccountDO account = accountMapper.getContact(accountId.toString());
        return Objects.requireNonNullElse(account.getEmail(), "");
    }

    /** {@inheritDoc} */
    @Override
    public void updateContactEmail(UUID accountId, String email) {
        accountMapper.updateContactEmail(accountId.toString(), email.isEmpty() ? null : email);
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
        String newHash = encodeNewPassword(newPassword);
        if (accountMapper.updatePasswordHash(id, account.getPasswordHash(), newHash) != 1) {
            throw new BusinessException(BusinessException.Reason.PASSWORD_CHANGED);
        }
    }
}
