import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { FONT, fitText } from './canvasTexture';

type Issue = { number: number; title: string };

export function IssueWall() {
  const [issues, setIssues] = useState<Issue[]>([]);
  const [repo, setRepo] = useState('');
  const { canvas, texture } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 512;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return { canvas, texture };
  }, []);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const r = await fetch('/github/issues');
        const j = await r.json().catch(() => ({}));
        if (stop) return;
        setRepo(String(j.repo || ''));
        setIssues(Array.isArray(j.issues) ? j.issues.slice(0, 8) : []);
      } catch { /* the panel shows the error */ }
    };
    void load();
    const t = setInterval(() => void load(), 30000);
    return () => { stop = true; clearInterval(t); };
  }, []);

  useEffect(() => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#6b3a22';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#f8f1e3';
    ctx.fillRect(18, 18, w - 36, h - 36);
    ctx.fillStyle = '#3f2a1d';
    ctx.font = `700 28px ${FONT}`;
    ctx.fillText('Açık işler', 40, 64);
    ctx.font = `500 16px ${FONT}`;
    ctx.fillStyle = '#7c5a45';
    ctx.fillText(fitText(ctx, repo || 'GitHub', w - 80), 40, 92);
    ctx.font = `600 20px ${FONT}`;
    ctx.fillStyle = '#1f2937';
    const rows = issues.length ? issues : [{ number: 0, title: 'Açık sorun yok' }];
    rows.forEach((issue, i) => {
      const label = issue.number ? `#${issue.number}  ${issue.title}` : issue.title;
      ctx.fillText(fitText(ctx, label, w - 90), 40, 150 + i * 40);
    });
    texture.needsUpdate = true;
  }, [canvas, issues, repo, texture]);

  return (
    <mesh position={[-15, 1.65, 14.62]} rotation={[0, Math.PI, 0]}>
      <planeGeometry args={[2.4, 1.6]} />
      <meshBasicMaterial map={texture} toneMapped={false} />
    </mesh>
  );
}
