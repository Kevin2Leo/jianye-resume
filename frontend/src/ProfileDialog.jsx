import React, { useId, useRef, useState } from 'react';
import {
  Camera,
  Eye,
  EyeOff,
  History,
  LockKeyhole,
  MonitorSmartphone,
  Phone,
  UserRound,
} from 'lucide-react';
import { AccountAvatar } from './AccountAvatar.jsx';
import { ChangePhoneForm } from './ChangePhoneForm.jsx';
import { CancelAccountForm } from './CancelAccountForm.jsx';
import { changePassword, updateProfile } from './api.js';
import { Dialog } from './Dialog.jsx';
import { IconButton } from './IconButton.jsx';
import { LoginDevices } from './LoginDevices.jsx';
import { LoginRecords } from './LoginRecords.jsx';
import { readAvatar } from './import.js';

/** @import { AccountProfile, Session, EndSession, Notify, LibraryStore } from './types' */

const maxNicknameLength = 24;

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
 * 资料、改密、换号与注销分别提交。切换时保留未保存的资料，清空密码和验证码。
 * @param {object} props 个人信息对话框参数。
 * @param {Session} props.session 当前登录会话。
 * @param {LibraryStore} props.store 换号前同步当前账号的简历草稿。
 * @param {AccountProfile} props.initialProfile 已保存的个人资料。
 * @param {(profile: AccountProfile) => void} props.onSaved 保存后同步顶栏展示。
 * @param {EndSession} props.endSession 会话失效回调。
 * @param {() => void} props.onDismiss 关闭对话框。
 * @param {Notify} props.notify 保存成功提示。
 */
export function ProfileDialog({
  session,
  store,
  initialProfile,
  onSaved,
  endSession,
  onDismiss,
  notify,
}) {
  const [email, setEmail] = useState(initialProfile.email);
  const [nickname, setNickname] = useState(initialProfile.nickname);
  const [avatar, setAvatar] = useState(initialProfile.avatar);
  const [reading, setReading] = useState(false);
  const fileInput = useRef(/** @type {HTMLInputElement | null} */ (null));
  const nicknameLength = Array.from(nickname.trim()).length;
  const tooLong = nicknameLength > maxNicknameLength;
  const [page, setPage] = useState('profile');
  const editingPassword = page === 'password';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const minimum = session.passwordMinLength ?? 10;
  const submitLabel = editingPassword ? '确认修改' : '保存';
  const avatarLabel = avatar ? '更换头像' : '上传头像';

  const chooseAvatar = async (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    // 允许用户连续选择同一个文件，失败时仍保留原来的预览。
    input.value = '';
    if (!file || busy) {
      return;
    }
    setError('');
    setMessage('');
    setReading(true);
    setBusy(true);
    try {
      setAvatar(await readAvatar(file));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setReading(false);
      setBusy(false);
    }
  };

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
        if (tooLong) {
          return setError(`昵称不能超过 ${maxNicknameLength} 个字符`);
        }
        const profile = { email: email.trim(), nickname: nickname.trim(), avatar };
        await updateProfile(session, {
          email: profile.email,
          nickname: profile.nickname === initialProfile.nickname ? undefined : profile.nickname,
          avatar: avatar === initialProfile.avatar ? undefined : avatar,
        });
        onSaved(profile);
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
        setError(
          editingPassword ? `请设置 ${minimum} 至 128 位的新密码` : '请检查昵称、头像或邮箱格式',
        );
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
        <button
          type="button"
          aria-pressed={page === 'history'}
          disabled={busy}
          onClick={() => switchPage('history')}
        >
          <History size={16} aria-hidden="true" />
          登录记录
        </button>
        <button
          type="button"
          aria-pressed={page === 'devices'}
          disabled={busy}
          onClick={() => switchPage('devices')}
        >
          <MonitorSmartphone size={16} aria-hidden="true" />
          登录设备
        </button>
      </div>
      {message && (
        <div role="status" className="profile-success">
          {message}
        </div>
      )}
      {page === 'history' && <LoginRecords session={session} endSession={endSession} />}
      {page === 'devices' && (
        <LoginDevices session={session} endSession={endSession} busy={busy} setBusy={setBusy} />
      )}
      {page === 'phone' && (
        <ChangePhoneForm
          session={session}
          store={store}
          endSession={endSession}
          onDismiss={onDismiss}
          busy={busy}
          setBusy={setBusy}
        />
      )}
      {(page === 'profile' || editingPassword) && (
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
                <div className="profile-avatar">
                  <AccountAvatar avatar={avatar} nickname={nickname} />
                  <div>
                    <div className="avatar-actions">
                      <button
                        type="button"
                        className="outline"
                        onClick={() => fileInput.current.click()}
                      >
                        <Camera size={16} aria-hidden="true" />
                        {reading ? '处理中…' : avatarLabel}
                      </button>
                      {avatar && (
                        <button
                          type="button"
                          className="remove-avatar"
                          onClick={() => {
                            setAvatar('');
                            setError('');
                          }}
                        >
                          移除头像
                        </button>
                      )}
                    </div>
                    <input
                      type="file"
                      aria-label="选择头像"
                      accept="image/jpeg,image/png,image/webp"
                      ref={fileInput}
                      onChange={chooseAvatar}
                      hidden
                    />
                    <p>JPG、PNG、WebP，≤ 5 MB</p>
                  </div>
                </div>
                <label htmlFor="profile-nickname" className="nickname-label">
                  昵称（选填）
                  <span id="nickname-count" className={tooLong ? 'over-limit' : ''}>
                    {tooLong && '已超出上限 '}
                    {nicknameLength}/{maxNicknameLength}
                  </span>
                </label>
                <input
                  id="profile-nickname"
                  name="nickname"
                  autoComplete="nickname"
                  placeholder="请输入昵称"
                  value={nickname}
                  aria-describedby="nickname-count"
                  aria-invalid={tooLong}
                  onChange={(event) => setNickname(event.target.value)}
                />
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
                <p>邮箱仅用于联系。账号资料不会同步到简历。</p>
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
            <button
              type="submit"
              className="primary"
              disabled={busy || (!editingPassword && tooLong)}
            >
              {busy && !reading ? '保存中…' : submitLabel}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
