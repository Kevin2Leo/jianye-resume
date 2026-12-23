import React, { useEffect, useRef, useState } from 'react';
import { FolderInput, LogOut, Phone, UserRound } from 'lucide-react';
import { claimLegacy, getProfile, signOut, updateProfile } from './api.js';
import { authChannel } from './auth-channel.js';
import { Dialog } from './Dialog.jsx';

/** @import { WorkspaceProps, Notify } from './types' */

/**
 * 迁入旧版简历必须主动确认，未同步的草稿在退出前单独提醒。
 * @param {WorkspaceProps & { notify: Notify }} props 当前账号与同步实例。
 */
export function AccountMenu({ session, store, endSession, notify }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState(/** @type {{email: string} | null} */ (null));
  const [profileError, setProfileError] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const menuRef = useRef(null);
  const { user, legacyCount } = session;
  const maskedPhone = `${user.phone.slice(0, 3)}****${user.phone.slice(-4)}`;
  const isImport = confirmation === 'import';

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const handlePointerDown = (event) => {
      if (!menuRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const openProfile = async () => {
    setBusy(true);
    setProfileError('');
    try {
      setProfile(await getProfile(session));
      setOpen(false);
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        endSession('登录状态已变化，请重新登录');
      } else {
        notify('无法加载个人信息，请稍后重试');
      }
    } finally {
      setBusy(false);
    }
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    if (busy) {
      return;
    }
    setBusy(true);
    setProfileError('');
    try {
      await updateProfile(session, profile.email.trim());
      setProfile(null);
      notify('个人信息已保存');
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        endSession('登录状态已变化，请重新登录');
      } else {
        setProfileError(error.status === 400 ? '请检查邮箱格式' : '保存失败，请稍后重试');
      }
    } finally {
      setBusy(false);
    }
  };

  async function runAction(action, confirmed = false) {
    if (busy) {
      return;
    }
    setBusy(true);
    setConfirmation('');
    try {
      await store.sync();
      if (store.snapshot().pending.length) {
        if (action === 'import') {
          notify('请先完成当前简历的同步');
          return;
        }
        if (!confirmed) {
          setConfirmation('logout');
          return;
        }
      }
      if (action === 'import') {
        await claimLegacy(session);
        window.location.reload();
      } else {
        await signOut(session);
        authChannel?.postMessage('changed');
        endSession();
      }
    } catch (error) {
      if (error.status === 401 || error.status === 403) {
        endSession('登录已失效，请重新登录');
        return;
      }
      notify(action === 'import' ? '未能迁入，请稍后重试' : '退出失败，请检查网络后重试');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="account-menu" ref={menuRef}>
      <button
        type="button"
        className="account-avatar"
        aria-label="账号菜单"
        aria-expanded={open}
        title={maskedPhone}
        onClick={() => setOpen(!open)}
      >
        <UserRound size={18} aria-hidden="true" />
      </button>
      {open && (
        <div className="account-list">
          <div>
            <Phone size={16} />
            <span>{maskedPhone}</span>
          </div>
          <button type="button" disabled={busy} onClick={openProfile}>
            <UserRound size={16} />
            个人信息
          </button>
          {legacyCount > 0 && (
            <button type="button" disabled={busy} onClick={() => setConfirmation('import')}>
              <FolderInput size={16} />
              迁入旧版简历（{legacyCount}）
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => runAction('logout')}>
            <LogOut size={16} />
            退出登录
          </button>
        </div>
      )}
      {profile && (
        <Dialog title="个人信息" onDismiss={() => setProfile(null)}>
          <form className="account-profile" onSubmit={saveProfile}>
            <label>
              登录手机号
              <input type="tel" value={user.phone} readOnly />
            </label>
            <label>
              联系邮箱（选填）
              <input
                type="email"
                autoComplete="email"
                maxLength={254}
                placeholder="请输入联系邮箱"
                value={profile.email}
                disabled={busy}
                onChange={(event) => setProfile({ email: event.target.value })}
              />
            </label>
            <p>邮箱仅用于个人联系，不用于登录。修改后不会更改简历中的联系方式。</p>
            {profileError && (
              <div className="auth-error" role="alert">
                {profileError}
              </div>
            )}
            <div className="dialog-actions">
              <button
                type="button"
                className="outline"
                disabled={busy}
                onClick={() => setProfile(null)}
              >
                取消
              </button>
              <button type="submit" className="primary" disabled={busy}>
                {busy ? '保存中…' : '保存'}
              </button>
            </div>
          </form>
        </Dialog>
      )}
      {confirmation && (
        <Dialog
          title={isImport ? '迁入旧版简历' : '退出登录'}
          onDismiss={() => setConfirmation('')}
        >
          {isImport ? (
            <p>
              将本浏览器原匿名工作区的 {legacyCount} 份简历（含回收站）迁入 {maskedPhone}？
              请确认均为本人简历，迁入后其他账号无法再次领取。
            </p>
          ) : (
            <p>尚有未同步的编辑。退出后请保留此标签页，用原账号重新登录以继续同步。确认退出？</p>
          )}
          <div className="dialog-actions">
            <button type="button" className="outline" onClick={() => setConfirmation('')}>
              取消
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => runAction(confirmation, true)}
            >
              {isImport ? '确认迁入' : '确认退出'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
