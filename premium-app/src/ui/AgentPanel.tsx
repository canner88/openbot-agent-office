import { motion } from 'motion/react';
import { useOffice, type PanelTab } from '../store/useOffice';
import { PROFILES } from '../core/agents';
import type { AgentId } from '../core/types';
import { AgentBadge, Btn, Progress, StatusPill, clock } from './common';
import { CommsFeed } from './CommsPanel';

const PLACE: Record<string, string> = { desk: 'Masada', meeting: 'Toplantı odasında', whiteboard: 'Beyaz tahtada', coffee: 'Kahvede', visit: 'Bir arkadaşa gitti', security: 'Siber güvenlikte' };
const TABS: { id: PanelTab; label: string }[] = [
  { id: 'overview', label: 'Genel bakış' },
  { id: 'tasks', label: 'Görevler' },
  { id: 'activity', label: 'Hareket' },
  { id: 'comms', label: 'İletiler' },
];
const TASK_TR: Record<string, string> = { queued: 'kuyrukta', running: 'sürüyor', completed: 'bitti', error: 'hata', paused: 'durdu' };

export function AgentPanel({ id }: { id: AgentId }) {
  const s = useOffice();
  const a = s.agents[id];
  const tasks = Object.values(s.tasks).filter((t) => t.assignee === id).sort((x, y) => x.createdAt - y.createdAt);
  const current = a.currentTaskId ? s.tasks[a.currentTaskId] : undefined;
  const done = tasks.filter((t) => t.status === 'completed');
  const logs = s.logs.filter((l) => l.agentId === id).slice(-80).reverse();
  const can = s.adapter.can;

  return (
    <motion.aside key={id} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} transition={{ duration: 0.22 }}
      className="panel pointer-events-auto flex max-h-full w-[360px] flex-col overflow-hidden">
      <div className="flex items-start gap-3 border-b border-line p-3">
        <AgentBadge id={id} size={42} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-[16px] font-bold">{a.name}</h2>
            <StatusPill status={a.status} />
          </div>
          <div className="text-[12px] text-muted">{a.role} · {PLACE[a.place] ?? a.place}</div>
          {a.lastActivity && <div className="text-[11px] text-muted/70">Son aktivite: {new Date(a.lastActivity).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</div>}
        </div>
        <button onClick={() => s.select(null)} className="rounded-md px-2 py-1 text-muted hover:bg-white/8 hover:text-ink" aria-label="Kapat">✕</button>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-line p-3">
        <Btn variant="primary" onClick={() => s.openChat(id)} disabled={!can.chat}>💬 Konuş</Btn>
        <Btn onClick={() => s.setTab('tasks')}>Görevler</Btn>
        <Btn onClick={() => s.setTab('activity')}>Hareket</Btn>
        <Btn onClick={() => s.openModal('assign', id)} disabled={!can.assign}>＋ Görev ver</Btn>
        <Btn variant={a.status === 'paused' ? 'primary' : 'danger'} onClick={() => s.togglePause(id)} disabled={!can.pause}>
          {a.status === 'paused' ? '▶ Sürdür' : '❚❚ Durdur'}
        </Btn>
      </div>

      <div className="flex gap-1 px-3 pt-2">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => s.setTab(t.id)}
            className={`rounded-md px-2.5 py-1 text-[12px] font-semibold ${s.tab === t.id ? 'bg-white/12 text-ink' : 'text-muted hover:text-ink'}`}>{t.label}</button>
        ))}
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-3">
        {s.tab === 'overview' && (
          <div className="flex flex-col gap-3">
            <p className="text-[12.5px] text-ink/80">{PROFILES[id].bio}</p>
            <div className="rounded-lg border border-line bg-black/20 p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Şu anki görev</div>
              <div className={`mt-1 text-[13.5px] font-semibold ${a.status === 'error' ? 'text-red-300' : ''}`}>{current ? current.title : 'Aktif görev yok'}</div>
              {current && (
                <>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-muted"><span>İlerleme</span><span className="font-mono">{Math.round(current.progress)}%</span></div>
                  <Progress value={current.progress} color={a.color} h={7} />
                </>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[['Atanan', tasks.length], ['Biten', done.length], ['Kuyrukta', tasks.filter((t) => t.status === 'queued').length]].map(([l, v]) => (
                <div key={l} className="rounded-lg bg-white/5 py-2"><div className="text-[18px] font-bold">{v}</div><div className="text-[10.5px] uppercase tracking-wider text-muted">{l}</div></div>
              ))}
            </div>
            {a.metrics && (
              <div className="rounded-lg border border-line bg-black/20 p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-2">Performans Metrikleri</div>
                <div className="grid grid-cols-2 gap-2 text-[12px]">
                  <div className="flex justify-between"><span className="text-muted">Toplam tur</span><span className="font-bold">{a.metrics.turns}</span></div>
                  <div className="flex justify-between"><span className="text-muted">Hata sayısı</span><span className="font-bold text-red-300">{a.metrics.errors}</span></div>
                  <div className="flex justify-between"><span className="text-muted">Retry</span><span className="font-bold">{a.metrics.retries}</span></div>
                  <div className="flex justify-between"><span className="text-muted">Aktif süre</span><span className="font-bold">{Math.round(a.metrics.totalActiveMs / 1000)}s</span></div>
                </div>
              </div>
            )}
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">Sonuçlar</div>
              {done.length === 0 && <p className="text-[12px] text-muted">Henüz biten iş yok.</p>}
              {done.slice(-6).reverse().map((t) => (
                <div key={t.id} className="mb-1.5 rounded-lg bg-emerald-400/[0.06] px-2.5 py-1.5">
                  <div className="text-[12.5px] font-semibold text-emerald-200">✓ {t.title}</div>
                  {t.result && <div className="text-[11.5px] text-ink/70">{t.result}</div>}
                </div>
              ))}
            </div>
            {(() => {
          const interactions = s.messages
            .filter((m) => m.channel === 'team' && (m.from === id || m.to === id) && m.to !== 'all' && m.to !== 'user' && m.from !== 'user' && m.from !== 'system')
            .reduce((acc, m) => {
              const other = m.from === id ? (m.to as string) : m.from;
              if (!acc[other]) acc[other] = { count: 0, lastTs: 0 };
              acc[other].count++;
              acc[other].lastTs = Math.max(acc[other].lastTs, m.ts);
              return acc;
            }, {} as Record<string, { count: number; lastTs: number }>);
          const entries = Object.entries(interactions);
          if (entries.length === 0) return null;
          return (
            <div className="rounded-lg border border-line bg-black/20 p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-2">Etkileşim Geçmişi</div>
              <div className="flex flex-col gap-1.5">
                {entries.map(([otherId, info]) => (
                  <div key={otherId} className="flex items-center gap-2 text-[12px]">
                    <AgentBadge id={otherId} size={18} />
                    <span className="flex-1 truncate font-semibold" style={{ color: s.agents[otherId]?.color ?? '#3b82f6' }}>{s.agents[otherId]?.name ?? otherId}</span>
                    <span className="text-[10.5px] text-muted">{info.count} mesaj</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </div>
    )}

        {s.tab === 'tasks' && (
          <div className="flex flex-col gap-1.5">
            {tasks.length === 0 && <p className="text-[12px] text-muted">Henüz görev yok.</p>}
            {tasks.map((t) => (
              <div key={t.id} className="rounded-lg border border-line bg-black/20 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12.5px] font-semibold">{t.title}</span>
                  <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${t.status === 'completed' ? 'bg-emerald-400/15 text-emerald-300' : t.status === 'running' ? 'bg-amber-400/15 text-amber-300' : t.status === 'paused' ? 'bg-violet-400/15 text-violet-300' : t.status === 'error' ? 'bg-red-400/15 text-red-300' : 'bg-white/8 text-muted'}`}>{TASK_TR[t.status] ?? t.status}</span>
                  {t.collaborators && t.collaborators.length > 0 && (
                    <span className="shrink-0 text-[10px] text-muted">+{t.collaborators.length} işbirliği</span>
                  )}
                </div>
                <div className="mt-1.5"><Progress value={t.status === 'completed' ? 100 : t.progress} color={a.color} h={4} /></div>
                <div className="mt-1 flex justify-between text-[10.5px] text-muted">
                  <span>{t.source === 'user' ? 'senden' : t.source === 'qa' ? 'testten gelen düzeltme' : 'plandan'}</span>
                  {t.dependsOn.length > 0 && t.status === 'queued' && <span>{t.dependsOn.length} adım bekleniyor</span>}
                </div>
              </div>
            ))}
          </div>
        )}

        {s.tab === 'activity' && (
          <div className="flex flex-col gap-1">
            {(() => {
              const errCount = logs.filter((l) => l.kind === 'error').length;
              const lastLog = logs[0];
              return (
                <div className="mb-2 grid grid-cols-3 gap-1.5 text-center">
                  <div className="rounded-md bg-white/5 py-1.5"><div className="text-[14px] font-bold">{logs.length}</div><div className="text-[10px] uppercase tracking-wider text-muted">Kayıt</div></div>
                  <div className="rounded-md bg-red-400/10 py-1.5"><div className="text-[14px] font-bold text-red-300">{errCount}</div><div className="text-[10px] uppercase tracking-wider text-muted">Hata</div></div>
                  <div className="rounded-md bg-white/5 py-1.5"><div className="text-[14px] font-bold">{lastLog ? clock(lastLog.ts) : '—'}</div><div className="text-[10px] uppercase tracking-wider text-muted">Son</div></div>
                </div>
              );
            })()}
            {logs.length === 0 && <p className="text-[12px] text-muted">Henüz hareket yok.</p>}
            {logs.map((l) => (
              <div key={l.id} className="flex gap-2 text-[12px]">
                <span className="shrink-0 font-mono text-[10.5px] text-muted">{clock(l.ts)}</span>
                <span className={l.kind === 'error' ? 'text-red-300' : l.kind === 'result' ? 'text-emerald-300' : l.kind === 'task' ? 'text-amber-200' : 'text-ink/85'}>{l.text}</span>
              </div>
            ))}
          </div>
        )}

        {s.tab === 'comms' && <CommsFeed filter={id} height="max-h-[50vh]" />}
      </div>
    </motion.aside>
  );
}
