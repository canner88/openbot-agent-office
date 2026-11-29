import { useOffice } from '../store/useOffice';
import { AgentBadge } from './common';

const TEAM_COLORS: Record<string, string> = {
  frontend: '#a78bfa',
  backend: '#38bdf8',
  devops: '#fbbf24',
  qa: '#22c55e',
  docs: '#f472b6',
  data: '#fb923c',
};

export function TeamPanel() {
  const s = useOffice();
  const agents = Object.values(s.agents).filter((a) => !a.vacant);

  // Group agents by their kind/role
  const teams = new Map<string, typeof agents>();
  for (const a of agents) {
    const team = a.role ? a.role.split(' ')[0].toLowerCase() : 'general';
    const key = team || 'general';
    if (!teams.has(key)) teams.set(key, []);
    teams.get(key)!.push(a);
  }

  // If only one team, group by status instead
  if (teams.size <= 1) {
    const statusGroups = new Map<string, typeof agents>();
    for (const a of agents) {
      const key = a.status === 'error' ? 'Sorunlu' : a.status === 'working' ? 'Çalışıyor' : 'Beklemede';
      if (!statusGroups.has(key)) statusGroups.set(key, []);
      statusGroups.get(key)!.push(a);
    }
    // Use status groups
    teams.clear();
    for (const [k, v] of statusGroups) teams.set(k, v);
  }

  return (
    <div className="flex flex-col gap-2">
      {Array.from(teams.entries()).map(([teamName, members]) => (
        <div key={teamName} className="rounded-lg border border-line bg-black/20 p-2.5">
          <div className="flex items-center gap-2 mb-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: TEAM_COLORS[teamName.toLowerCase()] ?? '#7c9cff' }} />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">{teamName}</span>
            <span className="text-[10.5px] text-muted">({members.length})</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {members.map((a) => (
              <button key={a.id} onClick={() => s.select(a.id)} className="flex items-center gap-1 rounded-md bg-white/5 px-2 py-1 text-[11px] hover:bg-white/10">
                <AgentBadge id={a.id} size={16} />
                <span className="truncate">{a.name}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}