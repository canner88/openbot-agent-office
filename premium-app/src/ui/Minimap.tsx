import { useOffice } from '../store/useOffice';
import { agentBodies } from '../world/runtime';

export function Minimap() {
  const s = useOffice();
  const agents = Object.values(s.agents).filter((a: any) => !a.vacant);

  // Map coordinates: office is roughly -20 to 20 in x and z
  const scale = (v: number) => ((v + 25) / 50) * 100;

  return (
    <div className="relative w-full aspect-square rounded-lg bg-black/40 border border-line overflow-hidden">
      {/* Rooms */}
      <div className="absolute inset-0 opacity-20">
        <div className="absolute" style={{ left: '10%', top: '10%', width: '30%', height: '25%', background: '#38bdf8' }} />
        <div className="absolute" style={{ left: '50%', top: '10%', width: '40%', height: '25%', background: '#a78bfa' }} />
        <div className="absolute" style={{ left: '10%', top: '50%', width: '35%', height: '30%', background: '#22c55e' }} />
        <div className="absolute" style={{ left: '60%', top: '50%', width: '30%', height: '30%', background: '#fbbf24' }} />
      </div>
      {/* Agents */}
      {agents.map((a: any) => {
        const b = agentBodies[a.id];
        if (!b || b.x > 1e3) return null;
        return (
          <div
            key={a.id}
            className="absolute h-2 w-2 rounded-full"
            style={{
              left: `${scale(b.x)}%`,
              top: `${scale(b.z)}%`,
              background: a.color,
              boxShadow: `0 0 4px ${a.color}`,
              transform: 'translate(-50%, -50%)',
            }}
            title={a.name}
          />
        );
      })}
      {/* Player */}
      <div
        className="absolute h-2.5 w-2.5 rounded-full bg-white"
        style={{
          left: `${scale((window as any).__playerX ?? 0)}%`,
          top: `${scale((window as any).__playerZ ?? 0)}%`,
          transform: 'translate(-50%, -50%)',
        }}
      />
    </div>
  );
}