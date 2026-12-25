package com.jianye.resume.service;

import java.util.List;
import java.util.UUID;

import com.jianye.resume.security.LoginUser;
import com.jianye.resume.vo.LoginRecordVO;

/**
 * 登录确认和本人登录历史查询。
 *
 * @author Kevin2Leo
 * @since 2026-12-25
 */
public interface LoginRecordService {

    /**
     * 在登记登录会话后复核账号绑定，并记录本次成功登录。
     *
     * @param user 已认证的账号
     * @param ip 服务端获取的请求来源地址
     * @param userAgent 客户端声明的设备信息，仅用于提取展示名称
     * @return 认证期间未发生换号或注销时返回 true
     */
    boolean confirmLogin(LoginUser user, String ip, String userAgent);

    /**
     * 获取本人的最近登录记录。
     *
     * @param accountId 认证主体中的账号标识
     * @return 最近的成功登录，按登录顺序倒序排列
     */
    List<LoginRecordVO> listRecent(UUID accountId);
}
