package com.jianye.resume.service.impl;

import java.util.List;
import java.util.UUID;

import com.jianye.resume.entity.AccountDO;
import com.jianye.resume.entity.LoginRecordDO;
import com.jianye.resume.mapper.AccountMapper;
import com.jianye.resume.mapper.LoginRecordMapper;
import com.jianye.resume.security.LoginUser;
import com.jianye.resume.service.IpLocationService;
import com.jianye.resume.service.LoginRecordService;
import com.jianye.resume.vo.LoginCityAlertVO;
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
    private final IpLocationService ipLocationService;

    /**
     * 初始化登录记录服务。
     *
     * @param accountMapper 账号持久层
     * @param recordMapper 登录记录持久层
     * @param ipLocationService 登录 IP 归属地服务
     */
    public LoginRecordServiceImpl(AccountMapper accountMapper, LoginRecordMapper recordMapper,
                                  IpLocationService ipLocationService) {
        this.accountMapper = accountMapper;
        this.recordMapper = recordMapper;
        this.ipLocationService = ipLocationService;
    }

    /** {@inheritDoc} */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public LoginResult confirmLogin(LoginUser user, String ip, String userAgent) {
        String accountId = user.getId().toString();
        AccountDO account = accountMapper.lockById(accountId);
        if (account == null || !user.getUsername().equals(account.getPhone())) {
            return new LoginResult(false, null);
        }
        // 先锁定本人账号再取上一条，避免并发登录比较到同一条旧记录或其他设备稍后的登录。
        List<LoginRecordDO> recent = recordMapper.listRecent(accountId, 1);
        long loginTime = System.currentTimeMillis();
        String device = LoginDevice.describe(userAgent);
        LoginCityAlertVO alert = recent.isEmpty() ? null
                : compareCities(user.getId(), ip, loginTime, recent.getFirst());
        recordMapper.insertRecord(accountId, loginTime, ip, device);
        Long expiredId = recordMapper.firstExpiredId(accountId, RECORD_LIMIT);
        if (expiredId != null) {
            recordMapper.deleteThrough(accountId, expiredId);
        }
        // 在线设备跟随认证主体的生命周期，历史记录被清理不会影响仍然在线的会话。
        user.bindDevice(loginTime, ip, device);
        return new LoginResult(true, alert);
    }

    /** 只比较相邻两次成功登录。遇到无法定位的地址时不向前查找更早的城市。 */
    private LoginCityAlertVO compareCities(UUID accountId, String ip, long loginTime, LoginRecordDO previous) {
        if (previous.ip().equals(ip)) {
            return null;
        }
        var currentCity = ipLocationService.resolve(ip);
        if (currentCity.city().isEmpty()) {
            return null;
        }
        var previousCity = ipLocationService.resolve(previous.ip());
        if (!currentCity.isDifferentCity(previousCity)) {
            return null;
        }
        return new LoginCityAlertVO(accountId, currentCity.displayName(), loginTime,
                previousCity.displayName(), previous.loginTime());
    }

    /** {@inheritDoc} */
    @Override
    public List<LoginRecordVO> listRecent(UUID accountId) {
        // 查询时统一解析，升级前的记录也能展示归属地。
        return recordMapper.listRecent(accountId.toString(), RECORD_LIMIT).stream()
                .map(row -> new LoginRecordVO(row.loginTime(), row.ip(),
                        ipLocationService.locate(row.ip()), row.device()))
                .toList();
    }
}
