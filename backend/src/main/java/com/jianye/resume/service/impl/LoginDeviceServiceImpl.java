package com.jianye.resume.service.impl;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

import com.jianye.resume.exception.BusinessException;
import com.jianye.resume.security.LoginUser;
import com.jianye.resume.service.IpLocationService;
import com.jianye.resume.service.LoginDeviceService;
import com.jianye.resume.vo.LoginDeviceVO;
import org.springframework.security.core.session.SessionInformation;
import org.springframework.security.core.session.SessionRegistry;
import org.springframework.stereotype.Service;

/**
 * 使用 Spring Security 会话注册表管理在线设备，退出和超时由现有会话事件同步。
 *
 * @author Kevin2Leo
 * @since 2026-12-28
 */
@Service
public class LoginDeviceServiceImpl implements LoginDeviceService {

    private final SessionRegistry sessions;
    private final IpLocationService ipLocationService;

    /**
     * 初始化登录设备服务。
     *
     * @param sessions 密码登录和验证码登录共用的会话注册表
     * @param ipLocationService 登录 IP 归属地服务
     */
    public LoginDeviceServiceImpl(SessionRegistry sessions, IpLocationService ipLocationService) {
        this.sessions = sessions;
        this.ipLocationService = ipLocationService;
    }

    /** {@inheritDoc} */
    @Override
    public List<LoginDeviceVO> listOnline(LoginUser user, String currentSessionId) {
        List<LoginDeviceVO> devices = new ArrayList<>();
        for (SessionInformation session : sessions.getAllSessions(user, false)) {
            LoginUser.Device device = getDevice(session);
            if (device == null) {
                continue;
            }
            boolean current = currentSessionId.equals(session.getSessionId());
            long lastActiveTime = Math.max(device.loginTime(), session.getLastRequest().getTime());
            devices.add(new LoginDeviceVO(device.deviceId(), device.name(), device.ip(),
                    ipLocationService.locate(device.ip()), device.loginTime(), lastActiveTime, current));
        }
        devices.sort(Comparator.comparing(LoginDeviceVO::current).reversed()
                .thenComparing(Comparator.comparingLong(LoginDeviceVO::lastActiveTime).reversed()));
        return devices;
    }

    /** {@inheritDoc} */
    @Override
    public void logoutDevice(LoginUser user, String currentSessionId, UUID deviceId) {
        // 先限定本人会话，再匹配随机标识，无法通过设备标识探测其他账号。
        for (SessionInformation session : sessions.getAllSessions(user, false)) {
            LoginUser.Device device = getDevice(session);
            if (device == null || !deviceId.equals(device.deviceId())) {
                continue;
            }
            if (currentSessionId.equals(session.getSessionId())) {
                throw new BusinessException(BusinessException.Reason.CURRENT_DEVICE);
            }
            // 保留失效标记，下一次访问由安全过滤器清理会话并返回 401。
            session.expireNow();
            return;
        }
        throw new BusinessException(BusinessException.Reason.DEVICE_NOT_FOUND);
    }

    /** {@inheritDoc} */
    @Override
    public void logoutOthers(LoginUser user, String currentSessionId) {
        sessions.getAllSessions(user, false).stream()
                .filter(session -> !currentSessionId.equals(session.getSessionId()))
                .forEach(SessionInformation::expireNow);
    }

    /** 尚未完成手机号复核的会话不展示。 */
    private LoginUser.Device getDevice(SessionInformation session) {
        return session.getPrincipal() instanceof LoginUser login ? login.getDevice() : null;
    }
}
