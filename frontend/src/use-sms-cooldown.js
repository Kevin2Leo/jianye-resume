import { useEffect, useState } from 'react';

const cooldownMs = 60_000;

/**
 * 按用途和接收号码独立计时。以截止时间计算剩余秒数，页面切回前台时不会延长冷却期。
 * 仅保留倒计时，不记录验证码。
 */
export function useSmsCooldown() {
  const [deadlines, setDeadlines] = useState(/** @type {Record<string, number>} */ ({}));
  const [now, setNow] = useState(0);
  const ticking = Object.values(deadlines).some((deadline) => deadline > now);

  useEffect(() => {
    if (!ticking) {
      return undefined;
    }
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [ticking]);

  const start = (key) => {
    const sentAt = Date.now();
    setNow(sentAt);
    setDeadlines((entries) => ({ ...entries, [key]: sentAt + cooldownMs }));
  };

  const secondsLeft = (key) => Math.max(0, Math.ceil(((deadlines[key] ?? 0) - now) / 1000));
  return { start, secondsLeft };
}
