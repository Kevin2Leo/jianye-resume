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
     * 检查手机号是否已被占用，注册流程无需读取现有账号的密码摘要。
     *
     * @param phone 注册手机号
     * @return 是否存在对应账号
     */
    default boolean existsByPhone(String phone) {
        return exists(Wrappers.<AccountDO>lambdaQuery().eq(AccountDO::getPhone, phone));
    }

    /**
     * 根据唯一手机号读取登录所需的账号信息。
     *
     * @param phone 登录手机号
     * @return 账号信息，未注册时返回 null
     */
    default AccountDO getByPhone(String phone) {
        return selectOne(Wrappers.<AccountDO>lambdaQuery()
                .select(AccountDO::getId, AccountDO::getPhone, AccountDO::getPasswordHash)
                .eq(AccountDO::getPhone, phone));
    }

    /**
     * 读取指定账号的联系邮箱，避免将密码摘要带入个人信息接口。
     *
     * @param accountId 当前账号标识
     * @return 仅含联系邮箱的账号对象
     */
    default AccountDO getContact(String accountId) {
        return selectOne(Wrappers.<AccountDO>lambdaQuery()
                .select(AccountDO::getId, AccountDO::getEmail)
                .eq(AccountDO::getId, accountId));
    }

    /**
     * 明确指定更新列，允许将邮箱置空。
     *
     * @param accountId 当前账号标识
     * @param email 联系邮箱
     */
    default void updateContactEmail(String accountId, String email) {
        update(Wrappers.<AccountDO>lambdaUpdate()
                .set(AccountDO::getEmail, email)
                .eq(AccountDO::getId, accountId));
    }

    /**
     * 仅当原摘要仍有效时更新密码，避免并发改密相互覆盖。
     *
     * @param accountId 当前账号标识
     * @param expectedHash 刚通过原密码校验的摘要
     * @param newHash 新密码摘要
     * @return 受影响的账号数
     */
    default int updatePasswordHash(String accountId, String expectedHash, String newHash) {
        return update(Wrappers.<AccountDO>lambdaUpdate()
                .set(AccountDO::getPasswordHash, newHash)
                .eq(AccountDO::getId, accountId)
                .eq(AccountDO::getPasswordHash, expectedHash));
    }
}
