import React, { useId, useState } from 'react';
import { Eye, EyeOff, LockKeyhole, Phone, UserRound } from 'lucide-react';
import { ChangePhoneForm } from './ChangePhoneForm.jsx';
import { CancelAccountForm } from './CancelAccountForm.jsx';
import { changePassword, updateProfile } from './api.js';
import { Dialog } from './Dialog.jsx';
import { IconButton } from './IconButton.jsx';

/** @import { Session, EndSession, Notify, LibraryStore } from './types' */

/**
 * 每个密码框独立控制可见性，明文只在提交时从表单读取。
 * @param {{name: string, label: string, placeholder: string, minLength?: number}} props 输入要求。
 */
function PasswordField({ name, label, placeholder, minLength }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="profile-password">
      <label htmlFor={id}>{label}</label>
      <div>
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          name={name}
          autoComplete={name === 'currentPassword' ? 'current-password' : 'new-password'}
          placeholder={placeholder}
          minLength={minLength}
          maxLength={128}
          required
        />
        <IconButton
          icon={visible ? EyeOff : Eye}
          label={`${visible ? '隐藏' : '显示'}${label}`}
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        />
      </div>
    </div>
  );
}

/**
 * 资料、改密、换号与注销分别提交。切换时保留未保存的邮箱，清空密码和验证码。
 * @param {object} props 个人信息对话框参数。
 * @param {Session} props.session 当前登录会话。
 * @param {LibraryStore} props.store 换号前同步当前账号的简历草稿。
 * @param {string} props.initialEmail 已保存的联系邮箱。
 * @param {EndSession} props.endSession 会话失效回调。
 * @param {() => void} props.onDismiss 关闭对话框。
 * @param {Notify} props.notify 保存成功提示。
 */
export function ProfileDialog({ session, store, initialEmail, endSession, onDismiss, notify }) {
  const [email, setEmail] = useState(initialEmail);
  const [page, setPage] = useState('profile');
  const editingPassword = page === 'password';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const minimum = session.passwordMinLength ?? 10;
  const submitLabel = editingPassword ? '确认修改' : '保存';

  const switchPage = (next) => {
    setPage(next);
    setError('');
    setMessage('');
  };

  const save = async (event) => {
    event.preventDefault();
    if (busy) {
      return;
    }
    const data = new FormData(event.currentTarget);
    setError('');
    setMessage('');
    setBusy(true);
    try {
      if (!editingPassword) {
        await updateProfile(session, email.trim());
        onDismiss();
        notify('个人信息已保存');
        return;
      }
      const currentPassword = String(data.get('currentPassword') ?? '');
      const newPassword = String(data.get('newPassword') ?? '');
      const confirmPassword = String(data.get('confirmPassword') ?? '');
      if (!currentPassword.trim() || !newPassword.trim()) {
        return setError('密码不能全为空格');
      }
      if (newPassword !== confirmPassword) {
        return setError('两次输入的新密码不一致');
      }
      if (newPassword === currentPassword) {
        return setError('新密码不能与原密码相同');
      }
      await changePassword(session, { currentPassword, newPassword, confirmPassword });
      switchPage('profile');
      setMessage('密码已修改，其他设备需使用新密码重新登录。');
    } catch (failure) {
      if (failure.status === 401 || failure.status === 403) {
        endSession('登录状态已变化，请重新登录');
      } else if (failure.status === 422) {
        setError('原密码不正确，请重新输入');
      } else if (failure.status === 409) {
        setError('密码已在其他设备上修改，请重新登录');
      } else if (failure.status === 400) {
        setError(editingPassword ? `请设置 ${minimum} 至 128 位的新密码` : '请检查邮箱格式');
      } else {
        setError('保存失败，请检查网络后重试');
      }
    } finally {
      setBusy(false);
    }
  };

  if (page === 'cancel') {
    return (
      <Dialog key="cancel" title="注销账号" onDismiss={onDismiss} busy={busy}>
        <CancelAccountForm
          session={session}
          store={store}
          endSession={endSession}
          busy={busy}
          setBusy={setBusy}
          onBack={() => switchPage('profile')}
        />
      </Dialog>
    );
  }

  return (
    <Dialog title="个人信息" onDismiss={onDismiss} busy={busy}>
      <div className="profile-options" role="group" aria-label="个人信息设置">
        <button
          type="button"
          aria-pressed={page === 'profile'}
          disabled={busy}
          onClick={() => switchPage('profile')}
        >
          <UserRound size={16} aria-hidden="true" />
          基本资料
        </button>
        <button
          type="button"
          aria-pressed={editingPassword}
          disabled={busy}
          onClick={() => switchPage('password')}
        >
          <LockKeyhole size={16} aria-hidden="true" />
          修改密码
        </button>
        {session.localSmsEnabled && (
          <button
            type="button"
            aria-pressed={page === 'phone'}
            disabled={busy}
            onClick={() => switchPage('phone')}
          >
            <Phone size={16} aria-hidden="true" />
            更换手机号
          </button>
        )}
      </div>
      {message && (
        <div role="status" className="profile-success">
          {message}
        </div>
      )}
      {page === 'phone' ? (
        <ChangePhoneForm
          session={session}
          store={store}
          endSession={endSession}
          onDismiss={onDismiss}
          busy={busy}
          setBusy={setBusy}
        />
      ) : (
        <form key={page} className="account-profile" onSubmit={save}>
          <fieldset disabled={busy} onInput={() => setError('')}>
            {editingPassword ? (
              <>
                <input type="hidden" autoComplete="username" value={session.user.phone} />
                <PasswordField name="currentPassword" label="原密码" placeholder="请输入原密码" />
                <PasswordField
                  name="newPassword"
                  label="新密码"
                  placeholder={`请设置 ${minimum} 至 128 位新密码`}
                  minLength={minimum}
                />
                <PasswordField
                  name="confirmPassword"
                  label="确认新密码"
                  placeholder="请再次输入新密码"
                  minLength={minimum}
                />
                <p>本设备保持登录，其他设备需重新登录。</p>
              </>
            ) : (
              <>
                <label>
                  登录手机号
                  <input type="tel" value={session.user.phone} readOnly />
                </label>
                <label>
                  联系邮箱（选填）
                  <input
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                    placeholder="请输入联系邮箱"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
                <p>邮箱仅用于个人联系，不用于登录。修改后不会更改简历中的联系方式。</p>
              </>
            )}
          </fieldset>
          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}
          <div className="dialog-actions">
            {session.localSmsEnabled && page === 'profile' && (
              <button
                type="button"
                className="cancel-entry"
                disabled={busy}
                onClick={() => switchPage('cancel')}
              >
                注销账号
              </button>
            )}
            <button type="button" className="outline" disabled={busy} onClick={onDismiss}>
              取消
            </button>
            <button type="submit" className="primary" disabled={busy}>
              {busy ? '保存中…' : submitLabel}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
