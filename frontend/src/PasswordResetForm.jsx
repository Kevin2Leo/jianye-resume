import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  MessageSquareText,
  Phone,
} from 'lucide-react';
import { requestResetCode, resetPassword } from './api.js';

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
  const phoneRef = useRef(/** @type {HTMLInputElement | null} */ (null));
  const codeRef = useRef(/** @type {HTMLInputElement | null} */ (null));
  const [phone, setPhone] = useState(initialPhone);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [deadline, setDeadline] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const waiting = sentTo === phone && seconds > 0;

  // 使用截止时间计算剩余秒数，标签页切回前台时不会延长冷却时间。
  useEffect(() => {
    if (!deadline) {
      return undefined;
    }
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);

  const sendCode = async () => {
    if (busy || waiting || !phoneRef.current.reportValidity()) {
      return;
    }
    setBusy('sending');
    setError('');
    try {
      await requestResetCode(phone);
      setSentTo(phone);
      setSeconds(60);
      setDeadline(Date.now() + 60000);
      codeRef.current.value = '';
    } catch (failure) {
      setError(resetErrors[failure.status] || '暂时无法发送验证码，请稍后重试');
    } finally {
      setBusy('');
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) {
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
    setBusy('resetting');
    setError('');
    try {
      await resetPassword({ phone, code, newPassword, confirmPassword });
      onBack(phone, true);
    } catch (failure) {
      setError(resetErrors[failure.status] || '重置失败，请检查网络后重试');
    } finally {
      setBusy('');
    }
  };

  const sendLabel = sentTo === phone && sentTo ? '重新获取' : '获取验证码';
  const codeLabel = waiting ? `${seconds} 秒后重发` : sendLabel;
  return (
    <form className="reset-form" onSubmit={submit}>
      <h1>重置密码</h1>
      <p>使用注册时的手机号获取验证码，设置新密码。</p>
      <fieldset disabled={Boolean(busy)}>
        <label>
          手机号
          <span className="auth-input">
            <Phone aria-hidden="true" />
            <input
              ref={phoneRef}
              type="tel"
              inputMode="numeric"
              pattern="1[3-9][0-9]{9}"
              title="请输入 11 位中国大陆手机号"
              name="phone"
              autoComplete="username"
              placeholder="请输入 11 位手机号"
              maxLength={11}
              required
              value={phone}
              onChange={(event) => {
                setPhone(event.target.value);
                setError('');
                codeRef.current.value = '';
              }}
            />
          </span>
        </label>
        <div>
          <label htmlFor="reset-code">手机验证码</label>
          <span className="auth-input reset-code">
            <MessageSquareText aria-hidden="true" />
            <input
              id="reset-code"
              ref={codeRef}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              title="请输入 6 位数字验证码"
              maxLength={6}
              required
              placeholder="6 位验证码"
            />
            <button type="button" disabled={waiting} onClick={sendCode}>
              {busy === 'sending' ? '发送中…' : codeLabel}
            </button>
          </span>
          <div className="reset-hint" role="status">
            {sentTo && sentTo === phone
              ? '若手机号已注册，请在本地 Redis 查看模拟短信，验证码 5 分钟内有效。'
              : '本地模拟短信，不会向手机实际发送。'}
          </div>
        </div>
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
          {busy === 'resetting' ? '正在重置…' : '重置密码'}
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
