package com.jianye.resume.exception;

import java.io.Serial;

/**
 * 可预期的业务失败，交由控制层统一转换为接口响应。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public final class BusinessException extends RuntimeException {

    /** Java 序列化版本号。 */
    @Serial
    private static final long serialVersionUID = 1L;

    /**
     * 客户端可区分的业务失败原因。
     *
     * @author Kevin2Leo
     * @since 2026-12-22
     */
    public enum Reason {
        /** 手机号已被注册。 */
        PHONE_REGISTERED,
        /** 新手机号与当前手机号相同。 */
        SAME_PHONE,
        /** 账号绑定或凭据已变化，本次换号需重新登录后发起。 */
        STALE_ACCOUNT,
        /** 新密码不符合要求或两次输入不一致。 */
        INVALID_NEW_PASSWORD,
        /** 头像格式、尺寸或内容不符合要求。 */
        INVALID_AVATAR,
        /** 当前设备只能通过正常退出流程结束登录。 */
        CURRENT_DEVICE,
        /** 目标设备不属于当前账号或已经退出登录。 */
        DEVICE_NOT_FOUND,
        /** 原密码与当前账号不匹配。 */
        INCORRECT_PASSWORD,
        /** 校验原密码后，其他请求已更新密码。 */
        PASSWORD_CHANGED,
        /** 验证码错误、过期或已经使用。 */
        INVALID_SMS_CODE,
        /** 短信请求过于频繁。 */
        SMS_RATE_LIMITED,
        /** 短信服务尚未配置或暂时不可用。 */
        SMS_UNAVAILABLE,
        /** 简历不存在或当前账号无权访问。 */
        RESUME_NOT_FOUND,
        /** 读写简历时版本已变化。 */
        REVISION_CONFLICT,
        /** 旧版简历标识与已有记录冲突。 */
        IMPORT_CONFLICT,
        /** 简历正文超过存储上限。 */
        DOCUMENT_TOO_LARGE
    }

    /** 业务失败原因。 */
    private final Reason reason;

    /**
     * 创建不含底层异常的业务失败结果。
     *
     * @param reason 业务失败原因
     */
    public BusinessException(Reason reason) {
        this(reason, null);
    }

    /**
     * 保留底层异常，方便服务端定位具体的失败原因。
     *
     * @param reason 业务失败原因
     * @param cause 原始异常，没有时传入 null
     */
    public BusinessException(Reason reason, Throwable cause) {
        super(reason.name(), cause);
        this.reason = reason;
    }

    /**
     * 获取供统一异常处理器使用的业务失败原因。
     *
     * @return 业务失败原因
     */
    public Reason getReason() {
        return reason;
    }
}
