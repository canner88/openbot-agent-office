import { useOffice } from '../store/useOffice';
import { useState } from 'react';

const COLORS = ['#7c9cff', '#22c55e', '#fbbf24', '#ef4444', '#a78bfa', '#38bdf8', '#f472b6', '#fb923c'];
const PALETTES = ['01', '02', '03', '04'] as const;

export function AvatarCustomization() {
  const s = useOffice();
  const agents = Object.keys(s.agents).filter((id) => !s.agents[id].vacant);
  const [selected, setSelected] = useState(agents[0] ?? '');

  const agent = selected ? s.agents[selected] : null;
  const prefs = selected ? (s.agentPrefs[selected] ?? {}) : {};

  const setColor = (color: string) => s.setAgentPref(selected, { color });
  const setPalette = (palette: '01' | '02' | '03' | '04') => s.setAgentPref(selected, { palette });

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Ajanların avatar renk ve paletini özelleştirin.</p>
      <select value={selected} onChange={(e) => setSelected(e.target.value)} className="rounded-lg border border-line bg-black/30 px-2 py-1.5 text-[12px] outline-none">
        {agents.map((a) => <option key={a} value={a}>{s.agents[a].name}</option>)}
      </select>
      {agent && (
        <>
          <div className="text-[11px] font-semibold text-muted">Renk</div>
          <div className="flex gap-1.5 flex-wrap">
            {COLORS.map((c) => (
              <button key={c} onClick={() => setColor(c)} className={`h-7 w-7 rounded-full border-2 ${prefs.color === c ? 'border-white' : 'border-transparent'}`} style={{ background: c }} />
            ))}
          </div>
          <div className="text-[11px] font-semibold text-muted mt-1">Palet</div>
          <div className="flex gap-1.5">
            {PALETTES.map((p) => (
              <button key={p} onClick={() => setPalette(p)} className={`rounded-md px-3 py-1 text-[11px] ${prefs.palette === p ? 'bg-accent text-slate-950' : 'bg-white/5 text-muted hover:bg-white/10'}`}>
                {p}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}