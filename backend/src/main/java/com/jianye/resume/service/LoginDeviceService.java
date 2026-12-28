package com.jianye.resume.service;

import java.util.List;
import java.util.UUID;

import com.jianye.resume.security.LoginUser;
import com.jianye.resume.vo.LoginDeviceVO;

/**
 * 本人登录设备管理，当前会话由服务端确定。
 *
 * @author Kevin2Leo
 * @since 2026-12-28
 */
public interface LoginDeviceService {

    /**
     * 当前设备排在首位，其余设备按最近活动时间倒序排列。
     *
     * @param user 当前登录账号
     * @param currentSessionId 发起请求的会话标识
     * @return 本账号仍然有效的登录会话
     */
    List<LoginDeviceVO> listOnline(LoginUser user, String currentSessionId);

    /**
     * 使选定的其他设备退出登录。
     *
     * @param user 当前登录账号
     * @param currentSessionId 发起请求的会话标识
     * @param deviceId 需要退出的设备标识
     */
    void logoutDevice(LoginUser user, String currentSessionId, UUID deviceId);

    /**
     * 使本账号除当前设备外的所有会话失效。
     *
     * @param user 当前登录账号
     * @param currentSessionId 需要保留的会话标识
     */
    void logoutOthers(LoginUser user, String currentSessionId);
}
