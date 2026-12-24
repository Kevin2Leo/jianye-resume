package com.jianye.resume.service.impl;

import com.jianye.resume.cache.LocalSmsInbox;
import com.jianye.resume.dto.ChangePhoneDTO;
import com.jianye.resume.dto.PhoneChangeCodeDTO;
import com.jianye.resume.entity.AccountDO;
import com.jianye.resume.exception.BusinessException;
import com.jianye.resume.mapper.AccountMapper;
import com.jianye.resume.security.LoginUser;
import com.jianye.resume.security.SmsCredentialVersion;
import com.jianye.resume.service.PhoneChangeService;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;

/**
 * 校验原手机号和新手机号后更换登录凭据，不修改简历中的联系方式。
 *
 * @author Kevin2Leo
 * @since 2026-12-24
 */
@Service
public class PhoneChangeServiceImpl implements PhoneChangeService {

    private final AccountMapper accountMapper;
    private final LocalSmsInbox inbox;

    /**
     * 初始化换号服务。
     *
     * @param accountMapper 账号持久层接口
     * @param inbox 本地模拟短信收件箱
     */
    public PhoneChangeServiceImpl(AccountMapper accountMapper, LocalSmsInbox inbox) {
        this.accountMapper = accountMapper;
        this.inbox = inbox;
    }

    /** {@inheritDoc} */
    @Override
    public void requestCode(LoginUser user, String sessionId, PhoneChangeCodeDTO request, String clientIp) {
        AccountDO account = checkBinding(user, request.newPhone());
        String version = SmsCredentialVersion.forPhoneChange(account, request.newPhone(), sessionId);
        switch (request.target()) {
            case OLD -> inbox.sendOldPhoneCode(account.getPhone(), clientIp, version);
            case NEW -> inbox.sendNewPhoneCode(request.newPhone(), clientIp, version);
        }
    }

    /** {@inheritDoc} */
    @Override
    public void changePhone(LoginUser user, String sessionId, ChangePhoneDTO request) {
        AccountDO account = checkBinding(user, request.newPhone());
        String version = SmsCredentialVersion.forPhoneChange(account, request.newPhone(), sessionId);
        if (!inbox.consumePhoneChange(account.getPhone(), request.newPhone(), version,
                request.oldCode(), request.newCode())) {
            throw new BusinessException(BusinessException.Reason.INVALID_SMS_CODE);
        }
        try {
            if (accountMapper.updatePhone(account, request.newPhone()) != 1) {
                throw new BusinessException(BusinessException.Reason.STALE_ACCOUNT);
            }
        } catch (DuplicateKeyException exception) {
            // 两个账号同时换到相同号码时，数据库唯一索引决定最终归属。
            throw new BusinessException(BusinessException.Reason.PHONE_REGISTERED, exception);
        }
    }

    /** 发码和提交时都重新核对当前绑定及新号码的占用情况，拒绝使用旧会话继续操作。 */
    private AccountDO checkBinding(LoginUser user, String newPhone) {
        if (!inbox.isEnabled()) {
            throw new BusinessException(BusinessException.Reason.SMS_UNAVAILABLE);
        }
        AccountDO account = accountMapper.selectById(user.getId().toString());
        if (account == null || !user.getUsername().equals(account.getPhone())) {
            throw new BusinessException(BusinessException.Reason.STALE_ACCOUNT);
        }
        if (newPhone.equals(account.getPhone())) {
            throw new BusinessException(BusinessException.Reason.SAME_PHONE);
        }
        if (accountMapper.existsByPhone(newPhone)) {
            throw new BusinessException(BusinessException.Reason.PHONE_REGISTERED);
        }
        return account;
    }
}
