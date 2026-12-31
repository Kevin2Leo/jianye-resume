package com.jianye.resume.dto;

/**
 * 简历列表只传输展示和搜索字段，照片、经历及排版参数均留在详情接口。
 *
 * @param id 简历标识
 * @param revision 服务端版本号
 * @param title 简历标题
 * @param note 用户备注
 * @param name 简历姓名
 * @param phone 简历中的联系电话
 * @param email 简历中的联系邮箱
 * @param updated 客户端最后编辑时间戳
 * @param trash 是否在回收站
 * @author Kevin2Leo
 */
public record ResumeSummaryDTO(String id, Long revision, String title, String note,
                               String name, String phone, String email, Long updated, Boolean trash) {
}
