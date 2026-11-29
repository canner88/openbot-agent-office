import { useOffice } from '../store/useOffice';

export function AgentTimeline() {
  const s = useOffice();
  const logs = s.logs;

  if (logs.length === 0) return <p className="text-[12px] text-muted">Henüz aktivite yok.</p>;

  // Group logs by hour
  const hours = new Map<number, number>();
  for (const l of logs) {
    const h = new Date(l.ts).getHours();
    hours.set(h, (hours.get(h) ?? 0) + 1);
  }
  const maxCount = Math.max(...hours.values(), 1);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Saatlik aktivite dağılımı.</p>
      <div className="flex items-end gap-1 h-24">
        {Array.from({ length: 24 }, (_, h) => {
          const count = hours.get(h) ?? 0;
          const height = (count / maxCount) * 100;
          return (
            <div key={h} className="flex-1 flex flex-col items-center gap-0.5">
              <div className="w-full rounded-t bg-accent/60" style={{ height: `${height}%`, minHeight: count > 0 ? 2 : 0 }} title={`${h}:00 - ${count} aktivite`} />
              {h % 4 === 0 && <span className="text-[8px] text-muted">{h}</span>}
            </div>
          );
        })}
      </div>
      <div className="text-[10px] text-muted text-center">Toplam {logs.length} aktivite kaydı</div>
    </div>
  );
}