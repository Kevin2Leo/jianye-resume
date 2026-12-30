import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import { getSession, resumeApi, signIn, signInByCode } from './api.js';
import { clearAccountDrafts, createLibrary } from './resumes.js';
import { authChannel } from './auth-channel.js';
import { LoginCityDialog } from './LoginCityDialog.jsx';
import { PhoneFields } from './PhoneFields.jsx';
import { PasswordResetForm } from './PasswordResetForm.jsx';

/** @import { Session, EndSession, SessionResult, WorkspaceProps } from './types' */

/** @typedef {React.ComponentType<WorkspaceProps>} Workspace */

const sessionTimeoutMs = 30 * 60 * 1000;
const resumeRefreshMs = 60_000;
const loginErrors = {
  400: '请检查手机号、验证码和密码格式',
  401: '手机号或密码不正确',
  403: '登录状态已变化，请刷新页面后再试',
  409: '该手机号已注册，请直接登录',
  422: '验证码错误或已失效，请核对或重新获取',
  429: '请求过于频繁，请稍后再试',
  503: '本地模拟短信暂不可用，请检查 Redis 服务',
};

function Cover() {
  return (
    <div className="auth-cover" aria-hidden="true">
      <div className="auth-art">
        <div className="auth-sheet">
          <div className="auth-head">
            <div>
              <b>林知夏</b>
              <span>求职意向 · 产品经理</span>
            </div>
            <img src="/sample.png" alt="" />
          </div>
          {['教育背景', '工作经历', '项目经历'].map((name, index) => (
            <div className="auth-section" key={name}>
              <b>{name}</b>
              <i />
              <i />
              {index === 1 && <i />}
              <i />
            </div>
          ))}
        </div>
        <div className="auth-swatches">
          {['#166558', '#376689', '#c08a57', '#ad6171'].map((background) => (
            <i key={background} style={{ background }} />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * 登录与注册保留已输入的手机号，切换方式时清空密码、验证码和上次错误提示。
 * @param {object} props 登录和注册选项。
 * @param {(session: Session) => void} props.onSession 登录成功回调。
 * @param {string} props.notice 会话失效提示。
 * @param {SessionResult | undefined} props.result 换号或注销成功后的提示。
 * @param {number} props.passwordMinLength 后端要求的最短注册密码长度。
 * @param {boolean} props.localSmsEnabled 是否开放验证码登录、注册和找回密码。
 */
function Login({ onSession, notice, result, passwordMinLength, localSmsEnabled }) {
  const [mode, setMode] = useState(/** @type {'password' | 'sms' | 'register'} */ ('password'));
  const [recovering, setRecovering] = useState(false);
  const [successMessage, setSuccessMessage] = useState(result?.message ?? '');
  const [visible, setVisible] = useState(false);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [phone, setPhone] = useState(result?.phone ?? '');
  const register = mode === 'register';
  const sms = mode === 'sms';
  const actionLabel = register ? '注册并登录' : '登录';

  const switchMode = (next) => {
    setError('');
    setSuccessMessage('');
    setVisible(false);
    setMode(next);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (busy || sending) {
      return;
    }
    const data = new FormData(event.currentTarget);
    const code = String(data.get('code') ?? '');
    const password = String(data.get('password') ?? '');
    if (register && password !== data.get('confirm')) {
      return setError('两次输入的密码不一致');
    }
    if (!sms && !password.trim()) {
      return setError('密码不能全为空格');
    }
    setBusy(true);
    setError('');
    setSuccessMessage('');
    try {
      const session = sms
        ? await signInByCode(phone.trim(), code)
        : await signIn(phone.trim(), password, register ? code : undefined);
      authChannel?.postMessage('changed');
      onSession(session);
    } catch (failure) {
      setError(loginErrors[failure.status] || '暂时无法连接服务，请稍后重试');
    } finally {
      setBusy(false);
    }
  };
  if (recovering) {
    return (
      <PasswordResetForm
        initialPhone={phone}
        minimum={passwordMinLength}
        onBack={(number, success) => {
          setPhone(number);
          setRecovering(false);
          setSuccessMessage(success ? '密码已重置，请使用新密码登录。' : '');
        }}
      />
    );
  }
  return (
    <form className={register ? 'sms-form' : 'login-form'} onSubmit={handleSubmit}>
      <h1>{register ? '创建账号' : '欢迎回来'}</h1>
      <p>{register ? '使用手机号注册，开始制作你的第一份简历。' : '登录后，继续编辑你的简历。'}</p>
      <fieldset disabled={busy || sending}>
        {!register && localSmsEnabled && (
          <div className="login-methods" role="group" aria-label="登录方式">
            <button type="button" aria-pressed={!sms} onClick={() => switchMode('password')}>
              密码登录
            </button>
            <button type="button" aria-pressed={sms} onClick={() => switchMode('sms')}>
              验证码登录
            </button>
          </div>
        )}
        <PhoneFields
          purpose={mode}
          phone={phone}
          setPhone={setPhone}
          setError={setError}
          sending={sending}
          setSending={setSending}
        />
        {!sms && (
          <div>
            <div className="auth-password-title">
              <label htmlFor="auth-password">密码</label>
              {!register && localSmsEnabled && (
                <button
                  type="button"
                  className="link"
                  onClick={() => {
                    setError('');
                    setVisible(false);
                    setRecovering(true);
                  }}
                >
                  忘记密码？
                </button>
              )}
            </div>
            <span className="auth-input">
              <LockKeyhole />
              <input
                key={mode}
                id="auth-password"
                type={visible ? 'text' : 'password'}
                name="password"
                autoComplete={register ? 'new-password' : 'current-password'}
                required
                maxLength={128}
                minLength={register ? passwordMinLength : 1}
                placeholder={register ? `请设置 ${passwordMinLength} 至 128 位密码` : '请输入密码'}
              />
              <button
                type="button"
                aria-pressed={visible}
                aria-label={visible ? '隐藏密码' : '显示密码'}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </button>
            </span>
          </div>
        )}
        {register && (
          <label>
            确认密码
            <span className="auth-input">
              <LockKeyhole />
              <input
                type="password"
                name="confirm"
                required
                maxLength={128}
                autoComplete="new-password"
                placeholder="再次输入密码"
              />
            </span>
          </label>
        )}
        {successMessage && (
          <div className="auth-success" role="status">
            {successMessage}
          </div>
        )}
        {!successMessage && (error || notice) && (
          <div className="auth-error" role="alert">
            {error || notice}
          </div>
        )}
        <button type="submit" className="primary">
          {busy ? '请稍候…' : actionLabel}
          <ArrowRight />
        </button>
        {localSmsEnabled && (
          <div className="auth-switch">
            {register ? '已有账号？' : '还没有账号？'}
            <button
              type="button"
              className="link"
              onClick={() => switchMode(register ? 'password' : 'register')}
            >
              {register ? '直接登录' : '注册账号'}
            </button>
          </div>
        )}
      </fieldset>
    </form>
  );
}

/**
 * 每个账号独享一个同步实例。离开会话时同时取消在途请求、重试计时器和事件订阅。
 * @param {{session: Session, endSession: EndSession, editor: Workspace}} props 当前会话及编辑器。
 */
function SignedIn({ session, endSession, editor: Editor }) {
  const [store, setStore] = useState(/** @type {import('./types').LibraryStore | null} */ (null));
  useEffect(() => {
    const controller = new AbortController();
    const expire = () => endSession('登录状态已变化，请重新登录');
    const library = createLibrary(
      {
        getItem: (key) => sessionStorage.getItem(key),
        setItem: (key, value) => sessionStorage.setItem(key, value),
      },
      resumeApi(session, controller.signal),
      session.user.id,
      expire,
    );
    const checkSession = async () => {
      try {
        const current = await getSession(controller.signal);
        if (controller.signal.aborted) {
          return;
        }
        if (current.user?.id !== session.user.id) {
          expire();
          return;
        }
        await library.refresh();
      } catch (error) {
        // 被其他设备退出后，第一次请求会直接返回 401。网络错误仍保留未同步的草稿。
        if (!controller.signal.aborted && (error.status === 401 || error.status === 403)) {
          expire();
        }
      }
    };
    // 切回标签页时焦点和可见性事件可能同时触发，共用一次会话检查。
    let verification;
    const verify = () => {
      if (!document.hidden && !controller.signal.aborted) {
        verification ??= checkSession().finally(() => {
          verification = null;
        });
      }
    };
    let timer;
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(expire, sessionTimeoutMs);
    };
    resetTimer();
    // 其他设备产生的后台更新不能延长本窗口的空闲时间。
    let previous = library.snapshot();
    const unsubscribe = library.subscribe(() => {
      const next = library.snapshot();
      if ((previous.pending.length && !next.pending.length) || next.library !== previous.library) {
        resetTimer();
      }
      previous = next;
    });
    const refreshTimer = window.setInterval(() => {
      if (!document.hidden && navigator.onLine) {
        library.refresh();
      }
    }, resumeRefreshMs);
    window.addEventListener('online', library.sync);
    window.addEventListener('focus', verify);
    window.addEventListener('pageshow', verify);
    document.addEventListener('visibilitychange', verify);
    library.sync().then(() => {
      if (!controller.signal.aborted) {
        setStore(library);
      }
    });
    return () => {
      controller.abort();
      library.dispose();
      clearTimeout(timer);
      window.clearInterval(refreshTimer);
      unsubscribe();
      window.removeEventListener('online', library.sync);
      window.removeEventListener('focus', verify);
      window.removeEventListener('pageshow', verify);
      document.removeEventListener('visibilitychange', verify);
    };
  }, [session, endSession]);
  return (
    <>
      {store ? (
        <Editor store={store} session={session} endSession={endSession} />
      ) : (
        <div className="empty">正在打开简历…</div>
      )}
      {session.loginAlert && (
        <LoginCityDialog alert={session.loginAlert} session={session} endSession={endSession} />
      )}
    </>
  );
}

/**
 * 区分会话检查中、未登录和已登录三种状态，避免在账号未确认时读取简历。
 * @param {{editor: Workspace}} props 登录后挂载的编辑器。
 */
export function AccountGate({ editor }) {
  const [session, setSession] = useState(/** @type {Session | null | undefined} */ (undefined));
  // 退出登录后仍需展示当前环境的注册要求，不能依赖已清空的用户会话。
  const [passwordMinLength, setPasswordMinLength] = useState(10);
  const [localSmsEnabled, setLocalSmsEnabled] = useState(false);
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState(/** @type {SessionResult | undefined} */ (undefined));
  const endSession = useCallback(
    /** @type {EndSession} */ (
      (reason = '', outcome) => {
        setSession(null);
        setNotice(reason);
        setResult(outcome);
      }
    ),
    [],
  );
  useEffect(() => {
    let active = true;
    getSession()
      .catch((failure) => {
        // 被远程退出后直接刷新，首次请求由安全过滤器拦截。重新读取匿名会话以恢复登录选项。
        if (active && failure.status === 401) {
          setNotice('登录已失效，请重新登录');
          return getSession();
        }
        throw failure;
      })
      .then((data) => {
        if (active) {
          setPasswordMinLength(data.passwordMinLength ?? 10);
          setLocalSmsEnabled(data.localSmsEnabled === true);
          setSession(data.user ? data : null);
        }
      })
      .catch(() => {
        if (active) {
          endSession('暂时无法连接服务，请检查后端是否启动');
        }
      });

    // 收到跨标签页广播后，丢弃之前发出的会话请求，防止旧响应恢复过期账号。
    const changed = ({ data }) => {
      active = false;
      if (data?.type === 'cancelled') {
        clearAccountDrafts(data.accountId);
      }
      endSession('其他标签页已切换登录状态，请刷新页面');
    };
    authChannel?.addEventListener('message', changed);
    return () => {
      active = false;
      authChannel?.removeEventListener('message', changed);
    };
  }, [endSession]);
  if (session === undefined) {
    return <div className="empty">正在检查登录状态…</div>;
  }
  if (!session) {
    return (
      <main className="auth">
        <div className="logo auth-logo">
          <img src="/logo.svg" alt="" />
          简页
        </div>
        <Cover />
        <div className="auth-panel">
          <Login
            result={result}
            notice={notice}
            onSession={setSession}
            passwordMinLength={passwordMinLength}
            localSmsEnabled={localSmsEnabled}
          />
        </div>
      </main>
    );
  }
  return (
    <SignedIn key={session.user.id} session={session} editor={editor} endSession={endSession} />
  );
}
