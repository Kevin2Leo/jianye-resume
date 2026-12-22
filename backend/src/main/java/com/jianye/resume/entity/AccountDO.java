package com.jianye.resume.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;

/**
 * 账号表的认证字段。密码摘要仅用于登录校验，不参与接口响应或日志输出。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
@TableName("accounts")
public class AccountDO {

    /** 服务端生成的账号 UUID。 */
    @TableId(type = IdType.INPUT)
    private String id;

    /** 去除首尾空白并转为小写的登录邮箱。 */
    private String email;

    /** 包含随机盐的密码摘要。 */
    private String passwordHash;

    /** 保留无参构造，供 MyBatis 按列名填充账号属性。 */
    public AccountDO() {
    }

    /**
     * 获取账号主键。
     *
     * @return 账号 UUID 字符串
     */
    public String getId() {
        return id;
    }

    /**
     * 指定账号主键。
     *
     * @param id 服务端生成的 UUID 字符串
     */
    public void setId(String id) {
        this.id = id;
    }

    /**
     * 获取账号登录名。
     *
     * @return 规范化的登录邮箱
     */
    public String getEmail() {
        return email;
    }

    /**
     * 设置账号登录名。
     *
     * @param email 已去除首尾空白并转为小写的邮箱
     */
    public void setEmail(String email) {
        this.email = email;
    }

    /**
     * 读取用于密码校验的摘要。
     *
     * @return 带盐的密码摘要
     */
    public String getPasswordHash() {
        return passwordHash;
    }

    /**
     * 保存编码后的密码摘要。
     *
     * @param passwordHash 编码器生成的摘要，禁止传入明文密码
     */
    public void setPasswordHash(String passwordHash) {
        this.passwordHash = passwordHash;
    }
}
