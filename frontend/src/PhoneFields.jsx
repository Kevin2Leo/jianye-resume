import React, { useEffect, useRef, useState } from 'react';
import { MessageSquareText, Phone } from 'lucide-react';
import { requestLoginCode, requestRegistrationCode, requestResetCode } from './api.js';

const senders = {
  sms: requestLoginCode,
  register: requestRegistrationCode,
  reset: requestResetCode,
};

const sendErrors = {
  400: '请检查手机号格式',
  403: '登录状态已变化，请刷新页面后重试',
  429: '请求过于频繁，请稍后再试',
  503: '本地模拟短信暂不可用，请检查 Redis 服务',
};

/**
 * 密码登录只填写手机号，其他场景分别申请对应的验证码。切换用途或手机号时清空验证码。
 * @param {object} props 手机号和验证码表单参数。
 * @param {'password' | 'sms' | 'register' | 'reset'} props.purpose 当前操作。
 * @param {string} props.phone 当前手机号。
 * @param {(value: string) => void} props.setPhone 更新手机号。
 * @param {(value: string) => void} props.setError 更新表单提示。
 * @param {boolean} props.sending 是否正在申请验证码。
 * @param {(value: boolean) => void} props.setSending 发送期间禁用整个表单。
 */
export function PhoneFields({ purpose, phone, setPhone, setError, sending, setSending }) {
  const phoneRef = useRef(/** @type {HTMLInputElement | null} */ (null));
  const codeRef = useRef(/** @type {HTMLInputElement | null} */ (null));
  // 同一手机号可以分别申请注册和登录验证码，不共用倒计时。
  const [deliveries, setDeliveries] = useState(
    /** @type {Record<string, {phone: string, deadline: number}>} */ ({}),
  );
  const [now, setNow] = useState(0);
  const delivery = deliveries[purpose];
  const sent = delivery?.phone === phone;
  const deadline = sent ? delivery.deadline : 0;
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  const waiting = seconds > 0;
  const ticking = Object.values(deliveries).some((entry) => entry.deadline > now);

  // 切换到其他登录方式时仍然计时，所有用途的冷却结束后再停表。
  useEffect(() => {
    if (!ticking) {
      return undefined;
    }
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [ticking]);

  const sendCode = async () => {
    if (purpose === 'password' || sending || waiting || !phoneRef.current.reportValidity()) {
      return;
    }
    setSending(true);
    setError('');
    try {
      await senders[purpose](phone);
      const sentAt = Date.now();
      setNow(sentAt);
      setDeliveries((entries) => ({ ...entries, [purpose]: { phone, deadline: sentAt + 60000 } }));
      codeRef.current.value = '';
    } catch (failure) {
      setError(sendErrors[failure.status] || '暂时无法发送验证码，请稍后重试');
    } finally {
      setSending(false);
    }
  };

  const sendLabel = sent ? '重新获取' : '获取验证码';
  const codeLabel = waiting ? `${seconds} 秒后重发` : sendLabel;

  const hint =
    purpose === 'register'
      ? '若手机号尚未注册，请在本地 Redis 查看模拟短信，验证码 5 分钟内有效。'
      : '若手机号已注册，请在本地 Redis 查看模拟短信，验证码 5 分钟内有效。';
  return (
    <>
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
            }}
          />
        </span>
      </label>
      {purpose !== 'password' && (
        <div>
          <label htmlFor="sms-code">手机验证码</label>
          <span className="auth-input sms-code">
            <MessageSquareText aria-hidden="true" />
            <input
              key={purpose + phone}
              id="sms-code"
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
              {sending ? '发送中…' : codeLabel}
            </button>
          </span>
          <div className="sms-hint" role="status">
            {sent ? hint : '本地模拟短信，不会向手机实际发送。'}
          </div>
        </div>
      )}
    </>
  );
}
