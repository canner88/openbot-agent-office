import { useEffect, useMemo, useRef, useState } from 'react';
import { useOffice } from '../store/useOffice';
import { AGENT_IDS } from '../core/types';
import { AgentBadge, Btn, Section } from './common';

type SwarmResult = { agentId: string; agentName: string; ok: boolean; error: string | null; task?: string; status?: string; latest?: { status?: string; lastReply?: string; updatedAt?: number }; evidence?: { paths?: string[]; urls?: string[]; diff?: boolean } };
type PlanItem = { step: number; agentId: string; agentName: string; role: string; task?: string; why?: string };

const TEMPLATES = [
  { label: 'UI yeniden yap', goal: 'Bu arayuzu yeniden insa et: mevcut yapıyı koru, premium gorunum ver, hatalari duzelt.', blueprint: '' },
  { label: 'Bug avi', goal: 'Projede hata avı yap: calismayan akislari bul, kok neden cikar, en kritik 3 duzeltmeyi oner.', blueprint: '' },
  { label: 'Dokumantasyon', goal: 'Projeyi dokumante et: kurulum, mimari, calistirma ve bilinen sorunlar.', blueprint: '' },
  { label: 'Performans', goal: 'Performans analizi yap: yavas noktalar, bundle/UI darboğazları ve iyilestirme plani cikar.', blueprint: '' },
];

export function SwarmPanel() {
  const agents = useOffice((s) => s.agents);
  const [goal, setGoal] = useState('');
  const [blueprint, setBlueprint] = useState('');
  const [captureUrl, setCaptureUrl] = useState('http://127.0.0.1:4777/premium/');
  const [selected, setSelected] = useState<string[]>([]);
  const [autoPick, setAutoPick] = useState(true);
  const [busy, setBusy] = useState(false);
  const [coordBusy, setCoordBusy] = useState(false);
  const [autoBusy, setAutoBusy] = useState(false);
  const [plan, setPlan] = useState<PlanItem[]>([]);
  const [results, setResults] = useState<SwarmResult[]>([]);
  const [conflicts, setConflicts] = useState<{ path: string; owners: string[] }[]>([]);
  const [locks, setLocks] = useState<{ path: string; owner: string }[]>([]);
  const [runId, setRunId] = useState('');
  const [summary, setSummary] = useState<any>(null);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [held, setHeld] = useState(false);
  const watchSummary = useRef(false);

  useEffect(() => {
    const onGoal = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      if (typeof text === 'string' && text.trim()) setGoal(text);
    };
    window.addEventListener('office-swarm-goal', onGoal);
    return () => window.removeEventListener('office-swarm-goal', onGoal);
  }, []);

  const candidates = useMemo(() => AGENT_IDS.filter((id) => agents[id] && !agents[id].vacant && id !== 'manager'), [agents]);

  const toggle = (id: string) => { setAutoPick(false); setSelected((s) => s.includes(id) ? s.filter((x) => x !== id) : [...s, id]); };

  const run = async () => {
    const g = goal.trim();
    if (!g || busy) return;
    setBusy(true); setErr(''); setInfo(''); setHeld(false); setResults([]); setSummary(null); setConflicts([]); setLocks([]);
    try {
      const r = await fetch('/swarm/run', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ goal: g, blueprint: blueprint.trim(), agentIds: autoPick ? [] : selected, auto: autoPick }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Swarm başlatılamadı.');
      setPlan(Array.isArray(j.plan) ? j.plan : []);
      setResults(Array.isArray(j.results) ? j.results : []);
      setRunId(String(j.runId || ''));
      setLocks(Array.isArray(j.locks) ? j.locks : []);
      setConflicts(Array.isArray(j.conflicts) ? j.conflicts : []);
      const paused = !!j.held || j.picker === 'unsure';
      setHeld(paused);
      if (paused) {
        watchSummary.current = false;
        setAutoPick(false);
        const ids = (Array.isArray(j.plan) ? j.plan : []).map((p: PlanItem) => p.agentId).filter(Boolean);
        if (ids.length) setSelected(ids);
        const score = Number(j.confidence);
        const pct = Number.isFinite(score) ? ` (${Math.round(score * 100)}%)` : '';
        setInfo(`Jev emin değil${pct}. Görev gitmedi. Ajanları sen seç.`);
      } else {
        watchSummary.current = true;
        setInfo(j.picker === 'jev' ? 'Jev ajanları seçti. Görevler dağıtıldı.' : 'Görevler dağıtıldı.');
      }
    } catch (e: any) { setErr(e?.message || String(e)); }
    finally { setBusy(false); }
  };

  const refreshStatus = async () => {
    if (!runId) return;
    try {
      const r = await fetch('/swarm/status?runId=' + encodeURIComponent(runId));
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'durum alınamadı');
      const run = j.run || {};
      setPlan(Array.isArray(run.plan) ? run.plan : plan);
      setResults(Array.isArray(run.results) ? run.results : results);
      setConflicts(Array.isArray(run.conflicts) ? run.conflicts : []);
      setLocks(Array.isArray(run.locks) ? run.locks : []);
      if (run.status === 'held') setHeld(true);
      if (run.summary) {
        setSummary(run.summary);
        if (watchSummary.current) {
          watchSummary.current = false;
          setInfo(run.summary.local ? 'Direktörün ekranına özet yazıldı.' : 'Koordinasyon özeti hazır.');
        }
      }
    } catch (e: any) { setErr(e?.message || String(e)); }
  };

  const coordinate = async () => {
    if (!runId || coordBusy) return;
    setCoordBusy(true); setErr('');
    try {
      const r = await fetch('/swarm/coordinate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ runId }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'koordinasyon başarısız');
      const run = j.run || {};
      setPlan(Array.isArray(run.plan) ? run.plan : plan);
      setResults(Array.isArray(run.results) ? run.results : results);
      setConflicts(Array.isArray(run.conflicts) ? run.conflicts : []);
      setSummary(run.summary || null);
      setInfo('Koordinasyon özeti istendi.');
    } catch (e: any) { setErr(e?.message || String(e)); }
    finally { setCoordBusy(false); }
  };

  const autopilot = async () => {
    if (!runId || autoBusy) return;
    setAutoBusy(true); setErr('');
    try {
      const r = await fetch('/swarm/autopilot', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ runId }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'autopilot başarısız');
      const run = j.run || {};
      setResults(Array.isArray(run.results) ? run.results : results);
      setConflicts(Array.isArray(run.conflicts) ? run.conflicts : []);
      setInfo(j.message || `Autopilot turu çalıştı. Ek görev: ${j.added ?? 0}`);
    } catch (e: any) { setErr(e?.message || String(e)); }
    finally { setAutoBusy(false); }
  };

  const refreshRef = useRef(refreshStatus);
  refreshRef.current = refreshStatus;
  useEffect(() => {
    if (!runId) return;
    const t = setInterval(() => { void refreshRef.current(); }, 6000);
    return () => clearInterval(t);
  }, [runId]);

  const splitBlueprint = async () => {
    const b = blueprint.trim();
    if (!b) return;
    setErr(''); setInfo('');
    try {
      const r = await fetch('/swarm/blueprint', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ blueprint: b, goal: goal.trim() || 'Mavi plani uygula' }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'plan çıkarılamadı');
      const tasks = Array.isArray(j.tasks) ? j.tasks : [];
      const suggested = Array.isArray(j.suggested) ? j.suggested : [];
      if (tasks.length) setGoal((g) => g.trim() ? g : tasks.slice(0, 3).join('; '));
      if (suggested.length) { setAutoPick(false); setSelected(suggested.map((x: any) => x.id).filter(Boolean)); }
      setPlan(tasks.map((t: string, i: number) => ({ step: i + 1, agentId: suggested[i]?.id || '', agentName: suggested[i]?.name || 'Oto', role: suggested[i]?.role || '', task: t })));
      setInfo(`Plan çıkarıldı: ${tasks.length} görev.`);
    } catch (e: any) { setErr(e?.message || String(e)); }
  };

  const captureBlueprint = async () => {
    const url = captureUrl.trim();
    if (!url) return;
    setErr(''); setInfo('');
    try {
      const r = await fetch('/swarm/blueprint', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, goal: goal.trim() || 'Arayuzu yeniden olustur' }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'URL yakalanamadı');
      const tasks = Array.isArray(j.tasks) ? j.tasks : [];
      const suggested = Array.isArray(j.suggested) ? j.suggested : [];
      if (j.blueprint) setBlueprint(String(j.blueprint));
      if (j.goal && !goal.trim()) setGoal(String(j.goal));
      if (suggested.length) { setAutoPick(false); setSelected(suggested.map((x: any) => x.id).filter(Boolean)); }
      setPlan(tasks.map((t: string, i: number) => ({ step: i + 1, agentId: suggested[i]?.id || '', agentName: suggested[i]?.name || 'Oto', role: suggested[i]?.role || '', task: t })));
      setInfo(`Mavi plan yakalandı: ${tasks.length} görev.`);
    } catch (e: any) { setErr(e?.message || String(e)); }
  };

  const rebuildPage = async () => {
    const url = captureUrl.trim();
    if (!url || busy) return;
    setBusy(true); setErr(''); setInfo('Adres okunuyor, ajanlara dağıtılacak…');
    setResults([]); setSummary(null); setConflicts([]); setLocks([]);
    try {
      const r = await fetch('/swarm/rebuild', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Sayfa dağıtılamadı');
      if (j.blueprint) setBlueprint(String(j.blueprint));
      setGoal(String(j.goal || `Bu adresi yeniden yap: ${url}`));
      setPlan(Array.isArray(j.plan) ? j.plan : []);
      setResults(Array.isArray(j.results) ? j.results : []);
      setLocks(Array.isArray(j.locks) ? j.locks : []);
      setConflicts(Array.isArray(j.conflicts) ? j.conflicts : []);
      setRunId(String(j.runId || ''));
      watchSummary.current = true;
      setInfo('Adres ajanlara gitti. Hepsi bitince tek özet istenecek.');
    } catch (e: any) { setErr(e?.message || String(e)); }
    finally { setBusy(false); }
  };

  const onScreenshot = async (file?: File) => {
    if (!file) return;
    if (file.size > 3_000_000) { setErr('Görsel 3 MB altında olmalı.'); return; }
    setErr(''); setInfo('Ekran görüntüsü okunuyor…');
    try {
      const image = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Görsel okunamadı'));
        reader.readAsDataURL(file);
      });
      const r = await fetch('/swarm/blueprint', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image, goal: goal.trim() || 'Ekran goruntusundeki arayuzu gorevlere bol' }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Görsel plan çıkarılamadı');
      const tasks = Array.isArray(j.tasks) ? j.tasks : [];
      const suggested = Array.isArray(j.suggested) ? j.suggested : [];
      if (j.blueprint) setBlueprint(String(j.blueprint));
      if (suggested.length) { setAutoPick(false); setSelected(suggested.map((x: any) => x.id).filter(Boolean)); }
      setPlan(tasks.map((t: string, i: number) => ({ step: i + 1, agentId: suggested[i]?.id || '', agentName: suggested[i]?.name || 'Oto', role: suggested[i]?.role || '', task: t })));
      setInfo(j.capture?.model ? `Görsel plan çıktı (${j.capture.model}): ${tasks.length} görev.` : `Görsel alındı: ${tasks.length} görev.`);
    } catch (e: any) { setErr(e?.message || String(e)); }
  };

  return (
    <Section title="Swarm modu" right={<span className="text-[11px] text-muted">öncelik</span>}>
      <p className="mb-2 text-[11.5px] text-muted">Hedefi yazın; alt görevlere bölünüp uygun OpenBot ajanlarına dağıtılır. (Swarm = çok ajanlı paralel çalışma)</p>
      <div className="mb-2 flex flex-wrap gap-1">
        {TEMPLATES.map((t) => (
          <button key={t.label} onClick={() => { setGoal(t.goal); if (t.blueprint) setBlueprint(t.blueprint); }}
            className="rounded-md border border-line bg-white/5 px-2 py-1 text-[10.5px] text-muted hover:bg-white/10 hover:text-ink">{t.label}</button>
        ))}
      </div>
      <textarea value={goal} onChange={(e) => setGoal(e.target.value)} rows={2}
        placeholder="Hedef: örn. Premium ofiste OpenBot ajanlarını tam bağla ve görev akışını doğrula."
        className="w-full resize-none rounded-lg border border-line bg-black/30 px-3 py-2 text-[13px] outline-none placeholder:text-muted/70 focus:border-accent/60" />
      <div className="mt-2 flex gap-2">
        <input value={captureUrl} onChange={(e) => setCaptureUrl(e.target.value)} placeholder="Mavi plan URL'si (http/https)"
          className="min-w-0 flex-1 rounded-lg border border-line bg-black/30 px-3 py-1.5 text-[12px] outline-none placeholder:text-muted/70 focus:border-accent/60" />
        <Btn onClick={captureBlueprint} disabled={!captureUrl.trim()}>URL yakala</Btn>
        <Btn variant="primary" onClick={rebuildPage} disabled={!captureUrl.trim() || busy}>Bu adresi yeniden yap</Btn>
        <label className="cursor-pointer rounded-md border border-line bg-white/5 px-2 py-1.5 text-[11px] text-muted hover:bg-white/10">
          Ekran görüntüsü
          <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { void onScreenshot(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>
      <textarea value={blueprint} onChange={(e) => setBlueprint(e.target.value)} rows={2}
        placeholder="Mavi plan / gereksinim listesi (isteğe bağlı) — alt görevlere bölünür."
        className="mt-2 w-full resize-none rounded-lg border border-line bg-black/30 px-3 py-2 text-[12px] outline-none placeholder:text-muted/70 focus:border-accent/60" />
      <div className="mt-2 flex items-center gap-2 flex-wrap">
        <label className="flex items-center gap-1.5 text-[11px] text-muted">
          <input type="checkbox" checked={autoPick} onChange={(e) => setAutoPick(e.target.checked)} />
          Akıllı ajan seçimi
        </label>
        <Btn onClick={splitBlueprint} disabled={!blueprint.trim()}>Planı çıkar</Btn>
      </div>
      {!autoPick && <div className="mt-2 mb-2 flex flex-wrap gap-1">
        {candidates.map((id) => {
          const on = selected.includes(id);
          return (
            <button key={id} onClick={() => toggle(id)}
              className={`flex items-center gap-1 rounded-md border px-1.5 py-1 text-[11px] ${on ? 'border-accent bg-accent/15 text-ink' : 'border-line bg-white/5 text-muted hover:bg-white/10'}`}>
              <AgentBadge id={id} size={16} /> {agents[id]?.name ?? id}
            </button>
          );
        })}
      </div>}
      <div className="mt-2 flex items-center gap-2 flex-wrap">
        <Btn variant="primary" onClick={run} disabled={!goal.trim() || busy}>{busy ? 'Dağıtılıyor…' : 'Swarm başlat'}</Btn>
        <Btn onClick={refreshStatus} disabled={!runId}>Durum yenile</Btn>
        <Btn onClick={coordinate} disabled={!runId || held || coordBusy}>{coordBusy ? 'Özetleniyor…' : 'Koordine et / özetle'}</Btn>
        <Btn onClick={autopilot} disabled={!runId || held || autoBusy}>{autoBusy ? 'Çalışıyor…' : 'Otopilot turu'}</Btn>
        <span className="text-[11px] text-muted">{autoPick ? 'Jev uygun ajanı seçer. Emin değilse görev gitmez.' : `${selected.length} ajan seçili`}</span>
      </div>
      {info && <div className={`mt-2 rounded-lg px-2 py-1.5 text-[12px] ${held ? 'bg-amber-400/10 text-amber-100' : 'bg-emerald-400/10 text-emerald-200'}`}>{info}</div>}
      {err && <div className="mt-2 rounded-lg bg-red-400/10 px-2 py-1.5 text-[12px] text-red-200">{err}</div>}
      {locks.length > 0 && (
        <div className="mt-2 rounded-lg bg-sky-400/10 px-2 py-1.5 text-[12px] text-sky-100">
          <div className="font-semibold">Dosya kilidi (görev metnindeki yol, ilk ajan)</div>
          {locks.slice(0, 4).map((l, i) => <div key={i} className="truncate">• {l.path} → {l.owner}</div>)}
        </div>
      )}
      {conflicts.length > 0 && (
        <div className="mt-2 rounded-lg bg-amber-400/10 px-2 py-1.5 text-[12px] text-amber-200">
          <div className="font-semibold">Çakışma: kilitli dosyaya ikinci ajan giremez</div>
          {conflicts.slice(0,4).map((c, i) => <div key={i} className="truncate">• {c.path} → {c.owners.join(', ')}</div>)}
        </div>
      )}
      {plan.length > 0 && (
        <div className="mt-3 space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Dağıtım {runId ? <span className="normal-case font-normal">· {runId}</span> : ''}</div>
          {plan.map((p) => {
            const r = results.find((x) => x.agentId === p.agentId && (x.task === p.task || !p.task));
            const st = r?.latest?.status || r?.status || (r ? (r.ok ? 'sent' : 'error') : 'plan');
            const color = st === 'completed' ? 'text-emerald-300' : (st === 'failed' || st === 'interrupted' || st === 'error' || st === 'send_error') ? 'text-red-300' : (st === 'in_progress' || st === 'held') ? 'text-amber-200' : 'text-muted';
            return (
              <div key={p.agentId + p.step} className="rounded-lg bg-black/20 px-2 py-1.5 text-[12px]">
                <div className="flex items-center gap-2">
                  <span className="w-4 text-muted">{p.step}</span>
                  {p.agentId ? <AgentBadge id={p.agentId} size={18} /> : <span className="w-[18px]" />}
                  <span className="min-w-0 flex-1 truncate"><span className="font-semibold">{p.agentName}</span> <span className="text-muted">{p.role}</span></span>
                  <span className={`text-[10.5px] font-bold ${color}`}>{st}</span>
                </div>
                {p.task && <div className="mt-1 pl-6 text-[11px] text-muted">Görev: <span className="text-ink/80">{p.task}</span></div>}
                {p.why && <div className="mt-1 pl-6 text-[11px] text-sky-200/90">Neden: {p.why}</div>}
                {r?.evidence?.paths?.length ? <div className="mt-1 pl-6 text-[11px] text-muted">Kanıt: <span className="text-ink/75">{r.evidence.paths.slice(0,2).join(' | ')}</span>{r.evidence.diff ? <span className="ml-1 text-emerald-300">(diff)</span> : ''}</div> : null}
                {r?.latest?.lastReply && <div className="mt-1 pl-6 text-[11px] text-muted line-clamp-2">Yanıt: <span className="text-ink/75">{r.latest.lastReply}</span></div>}
                {r?.error && <div className="mt-1 pl-6 text-[11px] text-red-300">{r.error}</div>}
              </div>
            );
          })}
        </div>
      )}
      {summary && (
        <div className="mt-3 rounded-lg border border-line bg-black/20 p-2.5 text-[12px]">
          <div className="mb-1 font-semibold">Koordinasyon özeti {summary.leader ? <span className="text-muted font-normal">· lider: {summary.leader}</span> : ''}</div>
          <div className="text-muted">{summary.text || (summary.ok ? 'Özet isteği gönderildi.' : 'Özet alınamadı.')}</div>
        </div>
      )}
    </Section>
  );
}
