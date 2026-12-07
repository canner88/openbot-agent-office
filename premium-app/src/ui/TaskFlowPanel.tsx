import { useMemo, useState } from 'react';
import { useOffice } from '../store/useOffice';
import { AGENT_IDS } from '../core/types';
import { AgentBadge, Btn, Section, StatusPill } from './common';

export function TaskFlowPanel() {
  const s = useOffice();
  const agents = s.agents;
  const [agent, setAgent] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const list = useMemo(() => AGENT_IDS.filter((id) => agents[id] && !agents[id].vacant), [agents]);
  const selected = agent || list.find((id) => id !== 'manager') || list[0] || '';
  const a = selected ? agents[selected] : null;
  const last = a ? [...s.messages].reverse().find((m) => (m.from === selected && m.to === 'user') || (m.from === 'user' && m.to === selected)) : null;

  const send = async () => {
    const t = text.trim();
    if (!t || !selected || busy) return;
    setBusy(true); setErr(''); setMsg('');
    try {
      await s.ask(selected, t);
      setMsg('Görev gönderildi. Durum/yanıt canlı güncellenecek.');
      setText('');
    } catch (e: any) {
      setErr(e?.message || String(e));
    } finally { setBusy(false); }
  };

  return (
    <Section title="Gerçek görev akışı" right={<span className="text-[11px] text-muted">OpenBot</span>}>
      <p className="mb-2 text-[11.5px] text-muted">Seçili OpenBot ajanına görev gönderin; durum ve son yanıt canlı görünür.</p>
      <div className="mb-2 flex gap-2">
        <select value={selected} onChange={(e) => setAgent(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-line bg-black/30 px-2 py-1.5 text-[12px] outline-none">
          {list.map((id) => <option key={id} value={id}>{agents[id]?.name ?? id}</option>)}
        </select>
        {a && <StatusPill status={a.status} />}
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="Ajan için görev / mesaj..."
        className="w-full resize-none rounded-lg border border-line bg-black/30 px-3 py-2 text-[13px] outline-none placeholder:text-muted/70 focus:border-accent/60" />
      <div className="mt-2 flex items-center gap-2">
        <Btn variant="primary" onClick={send} disabled={!text.trim() || !selected || busy}>{busy ? 'Gönderiliyor…' : 'Gönder'}</Btn>
        <Btn onClick={() => selected && s.select(selected, 'overview')}>Ajanı aç</Btn>
      </div>
      {msg && <div className="mt-2 rounded-lg bg-emerald-400/10 px-2 py-1.5 text-[12px] text-emerald-200">{msg}</div>}
      {err && <div className="mt-2 rounded-lg bg-red-400/10 px-2 py-1.5 text-[12px] text-red-200">{err}</div>}
      {a && (
        <div className="mt-3 rounded-lg border border-line bg-black/20 p-2.5 text-[12px]">
          <div className="flex items-center gap-2"><AgentBadge id={selected} size={18} /><span className="font-semibold">{a.name}</span><span className="text-muted truncate">{a.role}</span></div>
          <div className="mt-1 text-muted">Durum: <span className="text-ink/85">{a.status}</span>{a.lastActivity ? ` · ${new Date(a.lastActivity).toLocaleTimeString()}` : ''}</div>
          {last && <div className="mt-1 text-muted">Son mesaj: <span className="text-ink/85">{String(last.text).slice(0, 180)}</span></div>}
        </div>
      )}
    </Section>
  );
}
