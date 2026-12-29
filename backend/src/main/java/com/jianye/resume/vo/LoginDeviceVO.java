package com.jianye.resume.vo;

import java.util.UUID;

/**
 * 当前账号的有效登录会话，只返回设备管理所需的展示信息。
 *
 * @param deviceId 独立的设备标识，不能用于登录
 * @param device 系统和浏览器名称
 * @param ip 本次登录来源地址
 * @param ipLocation 登录时的 IP 归属地，不代表设备当前所在位置
 * @param loginTime 登录时间戳，单位为毫秒
 * @param lastActiveTime 最近一次请求时间戳，单位为毫秒
 * @param current 是否为发起查询的设备
 * @author Kevin2Leo
 * @since 2026-12-28
 */
public record LoginDeviceVO(UUID deviceId, String device, String ip, String ipLocation, long loginTime,
                            long lastActiveTime, boolean current) {
}
