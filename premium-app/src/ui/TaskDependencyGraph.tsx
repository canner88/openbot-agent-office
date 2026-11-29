import { useOffice } from '../store/useOffice';

export function TaskDependencyGraph() {
  const s = useOffice();
  const tasks = Object.values(s.tasks);

  if (tasks.length === 0) return <p className="text-[12px] text-muted">Görev yok.</p>;

  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[12px] text-muted">Görev bağımlılıkları. Oklar bağımlılık yönünü gösterir.</p>
      {tasks.map((t) => (
        <div key={t.id} className="flex items-center gap-2 text-[11.5px]">
          <span className="font-semibold truncate flex-1">{t.title}</span>
          {t.dependsOn.length > 0 && (
            <span className="text-muted">
              ← {t.dependsOn.map((d) => s.tasks[d]?.title ?? d).join(', ')}
            </span>
          )}
          {t.collaborators && t.collaborators.length > 0 && (
            <span className="text-emerald-300">🤝 {t.collaborators.map((c) => s.agents[c]?.name ?? c).join(', ')}</span>
          )}
        </div>
      ))}
    </div>
  );
}