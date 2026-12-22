package com.jianye.resume;

import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

/**
 * 简页后端启动入口，统一注册持久层接口。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
@MapperScan("com.jianye.resume.mapper")
@SpringBootApplication
public class ResumeApplication {

    /** 由 Spring 创建根配置实例，应用启动使用 {@link #main(String[])}。 */
    public ResumeApplication() {
    }

    /**
     * 启动应用。
     *
     * @param args Spring Boot 启动参数
     */
    public static void main(String[] args) {
        SpringApplication.run(ResumeApplication.class, args);
    }
}
