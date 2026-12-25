import React, { useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { cancelAccount, requestCancellationCode } from './api.js';
import { authChannel } from './auth-channel.js';
import { clearAccountDrafts } from './resumes.js';
import { useSmsCooldown } from './use-sms-cooldown.js';

/** @import { WorkspaceProps } from './types' */

const errors = {
  400: '请输入 6 位验证码并勾选注销确认',
  422: '注销验证码错误或已失效，请核对后重试',
  429: '发送过于频繁，请稍后再试',
  503: '本地模拟短信暂不可用，请检查 Redis 服务',
};

/**
 * 注销只验证当前账号绑定的手机号，保留输入框中的前导零，不持久化验证码。
 * @param {WorkspaceProps & {busy: boolean, setBusy: (busy: boolean) => void,
 *   onBack: () => void}} props 当前会话及对话框状态。
 */
export function CancelAccountForm({ session, store, endSession, busy, setBusy, onBack }) {
  const codeRef = useRef(/** @type {HTMLInputElement | null} */ (null));
  const [sent, setSent] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [action, setAction] = useState('');
  const { start, secondsLeft } = useSmsCooldown();
  const { phone, id } = session.user;
  const seconds = secondsLeft(phone);
  let sendLabel = sent ? '重新获取' : '获取验证码';
  if (action === 'send') {
    sendLabel = '发送中…';
  } else if (seconds) {
    sendLabel = `${seconds} 秒后重发`;
  }

  const handleFailure = (failure) => {
    if (failure.status === 401 || failure.status === 403) {
      endSession('登录状态已变化，请重新登录');
      return;
    }
    setError(errors[failure.status] || '操作未能确认，请检查网络后重试');
  };

  const send = async () => {
    if (busy || seconds) {
      return;
    }
    setBusy(true);
    setAction('send');
    setError('');
    try {
      await requestCancellationCode(session);
      codeRef.current.value = '';
      start(phone);
      setSent(true);
    } catch (failure) {
      handleFailure(failure);
    } finally {
      setAction('');
      setBusy(false);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy || !confirmed) {
      return;
    }
    setBusy(true);
    setAction('cancel');
    setError('');
    try {
      await cancelAccount(session, { code: codeRef.current.value, confirmed });
    } catch (failure) {
      handleFailure(failure);
      return;
    } finally {
      setAction('');
      setBusy(false);
    }
    // 仅在服务端确认删除后停止同步，避免操作失败时丢失本地草稿。
    store.dispose();
    clearAccountDrafts(id);
    authChannel?.postMessage({ type: 'cancelled', accountId: id });
    endSession('', { message: '账号已注销，所有设备均已退出登录。' });
  };

  return (
    <form className="account-profile" onSubmit={submit}>
      <div className="cancel-warning">
        <TriangleAlert size={18} aria-hidden="true" />
        <div>
          <strong>注销后无法恢复</strong>
          <p>
            账号资料和全部简历（含回收站）将永久删除，本页草稿也会清空。请先导出需要保留的简历。
          </p>
        </div>
      </div>
      <fieldset disabled={busy} onInput={() => setError('')}>
        <label htmlFor="cancel-code">
          手机验证码（{phone.slice(0, 3)} **** {phone.slice(-4)}）
        </label>
        <div className="change-code">
          <input
            ref={codeRef}
            id="cancel-code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            title="请输入 6 位数字验证码"
            placeholder="6 位验证码"
            maxLength={6}
            required
          />
          <button type="button" disabled={seconds > 0} onClick={send}>
            {sendLabel}
          </button>
        </div>
        <p role="status">
          {sent
            ? '请在本地 Redis 查看注销验证码，5 分钟内有效。'
            : '仅模拟短信，不会向手机实际发送。'}
        </p>
        <label className="cancel-check">
          <input
            type="checkbox"
            name="confirmed"
            checked={confirmed}
            required
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          我确认永久删除账号和全部简历
        </label>
      </fieldset>
      {error && (
        <div className="auth-error" role="alert">
          {error}
        </div>
      )}
      <div className="dialog-actions">
        <button type="button" className="outline" disabled={busy} onClick={onBack}>
          暂不注销
        </button>
        <button type="submit" className="primary cancel-submit" disabled={busy || !confirmed}>
          {action === 'cancel' ? '注销中…' : '确认注销'}
        </button>
      </div>
    </form>
  );
}
