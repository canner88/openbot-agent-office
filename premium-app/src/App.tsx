import { Suspense, lazy, useEffect } from 'react';
import { AnimatePresence } from 'motion/react';

const OfficeScene = lazy(() => import('./scene/OfficeScene').then((m) => ({ default: m.OfficeScene })));
import { RENDER } from './scene/RenderController';
import { useOffice } from './store/useOffice';
import { TopBar } from './ui/TopBar';
import { Dashboard } from './ui/Dashboard';
import { CommsPanel } from './ui/CommsPanel';
import { AgentPanel } from './ui/AgentPanel';
import { ChatWindow } from './ui/ChatWindow';
import { AssignModal, ManagerModal, MeetingModal, WhiteboardModal } from './ui/Modals';
import { LifeHud, PauseMenu } from './ui/LifeHud';
import { VoiceCommand } from './ui/VoiceCommand';
import { ScreenshotCapture } from './ui/ScreenshotCapture';
import { AudioAlerts } from './ui/AudioAlerts';
import { KeyboardShortcuts } from './ui/KeyboardShortcuts';
import { ThemeToggle } from './ui/ThemeToggle';
import { OfficeStatsWidget } from './ui/OfficeStatsWidget';
import { WaitBanner } from './ui/WaitBanner';

export default function App() {
  const mode = useOffice((s) => s.mode);
  const selectedId = useOffice((s) => s.selectedId);
  const chatWith = useOffice((s) => s.chatWith);
  const modal = useOffice((s) => s.modal);
  const menuOpen = useOffice((s) => s.menuOpen);
  const dashboardOpen = useOffice((s) => s.dashboardOpen);
  const shot = useOffice((s) => s.shot);

  // While a camera shot plays (for recording), hide every overlay and the 3D labels; Esc stops it.
  useEffect(() => {
    const labels = document.getElementById('label-layer');
    if (labels) labels.style.visibility = shot && RENDER?.ui !== 'full' ? 'hidden' : '';
    if (!shot) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') useOffice.getState().playShot(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shot]);

  // Esc closes chat / modals in Overview Mode too (Virtual Life handles its own keys).
  useEffect(() => {
    if (mode !== 'overview') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const s = useOffice.getState();
      if (s.chatWith) s.openChat(null);
      else if (s.modal) s.openModal(null);
      else if (s.selectedId) s.select(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);

  // Render mode (video frames for ep7): just the 3D scene, or with ui=life the walk-in HUD and chat as well.
  // ui=full: the whole interface stays on screen while shots play (for recording the live panels)
  if (RENDER && RENDER.ui !== 'full') {
    if (RENDER.ui !== 'life') return <Suspense fallback={null}><OfficeScene /></Suspense>;
    return (
      <div className="relative h-full w-full">
        <div className="absolute inset-0"><Suspense fallback={null}><OfficeScene /></Suspense></div>
        {mode === 'life' && <LifeHud />}
        {mode === 'life' && <VoiceCommand />}
        <KeyboardShortcuts />
        <OfficeStatsWidget />
        <div className="pointer-events-none fixed bottom-20 left-1/2 z-30 -translate-x-1/2">
          <AnimatePresence>{chatWith && <ChatWindow key={chatWith} id={chatWith} />}</AnimatePresence>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      <div className="absolute inset-0">
        <Suspense fallback={null}><OfficeScene /></Suspense>
      </div>

      <div className={`pointer-events-none absolute inset-0 z-10 flex flex-col ${shot && RENDER?.ui !== 'full' ? 'invisible' : ''}`}>
        <TopBar />
        <WaitBanner />
        <div className="pointer-events-auto fixed right-4 top-4 z-50 flex items-center gap-1.5 rounded-xl border border-line bg-panel/80 p-1.5 backdrop-blur">
          <ThemeToggle />
          <ScreenshotCapture />
          <AudioAlerts />
        </div>
        <div className="flex min-h-0 flex-1 items-start gap-3 px-4 pb-4 pt-2">
          {dashboardOpen && <Dashboard />}
          <div className="flex-1" />
          <div className="pointer-events-auto flex min-h-0 w-[340px] flex-col gap-2">
            <AnimatePresence mode="wait">
              {selectedId ? <AgentPanel key={selectedId} id={selectedId} /> : null}
            </AnimatePresence>
            {!selectedId && mode === 'overview' && <CommsPanel />}
          </div>
        </div>
      </div>

      {mode === 'life' && <LifeHud />}
      {mode === 'life' && <VoiceCommand />}
      <KeyboardShortcuts />
      <OfficeStatsWidget />

      <div className="pointer-events-none fixed bottom-20 left-1/2 z-30 -translate-x-1/2">
        <AnimatePresence>{chatWith && <ChatWindow key={chatWith} id={chatWith} />}</AnimatePresence>
      </div>

      <AnimatePresence>
        {modal === 'whiteboard' && <WhiteboardModal key="wb" />}
        {modal === 'meeting' && <MeetingModal key="mt" />}
        {modal === 'assign' && <AssignModal key="as" />}
        {modal === 'manager' && <ManagerModal key="mg" />}
        {menuOpen && mode === 'life' && !chatWith && !modal && <PauseMenu key="pm" />}
      </AnimatePresence>
    </div>
  );
}
