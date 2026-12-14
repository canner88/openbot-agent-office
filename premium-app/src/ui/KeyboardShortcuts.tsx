import { useEffect } from 'react';
import { useOffice } from '../store/useOffice';

export function KeyboardShortcuts() {
  const setMode = useOffice((s) => s.setMode);
  const select = useOffice((s) => s.select);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;
      switch (e.key.toLowerCase()) {
        case 'escape':
          select(null);
          break;
        case 'v':
          setMode('overview');
          break;
        case 'l':
          setMode('life');
          break;
        case 'n': {
          const s = useOffice.getState();
          const ids = Object.values(s.agents).filter((a) => a.status === 'waiting' && !a.vacant).map((a) => a.id);
          if (!ids.length) break;
          const at = ids.indexOf(s.selectedId || '');
          s.select(ids[(at + 1) % ids.length]);
          break;
        }
        default:
          break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [setMode, select]);

  return null;
}