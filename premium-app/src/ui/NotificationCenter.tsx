import { useEffect, useMemo, useRef, useState } from 'react';
import { useOffice } from '../store/useOffice';
import { loadNotificationRules } from './NotificationRules';
import { playTone } from '../core/sound';

export function NotificationCenter() {
  const s = useOffice();
  const [filter, setFilter] = useState<'all' | 'error' | 'task' | 'result'>('all');
  const seenAlerts = useRef<Set<string>>(new Set());

  const notifications = s.logs
    .filter((l) => l.kind !== 'status')
    .filter((l) => filter === 'all' || l.kind === filter)
    .slice(-50)
    .reverse();

  const alerts = useMemo(() => {
    const rules = loadNotificationRules();
    const now = Date.now();
    const out: { id: string; text: string; kind: 'error' | 'busy' }[] = [];
    for (const a of Object.values(s.agents)) {
      if (a.vacant) continue;
      const errs = s.logs.filter((l) => l.agentId === a.id && l.kind === 'error').length;
      if (errs >= rules.errorThreshold) {
        out.push({ id: `err:${a.id}:${errs}`, kind: 'error', text: `${a.name}: ${errs} hata (eşik ${rules.errorThreshold})` });
      }
      const busyMs = (a.status === 'working' || a.status === 'thinking') && a.lastActivity ? now - a.lastActivity : 0;
      if (busyMs >= rules.busyMinutes * 60_000) {
        out.push({ id: `busy:${a.id}:${Math.floor(busyMs / 60000)}`, kind: 'busy', text: `${a.name}: ${Math.floor(busyMs / 60000)} dk meşgul` });
      }
    }
    return out;
  }, [s.agents, s.logs]);

  useEffect(() => {
    const rules = loadNotificationRules();
    for (const a of alerts) {
      if (seenAlerts.current.has(a.id)) continue;
      seenAlerts.current.add(a.id);
      if (rules.sound && s.soundOn) playTone('error');
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(a.kind === 'error' ? 'Ajan Hata Eşiği' : 'Ajan Meşgul Uyarısı', { body: a.text, icon: '/premium/favicon.ico' });
      }
    }
  }, [alerts, s.soundOn]);

  const kindIcon: Record<string, string> = { task: '📋', action: '⚡', result: '✅', error: '❌', chat: '💬' };

  return (
    <div className="flex flex-col gap-2">
      {alerts.length > 0 && (
        <div className="flex flex-col gap-1 rounded-lg border border-amber-400/30 bg-amber-400/10 p-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-200">Kurallı Uyarılar</div>
          {alerts.slice(0, 4).map((a) => (
            <div key={a.id} className="text-[11px] text-amber-100/90">{a.kind === 'error' ? '❌' : '⏱'} {a.text}</div>
          ))}
        </div>
      )}
      <div className="flex gap-1">
        {(['all', 'error', 'task', 'result'] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`rounded-md px-2 py-1 text-[10px] ${filter === f ? 'bg-accent text-slate-950' : 'bg-white/5 text-muted hover:bg-white/10'}`}>
            {f === 'all' ? 'Tümü' : f}
          </button>
        ))}
      </div>
      <div className="scroll-thin h-40 overflow-y-auto flex flex-col gap-1">
        {notifications.length === 0 && <p className="text-[12px] text-muted">Bildirim yok.</p>}
        {notifications.map((n) => (
          <div key={n.id} className="flex items-start gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-[11px]">
            <span>{kindIcon[n.kind] ?? '📌'}</span>
            <div className="flex-1 min-w-0">
              <span className="font-semibold">{s.agents[n.agentId]?.name ?? n.agentId}</span>
              <span className="text-muted">: {n.text}</span>
            </div>
            <span className="shrink-0 text-[9px] text-muted">{new Date(n.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
        ))}
      </div>
    </div>
  );
}