package com.jianye.resume.service;

/**
 * 登录提醒、登录记录和在线设备共用的 IP 归属地查询服务。
 *
 * @author Kevin2Leo
 * @since 2026-12-29
 */
public interface IpLocationService {

    /**
     * 展示文本与城市字段分开，避免将只有省份的结果当成城市。
     *
     * @param displayName 归属地展示文本
     * @param country 国家名称，缺失时为空字符串
     * @param province 省或州名称，缺失时为空字符串
     * @param city 城市名称，缺失时为空字符串
     * @author Kevin2Leo
     * @since 2026-12-30
     */
    record Location(String displayName, String country, String province, String city) {

        /**
         * 两次都定位到城市才比较。同名城市仅在能明确区分国家或省份时提醒。
         *
         * @param previous 上一次成功登录的归属地
         * @return 两次城市明确不同时返回 true
         */
        public boolean isDifferentCity(Location previous) {
            return !city.isEmpty() && !previous.city.isEmpty()
                    && (!city.equals(previous.city) || differs(country, previous.country)
                    || differs(province, previous.province));
        }

        private static boolean differs(String current, String previous) {
            return !current.isEmpty() && !previous.isEmpty() && !current.equals(previous);
        }
    }

    /**
     * 查询登录地址的展示文本和可用于城市比对的行政区信息。
     *
     * @param ip 登录时的 IPv4 或 IPv6 地址
     * @return 离线解析结果，无法定位时保留展示文本
     */
    Location resolve(String ip);

    /**
     * 仅根据服务端记录的 IP 在本地查询，不对外发送登录地址。
     *
     * @param ip 登录时的 IPv4 或 IPv6 地址
     * @return 可展示的归属地，回环和内网地址单独标识，无法确定时返回“未知”
     */
    default String locate(String ip) {
        return resolve(ip).displayName();
    }
}
