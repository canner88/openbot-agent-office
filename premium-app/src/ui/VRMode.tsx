import { useState } from 'react';

export function VRMode() {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [active, setActive] = useState(false);

  useState(() => {
    if ('xr' in navigator) {
      (navigator as any).xr.isSessionSupported('immersive-vr').then((s: boolean) => setSupported(s));
    } else {
      setSupported(false);
    }
  });

  const enterVR = async () => {
    if (!supported) return;
    try {
      const session = await (navigator as any).xr.requestSession('immersive-vr');
      setActive(true);
      session.addEventListener('end', () => setActive(false));
    } catch {
      setSupported(false);
    }
  };

  if (supported === false) return null;

  return (
    <button
      onClick={enterVR}
      disabled={active}
      className="rounded-lg bg-white/6 px-3 py-1.5 text-[12px] font-semibold hover:bg-white/12 disabled:opacity-40"
      title="VR modu"
    >
      {active ? '🥽 VR Aktif' : '🥽 VR'}
    </button>
  );
}