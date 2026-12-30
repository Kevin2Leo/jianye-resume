import React, { useRef, useState } from 'react';
import { changePhone, requestPhoneChangeCode } from './api.js';
import { authChannel } from './auth-channel.js';
import { useSmsCooldown } from './use-sms-cooldown.js';

/** @import { WorkspaceProps } from './types' */

const errors = {
  400: '请检查新手机号和两条验证码的格式',
  409: '新手机号已被其他账号使用，请更换号码',
  422: '原手机号或新手机号的验证码错误或已失效，请核对后重试',
  429: '发送过于频繁，请稍后再试',
  503: '本地模拟短信暂不可用，请检查 Redis 服务',
};

const recipients = /** @type {const} */ ([
  { target: 'OLD', label: '原手机号验证码', name: 'oldCode' },
  { target: 'NEW', label: '新手机号验证码', name: 'newCode' },
]);

/**
 * 只有两条验证码同时有效才会换号。验证码保留在输入框中，修改新号码后清空两侧输入。
 * @param {WorkspaceProps & {busy: boolean, setBusy: (busy: boolean) => void,
 *   onDismiss: () => void}} props 当前账号和对话框状态。
 */
export function ChangePhoneForm({ session, store, endSession, onDismiss, busy, setBusy }) {
  const phoneRef = useRef(/** @type {HTMLInputElement | null} */ (null));
  const [newPhone, setNewPhone] = useState('');
  const [error, setError] = useState('');
  const [action, setAction] = useState('');
  const [sent, setSent] = useState({ OLD: '', NEW: '' });
  const { start, secondsLeft } = useSmsCooldown();
  const current = session.user.phone;

  const deliveryHint = () => {
    const oldSent = newPhone && sent.OLD === newPhone;
    const newSent = newPhone && sent.NEW === newPhone;
    if (oldSent && newSent) {
      return '两条验证码已存入本地 Redis，5 分钟内有效。';
    }
    if (oldSent || newSent) {
      return oldSent
        ? '原号验证码已生成，请再获取新号验证码。'
        : '新号验证码已生成，请再获取原号验证码。';
    }
    if (sent.OLD || sent.NEW) {
      return '新手机号已更改，请为这次换号重新获取两条验证码。';
    }
    return '先填写新手机号，再分别获取验证码。仅模拟短信，不会实际发送。';
  };

  const validPhone = () => {
    if (!phoneRef.current.reportValidity()) {
      return false;
    }
    if (newPhone === current) {
      setError('新手机号不能与原手机号相同');
      return false;
    }
    return true;
  };

  const handleFailure = (failure) => {
    if (failure.status === 401 || failure.status === 403) {
      endSession('登录状态已变化，请重新登录');
      return;
    }
    setError(errors[failure.status] || '操作失败，请检查网络后重试');
  };

  // 原号码的冷却期不随新号码变化，两个收件箱互不影响。
  const receiver = (target) => (target === 'OLD' ? current : newPhone);
  const send = async ({ target, name }) => {
    if (busy || !validPhone() || secondsLeft(receiver(target))) {
      return;
    }
    setBusy(true);
    setAction(target);
    setError('');
    try {
      await requestPhoneChangeCode(session, newPhone, target);
      start(receiver(target));
      setSent((previous) => ({ ...previous, [target]: newPhone }));
      // 重发时仅清空本次发送对应的旧验证码。
      const input = phoneRef.current.form.elements.namedItem(name);
      if (input instanceof HTMLInputElement) {
        input.value = '';
      }
    } catch (failure) {
      handleFailure(failure);
    } finally {
      setAction('');
      setBusy(false);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy || !validPhone()) {
      return;
    }
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setAction('save');
    setError('');
    try {
      // 换号后会结束所有登录会话，先确保当前页面的简历修改已经保存。
      await store.flush();
      if (store.snapshot().pending.length) {
        return setError('简历还有未同步的修改，请先完成同步再换号');
      }
      await changePhone(session, {
        newPhone,
        oldCode: String(data.get('oldCode') ?? ''),
        newCode: String(data.get('newCode') ?? ''),
      });
      authChannel?.postMessage('changed');
      endSession('', { phone: newPhone, message: '手机号已更换，请使用新手机号重新登录。' });
    } catch (failure) {
      handleFailure(failure);
    } finally {
      setAction('');
      setBusy(false);
    }
  };

  return (
    <form className="account-profile change-phone" onSubmit={submit}>
      <fieldset disabled={busy} onInput={() => setError('')}>
        <div className="current-phone">
          原手机号 <strong>{current}</strong>
        </div>
        <label>
          新手机号
          <input
            ref={phoneRef}
            type="tel"
            inputMode="numeric"
            autoComplete="off"
            name="newPhone"
            pattern="1[3-9][0-9]{9}"
            title="请输入 11 位中国大陆手机号"
            placeholder="请输入未注册的 11 位手机号"
            maxLength={11}
            required
            value={newPhone}
            onChange={(event) => setNewPhone(event.target.value)}
          />
        </label>
        {recipients.map((item) => {
          const { target, name, label } = item;
          const seconds = secondsLeft(receiver(target));
          const delivered = newPhone && sent[target] === newPhone;
          let buttonLabel = delivered ? '重新获取' : '获取验证码';
          if (action === target) {
            buttonLabel = '发送中…';
          } else if (seconds) {
            buttonLabel = `${seconds} 秒后重发`;
          }
          return (
            <div key={target}>
              <label htmlFor={name}>{label}</label>
              <div className="change-code">
                <input
                  key={newPhone}
                  id={name}
                  name={name}
                  inputMode="numeric"
                  autoComplete="off"
                  pattern="[0-9]{6}"
                  title="请输入 6 位数字验证码"
                  placeholder="6 位验证码"
                  maxLength={6}
                  required
                />
                <button
                  type="button"
                  disabled={seconds > 0}
                  aria-label={`获取${label}`}
                  onClick={() => send(item)}
                >
                  {buttonLabel}
                </button>
              </div>
            </div>
          );
        })}
        <p role="status" className="phone-note">
          {deliveryHint()}
        </p>
        <p>更换后所有设备需重新登录，简历中的联系方式不变。</p>
      </fieldset>
      {error && (
        <div className="auth-error" role="alert">
          {error}
        </div>
      )}
      <div className="dialog-actions">
        <button type="button" className="outline" disabled={busy} onClick={onDismiss}>
          取消
        </button>
        <button type="submit" className="primary" disabled={busy}>
          {action === 'save' ? '更换中…' : '确认更换'}
        </button>
      </div>
    </form>
  );
}
