package com.jianye.resume.mapper;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.jianye.resume.entity.AccountDO;

/**
 * 账号持久层，使用 MyBatis-Plus 的通用插入和条件查询。
 *
 * @author Kevin2Leo
 * @since 2026-12-22
 */
public interface AccountMapper extends BaseMapper<AccountDO> {

    /**
     * 根据唯一邮箱读取登录所需的账号信息。
     *
     * @param email 已规范化的登录邮箱
     * @return 账号信息，未注册时返回 null
     */
    default AccountDO getByEmail(String email) {
        return selectOne(Wrappers.<AccountDO>lambdaQuery().eq(AccountDO::getEmail, email));
    }
}
