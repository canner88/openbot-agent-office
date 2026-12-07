export function ScreenshotCapture() {
  const capture = () => {
    const canvas = document.querySelector('canvas');
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = 'agent-office-' + new Date().toISOString().slice(0, 19).replace(/:/g, '-') + '.png';
    link.href = (canvas as HTMLCanvasElement).toDataURL('image/png');
    link.click();
  };
  return (
    <button onClick={capture} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-sm">
      Screenshot
    </button>
  );
}