package com.jianye.resume.controller;

import com.jianye.resume.exception.BusinessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/**
 * 将业务失败映射为 HTTP 状态，避免将底层异常和用户数据返回给客户端。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
@RestControllerAdvice
public class BusinessExceptionHandler {

    /** 由 Spring MVC 创建并在各控制器之间共享，无需保存请求状态。 */
    public BusinessExceptionHandler() {
    }

    /**
     * 对不存在和无权访问的简历统一返回 404，防止泄露其他账号的简历信息。
     *
     * @param exception 业务异常
     * @return 与原接口状态码一致的错误响应
     */
    @ExceptionHandler(BusinessException.class)
    public ProblemDetail handleBusinessException(BusinessException exception) {
        HttpStatus status = switch (exception.getReason()) {
            case INVALID_NEW_PASSWORD, INVALID_AVATAR, SAME_PHONE, CURRENT_DEVICE -> HttpStatus.BAD_REQUEST;
            case STALE_ACCOUNT -> HttpStatus.UNAUTHORIZED;
            case INCORRECT_PASSWORD, INVALID_SMS_CODE -> HttpStatus.UNPROCESSABLE_CONTENT;
            case SMS_RATE_LIMITED -> HttpStatus.TOO_MANY_REQUESTS;
            case SMS_UNAVAILABLE -> HttpStatus.SERVICE_UNAVAILABLE;
            case PHONE_REGISTERED, PASSWORD_CHANGED, REVISION_CONFLICT, IMPORT_CONFLICT -> HttpStatus.CONFLICT;
            case RESUME_NOT_FOUND, DEVICE_NOT_FOUND -> HttpStatus.NOT_FOUND;
            case DOCUMENT_TOO_LARGE -> HttpStatus.CONTENT_TOO_LARGE;
        };
        return ProblemDetail.forStatus(status);
    }
}
