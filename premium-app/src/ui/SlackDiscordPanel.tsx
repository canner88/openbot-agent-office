import { useState } from 'react';

export function SlackDiscordPanel() {
  const [webhookUrl, setWebhookUrl] = useState('');
  const [platform, setPlatform] = useState<'slack' | 'discord'>('slack');
  const [status, setStatus] = useState<string | null>(null);

  const saveWebhook = () => {
    if (!webhookUrl.trim()) return;
    localStorage.setItem(`agent-office.${platform}.webhook`, webhookUrl.trim());
    setStatus('Kaydedildi ✓');
    setTimeout(() => setStatus(null), 3000);
  };

  const testWebhook = async () => {
    const url = localStorage.getItem(`agent-office.${platform}.webhook`);
    if (!url) { setStatus('Önce webhook URL kaydedin'); return; }
    try {
      const payload = platform === 'slack'
        ? { text: '🤖 Agent Office test mesajı' }
        : { content: '🤖 Agent Office test mesajı' };
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
      setStatus(r.ok ? 'Test gönderildi ✓' : `Hata: ${r.status}`);
    } catch {
      setStatus('Bağlantı hatası');
    }
    setTimeout(() => setStatus(null), 3000);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Ajan durumu değişikliklerini Slack veya Discord'a bildirin.</p>
      <div className="flex gap-2">
        <select value={platform} onChange={(e) => setPlatform(e.target.value as 'slack' | 'discord')} className="rounded-lg border border-line bg-black/30 px-2 py-1.5 text-[12px] outline-none">
          <option value="slack">Slack</option>
          <option value="discord">Discord</option>
        </select>
        <input value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} placeholder="Webhook URL..." className="flex-1 rounded-lg border border-line bg-black/30 px-3 py-1.5 text-[12px] outline-none focus:border-accent/60" />
      </div>
      <div className="flex gap-2">
        <button onClick={saveWebhook} disabled={!webhookUrl.trim()} className="flex-1 rounded-lg bg-accent px-3 py-1.5 text-[12px] font-bold text-slate-950 disabled:opacity-40">Kaydet</button>
        <button onClick={testWebhook} className="rounded-lg bg-white/6 px-3 py-1.5 text-[12px] font-semibold hover:bg-white/12">Test</button>
      </div>
      {status && <p className="text-[11px] text-emerald-300">{status}</p>}
    </div>
  );
}