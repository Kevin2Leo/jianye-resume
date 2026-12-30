import React, { useEffect, useRef, useState } from 'react';
import { FolderInput, LogOut, UserRound } from 'lucide-react';
import { AccountAvatar } from './AccountAvatar.jsx';
import { claimLegacy, getProfile, signOut } from './api.js';
import { authChannel } from './auth-channel.js';
import { Dialog } from './Dialog.jsx';
import { ProfileDialog } from './ProfileDialog.jsx';

/** @import { AccountProfile, WorkspaceProps, Notify } from './types' */

/**
 * 迁入旧版简历必须主动确认，未同步的草稿在退出前单独提醒。
 * @param {WorkspaceProps & { notify: Notify }} props 当前账号与同步实例。
 */
export function AccountMenu({ session, store, endSession, notify }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [profile, setProfile] = useState(/** @type {AccountProfile | null} */ (null));
  const [editing, setEditing] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const menuRef = useRef(null);
  const { user, legacyCount } = session;
  const maskedPhone = `${user.phone.slice(0, 3)}****${user.phone.slice(-4)}`;
  const isImport = confirmation === 'import';

  // 顶栏预加载不阻塞简历编辑，迟到的响应不覆盖用户已修改的资料。
  useEffect(() => {
    const controller = new AbortController();
    getProfile(session, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setProfile((current) => current ?? data);
        }
      })
      .catch(() => {
        // 网络不可用时保留默认头像，打开个人信息时重新读取并提示错误。
      });
    return () => controller.abort();
  }, [session]);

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
    try {
      setProfile(await getProfile(session));
      setEditing(true);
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

  async function runAction(action, confirmed = false) {
    if (busy) {
      return;
    }
    setBusy(true);
    setConfirmation('');
    try {
      await store.flush();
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
        title={profile?.nickname || maskedPhone}
        onClick={() => setOpen(!open)}
      >
        <AccountAvatar avatar={profile?.avatar} nickname={profile?.nickname} />
      </button>
      {open && (
        <div className="account-list">
          <div className="account-identity">
            <AccountAvatar avatar={profile?.avatar} nickname={profile?.nickname} />
            <div>
              {profile?.nickname && <strong title={profile.nickname}>{profile.nickname}</strong>}
              <span>{maskedPhone}</span>
            </div>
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
      {editing && profile && (
        <ProfileDialog
          session={session}
          store={store}
          initialProfile={profile}
          onSaved={setProfile}
          endSession={endSession}
          onDismiss={() => setEditing(false)}
          notify={notify}
        />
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
