import { useState } from 'react';
import { useOffice } from '../store/useOffice';

interface VoiceProfile {
  agentId: string;
  voiceName: string;
  rate: number;
  pitch: number;
}

const STORAGE_KEY = 'agent-office.voiceProfiles';

function loadProfiles(): Record<string, VoiceProfile> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return {};
}

function saveProfiles(profiles: Record<string, VoiceProfile>) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles)); } catch { /* ignore */ }
}

export function VoiceProfiles() {
  const s = useOffice();
  const agents = Object.keys(s.agents).filter((id) => !s.agents[id].vacant);
  const [profiles, setProfiles] = useState<Record<string, VoiceProfile>>(loadProfiles);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  // Load voices
  useState(() => {
    const loadVoices = () => {
      const v = speechSynthesis.getVoices();
      if (v.length > 0) setVoices(v);
    };
    loadVoices();
    speechSynthesis.onvoiceschanged = loadVoices;
  });

  const updateProfile = (agentId: string, field: string, value: any) => {
    const next = { ...profiles, [agentId]: { ...profiles[agentId], agentId, voiceName: profiles[agentId]?.voiceName ?? '', rate: profiles[agentId]?.rate ?? 1, pitch: profiles[agentId]?.pitch ?? 1, [field]: value } };
    setProfiles(next);
    saveProfiles(next);
  };

  const testVoice = (agentId: string) => {
    const profile = profiles[agentId];
    if (!profile) return;
    const u = new SpeechSynthesisUtterance(`Merhaba, ben ${s.agents[agentId]?.name ?? agentId}.`);
    const voice = voices.find((v) => v.name === profile.voiceName);
    if (voice) u.voice = voice;
    u.rate = profile.rate;
    u.pitch = profile.pitch;
    speechSynthesis.speak(u);
  };

  const trVoices = voices.filter((v) => v.lang.startsWith('tr') || v.lang.startsWith('en'));

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Her ajan için farklı TTS sesi ayarlayın.</p>
      {agents.map((id) => {
        const profile = profiles[id] ?? { agentId: id, voiceName: '', rate: 1, pitch: 1 };
        return (
          <div key={id} className="rounded-lg bg-white/5 px-3 py-2">
            <div className="flex items-center gap-2 mb-1.5">
              <span className="text-[12px] font-semibold">{s.agents[id].name}</span>
            </div>
            <div className="flex flex-col gap-1.5">
              <select value={profile.voiceName} onChange={(e) => updateProfile(id, 'voiceName', e.target.value)} className="rounded-lg border border-line bg-black/30 px-2 py-1 text-[11px] outline-none">
                <option value="">Varsayılan ses</option>
                {trVoices.map((v) => <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>)}
              </select>
              <div className="flex items-center gap-2">
                <label className="text-[10px] text-muted w-12">Hız:</label>
                <input type="range" min={0.5} max={2} step={0.1} value={profile.rate} onChange={(e) => updateProfile(id, 'rate', Number(e.target.value))} className="flex-1" />
                <span className="text-[10px] w-8">{profile.rate.toFixed(1)}</span>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-[10px] text-muted w-12">Ton:</label>
                <input type="range" min={0.5} max={2} step={0.1} value={profile.pitch} onChange={(e) => updateProfile(id, 'pitch', Number(e.target.value))} className="flex-1" />
                <span className="text-[10px] w-8">{profile.pitch.toFixed(1)}</span>
                <button onClick={() => testVoice(id)} className="rounded bg-white/10 px-2 py-0.5 text-[10px] hover:bg-white/20">Test</button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}