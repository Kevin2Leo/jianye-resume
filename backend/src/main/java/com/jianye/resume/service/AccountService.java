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
     * 使用手机号注册账号，数据库只保存密码摘要。
     *
     * @param phone 通过格式校验的手机号
     * @param password 用户设置的密码
     * @throws BusinessException 手机号已被注册
     */
    void register(String phone, String password);

    /**
     * 按唯一登录手机号查找认证主体。
     *
     * @param phone 登录手机号
     * @return 供 Spring Security 校验的认证主体
     * @throws UsernameNotFoundException 账号不存在
     */
    @Override
    LoginUser loadUserByUsername(String phone);
}
