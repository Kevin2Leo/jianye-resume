import React from 'react';
import { UserRound } from 'lucide-react';

/**
 * 账号菜单和资料预览共用头像。没有照片时依次回退到昵称首字和默认图标。
 * @param {{avatar?: string, nickname?: string}} props 当前账号的展示资料。
 */
export function AccountAvatar({ avatar, nickname }) {
  const initial = Array.from(nickname?.trim() ?? '')[0];
  return (
    <span className="account-portrait" aria-hidden="true">
      {avatar ? <img src={avatar} alt="" /> : initial || <UserRound size="54%" />}
    </span>
  );
}
