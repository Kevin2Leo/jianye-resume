package com.jianye.resume.service;

import java.util.List;
import java.util.UUID;

import com.jianye.resume.dto.ResumeDocumentDTO;
import com.jianye.resume.dto.ResumeIndexDTO;
import com.jianye.resume.dto.ResumeSummaryDTO;
import com.jianye.resume.exception.BusinessException;
import com.jianye.resume.vo.ResumeSnapshotVO;

/**
 * 简历管理接口。所有操作的账号标识均来自已认证的会话。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public interface ResumeService {

    /**
     * 查询账号下全部简历的标识和版本，包含回收站。
     *
     * @param ownerId 当前账号标识
     * @return 按保存时间倒序排列的简历索引
     */
    List<ResumeIndexDTO> listResumes(UUID ownerId);

    /**
     * 查询列表展示和搜索所需的字段，不加载简历正文。
     *
     * @param ownerId 当前账号标识
     * @return 当前账号下按保存时间倒序排列的摘要
     */
    List<ResumeSummaryDTO> listSummaries(UUID ownerId);

    /**
     * 读取同一版本的简历正文和版本号。
     *
     * @param ownerId 当前账号标识
     * @param resumeId 简历标识
     * @return 当前账号可见的简历快照
     * @throws BusinessException 简历不可见或连续读取时版本发生变化
     */
    ResumeSnapshotVO getResume(UUID ownerId, UUID resumeId);

    /**
     * 新建或按版本更新简历，重复提交相同内容时返回已保存的版本。
     *
     * @param ownerId 当前账号标识
     * @param baseRevision 客户端持有的版本号，0 表示新建
     * @param document 已校验的简历正文
     * @return 保存成功后的版本号
     * @throws BusinessException 简历不可见、版本冲突或正文过大
     */
    long saveResume(UUID ownerId, long baseRevision, ResumeDocumentDTO document);
}
