import { useState } from 'react';

export function WebhookPanel() {
  const [testMsg, setTestMsg] = useState('');
  const [testAgent, setTestAgent] = useState('backend');
  const [status, setStatus] = useState<string | null>(null);

  const sendTest = async () => {
    if (!testMsg.trim()) return;
    try {
      const r = await fetch('/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ agent: testAgent, message: testMsg, severity: 'info' }),
      });
      if (r.ok) {
        setStatus('Gönderildi ✓');
        setTestMsg('');
      } else {
        setStatus('Hata: ' + r.status);
      }
    } catch {
      setStatus('Bağlantı hatası');
    }
    setTimeout(() => setStatus(null), 3000);
  };

  const webhookUrl = `${window.location.origin}/webhook`;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">
        Dış sistemlerden ofise olay göndermek için webhook URL'si:
      </p>
      <code className="rounded bg-black/30 px-2 py-1 text-[11px] font-mono text-accent break-all">{webhookUrl}</code>
      <p className="text-[10.5px] text-muted">
        POST {'{ "agent": "backend", "message": "...", "severity": "info|warning|error" }'}
      </p>
      <div className="flex gap-2 mt-1">
        <select value={testAgent} onChange={(e) => setTestAgent(e.target.value)} className="rounded-lg border border-line bg-black/30 px-2 py-1.5 text-[12px] outline-none">
          {['backend', 'frontend', 'devops', 'qa', 'manager'].map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
        <input value={testMsg} onChange={(e) => setTestMsg(e.target.value)} placeholder="Test mesajı..." className="flex-1 rounded-lg border border-line bg-black/30 px-3 py-1.5 text-[12px] outline-none focus:border-accent/60" />
        <button onClick={sendTest} disabled={!testMsg.trim()} className="rounded-lg bg-accent px-3 py-1.5 text-[12px] font-bold text-slate-950 disabled:opacity-40">
          Gönder
        </button>
      </div>
      {status && <p className="text-[11px] text-emerald-300">{status}</p>}
    </div>
  );
}