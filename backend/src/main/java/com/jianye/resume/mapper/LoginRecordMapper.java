package com.jianye.resume.mapper;

import java.util.List;

import com.jianye.resume.entity.LoginRecordDO;
import org.apache.ibatis.annotations.Param;

/**
 * 登录记录持久层，所有读写都使用认证账号标识限定范围。
 *
 * @author Kevin2Leo
 * @since 2026-12-25
 */
public interface LoginRecordMapper {

    /**
     * 写入一次成功登录。
     *
     * @param accountId 当前账号标识
     * @param loginTime 登录时间戳，单位为毫秒
     * @param ip 登录来源地址
     * @param device 设备描述
     */
    void insertRecord(@Param("accountId") String accountId, @Param("loginTime") long loginTime,
                      @Param("ip") String ip, @Param("device") String device);

    /**
     * 按写入顺序倒序查询，毫秒时间戳相同时顺序仍然稳定。
     *
     * @param accountId 当前账号标识
     * @param limit 最大返回条数
     * @return 最近的成功登录
     */
    List<LoginRecordDO> listRecent(@Param("accountId") String accountId, @Param("limit") int limit);

    /**
     * 定位超出保留范围的最新一条记录。
     *
     * @param accountId 当前账号标识
     * @param limit 需要保留的记录条数
     * @return 可清理的最大主键，没有时返回 null
     */
    Long firstExpiredId(@Param("accountId") String accountId, @Param("limit") int limit);

    /**
     * 清理本账号保留范围以外的记录。
     *
     * @param accountId 当前账号标识
     * @param lastId 可清理的最大主键
     */
    void deleteThrough(@Param("accountId") String accountId, @Param("lastId") long lastId);
}
