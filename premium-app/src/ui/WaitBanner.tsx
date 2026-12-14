import { useOffice } from '../store/useOffice';
import { AGENT_IDS } from '../core/types';

export function WaitBanner() {
  const agents = useOffice((s) => s.agents);
  const select = useOffice((s) => s.select);
  const waiting = AGENT_IDS.filter((id) => agents[id] && !agents[id].vacant && agents[id].status === 'waiting');
  if (!waiting.length) return null;
  const first = agents[waiting[0]];
  return (
    <button
      type="button"
      onClick={() => select(waiting[0])}
      className="pointer-events-auto fixed left-1/2 top-16 z-40 flex max-w-xl -translate-x-1/2 items-center gap-3 rounded-xl border border-red-400/50 bg-red-950/90 px-4 py-2 text-left text-red-50 shadow-lg"
    >
      <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-red-400" />
      <span>
        <span className="block text-[13px] font-bold">{first.name} seni bekliyor{waiting.length > 1 ? ` · ${waiting.length} ajan` : ''}</span>
        <span className="block text-[12px] text-red-100/80">{first.notice || 'Onay veya cevap bekliyor.'} N ile sıradakine git.</span>
      </span>
    </button>
  );
}
