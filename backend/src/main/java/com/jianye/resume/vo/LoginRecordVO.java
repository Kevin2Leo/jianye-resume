package com.jianye.resume.vo;

/**
 * 个人信息中展示的登录记录，不暴露账号标识、会话标识或原始请求头。
 *
 * @param loginTime 登录成功时间，单位为 Unix 毫秒
 * @param ip 服务端接收到的登录请求来源地址
 * @param ipLocation 根据登录 IP 离线解析的归属地，仅供参考
 * @param device 根据客户端标识识别的系统与浏览器
 * @author Kevin2Leo
 * @since 2026-12-25
 */
public record LoginRecordVO(long loginTime, String ip, String ipLocation, String device) {
}
