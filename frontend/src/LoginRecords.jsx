import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Monitor, RefreshCw, Smartphone, Tablet } from 'lucide-react';
import { getLoginRecords } from './api.js';
import { IconButton } from './IconButton.jsx';

/** @import { EndSession, LoginRecord, Session } from './types' */

const pageSize = 4;
const localTime = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/**
 * 时间按查看记录时的本地时区展示，保留机器可读的标准时间。
 * @param {{record: LoginRecord}} props 单次登录的设备、地址和时间。
 */
function LoginRecordRow({ record }) {
  const { loginTime, device, ip } = record;
  let Device = Monitor;
  if (device.startsWith('iPad')) {
    Device = Tablet;
  } else if (/^(Android|iOS)/.test(device)) {
    Device = Smartphone;
  }
  return (
    <li>
      <span className="login-device-icon">
        <Device size={19} aria-hidden="true" />
      </span>
      <div className="login-device">
        <strong>{device}</strong>
        <span>
          登录 IP <bdi>{ip}</bdi>
        </span>
      </div>
      <time aria-label="登录时间" dateTime={new Date(loginTime).toISOString()}>
        {localTime.format(loginTime)}
      </time>
    </li>
  );
}

/**
 * 切换到登录记录时才获取数据。每次刷新创建新的列表，避免多次请求的结果相互覆盖。
 * @param {{session: Session, endSession: EndSession}} props 当前会话与身份失效回调。
 */
export function LoginRecords({ session, endSession }) {
  const [records, setRecords] = useState(/** @type {LoginRecord[] | null} */ (null));
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState(0);
  const pages = Math.ceil((records?.length ?? 0) / pageSize);
  const loading = !records && !failed;
  const start = page * pageSize;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    getLoginRecords(session, signal)
      .then((data) => {
        if (!signal.aborted) {
          setRecords(data);
        }
      })
      .catch((error) => {
        if (signal.aborted) {
          return;
        }
        if (error.status === 401 || error.status === 403) {
          endSession('登录状态已变化，请重新登录');
          return;
        }
        setFailed(true);
      });
    return () => controller.abort();
  }, [session, endSession, revision]);

  const refresh = () => {
    setPage(0);
    setRecords(null);
    setFailed(false);
    setRevision((value) => value + 1);
  };

  return (
    <section className="login-records" aria-label="登录记录" aria-busy={loading}>
      <div className="login-records-heading">
        <span>最近 50 次成功登录 · 本地时间</span>
        <button type="button" className="link" disabled={loading} onClick={refresh}>
          <RefreshCw size={14} aria-hidden="true" />
          {failed ? '重试' : '刷新'}
        </button>
      </div>
      {loading && <p role="status">正在加载登录记录…</p>}
      {failed && <p role="alert">加载失败，请检查网络后重试。</p>}
      {records?.length === 0 && <p role="status">暂无登录记录</p>}
      {records?.length > 0 && (
        <ol start={start + 1}>
          {records.slice(start, start + pageSize).map((record, index) => (
            <LoginRecordRow key={`${record.loginTime}-${start + index}`} record={record} />
          ))}
        </ol>
      )}
      {pages > 1 && (
        <div className="login-records-pages">
          <IconButton
            icon={ChevronLeft}
            label="上一页"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          />
          <span aria-live="polite">
            第 {page + 1} / {pages} 页
          </span>
          <IconButton
            icon={ChevronRight}
            label="下一页"
            disabled={page + 1 === pages}
            onClick={() => setPage(page + 1)}
          />
        </div>
      )}
    </section>
  );
}
