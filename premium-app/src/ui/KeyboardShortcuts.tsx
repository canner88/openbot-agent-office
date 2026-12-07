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
        default:
          break;
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [setMode, select]);

  return null;
}