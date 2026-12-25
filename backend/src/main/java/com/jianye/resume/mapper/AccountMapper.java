package com.jianye.resume.mapper;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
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
     * 注销事务内锁定本人账号，避免与换号、修改密码以及关联简历的写入交错。
     *
     * @param accountId 当前登录账号标识
     * @return 锁定的账号，账号已注销时为空
     */
    default AccountDO lockById(String accountId) {
        return selectOne(Wrappers.<AccountDO>lambdaQuery()
                .eq(AccountDO::getId, accountId).last("FOR UPDATE"));
    }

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
     * 检查指定账号和手机号是否仍然匹配。
     *
     * @param accountId 账号标识
     * @param phone 登录手机号
     * @return 是否仍为该账号的登录手机号
     */
    default boolean existsBinding(String accountId, String phone) {
        return exists(Wrappers.<AccountDO>lambdaQuery()
                .eq(AccountDO::getId, accountId).eq(AccountDO::getPhone, phone));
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
     * 只查询允许展示的个人资料，避免读取密码摘要。
     *
     * @param accountId 当前账号标识
     * @return 账号资料，账号不存在时为空
     */
    default AccountDO getProfile(String accountId) {
        return selectOne(Wrappers.<AccountDO>lambdaQuery()
                .select(AccountDO::getId, AccountDO::getEmail, AccountDO::getNickname, AccountDO::getAvatar)
                .eq(AccountDO::getId, accountId));
    }

    /**
     * 一次更新当前账号的个人资料。昵称和头像未传时不覆盖，显式清空时写入 NULL。
     *
     * @param accountId 当前账号标识
     * @param email 联系邮箱
     * @param nickname 昵称，空字符串表示移除
     * @param avatar 头像，空数组表示移除
     */
    default void updateProfile(String accountId, String email, String nickname, byte[] avatar) {
        update(Wrappers.<AccountDO>lambdaUpdate()
                .set(AccountDO::getEmail, email)
                .set(nickname != null, AccountDO::getNickname, "".equals(nickname) ? null : nickname)
                .set(avatar != null, AccountDO::getAvatar, avatar != null && avatar.length == 0 ? null : avatar)
                .eq(AccountDO::getId, accountId));
    }

    /**
     * 仅当手机号和密码摘要都未发生变化时更新绑定，保留账号主键、邮箱和密码。
     *
     * @param account 申请换号的账号快照
     * @param newPhone 已通过验证的新手机号
     * @return 受影响的账号数
     */
    default int updatePhone(AccountDO account, String newPhone) {
        return update(credentialUpdate(account).set(AccountDO::getPhone, newPhone));
    }

    /**
     * 仅当原绑定及摘要仍有效时更新密码，避免旧手机号的找回请求覆盖新绑定的凭据。
     *
     * @param account 校验时的账号快照
     * @param newHash 新密码摘要
     * @return 受影响的账号数
     */
    default int updatePasswordHash(AccountDO account, String newHash) {
        return update(credentialUpdate(account).set(AccountDO::getPasswordHash, newHash));
    }

    /** 换号、改密和密码找回共用并发更新条件。 */
    private static LambdaUpdateWrapper<AccountDO> credentialUpdate(AccountDO account) {
        return Wrappers.<AccountDO>lambdaUpdate()
                .eq(AccountDO::getId, account.getId())
                .eq(AccountDO::getPhone, account.getPhone())
                .eq(AccountDO::getPasswordHash, account.getPasswordHash());
    }
}
