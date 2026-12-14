// Walks each agent to wherever the data source wants it, and animates the right pose.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { useOffice } from '../store/useOffice';
import { AGENT_IDS, type Agent, type AgentId } from '../core/types';
import { STATUS_COLOR, STATUS_LABEL } from '../core/agents';
import type { Pose } from './Avatar';
import { SyntyAvatar } from './SyntyAvatar';
import { COFFEE_SPOTS, LOUNGE_SPOTS, MEETING_SEATS, SOC_SPOTS, WHITEBOARD_SPOT, deskSeat, visitSpot, type Spot } from '../world/layout';
import { findPath, type P } from '../world/nav';
import { agentBodies, nearby, player } from '../world/runtime';
import { labelPortal } from './labels';
import { DEBUG_AO, debugWindow } from './debug';

import { SEAT_MODEL as MODELS, SEAT_PALETTE as PALETTES, SEAT_WEAR as WEAR } from '../core/plugin/team';

function clampSeat<T>(arr: T[], i: number): T {
  return arr[Math.max(0, Math.min(arr.length - 1, i))];
}

/**
 * Office section map (place -> exact spot/pose). All spots come from world/layout.ts (single source of truth).
 * - desk      : own workstation chair (seated, faces desk/monitor)
 * - meeting   : meeting room chairs around the table (seated, clamped)
 * - whiteboard: standing spot in front of whiteboard (standing)
 * - coffee    : kitchen/coffee standing spots (cycled by agent index)
 * - security  : SOC observation spots (standing, cycled)
 * - visit     : standing near another agent's desk (standing)
 */
function spotFor(a: Agent): { spot: Spot; seated: boolean } {
  const idx = Math.max(0, AGENT_IDS.indexOf(a.id));
  switch (a.place) {
    case 'meeting': {
      const seatIdx = Number.isFinite(a.seat as number) ? (a.seat as number) : idx;
      return { spot: clampSeat(MEETING_SEATS, seatIdx), seated: true };
    }
    case 'whiteboard':
      return { spot: WHITEBOARD_SPOT, seated: false };
    case 'coffee':
      return { spot: COFFEE_SPOTS[Math.abs(idx) % COFFEE_SPOTS.length], seated: false };
    case 'lounge':
      return { spot: LOUNGE_SPOTS[Math.abs(idx) % LOUNGE_SPOTS.length], seated: false };
    case 'security':
      return { spot: SOC_SPOTS[Math.abs(idx) % SOC_SPOTS.length], seated: false };
    case 'visit':
      return { spot: visitSpot(a.visiting ?? 'manager'), seated: false };
    case 'desk':
    default:
      return { spot: deskSeat(a.id), seated: true };
  }
}

const LABEL_STYLE = { pointerEvents: 'none' } as const;

const angleLerp = (a: number, b: number, k: number) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};

function AgentFigure({ id }: { id: AgentId }) {
  const agent = useOffice((s) => s.agents[id]);
  const selected = useOffice((s) => s.selectedId === id);
  const speed = useOffice((s) => s.speed);
  const select = useOffice((s) => s.select);
  const taskTitle = useOffice((s) => {
    const cur = s.agents[id]?.currentTaskId;
    return cur ? s.tasks[cur]?.title ?? '' : '';
  });
  const lastLine = useOffice((s) => {
    for (let i = s.messages.length - 1; i >= 0; i--) {
      const m = s.messages[i];
      if (m.from === id) return m.text;
    }
    return '';
  });
  const group = useRef<THREE.Group>(null!);
  const ringMesh = useRef<THREE.Mesh>(null!);
  const pose = useRef<Pose>({ mode: 'sit', talking: false });
  const path = useRef<P[]>([]);
  const target = useRef<{ spot: Spot; seated: boolean }>(spotFor(agent));
  const [dragging, setDragging] = useState(false);
  const dragOffset = useRef({ x: 0, z: 0 });

  const { spot, seated } = spotFor(agent);
  const key = `${spot.x},${spot.z},${spot.rot}`;
  const setArrived = (v: boolean) => {
    if (useOffice.getState().agents[id].arrived !== v) useOffice.getState().dispatch({ type: 'agent.patch', id, patch: { arrived: v } });
  };
  useEffect(() => {
    target.current = { spot, seated };
    const b = agentBodies[id];
    if (Math.hypot(b.x - spot.x, b.z - spot.z) > 0.05) {
      path.current = findPath(b, spot);
      setArrived(false);
    } else if (!path.current.length) {
      setArrived(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const b = agentBodies[id];
    const st = useOffice.getState();
    const agent = st.agents[id];

    // A seated agent stays on the chair. If they drifted, walk back; if the path is blocked, sit down anyway.
    const seat = target.current.spot;
    const offSeat = Math.hypot(b.x - seat.x, b.z - seat.z) > 0.25;
    if (!dragging && target.current.seated && offSeat && path.current.length === 0) {
      const back = findPath(b, seat);
      if (back.length) path.current = back;
      else { b.x = seat.x; b.z = seat.z; b.rot = seat.rot; }
    }

    // Someone came to talk: stop, turn to them, and stay until the conversation ends.
    const near = st.mode === 'life' && Math.hypot(player.x - b.x, player.z - b.z) < 2.2;
    const engaged = st.mode === 'life' && (st.chatWith === id || (near && nearby.kind === 'agent' && nearby.id === id));
    const walking = path.current.length > 0;

    if (engaged && (walking || !target.current.seated)) {
      b.rot = angleLerp(b.rot, Math.atan2(player.x - b.x, player.z - b.z), 1 - Math.exp(-dt * 8));
      pose.current.mode = 'stand';
    } else if (walking) {
      const walkSpeed = 1.5 * Math.min(Math.max(speed, 1), 3);
      const next = path.current[0];
      const dx = next.x - b.x, dz = next.z - b.z;
      const dist = Math.hypot(dx, dz);
      const step = walkSpeed * dt;
      if (dist <= step) {
        b.x = next.x; b.z = next.z;
        path.current.shift();
        if (!path.current.length) setArrived(true);
      } else {
        b.x += (dx / dist) * step;
        b.z += (dz / dist) * step;
        b.rot = angleLerp(b.rot, Math.atan2(dx, dz), 1 - Math.exp(-dt * 12));
      }
      pose.current.mode = 'walk';
    } else {
      if (!st.agents[id].arrived && Math.hypot(b.x - target.current.spot.x, b.z - target.current.spot.z) < 0.05) setArrived(true);
      b.rot = angleLerp(b.rot, target.current.spot.rot, 1 - Math.exp(-dt * 8));
      const working = agent.status === 'working' && agent.place === 'desk' && st.chatWith !== id;
      pose.current.mode = target.current.seated ? (working ? 'type' : 'sit') : 'stand';
    }
    pose.current.talking = agent.speaking;
    pose.current.gesture = agent.place === 'coffee' && !walking ? 'drink' : agent.status === 'completed' && !walking ? 'clap' : engaged && !target.current.seated ? 'wave' : null;
    group.current.position.set(b.x, 0, b.z);
    group.current.rotation.y = b.rot;
    if (DEBUG_AO) {
      (debugWindow()!.__aoAgents ??= {})[id] = {
        id, place: agent.place, status: agent.status, seated: target.current.seated, pose: pose.current.mode,
        arrived: !!agent.arrived, body: { x: b.x, z: b.z, rot: b.rot }, spot: { ...target.current.spot },
      };
    }

    // subtle status pulse on selection/error ring
    if (ringMesh.current) {
      const mat = ringMesh.current.material as THREE.MeshBasicMaterial;
      const speed = agent.status === 'waiting' ? 8 : agent.status === 'working' ? 5 : agent.status === 'thinking' ? 3 : agent.status === 'error' ? 6 : 1.8;
      const pulse = 0.65 + Math.sin(state.clock.elapsedTime * speed) * 0.2;
      const show = selected || isErrorState(agent.status) || agent.status === 'waiting' || dragging || agent.status === 'working' || agent.status === 'thinking';
      mat.opacity = show ? (dragging ? 0.95 : pulse * (selected ? 1 : 0.85)) : 0;
      const s = dragging ? 1.1 : 1 + (agent.status === 'thinking' ? Math.sin(state.clock.elapsedTime * 2.2) * 0.04 : agent.status === 'working' ? Math.sin(state.clock.elapsedTime * 4) * 0.02 : 0);
      ringMesh.current.scale.set(s, s, s);
    }
  });

  const isError = isErrorState(agent.status);
  const waiting = agent.status === 'waiting';
  const ring = useMemo(() => new THREE.MeshBasicMaterial({ color: isError || waiting ? '#ef4444' : agent.color, transparent: true, opacity: 0.85, toneMapped: false }), [agent.color, isError, waiting]);
  const click = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (!dragging) select(id); };

  const onPointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setDragging(true);
    const b = agentBodies[id];
    dragOffset.current = { x: b.x - e.point.x, z: b.z - e.point.z };
    (e.target as any).setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: ThreeEvent<PointerEvent>) => {
    if (!dragging) return;
    e.stopPropagation();
    const b = agentBodies[id];
    b.x = e.point.x + dragOffset.current.x;
    b.z = e.point.z + dragOffset.current.z;
    group.current.position.set(b.x, 0.5, b.z); // lift up while dragging
  };

  const onPointerUp = (e: ThreeEvent<PointerEvent>) => {
    if (!dragging) return;
    e.stopPropagation();
    setDragging(false);
    const b = agentBodies[id];
    // Find nearest agent to assign task
    let nearestId: string | null = null;
    let minDist = 2.0;
    for (const otherId of AGENT_IDS) {
      if (otherId === id) continue;
      const other = agentBodies[otherId];
      if (!other || other.x > 1e3) continue;
      const d = Math.hypot(b.x - other.x, b.z - other.z);
      if (d < minDist) { minDist = d; nearestId = otherId; }
    }
    if (nearestId) {
      const taskTitle = prompt('Görev başlığı (boş bırak = atama yok):');
      if (taskTitle && taskTitle.trim()) {
        useOffice.getState().assignTask(nearestId as AgentId, `${agent.name} -> ${taskTitle.trim()}`);
      }
    }
    // Reset position to desk
    const s = spotFor(agent);
    b.x = s.spot.x;
    b.z = s.spot.z;
    group.current.position.set(b.x, 0, b.z);
  };

  const wear = (WEAR[id] ?? ['Nametag']) as any;
  const palette = (PALETTES[id] ?? '01') as any;

  return (
    <group ref={group} onClick={click} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerOver={() => (document.body.style.cursor = dragging ? 'grabbing' : 'grab')} onPointerOut={() => (document.body.style.cursor = '')}>
      <SyntyAvatar model={MODELS[id]} pose={pose} wear={wear} palette={palette} debugId={DEBUG_AO ? id : undefined} />
      {/* invisible, larger hit box */}
      <mesh position={[0, 1.05, 0]} visible={false}>
        <boxGeometry args={[0.8, 2.1, 0.8]} />
      </mesh>
      <mesh ref={ringMesh} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} material={ring} visible={selected || isError || waiting || dragging || agent.status === 'thinking' || agent.status === 'working'}>
        <ringGeometry args={[0.5, 0.64, 48]} />
      </mesh>
      {/* soft status glow at feet */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
        <circleGeometry args={[0.48, 32]} />
        <meshBasicMaterial
          color={agent.status === 'working' ? agent.color : agent.status === 'error' || agent.status === 'waiting' ? '#ef4444' : agent.status === 'thinking' ? '#38bdf8' : '#000000'}
          transparent
          opacity={
            agent.status === 'working'
              ? 0.18
              : agent.status === 'thinking'
                ? 0.1
                : agent.status === 'error'
                  ? 0.14
                  : agent.status === 'waiting'
                    ? 0.28
                    : 0
          }
          toneMapped={false}
        />
      </mesh>
      {waiting && (
        <mesh position={[0, 2.4, 0]}>
          <sphereGeometry args={[0.09, 16, 12]} />
          <meshBasicMaterial color="#ef4444" toneMapped={false} />
        </mesh>
      )}
      <Html portal={labelPortal} position={[0, 2.85, 0]} center distanceFactor={8} zIndexRange={[20, 0]} style={LABEL_STYLE}>
        <div className="flex flex-col items-center gap-1 select-none">
          {agent.speaking && lastLine && (
            <div className="max-w-[260px] rounded-xl bg-white/95 px-3 py-1.5 text-[13px] leading-snug text-slate-900 shadow-lg" style={{ width: 'max-content' }}>
              {lastLine.length > 110 ? lastLine.slice(0, 108) + '…' : lastLine}
            </div>
          )}
          <div className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-white/10 bg-slate-950/80 px-2.5 py-1 text-[12px] font-semibold text-white shadow-lg backdrop-blur-md">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: STATUS_COLOR[agent.status], boxShadow: `0 0 10px ${STATUS_COLOR[agent.status]}` }} />
            <span className="max-w-[160px] truncate">{agent.name}</span>
            {agent.source && (
              <span
                className="rounded px-1.5 text-[9px] font-extrabold tracking-[0.08em]"
                style={agent.source === 'codex' ? { background: '#f4f4f5', color: '#0b0b0c' } : { background: '#d97757', color: '#fff' }}
              >
                {agent.source === 'codex' ? 'CODEX' : 'CLAUDE'}
              </span>
            )}
            <span className="font-normal text-slate-300/90">· {STATUS_LABEL[agent.status]}</span>
          </div>
          {taskTitle && taskTitle.trim().toLowerCase() !== agent.name.trim().toLowerCase() && (agent.status === 'working' || agent.status === 'waiting' || agent.status === 'error' || agent.status === 'thinking') && (
            <div
              className="max-w-[220px] truncate rounded-md px-2 py-0.5 text-[11px] font-medium shadow"
              style={{ background: isError ? 'rgba(153, 27, 27, 0.92)' : 'rgba(15, 23, 42, 0.75)', color: isError ? '#fecaca' : '#e2e8f0', backdropFilter: 'blur(6px)' }}
            >
              {taskTitle.length > 80 ? taskTitle.slice(0, 79) + '…' : taskTitle}
            </div>
          )}
        </div>
      </Html>
    </group>
  );
}

function isErrorState(status: string) { return status === 'error'; }

export function Agents() {
  const ids = useOffice((s) => `${s.roster}:${AGENT_IDS.filter((id) => s.agents[id] && !s.agents[id].vacant).join(',')}`);
  // An empty seat must not block anyone walking around, so its body waits far away; when someone takes
  // the seat they start at their desk. Done before the figures mount, so they read the right spot.
  const here = ids.split(':').pop()!.split(',').filter(Boolean);
  for (const id of AGENT_IDS) {
    const b = agentBodies[id];
    if (!b) continue;
    if (!here.includes(id)) Object.assign(b, { x: 1e4, z: 1e4 });
    else if (b.x > 1e3) { const s = deskSeat(id); Object.assign(b, { x: s.x, z: s.z, rot: s.rot }); }
  }
  return <>{here.map((id) => <AgentFigure key={id} id={id as AgentId} />)}</>;
}
