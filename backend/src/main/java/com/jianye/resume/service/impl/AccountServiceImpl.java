package com.jianye.resume.service.impl;

import java.util.Locale;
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
 * 账号服务。注册和登录使用相同的邮箱规范化规则。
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
    public void register(String email, String password) {
        AccountDO account = new AccountDO();
        account.setId(UUID.randomUUID().toString());
        account.setEmail(normalizeEmail(email));
        account.setPasswordHash(passwordEncoder.encode(password));
        try {
            // 依靠邮箱唯一索引处理并发注册，避免先查后写产生竞态。
            accountMapper.insert(account);
        } catch (DuplicateKeyException exception) {
            throw new BusinessException(BusinessException.Reason.EMAIL_REGISTERED, exception);
        }
    }

    /** {@inheritDoc} */
    @Override
    public LoginUser loadUserByUsername(String email) {
        AccountDO account = accountMapper.getByEmail(normalizeEmail(email));
        if (account == null) {
            throw new UsernameNotFoundException("邮箱或密码不正确");
        }
        return new LoginUser(UUID.fromString(account.getId()), account.getEmail(), account.getPasswordHash());
    }

    /**
     * 使用固定语言环境转换大小写，保证不同部署环境下的邮箱匹配结果一致。
     *
     * @param email 用户输入的邮箱
     * @return 规范化的登录邮箱
     */
    private String normalizeEmail(String email) {
        return email.strip().toLowerCase(Locale.ROOT);
    }
}
