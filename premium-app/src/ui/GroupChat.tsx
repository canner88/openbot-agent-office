import { useState } from 'react';
import { useOffice } from '../store/useOffice';
import { AgentBadge } from './common';

export function GroupChat() {
  const s = useOffice();
  const [selected, setSelected] = useState<string[]>([]);
  const [message, setMessage] = useState('');
  const agents = Object.keys(s.agents).filter((id) => !s.agents[id].vacant);

  const toggleAgent = (id: string) => {
    setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  };

  const send = () => {
    if (!message.trim() || selected.length === 0) return;
    for (const id of selected) {
      s.dispatch({ type: 'message', message: { id: `gc-${Date.now()}-${id}`, ts: Date.now(), from: 'user', to: id, text: message.trim(), channel: 'team' } });
    }
    setMessage('');
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Birden fazla ajana aynı anda mesaj gönderin.</p>
      <div className="flex flex-wrap gap-1.5">
        {agents.map((id) => (
          <button key={id} onClick={() => toggleAgent(id)} className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] ${selected.includes(id) ? 'bg-accent text-slate-950' : 'bg-white/5 text-muted hover:bg-white/10'}`}>
            <AgentBadge id={id} size={14} /> {s.agents[id].name}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <input value={message} onChange={(e) => setMessage(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && send()} placeholder="Grup mesajı..." className="flex-1 rounded-lg border border-line bg-black/30 px-3 py-1.5 text-[12px] outline-none focus:border-accent/60" />
        <button onClick={send} disabled={!message.trim() || selected.length === 0} className="rounded-lg bg-accent px-3 py-1.5 text-[12px] font-bold text-slate-950 disabled:opacity-40">
          Gönder ({selected.length})
        </button>
      </div>
    </div>
  );
}