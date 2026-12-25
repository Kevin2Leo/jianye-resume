package com.jianye.resume.service.impl;

import com.jianye.resume.cache.LocalSmsInbox;
import com.jianye.resume.dto.CancelAccountDTO;
import com.jianye.resume.entity.AccountDO;
import com.jianye.resume.event.AccountCancelledEvent;
import com.jianye.resume.exception.BusinessException;
import com.jianye.resume.mapper.AccountMapper;
import com.jianye.resume.mapper.LegacyResumeMapper;
import com.jianye.resume.mapper.ResumeMapper;
import com.jianye.resume.security.LoginUser;
import com.jianye.resume.security.SmsCredentialVersion;
import com.jianye.resume.service.AccountCancellationService;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 注销仅作用于当前认证账号，数据库删除失败时账号和全部简历一起回滚。
 *
 * @author Kevin2Leo
 * @since 2026-12-25
 */
@Service
public class AccountCancellationServiceImpl implements AccountCancellationService {

    private final AccountMapper accountMapper;
    private final ResumeMapper resumeMapper;
    private final LegacyResumeMapper legacyMapper;
    private final LocalSmsInbox inbox;
    private final ApplicationEventPublisher events;

    /**
     * 创建当前账号的注销服务。
     *
     * @param accountMapper 账号持久层
     * @param resumeMapper 简历持久层
     * @param legacyMapper 历史简历持久层
     * @param inbox 本地模拟短信收件箱
     * @param events 事务事件发布器
     */
    public AccountCancellationServiceImpl(AccountMapper accountMapper, ResumeMapper resumeMapper,
                                          LegacyResumeMapper legacyMapper, LocalSmsInbox inbox,
                                          ApplicationEventPublisher events) {
        this.accountMapper = accountMapper;
        this.resumeMapper = resumeMapper;
        this.legacyMapper = legacyMapper;
        this.inbox = inbox;
        this.events = events;
    }

    /** {@inheritDoc} */
    @Override
    public void requestCode(LoginUser user, String sessionId, String clientIp) {
        AccountDO account = accountMapper.selectById(user.getId().toString());
        checkAccount(user, account);
        inbox.sendCancellation(account.getPhone(), clientIp, SmsCredentialVersion.forCancellation(account, sessionId));
    }

    /** {@inheritDoc} */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public void cancel(LoginUser user, String sessionId, CancelAccountDTO request) {
        String ownerId = user.getId().toString();
        AccountDO account = accountMapper.lockById(ownerId);
        checkAccount(user, account);
        String version = SmsCredentialVersion.forCancellation(account, sessionId);
        if (!request.confirmed() || !inbox.consumeCancellation(account.getPhone(), version, request.code())) {
            throw new BusinessException(BusinessException.Reason.INVALID_SMS_CODE);
        }
        // 两张简历表均通过外键引用账号，已领取的历史副本不能重新变成可领取状态。
        legacyMapper.deleteClaimedBy(ownerId);
        resumeMapper.deleteByOwner(ownerId);
        if (accountMapper.deleteById(ownerId) != 1) {
            throw new BusinessException(BusinessException.Reason.STALE_ACCOUNT);
        }
        events.publishEvent(new AccountCancelledEvent(user.getId()));
    }

    /** 发码和核销时都校验本地开关与最新绑定，拒绝旧手机号会话。 */
    private void checkAccount(LoginUser user, AccountDO account) {
        if (!inbox.isEnabled()) {
            throw new BusinessException(BusinessException.Reason.SMS_UNAVAILABLE);
        }
        if (account == null || !user.getUsername().equals(account.getPhone())) {
            throw new BusinessException(BusinessException.Reason.STALE_ACCOUNT);
        }
    }
}
