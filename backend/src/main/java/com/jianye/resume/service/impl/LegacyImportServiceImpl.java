package com.jianye.resume.service.impl;

import java.util.UUID;

import com.jianye.resume.exception.BusinessException;
import com.jianye.resume.mapper.LegacyResumeMapper;
import com.jianye.resume.service.LegacyImportService;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 旧版简历迁移服务。领取标记和正文复制在同一事务内完成。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
@Service
public class LegacyImportServiceImpl implements LegacyImportService {

    /** 旧版工作区数据访问接口。 */
    private final LegacyResumeMapper legacyResumeMapper;

    /**
     * 创建旧版简历迁移服务。
     *
     * @param legacyResumeMapper 旧版工作区持久层接口
     */
    public LegacyImportServiceImpl(LegacyResumeMapper legacyResumeMapper) {
        this.legacyResumeMapper = legacyResumeMapper;
    }

    /** {@inheritDoc} */
    @Override
    public int countUnclaimed(UUID workspaceId) {
        return legacyResumeMapper.countUnclaimed(workspaceId.toString());
    }

    /** {@inheritDoc} */
    @Override
    @Transactional(rollbackFor = Exception.class)
    public int claim(UUID workspaceId, UUID ownerId) {
        String workspace = workspaceId.toString();
        String owner = ownerId.toString();
        // 用条件更新争取领取权，只有本次实际领取到记录的请求才能复制正文。
        int claimed = legacyResumeMapper.updateClaimedBy(workspace, owner);
        if (claimed == 0) {
            return 0;
        }
        try {
            return legacyResumeMapper.insertClaimedResumes(workspace, owner);
        } catch (DuplicateKeyException exception) {
            throw new BusinessException(BusinessException.Reason.IMPORT_CONFLICT, exception);
        }
    }
}
