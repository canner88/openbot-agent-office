import { useOffice } from '../store/useOffice';
import { useState } from 'react';

export function NotificationCenter() {
  const s = useOffice();
  const [filter, setFilter] = useState<'all' | 'error' | 'task' | 'result'>('all');

  const notifications = s.logs
    .filter((l) => l.kind !== 'status')
    .filter((l) => filter === 'all' || l.kind === filter)
    .slice(-50)
    .reverse();

  const kindIcon: Record<string, string> = { task: '📋', action: '⚡', result: '✅', error: '❌', chat: '💬' };

  return (
    <div className="flex flex-col gap-2">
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