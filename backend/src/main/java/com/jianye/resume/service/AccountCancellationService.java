package com.jianye.resume.service;

import com.jianye.resume.dto.CancelAccountDTO;
import com.jianye.resume.security.LoginUser;

/**
 * 当前账号的注销及短信验证服务。
 *
 * @author Kevin2Leo
 * @since 2026-12-25
 */
public interface AccountCancellationService {

    /**
     * 向本人当前绑定的手机号发送注销专用验证码。
     *
     * @param user 当前认证主体
     * @param sessionId 当前会话标识
     * @param clientIp 请求来源地址
     */
    void requestCode(LoginUser user, String sessionId, String clientIp);

    /**
     * 核验注销请求，在同一事务中删除账号及其全部简历。
     *
     * @param user 当前认证主体
     * @param sessionId 当前会话标识
     * @param request 注销验证码和明确确认标记
     */
    void cancel(LoginUser user, String sessionId, CancelAccountDTO request);
}
