package com.jianye.resume.service;

/**
 * 登录记录和在线设备共用的 IP 归属地查询服务。
 *
 * @author Kevin2Leo
 * @since 2026-12-29
 */
public interface IpLocationService {

    /**
     * 仅根据服务端记录的 IP 在本地查询，不对外发送登录地址。
     *
     * @param ip 登录时的 IPv4 或 IPv6 地址
     * @return 可展示的归属地，回环和内网地址单独标识，无法确定时返回“未知”
     */
    String locate(String ip);
}
