import React from 'react';

/**
 * 仅显示图标时，使用同一份操作说明作为悬停提示与无障碍名称。
 * @param {React.ButtonHTMLAttributes<HTMLButtonElement> & {
 *   icon: import('lucide-react').LucideIcon, label: string, size?: number
 * }} props 图标、操作说明及原生按钮属性。
 */
export function IconButton({ icon: Icon, label, size = 17, ...buttonProps }) {
  return (
    <button type="button" className="icon" title={label} aria-label={label} {...buttonProps}>
      <Icon size={size} aria-hidden="true" />
    </button>
  );
}
