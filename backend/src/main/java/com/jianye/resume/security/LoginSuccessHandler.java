package com.jianye.resume.security;

import java.io.IOException;

import com.jianye.resume.service.LoginRecordService;
import com.jianye.resume.service.LoginRecordService.LoginResult;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/**
 * 两种登录方式都在登记会话后复核手机号，避免换号期间尚未完成的登录保留旧身份。
 *
 * @author Kevin2Leo
 * @since 2026-12-24
 */
@Component
public class LoginSuccessHandler implements AuthenticationSuccessHandler {

    private final LoginRecordService loginRecordService;
    private final ObjectMapper objectMapper;
    private final SecurityContextLogoutHandler logoutHandler = new SecurityContextLogoutHandler();

    /**
     * 初始化登录确认处理器。
     *
     * @param loginRecordService 复核手机号并保存成功登录记录的服务
     * @param objectMapper 与业务接口共用的 JSON 序列化器
     */
    public LoginSuccessHandler(LoginRecordService loginRecordService, ObjectMapper objectMapper) {
        this.loginRecordService = loginRecordService;
        this.objectMapper = objectMapper;
    }

    /** {@inheritDoc} */
    @Override
    public void onAuthenticationSuccess(HttpServletRequest request, HttpServletResponse response,
                                        Authentication authentication) throws IOException {
        LoginResult result = new LoginResult(false, null);
        try {
            // 直接使用容器提供的来源地址，不采信客户端自行填写的转发头。
            if (authentication.getPrincipal() instanceof LoginUser user) {
                result = loginRecordService.confirmLogin(user, request.getRemoteAddr(),
                        request.getHeader(HttpHeaders.USER_AGENT));
            }
        } finally {
            // 此时认证上下文已经写入会话，复核失败或事务异常都不能留下有效的登录状态。
            if (!result.confirmed()) {
                logoutHandler.logout(request, response, authentication);
            }
        }
        if (!result.confirmed()) {
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
        } else if (result.alert() == null) {
            response.setStatus(HttpServletResponse.SC_NO_CONTENT);
        } else {
            // 提醒只随登录响应返回，刷新页面或其他标签页检查会话均不会重复获取。
            response.setStatus(HttpServletResponse.SC_OK);
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            objectMapper.writeValue(response.getOutputStream(), result.alert());
        }
    }
}
