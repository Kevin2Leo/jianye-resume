package com.jianye.resume.mapper;

import java.util.List;
import java.util.Optional;

import com.jianye.resume.dto.ResumeIndexDTO;
import com.jianye.resume.dto.ResumeSummaryDTO;
import org.apache.ibatis.annotations.Param;

/**
 * 简历持久层。所有操作都显式传入账号标识，避免仅凭简历主键读写。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public interface ResumeMapper {

    /**
     * 注销时按归属清除账号的全部简历，包括回收站。
     *
     * @param ownerId 已验证的账号标识
     * @return 删除的简历数
     */
    int deleteByOwner(@Param("ownerId") String ownerId);

    /**
     * 按保存时间倒序查询账号下的简历索引，包含回收站。
     *
     * @param ownerId 账号标识
     * @return 简历标识与版本列表
     */
    List<ResumeIndexDTO> listByOwner(@Param("ownerId") String ownerId);

    /**
     * 从已存储的摘要列读取当前账号的列表，避免逐份查询正文。
     *
     * @param ownerId 已认证的账号标识
     * @return 包含回收站的简历摘要
     */
    List<ResumeSummaryDTO> listSummariesByOwner(@Param("ownerId") String ownerId);

    /**
     * 同时校验简历归属并取回最新版本。
     *
     * @param ownerId 账号标识
     * @param resumeId 简历标识
     * @return 当前版本，简历不存在或不属于该账号时为空
     */
    Optional<Long> getRevision(@Param("ownerId") String ownerId, @Param("resumeId") String resumeId);

    /**
     * 只读取指定版本的正文，防止将新内容写入旧版本缓存。
     *
     * @param ownerId 账号标识
     * @param resumeId 简历标识
     * @param revision 已确认归属的版本号
     * @return 简历正文，版本已变化时为空
     */
    Optional<String> getPayload(@Param("ownerId") String ownerId, @Param("resumeId") String resumeId,
                                @Param("revision") long revision);

    /**
     * 创建版本号为 1 的简历。
     *
     * @param ownerId 账号标识
     * @param resumeId 简历标识
     * @param payload 序列化后的简历正文
     * @return 新增行数
     * @throws org.springframework.dao.DuplicateKeyException 简历标识已存在
     */
    int insertResume(@Param("ownerId") String ownerId, @Param("resumeId") String resumeId,
                     @Param("payload") String payload);

    /**
     * 仅在账号和原版本同时匹配时保存正文并递增版本号。
     *
     * @param ownerId 账号标识
     * @param resumeId 简历标识
     * @param baseRevision 客户端编辑所依据的版本
     * @param payload 序列化后的简历正文
     * @return 更新行数，条件不匹配时为 0
     */
    int updateByRevision(@Param("ownerId") String ownerId, @Param("resumeId") String resumeId,
                         @Param("baseRevision") long baseRevision, @Param("payload") String payload);
}
