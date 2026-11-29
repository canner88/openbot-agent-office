import { useOffice } from '../store/useOffice';
import { AgentBadge } from './common';
import { useState } from 'react';

const COLUMNS: { id: string; label: string; color: string }[] = [
  { id: 'queued', label: 'Kuyrukta', color: '#64748b' },
  { id: 'running', label: 'Sürüyor', color: '#fbbf24' },
  { id: 'completed', label: 'Bitti', color: '#22c55e' },
  { id: 'error', label: 'Hata', color: '#ef4444' },
];

export function KanbanBoard() {
  const s = useOffice();
  const tasks = Object.values(s.tasks);
  const [draggedTask, setDraggedTask] = useState<string | null>(null);

  const handleDragStart = (taskId: string) => setDraggedTask(taskId);
  const handleDragOver = (e: React.DragEvent) => e.preventDefault();
  const handleDrop = (status: string) => {
    if (!draggedTask) return;
    const task = s.tasks[draggedTask];
    if (task && task.status !== status) {
      s.dispatch({ type: 'task.upsert', task: { ...task, status: status as any, progress: status === 'completed' ? 100 : task.progress } });
    }
    setDraggedTask(null);
  };

  return (
    <div className="flex gap-2 overflow-x-auto pb-2">
      {COLUMNS.map((col) => {
        const colTasks = tasks.filter((t) => t.status === col.id);
        return (
          <div
            key={col.id}
            onDragOver={handleDragOver}
            onDrop={() => handleDrop(col.id)}
            className="flex-1 min-w-[180px] rounded-lg bg-white/5 p-2"
          >
            <div className="flex items-center gap-2 mb-2">
              <span className="h-2 w-2 rounded-full" style={{ background: col.color }} />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">{col.label}</span>
              <span className="text-[10px] text-muted ml-auto">{colTasks.length}</span>
            </div>
            <div className="flex flex-col gap-1.5 min-h-[60px]">
              {colTasks.map((t) => (
                <div
                  key={t.id}
                  draggable
                  onDragStart={() => handleDragStart(t.id)}
                  className="rounded-lg border border-line bg-black/30 p-2 cursor-grab active:cursor-grabbing"
                >
                  <div className="text-[12px] font-semibold truncate">{t.title}</div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <AgentBadge id={t.assignee} size={14} />
                    <span className="text-[10px] text-muted truncate">{s.agents[t.assignee]?.name ?? t.assignee}</span>
                  </div>
                  {t.progress > 0 && t.progress < 100 && (
                    <div className="mt-1 h-1 rounded-full bg-white/8 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${t.progress}%`, background: col.color }} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}