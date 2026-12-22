package com.jianye.resume.dto;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

/**
 * 前后端共享的简历正文，字段结构同时用于数据库存储和 JSON 备份。
 *
 * @param id 简历标识
 * @param title 简历标题
 * @param note 个人备注
 * @param basic 基本资料及照片
 * @param sections 按展示顺序排列的简历模块
 * @param style 排版参数
 * @param updated 客户端最后编辑时间戳
 * @param trash 是否已移入回收站
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public record ResumeDocumentDTO(
        @NotNull UUID id,
        @NotBlank @Size(max = 100) String title,
        @NotNull @Size(max = 60_000) String note,
        @NotEmpty @Size(max = 20) Map<@Size(max = 30) String, @NotNull @Size(max = 1_000_000) String> basic,
        @NotNull @Size(max = 200) List<@NotNull @Valid Section> sections,
        @NotNull @Valid Style style,
        @Positive long updated,
        boolean trash) {

    /** 允许值为空字符串，但不能缺少这些字段。 */
    private static final List<String> BASIC_FIELDS = List.of(
            "name", "phone", "email", "role", "city", "experience", "photo");

    /** 除照片外，基本资料中每个字段允许的最大字符数。 */
    private static final int MAX_BASIC_LENGTH = 100;

    /**
     * 简历中的一个模块，例如教育背景或工作经历。
     *
     * @param id 模块标识
     * @param type 模块类型
     * @param name 显示名称
     * @param items 模块条目
     * @param hidden 是否隐藏
     * @author Kevin2Leo
     * @since 2026-12-22
     */
    public record Section(
            @NotNull UUID id,
            @NotNull @Pattern(regexp = "education|work|project|skills|summary|intern|awards|cert|campus|custom")
            String type,
            @NotNull @Size(max = 40) String name,
            @NotNull @Size(max = 200) List<@NotNull @Valid Item> items,
            boolean hidden) {
    }

    /**
     * 模块内的一条经历或文本内容。
     *
     * @param id 条目标识
     * @param title 标题
     * @param role 职务或专业
     * @param period 起止时间
     * @param text 详细描述
     * @author Kevin2Leo
     * @since 2026-12-22
     */
    public record Item(
            @NotNull UUID id,
            @NotNull @Size(max = 100) String title,
            @NotNull @Size(max = 100) String role,
            @NotNull @Size(max = 100) String period,
            @NotNull @Size(max = 60_000) String text) {
    }

    /**
     * 简历预览和导出共用的排版参数。
     *
     * @param theme 模板标识
     * @param color 主题色
     * @param font 字体序号
     * @param size 正文字号
     * @param gap 模块间距
     * @param line 行高倍数
     * @param margin 页面边距
     * @author Kevin2Leo
     * @since 2026-12-22
     */
    public record Style(
            @NotNull @Pattern(regexp = "wave|line|block|center") String theme,
            @NotNull @Pattern(regexp = "#[0-9a-fA-F]{6}") String color,
            @Min(0) @Max(3) int font,
            @Min(12) @Max(19) int size,
            @Min(10) @Max(42) int gap,
            @DecimalMin("1.2") @DecimalMax("2.3") double line,
            @Min(24) @Max(70) int margin) {
    }

    /**
     * 校验必备字段和照片来源，避免在简历中引用外部图片。
     *
     * @return 字段完整、长度合规且照片来源受支持时返回 true
     */
    @JsonIgnore
    @AssertTrue
    public boolean isBasicValid() {
        if (basic == null || BASIC_FIELDS.stream().anyMatch(field -> basic.get(field) == null)) {
            return false;
        }
        String photo = basic.get("photo");
        if (!photo.isEmpty() && !"/sample.png".equals(photo) && !photo.startsWith("data:image/jpeg;base64,")) {
            return false;
        }
        return basic.entrySet().stream().allMatch(entry -> "photo".equals(entry.getKey())
                || (entry.getValue() != null && entry.getValue().length() <= MAX_BASIC_LENGTH));
    }
}
