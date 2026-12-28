package com.jianye.resume.service.impl;

import java.util.List;
import java.util.UUID;

import com.jianye.resume.entity.AccountDO;
import com.jianye.resume.mapper.AccountMapper;
import com.jianye.resume.mapper.LoginRecordMapper;
import com.jianye.resume.security.LoginUser;
import com.jianye.resume.service.LoginRecordService;
import com.jianye.resume.vo.LoginRecordVO;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 同一账号的登录确认、换号和注销按账号行串行处理，避免并发时记录旧身份。
 *
 * @author Kevin2Leo
 * @since 2026-12-25
 */
@Service
public class LoginRecordServiceImpl implements LoginRecordService {

    /** 限制每个账号保存的登录来源信息数量。 */
    private static final int RECORD_LIMIT = 50;

    private final AccountMapper accountMapper;
    private final LoginRecordMapper recordMapper;

    /**
     * 初始化登录记录服务。
     *
     * @param accountMapper 账号持久层
     * @param recordMapper 登录记录持久层
     */
    public LoginRecordServiceImpl(AccountMapper accountMapper, LoginRecordMapper recordMapper) {
        this.accountMapper = accountMapper;
        this.recordMapper = recordMapper;
    }

    /** {@inheritDoc} */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public boolean confirmLogin(LoginUser user, String ip, String userAgent) {
        String accountId = user.getId().toString();
        AccountDO account = accountMapper.lockById(accountId);
        if (account == null || !user.getUsername().equals(account.getPhone())) {
            return false;
        }
        long loginTime = System.currentTimeMillis();
        String device = LoginDevice.describe(userAgent);
        recordMapper.insertRecord(accountId, loginTime, ip, device);
        Long expiredId = recordMapper.firstExpiredId(accountId, RECORD_LIMIT);
        if (expiredId != null) {
            recordMapper.deleteThrough(accountId, expiredId);
        }
        // 在线设备跟随认证主体的生命周期，历史记录被清理不会影响仍然在线的会话。
        user.bindDevice(loginTime, ip, device);
        return true;
    }

    /** {@inheritDoc} */
    @Override
    public List<LoginRecordVO> listRecent(UUID accountId) {
        return recordMapper.listRecent(accountId.toString(), RECORD_LIMIT);
    }
}
