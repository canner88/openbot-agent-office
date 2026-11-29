import { useState } from 'react';

const ROOMS = ['Genel', 'Çalışma', 'Toplantı', 'Müdür', 'Dinlenme', 'Mutfak', 'Siber'];

export function OfficeMapEditor() {
  const [layout, setLayout] = useState<Record<string, { x: number; z: number }>>(() => {
    try {
      const raw = localStorage.getItem('agent-office.layout');
      if (raw) return JSON.parse(raw);
    } catch { /* ignore */ }
    return {};
  });

  const [editMode, setEditMode] = useState(false);

  const saveLayout = () => {
    localStorage.setItem('agent-office.layout', JSON.stringify(layout));
  };

  const updateRoom = (room: string, x: number, z: number) => {
    const next = { ...layout, [room]: { x, z } };
    setLayout(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-muted">Ofis odalarının konumlarını özelleştirin.</p>
      <div className="flex items-center gap-2">
        <button onClick={() => setEditMode(!editMode)} className={`rounded-lg px-3 py-1.5 text-[12px] font-semibold ${editMode ? 'bg-accent text-slate-950' : 'bg-white/6 hover:bg-white/12'}`}>
          {editMode ? 'Düzenleme Modu: Açık' : 'Düzenleme Modu: Kapalı'}
        </button>
        <button onClick={saveLayout} className="rounded-lg bg-white/6 px-3 py-1.5 text-[12px] font-semibold hover:bg-white/12">
          Kaydet
        </button>
      </div>
      <div className="flex flex-col gap-1.5">
        {ROOMS.map((room) => {
          const pos = layout[room] ?? { x: 0, z: 0 };
          return (
            <div key={room} className="flex items-center gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-[12px]">
              <span className="font-semibold w-20">{room}</span>
              {editMode ? (
                <>
                  <label className="text-[10px] text-muted">X:</label>
                  <input type="number" value={pos.x} onChange={(e) => updateRoom(room, Number(e.target.value), pos.z)} className="w-16 rounded border border-line bg-black/30 px-1.5 py-0.5 text-[11px] outline-none" />
                  <label className="text-[10px] text-muted">Z:</label>
                  <input type="number" value={pos.z} onChange={(e) => updateRoom(room, pos.x, Number(e.target.value))} className="w-16 rounded border border-line bg-black/30 px-1.5 py-0.5 text-[11px] outline-none" />
                </>
              ) : (
                <span className="text-[10.5px] text-muted">({pos.x}, {pos.z})</span>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-[10.5px] text-muted">
        Not: Tam 3D drag-and-drop editör için daha gelişmiş bir arayüz gereklidir. Bu panel temel konum düzenlemesi sağlar.
      </p>
    </div>
  );
}