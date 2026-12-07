import { useEffect, useState } from 'react';
import { Btn, Section } from './common';

type BridgeStatus = { control?: { autoRetryMax?: number }; openbotDbExists?: boolean; automation?: boolean; project?: string };

export function BridgeHealthPanel() {
  const [s, setS] = useState<BridgeStatus | null>(null);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState('');

  const load = async () => {
    try {
      const r = await fetch('/bridge/status');
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'durum alınamadı');
      setS(j); setErr('');
    } catch (e: any) { setErr(e?.message || String(e)); }
  };

  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, []);

  const setRetry = async (v: number) => {
    setSaving(true);
    try {
      const r = await fetch('/bridge/control', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ autoRetryMax: v }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'kaydedilemedi');
      setS((old) => ({ ...(old || {}), control: j.control }));
    } catch (e: any) { setErr(e?.message || String(e)); }
    finally { setSaving(false); }
  };

  const doControl = async (action: 'start' | 'stop' | 'restart') => {
    setBusy(action); setErr('');
    try {
      const r = await fetch('/bridge/service', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'işlem başarısız');
      await load();
    } catch (e: any) { setErr(e?.message || String(e)); }
    finally { setBusy(''); }
  };

  const retry = Number(s?.control?.autoRetryMax ?? 0);
  const alive = Boolean((s as any)?.bridgeAlive);
  return (
    <Section title="Köprü / sağlık" right={<span className={`text-[11px] ${alive ? 'text-emerald-300' : 'text-amber-300'}`}>{alive ? 'köprü açık' : 'köprü kapalı'}</span>}>
      {err && <div className="mb-2 rounded-lg bg-red-400/10 px-2 py-1.5 text-[12px] text-red-200">{err}</div>}
      <div className="grid grid-cols-2 gap-2 text-[12px]">
        <div className="rounded-lg bg-black/20 px-2 py-1.5"><div className="text-muted">OpenBot DB</div><div className={s?.openbotDbExists ? 'text-emerald-300 font-semibold' : 'text-red-300 font-semibold'}>{s?.openbotDbExists ? 'bağlı' : 'yok'}</div></div>
        <div className="rounded-lg bg-black/20 px-2 py-1.5"><div className="text-muted">Otomasyon</div><div className={s?.automation ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-semibold'}>{s?.automation ? 'hazır' : 'eksik'}</div></div>
      </div>
      <div className="mt-2 flex items-center gap-2 flex-wrap">
        <span className="text-[12px] text-muted">Oto yeniden deneme:</span>
        <select value={retry} disabled={saving} onChange={(e) => setRetry(Number(e.target.value))} className="rounded-md border border-line bg-black/30 px-2 py-1 text-[12px]">
          {[0,1,2,3].map((n) => <option key={n} value={n}>{n === 0 ? 'Kapalı' : `${n} kez`}</option>)}
        </select>
        <Btn onClick={() => doControl('start')} disabled={!!busy}>{busy==='start'?'...':'Köprüyü başlat'}</Btn>
        <Btn onClick={() => doControl('restart')} disabled={!!busy}>{busy==='restart'?'...':'Yeniden başlat'}</Btn>
        <Btn onClick={() => doControl('stop')} disabled={!!busy}>{busy==='stop'?'...':'Durdur'}</Btn>
        <Btn onClick={load}>Yenile</Btn>
      </div>
      <div className="mt-2 text-[11px] text-muted truncate">Proje: {s?.project || '—'}</div>
    </Section>
  );
}
