package com.jianye.resume.vo;

import com.jianye.resume.dto.ResumeDocumentDTO;

/**
 * 版本号与正文一致的简历快照。
 *
 * @param revision 保存版本号
 * @param document 该版本的简历正文
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public record ResumeSnapshotVO(long revision, ResumeDocumentDTO document) {
}
