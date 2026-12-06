import { useMemo, useState } from 'react';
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
import { VoiceProfiles } from './VoiceProfiles';
import { AgentMarketplace } from './AgentMarketplace';
import { CollaborationPanel } from './CollaborationPanel';
import { OfficeMapEditor } from './OfficeMapEditor';
import { KanbanBoard } from './KanbanBoard';
import { TaskTemplates } from './TaskTemplates';
import { AgentMood } from './AgentMood';
import { LogStreamer } from './LogStreamer';
import { AgentCompare } from './AgentCompare';
import { AutoAssign } from './AutoAssign';
import { AmbientSounds } from './AmbientSounds';
import { GroupChat } from './GroupChat';
import { CameraPaths } from './CameraPaths';
import { AvatarCustomization } from './AvatarCustomization';
import { TaskDependencyGraph } from './TaskDependencyGraph';
import { AgentTimeline } from './AgentTimeline';
import { NotificationCenter } from './NotificationCenter';
import { Minimap } from './Minimap';
import { CharacterCreator } from './CharacterCreator';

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
  const active = AGENT_IDS.filter((id) => agents[id] && !agents[id].vacant && ['working', 'thinking', 'error'].includes(agents[id].status)).length;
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
  return (
    <Section title="Ajan hareketleri">
      <div className="flex flex-col gap-1">
        {AGENT_IDS.filter((id) => agents[id] && !agents[id].vacant).map((id) => {
          const a = agents[id];
          const t = a.currentTaskId ? tasks[a.currentTaskId] : undefined;
          return (
            <button key={id} onClick={() => select(id)}
              className={`flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-white/6 ${selected === id ? 'bg-white/8' : ''}`}>
              <AgentBadge id={id} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[13px] font-semibold">{a.name} <span className="font-normal text-muted">· {(PROFILES[id]?.role || a.role || '').replace(' Agent', '')}</span></span>
                  <StatusPill status={a.status} />
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <span className={`truncate text-[11px] ${a.status === 'error' ? 'text-red-300' : 'text-muted'}`}>{t ? t.title : a.place === 'meeting' ? 'Toplantı odasında' : a.place === 'coffee' ? 'Kahve molası' : a.place === 'security' ? 'Siber güvenlikte' : '—'}</span>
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

export function Dashboard() {
  return (
    <div className="scroll-thin pointer-events-auto flex h-full w-[340px] flex-col gap-2 overflow-y-auto pb-3 pr-1">
      <Stats />
      <StatsPanel />
      <Section title="Takımlar">
        <TeamPanel />
      </Section>
      <TaskInput />
      <Section title="Yeniden Oynatma">
        <ReplayPanel />
      </Section>
      <Section title="Webhook Entegrasyonu">
        <WebhookPanel />
      </Section>
      <Section title="Özel Ajan Rolleri">
        <CustomRolesPanel />
      </Section>
      <Section title="Performans Dashboard">
        <PerformanceDashboard />
      </Section>
      <Section title="Eğitim Modu">
        <TrainingMode />
      </Section>
      <Section title="Analitik Dışa Aktarma">
        <AnalyticsExport />
      </Section>
      <Section title="Slack/Discord Entegrasyonu">
        <SlackDiscordPanel />
      </Section>
      <Section title="Görev Zamanlayıcı">
        <TaskScheduler />
      </Section>
      <Section title="Ses Profilleri">
        <VoiceProfiles />
      </Section>
      <Section title="Ajan Marketplace">
        <AgentMarketplace />
      </Section>
      <Section title="Gerçek Zamanlı İşbirliği">
        <CollaborationPanel />
      </Section>
      <Section title="Ofis Haritası Editörü">
        <OfficeMapEditor />
      </Section>
      <Section title="Kanban Görev Tahtası">
        <KanbanBoard />
      </Section>
      <Section title="Görev Şablonları">
        <TaskTemplates />
      </Section>
      <Section title="Ajan Ruh Hali">
        <AgentMood />
      </Section>
      <Section title="Gerçek Zamanlı Log">
        <LogStreamer />
      </Section>
      <Section title="Ajan Karşılaştırma">
        <AgentCompare />
      </Section>
      <Section title="Otomatik Ajan Atama">
        <AutoAssign />
      </Section>
      <Section title="Ortam Sesleri">
        <AmbientSounds />
      </Section>
      <Section title="Grup Sohbeti">
        <GroupChat />
      </Section>
      <Section title="Kamera Yolları">
        <CameraPaths />
      </Section>
      <Section title="Avatar Özelleştirme">
        <AvatarCustomization />
      </Section>
      <Section title="Görev Bağımlılık Grafiği">
        <TaskDependencyGraph />
      </Section>
      <Section title="Ajan Zaman Çizelgesi">
        <AgentTimeline />
      </Section>
      <Section title="Bildirim Merkezi">
        <NotificationCenter />
      </Section>
      <Section title="Ofis Mini Haritası">
        <Minimap />
      </Section>
      <Section title="Karakter Yaratma">
        <CharacterCreator />
      </Section>
      <AgentActivity />
      <Timeline />
      <RecentLog />
    </div>
  );
}
