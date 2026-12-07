import { useState, useEffect } from 'react';

export function ThemeToggle() {
  const [dark, setDark] = useState(() => localStorage.getItem('theme') !== 'light');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('theme', dark ? 'dark' : 'light');
  }, [dark]);

  return (
    <button onClick={() => setDark(!dark)} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-sm">
      {dark ? '🌙 Dark' : '☀️ Light'}
    </button>
  );
}