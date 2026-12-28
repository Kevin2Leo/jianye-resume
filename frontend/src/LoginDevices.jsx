import React, { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { getLoginDevices, logoutDevice, logoutOtherDevices } from './api.js';
import { Dialog } from './Dialog.jsx';
import { DeviceIcon, DeviceTime } from './LoginDeviceInfo.jsx';

/** @import { LoginDevice, Session, EndSession } from './types' */

/**
 * 相同系统和浏览器可能对应多个会话，确认时再次列出登录时间和 IP 便于辨认。
 * @param {{device: LoginDevice, showActivity?: boolean}} props 登录设备及活动时间展示选项。
 */
function DeviceDetails({ device, showActivity = true }) {
  return (
    <div className="device-details">
      <strong>{device.device}</strong>
      <span>
        登录 IP <bdi>{device.ip}</bdi>
      </span>
      <span>
        登录时间 <DeviceTime label="登录时间" value={device.loginTime} />
      </span>
      {showActivity && (
        <span>
          最近活动 <DeviceTime label="最近活动" value={device.lastActiveTime} />
        </span>
      )}
    </div>
  );
}

/**
 * 使用有效会话列表管理设备，不根据历史登录记录推断在线状态。
 * @param {{session: Session, endSession: EndSession, busy: boolean,
 *   setBusy: (value: boolean) => void}} props 当前登录会话与个人信息对话框状态。
 */
export function LoginDevices({ session, endSession, busy, setBusy }) {
  const [devices, setDevices] = useState(/** @type {LoginDevice[]} */ ([]));
  const [target, setTarget] = useState(/** @type {LoginDevice | 'others' | null} */ (null));
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const allOthers = target === 'others';
  const hasOthers = devices.some((device) => !device.current);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    getLoginDevices(session, signal)
      .then((data) => {
        if (!signal.aborted) {
          setDevices(data);
        }
      })
      .catch((failure) => {
        if (signal.aborted) {
          return;
        }
        if (failure.status === 401 || failure.status === 403) {
          endSession('登录状态已变化，请重新登录');
          return;
        }
        setDevices([]);
        setError('无法加载登录设备，请检查网络后重试。');
      })
      .finally(() => {
        if (!signal.aborted) {
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [session, endSession, revision]);

  const refresh = (notice = '') => {
    setError('');
    setMessage(notice);
    setLoading(true);
    setRevision((value) => value + 1);
  };

  const confirm = async () => {
    if (busy || !target) {
      return;
    }
    setBusy(true);
    setMessage('');
    setError('');
    try {
      if (target === 'others') {
        await logoutOtherDevices(session);
      } else {
        await logoutDevice(session, target.deviceId);
      }
      // 当前会话继续使用，不发送本机退出广播。以服务端最新列表为准。
      refresh(allOthers ? '其他设备均已退出登录。' : '所选设备已退出登录。');
    } catch (failure) {
      if (failure.status === 401 || failure.status === 403) {
        endSession('登录状态已变化，请重新登录');
      } else if (failure.status === 404) {
        refresh('该设备已退出登录。');
      } else {
        setError('未能确认退出结果，请刷新设备列表后重试。');
      }
    } finally {
      setTarget(null);
      setBusy(false);
    }
  };

  return (
    <section className="login-devices" aria-label="登录设备" aria-busy={loading}>
      <div className="login-records-heading">
        <strong>在线设备{!loading && devices.length > 0 && `（${devices.length}）`}</strong>
        <button type="button" className="link" disabled={loading || busy} onClick={() => refresh()}>
          <RefreshCw size={14} aria-hidden="true" />
          {error && !devices.length ? '重试' : '刷新'}
        </button>
      </div>
      {message && (
        <div className="profile-success" role="status">
          {message}
        </div>
      )}
      {error && (
        <div className="auth-error" role="alert">
          {error}
        </div>
      )}
      {loading && <p role="status">正在加载登录设备…</p>}
      {!loading && !error && !devices.length && <p>暂无在线设备</p>}
      {!loading && devices.length > 0 && (
        <>
          <ul>
            {devices.map((device) => (
              <li key={device.deviceId}>
                <DeviceIcon device={device.device} />
                <DeviceDetails device={device} />
                {device.current ? (
                  <span className="device-current">当前设备</span>
                ) : (
                  <button
                    type="button"
                    className="device-logout"
                    disabled={busy}
                    onClick={() => setTarget(device)}
                  >
                    退出登录
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p>同一浏览器中共享登录状态的标签页只算一台设备。</p>
          {hasOthers && (
            <button
              type="button"
              className="outline logout-others"
              disabled={busy}
              onClick={() => setTarget('others')}
            >
              退出所有其他设备
            </button>
          )}
        </>
      )}
      {target && (
        <Dialog
          title={allOthers ? '退出所有其他设备' : '退出该设备'}
          onDismiss={() => setTarget(null)}
          busy={busy}
        >
          {target !== 'others' && <DeviceDetails device={target} showActivity={false} />}
          <p>
            {allOthers ? '其他设备均需重新登录。' : '该设备需重新登录。'}
            当前设备会保持登录，已保存的简历不受影响。
          </p>
          <div className="dialog-actions">
            <button
              type="button"
              className="outline"
              disabled={busy}
              onClick={() => setTarget(null)}
            >
              取消
            </button>
            <button type="button" className="primary" disabled={busy} onClick={confirm}>
              {busy ? '退出中…' : '确认退出'}
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
