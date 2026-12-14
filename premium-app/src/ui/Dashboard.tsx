import { useMemo, useState, type ReactNode } from 'react';
import { useOffice, selectProject } from '../store/useOffice';
import { AGENT_IDS } from '../core/types';
import { PROFILES } from '../core/agents';
import { AgentBadge, Btn, Progress, Section, StatusPill, clock } from './common';
import { StatsPanel } from './StatsPanel';
import { TeamPanel } from './TeamPanel';
import { ReplayPanel } from './ReplayPanel';
import { WebhookPanel } from './WebhookPanel';
import { CustomRolesPanel } from './CustomRolesPanel';
import { PerformanceDashboard } from './PerformanceDashboard';
import { TrainingMode } from './TrainingMode';
import { AnalyticsExport } from './AnalyticsExport';
import { SlackDiscordPanel } from './SlackDiscordPanel';
import { TaskScheduler } from './TaskScheduler';
import { KanbanBoard } from './KanbanBoard';
import { TaskTemplates } from './TaskTemplates';
import { AgentMood } from './AgentMood';
import { LogStreamer } from './LogStreamer';
import { AutoAssign } from './AutoAssign';
import { NotificationCenter } from './NotificationCenter';
import { NotificationRules } from './NotificationRules';
import { Minimap } from './Minimap';
import { AgentEnergyLevel } from './AgentEnergyLevel';
import { TaskReminders } from './TaskReminders';
import { CharacterCreator } from './CharacterCreator';
import { SwarmPanel } from './SwarmPanel';
import { BridgeHealthPanel } from './BridgeHealthPanel';
import { TaskFlowPanel } from './TaskFlowPanel';
import { TaskHistoryPanel } from './TaskHistoryPanel';
import { IssueBoard } from './IssueBoard';

const EXAMPLES = ['Modern bir e-ticaret sitesi kur.', 'Grafikli bir yönetim paneli yap', 'Bir kahve markası için açılış sayfası'];

function TaskInput() {
  const [text, setText] = useState('');
  const submit = useOffice((s) => s.submitProject);
  const project = useOffice(selectProject);
  const can = useOffice((s) => s.adapter.can.submit);
  const busy = !!project && project.status !== 'completed';
  const go = () => { if (text.trim() && !busy) { submit(text); setText(''); } };
  return (
    <Section title="Takıma yeni görev">
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} disabled={!can}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } }}
        placeholder={can ? 'Örnek: modern bir e-ticaret sitesi kur.' : 'Canlı mod: görevi terminaldeki Claude Code veya Codex ile ajana verin'}
        className="w-full resize-none rounded-lg border border-line bg-black/30 px-3 py-2 text-[13px] outline-none placeholder:text-muted/70 focus:border-accent/60" />
      <div className="mt-2 flex items-center gap-2">
        <Btn variant="primary" onClick={go} disabled={!text.trim() || busy || !can} title={busy ? 'Bir proje zaten sürüyor' : ''}>▶ Başlat</Btn>
        {busy && <span className="text-[11px] text-muted">Proje sürüyor…</span>}
      </div>
      {can && !busy && (
        <div className="mt-2 flex flex-wrap gap-1">
          {EXAMPLES.map((e) => (
            <button key={e} onClick={() => setText(e)} className="rounded-md bg-white/5 px-2 py-1 text-[11px] text-muted hover:bg-white/10 hover:text-ink">{e}</button>
          ))}
        </div>
      )}
    </Section>
  );
}

function Stats() {
  useOffice((s) => s.roster);
  const agents = useOffice((s) => s.agents);
  const tasks = useOffice((s) => s.tasks);
  const project = useOffice(selectProject);
  const list = Object.values(tasks);
  const active = AGENT_IDS.filter((id) => agents[id] && !agents[id].vacant && ['working', 'thinking', 'error', 'waiting'].includes(agents[id].status)).length;
  const staffed = AGENT_IDS.filter((id) => agents[id] && !agents[id].vacant).length;
  const running = list.filter((t) => t.status === 'running').length;
  const completed = list.filter((t) => t.status === 'completed').length;
  const pct = Math.round(project?.progress ?? 0);
  const cards = [
    { label: 'Aktif ajanlar', value: `${active}/${staffed}`, color: '#22c55e' },
    { label: 'Süren görevler', value: running, color: '#fbbf24' },
    { label: 'Biten görevler', value: completed, color: '#38bdf8' },
    { label: 'Proje ilerlemesi', value: `${pct}%`, color: '#7c9cff' },
  ];
  return (
    <div className="grid grid-cols-2 gap-2">
      {cards.map((c) => (
        <div key={c.label} className="panel px-3 py-2.5">
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-muted">{c.label}</div>
          <div className="mt-0.5 text-[22px] font-bold tabular-nums" style={{ color: c.color }}>{c.value}</div>
        </div>
      ))}
      <div className="panel col-span-2 px-3 py-2.5">
        <div className="mb-1.5 flex items-center justify-between text-[12px]">
          <span className="truncate font-semibold">{project ? project.title : 'Henüz proje yok'}</span>
          <span className="ml-2 shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-bold uppercase text-muted">{project?.status ?? 'idle'}</span>
        </div>
        <Progress value={pct} color={project?.status === 'completed' ? '#22c55e' : '#7c9cff'} h={8} />
      </div>
    </div>
  );
}

function AgentActivity() {
  useOffice((s) => s.roster);
  const agents = useOffice((s) => s.agents);
  const tasks = useOffice((s) => s.tasks);
  const select = useOffice((s) => s.select);
  const selected = useOffice((s) => s.selectedId);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'error' | 'idle'>('all');

  const list = AGENT_IDS.filter((id) => agents[id] && !agents[id].vacant).filter((id) => {
    const a = agents[id];
    if (filter === 'active') return ['working', 'thinking', 'paused', 'waiting'].includes(a.status);
    if (filter === 'error') return a.status === 'error';
    if (filter === 'idle') return a.status === 'idle' || a.status === 'completed';
    return true;
  }).filter((id) => {
    if (!q.trim()) return true;
    const a = agents[id];
    const t = a.currentTaskId ? tasks[a.currentTaskId] : undefined;
    const hay = `${a.name} ${a.role} ${t?.title ?? ''}`.toLowerCase();
    return hay.includes(q.toLowerCase());
  });

  const counts = {
    all: AGENT_IDS.filter((id) => agents[id] && !agents[id].vacant).length,
    active: AGENT_IDS.filter((id) => agents[id] && !agents[id].vacant && ['working', 'thinking', 'paused', 'waiting'].includes(agents[id].status)).length,
    error: AGENT_IDS.filter((id) => agents[id] && !agents[id].vacant && agents[id].status === 'error').length,
    idle: AGENT_IDS.filter((id) => agents[id] && !agents[id].vacant && ['idle', 'completed'].includes(agents[id].status)).length,
  };

  return (
    <Section title="Ajan hareketleri" right={<span className="text-[11px] text-muted">{list.length}/{counts.all}</span>}>
      <div className="mb-2 flex flex-col gap-1.5">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ajan veya görev ara..."
          className="w-full rounded-lg border border-line bg-black/30 px-2.5 py-1.5 text-[12px] outline-none placeholder:text-muted/70 focus:border-accent/60"
        />
        <div className="flex flex-wrap gap-1">
          {([
            ['all', 'Tümü'],
            ['active', 'Çalışan'],
            ['error', 'Hatalı'],
            ['idle', 'Boşta'],
          ] as const).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setFilter(k)}
              className={`rounded-md px-2 py-1 text-[10.5px] font-semibold ${filter === k ? 'bg-accent text-slate-950' : 'bg-white/5 text-muted hover:bg-white/10'}`}
            >
              {label} {counts[k]}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-1">
        {list.length === 0 && <p className="text-[12px] text-muted">Filtreye uyan ajan yok.</p>}
        {list.map((id) => {
          const a = agents[id];
          const t = a.currentTaskId ? tasks[a.currentTaskId] : undefined;
          const role = (PROFILES[id]?.role || a.role || '').replace(' Agent', '').trim();
          const roleBit = role && role.toLowerCase() !== a.name.trim().toLowerCase() ? role : '';
          const sameName = (s: string) => s.trim().toLowerCase() === a.name.trim().toLowerCase() || s.trim().toLowerCase() === a.name.replace(/\s+\d+$/, '').trim().toLowerCase();
          const last = a.lastActivity ? new Date(a.lastActivity).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : null;
          return (
            <button key={id} onClick={() => select(id)}
              className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-white/6 ${selected === id ? 'bg-white/8' : ''}`}>
              <AgentBadge id={id} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] font-semibold">{a.name}{roleBit && <span className="font-normal text-muted"> · {roleBit}</span>}</span>
                  <StatusPill status={a.status} />
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <span className={`truncate text-[11px] ${a.status === 'error' ? 'text-red-300' : 'text-muted'}`}>{t && !sameName(t.title) ? t.title : a.place === 'meeting' ? 'Toplantı odasında' : a.place === 'coffee' ? 'Kahve molası' : a.place === 'security' ? 'Siber güvenlikte' : '—'}</span>
                  {last && <span className="shrink-0 text-[10px] text-muted/70">{last}</span>}
                </div>
                {t && <div className="mt-1"><Progress value={t.progress} color={a.color} h={4} /></div>}
              </div>
            </button>
          );
        })}
      </div>
    </Section>
  );
}

function Timeline() {
  const tasks = useOffice((s) => s.tasks);
  const project = useOffice(selectProject);
  const select = useOffice((s) => s.select);
  const list = useMemo(() => (project ? project.taskIds.map((i) => tasks[i]).filter(Boolean) : Object.values(tasks)), [project, tasks]);
  if (!list.length) return <Section title="Görev zaman çizelgesi"><p className="text-[12px] text-muted">Müdür projeyi bölünce görevler burada görünür.</p></Section>;
  const start = Math.min(...list.map((t) => t.startedAt ?? t.createdAt));
  const end = Math.max(Date.now(), ...list.map((t) => t.completedAt ?? Date.now()));
  const span = Math.max(1, end - start);
  return (
    <Section title="Görev zaman çizelgesi" right={<span className="text-[11px] text-muted">{list.filter((t) => t.status === 'completed').length}/{list.length} bitti</span>}>
      <div className="scroll-thin flex max-h-56 flex-col gap-1 overflow-y-auto pr-1">
        {list.map((t) => {
          const s0 = t.startedAt ? ((t.startedAt - start) / span) * 100 : 0;
          const s1 = t.startedAt ? (((t.completedAt ?? Date.now()) - start) / span) * 100 : 0;
          const color = PROFILES[t.assignee].color;
          return (
            <button key={t.id} onClick={() => select(t.assignee, 'tasks')} className="group grid grid-cols-[1fr_92px] items-center gap-2 rounded px-1 py-0.5 text-left hover:bg-white/5">
              <span className="truncate text-[11.5px]">
                <span className="mr-1 inline-block h-2 w-2 rounded-full align-middle" style={{ background: color }} />
                <span className={t.status === 'completed' ? 'text-muted line-through decoration-white/20' : ''}>{t.title}</span>
              </span>
              <span className="relative h-2.5 rounded-full bg-white/6">
                {t.startedAt && (
                  <span className="absolute top-0 h-full rounded-full" style={{ left: `${s0}%`, width: `${Math.max(3, s1 - s0)}%`, background: t.status === 'completed' ? color : `${color}aa`, outline: t.status === 'running' ? `1px solid ${color}` : undefined }} />
                )}
              </span>
            </button>
          );
        })}
      </div>
    </Section>
  );
}

function RecentLog() {
  const logs = useOffice((s) => s.logs);
  const recent = logs.filter((l) => l.kind !== 'status').slice(-7).reverse();
  return (
    <Section title="Son hareket">
      <div className="flex flex-col gap-1">
        {recent.length === 0 && <p className="text-[12px] text-muted">Henüz yok.</p>}
        {recent.map((l) => (
          <div key={l.id} className="flex items-baseline gap-2 text-[11.5px]">
            <span className="shrink-0 font-mono text-[10.5px] text-muted">{clock(l.ts)}</span>
            <span className="shrink-0 font-semibold" style={{ color: PROFILES[l.agentId].color }}>{PROFILES[l.agentId].name}</span>
            <span className={`truncate ${l.kind === 'error' ? 'text-red-300' : l.kind === 'result' ? 'text-emerald-300' : 'text-ink/85'}`}>{l.text}</span>
          </div>
        ))}
      </div>
    </Section>
  );
}

function Group({ title, children, defaultOpen = false }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="panel overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-white/5"
      >
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">{title}</span>
        <span className="text-[11px] text-muted">{open ? '−' : '+'}</span>
      </button>
      {open && <div className="border-t border-line px-3 py-2.5">{children}</div>}
    </section>
  );
}

export function Dashboard() {
  const [tab, setTab] = useState<'genel' | 'gorev' | 'izle'>('genel');
  return (
    <div className="scroll-thin pointer-events-auto flex h-full w-[360px] flex-col gap-2 overflow-y-auto pb-3 pr-1">
      <div className="panel p-1.5 sticky top-0 z-10 backdrop-blur">
        <div className="grid grid-cols-3 gap-1">
          {([
            ['genel', 'Genel'],
            ['gorev', 'Görev'],
            ['izle', 'İzle'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`rounded-lg px-2 py-1.5 text-[12px] font-semibold transition ${tab === id ? 'bg-accent text-slate-950' : 'text-muted hover:bg-white/8 hover:text-ink'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <Stats />

      {tab === 'genel' && (
        <>
          <SwarmPanel />
          <TaskFlowPanel />
          <BridgeHealthPanel />
          <TaskInput />
          <AgentActivity />
          <Group title="Takım & Performans">
            <div className="flex flex-col gap-3">
              <TeamPanel />
              <div className="border-t border-line pt-3"><StatsPanel /></div>
              <div className="border-t border-line pt-3"><PerformanceDashboard /></div>
            </div>
          </Group>
          <Group title="Karakter & Harita">
            <div className="flex flex-col gap-3">
              <CharacterCreator />
              <div className="border-t border-line pt-3"><Minimap /></div>
            </div>
          </Group>
        </>
      )}

      {tab === 'gorev' && (
        <>
          <IssueBoard />
          <Group title="Görev Yönetimi" defaultOpen>
            <div className="flex flex-col gap-3">
              <TaskTemplates />
              <div className="border-t border-line pt-3"><TaskScheduler /></div>
              <div className="border-t border-line pt-3"><AutoAssign /></div>
              <div className="border-t border-line pt-3"><TaskReminders /></div>
            </div>
          </Group>
          <Group title="Tahta & Zaman Çizelgesi">
            <div className="flex flex-col gap-3">
              <KanbanBoard />
              <div className="border-t border-line pt-3"><Timeline /></div>
            </div>
          </Group>
          <TaskHistoryPanel />
          <Group title="Eğitim & Replay">
            <div className="flex flex-col gap-3">
              <TrainingMode />
              <div className="border-t border-line pt-3"><ReplayPanel /></div>
            </div>
          </Group>
        </>
      )}

      {tab === 'izle' && (
        <>
          <Group title="Bildirimler" defaultOpen>
            <div className="flex flex-col gap-3">
              <NotificationCenter />
              <div className="border-t border-line pt-3"><NotificationRules /></div>
            </div>
          </Group>
          <Group title="Canlı Akışlar">
            <div className="flex flex-col gap-3">
              <LogStreamer />
              <div className="border-t border-line pt-3"><RecentLog /></div>
            </div>
          </Group>
          <Group title="Analitik & Dışa Aktarma">
            <div className="flex flex-col gap-3">
              <AnalyticsExport />
              <div className="border-t border-line pt-3"><AgentMood /></div>
              <div className="border-t border-line pt-3"><AgentEnergyLevel /></div>
            </div>
          </Group>
          <Group title="Entegrasyonlar">
            <div className="flex flex-col gap-3">
              <WebhookPanel />
              <div className="border-t border-line pt-3"><SlackDiscordPanel /></div>
              <div className="border-t border-line pt-3"><CustomRolesPanel /></div>
            </div>
          </Group>
        </>
      )}
    </div>
  );
}
