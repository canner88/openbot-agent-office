import { useMemo } from 'react';
import * as THREE from 'three';
import { useOffice } from '../store/useOffice';
import type { AgentId } from '../core/types';
import { agentBodies } from '../world/runtime';

interface ConnectionLine {
  from: [number, number, number];
  to: [number, number, number];
  color: string;
  opacity: number;
}

function LineSegment({ from, to, color, opacity }: ConnectionLine) {
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const positions = new Float32Array([...from, ...to]);
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return g;
  }, [from, to]);

  const material = useMemo(() => new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }), [color, opacity]);

  return <primitive object={new THREE.Line(geometry, material)} />;
}

export function Connections() {
  const messages = useOffice((s) => s.messages);
  const tasks = useOffice((s) => s.tasks);
  const agents = useOffice((s) => s.agents);

  // Agent-to-agent communication lines (recent team messages)
  const commLines = useMemo<ConnectionLine[]>(() => {
    const recent = messages.filter((m) => m.channel === 'team').slice(-20);
    const pairs = new Set<string>();
    const lines: ConnectionLine[] = [];
    for (const m of recent) {
      if (!m.to || m.to === 'all' || m.to === 'user') continue;
      const fromId = m.from as AgentId;
      const toId = m.to as AgentId;
      if (!agents[fromId] || !agents[toId]) continue;
      const key = [fromId, toId].sort().join('-');
      if (pairs.has(key)) continue;
      pairs.add(key);
      const fromBody = agentBodies[fromId];
      const toBody = agentBodies[toId];
      if (!fromBody || !toBody) continue;
      lines.push({
        from: [fromBody.x, 1.2, fromBody.z],
        to: [toBody.x, 1.2, toBody.z],
        color: '#38bdf8',
        opacity: 0.4,
      });
    }
    return lines;
  }, [messages, agents]);

  // Collaboration lines (agents working on the same task)
  const collabLines = useMemo<ConnectionLine[]>(() => {
    const lines: ConnectionLine[] = [];
    const seen = new Set<string>();
    for (const task of Object.values(tasks)) {
      if (!task.collaborators || task.collaborators.length === 0) continue;
      const allAgents = [task.assignee, ...task.collaborators];
      for (let i = 0; i < allAgents.length; i++) {
        for (let j = i + 1; j < allAgents.length; j++) {
          const key = [allAgents[i], allAgents[j]].sort().join('-');
          if (seen.has(key)) continue;
          seen.add(key);
          const fromBody = agentBodies[allAgents[i]];
          const toBody = agentBodies[allAgents[j]];
          if (!fromBody || !toBody) continue;
          lines.push({
            from: [fromBody.x, 1.5, fromBody.z],
            to: [toBody.x, 1.5, toBody.z],
            color: '#22c55e',
            opacity: 0.5,
          });
        }
      }
    }
    return lines;
  }, [tasks, agents]);

  // Task dependency lines
  const depLines = useMemo<ConnectionLine[]>(() => {
    const lines: ConnectionLine[] = [];
    const taskList = Object.values(tasks);
    for (const task of taskList) {
      if (!task.dependsOn || task.dependsOn.length === 0) continue;
      for (const depId of task.dependsOn) {
        const depTask = tasks[depId];
        if (!depTask) continue;
        const fromAgent = agents[depTask.assignee];
        const toAgent = agents[task.assignee];
        if (!fromAgent || !toAgent) continue;
        const fromBody = agentBodies[depTask.assignee];
        const toBody = agentBodies[task.assignee];
        if (!fromBody || !toBody) continue;
        lines.push({
          from: [fromBody.x, 0.5, fromBody.z],
          to: [toBody.x, 0.5, toBody.z],
          color: '#fbbf24',
          opacity: 0.3,
        });
      }
    }
    return lines;
  }, [tasks, agents]);

  const allLines = [...commLines, ...collabLines, ...depLines];

  return (
    <group>
      {allLines.map((line, i) => (
        <LineSegment key={i} {...line} />
      ))}
    </group>
  );
}