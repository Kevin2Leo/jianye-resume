package com.jianye.resume.controller;

import com.jianye.resume.dto.ResetCodeDTO;
import com.jianye.resume.dto.ResetPasswordDTO;
import com.jianye.resume.service.PasswordResetService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * 匿名用户找回密码，两个写接口都保留会话的跨站请求防护。
 *
 * @author Kevin2Leo
 * @since 2026-12-24
 */
@RestController
@RequestMapping("/api/auth/password-reset")
public class PasswordResetController {

    private final PasswordResetService passwordResetService;

    /**
     * 初始化找回密码接口。
     *
     * @param passwordResetService 找回密码服务
     */
    public PasswordResetController(PasswordResetService passwordResetService) {
        this.passwordResetService = passwordResetService;
    }

    /**
     * 不论手机号是否注册都返回相同的受理结果。
     *
     * @param request 登录手机号
     * @param http 获取来源地址的请求
     */
    @PostMapping("/code")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void requestCode(@RequestBody @Valid ResetCodeDTO request, HttpServletRequest http) {
        passwordResetService.requestCode(request.phone(), http.getRemoteAddr());
    }

    /**
     * 验证手机号归属后重置密码，不自动登录。
     *
     * @param request 手机号、验证码和两次输入的新密码
     */
    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void resetPassword(@RequestBody @Valid ResetPasswordDTO request) {
        passwordResetService.resetPassword(request);
    }
}
