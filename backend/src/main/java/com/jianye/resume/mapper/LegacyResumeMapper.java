package com.jianye.resume.mapper;

import org.apache.ibatis.annotations.Param;

/**
 * 旧版匿名工作区的领取及批量迁移操作。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public interface LegacyResumeMapper {

    /**
     * 仅删除已被注销账号领取的历史副本，保留其他账号和未领取的简历。
     *
     * @param ownerId 已验证的账号标识
     * @return 删除的历史副本数
     */
    int deleteClaimedBy(@Param("ownerId") String ownerId);

    /**
     * 查询工作区内可领取的简历数。
     *
     * @param workspaceId 原浏览器工作区标识
     * @return 未领取的简历数
     */
    int countUnclaimed(@Param("workspaceId") String workspaceId);

    /**
     * 为尚未领取的记录设置领取账号。
     *
     * @param workspaceId 原浏览器工作区标识
     * @param ownerId 当前账号标识
     * @return 本次成功标记的行数
     */
    int updateClaimedBy(@Param("workspaceId") String workspaceId, @Param("ownerId") String ownerId);

    /**
     * 复制指定工作区中由当前账号领取的简历，保留版本及保存时间。
     *
     * @param workspaceId 原浏览器工作区标识
     * @param ownerId 当前账号标识
     * @return 实际迁入的行数
     * @throws org.springframework.dao.DuplicateKeyException 目标库存在相同简历标识
     */
    int insertClaimedResumes(@Param("workspaceId") String workspaceId, @Param("ownerId") String ownerId);
}
