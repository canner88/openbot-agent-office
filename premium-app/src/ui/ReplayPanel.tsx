import { useState } from 'react';

export function ReplayPanel() {
  const [url, setUrl] = useState('');

  const loadReplay = () => {
    if (!url.trim()) return;
    const replayUrl = url.trim();
    window.location.href = `${window.location.pathname}?replay=${encodeURIComponent(replayUrl)}`;
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Kaydedilmiş bir oturumu yeniden oynatın.</p>
      <input
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="Kayıt dosyası URL'si..."
        className="w-full rounded-lg border border-line bg-black/30 px-3 py-2 text-[13px] outline-none focus:border-accent/60"
      />
      <button
        onClick={loadReplay}
        disabled={!url.trim()}
        className="rounded-lg bg-accent px-3 py-2 text-[13px] font-bold text-slate-950 disabled:opacity-40"
      >
        ▶ Yeniden Oynat
      </button>
      <p className="text-[10.5px] text-muted">
        Örnek: /recordings/session-1.json
      </p>
    </div>
  );
}