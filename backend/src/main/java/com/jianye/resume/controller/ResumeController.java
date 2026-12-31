package com.jianye.resume.controller;

import java.util.List;
import java.util.UUID;

import com.jianye.resume.dto.ResumeIndexDTO;
import com.jianye.resume.dto.ResumeSummaryDTO;
import com.jianye.resume.dto.SaveResumeDTO;
import com.jianye.resume.security.LoginUser;
import com.jianye.resume.service.ResumeService;
import com.jianye.resume.vo.ResumeSnapshotVO;
import com.jianye.resume.vo.SaveResumeVO;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/**
 * 当前账号的简历管理入口。所有者标识只取自认证主体。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
@RestController
@RequestMapping("/api/resumes")
public class ResumeController {

    /** 简历查询与保存服务。 */
    private final ResumeService resumeService;

    /**
     * 创建当前账号的简历管理入口。
     *
     * @param resumeService 简历业务服务
     */
    public ResumeController(ResumeService resumeService) {
        this.resumeService = resumeService;
    }

    /**
     * 拦截其他标签页切换账号后发出的旧请求。请求头仅用于检查账号是否变化。
     *
     * @param user 当前认证主体
     * @param expectedId 编辑器打开时的账号标识
     * @throws ResponseStatusException 标签页账号与当前会话不符
     */
    @ModelAttribute
    public void checkTab(@AuthenticationPrincipal LoginUser user,
                         @RequestHeader(value = "X-Jianye-Account", required = false) UUID expectedId) {
        if (expectedId != null && !user.getId().equals(expectedId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
    }

    /**
     * 查询当前账号的全部简历索引。
     *
     * @param user 当前认证主体
     * @return 包含回收站的简历索引列表
     */
    @GetMapping
    public List<ResumeIndexDTO> listResumes(@AuthenticationPrincipal LoginUser user) {
        return resumeService.listResumes(user.getId());
    }

    /**
     * 返回简历摘要，未指定视图的旧客户端继续使用原有版本索引。
     *
     * @param user 当前认证主体
     * @return 当前账号的简历和回收站摘要
     */
    @GetMapping(params = "view=summary")
    public List<ResumeSummaryDTO> listSummaries(@AuthenticationPrincipal LoginUser user) {
        return resumeService.listSummaries(user.getId());
    }

    /**
     * 读取一份简历及其版本。
     *
     * @param user 当前认证主体
     * @param id 路径中的简历标识
     * @return 简历快照
     */
    @GetMapping("/{id}")
    public ResumeSnapshotVO getResume(@AuthenticationPrincipal LoginUser user, @PathVariable UUID id) {
        return resumeService.getResume(user.getId(), id);
    }

    /**
     * 新建或更新指定简历，回收和恢复操作也使用此入口。
     *
     * @param user 当前认证主体
     * @param id 路径中的简历标识
     * @param request 原版本号和完整正文
     * @return 保存后的版本号
     * @throws ResponseStatusException 路径与正文中的简历标识不一致
     */
    @PutMapping(value = "/{id}", consumes = MediaType.APPLICATION_JSON_VALUE)
    public SaveResumeVO saveResume(@AuthenticationPrincipal LoginUser user, @PathVariable UUID id,
                                   @RequestBody @Valid SaveResumeDTO request) {
        if (!id.equals(request.document().id())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        long revision = resumeService.saveResume(user.getId(), request.baseRevision(), request.document());
        return new SaveResumeVO(revision);
    }
}
