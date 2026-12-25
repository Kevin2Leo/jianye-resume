package com.jianye.resume.entity;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;

/**
 * 账号认证与个人资料。密码摘要仅用于登录校验，不参与接口响应或日志输出。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
@TableName("accounts")
public class AccountDO {

    /** 服务端生成的账号 UUID。 */
    @TableId(type = IdType.INPUT)
    private String id;

    /** 唯一登录手机号。升级前的账号在绑定前允许为空。 */
    private String phone;

    /** 选填的联系邮箱，允许不同账号使用相同地址。 */
    private String email;

    /** 仅用于账号菜单展示，允许重名。 */
    private String nickname;

    /** 仅查询个人资料时读取 JPEG 缩略图，避免认证流程加载图片。 */
    @TableField(select = false)
    private byte[] avatar;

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
     * @return 登录手机号
     */
    public String getPhone() {
        return phone;
    }

    /**
     * 设置注册时校验过的手机号。
     *
     * @param phone 登录手机号
     */
    public void setPhone(String phone) {
        this.phone = phone;
    }

    /**
     * 获取个人信息中的邮箱。
     *
     * @return 联系邮箱，未填写时为空
     */
    public String getEmail() {
        return email;
    }

    /**
     * 设置个人信息中的联系邮箱。
     *
     * @param email 联系邮箱
     */
    public void setEmail(String email) {
        this.email = email;
    }

    /**
     * 获取账号的展示名称。
     *
     * @return 账号昵称，未设置时为空
     */
    public String getNickname() {
        return nickname;
    }

    /**
     * 设置账号的展示名称。
     *
     * @param nickname 账号昵称
     */
    public void setNickname(String nickname) {
        this.nickname = nickname;
    }

    /**
     * 读取个人资料中的头像。
     *
     * @return 当前账号的头像缩略图
     */
    public byte[] getAvatar() {
        return avatar;
    }

    /**
     * 保存个人资料中的头像。
     *
     * @param avatar 校验后的头像缩略图
     */
    public void setAvatar(byte[] avatar) {
        this.avatar = avatar;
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
