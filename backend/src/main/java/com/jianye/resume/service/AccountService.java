package com.jianye.resume.service;

import com.jianye.resume.exception.BusinessException;
import com.jianye.resume.security.LoginUser;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;

/**
 * 账号注册与 Spring Security 登录认证接口。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public interface AccountService extends UserDetailsService {

    /**
     * 使用邮箱注册账号，数据库只保存密码摘要。
     *
     * @param email 通过格式校验的邮箱
     * @param password 用户设置的密码
     * @throws BusinessException 邮箱已被注册
     */
    void register(String email, String password);

    /**
     * 按登录邮箱查找认证主体，邮箱大小写不敏感。
     *
     * @param email 登录邮箱
     * @return 供 Spring Security 校验的认证主体
     * @throws UsernameNotFoundException 账号不存在
     */
    @Override
    LoginUser loadUserByUsername(String email);
}
