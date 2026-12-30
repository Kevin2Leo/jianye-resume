package com.jianye.resume.vo;

import java.util.UUID;

/**
 * 仅在异地登录成功时返回的提醒，不包含原始 IP、手机号或会话凭据。
 *
 * @param accountId 供浏览器核对登录后的账号归属
 * @param currentLocation 本次登录的省市
 * @param currentLoginTime 本次登录时间，单位为 Unix 毫秒
 * @param previousLocation 上次登录的省市
 * @param previousLoginTime 上次登录时间，单位为 Unix 毫秒
 * @author Kevin2Leo
 * @since 2026-12-30
 */
public record LoginCityAlertVO(UUID accountId, String currentLocation, long currentLoginTime,
                               String previousLocation, long previousLoginTime) {
}
