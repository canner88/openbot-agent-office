import { useEffect, useState } from 'react';

export type NotificationRuleConfig = {
  errorThreshold: number;
  busyMinutes: number;
  sound: boolean;
};

const KEY = 'agent-office.notification-rules.v1';
const DEFAULTS: NotificationRuleConfig = { errorThreshold: 3, busyMinutes: 10, sound: true };

export function loadNotificationRules(): NotificationRuleConfig {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        errorThreshold: Math.max(1, Number(p.errorThreshold) || DEFAULTS.errorThreshold),
        busyMinutes: Math.max(1, Number(p.busyMinutes) || DEFAULTS.busyMinutes),
        sound: p.sound !== false,
      };
    }
  } catch { /* ignore */ }
  return DEFAULTS;
}

export function saveNotificationRules(cfg: NotificationRuleConfig) {
  try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* ignore */ }
}

export function NotificationRules() {
  const [cfg, setCfg] = useState<NotificationRuleConfig>(loadNotificationRules);

  useEffect(() => { saveNotificationRules(cfg); }, [cfg]);

  return (
    <div className="flex flex-col gap-2 text-[12px]">
      <label className="flex items-center justify-between gap-2">
        <span className="text-muted">Hata eşiği</span>
        <input
          type="number"
          min={1}
          max={20}
          value={cfg.errorThreshold}
          onChange={(e) => setCfg({ ...cfg, errorThreshold: Math.max(1, Number(e.target.value) || 1) })}
          className="w-20 rounded-md border border-line bg-black/30 px-2 py-1 text-right outline-none"
        />
      </label>
      <label className="flex items-center justify-between gap-2">
        <span className="text-muted">Meşgul uyarısı (dk)</span>
        <input
          type="number"
          min={1}
          max={120}
          value={cfg.busyMinutes}
          onChange={(e) => setCfg({ ...cfg, busyMinutes: Math.max(1, Number(e.target.value) || 1) })}
          className="w-20 rounded-md border border-line bg-black/30 px-2 py-1 text-right outline-none"
        />
      </label>
      <label className="flex items-center justify-between gap-2">
        <span className="text-muted">Sesli uyarı</span>
        <input type="checkbox" checked={cfg.sound} onChange={(e) => setCfg({ ...cfg, sound: e.target.checked })} />
      </label>
      <p className="text-[11px] text-muted/70">Kurallar tarayıcıda saklanır. Eşik aşılınca bildirim merkezi uyarı gösterir.</p>
    </div>
  );
}
