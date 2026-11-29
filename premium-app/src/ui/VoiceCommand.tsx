import { useState, useRef, useCallback } from 'react';
import { useOffice } from '../store/useOffice';
import { agentBodies, player } from '../world/runtime';
import { AGENT_IDS } from '../core/types';

function getNearestAgent(): string | null {
  let nearest: string | null = null;
  let minDist = Infinity;
  for (const id of AGENT_IDS) {
    const b = agentBodies[id];
    if (!b || b.x > 1e3) continue;
    const d = Math.hypot(player.x - b.x, player.z - b.z);
    if (d < minDist && d < 4) {
      minDist = d;
      nearest = id;
    }
  }
  return nearest;
}

export function VoiceCommand() {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<any>(null);
  const ask = useOffice((s) => s.ask);
  const openChat = useOffice((s) => s.openChat);

  const startListening = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setError('Bu tarayıcı ses tanımayı desteklemiyor.');
      return;
    }
    setError(null);
    setTranscript('');
    const rec = new SR();
    rec.lang = 'tr-TR';
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e: any) => {
      let text = '';
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      setTranscript(text);
      if (e.results[e.results.length - 1].isFinal) {
        const agentId = getNearestAgent();
        if (agentId && text.trim()) {
          ask(agentId, text.trim());
          openChat(agentId);
        }
        setListening(false);
      }
    };
    rec.onerror = (e: any) => {
      setError(e.error === 'not-allowed' ? 'Mikrofon izni reddedildi.' : `Ses hatası: ${e.error}`);
      setListening(false);
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  }, [ask, openChat]);

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    setListening(false);
  }, []);

  return (
    <div className="pointer-events-auto fixed bottom-20 right-4 z-30 flex flex-col items-end gap-2">
      {transcript && (
        <div className="max-w-[280px] rounded-xl bg-slate-950/85 px-3 py-2 text-[13px] text-white shadow-lg">
          {transcript}
        </div>
      )}
      {error && (
        <div className="max-w-[280px] rounded-xl bg-red-900/85 px-3 py-2 text-[12px] text-red-200 shadow-lg">
          {error}
        </div>
      )}
      <button
        onClick={listening ? stopListening : startListening}
        className={`flex h-12 w-12 items-center justify-center rounded-full shadow-lg transition ${listening ? 'animate-pulse bg-red-500 text-white' : 'bg-accent text-slate-950 hover:brightness-110'}`}
        title={listening ? 'Dinlemeyi durdur' : 'Sesli komut ver'}
      >
        {listening ? '⏹' : '🎤'}
      </button>
    </div>
  );
}