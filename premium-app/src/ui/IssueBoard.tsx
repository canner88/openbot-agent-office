import { useEffect, useState } from 'react';
import { Btn, Section } from './common';

type Issue = { number: number; title: string; url: string; updatedAt?: string };

export function IssueBoard() {
  const [repo, setRepo] = useState('');
  const [issues, setIssues] = useState<Issue[]>([]);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<number | null>(null);
  const [arm, setArm] = useState<number | null>(null);

  const load = async () => {
    try {
      const r = await fetch('/github/issues');
      const j = await r.json().catch(() => ({}));
      setRepo(String(j.repo || ''));
      setIssues(Array.isArray(j.issues) ? j.issues : []);
      setError(j.error ? String(j.error) : '');
    } catch {
      setError('Pano okunamadı.');
    }
  };

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 30000);
    return () => clearInterval(t);
  }, []);

  const toSwarm = (issue: Issue) => {
    const text = `GitHub sorunu #${issue.number}: ${issue.title}\n${issue.url}`;
    window.dispatchEvent(new CustomEvent('office-swarm-goal', { detail: text }));
    setNote(`#${issue.number} Swarm kutusuna yazıldı. Gönderilmedi.`);
    setArm(null);
  };

  const worktree = async (issue: Issue) => {
    setBusy(issue.number);
    setNote('');
    try {
      const r = await fetch('/github/worktree', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ number: issue.number }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || 'Kopya açılamadı.');
      setNote(j.existed ? `Kopya zaten duruyor: ${j.path}` : `Kopya açıldı: ${j.path}`);
    } catch (e: unknown) {
      setNote(e instanceof Error ? e.message : 'Kopya açılamadı.');
    } finally {
      setBusy(null);
    }
  };

  const pull = async (issue: Issue) => {
    if (arm !== issue.number) {
      setArm(issue.number);
      setNote(`#${issue.number} için GitHub'da gerçek birleştirme isteği açılacak. Bir kez daha bas.`);
      return;
    }
    setBusy(issue.number);
    try {
      const r = await fetch('/github/pr', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ number: issue.number, title: issue.title, confirm: true }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) throw new Error(j.error || 'İstek açılamadı.');
      setNote(j.url ? `İstek açıldı: ${j.url}` : 'İstek açıldı.');
      setArm(null);
    } catch (e: unknown) {
      setNote(e instanceof Error ? e.message : 'İstek açılamadı.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section title="Duvardaki işler" right={<button type="button" onClick={() => void load()} className="text-[11px] text-muted hover:text-ink">Yenile</button>}>
      <p className="mb-2 text-[11px] text-muted">{repo || 'Depo bekleniyor'} · Swarm kutusuna yazmak görev göndermez.</p>
      {error && <p className="mb-2 text-[12px] text-amber-300">{error}</p>}
      {!error && issues.length === 0 && <p className="text-[12px] text-muted">Açık sorun yok.</p>}
      <div className="flex flex-col gap-2">
        {issues.map((issue) => (
          <div key={issue.number} className="rounded-lg bg-black/25 px-2 py-2">
            <a href={issue.url} target="_blank" rel="noreferrer" className="block text-[12px] font-semibold text-ink hover:underline">#{issue.number} {issue.title}</a>
            <div className="mt-1.5 flex flex-wrap gap-1">
              <Btn onClick={() => toSwarm(issue)}>Swarm'a yaz</Btn>
              <Btn onClick={() => void worktree(issue)} disabled={busy === issue.number}>Kopya aç</Btn>
              <Btn onClick={() => void pull(issue)} disabled={busy === issue.number}>{arm === issue.number ? 'İsteği aç' : 'İstek hazırla'}</Btn>
            </div>
          </div>
        ))}
      </div>
      {note && <p className="mt-2 text-[12px] text-muted">{note}</p>}
    </Section>
  );
}
