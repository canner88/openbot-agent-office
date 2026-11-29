import { useState } from 'react';
import { useOffice } from '../store/useOffice';

interface CharacterConfig {
  id: string;
  name: string;
  role: string;
  color: string;
  speed: number;
  capacity: number;
  specialization: string;
  accessories: string[];
}

const STORAGE_KEY = 'agent-office.characters';
const SPECIALIZATIONS = ['Frontend', 'Backend', 'DevOps', 'QA', 'Design', 'Docs', 'Data', 'Security'];
const ACCESSORIES = ['Headset', 'Nametag', 'Earpiece', 'Glasses', 'Cap'];

function loadChars(): CharacterConfig[] {
  try { const raw = localStorage.getItem(STORAGE_KEY); if (raw) return JSON.parse(raw); } catch { /* ignore */ }
  return [];
}
function saveChars(chars: CharacterConfig[]) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(chars)); } catch { /* ignore */ }
}

export function CharacterCreator() {
  const s = useOffice();
  const agents = Object.keys(s.agents).filter((id) => !s.agents[id].vacant);
  const [chars, setChars] = useState<CharacterConfig[]>(loadChars);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [color, setColor] = useState('#7c9cff');
  const [speed, setSpeed] = useState(1);
  const [capacity, setCapacity] = useState(3);
  const [spec, setSpec] = useState('Frontend');
  const [accessories, setAccessories] = useState<string[]>([]);

  const toggleAcc = (acc: string) => {
    setAccessories((prev) => prev.includes(acc) ? prev.filter((a) => a !== acc) : [...prev, acc]);
  };

  const create = () => {
    if (!name.trim() || !role.trim()) return;
    const char: CharacterConfig = { id: `char-${Date.now()}`, name: name.trim(), role: role.trim(), color, speed, capacity, specialization: spec, accessories };
    const next = [...chars, char];
    setChars(next);
    saveChars(next);
    // Apply to selected agent if any
    setName(''); setRole(''); setColor('#7c9cff'); setSpeed(1); setCapacity(3); setSpec('Frontend'); setAccessories([]);
  };

  const applyToAgent = (char: CharacterConfig, agentId: string) => {
    s.setAgentPref(agentId, { color: char.color });
    s.dispatch({ type: 'agent.patch', id: agentId, patch: { name: char.name, role: char.role, color: char.color } });
  };

  const remove = (id: string) => {
    const next = chars.filter((c) => c.id !== id);
    setChars(next);
    saveChars(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Özel karakterler oluşturun. Görünüm, hız, kapasite ve uzmanlık ayarlanabilir.</p>

      {/* Create form */}
      <div className="rounded-lg bg-white/5 p-2.5 flex flex-col gap-1.5">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Karakter adı" className="rounded-lg border border-line bg-black/30 px-3 py-1.5 text-[12px] outline-none focus:border-accent/60" />
        <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Rol" className="rounded-lg border border-line bg-black/30 px-3 py-1.5 text-[12px] outline-none focus:border-accent/60" />
        <div className="flex items-center gap-2">
          <label className="text-[10px] text-muted w-16">Renk:</label>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-7 w-7 rounded border border-line cursor-pointer" />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-[10px] text-muted w-16">Hız:</label>
          <input type="range" min={0.5} max={3} step={0.1} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="flex-1" />
          <span className="text-[10px] w-8">{speed.toFixed(1)}x</span>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-[10px] text-muted w-16">Kapasite:</label>
          <input type="range" min={1} max={10} step={1} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} className="flex-1" />
          <span className="text-[10px] w-8">{capacity}</span>
        </div>
        <div>
          <label className="text-[10px] text-muted">Uzmanlık:</label>
          <select value={spec} onChange={(e) => setSpec(e.target.value)} className="w-full mt-0.5 rounded-lg border border-line bg-black/30 px-2 py-1.5 text-[12px] outline-none">
            {SPECIALIZATIONS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div>
          <label className="text-[10px] text-muted">Aksesuarlar:</label>
          <div className="flex flex-wrap gap-1 mt-0.5">
            {ACCESSORIES.map((a) => (
              <button key={a} onClick={() => toggleAcc(a)} className={`rounded-md px-2 py-0.5 text-[10px] ${accessories.includes(a) ? 'bg-accent text-slate-950' : 'bg-white/5 text-muted hover:bg-white/10'}`}>
                {a}
              </button>
            ))}
          </div>
        </div>
        <button onClick={create} disabled={!name.trim() || !role.trim()} className="rounded-lg bg-accent px-3 py-1.5 text-[12px] font-bold text-slate-950 disabled:opacity-40">
          + Karakter Oluştur
        </button>
      </div>

      {/* Character list */}
      {chars.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {chars.map((c) => (
            <div key={c.id} className="rounded-lg bg-white/5 px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ background: c.color }} />
                <span className="text-[12px] font-semibold flex-1">{c.name}</span>
                <span className="text-[10px] text-muted">{c.specialization}</span>
                <button onClick={() => remove(c.id)} className="text-red-300 text-[11px]">✕</button>
              </div>
              <div className="text-[10px] text-muted mt-0.5">{c.role} · Hız: {c.speed}x · Kapasite: {c.capacity} · {c.accessories.join(', ') || 'aksesuar yok'}</div>
              <div className="flex gap-1 mt-1.5">
                <select onChange={(e) => { if (e.target.value) applyToAgent(c, e.target.value); e.target.value = ''; }} className="flex-1 rounded border border-line bg-black/30 px-2 py-1 text-[10px] outline-none" defaultValue="">
                  <option value="">Ajana uygula...</option>
                  {agents.map((a) => <option key={a} value={a}>{s.agents[a].name}</option>)}
                </select>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}