import { useState } from 'react';
import { useOffice } from '../store/useOffice';

export function AutoAssign() {
  const s = useOffice();
  const [title, setTitle] = useState('');
  const [result, setResult] = useState<string | null>(null);

  const autoAssign = () => {
    if (!title.trim()) return;
    const agents = Object.values(s.agents).filter((a: any) => !a.vacant);
    if (agents.length === 0) { setResult('Ajan yok'); return; }

    // Score each agent: fewer active tasks + fewer errors = better
    const scores = agents.map((a: any) => {
      const tasks = Object.values(s.tasks).filter((t: any) => t.assignee === a.id);
      const active = tasks.filter((t: any) => t.status === 'running' || t.status === 'queued').length;
      const errors = tasks.filter((t: any) => t.status === 'error').length;
      const completed = tasks.filter((t: any) => t.status === 'completed').length;
      return { agent: a, score: completed - active * 2 - errors * 3 };
    });
    scores.sort((a, b) => b.score - a.score);
    const best = scores[0].agent;
    s.assignTask(best.id, title.trim());
    setResult(`${best.name} seçildi (skor: ${scores[0].score})`);
    setTitle('');
    setTimeout(() => setResult(null), 3000);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Görevi en uygun ajana otomatik atayın. Aktif görev sayısı ve hata oranına göre seçilir.</p>
      <div className="flex gap-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Görev başlığı..." className="flex-1 rounded-lg border border-line bg-black/30 px-3 py-1.5 text-[12px] outline-none focus:border-accent/60" />
        <button onClick={autoAssign} disabled={!title.trim()} className="rounded-lg bg-accent px-3 py-1.5 text-[12px] font-bold text-slate-950 disabled:opacity-40">
          Otomatik Ata
        </button>
      </div>
      {result && <p className="text-[11px] text-emerald-300">{result}</p>}
    </div>
  );
}