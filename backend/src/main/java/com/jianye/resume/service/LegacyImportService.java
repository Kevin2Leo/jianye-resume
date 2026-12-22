package com.jianye.resume.service;

import java.util.UUID;

import com.jianye.resume.exception.BusinessException;

/**
 * 旧版匿名工作区向登录账号的一次性迁移接口。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public interface LegacyImportService {

    /**
     * 统计原浏览器中尚未迁入账号的简历。
     *
     * @param workspaceId 匿名工作区标识
     * @return 可领取的简历数量
     */
    int countUnclaimed(UUID workspaceId);

    /**
     * 将指定工作区内未领取的简历整批迁入当前账号。
     *
     * @param workspaceId 匿名工作区标识
     * @param ownerId 当前账号标识
     * @return 迁入数量，工作区已被领取时返回 0
     * @throws BusinessException 目标表中存在相同简历标识，整批迁移回滚
     */
    int claim(UUID workspaceId, UUID ownerId);
}
