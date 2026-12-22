package com.jianye.resume.vo;

import java.util.UUID;

/**
 * 会话对外展示的账号资料，不含密码摘要。
 *
 * @param id 账号标识
 * @param email 登录邮箱
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public record UserVO(UUID id, String email) {
}
