import { useState } from 'react';

interface CustomRole {
  id: string;
  name: string;
  role: string;
  color: string;
}

const STORAGE_KEY = 'agent-office.customRoles';

function loadRoles(): CustomRole[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return [];
}

function saveRoles(roles: CustomRole[]) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(roles)); } catch { /* ignore */ }
}

export function CustomRolesPanel() {
  const [roles, setRoles] = useState<CustomRole[]>(loadRoles);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [color, setColor] = useState('#7c9cff');

  const addRole = () => {
    if (!name.trim() || !role.trim()) return;
    const newRole: CustomRole = { id: `custom-${Date.now()}`, name: name.trim(), role: role.trim(), color };
    const next = [...roles, newRole];
    setRoles(next);
    saveRoles(next);
    setName('');
    setRole('');
  };

  const removeRole = (id: string) => {
    const next = roles.filter((r) => r.id !== id);
    setRoles(next);
    saveRoles(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Özel ajan rolleri tanımlayın. Bu roller ofis yapılandırmasında kullanılabilir.</p>
      {roles.length > 0 && (
        <div className="flex flex-col gap-1">
          {roles.map((r) => (
            <div key={r.id} className="flex items-center gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-[12px]">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: r.color }} />
              <span className="font-semibold">{r.name}</span>
              <span className="text-muted truncate flex-1">{r.role}</span>
              <button onClick={() => removeRole(r.id)} className="text-red-300 hover:text-red-200 text-[11px]">✕</button>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-1.5 mt-1">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ajan adı (örn: ML Engineer)" className="rounded-lg border border-line bg-black/30 px-3 py-1.5 text-[12px] outline-none focus:border-accent/60" />
        <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Rol açıklaması" className="rounded-lg border border-line bg-black/30 px-3 py-1.5 text-[12px] outline-none focus:border-accent/60" />
        <div className="flex items-center gap-2">
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-8 w-8 rounded border border-line bg-black/30 cursor-pointer" />
          <button onClick={addRole} disabled={!name.trim() || !role.trim()} className="flex-1 rounded-lg bg-accent px-3 py-1.5 text-[12px] font-bold text-slate-950 disabled:opacity-40">
            + Rol Ekle
          </button>
        </div>
      </div>
    </div>
  );
}