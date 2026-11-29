import { useOffice } from '../store/useOffice';
import { AgentBadge } from './common';

export function PerformanceDashboard() {
  const s = useOffice();
  const agents = Object.values(s.agents).filter((a) => !a.vacant);
  const tasks = Object.values(s.tasks);

  // Per-agent performance
  const perf = agents.map((a) => {
    const agentTasks = tasks.filter((t) => t.assignee === a.id);
    const completed = agentTasks.filter((t) => t.status === 'completed');
    const errors = agentTasks.filter((t) => t.status === 'error');
    const durations = completed
      .filter((t) => t.startedAt && t.completedAt)
      .map((t) => (t.completedAt! - t.startedAt!) / 1000);
    const avgDuration = durations.length > 0 ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;
    const successRate = agentTasks.length > 0 ? ((completed.length / agentTasks.length) * 100).toFixed(0) : '0';
    const metrics = a.metrics;
    return { agent: a, total: agentTasks.length, completed: completed.length, errors: errors.length, avgDuration, successRate, metrics };
  }).sort((a, b) => b.completed - a.completed);

  // Overall trends
  const totalTasks = tasks.length;
  const totalCompleted = tasks.filter((t) => t.status === 'completed').length;
  const totalErrors = tasks.filter((t) => t.status === 'error').length;
  const overallSuccess = totalTasks > 0 ? ((totalCompleted / totalTasks) * 100).toFixed(1) : '0';

  // Task status distribution
  const statusDist = {
    queued: tasks.filter((t) => t.status === 'queued').length,
    running: tasks.filter((t) => t.status === 'running').length,
    completed: totalCompleted,
    error: totalErrors,
    paused: tasks.filter((t) => t.status === 'paused').length,
  };



  return (
    <div className="flex flex-col gap-3 p-3">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Performans Dashboard</h3>

      {/* Overall */}
      <div className="grid grid-cols-3 gap-2">
        {[
          ['Toplam', totalTasks, '#7c9cff'],
          ['Başarı', `${overallSuccess}%`, '#22c55e'],
          ['Hata', totalErrors, '#ef4444'],
        ].map(([label, value, color]) => (
          <div key={label} className="rounded-lg bg-white/5 px-3 py-2 text-center">
            <div className="text-[18px] font-bold tabular-nums" style={{ color: String(color) }}>{value}</div>
            <div className="text-[10.5px] uppercase tracking-wider text-muted">{label}</div>
          </div>
        ))}
      </div>

      {/* Status distribution bar */}
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-1.5">Görev Dağılımı</div>
        <div className="flex gap-1 h-6 rounded-lg overflow-hidden bg-white/5">
          {Object.entries(statusDist).map(([status, count]) => {
            const colors: Record<string, string> = { queued: '#64748b', running: '#fbbf24', completed: '#22c55e', error: '#ef4444', paused: '#a78bfa' };
            const width = (count / (totalTasks || 1)) * 100;
            return width > 0 ? (
              <div key={status} style={{ width: `${width}%`, background: colors[status] }} className="h-full flex items-center justify-center text-[9px] font-bold text-white" title={`${status}: ${count}`}>
                {count > 0 && count}
              </div>
            ) : null;
          })}
        </div>
        <div className="flex gap-3 mt-1 text-[10px] text-muted flex-wrap">
          {Object.entries(statusDist).map(([status, count]) => (
            <span key={status}>{status}: {count}</span>
          ))}
        </div>
      </div>

      {/* Per-agent performance */}
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted mb-1.5">Ajan Performansı</div>
        <div className="flex flex-col gap-2">
          {perf.map((p) => (
            <div key={p.agent.id} className="rounded-lg bg-white/5 px-3 py-2">
              <div className="flex items-center gap-2 mb-1">
                <AgentBadge id={p.agent.id} size={18} />
                <span className="text-[12px] font-semibold flex-1">{p.agent.name}</span>
                <span className="text-[10.5px] text-muted">{p.successRate}% başarı</span>
              </div>
              <div className="grid grid-cols-4 gap-1 text-[10.5px] text-muted">
                <div><span className="font-bold text-ink">{p.total}</span> görev</div>
                <div><span className="font-bold text-emerald-300">{p.completed}</span> bitti</div>
                <div><span className="font-bold text-red-300">{p.errors}</span> hata</div>
                <div><span className="font-bold text-amber-300">{p.avgDuration > 0 ? `${p.avgDuration.toFixed(0)}s` : '—'}</span> ort.</div>
              </div>
              {p.metrics && (
                <div className="mt-1 flex gap-3 text-[10px] text-muted">
                  <span>Tur: {p.metrics.turns}</span>
                  <span>Retry: {p.metrics.retries}</span>
                  <span>Aktif: {Math.round(p.metrics.totalActiveMs / 1000)}s</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}