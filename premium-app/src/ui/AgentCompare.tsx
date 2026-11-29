import { useState } from 'react';
import { useOffice } from '../store/useOffice';
import { AgentBadge } from './common';

export function AgentCompare() {
  const s = useOffice();
  const agents = Object.keys(s.agents).filter((id) => !s.agents[id].vacant);
  const [agent1, setAgent1] = useState('');
  const [agent2, setAgent2] = useState('');

  const getStats = (id: string) => {
    const tasks = Object.values(s.tasks).filter((t) => t.assignee === id);
    const completed = tasks.filter((t) => t.status === 'completed');
    const errors = tasks.filter((t) => t.status === 'error');
    const durations = completed.filter((t) => t.startedAt && t.completedAt).map((t) => (t.completedAt! - t.startedAt!) / 1000);
    const avgDur = durations.length > 0 ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;
    return { total: tasks.length, completed: completed.length, errors: errors.length, avgDur, successRate: tasks.length > 0 ? ((completed.length / tasks.length) * 100).toFixed(0) : '0' };
  };

  const a1 = agent1 ? getStats(agent1) : null;
  const a2 = agent2 ? getStats(agent2) : null;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">İki ajanın performansını karşılaştırın.</p>
      <div className="flex gap-2">
        <select value={agent1} onChange={(e) => setAgent1(e.target.value)} className="flex-1 rounded-lg border border-line bg-black/30 px-2 py-1.5 text-[12px] outline-none">
          <option value="">Ajan 1...</option>
          {agents.map((a) => <option key={a} value={a}>{s.agents[a].name}</option>)}
        </select>
        <span className="text-muted self-center">vs</span>
        <select value={agent2} onChange={(e) => setAgent2(e.target.value)} className="flex-1 rounded-lg border border-line bg-black/30 px-2 py-1.5 text-[12px] outline-none">
          <option value="">Ajan 2...</option>
          {agents.map((a) => <option key={a} value={a}>{s.agents[a].name}</option>)}
        </select>
      </div>
      {a1 && a2 && (
        <div className="grid grid-cols-2 gap-2 mt-1">
          {[{ id: agent1, stats: a1 }, { id: agent2, stats: a2 }].map(({ id, stats }) => (
            <div key={id} className="rounded-lg bg-white/5 px-3 py-2">
              <div className="flex items-center gap-1.5 mb-1.5">
                <AgentBadge id={id} size={16} />
                <span className="text-[12px] font-semibold">{s.agents[id].name}</span>
              </div>
              <div className="flex flex-col gap-0.5 text-[11px]">
                <div className="flex justify-between"><span className="text-muted">Görev</span><span className="font-bold">{stats.total}</span></div>
                <div className="flex justify-between"><span className="text-muted">Tamamlanan</span><span className="font-bold text-emerald-300">{stats.completed}</span></div>
                <div className="flex justify-between"><span className="text-muted">Hata</span><span className="font-bold text-red-300">{stats.errors}</span></div>
                <div className="flex justify-between"><span className="text-muted">Başarı</span><span className="font-bold">{stats.successRate}%</span></div>
                <div className="flex justify-between"><span className="text-muted">Ort. süre</span><span className="font-bold">{stats.avgDur > 0 ? `${stats.avgDur.toFixed(1)}s` : '—'}</span></div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}