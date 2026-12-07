import { useMemo } from 'react';
import { useOffice } from '../store/useOffice';
import { AGENT_IDS } from '../core/types';

export function AgentEnergyLevel() {
  const agents = useOffice((s) => s.agents);

  const energies = useMemo(() => {
    return AGENT_IDS.map((id) => {
      const a = agents[id];
      const tasks = a?.currentTaskId ? 1 : 0;
      const energy = Math.max(0, 100 - tasks * 30 - (a?.status === 'working' ? 20 : 0));
      return { id, name: a?.name ?? id, energy };
    });
  }, [agents]);

  return (
    <div className="rounded-xl bg-white/5 p-3">
      <h3 className="text-sm font-semibold mb-2">Ajan Enerjisi</h3>
      <div className="flex flex-col gap-2">
        {energies.map((e) => (
          <div key={e.id} className="flex items-center gap-2">
            <span className="text-[10px] text-white/60 w-16">{e.id}</span>
            <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full ${e.energy > 60 ? 'bg-green-400' : e.energy > 30 ? 'bg-yellow-400' : 'bg-red-400'}`}
                style={{ width: e.energy + '%' }}
              />
            </div>
            <span className="text-[10px] text-white/40">{e.energy}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}