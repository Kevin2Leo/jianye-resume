package com.jianye.resume.entity;

/**
 * 登录记录查询结果，归属地由服务层根据原始 IP 动态解析。
 *
 * @param loginTime 成功登录时间戳，单位为毫秒
 * @param ip 登录来源地址
 * @param device 系统和浏览器名称
 * @author Kevin2Leo
 * @since 2026-12-29
 */
public record LoginRecordDO(long loginTime, String ip, String device) {
}
