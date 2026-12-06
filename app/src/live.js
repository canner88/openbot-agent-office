// Live rejim: Claude Code hook'lari, Docker, terminal va log fayllardan kelgan hodisalarni
// agent harakatiga aylantiradi.
import { useOffice, positions } from './store.js';
import { fromLegacy, isLevel, severityOf } from './severity.js';
import { tr } from './i18n.js';
import { personName } from './crew.js';

// Ofis serverning o'zidan ochilsa — o'sha manzil; Vite dev serverdan ochilsa — 4777 port
// Ofis serverining o'zidan ochilgan bo'lsa — o'sha manzil. Vite dev (5173) yoki fayldan ochilsa —
// serverni qidiramiz: 127.0.0.1 / localhost, port 4777…4790.
const served = !(location.port === '5173' || location.protocol === 'file:');
export let SERVER = served ? location.origin : 'http://127.0.0.1:4777';
let resolving = null;
export function resolveServer() {
  if (served) return Promise.resolve(SERVER);
  resolving ??= (async () => {
    const bases = [];
    for (let p = 4777; p <= 4790; p++) for (const h of ['127.0.0.1', 'localhost']) bases.push(`http://${h}:${p}`);
    const found = await new Promise((resolve) => {
      let left = bases.length;
      for (const b of bases) {
        fetch(`${b}/health`, { signal: AbortSignal.timeout(1200) })
          .then((r) => r.json()).then((j) => (j?.name === 'agent-office' ? resolve(b) : --left || resolve(null)))
          .catch(() => --left || resolve(null));
      }
    });
    resolving = null;
    if (found) SERVER = found;
    return SERVER;
  })();
  return resolving;
}
const S = () => useOffice.getState();
const SPAWN_TOOLS = new Set(['Task', 'Agent']);
const short = (s, n = 60) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s ?? '');
const base = (p) => (p ? p.split(/[\\/]/).pop() : '');
const firstLine = (s) => (s || '').split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 2).join(' · ');

function describe(tool, input = {}) {
  if (input.file_path) return `${tool} ${base(input.file_path)}`;
  if (input.command) return `${tool} ${short(input.command, 48)}`;
  if (input.pattern) return `${tool} "${short(input.pattern, 30)}"`;
  if (input.url) return `${tool} ${short(input.url, 40)}`;
  if (input.query) return `${tool} "${short(input.query, 36)}"`;
  return tool || tr('action');
}

// Plugin agentlari "agent-office:backend" ko'rinishida keladi — ofisda "backend"
const norm = (n) => (n ? String(n).split(':').pop() : n);
const seatOf = (n) => {
  const id = norm(n);
  if (!id) return id;
  if (id === 'main' || id === 'director') return 'manager';
  return id;
};

const lastReply = new Map();
let primed = false;

function applyPresence(list) {
  if (!Array.isArray(list)) return;
  const announce = primed;
  for (const p of list) {
    const id = seatOf(p.id);
    if (!id) continue;
    if (id !== 'manager') S().ensureAgent(id);
    const a = S().agents[id];
    if (!a) continue;
    if (p.name && (id !== 'manager' || p.id === 'director')) S().patch(id, { name: p.name });
    const working = p.status === 'work' || p.status === 'wait';
    const failed = p.status === 'error';
    const reply = failed ? '' : String(p.reply || '');
    const error = failed ? (p.error || 'Son tur hata ile bitti.') : '';
    const stay = working || failed || !!reply;
    if (stay) {
      const d = S().layout.desks[a.deskId];
      if (d && positions[id]) { positions[id].x = d.seat[0]; positions[id].z = d.seat[1]; positions[id].rot = Math.PI; }
    }
    const prevReply = lastReply.get(id) || '';
    if (stay) {
      S().patch(id, {
        state: failed ? 'error' : working ? 'working' : 'idle',
        task: working ? (p.task || a.task) : '',
        reply, error, live: p.status || 'rest', path: [], after: null,
      });
    } else if (a.state === 'working' || a.state === 'error') {
      S().patch(id, { state: 'idle', task: '', reply: '', error: '', live: p.status || 'rest', path: [], after: null });
    } else {
      S().patch(id, { live: p.status || 'rest' });
    }
    if (announce && reply && reply !== prevReply) {
      S().say(id, short(reply, 90), 7000, 'ok');
      S().log(id, short(reply, 120));
    }
    lastReply.set(id, reply);
  }
  if (list.length) primed = true;
}

let running = []; // ishga tushgan sub-agentlar (agent_type kelmasa zaxira): { id, agent, session, async }
// Bir nechta sessiya (masalan Claude Code va Codex) bir ofisga yozadi: zaxira faqat o'sha sessiya ichida.
const sameSession = (e) => (r) => !e.session_id || !r.session || r.session === e.session_id;
const lastOf = (e, list = running) => list.filter(sameSession(e)).at(-1);
// a background sub-agent always sends agent_type; the fallback is only for foreground ones
const actorOf = (e) => seatOf(e.agent_type) || lastOf(e, running.filter((r) => !r.async))?.agent || 'manager';

function startSub(agent, task) {
  const id = seatOf(agent);
  const s = S();
  s.ensureAgent(id);
  const a = S().agents[id];
  if (!a) return;
  if (a.state === 'working' || (a.state === 'walking' && a.after?.state === 'working')) return;
  S().patch(id, { task });
  S().goToDesk(id, { state: 'working' });
  S().log(id, tr('Took a task: {task}', { task }));
}

function finishSub(agent) {
  const s = S();
  if (!s.agents[agent]) return;
  s.log(agent, tr('✓ Task done'));
  s.say(agent, tr('Done!'), 2500, 'ok');
  s.patch(agent, { task: '' });
  setTimeout(() => S().goToLounge(agent), 1200);
}

export function handleEvent(e) {
  const s = S();
  const hook = e.hook ?? e.hook_event_name;
  const tool = e.tool ?? e.tool_name;
  const input = e.input ?? e.tool_input ?? {};
  // Which tool the event came from. The CLAUDE / CODEX tag appears only once Codex has been seen,
  // so a Claude-only office looks exactly as before.
  const src = e.source === 'codex' ? 'codex' : 'claude';
  if (src === 'codex' && !useOffice.getState().codexSeen) useOffice.setState({ codexSeen: true });
  const mark = (id) => { const a = id && S().agents[id]; if (a && a.source !== src) S().patch(id, { source: src }); };

  switch (hook) {
    case 'Team': {
      if (Array.isArray(e.team)) s.setTeam(e.team);
      break;
    }
    case 'Settings': {
      if (e.severity) s.setServerSeverity(e.severity);
      break;
    }
    case 'Snapshot': {
      if (e.severity) s.setServerSeverity(e.severity);
      if (e.project) useOffice.setState({ project: e.project });
      if (Array.isArray(e.team)) s.setTeam(e.team, { replace: true });
      applyPresence(e.presence);
      for (const sv of e.services || []) s.setService(sv);
      for (const l of (e.logs || []).slice(-15)) S().ensureAgent(l.agent) && S().log(l.agent, l.text, l.level, l.source);
      break;
    }
    case 'Presence': applyPresence(e.people); break;
    case 'Service': s.setService(e); break;
    case 'Log': {
      const id = seatOf(e.agent) || 'devops';
      s.ensureAgent(id);
      // yangi server `severity` yuboradi; eskisi faqat `level`
      const sev = isLevel(e.severity) ? e.severity : fromLegacy(e.level);
      if (sev === 'info') S().log(id, e.text, 'info', e.source, { key: e.key, count: e.count });
      else S().alert(id, sev, short(e.text, 110), e.source, { key: e.key, count: e.count });
      break;
    }
    case 'SessionStart': {
      // faqat shu sessiyaning sub-agentlari unutiladi; boshqa sessiya ishlayotgan bo'lishi mumkin
      running = running.filter((r) => !sameSession(e)(r));
      s.goToDesk('manager', { state: 'idle' });
      mark('manager');
      s.say('manager', tr('Session started'));
      s.log('manager', tr('Session started'));
      break;
    }
    case 'SessionEnd': {
      s.setState('manager', 'idle');
      s.say('manager', tr('Session closed 👋'));
      s.log('manager', tr('Session closed'));
      break;
    }
    case 'UserPromptSubmit': {
      // a background sub-agent reporting back arrives as a prompt; it is not a new request
      if (/^\s*<(task-notification|agent-message)\b/.test(e.prompt || '')) break;
      const p = short(e.prompt, 80) || tr('New request');
      s.goToDesk('manager', { state: 'thinking' });
      mark('manager');
      s.patch('manager', { task: p });
      s.say('manager', p, 5000);
      s.log('manager', tr('Request: {p}', { p }));
      break;
    }
    case 'SubagentStart': {
      if (e.agent_type) { const id = seatOf(e.agent_type); startSub(id, S().agents[id]?.task || tr('Task')); mark(id); }
      break;
    }
    case 'PreToolUse': {
      if (SPAWN_TOOLS.has(tool)) {
        const agent = seatOf(input.subagent_type) || 'general-purpose';
        running.push({ id: e.tool_use_id, agent, session: e.session_id });
        const task = short(input.description || input.prompt, 50) || tr('Task');
        const who = seatOf(e.agent_type) || 'manager';
        const called = S().agents[agent]?.name || personName(agent);
        s.say(who, `${called}, ${task}`, 4000);
        s.log(who, tr('→ handed to {agent}: {task}', { agent: called, task }));
        startSub(agent, task);
        mark(agent);
        mark(seatOf(e.agent_type) || 'manager');
        break;
      }
      const who = actorOf(e);
      s.ensureAgent(who);
      mark(who);
      const what = describe(tool, input);
      const a = S().agents[who];
      const parked = a?.live === 'rest' || a?.live === 'error';
      if (!parked) {
        if (a.state === 'idle' && !a.down) S().goToDesk(who, { state: 'working' });
        else S().setState(who, 'working');
      }
      if (!S().isPanicking(who)) S().say(who, what, 2500);
      S().log(who, what);
      break;
    }
    case 'PostToolUse': {
      if (SPAWN_TOOLS.has(tool)) {
        const idx = running.findIndex((r) => r.id && r.id === e.tool_use_id);
        if (e.async) {
          // launched in the background: it keeps working and ends with SubagentStop
          if (idx >= 0) running[idx].async = true;
          break;
        }
        const last = idx >= 0 ? null : lastOf(e);
        const r = idx >= 0 ? running.splice(idx, 1)[0] : last ? running.splice(running.indexOf(last), 1)[0] : null;
        if (r) finishSub(r.agent);
        s.setState(seatOf(e.agent_type) || 'manager', 'thinking');
      } else if (e.stderr) {
        const who = actorOf(e);
        const sev = isLevel(e.stderr_severity) ? e.stderr_severity : fromLegacy(e.stderr_level ?? 'warn');
        if (sev === 'info') s.log(who, `stderr: ${short(e.stderr, 120)}`, 'info', 'stderr');
        else s.alert(who, sev, short(e.stderr, 90), 'stderr');
      }
      break;
    }
    case 'PostToolUseFailure': {
      if (e.is_interrupt) break;
      const who = actorOf(e);
      const sev = isLevel(e.severity) ? e.severity : (tool === 'Bash' ? 'major' : 'moderate');
      s.alert(who, sev, tr('{tool} failed: {err}', { tool, err: short(firstLine(e.error), 80) }), tool);
      if (SPAWN_TOOLS.has(tool)) {
        const idx = running.findIndex((r) => r.id && r.id === e.tool_use_id);
        const r = idx >= 0 ? running.splice(idx, 1)[0] : null;
        if (r) S().alert(r.agent, 'major', tr('Sub-agent ended with an error'), tool);
      }
      break;
    }
    case 'SubagentStop': {
      const who = seatOf(e.agent_type) || lastOf(e)?.agent;
      // a background sub-agent finishes here (a foreground one finishes at its PostToolUse)
      const idx = running.findIndex((r) => r.async && r.agent === who && sameSession(e)(r));
      if (idx >= 0) { running.splice(idx, 1); finishSub(who); }
      else if (who) s.log(who, tr('Sub-agent stopped'));
      break;
    }
    case 'Stop': {
      s.setState('manager', 'idle');
      s.patch('manager', { task: '' });
      s.say('manager', tr('Answer ready ✓'), 3000, 'ok');
      s.log('manager', tr('Answer ready'));
      break;
    }
    case 'StopFailure': {
      s.alert('manager', isLevel(e.severity) ? e.severity : 'major', tr('Answer failed: {err}', { err: short(firstLine(e.error), 70) || tr('API error') }), 'Claude');
      break;
    }
    default: break;
  }
}

let es = null;
export async function startLive() {
  stopLive();
  S().setConn('connecting');
  const base = await resolveServer();
  if (S().mode !== 'live') return;
  es = new EventSource(`${base}/events`);
  es.onopen = () => S().setConn('on');
  es.onerror = () => S().setConn('error');
  es.onmessage = (m) => { try { handleEvent(JSON.parse(m.data)); } catch (err) { console.warn(err); } };
}
export function stopLive() {
  if (es) { es.close(); es = null; }
  running = [];
  S().setConn('off');
}
