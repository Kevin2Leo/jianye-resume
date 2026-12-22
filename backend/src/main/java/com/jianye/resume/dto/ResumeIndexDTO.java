package com.jianye.resume.dto;

/**
 * 简历列表的轻量投影，供客户端比较版本，避免批量读取简历正文。
 *
 * @param id 简历标识
 * @param revision 当前版本号
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public record ResumeIndexDTO(String id, Long revision) {
}
