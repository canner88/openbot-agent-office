import { useState, useRef } from 'react';

export function CollaborationPanel() {
  const [roomId, setRoomId] = useState('');
  const [connected, setConnected] = useState(false);
  const [users, setUsers] = useState<string[]>([]);

  const clientId = useRef(crypto.randomUUID());
  const createRoom = async () => {
    const id = Math.random().toString(36).slice(2, 8);
    setRoomId(id);
    try {
      await fetch('/collab/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ roomId: id, userName: 'Sen', clientId: clientId.current }) });
      setConnected(true);
      setUsers(['Sen']);
    } catch { /* ignore */ }
  };

  const joinRoom = async () => {
    if (!roomId.trim()) return;
    try {
      const r = await fetch('/collab/join', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ roomId: roomId.trim(), userName: 'Sen', clientId: clientId.current }) });
      const j = await r.json();
      setConnected(true);
      setUsers(j.users || ['Sen']);
    } catch { /* ignore */ }
  };

  const leaveRoom = async () => {
    try {
      await fetch('/collab/leave', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ roomId, clientId: clientId.current }) });
    } catch { /* ignore */ }
    setConnected(false);
    setUsers([]);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Aynı ofisi birden fazla kullanıcıyla görüntüleyin.</p>
      {!connected ? (
        <>
          <button onClick={createRoom} className="rounded-lg bg-accent px-3 py-2 text-[13px] font-bold text-slate-950">
            + Yeni Oda Oluştur
          </button>
          <div className="flex gap-2">
            <input value={roomId} onChange={(e) => setRoomId(e.target.value)} placeholder="Oda kodu..." className="flex-1 rounded-lg border border-line bg-black/30 px-3 py-1.5 text-[12px] outline-none focus:border-accent/60" />
            <button onClick={joinRoom} disabled={!roomId.trim()} className="rounded-lg bg-white/6 px-3 py-1.5 text-[12px] font-semibold hover:bg-white/12 disabled:opacity-40">
              Katıl
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="rounded-lg bg-emerald-400/15 px-3 py-2 text-[12px]">
            <div className="font-semibold text-emerald-300">Oda: {roomId}</div>
            <div className="text-[10.5px] text-muted mt-1">Bağlı kullanıcılar: {users.join(', ')}</div>
          </div>
          <p className="text-[10.5px] text-muted">
            Not: Gerçek zamanlı senkronizasyon için WebSocket sunucusu gereklidir. Bu panel şimdilik simülasyon modunda çalışır.
          </p>
          <button onClick={leaveRoom} className="rounded-lg bg-red-500/15 px-3 py-1.5 text-[12px] font-semibold text-red-300 hover:bg-red-500/25">
            Odadan Ayrıl
          </button>
        </>
      )}
    </div>
  );
}