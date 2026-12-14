#!/usr/bin/env node
// Live OpenBot agents -> Agent Office events on 127.0.0.1.
// Reads the local OpenBot database. Does not send messages or change agents.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { post } from './net.mjs';

const DBS = (process.env.OPENBOT_DBS || process.env.OPENBOT_DB || path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'OpenBot', 'openbot.db'))
  .split(',').map(s => s.trim()).filter(Boolean);
const PROJECT = process.env.AGENT_OFFICE_PROJECT
  || path.join(os.homedir(), 'OpenBot', 'Shared', 'agent-office-live');
const TEAM_FILE = path.join(PROJECT, '.agent-office.json');

const SQL = `
SELECT a.agent_id AS id, a.agent_json AS json,
  (SELECT t.status FROM projection_turns t
     JOIN projection_threads th ON th.thread_id = t.thread_id
     WHERE th.agent_id = a.agent_id
     ORDER BY t.started_at DESC LIMIT 1) AS turn_status,
  (SELECT th.title FROM projection_threads th
     WHERE th.agent_id = a.agent_id
     ORDER BY th.updated_at DESC LIMIT 1) AS title,
  (SELECT json_extract(m.message_json, '$.text')
     FROM projection_thread_messages m
     JOIN projection_threads th ON th.thread_id = m.thread_id
     WHERE th.agent_id = a.agent_id
       AND m.author = 'assistant' AND m.item_type = 'final_answer'
     ORDER BY m.created_at DESC LIMIT 1) AS reply,
  (SELECT m.item_type FROM projection_thread_messages m
     JOIN projection_threads th ON th.thread_id = m.thread_id
     WHERE th.agent_id = a.agent_id
     ORDER BY m.created_at DESC LIMIT 1) AS item,
  (SELECT COUNT(*) FROM agent_waits w
     WHERE w.agent_id = a.agent_id AND w.woken_at IS NULL) AS waits,
  (SELECT COALESCE(NULLIF(w.note, ''), NULLIF(w.request_text, ''), 'Onay veya cevap bekliyor')
     FROM agent_waits w
     WHERE w.agent_id = a.agent_id AND w.woken_at IS NULL
     ORDER BY w.created_at DESC LIMIT 1) AS ask
FROM projection_agents a
`;

const clip = (s, n = 140) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
};

function slug(name, id) {
  const map = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'c', Ğ: 'g', İ: 'i', Ö: 'o', Ş: 's', Ü: 'u' };
  const raw = [...String(name || '')].map((ch) => map[ch] || ch).join('');
  let s = raw.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (!s || s === 'manager') s = 'agent';
  return s;
}

function kindOf(name, title) {
  const n = `${name} ${title}`.toLocaleLowerCase('tr-TR');
  if (/director|görev|architect|borg/.test(n)) return 'backend';
  if (/whatsapp|telegram|sosyal|mesaj/.test(n)) return 'devops';
  if (/copy|research|search|planner|içerik/.test(n)) return 'docs';
  if (/bug|prototype|skill|rea|review|launch/.test(n)) return 'qa';
  if (/frontend|design|ux/.test(n)) return 'frontend';
  return 'data';
}

function readAgents() {
  const allAgents = [];
  const used = new Map();
  const usedNames = new Map();
  for (let di = 0; di < DBS.length; di++) {
    const dbPath = DBS[di];
    if (!fs.existsSync(dbPath)) continue;
    const db = new DatabaseSync(dbPath, { readOnly: true, timeout: 1500 });
    try {
      const rows = db.prepare(SQL).all().filter((r) => String(r.id || '').startsWith('agent-'));
      for (const row of rows) {
        let profile = {};
        try { profile = JSON.parse(row.json || '{}'); } catch { /* bad row */ }
        const rawName = clip(profile.name || 'agent', 40);
        const nameKey = rawName.trim().toLowerCase();
        const nameN = (usedNames.get(nameKey) || 0) + 1;
        usedNames.set(nameKey, nameN);
        const name = nameN === 1 ? rawName : `${rawName} ${nameN}`;
        const dbSuffix = DBS.length > 1 ? `-${di}` : '';
        let id = slug(name, row.id) + dbSuffix;
        if (used.has(id)) id = `${id}-${String(row.id).slice(-4)}`;
        used.set(id, true);
        const turn = String(row.turn_status || '');
        const running = turn === 'running';
        const waiting = Number(row.waits) > 0;
        const failed = turn === 'failed' || turn === 'interrupted';
        const status = waiting ? 'wait' : running ? 'work' : failed ? 'error' : 'rest';
        const error = turn === 'interrupted' ? 'Tur yarıda kesildi.' : turn === 'failed' ? 'Son tur hata ile bitti.' : '';
        allAgents.push({
          openbotId: String(row.id),
          id,
          name: DBS.length > 1 ? `${name} (P${di + 1})` : name,
          kind: kindOf(name, profile.title || ''),
          role: clip(profile.title || '', 80),
          status,
          task: clip(row.title || '', 100),
          reply: failed ? '' : clip(row.reply || '', 700),
          ask: waiting ? clip(row.ask || 'Onay veya cevap bekliyor', 160) : '',
          error,
          item: String(row.item || 'edit'),
          _dbIndex: di,
          _dbPath: dbPath,
        });
      }
    } finally {
      db.close();
    }
  }
  return allAgents;
}

function writeTeam(agents) {
  fs.mkdirSync(PROJECT, { recursive: true });
  const body = {
    team: agents.map((a) => ({ id: a.id, name: a.name, kind: a.kind, role: a.role, openbotId: a.openbotId, dbIndex: a._dbIndex ?? 0 })),
    docker: false,
    logs: [],
    source: 'openbot',
    multiProject: DBS.length > 1,
    dbCount: DBS.length,
  };
  const next = JSON.stringify(body, null, 2);
  const prev = fs.existsSync(TEAM_FILE) ? fs.readFileSync(TEAM_FILE, 'utf8') : '';
  if (prev !== next) fs.writeFileSync(TEAM_FILE, next);
}

const toolOf = (item) => {
  const i = String(item || '').toLowerCase();
  if (i.includes('bash') || i === 'cmd') return 'Bash';
  if (i.includes('read') || i.includes('grep')) return 'Read';
  if (i.includes('question') || i === 'ask') return 'Ask';
  if (i.includes('agent') || i.includes('delegate')) return 'Agent';
  return 'Edit';
};

const seen = new Map();
let lastPresence = '';

// Performance metrics per agent
const metrics = new Map();
function getMetrics(id) {
  if (!metrics.has(id)) {
    metrics.set(id, { turns: 0, errors: 0, retries: 0, lastActive: null, totalActiveMs: 0, activeSince: null });
  }
  return metrics.get(id);
}

// Auto-retry config (disabled by default to avoid spamming agents/chats)
const CONTROL_FILE = path.join(PROJECT, '.bridge-control.json');
function readControl() {
  try { return JSON.parse(fs.readFileSync(CONTROL_FILE, 'utf8')); } catch { return {}; }
}
let control = readControl();
let controlAt = 0;
const maxRetries = () => {
  const now = Date.now();
  if (now - controlAt > 3000) { control = readControl(); controlAt = now; }
  const v = control.autoRetryMax;
  if (Number.isFinite(Number(v))) return Math.max(0, Number(v));
  return Math.max(0, Number(process.env.OFFICE_AUTO_RETRY_MAX ?? 0));
};
const RETRY_COOLDOWN_MS = 30000; // 30 seconds
const retryTimers = new Map();

async function tick() {
  const agents = readAgents();
  writeTeam(agents);
  const events = [];
  const ids = new Set(agents.map((a) => a.id));
  for (const id of [...seen.keys()]) {
    if (!ids.has(id)) {
      events.push({ hook: 'SubagentStop', agent_type: id, agent_id: seen.get(id).openbotId });
      seen.delete(id);
    }
  }
  for (const a of agents) {
    const prev = seen.get(a.id);
    const sig = `${a.status}|${a.task}|${a.item}`;
    const m = getMetrics(a.id);

    // Track metrics
    if (a.status === 'work' || a.status === 'wait') {
      if (!m.activeSince) m.activeSince = Date.now();
      m.turns++;
    } else {
      if (m.activeSince) {
        m.totalActiveMs += Date.now() - m.activeSince;
        m.activeSince = null;
      }
    }
    if (a.status === 'error') m.errors++;

    // Auto-retry: if agent errored and hasn't exceeded max retries
    const MAX_RETRIES = maxRetries();
    if (MAX_RETRIES > 0 && a.status === 'error' && m.retries < MAX_RETRIES) {
      if (!retryTimers.has(a.id)) {
        const timer = setTimeout(async () => {
          try {
            const root = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'OpenBot', 'automation');
            const url = fs.readFileSync(path.join(root, 'url'), 'utf8').trim().replace(/\/$/, '');
            const token = fs.readFileSync(path.join(root, 'token'), 'utf8').trim();
            if (url && token) {
              await fetch(`${url}/v1/agents/${encodeURIComponent(a.openbotId)}/messages`, {
                method: 'POST',
                headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
                body: JSON.stringify({ text: 'Son görev hata ile sonlandı. Lütfen tekrar deneyin.', clientMessageId: `office-retry:${Date.now()}` }),
              });
              m.retries++;
              console.log(`Auto-retry sent to ${a.name} (attempt ${m.retries}/${MAX_RETRIES})`);
            }
          } catch (e) {
            console.error(`Auto-retry failed for ${a.name}: ${e.message}`);
          }
          retryTimers.delete(a.id);
        }, RETRY_COOLDOWN_MS);
        retryTimers.set(a.id, timer);
      }
    } else if (a.status === 'work' || a.status === 'wait') {
      // Reset retry count on successful work
      m.retries = 0;
      if (retryTimers.has(a.id)) {
        clearTimeout(retryTimers.get(a.id));
        retryTimers.delete(a.id);
      }
    }

    if (!prev) {
      if (a.status === 'work' || a.status === 'wait') {
        events.push({ hook: 'SubagentStart', agent_type: a.id, agent_id: a.openbotId });
        events.push({
          hook: 'PreToolUse', agent_type: a.id, agent_id: a.openbotId, tool: toolOf(a.item),
          input: { description: a.task || a.name, subagent_type: a.id },
        });
      }
    } else if (prev.sig !== sig) {
      if ((a.status === 'work' || a.status === 'wait') && prev.status !== 'work' && prev.status !== 'wait') {
        events.push({ hook: 'SubagentStart', agent_type: a.id, agent_id: a.openbotId });
      }
      if (a.status === 'work' || a.status === 'wait') {
        events.push({
          hook: 'PreToolUse', agent_type: a.id, agent_id: a.openbotId, tool: toolOf(a.item),
          input: { description: a.task || a.status, subagent_type: a.id },
        });
      }
    }
    seen.set(a.id, { sig, status: a.status, openbotId: a.openbotId });

    // Include metrics in presence
    a.metrics = {
      turns: m.turns,
      errors: m.errors,
      retries: m.retries,
      totalActiveMs: m.totalActiveMs + (m.activeSince ? Date.now() - m.activeSince : 0),
    };
  }
  const people = agents.map((a) => ({
    id: a.id, name: a.name, status: a.status, task: a.task || '',
    reply: a.reply || '', ask: a.ask || '', error: a.error || '', openbotId: a.openbotId,
    metrics: a.metrics || { turns: 0, errors: 0, retries: 0, totalActiveMs: 0 },
    dbIndex: a._dbIndex ?? 0,
  }));
  const presenceSig = people.map((p) => `${p.id}|${p.status}|${p.task}|${p.ask}|${p.reply}|${p.error}`).join('\n');
  if (presenceSig !== lastPresence) {
    lastPresence = presenceSig;
    events.push({ hook: 'Presence', people });
  }
  if (events.length) await post(events);
  return agents.length;
}

const director = () => {
  /* director keeps their own room; the office manager seat is the local session */
};

await post({ hook: 'SessionStart', cwd: PROJECT, source: 'openbot' });
director();
let fails = 0;
for (;;) {
  try {
    const n = await tick();
    if (fails) console.log(`bridge ok, ${n} agents`);
    fails = 0;
  } catch (err) {
    fails += 1;
    if (fails === 1 || fails % 15 === 0) console.error(`bridge: ${err.message}`);
  }
  await new Promise((r) => setTimeout(r, 2000));
}
