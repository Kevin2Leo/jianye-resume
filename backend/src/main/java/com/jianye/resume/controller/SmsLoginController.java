package com.jianye.resume.controller;

import java.io.IOException;

import com.jianye.resume.dto.LoginCodeDTO;
import com.jianye.resume.dto.SmsLoginDTO;
import com.jianye.resume.security.LoginUser;
import com.jianye.resume.security.SmsLoginSession;
import com.jianye.resume.service.AccountService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * 手机验证码登录接口，仅允许未登录的浏览器会话访问。
 *
 * @author Kevin2Leo
 * @since 2026-12-24
 */
@RestController
@RequestMapping("/api/auth/login")
public class SmsLoginController {

    private final AccountService accountService;
    private final SmsLoginSession loginSession;

    /**
     * 初始化验证码登录接口。
     *
     * @param accountService 账号认证服务
     * @param loginSession 登录会话管理
     */
    public SmsLoginController(AccountService accountService, SmsLoginSession loginSession) {
        this.accountService = accountService;
        this.loginSession = loginSession;
    }

    /**
     * 申请登录验证码。已注册与未注册手机号返回相同的受理结果。
     *
     * @param request 登录手机号
     * @param http 获取请求来源地址
     */
    @PostMapping("/code")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void requestCode(@RequestBody @Valid LoginCodeDTO request, HttpServletRequest http) {
        accountService.requestLoginCode(request.phone(), http.getRemoteAddr());
    }

    /**
     * 验证通过后建立登录会话，前端重新获取账号和防跨站请求令牌。
     *
     * @param values 手机号和登录验证码
     * @param request 当前请求
     * @param response 登录响应
     * @throws IOException 登录提醒写入响应失败
     */
    @PostMapping("/sms")
    public void login(@RequestBody @Valid SmsLoginDTO values, HttpServletRequest request,
                      HttpServletResponse response) throws IOException {
        LoginUser user = accountService.authenticateByCode(values.phone(), values.code());
        loginSession.start(user, request, response);
    }
}
