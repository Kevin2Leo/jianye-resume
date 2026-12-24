import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { resetPassword } from './api.js';
import { PhoneFields } from './PhoneFields.jsx';

const resetErrors = {
  400: '请检查手机号、验证码格式和新密码长度',
  403: '登录状态已变化，请刷新页面后重试',
  409: '密码已发生变化，请重新获取验证码',
  422: '验证码错误或已失效，请核对或重新获取',
  429: '请求过于频繁，请稍后再试',
  503: '本地模拟短信暂不可用，请检查 Redis 服务',
};

/**
 * 通过本地模拟短信重置密码。验证码和新密码不写入浏览器存储。
 * @param {object} props 找回密码页面参数。
 * @param {string} props.initialPhone 登录页已输入的手机号。
 * @param {number} props.minimum 当前环境的密码最短长度。
 * @param {(phone: string, success: boolean) => void} props.onBack 返回登录页并保留手机号。
 */
export function PasswordResetForm({ initialPhone, minimum, onBack }) {
  const [phone, setPhone] = useState(initialPhone);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event) => {
    event.preventDefault();
    if (busy || sending) {
      return;
    }
    const data = new FormData(event.currentTarget);
    const code = String(data.get('code') ?? '');
    const newPassword = String(data.get('newPassword') ?? '');
    const confirmPassword = String(data.get('confirmPassword') ?? '');
    if (!newPassword.trim()) {
      return setError('新密码不能全为空格');
    }
    if (newPassword !== confirmPassword) {
      return setError('两次输入的新密码不一致');
    }
    setBusy(true);
    setError('');
    try {
      await resetPassword({ phone, code, newPassword, confirmPassword });
      onBack(phone, true);
    } catch (failure) {
      setError(resetErrors[failure.status] || '重置失败，请检查网络后重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="sms-form" onSubmit={submit}>
      <h1>重置密码</h1>
      <p>使用注册时的手机号获取验证码，设置新密码。</p>
      <fieldset disabled={busy || sending}>
        <PhoneFields
          purpose="reset"
          phone={phone}
          setPhone={setPhone}
          setError={setError}
          sending={sending}
          setSending={setSending}
        />
        <div>
          <label htmlFor="reset-new">新密码</label>
          <span className="auth-input">
            <LockKeyhole aria-hidden="true" />
            <input
              id="reset-new"
              type={visible ? 'text' : 'password'}
              name="newPassword"
              autoComplete="new-password"
              minLength={minimum}
              maxLength={128}
              required
              placeholder={`请设置 ${minimum} 至 128 位新密码`}
            />
            <button
              type="button"
              aria-pressed={visible}
              aria-label={visible ? '隐藏新密码' : '显示新密码'}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff /> : <Eye />}
            </button>
          </span>
        </div>
        <label>
          确认新密码
          <span className="auth-input">
            <LockKeyhole aria-hidden="true" />
            <input
              type="password"
              name="confirmPassword"
              autoComplete="new-password"
              minLength={minimum}
              maxLength={128}
              required
              placeholder="请再次输入新密码"
            />
          </span>
        </label>
        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}
        <button type="submit" className="primary">
          {busy ? '正在重置…' : '重置密码'}
          <ArrowRight aria-hidden="true" />
        </button>
        <button type="button" className="link" onClick={() => onBack(phone, false)}>
          <ArrowLeft size={16} aria-hidden="true" />
          返回登录
        </button>
      </fieldset>
    </form>
  );
}
