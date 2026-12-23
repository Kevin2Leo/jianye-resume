package com.jianye.resume.controller;

import java.util.UUID;

import com.jianye.resume.dto.AccountProfileDTO;
import com.jianye.resume.security.LoginUser;
import com.jianye.resume.service.AccountService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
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
@RequestMapping("/api/account/profile")
public class AccountController {

    private final AccountService accountService;

    /**
     * 初始化个人信息接口。
     *
     * @param accountService 账号服务
     */
    public AccountController(AccountService accountService) {
        this.accountService = accountService;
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
     * 个人信息按需查询，不在登录响应中携带邮箱。
     *
     * @param user 当前登录账号
     * @return 允许编辑的个人信息
     */
    @GetMapping
    public AccountProfileDTO getProfile(@AuthenticationPrincipal LoginUser user) {
        return new AccountProfileDTO(accountService.getContactEmail(user.getId()));
    }

    /**
     * 更新当前账号的个人信息。
     *
     * @param user 当前登录账号
     * @param profile 已校验的联系邮箱
     */
    @PutMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updateProfile(@AuthenticationPrincipal LoginUser user,
                              @RequestBody @Valid AccountProfileDTO profile) {
        accountService.updateContactEmail(user.getId(), profile.email());
    }
}
