import { useState } from 'react';

export function TaskReminders() {
  const [reminders, setReminders] = useState<{ id: string; text: string; time: string }[]>(() => {
    const saved = localStorage.getItem('task-reminders');
    return saved ? JSON.parse(saved) : [];
  });
  const [text, setText] = useState('');
  const [time, setTime] = useState('09:00');

  const add = () => {
    if (!text.trim()) return;
    const r = { id: Date.now().toString(), text, time };
    const updated = [...reminders, r];
    setReminders(updated);
    localStorage.setItem('task-reminders', JSON.stringify(updated));
    setText('');
  };

  const remove = (id: string) => {
    const updated = reminders.filter((r) => r.id !== id);
    setReminders(updated);
    localStorage.setItem('task-reminders', JSON.stringify(updated));
  };

  return (
    <div className="rounded-xl bg-white/5 p-3">
      <h3 className="text-sm font-semibold mb-2">Gorev Hatirlaticilari</h3>
      <div className="flex gap-2 mb-2">
        <input placeholder="Hatirlatma" value={text} onChange={(e) => setText(e.target.value)} className="flex-1 bg-white/10 rounded px-2 py-1 text-xs" />
        <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="bg-white/10 rounded px-2 py-1 text-xs" />
        <button onClick={add} className="px-2 py-1 rounded bg-blue-500/30 text-xs">Ekle</button>
      </div>
      <div className="flex flex-col gap-1">
        {reminders.map((r) => (
          <div key={r.id} className="text-[10px] flex justify-between items-center">
            <span>{r.time} - {r.text}</span>
            <button onClick={() => remove(r.id)} className="text-red-400 text-xs">x</button>
          </div>
        ))}
        {reminders.length === 0 && <div className="text-[10px] text-white/40">Hatirlatici yok</div>}
      </div>
    </div>
  );
}