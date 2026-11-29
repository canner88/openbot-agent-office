import { useOffice } from '../store/useOffice';
import { useRef, useEffect } from 'react';

export function LogStreamer() {
  const s = useOffice();
  const logs = s.logs;
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs.length]);

  const kindColor: Record<string, string> = {
    status: '#64748b',
    task: '#fbbf24',
    action: '#38bdf8',
    result: '#22c55e',
    error: '#ef4444',
    chat: '#a78bfa',
  };

  return (
    <div className="flex flex-col gap-1">
      <div ref={scrollRef} className="scroll-thin h-48 overflow-y-auto rounded-lg bg-black/40 p-2 font-mono text-[11px]">
        {logs.length === 0 && <p className="text-muted">Henüz log yok.</p>}
        {logs.map((l) => (
          <div key={l.id} className="flex gap-2 leading-relaxed">
            <span className="shrink-0 text-muted">{new Date(l.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
            <span className="shrink-0 font-semibold" style={{ color: kindColor[l.kind] ?? '#64748b' }}>[{l.kind}]</span>
            <span className="text-ink/80">{l.agentId}: {l.text}</span>
          </div>
        ))}
      </div>
      <p className="text-[10px] text-muted">{logs.length} log kaydı</p>
    </div>
  );
}