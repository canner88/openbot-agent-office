import { useState, useEffect, useRef } from 'react';
import { useOffice } from '../store/useOffice';

export function AudioAlerts() {
  const [enabled, setEnabled] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const agents = useOffice((s) => s.agents);
  const prevRef = useRef<Record<string, string>>({});

  const beep = (freq: number, dur: number) => {
    if (!ctxRef.current) return;
    const ctx = ctxRef.current;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    osc.type = 'sine';
    gain.gain.value = 0.15;
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  };

  useEffect(() => {
    if (!enabled) return;
    const ctx = new AudioContext();
    ctxRef.current = ctx;
    return () => { ctx.close(); ctxRef.current = null; };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !ctxRef.current) return;
    for (const [key, s] of Object.entries(agents)) {
      const prev = prevRef.current[key];
      if (prev && prev !== s.status) {
        if (s.status === 'error') beep(220, 0.2);
        else if (s.status === 'completed' && prev === 'working') beep(523, 0.1);
      }
      prevRef.current[key] = s.status;
    }
  }, [agents, enabled]);

  return (
    <button onClick={() => setEnabled(!enabled)} className={`px-3 py-1.5 rounded-lg text-sm ${enabled ? 'bg-green-500/20 text-green-400' : 'bg-white/10 text-white/60'}`}>
      {enabled ? '?? Sesli' : '?? Sessiz'}
    </button>
  );
}