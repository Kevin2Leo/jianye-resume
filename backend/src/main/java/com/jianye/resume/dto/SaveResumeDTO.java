package com.jianye.resume.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

/**
 * 保存简历的请求，不接收客户端传入的所有者标识。
 *
 * @param baseRevision 编辑时的版本，首次保存使用 0
 * @param document 待保存的简历正文
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public record SaveResumeDTO(
        @NotNull @Min(0) Long baseRevision,
        @NotNull @Valid ResumeDocumentDTO document) {
}
