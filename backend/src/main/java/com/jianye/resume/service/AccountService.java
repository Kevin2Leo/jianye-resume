package com.jianye.resume.service;

import java.util.UUID;

import com.jianye.resume.dto.AccountProfileDTO;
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
     * 获取注册与修改密码共用的长度要求。
     *
     * @return 当前环境的最短密码长度
     */
    int getPasswordMinLength();

    /**
     * 查询本机模拟短信是否可用。
     *
     * @return 是否启用注册、登录、换号、找回密码及账号注销的模拟短信
     */
    boolean isLocalSmsEnabled();

    /**
     * 认证完成时核对当前账号和手机号的绑定关系。
     *
     * @param accountId 账号标识
     * @param phone 认证时使用的手机号
     * @return 当前绑定是否仍然有效
     */
    boolean isPhoneBound(UUID accountId, String phone);

    /**
     * 向未注册的手机号发送注册验证码。
     *
     * @param phone 待注册手机号
     * @param clientIp 请求来源地址
     */
    void requestRegistrationCode(String phone, String clientIp);

    /**
     * 使用手机号注册账号，数据库只保存密码摘要。
     *
     * @param phone 通过格式校验的手机号
     * @param code 本次注册的验证码
     * @param password 用户设置的密码
     * @throws BusinessException 验证码无效、短信服务不可用、手机号被占用或密码不符合要求
     */
    void register(String phone, String code, String password);

    /**
     * 向已注册的手机号发送登录验证码，未知号码仅参与限流。
     *
     * @param phone 登录手机号
     * @param clientIp 请求来源地址
     */
    void requestLoginCode(String phone, String clientIp);

    /**
     * 校验当前手机号的登录验证码，不自动创建账号。
     *
     * @param phone 登录手机号
     * @param code 六位登录验证码
     * @return 通过校验的账号主体，不包含密码和验证码
     * @throws BusinessException 验证码无效或短信服务不可用
     */
    LoginUser authenticateByCode(String phone, String code);

    /**
     * 按唯一登录手机号查找认证主体。
     *
     * @param phone 登录手机号
     * @return 供 Spring Security 校验的认证主体
     * @throws UsernameNotFoundException 账号不存在
     */
    @Override
    LoginUser loadUserByUsername(String phone);

    /**
     * 查询当前账号的资料。
     *
     * @param accountId 认证主体中的账号标识
     * @return 联系邮箱、昵称和头像
     */
    AccountProfileDTO getProfile(UUID accountId);

    /**
     * 更新个人资料，不修改登录凭据和已有简历。
     *
     * @param accountId 认证主体中的账号标识
     * @param profile 当前账号的可编辑资料
     */
    void updateProfile(UUID accountId, AccountProfileDTO profile);

    /**
     * 校验原密码后更新当前账号的密码。
     *
     * @param accountId 认证主体中的账号标识
     * @param currentPassword 原密码
     * @param newPassword 新密码
     * @param confirmPassword 再次输入的新密码
     * @throws BusinessException 原密码错误、新密码无效或密码已被其他请求修改
     */
    void changePassword(UUID accountId, String currentPassword, String newPassword, String confirmPassword);
}
