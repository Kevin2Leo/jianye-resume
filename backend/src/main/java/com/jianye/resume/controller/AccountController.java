package com.jianye.resume.controller;

import java.util.List;
import java.util.UUID;

import com.jianye.resume.dto.AccountProfileDTO;
import com.jianye.resume.dto.CancelAccountDTO;
import com.jianye.resume.dto.ChangePasswordDTO;
import com.jianye.resume.dto.ChangePhoneDTO;
import com.jianye.resume.dto.PhoneChangeCodeDTO;
import com.jianye.resume.security.LoginUser;
import com.jianye.resume.service.AccountCancellationService;
import com.jianye.resume.service.AccountService;
import com.jianye.resume.service.LoginDeviceService;
import com.jianye.resume.service.LoginRecordService;
import com.jianye.resume.service.PhoneChangeService;
import com.jianye.resume.vo.LoginDeviceVO;
import com.jianye.resume.vo.LoginRecordVO;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.session.SessionInformation;
import org.springframework.security.core.session.SessionRegistry;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * 个人信息只属于当前登录账号，与各份简历中的公开联系方式分开保存。
 *
 * @author Kevin2Leo
 * @since 2026-12-23
 */
@RestController
@RequestMapping("/api/account")
public class AccountController {

    private final AccountService accountService;
    private final LoginDeviceService loginDeviceService;
    private final LoginRecordService loginRecordService;
    private final AccountCancellationService cancellationService;
    private final PhoneChangeService phoneChangeService;
    private final SessionRegistry sessions;
    private final SecurityContextLogoutHandler logoutHandler = new SecurityContextLogoutHandler();

    /**
     * 初始化个人信息接口。
     *
     * @param accountService 账号服务
     * @param phoneChangeService 登录手机号换绑服务
     * @param cancellationService 账号注销服务
     * @param loginRecordService 登录记录查询服务
     * @param loginDeviceService 登录设备管理服务
     * @param sessions 当前实例的登录会话注册表
     */
    public AccountController(AccountService accountService, PhoneChangeService phoneChangeService,
                             AccountCancellationService cancellationService, LoginRecordService loginRecordService,
                             LoginDeviceService loginDeviceService, SessionRegistry sessions) {
        this.accountService = accountService;
        this.loginDeviceService = loginDeviceService;
        this.loginRecordService = loginRecordService;
        this.cancellationService = cancellationService;
        this.phoneChangeService = phoneChangeService;
        this.sessions = sessions;
    }

    /**
     * 其他标签页切换登录账号后，旧页面不能读写新账号的个人信息。
     *
     * @param user 当前登录账号
     * @param expectedId 页面打开时的账号标识
     */
    @ModelAttribute
    public void checkTab(@AuthenticationPrincipal LoginUser user,
                         @RequestHeader("X-Jianye-Account") UUID expectedId) {
        if (!user.getId().equals(expectedId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
    }

    /**
     * 只使用当前认证身份查询登录记录，前端不能指定其他账号。
     *
     * @param user 当前登录账号
     * @return 按登录顺序倒序排列的本人登录记录
     */
    @GetMapping("/login-records")
    public List<LoginRecordVO> listLoginRecords(@AuthenticationPrincipal LoginUser user) {
        return loginRecordService.listRecent(user.getId());
    }

    /**
     * 查询当前账号仍然有效的登录设备。
     *
     * @param user 当前登录账号
     * @param session 发起查询的会话
     * @return 当前设备在前的在线设备列表
     */
    @GetMapping("/devices")
    public List<LoginDeviceVO> listDevices(@AuthenticationPrincipal LoginUser user, HttpSession session) {
        return loginDeviceService.listOnline(user, session.getId());
    }

    /**
     * 退出本人指定的其他设备。
     *
     * @param user 当前登录账号
     * @param session 需要保留的当前会话
     * @param deviceId 目标设备标识
     */
    @PostMapping("/devices/{deviceId}/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logoutDevice(@AuthenticationPrincipal LoginUser user, HttpSession session,
                             @PathVariable("deviceId") UUID deviceId) {
        loginDeviceService.logoutDevice(user, session.getId(), deviceId);
    }

    /**
     * 仅保留当前会话，其他设备需要重新登录。
     *
     * @param user 当前登录账号
     * @param session 发起请求的会话
     */
    @PostMapping("/devices/logout-others")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logoutOtherDevices(@AuthenticationPrincipal LoginUser user, HttpSession session) {
        loginDeviceService.logoutOthers(user, session.getId());
    }

    /**
     * 个人资料按需查询，登录会话中不携带邮箱、昵称和头像。
     *
     * @param user 当前登录账号
     * @return 允许编辑的个人信息
     */
    @GetMapping("/profile")
    public AccountProfileDTO getProfile(@AuthenticationPrincipal LoginUser user) {
        return accountService.getProfile(user.getId());
    }

    /**
     * 更新当前账号的个人信息。
     *
     * @param user 当前登录账号
     * @param profile 当前账号的可编辑资料
     */
    @PutMapping("/profile")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updateProfile(@AuthenticationPrincipal LoginUser user,
                              @RequestBody @Valid AccountProfileDTO profile) {
        accountService.updateProfile(user.getId(), profile);
    }

    /**
     * 向原手机号或待绑定的新手机号发送验证码，不在响应中返回验证码。
     *
     * @param user 当前登录账号
     * @param http 登录会话及请求来源
     * @param request 新手机号和接收方
     */
    @PostMapping("/phone/code")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void requestPhoneCode(@AuthenticationPrincipal LoginUser user, HttpServletRequest http,
                                 @RequestBody @Valid PhoneChangeCodeDTO request) {
        phoneChangeService.requestCode(user, http.getSession().getId(), request, http.getRemoteAddr());
    }

    /**
     * 换号成功后退出本次登录，同时使其他设备上的旧会话失效。
     *
     * @param user 当前登录账号
     * @param authentication 当前认证信息
     * @param http 当前请求
     * @param response 退出会话的响应
     * @param request 新手机号及两条验证码
     */
    @PutMapping("/phone")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void changePhone(@AuthenticationPrincipal LoginUser user, Authentication authentication,
                            HttpServletRequest http, HttpServletResponse response,
                            @RequestBody @Valid ChangePhoneDTO request) {
        phoneChangeService.changePhone(user, http.getSession().getId(), request);
        logoutAll(user, authentication, http, response);
    }

    /**
     * 向当前绑定手机号投递注销验证码，响应中不包含验证码。
     *
     * @param user 当前登录账号
     * @param http 提供当前会话与请求来源
     */
    @PostMapping("/cancel/code")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void requestCancellationCode(@AuthenticationPrincipal LoginUser user, HttpServletRequest http) {
        cancellationService.requestCode(user, http.getSession().getId(), http.getRemoteAddr());
    }

    /**
     * 账号和关联数据删除成功后，结束当前会话并使所有其他设备的旧会话失效。
     *
     * @param user 当前登录账号
     * @param authentication 当前认证信息
     * @param http 当前请求
     * @param response 退出会话的响应
     * @param request 注销验证码和用户确认标记
     */
    @PostMapping("/cancel")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancelAccount(@AuthenticationPrincipal LoginUser user, Authentication authentication,
                              HttpServletRequest http, HttpServletResponse response,
                              @RequestBody @Valid CancelAccountDTO request) {
        cancellationService.cancel(user, http.getSession().getId(), request);
        logoutAll(user, authentication, http, response);
    }

    /** 换号和注销均需在业务成功后结束所有已登录会话。 */
    private void logoutAll(LoginUser user, Authentication authentication, HttpServletRequest http,
                           HttpServletResponse response) {
        sessions.getAllSessions(user, false).forEach(SessionInformation::expireNow);
        logoutHandler.logout(http, response, authentication);
    }

    /**
     * 修改密码后保留发起请求的会话，其他设备下次访问时需重新登录。
     *
     * @param user 当前登录账号
     * @param session 发起请求的会话
     * @param request 原密码和两次输入的新密码
     */
    @PutMapping("/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void changePassword(@AuthenticationPrincipal LoginUser user, HttpSession session,
                               @RequestBody @Valid ChangePasswordDTO request) {
        accountService.changePassword(user.getId(), request.currentPassword(),
                request.newPassword(), request.confirmPassword());
        loginDeviceService.logoutOthers(user, session.getId());
    }
}
