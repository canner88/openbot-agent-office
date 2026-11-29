import { useOffice } from '../store/useOffice';

const PATHS = [
  { id: 'orbit', name: 'Orbit', desc: 'Ofisin etrafında döner' },
  { id: 'flyover', name: 'Flyover', desc: 'Üstten geçiş' },
  { id: 'walkthrough', name: 'Walkthrough', desc: 'İçeriden geçiş' },
  { id: 'zoomin', name: 'Zoom In', desc: 'Yakınlaştırma' },
];

export function CameraPaths() {
  const s = useOffice();
  const play = (id: string) => s.playShot(id === 'orbit' ? 'Night orbit around the building' : id === 'flyover' ? 'Fly over the office' : id === 'walkthrough' ? 'Walk through a door (eye level)' : 'Down into the workspace');

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Önceden tanımlanmış sinematik kamera hareketleri.</p>
      <div className="grid grid-cols-2 gap-1.5">
        {PATHS.map((p) => (
          <button key={p.id} onClick={() => play(p.id)} className="rounded-lg bg-white/5 px-3 py-2 text-left hover:bg-white/10 transition">
            <div className="text-[12px] font-semibold">{p.name}</div>
            <div className="text-[10px] text-muted">{p.desc}</div>
          </button>
        ))}
      </div>
    </div>
  );
}