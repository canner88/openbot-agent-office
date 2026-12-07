import { useEffect, useState } from 'react';
import { AgentBadge, Btn, Section } from './common';

type Item = { agentId: string; title: string; updatedAt: number; status: string; lastReply: string };

export function TaskHistoryPanel() {
  const [items, setItems] = useState<Item[]>([]);
  const [err, setErr] = useState('');
  const load = async () => {
    try {
      const r = await fetch('/openbot/history?limit=30');
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'geçmiş alınamadı');
      setItems(Array.isArray(j.items) ? j.items : []);
      setErr('');
    } catch (e: any) { setErr(e?.message || String(e)); }
  };
  useEffect(() => { load(); }, []);
  return (
    <Section title="Görev geçmişi" right={<Btn onClick={load}>Yenile</Btn>}>
      {err && <div className="mb-2 rounded-lg bg-red-400/10 px-2 py-1.5 text-[12px] text-red-200">{err}</div>}
      <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
        {items.length === 0 && <p className="text-[12px] text-muted">Kayıt yok.</p>}
        {items.map((it, i) => (
          <div key={i} className="rounded-lg bg-black/20 px-2 py-1.5">
            <div className="flex items-center gap-2 text-[11px] text-muted">
              <AgentBadge id={it.agentId.replace(/^agent-/, '').slice(0,8)} size={14} />
              <span className="truncate">{it.agentId.slice(0, 12)}…</span>
              <span className="ml-auto">{it.updatedAt ? new Date(it.updatedAt).toLocaleString() : ''}</span>
            </div>
            <div className="truncate text-[12px] font-semibold">{it.title || '(başlıksız)'}</div>
            <div className="flex items-center gap-2 text-[11px]">
              <span className={it.status === 'failed' || it.status === 'interrupted' ? 'text-red-300' : it.status === 'completed' ? 'text-emerald-300' : 'text-amber-200'}>{it.status || '—'}</span>
              <span className="truncate text-muted">{it.lastReply}</span>
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}
