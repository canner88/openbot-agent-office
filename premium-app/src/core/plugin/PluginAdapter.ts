// Live data source for the premium office inside the Agent Office plugin.
// It reads the plugin server's event stream (GET /events, same origin) — the same Claude Code hook
// events the free office shows — or a recorded session (?replay=file.json).
// The main session is the Manager; each sub-agent's tool calls show on its own seat (see team.ts).
import type { AdapterContext, AgentDataAdapter } from '../adapter';
import type { Agent, AgentId, Lang, Project, Task } from '../types';
import { uid } from '../types';
import { PROFILES } from '../agents';
import { applyTeam, OPENBOT, seatFor, type TeamRole } from './team';

interface HookEvent {
  hook: string;
  tool?: string;
  input?: Record<string, unknown>;
  prompt?: string;
  agent_type?: string;
  tool_use_id?: string;
  error?: string;
  team?: TeamRole[];
  presence?: { id: string; name?: string; status?: string; task?: string; reply?: string; ask?: string; error?: string; openbotId?: string; metrics?: { turns: number; errors: number; retries: number; totalActiveMs: number }; dbIndex?: number }[];
  people?: { id: string; name?: string; status?: string; task?: string; reply?: string; ask?: string; error?: string; openbotId?: string }[];
  project?: string;
  text?: string;
  severity?: string;
  level?: string;
  name?: string;
  state?: string;
  agent?: string;
  ts?: number;
  async?: boolean;
  /** 'codex' for events from the Codex CLI hook; Claude Code events have none. */
  source?: string;
  /** Meeting: office seat ids called into the room. The director is not one of them. */
  ids?: string[];
  holdMs?: number;
}

const SPAWN = new Set(['Task', 'Agent']);
function placeFor(status: string, text: string): Agent['place'] {
  if (status !== 'work' && status !== 'wait' && status !== 'error' && /kahve|coffee|mola/.test(text.toLowerCase())) return 'coffee';
  return 'desk';
}
const waitInLounge = (id: string) => Math.abs([...id].reduce((n, c) => n + c.charCodeAt(0), 0)) % 2 === 0;
const short = (s: unknown, n: number) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const base = (p: unknown) => String(p ?? '').split('/').pop();
function describe(tool = '', input: Record<string, unknown> = {}) {
  if (input.file_path) return `${tool} ${base(input.file_path)}`;
  if (input.command) return `${tool} ${short(input.command, 60)}`;
  if (input.pattern) return `${tool} "${short(input.pattern, 30)}"`;
  if (input.url) return `${tool} ${short(input.url, 40)}`;
  return tool || 'action';
}

export const replayUrl = () => { try { return new URLSearchParams(location.search).get('replay'); } catch { return null; } };

// In render mode (?render=…, frames stepped by hand) a recording plays on the render clock instead of
// real timers, so every video frame shows exactly the events that happened by then.
const RENDER_MODE = (() => { try { return new URLSearchParams(location.search).has('render'); } catch { return false; } })();
const queue: { at: number; fire: () => void }[] = [];
const later: { at: number; fire: () => void }[] = [];
let renderMs = 0, recordedAt = 0;
/** The adapter's clock: real time, or in render mode the recording's own time (so a slow render changes nothing). */
const now = () => (RENDER_MODE ? recordedAt + renderMs : Date.now());
/** A timer on the adapter's clock. */
function after(ms: number, fn: () => void) {
  if (!RENDER_MODE) { setTimeout(fn, ms); return; }
  later.push({ at: renderMs + ms, fire: fn });
  later.sort((a, b) => a.at - b.at);
}
/** Called by RenderController with the render time in seconds. */
export function replayAdvance(t: number) {
  renderMs = t * 1000;
  for (;;) {
    const q = queue[0], l = later[0];
    const next = q && q.at <= renderMs && (!l || l.at > renderMs || q.at <= l.at) ? queue : l && l.at <= renderMs ? later : null;
    if (!next) break;
    next.shift()!.fire();
  }
}

export class PluginAdapter implements AgentDataAdapter {
  readonly kind = 'claude-code' as const;
  readonly label = 'Claude Code (Agent Office plugin)';
  readonly isSimulated = false;
  readonly can = { submit: false, assign: true, pause: false, chat: true, speed: false };

  private ctx!: AdapterContext;
  private es: EventSource | null = null;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private project: Project | null = null;
  private open = new Map<AgentId, Task & { toolUseId?: string; startedReal: number }>();
  private calm = new Map<AgentId, object>();
  private replies = new Map<string, string>();
  private live = new Map<string, string>();
  onStatus?: (s: 'connecting' | 'open' | 'error') => void;
  onTeam?: () => void;

  connect(ctx: AdapterContext) {
    this.ctx = ctx;
    ctx.emit({ type: 'reset' });
    this.onStatus?.('connecting');
    const replay = replayUrl();
    if (replay) { this.replay(replay); return; }
    fetch('/team').then((r) => r.json()).then((j) => { if (Array.isArray(j.team)) this.team(j.team); }).catch(() => {});
    this.es = new EventSource('/events');
    this.es.onopen = () => this.onStatus?.('open');
    this.es.onerror = () => this.onStatus?.('error');
    this.es.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        for (const ev of Array.isArray(data) ? data : [data]) this.handle(ev);
      } catch { /* ignore malformed */ }
    };
  }

  private async replay(file: string) {
    try {
      const rec = await fetch(file).then((r) => r.json());
      recordedAt = Date.parse(rec.recordedAt) || Date.now();
      this.onStatus?.('open');
      // real gaps can be milliseconds; stretch them so people have time to walk
      let at = 0, prev = 0;
      for (const { t, ev } of rec.events as { t: number; ev: HookEvent }[]) {
        const gap = Math.min(Math.max(t - prev, ev.hook === 'PreToolUse' ? 900 : 300), 6000);
        prev = t; at += gap;
        if (RENDER_MODE) queue.push({ at, fire: () => this.handle(ev) });
        else this.timers.push(setTimeout(() => this.handle(ev), at));
      }
    } catch { this.onStatus?.('error'); }
  }

  disconnect() {
    this.es?.close();
    this.es = null;
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  submitProject() {}
  assignTask(id: AgentId, title: string) { void this.ask(id, title, 'en'); }
  pauseAgent() {}
  resumeAgent() {}
  async ask(id: AgentId, text: string, lang: Lang) {
    const openbotId = OPENBOT.get(id);
    const a = this.ctx.getState().agents[id];
    if (openbotId) {
      try {
        const r = await fetch('/openbot/ask', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ id: openbotId, text }),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) return String(j.error || 'Gönderilemedi.');
        return 'Gönderildi. Ajan bunu kendi sohbetinde görür.';
      } catch {
        return 'Ofis sunucusuna ulaşılamadı.';
      }
    }
    const t = a.currentTaskId ? this.ctx.getState().tasks[a.currentTaskId] : null;
    if (lang === 'uz') return t ? `Men ${a.name}. Hozir "${t.title}" ustida ishlayapman. Buyruqlar terminaldagi Claude Code yoki Codex’dan keladi.` : `Men ${a.name}. Hozir bo‘shman: vazifani terminaldagi Claude Code yoki Codex beradi.`;
    return t ? `I'm ${a.name}. I'm working on "${t.title}" right now. My orders come from Claude Code or Codex in your terminal.` : `I'm ${a.name}. I'm free right now: Claude Code or Codex in your terminal hands out the work.`;
  }

  private meeting: { seats: Map<AgentId, number>; until: number; token: object } | null = null;

  private beginMeeting(ids: string[], holdMs: number) {
    const seats = new Map<AgentId, number>();
    for (const raw of ids) {
      const id = seatFor(raw);
      if (!PROFILES[id] || id === 'manager' || seats.has(id) || seats.size >= 5) continue;
      seats.set(id, seats.size);
    }
    if (!seats.size) return;
    const hold = Math.min(60000, Math.max(8000, holdMs || 50000));
    const token = {};
    this.meeting = { seats, until: now() + hold, token };
    const names = [...seats.keys()].map((id) => PROFILES[id]?.name || id).join(', ');
    this.log('manager', 'task', `Toplantı: ${names}. Direktör masadan paylaştırıyor.`);
    this.patch('manager', { status: 'working', place: 'desk' });
    this.applyMeeting();
    after(hold, () => {
      if (this.meeting?.token !== token) return;
      const called = [...seats.keys()];
      this.meeting = null;
      for (const id of called) this.patch(id, { place: 'desk', status: 'working' });
      const state = this.ctx.getState();
      for (const id of Object.keys(state.agents)) {
        const agent = state.agents[id];
        if (!agent || agent.vacant || id === 'manager' || called.includes(id as AgentId)) continue;
        if (agent.place === 'lounge') this.patch(id as AgentId, { place: 'desk', status: 'idle' });
      }
      this.patch('manager', { place: 'desk', status: 'working' });
      this.log('manager', 'status', 'Toplantı bitti. Çağrılanlar masalarına döndü.');
    });
  }

  private applyMeeting() {
    const meet = this.meeting;
    if (!meet || now() >= meet.until) return;
    const state = this.ctx.getState();
    this.patch('manager', { place: 'desk', status: 'working' });
    for (const id of Object.keys(state.agents)) {
      const agent = state.agents[id];
      if (!agent || agent.vacant || id === 'manager') continue;
      const seat = meet.seats.get(id as AgentId);
      if (seat !== undefined) this.patch(id as AgentId, { place: 'meeting', seat, status: 'thinking' });
      else if (agent.status === 'working') this.patch(id as AgentId, { place: 'desk' });
      else if (agent.status !== 'error') this.patch(id as AgentId, { place: waitInLounge(id) ? 'lounge' : 'desk', status: 'idle' });
    }
  }

  private presence(list: HookEvent['presence']) {
    if (!Array.isArray(list)) return;
    for (const p of list) {
      const id = seatFor(p.id);
      if (!PROFILES[id]) continue;
      const waiting = p.status === 'wait';
      const working = p.status === 'work';
      const failed = p.status === 'error';
      const reply = failed ? '' : (p.reply || '');
      const error = failed ? (p.error || 'Son tur hata ile bitti.') : '';
      const ask = waiting ? (p.ask || 'Onay veya cevap bekliyor.') : '';
      const title = failed ? error : (p.task || (waiting ? ask : ''));
      const taskId = `live-${id}`;
      if (title || reply) {
        this.ctx.emit({
          type: 'task.upsert',
          task: {
            id: taskId, projectId: null, title: title || 'Yanıt', assignee: id, collaborators: [],
            status: failed ? 'error' : working || waiting ? 'running' : 'completed',
            progress: working || waiting ? 40 : 100, dependsOn: [], effort: 0, createdAt: now(), source: 'user',
            result: reply,
          },
        });
      }
      const patch: Partial<Agent> = {
        status: failed ? 'error' : waiting ? 'waiting' : working ? 'working' : 'idle',
        notice: ask,
        place: placeFor(failed ? 'error' : String(p.status || ''), `${p.task || ''} ${failed ? '' : reply}`),
        seat: Math.abs([...id].reduce((n, c) => n + c.charCodeAt(0), 0)),
        currentTaskId: title || reply ? taskId : null,
        vacant: false,
        arrived: true,
        metrics: p.metrics,
        dbIndex: p.dbIndex,
      };
      if (p.name && (id !== 'manager' || p.id === 'director')) patch.name = p.name;
      if (this.meeting && now() < this.meeting.until) {
        if (id === 'manager') {
          patch.place = 'desk';
          patch.status = 'working';
        } else if (!failed && !waiting) {
          const seat = this.meeting.seats.get(id);
          if (seat !== undefined) {
            patch.place = 'meeting';
            patch.seat = seat;
            patch.status = 'thinking';
          } else if (patch.status === 'working') {
            patch.place = 'desk';
          } else {
            patch.place = waitInLounge(id) ? 'lounge' : 'desk';
            patch.status = 'idle';
          }
        }
      }
      this.live.set(id, String(p.status || 'rest'));
      this.patch(id, patch);
      if (reply && this.replies.get(id) !== reply) {
        this.replies.set(id, reply);
        this.ctx.emit({
          type: 'message',
          message: { id: uid('msg'), ts: now(), from: id, to: 'user', text: reply, channel: 'direct' },
        });
      }
    }
  }

  private team(team: TeamRole[]) {
    const seats = applyTeam(team);
    this.ctx.emit({ type: 'roster' });
    for (const id of seats) {
      const p = PROFILES[id];
      this.ctx.emit({ type: 'agent.patch', id, patch: { name: p.name, role: p.role, color: p.color, bio: p.bio, vacant: false, place: 'desk' } });
    }
    this.onTeam?.();
  }

  /** a sub-agent the team file did not list just got a seat: show it */
  private fill(seat: AgentId) {
    const a = this.ctx.getState().agents[seat];
    if (a && !a.vacant) return;
    const p = PROFILES[seat];
    if (!p) return;
    this.patch(seat, { name: p.name, role: p.role, color: p.color, bio: p.bio, vacant: false });
    this.onTeam?.();
  }

  private log(agentId: AgentId, kind: 'action' | 'task' | 'result' | 'status' | 'error', text: string) {
    this.ctx.emit({ type: 'log', entry: { id: uid('log'), ts: now(), agentId, kind, text } });
  }
  private patch(id: AgentId, patch: Partial<Agent>) { this.ctx.emit({ type: 'agent.patch', id, patch }); }
  private say(from: AgentId, text: string, to: AgentId | 'all' | 'user' = 'all') {
    this.ctx.emit({ type: 'message', message: { id: uid('msg'), ts: now(), from, to, text, channel: 'team' } });
  }
  private settle(id: AgentId, ms: number, patch: Partial<Agent>) {
    const token = {};
    this.calm.set(id, token);
    after(ms, () => { if (this.calm.get(id) === token) this.patch(id, patch); });
  }

  private finish(seat: AgentId, ok = true) {
    const t = this.open.get(seat);
    if (!t) return;
    this.open.delete(seat);
    const { toolUseId: _a, startedReal: _b, ...task } = t;
    this.ctx.emit({ type: 'task.upsert', task: { ...task, status: ok ? 'completed' : 'error', progress: 100, completedAt: now() } });
    this.patch(seat, { status: ok ? 'completed' : 'error', currentTaskId: null, place: 'desk' });
    this.log(seat, ok ? 'result' : 'error', `${ok ? 'Done' : 'Failed'}: ${t.title}`);
    this.say(seat, ok ? `Done: ${t.title} ✅` : `I hit a problem on "${t.title}".`, 'manager');
    // A short coffee, then back to the desk chair. One token so a new task cancels both.
    if (ok) {
      const token = {};
      this.calm.set(seat, token);
      after(2500, () => { if (this.calm.get(seat) === token) this.patch(seat, { status: 'idle', place: 'coffee' }); });
      after(14000, () => { if (this.calm.get(seat) === token) this.patch(seat, { status: 'idle', place: 'desk' }); });
    }
    if (this.project && !this.open.size) {
      this.project.progress = 100;
      this.ctx.emit({ type: 'project.upsert', project: { ...this.project } });
    }
  }

  // Which tool each seat last worked for. The CLAUDE / CODEX tag is sent only once Codex has been
  // seen, so a Claude-only office looks exactly as before.
  private sources = new Map<AgentId, 'claude' | 'codex'>();
  private codexSeen = false;
  private mark(id: AgentId, src: 'claude' | 'codex') {
    const changed = this.sources.get(id) !== src;
    this.sources.set(id, src);
    if (this.codexSeen && changed) this.patch(id, { source: src });
  }
  private noteSource(ev: HookEvent) {
    if (ev.source !== 'codex' || this.codexSeen) return;
    this.codexSeen = true;
    for (const [id, s] of this.sources) this.patch(id, { source: s });
  }

  private handle(ev: HookEvent) {
    const { emit } = this.ctx;
    const tool = ev.tool ?? '';
    const src = ev.source === 'codex' ? 'codex' : 'claude';
    this.noteSource(ev);
    switch (ev.hook) {
      case 'Snapshot':
      case 'Team':
        if (Array.isArray(ev.team)) this.team(ev.team);
        if (ev.hook === 'Snapshot') this.presence(ev.presence);
        return;
      case 'Presence':
        this.presence(ev.people);
        return;
      case 'Meeting':
        this.beginMeeting(ev.ids || [], ev.holdMs || 20000);
        return;
      case 'SessionStart':
        this.mark('manager', src);
        this.patch('manager', { status: 'idle', place: 'desk' });
        this.log('manager', 'status', 'Session started');
        return;
      case 'SessionEnd':
        this.patch('manager', { status: 'idle' });
        this.log('manager', 'status', 'Session closed');
        return;
      case 'UserPromptSubmit': {
        // a background sub-agent reporting back arrives as a prompt; it is not a new request
        if (/^\s*<(task-notification|agent-message)\b/.test(ev.prompt ?? '')) { this.log('manager', 'status', 'A sub-agent reported back'); return; }
        const title = short(ev.prompt, 90) || 'New request';
        this.mark('manager', src);
        this.project = { id: uid('prj'), title, status: 'running', progress: 0, createdAt: now(), taskIds: [] };
        emit({ type: 'project.upsert', project: { ...this.project } });
        emit({ type: 'message', message: { id: uid('msg'), ts: now(), from: 'user', to: 'manager', text: title, channel: 'team' } });
        this.patch('manager', { status: 'thinking', place: 'desk' });
        this.log('manager', 'task', `Request: ${title}`);
        return;
      }
      case 'PreToolUse': {
        if (SPAWN.has(tool)) {
          const seat = seatFor(String(ev.input?.subagent_type ?? ''));
          this.fill(seat);
          this.mark(seat, src);
          this.mark('manager', src);
          const title = short(ev.input?.description ?? ev.input?.prompt, 70) || 'Sub-agent task';
          const task: Task & { toolUseId?: string; startedReal: number } = {
            id: uid('task'), projectId: this.project?.id ?? null, title, assignee: seat, collaborators: [], status: 'running', progress: 10,
            dependsOn: [], effort: 0, createdAt: now(), startedAt: now(), source: 'plan', toolUseId: ev.tool_use_id, startedReal: now(),
          };
          this.open.set(seat, task);
          if (this.project) { this.project.taskIds.push(task.id); this.project.status = 'running'; emit({ type: 'project.upsert', project: { ...this.project } }); }
          const { toolUseId: _a, startedReal: _b, ...plain } = task;
          emit({ type: 'task.upsert', task: plain });
          this.calm.delete(seat);
          this.patch(seat, { status: 'working', currentTaskId: task.id, place: 'desk' });
          this.patch('manager', { status: 'working' });
          this.say('manager', `${PROFILES[seat].name}, ${title}`, seat);
          this.log('manager', 'task', `→ ${PROFILES[seat].name}: ${title}`);
          return;
        }
        const who = seatFor(ev.agent_type);
        this.fill(who);
        this.mark(who, src);
        const t = this.open.get(who);
        if (t) {
          t.progress = Math.min(92, t.progress + 9);
          const { toolUseId: _a, startedReal: _b, ...plain } = t;
          emit({ type: 'task.upsert', task: plain });
        }
        this.calm.delete(who);
        const live = this.live.get(who);
        if (!live || live === 'work' || live === 'wait') {
          this.patch(who, { status: 'working', place: 'desk' });
          this.log(who, 'action', describe(tool, ev.input));
        }
        return;
      }
      case 'PostToolUse': {
        if (SPAWN.has(tool)) {
          // a foreground sub-agent returns here; a background one returns at once (async) and ends with SubagentStop
          if (ev.async) return;
          const seat = seatFor(String(ev.input?.subagent_type ?? ''));
          const t = this.open.get(seat);
          if (t && now() - t.startedReal > 2500) this.finish(seat, true);
        }
        return;
      }
      case 'PostToolUseFailure': {
        const who = seatFor(ev.agent_type);
        const err = short(String(ev.error ?? '').split('\n').find((l) => l.trim()) ?? '', 90);
        this.patch(who, { status: 'error' });
        this.log(who, 'error', `${tool} failed${err ? `: ${err}` : ''}`);
        if (this.live.get(who) === 'work' || this.live.get(who) === 'wait') this.settle(who, 4000, { status: 'working' });
        return;
      }
      case 'SubagentStop': {
        const seat = seatFor(ev.agent_type);
        if (this.open.has(seat)) this.finish(seat, true);
        // its task was already closed: just make sure nobody is left "working"
        else if (seat !== 'manager') this.settle(seat, 800, { status: 'idle' });
        return;
      }
      case 'Stop':
        if (!this.open.size) {
          if (this.project) {
            this.project.status = 'completed'; this.project.progress = 100; this.project.completedAt = now();
            emit({ type: 'project.upsert', project: { ...this.project } });
          }
          this.patch('manager', { status: 'completed' });
          this.log('manager', 'result', 'Answer ready');
          this.settle('manager', 3000, { status: 'idle' });
        }
        return;
      case 'SwarmAssign': {
        const id = seatFor(ev.agent);
        if (!PROFILES[id]) return;
        const title = short(ev.text, 180);
        const taskId = `live-${id}`;
        this.ctx.emit({
          type: 'task.upsert',
          task: {
            id: taskId, projectId: null, title, assignee: id, collaborators: [],
            status: 'running', progress: 20, dependsOn: [], effort: 0, createdAt: now(), source: 'user',
          },
        });
        this.patch(id, { currentTaskId: taskId, status: id === 'manager' ? 'working' : 'thinking' });
        this.log(id, 'task', title);
        return;
      }
      case 'Log':
      case 'Service': {
        const who = seatFor(ev.agent);
        const bad = /major|critical|moderate|error/.test(`${ev.severity ?? ''} ${ev.level ?? ''}`) || (ev.state && ev.state !== 'up');
        const text = ev.hook === 'Service' ? `${ev.name}: ${ev.state}` : short(ev.text, 110);
        this.log(who, bad ? 'error' : 'status', text);
        return;
      }
    }
  }
}
