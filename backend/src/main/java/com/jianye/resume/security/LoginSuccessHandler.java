package com.jianye.resume.security;

import com.jianye.resume.service.LoginRecordService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.stereotype.Component;

/**
 * 两种登录方式都在登记会话后复核手机号，避免换号期间尚未完成的登录保留旧身份。
 *
 * @author Kevin2Leo
 * @since 2026-12-24
 */
@Component
public class LoginSuccessHandler implements AuthenticationSuccessHandler {

    private final LoginRecordService loginRecordService;
    private final SecurityContextLogoutHandler logoutHandler = new SecurityContextLogoutHandler();

    /**
     * 初始化登录确认处理器。
     *
     * @param loginRecordService 复核手机号并保存成功登录记录的服务
     */
    public LoginSuccessHandler(LoginRecordService loginRecordService) {
        this.loginRecordService = loginRecordService;
    }

    /** {@inheritDoc} */
    @Override
    public void onAuthenticationSuccess(HttpServletRequest request, HttpServletResponse response,
                                        Authentication authentication) {
        boolean confirmed = false;
        try {
            // 直接使用容器提供的来源地址，不采信客户端自行填写的转发头。
            String userAgent = request.getHeader(HttpHeaders.USER_AGENT);
            confirmed = authentication.getPrincipal() instanceof LoginUser user
                    && loginRecordService.confirmLogin(user, request.getRemoteAddr(), userAgent);
        } finally {
            // 此时认证上下文已经写入会话，复核失败或事务异常都不能留下有效的登录状态。
            if (!confirmed) {
                logoutHandler.logout(request, response, authentication);
            }
        }
        response.setStatus(confirmed ? HttpServletResponse.SC_NO_CONTENT : HttpServletResponse.SC_UNAUTHORIZED);
    }
}
