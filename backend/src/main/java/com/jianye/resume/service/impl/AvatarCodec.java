package com.jianye.resume.service.impl;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Base64;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.MemoryCacheImageInputStream;
import javax.imageio.stream.MemoryCacheImageOutputStream;

import com.jianye.resume.exception.BusinessException;

/**
 * 头像只接受浏览器裁剪后的 JPEG 缩略图。先检查尺寸再解码，重新编码后仅保存像素信息。
 *
 * @author Kevin2Leo
 * @since 2026-12-25
 */
final class AvatarCodec {

    private static final String PREFIX = "data:image/jpeg;base64,";
    private static final int MAX_SIDE = 256;
    private static final int MAX_BYTES = 128 * 1024;

    private AvatarCodec() {
    }

    /**
     * 生成仅供当前用户显示的头像数据地址。
     *
     * @param avatar 数据库中的 JPEG 缩略图
     * @return 可直接预览的数据地址，未设置时省略
     */
    static String toDataUrl(byte[] avatar) {
        return avatar == null ? null : PREFIX + Base64.getEncoder().encodeToString(avatar);
    }

    /**
     * 兼容旧版资料请求，区分未提交与主动移除。
     *
     * @param dataUrl 前端提交的 JPEG 数据地址
     * @return 仅含图像内容的 JPEG 字节，空数组表示移除，null 表示保持原值
     */
    static byte[] decode(String dataUrl) {
        if (dataUrl == null || dataUrl.isEmpty()) {
            return dataUrl == null ? null : new byte[0];
        }
        if (!dataUrl.startsWith(PREFIX)) {
            throw new BusinessException(BusinessException.Reason.INVALID_AVATAR);
        }
        try {
            byte[] bytes = Base64.getDecoder().decode(dataUrl.substring(PREFIX.length()));
            if (bytes.length > MAX_BYTES) {
                throw new BusinessException(BusinessException.Reason.INVALID_AVATAR);
            }
            return normalize(bytes);
        } catch (IllegalArgumentException | IOException exception) {
            throw new BusinessException(BusinessException.Reason.INVALID_AVATAR, exception);
        }
    }

    /** 固定使用 JPEG 解码器，避免根据用户输入选择其他格式的解析器。 */
    private static byte[] normalize(byte[] bytes) throws IOException {
        ImageReader reader = ImageIO.getImageReadersByFormatName("JPEG").next();
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
            reader.setInput(input, true, true);
            int width = reader.getWidth(0);
            if (width <= 0 || width > MAX_SIDE || width != reader.getHeight(0)) {
                throw new BusinessException(BusinessException.Reason.INVALID_AVATAR);
            }
            BufferedImage image = reader.read(0);
            var result = new ByteArrayOutputStream();
            try (var output = new MemoryCacheImageOutputStream(result)) {
                if (!ImageIO.write(image, "JPEG", output)) {
                    throw new BusinessException(BusinessException.Reason.INVALID_AVATAR);
                }
            }
            return result.toByteArray();
        } finally {
            reader.dispose();
        }
    }
}
