import { useOffice } from '../store/useOffice';

export function AnalyticsExport() {
  const s = useOffice();
  const tasks = Object.values(s.tasks);
  const agents = Object.values(s.agents).filter((a) => !a.vacant);

  const exportCSV = () => {
    const headers = ['Ajan', 'Görev', 'Durum', 'İlerleme', 'Başlangıç', 'Bitiş', 'Süre(s)'];
    const rows = tasks.map((t) => {
      const agent = s.agents[t.assignee]?.name ?? t.assignee;
      const duration = t.startedAt && t.completedAt ? ((t.completedAt - t.startedAt) / 1000).toFixed(1) : '';
      return [agent, t.title, t.status, t.progress, t.startedAt ? new Date(t.startedAt).toISOString() : '', t.completedAt ? new Date(t.completedAt).toISOString() : '', duration];
    });
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agent-office-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Performans verilerini CSV olarak dışa aktarın.</p>
      <div className="text-[11px] text-muted">
        {tasks.length} görev, {agents.length} ajan
      </div>
      <button onClick={exportCSV} disabled={tasks.length === 0} className="rounded-lg bg-accent px-3 py-2 text-[13px] font-bold text-slate-950 disabled:opacity-40">
        📊 CSV Dışa Aktar
      </button>
    </div>
  );
}