package com.jianye.resume.controller;

import java.util.UUID;

import com.jianye.resume.dto.RegisterCodeDTO;
import com.jianye.resume.dto.RegisterDTO;
import com.jianye.resume.security.LoginUser;
import com.jianye.resume.service.AccountService;
import com.jianye.resume.service.LegacyImportService;
import com.jianye.resume.vo.LegacyImportVO;
import com.jianye.resume.vo.SessionVO;
import com.jianye.resume.vo.UserVO;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * 处理注册、会话查询和旧版简历领取。登录与退出由 Spring Security 过滤器处理。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    /** 原浏览器持有的匿名工作区凭据名称。 */
    private static final String WORKSPACE_COOKIE = "jianye_workspace";

    /** 账号注册服务。 */
    private final AccountService accountService;

    /** 旧版简历迁移服务。 */
    private final LegacyImportService legacyImportService;

    /**
     * 初始化账号和匿名工作区的接口入口。
     *
     * @param accountService 账号服务
     * @param legacyImportService 旧版简历迁移服务
     */
    public AuthController(AccountService accountService, LegacyImportService legacyImportService) {
        this.accountService = accountService;
        this.legacyImportService = legacyImportService;
    }

    /**
     * 查询当前会话。只有登录后才能查看可领取的旧版简历数量。
     *
     * @param user 当前认证主体，匿名访问时为空
     * @param csrfToken 当前会话的防跨站请求令牌
     * @param workspaceId 原浏览器的匿名工作区标识，可能为空
     * @return 会话信息
     */
    @GetMapping("/session")
    public SessionVO getSession(@AuthenticationPrincipal LoginUser user, CsrfToken csrfToken,
                                @CookieValue(name = WORKSPACE_COOKIE, required = false) UUID workspaceId) {
        int passwordMinLength = accountService.getPasswordMinLength();
        boolean localSmsEnabled = accountService.isLocalSmsEnabled();
        if (user == null) {
            return new SessionVO(null, csrfToken.getToken(), 0, passwordMinLength, localSmsEnabled);
        }
        int count = workspaceId == null ? 0 : legacyImportService.countUnclaimed(workspaceId);
        return new SessionVO(new UserVO(user.getId(), user.getUsername()), csrfToken.getToken(),
                count, passwordMinLength, localSmsEnabled);
    }

    /**
     * 请求注册验证码，不在响应中返回验证码或注册状态。
     *
     * @param request 待注册手机号
     * @param http 获取请求来源地址
     */
    @PostMapping("/register/code")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void requestRegistrationCode(@RequestBody @Valid RegisterCodeDTO request, HttpServletRequest http) {
        accountService.requestRegistrationCode(request.phone(), http.getRemoteAddr());
    }

    /**
     * 校验注册验证码并创建普通用户账号。
     *
     * @param request 手机号、验证码和密码
     */
    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public void register(@RequestBody @Valid RegisterDTO request) {
        accountService.register(request.phone(), request.code(), request.password());
    }

    /**
     * 用户确认后，将原浏览器中的匿名简历迁入当前账号。
     *
     * @param user 当前认证主体
     * @param workspaceId 原浏览器的匿名工作区标识
     * @return 成功迁入的简历数量
     */
    @PostMapping("/legacy")
    public LegacyImportVO claim(@AuthenticationPrincipal LoginUser user,
                                @CookieValue(name = WORKSPACE_COOKIE) UUID workspaceId) {
        return new LegacyImportVO(legacyImportService.claim(workspaceId, user.getId()));
    }
}
