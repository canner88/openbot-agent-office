import { create } from 'zustand';
import type { AgentDataAdapter, OfficeSnapshot } from '../core/adapter';
import type { Agent, AgentId, Lang, LogEntry, Message, OfficeEvent, Project, Task } from '../core/types';
import { uid } from '../core/types';
import { initialAgents } from '../core/agents';
import { SimulationAdapter } from '../core/simulation/SimulationAdapter';
import { PluginAdapter, replayUrl } from '../core/plugin/PluginAdapter';
import { playTone } from '../core/sound';

/** Served by the Agent Office plugin (or replaying a recording): show its live Claude Code events by default. */
export const IN_PLUGIN = location.pathname.startsWith('/premium') || !!replayUrl();
import { detectLang } from '../core/simulation/dialogue';

export type ViewMode = 'overview' | 'life';
export type CameraStyle = 'third' | 'first';
export type PanelTab = 'overview' | 'tasks' | 'activity' | 'comms';
export type SourceKind = 'demo' | 'claude-code';
export type CameraPreset = 'overview' | 'workspace' | 'meeting' | 'manager' | 'lounge' | 'kitchen' | 'security';
export type Modal = null | 'whiteboard' | 'manager' | 'assign' | 'meeting';
export type TimeOfDay = 'day' | 'evening' | 'night';
export type Theme = 'default' | 'modern' | 'minimal' | 'cyber';
export interface AgentPref { model?: string; color?: string; palette?: '01' | '02' | '03' | '04'; wear?: ('Headset' | 'Nametag' | 'Earpiece' | 'Identity' | 'Pens')[] }

const PREFS_KEY = 'agent-office.prefs.v1';
function loadPrefs(): { timeOfDay: TimeOfDay; soundOn: boolean; agentPrefs: Record<string, AgentPref>; theme: Theme } {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        timeOfDay: p.timeOfDay === 'day' || p.timeOfDay === 'night' ? p.timeOfDay : 'evening',
        soundOn: p.soundOn !== false,
        agentPrefs: p.agentPrefs && typeof p.agentPrefs === 'object' ? p.agentPrefs : {},
        theme: ['default', 'modern', 'minimal', 'cyber'].includes(p.theme) ? p.theme : 'default',
      };
    }
  } catch { /* ignore */ }
  return { timeOfDay: 'evening', soundOn: true, agentPrefs: {}, theme: 'default' };
}
function savePrefs(p: { timeOfDay: TimeOfDay; soundOn: boolean; agentPrefs: Record<string, AgentPref>; theme: Theme }) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* ignore */ }
}

interface OfficeState extends OfficeSnapshot {
  adapter: AgentDataAdapter;
  source: SourceKind;
  liveStatus: 'connecting' | 'open' | 'error' | null;
  lastSyncAt: number | null;
  speed: number;
  running: boolean;

  mode: ViewMode;
  cameraStyle: CameraStyle;
  preset: CameraPreset;
  presetNonce: number;
  lookNonce: number;
  /** A camera shot for recording video (id from scene/shots.ts), playing in Overview. */
  shot: string | null;
  selectedId: AgentId | null;
  tab: PanelTab;
  chatWith: AgentId | null;
  chatPending: boolean;
  modal: Modal;
  assignFor: AgentId | null;
  menuOpen: boolean;
  hint: string | null;
  voiceOn: boolean;
  soundOn: boolean;
  timeOfDay: TimeOfDay;
  theme: Theme;
  agentPrefs: Record<string, AgentPref>;
  dashboardOpen: boolean;
  roster: number;

  dispatch(ev: OfficeEvent): void;
  setSource(kind: SourceKind): void;
  submitProject(title: string): void;
  assignTask(agent: AgentId, title: string): void;
  togglePause(agent: AgentId): void;
  ask(agent: AgentId, text: string): Promise<void>;

  setSpeed(x: number): void;
  setRunning(r: boolean): void;
  setLang(l: Lang): void;
  setMode(m: ViewMode): void;
  setCameraStyle(c: CameraStyle): void;
  goPreset(p: CameraPreset): void;
  playShot(id: string | null): void;
  select(id: AgentId | null, tab?: PanelTab): void;
  setTab(t: PanelTab): void;
  openChat(id: AgentId | null): void;
  openModal(m: Modal, assignFor?: AgentId | null): void;
  setMenu(open: boolean): void;
  setHint(h: string | null): void;
  setVoice(on: boolean): void;
  setSound(on: boolean): void;
  setTimeOfDay(t: TimeOfDay): void;
  setTheme(t: Theme): void;
  setAgentPref(id: AgentId, patch: AgentPref): void;
  setDashboard(open: boolean): void;
}

const MAX_LOGS = 500;
const MAX_MESSAGES = 400;

function speakNotification(text: string) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'tr-TR';
  u.rate = 1.1;
  u.volume = 0.7;
  speechSynthesis.speak(u);
}

function speak(text: string, lang: Lang) {
  if (!('speechSynthesis' in window)) return;
  const u = new SpeechSynthesisUtterance(text.replace(/[✅"]/g, ''));
  u.lang = lang === 'uz' ? 'uz-UZ' : 'tr-TR';
  const voice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang === 'uz' ? 'uz' : 'tr'));
  if (voice) u.voice = voice;
  u.rate = 1.05;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
  return u;
}

export const useOffice = create<OfficeState>((set, get) => {
  const blank = () => ({ agents: initialAgents(), tasks: {} as Record<string, Task>, projects: {} as Record<string, Project>, messages: [] as Message[], logs: [] as LogEntry[], activeProjectId: null as string | null });

  const ctx = {
    emit: (ev: OfficeEvent) => get().dispatch(ev),
    getState: (): OfficeSnapshot => {
      const s = get();
      return { agents: s.agents, tasks: s.tasks, projects: s.projects, messages: s.messages, logs: s.logs, activeProjectId: s.activeProjectId, lang: s.lang };
    },
  };

  const makeAdapter = (kind: SourceKind): AgentDataAdapter => {
    if (kind === 'demo') return new SimulationAdapter();
    const live = new PluginAdapter();
    live.onStatus = (st) => set({ liveStatus: st, lastSyncAt: st === 'open' ? Date.now() : get().lastSyncAt });
    return live;
  };

  const start: SourceKind = IN_PLUGIN ? 'claude-code' : 'demo';
  const prefs = loadPrefs();
  const adapter = makeAdapter(start);
  queueMicrotask(() => adapter.connect(ctx));
  // Apply theme
  document.documentElement.setAttribute('data-theme', prefs.theme);
  // Request notification permission
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }

  return {
    ...blank(),
    lang: 'en',
    adapter,
    source: start,
    liveStatus: IN_PLUGIN ? 'connecting' : null,
    lastSyncAt: null,
    speed: 1,
    running: true,
    mode: 'overview',
    cameraStyle: 'third',
    preset: 'overview',
    presetNonce: 0,
    lookNonce: 0,
    shot: null,
    selectedId: null,
    tab: 'overview',
    chatWith: null,
    chatPending: false,
    modal: null,
    assignFor: null,
    menuOpen: false,
    hint: null,
    voiceOn: false,
    soundOn: prefs.soundOn,
    timeOfDay: prefs.timeOfDay,
    theme: prefs.theme,
    agentPrefs: prefs.agentPrefs,
    dashboardOpen: true,
    roster: 0,

    dispatch(ev) {
      if (get().soundOn) {
        if (ev.type === 'agent.patch' && ev.patch.status) {
          const prevStatus = get().agents[ev.id]?.status;
          if (ev.patch.status !== prevStatus) {
            if (ev.patch.status === 'completed') { playTone('done'); if (get().voiceOn) speakNotification(`${get().agents[ev.id]?.name ?? ev.id} görevi tamamladı`); }
            else if (ev.patch.status === 'error') { playTone('error'); if (get().voiceOn) speakNotification(`${get().agents[ev.id]?.name ?? ev.id} hata aldı`); }
            else if (ev.patch.status === 'waiting') { playTone('msg'); if (get().voiceOn) speakNotification(`${get().agents[ev.id]?.name ?? ev.id} seni bekliyor`); }
          }
        } else if (ev.type === 'message' && ev.message.from !== 'user' && ev.message.from !== 'system') {
          playTone('msg');
        }
      }
      // Browser notifications
      if (ev.type === 'agent.patch' && ev.patch.status) {
        const prevStatus = get().agents[ev.id]?.status;
        if (ev.patch.status !== prevStatus) {
          const agentName = get().agents[ev.id]?.name ?? ev.id;
          if (ev.patch.status === 'error' && Notification.permission === 'granted') {
            new Notification('Ajan Hatası', { body: `${agentName} görevinde hata oluştu.`, icon: '/premium/favicon.ico' });
          } else if (ev.patch.status === 'waiting' && Notification.permission === 'granted') {
            new Notification('Seni bekliyor', { body: `${agentName} onay veya cevap istiyor.`, icon: '/premium/favicon.ico' });
          } else if (ev.patch.status === 'completed' && Notification.permission === 'granted') {
            new Notification('Görev Tamamlandı', { body: `${agentName} görevini tamamladı.`, icon: '/premium/favicon.ico' });
          }
        }
      }
      if (ev.type !== 'reset') set({ lastSyncAt: Date.now() });
      set((s) => {
        switch (ev.type) {
          case 'reset':
            return { ...blank() };
          case 'roster':
            return { roster: s.roster + 1, lastSyncAt: Date.now() };
          case 'agent.patch': {
            const prev = s.agents[ev.id] ?? {
              id: ev.id, name: ev.id, role: '', color: '#3b82f6', bio: '',
              status: 'idle' as const, currentTaskId: null, place: 'desk' as const, speaking: false, arrived: true, vacant: false,
            };
            const next: Agent = { ...prev, ...ev.patch, lastActivity: Date.now() };
            return { agents: { ...s.agents, [ev.id]: next } };
          }
          case 'task.upsert':
            return { tasks: { ...s.tasks, [ev.task.id]: ev.task } };
          case 'project.upsert':
            return { projects: { ...s.projects, [ev.project.id]: ev.project }, activeProjectId: ev.project.id };
          case 'message': {
            const from = ev.message.from;
            const agents = from !== 'user' && from !== 'system' && s.agents[from]
              ? { ...s.agents, [from]: { ...s.agents[from], lastActivity: Date.now() } }
              : s.agents;
            return { agents, messages: [...s.messages, ev.message].slice(-MAX_MESSAGES) };
          }
          case 'log': {
            const id = ev.entry.agentId;
            const agents = s.agents[id]
              ? { ...s.agents, [id]: { ...s.agents[id], lastActivity: Date.now() } }
              : s.agents;
            return { agents, logs: [...s.logs, ev.entry].slice(-MAX_LOGS) };
          }
        }
      });
    },

    setSource(kind) {
      const s = get();
      if (kind === s.source) return;
      s.adapter.disconnect();
      const next = makeAdapter(kind);
      set({ adapter: next, source: kind, liveStatus: kind === 'demo' ? null : 'connecting', lastSyncAt: null, chatWith: null });
      next.connect(ctx);
      next.setSpeed?.(s.speed);
    },

    submitProject(title) { get().adapter.submitProject(title.trim()); },
    assignTask(agent, title) { get().adapter.assignTask(agent, title.trim()); },
    togglePause(agent) {
      const s = get();
      if (s.agents[agent].status === 'paused') s.adapter.resumeAgent(agent);
      else s.adapter.pauseAgent(agent);
    },

    async ask(agent, text) {
      const s = get();
      const lang = detectLang(text, s.lang);
      const q: Message = { id: uid('msg'), ts: Date.now(), from: 'user', to: agent, text, channel: 'direct' };
      set({ messages: [...s.messages, q], chatPending: true });
      get().dispatch({ type: 'agent.patch', id: agent, patch: { speaking: false } });
      const answer = await s.adapter.ask(agent, text, lang);
      const a: Message = { id: uid('msg'), ts: Date.now(), from: agent, to: 'user', text: answer, channel: 'direct' };
      set((st) => ({ messages: [...st.messages, a], chatPending: false }));
      get().dispatch({ type: 'agent.patch', id: agent, patch: { speaking: true } });
      const done = () => get().dispatch({ type: 'agent.patch', id: agent, patch: { speaking: false } });
      const u = get().voiceOn ? speak(answer, lang) : undefined;
      if (u) u.onend = done;
      else setTimeout(done, 1800);
    },

    setSpeed(x) { get().adapter.setSpeed?.(x); set({ speed: x }); },
    setRunning(r) { get().adapter.setRunning?.(r); set({ running: r }); },
    setLang(l) { set({ lang: l }); },
    setMode(m) { set({ mode: m, menuOpen: false, hint: null, modal: null, dashboardOpen: m === 'overview' }); },
    setCameraStyle(c) { set({ cameraStyle: c }); },
    goPreset(p) { set((s) => ({ preset: p, presetNonce: s.presetNonce + 1 })); },
    playShot(id) { set({ shot: id, selectedId: null, modal: null, chatWith: null }); },
    select(id, tab) {
      set((s) => ({
        selectedId: id,
        tab: tab ?? 'overview',
        lookNonce: id ? s.lookNonce + 1 : s.lookNonce,
        mode: id && s.mode === 'life' ? 'overview' : s.mode,
        dashboardOpen: id && s.mode === 'life' ? true : s.dashboardOpen,
      }));
    },
    setTab(t) { set({ tab: t }); },
    openChat(id) { set({ chatWith: id }); },
    openModal(m, assignFor = null) { set({ modal: m, assignFor }); },
    setMenu(open) { set({ menuOpen: open }); },
    setHint(h) { if (get().hint !== h) set({ hint: h }); },
    setVoice(on) { set({ voiceOn: on }); if (!on && 'speechSynthesis' in window) speechSynthesis.cancel(); },
    setSound(on) { set({ soundOn: on }); savePrefs({ timeOfDay: get().timeOfDay, soundOn: on, agentPrefs: get().agentPrefs, theme: get().theme }); },
    setTimeOfDay(t) { set({ timeOfDay: t }); savePrefs({ timeOfDay: t, soundOn: get().soundOn, agentPrefs: get().agentPrefs, theme: get().theme }); },
    setTheme(t) { set({ theme: t }); document.documentElement.setAttribute('data-theme', t); savePrefs({ timeOfDay: get().timeOfDay, soundOn: get().soundOn, agentPrefs: get().agentPrefs, theme: t }); },
    setAgentPref(id, patch) {
      const next = { ...get().agentPrefs, [id]: { ...get().agentPrefs[id], ...patch } };
      set({ agentPrefs: next });
      savePrefs({ timeOfDay: get().timeOfDay, soundOn: get().soundOn, agentPrefs: next, theme: get().theme });
    },
    setDashboard(open) { set({ dashboardOpen: open }); },
  };
});

/** Helpers for components. */
export const selectProject = (s: OfficeState) => (s.activeProjectId ? s.projects[s.activeProjectId] : null);
