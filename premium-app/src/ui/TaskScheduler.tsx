import { useState, useEffect } from 'react';
import { useOffice } from '../store/useOffice';

interface ScheduledTask {
  id: string;
  agentId: string;
  title: string;
  intervalMin: number;
  enabled: boolean;
  lastRun: number | null;
}

const STORAGE_KEY = 'agent-office.scheduledTasks';

function loadScheduled(): ScheduledTask[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return [];
}

function saveScheduled(tasks: ScheduledTask[]) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks)); } catch { /* ignore */ }
}

export function TaskScheduler() {
  const s = useOffice();
  const [tasks, setTasks] = useState<ScheduledTask[]>(loadScheduled);
  const [agentId, setAgentId] = useState('');
  const [title, setTitle] = useState('');
  const [interval, setIntervalMin] = useState(5);

  const agents = Object.keys(s.agents).filter((id) => !s.agents[id].vacant);

  // Run scheduled tasks
  useEffect(() => {
    const timers: ReturnType<typeof setInterval>[] = [];
    for (const t of tasks) {
      if (!t.enabled) continue;
      const timer = setInterval(() => {
        s.assignTask(t.agentId, `[Zamanlanmış] ${t.title}`);
        setTasks((prev) => {
          const next = prev.map((x) => x.id === t.id ? { ...x, lastRun: Date.now() } : x);
          saveScheduled(next);
          return next;
        });
      }, t.intervalMin * 60 * 1000);
      timers.push(timer);
    }
    return () => timers.forEach(clearInterval);
  }, [tasks, s]);

  const addTask = () => {
    if (!agentId || !title.trim()) return;
    const newTask: ScheduledTask = { id: `sched-${Date.now()}`, agentId, title: title.trim(), intervalMin: interval, enabled: true, lastRun: null };
    const next = [...tasks, newTask];
    setTasks(next);
    saveScheduled(next);
    setTitle('');
  };

  const toggleTask = (id: string) => {
    const next = tasks.map((t) => t.id === id ? { ...t, enabled: !t.enabled } : t);
    setTasks(next);
    saveScheduled(next);
  };

  const removeTask = (id: string) => {
    const next = tasks.filter((t) => t.id !== id);
    setTasks(next);
    saveScheduled(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Ajanlara belirli aralıklarla otomatik görev atayın.</p>
      {tasks.length > 0 && (
        <div className="flex flex-col gap-1">
          {tasks.map((t) => (
            <div key={t.id} className="flex items-center gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-[12px]">
              <button onClick={() => toggleTask(t.id)} className={`text-[11px] ${t.enabled ? 'text-emerald-300' : 'text-muted'}`}>
                {t.enabled ? '▶' : '⏸'}
              </button>
              <span className="font-semibold">{s.agents[t.agentId]?.name ?? t.agentId}</span>
              <span className="truncate flex-1 text-muted">{t.title}</span>
              <span className="text-[10px] text-muted">{t.intervalMin}dk</span>
              <button onClick={() => removeTask(t.id)} className="text-red-300 text-[11px]">✕</button>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-1.5 mt-1">
        <select value={agentId} onChange={(e) => setAgentId(e.target.value)} className="rounded-lg border border-line bg-black/30 px-2 py-1.5 text-[12px] outline-none">
          <option value="">Ajan seçin...</option>
          {agents.map((a) => <option key={a} value={a}>{s.agents[a].name}</option>)}
        </select>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Görev başlığı" className="rounded-lg border border-line bg-black/30 px-3 py-1.5 text-[12px] outline-none focus:border-accent/60" />
        <div className="flex items-center gap-2">
          <label className="text-[11px] text-muted">Aralık (dk):</label>
          <input type="number" value={interval} onChange={(e) => setIntervalMin(Math.max(1, Number(e.target.value)))} min={1} className="w-16 rounded-lg border border-line bg-black/30 px-2 py-1.5 text-[12px] outline-none" />
          <button onClick={addTask} disabled={!agentId || !title.trim()} className="flex-1 rounded-lg bg-accent px-3 py-1.5 text-[12px] font-bold text-slate-950 disabled:opacity-40">
            + Zamanla
          </button>
        </div>
      </div>
    </div>
  );
}