import { useOffice } from '../store/useOffice';

const MOODS: Record<string, { emoji: string; label: string; color: string }> = {
  happy: { emoji: '😊', label: 'Mutlu', color: '#22c55e' },
  neutral: { emoji: '😐', label: 'Nötr', color: '#64748b' },
  stressed: { emoji: '😰', label: 'Stresli', color: '#fbbf24' },
  tired: { emoji: '😴', label: 'Yorgun', color: '#a78bfa' },
  angry: { emoji: '😠', label: 'Kızgın', color: '#ef4444' },
};

function getMood(agent: any, tasks: any[]): string {
  const agentTasks = tasks.filter((t: any) => t.assignee === agent.id);
  const errors = agentTasks.filter((t: any) => t.status === 'error').length;
  const completed = agentTasks.filter((t: any) => t.status === 'completed').length;
  const running = agentTasks.filter((t: any) => t.status === 'running').length;

  if (errors > 2) return 'angry';
  if (errors > 0 && running > 0) return 'stressed';
  if (running > 3) return 'tired';
  if (completed > 0 && errors === 0) return 'happy';
  return 'neutral';
}

export function AgentMood() {
  const s = useOffice();
  const agents = Object.values(s.agents).filter((a: any) => !a.vacant);
  const tasks = Object.values(s.tasks);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Ajanların mevcut ruh hali. Hata ve görev sayısına göre belirlenir.</p>
      <div className="flex flex-col gap-1.5">
        {agents.map((a: any) => {
          const mood = getMood(a, tasks);
          const m = MOODS[mood];
          return (
            <div key={a.id} className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2">
              <span className="text-[18px]">{m.emoji}</span>
              <span className="text-[12px] font-semibold flex-1">{a.name}</span>
              <span className="text-[10.5px] font-semibold" style={{ color: m.color }}>{m.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}