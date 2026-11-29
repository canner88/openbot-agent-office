// Lightweight WebAudio notification chimes (no external audio assets needed).
let ctx: AudioContext | null = null;

function ac(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) ctx = new Ctor();
  }
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

export function playTone(kind: 'done' | 'error' | 'msg') {
  const c = ac();
  if (!c) return;
  const now = c.currentTime;
  const play = (freq: number, start: number, dur: number, type: OscillatorType, vol: number) => {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + start);
    gain.gain.setValueAtTime(0.001, now + start);
    gain.gain.exponentialRampToValueAtTime(vol, now + start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now + start);
    osc.stop(now + start + dur + 0.02);
  };
  if (kind === 'done') {
    play(523.25, 0, 0.14, 'sine', 0.06);
    play(659.25, 0.09, 0.22, 'sine', 0.06);
  } else if (kind === 'error') {
    play(220, 0, 0.12, 'triangle', 0.07);
    play(185, 0.14, 0.18, 'triangle', 0.07);
  } else {
    play(587.33, 0, 0.08, 'sine', 0.035);
  }
}
