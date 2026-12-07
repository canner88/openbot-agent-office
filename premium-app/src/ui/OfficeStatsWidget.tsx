import { useMemo } from 'react';
import { useOffice } from '../store/useOffice';

export function OfficeStatsWidget() {
  const agents = useOffice((s) => s.agents);
  const tasks = useOffice((s) => s.tasks);

  const stats = useMemo(() => {
    const agentList = Object.values(agents);
    const taskList = Object.values(tasks);
    return {
      active: agentList.filter((a) => a.status !== 'idle').length,
      total: agentList.length,
      tasks: taskList.length,
      done: taskList.filter((t) => t.status === 'completed').length,
    };
  }, [agents, tasks]);

  return (
    <div className="fixed bottom-4 left-4 z-40 rounded-xl bg-black/60 backdrop-blur px-3 py-2 text-xs flex gap-3">
      <span>🤖 {stats.active}/{stats.total}</span>
      <span>📋 {stats.done}/{stats.tasks}</span>
    </div>
  );
}