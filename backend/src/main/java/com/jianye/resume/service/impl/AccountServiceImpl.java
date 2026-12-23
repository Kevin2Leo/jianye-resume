package com.jianye.resume.service.impl;

import java.util.Objects;
import java.util.UUID;

import com.jianye.resume.entity.AccountDO;
import com.jianye.resume.exception.BusinessException;
import com.jianye.resume.mapper.AccountMapper;
import com.jianye.resume.security.LoginUser;
import com.jianye.resume.service.AccountService;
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

    /**
     * 创建账号服务，注册和登录共用同一套密码编码规则。
     *
     * @param accountMapper 账号持久层接口
     * @param passwordEncoder 密码编码器
     */
    public AccountServiceImpl(AccountMapper accountMapper, PasswordEncoder passwordEncoder) {
        this.accountMapper = accountMapper;
        this.passwordEncoder = passwordEncoder;
    }

    /** {@inheritDoc} */
    @Override
    public void register(String phone, String password) {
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
}
