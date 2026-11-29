import { useOffice } from '../store/useOffice';
import { AgentBadge } from './common';

export function StatsPanel() {
  const s = useOffice();
  const tasks = Object.values(s.tasks);
  const agents = Object.values(s.agents).filter((a) => !a.vacant);

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === 'completed').length;
  const errorTasks = tasks.filter((t) => t.status === 'error').length;
  const runningTasks = tasks.filter((t) => t.status === 'running').length;

  const completedWithDuration = tasks.filter((t) => t.status === 'completed' && t.startedAt && t.completedAt);
  const avgDuration = completedWithDuration.length > 0
    ? completedWithDuration.reduce((sum, t) => sum + ((t.completedAt! - t.startedAt!) / 1000), 0) / completedWithDuration.length
    : 0;

  const errorRate = totalTasks > 0 ? ((errorTasks / totalTasks) * 100).toFixed(1) : '0';

  // Agent workload
  const workload = agents.map((a) => ({
    id: a.id,
    name: a.name,
    active: tasks.filter((t) => t.assignee === a.id && (t.status === 'running' || t.status === 'queued')).length,
    completed: tasks.filter((t) => t.assignee === a.id && t.status === 'completed').length,
    errors: tasks.filter((t) => t.assignee === a.id && t.status === 'error').length,
  })).sort((a, b) => b.active - a.active);

  // Agent interactions (message counts between agents)
  const interactions: { from: string; to: string; count: number; lastTs: number }[] = [];
  const pairMap = new Map<string, { count: number; lastTs: number }>();
  for (const m of s.messages) {
    if (m.channel !== 'team' || !m.to || m.to === 'all' || m.to === 'user') continue;
    const key = [m.from, m.to].sort().join('↔');
    const existing = pairMap.get(key);
    if (existing) {
      existing.count++;
      existing.lastTs = Math.max(existing.lastTs, m.ts);
    } else {
      pairMap.set(key, { count: 1, lastTs: m.ts });
    }
  }
  for (const [key, val] of pairMap) {
    const [a, b] = key.split('↔');
    interactions.push({ from: a, to: b, count: val.count, lastTs: val.lastTs });
  }
  interactions.sort((a, b) => b.count - a.count);

  const workloadColor = (active: number) => {
    if (active === 0) return '#64748b';
    if (active <= 2) return '#22c55e';
    if (active <= 4) return '#fbbf24';
    return '#ef4444';
  };

  return (
    <div className="flex flex-col gap-3 p-3">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Ofis İstatistikleri</h3>

      {/* General stats */}
      <div className="grid grid-cols-2 gap-2">
        {[
          ['Toplam görev', totalTasks, '#7c9cff'],
          ['Tamamlanan', completedTasks, '#22c55e'],
          ['Sürüyor', runningTasks, '#fbbf24'],
          ['Hata', errorTasks, '#ef4444'],
        ].map(([label, value, color]) => (
          <div key={label} className="rounded-lg bg-white/5 px-3 py-2">
            <div className="text-[18px] font-bold tabular-nums" style={{ color: String(color) }}>{value}</div>
            <div className="text-[10.5px] uppercase tracking-wider text-muted">{label}</div>
          </div>
        ))}
      </div>

      <div className="rounded-lg bg-white/5 px-3 py-2">
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-muted">Ortalama tamamlanma süresi</span>
          <span className="font-bold">{avgDuration > 0 ? `${avgDuration.toFixed(1)}s` : '—'}</span>
        </div>
        <div className="flex items-center justify-between text-[12px] mt-1">
          <span className="text-muted">Hata oranı</span>
          <span className="font-bold text-red-300">{errorRate}%</span>
        </div>
      </div>

      {/* Workload */}
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-1.5">Ajan İş Yükü</div>
        <div className="flex flex-col gap-1">
          {workload.map((w) => (
            <div key={w.id} className="flex items-center gap-2 text-[12px]">
              <AgentBadge id={w.id} size={18} />
              <span className="flex-1 truncate">{w.name}</span>
              <span className="text-[10.5px] text-muted">{w.completed} bitti</span>
              <span className="font-bold tabular-nums" style={{ color: workloadColor(w.active) }}>{w.active} aktif</span>
            </div>
          ))}
        </div>
      </div>

      {/* Interactions */}
      {interactions.length > 0 && (
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-1.5">Ajan Etkileşimleri</div>
          <div className="flex flex-col gap-1">
            {interactions.slice(0, 8).map((inter) => (
              <div key={`${inter.from}-${inter.to}`} className="flex items-center gap-2 text-[11.5px]">
                <span className="truncate font-semibold" style={{ color: s.agents[inter.from]?.color ?? '#3b82f6' }}>{s.agents[inter.from]?.name ?? inter.from}</span>
                <span className="text-muted">↔</span>
                <span className="truncate font-semibold" style={{ color: s.agents[inter.to]?.color ?? '#3b82f6' }}>{s.agents[inter.to]?.name ?? inter.to}</span>
                <span className="ml-auto font-mono text-[10.5px] text-muted">{inter.count} msg</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}