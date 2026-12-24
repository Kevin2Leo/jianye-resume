package com.jianye.resume.service;

import com.jianye.resume.dto.ChangePhoneDTO;
import com.jianye.resume.dto.PhoneChangeCodeDTO;
import com.jianye.resume.security.LoginUser;

/**
 * 当前登录账号的手机号换绑服务。
 *
 * @author Kevin2Leo
 * @since 2026-12-24
 */
public interface PhoneChangeService {

    /**
     * 校验新手机号是否可用，向指定一侧投递本地模拟短信。
     *
     * @param user 当前登录账号
     * @param sessionId 当前会话标识
     * @param request 新手机号和接收方
     * @param clientIp 请求来源地址
     */
    void requestCode(LoginUser user, String sessionId, PhoneChangeCodeDTO request, String clientIp);

    /**
     * 双方验证码全部匹配后更新当前账号的登录手机号。
     *
     * @param user 当前登录账号
     * @param sessionId 当前会话标识
     * @param request 新手机号和两条验证码
     */
    void changePhone(LoginUser user, String sessionId, ChangePhoneDTO request);
}
