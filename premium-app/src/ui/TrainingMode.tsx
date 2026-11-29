import { useState } from 'react';
import { useOffice } from '../store/useOffice';

export function TrainingMode() {
  const s = useOffice();
  const [scenario, setScenario] = useState('basic');
  const [running, setRunning] = useState(false);

  const scenarios = [
    { id: 'basic', name: 'Temel Görev', desc: 'Ajanlara basit görevler ver ve sonuçları gözlemle' },
    { id: 'error', name: 'Hata Senaryosu', desc: 'Hata durumlarını ve retry mekanizmasını test et' },
    { id: 'collab', name: 'İşbirliği', desc: 'İki ajanın aynı görev üzerinde çalışmasını test et' },
    { id: 'load', name: 'Yük Testi', desc: 'Tüm ajanlara aynı anda görev ver' },
  ];

  const startTraining = () => {
    setRunning(true);
    // Simulate training by assigning tasks
    const agents = Object.keys(s.agents).filter((id) => !s.agents[id].vacant);
    if (scenario === 'basic') {
      if (agents[0]) s.assignTask(agents[0], 'Eğitim: Temel görev testi');
    } else if (scenario === 'error') {
      if (agents[0]) s.assignTask(agents[0], 'Eğitim: Hata senaryosu testi');
    } else if (scenario === 'collab') {
      if (agents[0] && agents[1]) {
        s.assignTask(agents[0], 'Eğitim: İşbirliği görevi');
        setTimeout(() => s.assignTask(agents[1], 'Eğitim: İşbirliği görevi (devam)'), 1000);
      }
    } else if (scenario === 'load') {
      agents.forEach((a, i) => {
        setTimeout(() => s.assignTask(a, `Eğitim: Yük testi ${i + 1}`), i * 500);
      });
    }
    setTimeout(() => setRunning(false), 3000);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Ajanları test etmek için bir senaryo seçin. Bu mod simülasyon verileri kullanır.</p>
      <div className="flex flex-col gap-1.5">
        {scenarios.map((sc) => (
          <button
            key={sc.id}
            onClick={() => setScenario(sc.id)}
            className={`rounded-lg border px-3 py-2 text-left text-[12px] transition ${scenario === sc.id ? 'border-accent bg-accent/15' : 'border-line hover:bg-white/6'}`}
          >
            <div className="font-semibold">{sc.name}</div>
            <div className="text-[10.5px] text-muted">{sc.desc}</div>
          </button>
        ))}
      </div>
      <button
        onClick={startTraining}
        disabled={running}
        className="rounded-lg bg-accent px-3 py-2 text-[13px] font-bold text-slate-950 disabled:opacity-40"
      >
        {running ? '⏳ Çalışıyor...' : '▶ Eğitimi Başlat'}
      </button>
    </div>
  );
}