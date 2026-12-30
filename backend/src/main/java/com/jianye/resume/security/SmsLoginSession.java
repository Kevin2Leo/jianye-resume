package com.jianye.resume.security;

import java.io.IOException;
import java.util.List;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.session.SessionRegistry;
import org.springframework.security.web.authentication.preauth.PreAuthenticatedAuthenticationToken;
import org.springframework.security.web.authentication.session.ChangeSessionIdAuthenticationStrategy;
import org.springframework.security.web.authentication.session.CompositeSessionAuthenticationStrategy;
import org.springframework.security.web.authentication.session.RegisterSessionAuthenticationStrategy;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfAuthenticationStrategy;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.stereotype.Component;

/**
 * 将已核销登录验证码的用户接入 Spring Security 的会话管理。
 *
 * @author Kevin2Leo
 * @since 2026-12-24
 */
@Component
public class SmsLoginSession {

    private final SecurityContextRepository contexts;
    private final SessionAuthenticationStrategy strategy;
    private final LoginSuccessHandler successHandler;

    /**
     * 验证码登录不经过密码表单过滤器，需在保存身份前执行会话保护和登记。
     *
     * @param contexts 两种登录方式共用的认证上下文仓库
     * @param tokens 会话的防跨站请求令牌仓库
     * @param sessions 用于改密和找回密码后使旧登录失效的会话注册表
     * @param successHandler 登录后复核账号绑定的处理器
     */
    public SmsLoginSession(SecurityContextRepository contexts, CsrfTokenRepository tokens, SessionRegistry sessions,
                           LoginSuccessHandler successHandler) {
        this.successHandler = successHandler;
        this.contexts = contexts;
        this.strategy = new CompositeSessionAuthenticationStrategy(List.of(
                new ChangeSessionIdAuthenticationStrategy(),
                new CsrfAuthenticationStrategy(tokens),
                new RegisterSessionAuthenticationStrategy(sessions)));
    }

    /**
     * 为已通过短信验证的账号创建登录会话，不在会话中保存验证码。
     *
     * @param user 服务层已认证的账号
     * @param request 当前登录请求
     * @param response 用于更新会话 Cookie 的响应
     * @throws IOException 登录提醒写入响应失败
     */
    public void start(LoginUser user, HttpServletRequest request, HttpServletResponse response) throws IOException {
        var authentication = new PreAuthenticatedAuthenticationToken(user, null, user.getAuthorities());
        strategy.onAuthentication(authentication, request, response);
        var context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        contexts.saveContext(context, request, response);
        successHandler.onAuthenticationSuccess(request, response, authentication);
    }
}
