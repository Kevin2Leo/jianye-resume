package com.jianye.resume;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

public record ResumeDocument(
        @NotNull UUID id,
        @NotBlank @Size(max = 100) String title,
        @NotNull @Size(max = 60000) String note,
        @NotEmpty @Size(max = 20) Map<@Size(max = 30) String, @NotNull @Size(max = 1000000) String> basic,
        @NotNull @Size(max = 200) List<@NotNull @Valid Section> sections,
        @NotNull @Valid Style style,
        @Positive long updated,
        boolean trash) {

    public record Section(
            @NotNull UUID id,
            @NotNull @Pattern(regexp = "education|work|project|skills|summary|intern|awards|cert|campus|custom") String type,
            @NotNull @Size(max = 40) String name,
            @NotNull @Size(max = 200) List<@NotNull @Valid Item> items,
            boolean hidden) {}

    public record Item(
            @NotNull UUID id,
            @NotNull @Size(max = 100) String title,
            @NotNull @Size(max = 100) String role,
            @NotNull @Size(max = 100) String period,
            @NotNull @Size(max = 60000) String text) {}

    public record Style(
            @NotNull @Pattern(regexp = "wave|line|block|center") String theme,
            @NotNull @Pattern(regexp = "#[0-9a-fA-F]{6}") String color,
            @Min(0) @Max(3) int font,
            @Min(12) @Max(19) int size,
            @Min(10) @Max(42) int gap,
            @DecimalMin("1.2") @DecimalMax("2.3") double line,
            @Min(24) @Max(70) int margin) {}

    @com.fasterxml.jackson.annotation.JsonIgnore
    @AssertTrue
    public boolean isBasicValid() {
        if (basic == null) return false;
        for (String field : List.of("name", "phone", "email", "role", "city", "experience", "photo")) {
            if (basic.get(field) == null) return false;
        }
        String photo = basic.get("photo");
        return (photo.isEmpty() || photo.equals("/sample.png") || photo.startsWith("data:image/jpeg;base64,"))
                && basic.entrySet().stream().allMatch(e -> e.getKey().equals("photo")
                || (e.getValue() != null && e.getValue().length() <= 100));
    }
}
