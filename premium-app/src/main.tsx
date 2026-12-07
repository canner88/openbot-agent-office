import { Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { useOffice } from './store/useOffice';

const DebugProps = lazy(() => import('./scene/DebugProps').then((m) => ({ default: m.DebugProps })));

// Dev-only handle for debugging and automated checks.
(window as unknown as { __office: typeof useOffice }).__office = useOffice; // for automated checks and capture

const debugProps = new URLSearchParams(location.search).get('debug') === 'props';

createRoot(document.getElementById('root')!).render(
  // No StrictMode: drei <Html> labels create their own React roots and StrictMode's
  // double mount makes them log harmless unmount warnings.
  debugProps ? <Suspense fallback={null}><DebugProps /></Suspense> : <App />,
);
