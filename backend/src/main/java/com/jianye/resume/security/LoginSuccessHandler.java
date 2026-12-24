package com.jianye.resume.security;

import com.jianye.resume.service.AccountService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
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

    private final AccountService accountService;
    private final SecurityContextLogoutHandler logoutHandler = new SecurityContextLogoutHandler();

    /**
     * 初始化登录确认处理器。
     *
     * @param accountService 校验当前登录手机号的账号服务
     */
    public LoginSuccessHandler(AccountService accountService) {
        this.accountService = accountService;
    }

    /** {@inheritDoc} */
    @Override
    public void onAuthenticationSuccess(HttpServletRequest request, HttpServletResponse response,
                                        Authentication authentication) {
        boolean confirmed = false;
        try {
            confirmed = authentication.getPrincipal() instanceof LoginUser user
                    && accountService.isPhoneBound(user.getId(), user.getUsername());
        } finally {
            // 此时认证上下文已经写入会话，校验失败或查询异常都不能留下有效的登录状态。
            if (!confirmed) {
                logoutHandler.logout(request, response, authentication);
            }
        }
        response.setStatus(confirmed ? HttpServletResponse.SC_NO_CONTENT : HttpServletResponse.SC_UNAUTHORIZED);
    }
}
