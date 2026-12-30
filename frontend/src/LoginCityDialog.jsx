import React, { useState } from 'react';
import { MapPin } from 'lucide-react';
import { Dialog } from './Dialog.jsx';
import { DeviceTime } from './LoginDeviceInfo.jsx';
import { LoginRecords } from './LoginRecords.jsx';

/** @import { EndSession, LoginCityAlert, Session } from './types' */

/**
 * 只在发起登录的页面显示一次。用户查看记录或关闭弹窗后，简历同步和切换标签页均不会重置状态。
 * @param {{alert: LoginCityAlert, session: Session, endSession: EndSession}} props 本次提醒及当前会话。
 */
export function LoginCityDialog({ alert, session, endSession }) {
  const [page, setPage] = useState('alert');
  const dismiss = () => setPage('closed');
  if (page === 'closed') {
    return null;
  }
  if (page === 'history') {
    return (
      <Dialog key="history" title="登录记录" onDismiss={dismiss}>
        <LoginRecords session={session} endSession={endSession} />
      </Dialog>
    );
  }
  return (
    <Dialog key="alert" title="异地登录提醒" onDismiss={dismiss}>
      <div className="login-city-alert">
        <p>本次登录城市与上次不同，请核对。</p>
        <dl>
          <div>
            <dt>
              <MapPin size={16} aria-hidden="true" />
              本次登录
            </dt>
            <dd>
              <strong>{alert.currentLocation}</strong>
              <DeviceTime label="本次登录时间" value={alert.currentLoginTime} />
            </dd>
          </div>
          <div>
            <dt>
              <MapPin size={16} aria-hidden="true" />
              上次登录
            </dt>
            <dd>
              <strong>{alert.previousLocation}</strong>
              <DeviceTime label="上次登录时间" value={alert.previousLoginTime} />
            </dd>
          </div>
        </dl>
        <p>城市由 IP 估算，可能有偏差。若发现异常，请及时修改密码并检查登录设备。</p>
        <div className="dialog-actions">
          <button type="button" className="outline" onClick={() => setPage('history')}>
            查看登录记录
          </button>
          <button type="button" className="primary" onClick={dismiss}>
            我知道了
          </button>
        </div>
      </div>
    </Dialog>
  );
}
