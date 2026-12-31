package com.jianye.resume.service.impl;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import com.jianye.resume.cache.ResumeCache;
import com.jianye.resume.dto.ResumeDocumentDTO;
import com.jianye.resume.dto.ResumeIndexDTO;
import com.jianye.resume.dto.ResumeSummaryDTO;
import com.jianye.resume.exception.BusinessException;
import com.jianye.resume.mapper.ResumeMapper;
import com.jianye.resume.service.ResumeService;
import com.jianye.resume.vo.ResumeSnapshotVO;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

/**
 * 简历业务实现，负责账号隔离、版本一致性和重复保存处理。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
@Service
public class ResumeServiceImpl implements ResumeService {

    /** 连续遇到并发更新时，限制读取次数。 */
    private static final int MAX_READ_ATTEMPTS = 3;

    /** 简历序列化后的字节上限，按 UTF-8 计算。 */
    private static final int MAX_PAYLOAD_BYTES = 2_000_000;

    /** 简历持久层接口。 */
    private final ResumeMapper resumeMapper;

    /** 指定版本的简历正文缓存。 */
    private final ResumeCache resumeCache;

    /** 与接口共用的 JSON 序列化器。 */
    private final ObjectMapper objectMapper;

    /**
     * 组装简历读写、缓存和序列化所需的组件。
     *
     * @param resumeMapper 简历持久层接口
     * @param resumeCache 按版本隔离的正文缓存
     * @param objectMapper 与接口使用相同配置的序列化器
     */
    public ResumeServiceImpl(ResumeMapper resumeMapper, ResumeCache resumeCache, ObjectMapper objectMapper) {
        this.resumeMapper = resumeMapper;
        this.resumeCache = resumeCache;
        this.objectMapper = objectMapper;
    }

    /** {@inheritDoc} */
    @Override
    public List<ResumeIndexDTO> listResumes(UUID ownerId) {
        return resumeMapper.listByOwner(ownerId.toString());
    }

    /** {@inheritDoc} */
    @Override
    public List<ResumeSummaryDTO> listSummaries(UUID ownerId) {
        return resumeMapper.listSummariesByOwner(ownerId.toString());
    }

    /** {@inheritDoc} */
    @Override
    public ResumeSnapshotVO getResume(UUID ownerId, UUID resumeId) {
        String owner = ownerId.toString();
        String id = resumeId.toString();
        for (int attempt = 0; attempt < MAX_READ_ATTEMPTS; attempt++) {
            // 先通过数据库确认归属，缓存命中也不能绕过账号校验。
            long revision = resumeMapper.getRevision(owner, id)
                    .orElseThrow(() -> new BusinessException(BusinessException.Reason.RESUME_NOT_FOUND));
            Optional<String> payload = resumeCache.read(ownerId, resumeId, revision,
                    () -> resumeMapper.getPayload(owner, id, revision));
            if (payload.isPresent()) {
                return new ResumeSnapshotVO(revision, objectMapper.readValue(payload.get(), ResumeDocumentDTO.class));
            }
            // 读取版本和正文之间发生更新，重新获取最新版本。
        }
        throw new BusinessException(BusinessException.Reason.REVISION_CONFLICT);
    }

    /** {@inheritDoc} */
    @Override
    public long saveResume(UUID ownerId, long baseRevision, ResumeDocumentDTO document) {
        String payload = objectMapper.writeValueAsString(document);
        if (payload.getBytes(StandardCharsets.UTF_8).length > MAX_PAYLOAD_BYTES) {
            throw new BusinessException(BusinessException.Reason.DOCUMENT_TOO_LARGE);
        }
        String owner = ownerId.toString();
        String id = document.id().toString();
        if (baseRevision == 0) {
            try {
                resumeMapper.insertResume(owner, id, payload);
                return 1L;
            } catch (DuplicateKeyException exception) {
                // 第一次保存成功后响应可能丢失，需校验归属与正文才能认定为重试。
                return resolveRetry(ownerId, document);
            }
        }
        if (resumeMapper.updateByRevision(owner, id, baseRevision, payload) == 1) {
            return baseRevision + 1;
        }
        return resolveRetry(ownerId, document);
    }

    /**
     * 仅当当前账号可见的最新正文与本次请求完全相同时，才复用已保存的版本。
     *
     * @param ownerId 当前账号标识
     * @param document 客户端重试提交的正文
     * @return 已保存的版本号
     * @throws BusinessException 简历不可见或已被其他编辑覆盖
     */
    private long resolveRetry(UUID ownerId, ResumeDocumentDTO document) {
        ResumeSnapshotVO current = getResume(ownerId, document.id());
        if (current.document().equals(document)) {
            return current.revision();
        }
        throw new BusinessException(BusinessException.Reason.REVISION_CONFLICT);
    }
}
