package com.jianye.resume.event;

import java.util.UUID;

/**
 * 注销事务提交后用于清理简历缓存，不包含手机号、验证码或简历内容。
 *
 * @param accountId 已注销的账号标识
 * @author Kevin2Leo
 * @since 2026-12-25
 */
public record AccountCancelledEvent(UUID accountId) {
}
