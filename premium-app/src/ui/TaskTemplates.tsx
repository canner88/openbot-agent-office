import { useState } from 'react';
import { useOffice } from '../store/useOffice';

interface TaskTemplate {
  id: string;
  name: string;
  title: string;
  category: string;
}

const STORAGE_KEY = 'agent-office.taskTemplates';
const DEFAULTS: TaskTemplate[] = [
  { id: 't1', name: 'Bug Fix', title: 'Fix: ', category: 'Dev' },
  { id: 't2', name: 'Feature', title: 'Implement: ', category: 'Dev' },
  { id: 't3', name: 'Review', title: 'Review: ', category: 'QA' },
  { id: 't4', name: 'Docs', title: 'Document: ', category: 'Docs' },
  { id: 't5', name: 'Test', title: 'Test: ', category: 'QA' },
];

function loadTemplates(): TaskTemplate[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return DEFAULTS;
}

function saveTemplates(t: TaskTemplate[]) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(t)); } catch { /* ignore */ }
}

export function TaskTemplates() {
  const s = useOffice();
  const [templates, setTemplates] = useState<TaskTemplate[]>(loadTemplates);
  const [newName, setNewName] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [selectedAgent, setSelectedAgent] = useState('');

  const agents = Object.keys(s.agents).filter((id) => !s.agents[id].vacant);

  const addTemplate = () => {
    if (!newName.trim() || !newTitle.trim()) return;
    const t: TaskTemplate = { id: `tpl-${Date.now()}`, name: newName.trim(), title: newTitle.trim(), category: 'Custom' };
    const next = [...templates, t];
    setTemplates(next);
    saveTemplates(next);
    setNewName('');
    setNewTitle('');
  };

  const removeTemplate = (id: string) => {
    const next = templates.filter((t) => t.id !== id);
    setTemplates(next);
    saveTemplates(next);
  };

  const useTemplate = (t: TaskTemplate) => {
    if (!selectedAgent) return;
    s.assignTask(selectedAgent, t.title);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Sık kullanılan görev tiplerini şablon olarak kaydedin.</p>
      {templates.length > 0 && (
        <div className="flex flex-col gap-1">
          {templates.map((t) => (
            <div key={t.id} className="flex items-center gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-[12px]">
              <span className="font-semibold flex-1">{t.name}</span>
              <span className="text-[10px] text-muted">{t.title}</span>
              <button onClick={() => useTemplate(t)} disabled={!selectedAgent} className="rounded bg-accent/20 px-2 py-0.5 text-[10px] text-accent hover:bg-accent/30 disabled:opacity-40">
                Kullan
              </button>
              <button onClick={() => removeTemplate(t.id)} className="text-red-300 text-[11px]">✕</button>
            </div>
          ))}
        </div>
      )}
      <select value={selectedAgent} onChange={(e) => setSelectedAgent(e.target.value)} className="rounded-lg border border-line bg-black/30 px-2 py-1.5 text-[12px] outline-none">
        <option value="">Ajan seçin...</option>
        {agents.map((a) => <option key={a} value={a}>{s.agents[a].name}</option>)}
      </select>
      <div className="flex gap-2">
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Şablon adı" className="flex-1 rounded-lg border border-line bg-black/30 px-3 py-1.5 text-[12px] outline-none focus:border-accent/60" />
        <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Görev başlığı" className="flex-1 rounded-lg border border-line bg-black/30 px-3 py-1.5 text-[12px] outline-none focus:border-accent/60" />
      </div>
      <button onClick={addTemplate} disabled={!newName.trim() || !newTitle.trim()} className="rounded-lg bg-accent px-3 py-1.5 text-[12px] font-bold text-slate-950 disabled:opacity-40">
        + Şablon Ekle
      </button>
    </div>
  );
}