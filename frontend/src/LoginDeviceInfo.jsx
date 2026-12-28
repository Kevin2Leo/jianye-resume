import React from 'react';
import { Monitor, Smartphone, Tablet } from 'lucide-react';

const localTime = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/**
 * 登录记录和在线设备使用相同的设备分类，避免同一会话显示两种图标。
 * @param {{device: string}} props 服务端归纳的设备名称。
 */
export function DeviceIcon({ device }) {
  let Icon = Monitor;
  if (device.startsWith('iPad')) {
    Icon = Tablet;
  } else if (/^(Android|iOS)/.test(device)) {
    Icon = Smartphone;
  }
  return (
    <span className="login-device-icon">
      <Icon size={19} aria-hidden="true" />
    </span>
  );
}

/**
 * @param {{value: number, label: string}} props 毫秒时间戳和时间含义。
 */
export function DeviceTime({ value, label }) {
  return (
    <time title={label} dateTime={new Date(value).toISOString()}>
      {localTime.format(value)}
    </time>
  );
}
