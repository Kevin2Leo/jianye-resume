package com.jianye.resume.config;

import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.crypto.password.Pbkdf2PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;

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
     * 保留默认的跨站请求防护，使用状态码向前端报告登录和退出结果。
     *
     * @param http 接口安全配置构建器
     * @return 接口安全过滤器链
     * @throws Exception 安全过滤器初始化失败
     */
    @Bean
    public SecurityFilterChain apiSecurity(HttpSecurity http) throws Exception {
        return http
                .authorizeHttpRequests(routes -> routes
                        .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                        .requestMatchers(HttpMethod.GET, "/api/auth/session").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/auth/register").anonymous()
                        .requestMatchers("/api/resumes", "/api/resumes/**", "/api/auth/legacy",
                                "/api/account/profile").hasRole("USER")
                        .anyRequest().denyAll())
                .requestCache(cache -> cache.disable())
                .exceptionHandling(errors -> errors.authenticationEntryPoint((request, response, exception) ->
                        response.setStatus(HttpServletResponse.SC_UNAUTHORIZED)))
                .formLogin(login -> login
                        .loginProcessingUrl("/api/auth/login")
                        .usernameParameter("phone")
                        .successHandler((request, response, auth) ->
                                response.setStatus(HttpServletResponse.SC_NO_CONTENT))
                        .failureHandler((request, response, exception) ->
                                response.setStatus(HttpServletResponse.SC_UNAUTHORIZED)))
                .logout(logout -> logout.logoutUrl("/api/auth/logout")
                        .logoutSuccessHandler((request, response, auth) ->
                                response.setStatus(HttpServletResponse.SC_NO_CONTENT)))
                .build();
    }
}
