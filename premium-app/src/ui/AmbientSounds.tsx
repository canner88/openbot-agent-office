import { useState, useRef, useEffect } from 'react';

export function AmbientSounds() {
  const [enabled, setEnabled] = useState(false);
  const [volume, setVolume] = useState(0.3);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);

  useEffect(() => {
    if (!enabled) {
      if (audioCtxRef.current) {
        audioCtxRef.current.close();
        audioCtxRef.current = null;
      }
      return;
    }

    const ctx = new AudioContext();
    audioCtxRef.current = ctx;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    gain.connect(ctx.destination);
    gainRef.current = gain;

    // Create ambient drone
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.value = 60;
    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.value = 90;
    const osc3 = ctx.createOscillator();
    osc3.type = 'triangle';
    osc3.frequency.value = 120;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 400;

    osc1.connect(filter);
    osc2.connect(filter);
    osc3.connect(filter);
    filter.connect(gain);

    osc1.start();
    osc2.start();
    osc3.start();

    return () => {
      osc1.stop();
      osc2.stop();
      osc3.stop();
      ctx.close();
    };
  }, [enabled]);

  useEffect(() => {
    if (gainRef.current) {
      gainRef.current.gain.value = volume;
    }
  }, [volume]);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Ofis ortam sesleri. Arka plan drone sesi.</p>
      <div className="flex items-center gap-3">
        <button
          onClick={() => setEnabled(!enabled)}
          className={`rounded-lg px-3 py-1.5 text-[12px] font-semibold ${enabled ? 'bg-accent text-slate-950' : 'bg-white/6 hover:bg-white/12'}`}
        >
          {enabled ? '🔊 Açık' : '🔇 Kapalı'}
        </button>
        {enabled && (
          <div className="flex items-center gap-2 flex-1">
            <label className="text-[10px] text-muted">Ses:</label>
            <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} className="flex-1" />
            <span className="text-[10px] w-8">{Math.round(volume * 100)}%</span>
          </div>
        )}
      </div>
    </div>
  );
}