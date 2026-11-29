import { useState } from 'react';

interface AgentTemplate {
  id: string;
  name: string;
  role: string;
  color: string;
  bio: string;
  category: string;
}

const TEMPLATES: AgentTemplate[] = [
  { id: 'ml-engineer', name: 'ML Engineer', role: 'Machine Learning', color: '#a78bfa', bio: 'Trains and deploys ML models', category: 'AI' },
  { id: 'data-scientist', name: 'Data Scientist', role: 'Data Analysis', color: '#38bdf8', bio: 'Analyzes data and builds insights', category: 'AI' },
  { id: 'security-auditor', name: 'Security Auditor', role: 'Security', color: '#ef4444', bio: 'Audits code for vulnerabilities', category: 'Security' },
  { id: 'tech-writer', name: 'Tech Writer', role: 'Documentation', color: '#fbbf24', bio: 'Writes technical documentation', category: 'Docs' },
  { id: 'ux-researcher', name: 'UX Researcher', role: 'UX Research', color: '#22c55e', bio: 'Conducts user research and testing', category: 'Design' },
  { id: 'devops-engineer', name: 'DevOps Engineer', role: 'Infrastructure', color: '#fb923c', bio: 'Manages CI/CD and infrastructure', category: 'DevOps' },
  { id: 'product-manager', name: 'Product Manager', role: 'Product', color: '#f472b6', bio: 'Defines product requirements', category: 'Product' },
  { id: 'qa-lead', name: 'QA Lead', role: 'Quality Assurance', color: '#14b8a6', bio: 'Leads testing and quality', category: 'QA' },
];

const STORAGE_KEY = 'agent-office.marketplace.installed';

export function AgentMarketplace() {
  const [installed, setInstalled] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch { return []; }
  });
  const [filter, setFilter] = useState('all');
  const [status, setStatus] = useState<string | null>(null);

  const categories = ['all', ...Array.from(new Set(TEMPLATES.map((t) => t.category)))];

  const install = (template: AgentTemplate) => {
    if (installed.includes(template.id)) return;
    const next = [...installed, template.id];
    setInstalled(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setStatus(`${template.name} kuruldu ✓`);
    setTimeout(() => setStatus(null), 3000);
  };

  const filtered = filter === 'all' ? TEMPLATES : TEMPLATES.filter((t) => t.category === filter);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Hazır ajan şablonları. Kurulan şablonlar ofis yapılandırmasında kullanılabilir.</p>
      <div className="flex gap-1 flex-wrap">
        {categories.map((c) => (
          <button key={c} onClick={() => setFilter(c)} className={`rounded-md px-2 py-1 text-[11px] ${filter === c ? 'bg-accent text-slate-950' : 'bg-white/5 text-muted hover:bg-white/10'}`}>
            {c === 'all' ? 'Tümü' : c}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        {filtered.map((t) => (
          <div key={t.id} className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2">
            <span className="h-3 w-3 rounded-full" style={{ background: t.color }} />
            <div className="flex-1 min-w-0">
              <div className="text-[12px] font-semibold">{t.name}</div>
              <div className="text-[10.5px] text-muted truncate">{t.bio}</div>
            </div>
            <button
              onClick={() => install(t)}
              disabled={installed.includes(t.id)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${installed.includes(t.id) ? 'bg-emerald-400/15 text-emerald-300' : 'bg-accent text-slate-950 hover:brightness-110'}`}
            >
              {installed.includes(t.id) ? 'Kurulu' : 'Kur'}
            </button>
          </div>
        ))}
      </div>
      {status && <p className="text-[11px] text-emerald-300">{status}</p>}
      <p className="text-[10.5px] text-muted">{installed.length} şablon kurulu</p>
    </div>
  );
}