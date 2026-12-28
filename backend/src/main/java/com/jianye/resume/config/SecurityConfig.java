package com.jianye.resume.config;

import com.jianye.resume.security.LoginSuccessHandler;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.session.SessionRegistry;
import org.springframework.security.core.session.SessionRegistryImpl;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.DelegatingSecurityContextRepository;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.RequestAttributeSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.security.web.csrf.HttpSessionCsrfTokenRepository;
import org.springframework.security.web.session.HttpSessionEventPublisher;

/**
 * 会话认证、接口访问权限和密码编码配置。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
@Configuration
public class SecurityConfig {

    /** 密码随机盐的字节数，与已注册账号的编码参数保持一致。 */
    private static final int SALT_LENGTH = 16;

    /** 生成密码摘要的迭代次数。 */
    private static final int ITERATIONS = 600_000;

    /** 由 Spring 容器创建，认证依赖通过各配置方法注入。 */
    public SecurityConfig() {
    }

    /**
     * 提供注册与登录校验共用的密码编码器。
     *
     * @return 与已有账号兼容的编码器
     */
    @Bean
    public PasswordEncoder passwordEncoder() {
        return new Pbkdf2PasswordEncoder("", SALT_LENGTH, ITERATIONS,
                Pbkdf2PasswordEncoder.SecretKeyFactoryAlgorithm.PBKDF2WithHmacSHA256);
    }

    /**
     * 记录单实例中的登录会话，用于修改密码后让其他设备重新认证。
     *
     * @return 登录会话注册表
     */
    @Bean
    public SessionRegistry sessionRegistry() {
        return new SessionRegistryImpl();
    }

    /**
     * 将容器的会话销毁事件传给注册表，及时清理退出或超时的会话。
     *
     * @return 会话事件发布器
     */
    @Bean
    public HttpSessionEventPublisher sessionEventPublisher() {
        return new HttpSessionEventPublisher();
    }

    /**
     * 密码登录和验证码登录使用相同的会话存储。
     *
     * @return 请求和会话共享的认证上下文仓库
     */
    @Bean
    public SecurityContextRepository securityContextRepository() {
        return new DelegatingSecurityContextRepository(new RequestAttributeSecurityContextRepository(),
                new HttpSessionSecurityContextRepository());
    }

    /**
     * 两种登录方式都在认证成功后刷新防跨站请求令牌。
     *
     * @return 基于会话的令牌仓库
     */
    @Bean
    public CsrfTokenRepository csrfTokenRepository() {
        return new HttpSessionCsrfTokenRepository();
    }

    /**
     * 保留默认的跨站请求防护，使用状态码向前端报告登录和退出结果。
     *
     * @param http 接口安全配置构建器
     * @param sessions 当前实例的登录会话注册表
     * @param loginSuccessHandler 登录后复核当前手机号的处理器
     * @return 接口安全过滤器链
     * @throws Exception 安全过滤器初始化失败
     */
    @Bean
    public SecurityFilterChain apiSecurity(HttpSecurity http, SessionRegistry sessions,
                                           LoginSuccessHandler loginSuccessHandler) throws Exception {
        return http
                .securityContext(config -> config.securityContextRepository(securityContextRepository()))
                .csrf(config -> config.csrfTokenRepository(csrfTokenRepository()))
                .authorizeHttpRequests(routes -> routes
                        .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/auth/session").permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/account/login-records",
                                "/api/account/devices").hasRole("USER")
                        .requestMatchers(HttpMethod.POST, "/api/account/devices/{deviceId}/logout",
                                "/api/account/devices/logout-others").hasRole("USER")
                        .requestMatchers(HttpMethod.POST, "/api/account/cancel/code",
                                "/api/account/cancel").hasRole("USER")
                        .requestMatchers(HttpMethod.POST, "/api/auth/register", "/api/auth/register/code",
                                "/api/auth/login/code", "/api/auth/login/sms",
                                "/api/auth/password-reset/code", "/api/auth/password-reset").anonymous()
                        .requestMatchers("/api/resumes", "/api/resumes/**", "/api/auth/legacy",
                                "/api/account/profile", "/api/account/password",
                                "/api/account/phone/code", "/api/account/phone").hasRole("USER")
                        .anyRequest().denyAll())
                .sessionManagement(config -> config.maximumSessions(-1)
                        .sessionRegistry(sessions)
                        .expiredSessionStrategy(event ->
                                event.getResponse().setStatus(HttpServletResponse.SC_UNAUTHORIZED)))
                .requestCache(cache -> cache.disable())
                .exceptionHandling(errors -> errors.authenticationEntryPoint((request, response, exception) ->
                        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED)))
                .formLogin(login -> login
                        .loginProcessingUrl("/api/auth/login")
                        .usernameParameter("phone")
                        .successHandler(loginSuccessHandler)
                        .failureHandler((request, response, exception) ->
                                response.setStatus(HttpServletResponse.SC_UNAUTHORIZED)))
                .logout(logout -> logout.logoutUrl("/api/auth/logout")
                        .logoutSuccessHandler((request, response, auth) ->
                                response.setStatus(HttpServletResponse.SC_NO_CONTENT)))
                .build();
    }
}
