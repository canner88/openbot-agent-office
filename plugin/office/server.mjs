#!/usr/bin/env node
// Agent Office serveri:
//  - POST /event      hook'lar, run.mjs va kuzatuvchilardan hodisa qabul qiladi (bitta yoki massiv)
//  - GET  /events     brauzerga SSE oqimi
//  - GET  /           tayyor 3D ofis (ui/ papkasi)
//  - GET  /premium/    premium ofis (ui-premium/), /models/ — foydalanuvchining o'z kompyuterida qurilgan modellar
//  - GET  /health     holat
// Qo'shimcha: Docker konteynerlari va log fayllarini kuzatadi.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { HERE, UI_DIR, PREMIUM_UI_DIR, MODELS_DIR, premiumReady, loadConfig, resolveAgent, makeClassifier } from './common.mjs';
import { settingsFrom } from './severity.mjs';
import { PORTS, probe, writeState, clearState } from './net.mjs';
import { startDocker } from './watch-docker.mjs';
import { startFiles } from './watch-files.mjs';
import { computeTeam, signature } from './team.mjs';
import { jevVia, resultSettled, directorSentence, statusIsForThisSend } from './swarm-note.mjs';
import { listIssues, makeWorktree, openPullRequest } from './github-board.mjs';

const project = process.env.AGENT_OFFICE_PROJECT || process.cwd();
const config = loadConfig(project); // o'zgarganda joyida yangilanadi
let team = computeTeam(project, config);
const sev = makeClassifier(config); // xatolik darajalari va takrorlanish
const clients = new Set();
const services = new Map(); // id -> oxirgi Service hodisasi
const recentLogs = []; // yangi ulangan brauzer uchun oxirgi loglar

const presence = new Map();
const collabRooms = new Map(); // roomId -> Set of client res
const collabUsers = new Map(); // roomId -> Map of clientId -> userName
const CONTROL_FILE = path.join(project, '.bridge-control.json');

let bridgeChild = null;
const quiet = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 8000, windowsHide: true };
let bridgeScan = { at: 0, pids: [] };
function bridgePids() {
  const found = [];
  // The handle we started is enough. Asking Windows opens a command window.
  if (bridgeChild && bridgeChild.pid && !bridgeChild.killed) {
    try { process.kill(bridgeChild.pid, 0); found.push(bridgeChild.pid); } catch { /* exited */ }
  }
  if (found.length) return found.filter((n) => n !== process.pid);
  const now = Date.now();
  if (now - bridgeScan.at < 60_000) return bridgeScan.pids.filter((n) => n !== process.pid);
  bridgeScan.at = now;
  try {
    if (process.platform === 'win32') {
      const ps = "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -match 'openbot-bridge' } | Select-Object -ExpandProperty ProcessId";
      const out = execSync('powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -Command "' + ps + '"', quiet);
      for (const v of out.split(/\r?\n/)) { const n = Number(String(v).trim()); if (Number.isFinite(n) && n > 0) found.push(n); }
    } else {
      const out = execSync('ps -eo pid,args', quiet);
      for (const line of out.split(/\n/)) { if (line.includes('openbot-bridge.mjs')) { const m = line.trim().match(/^(\d+)/); if (m) found.push(Number(m[1])); } }
    }
  } catch { /* hidden, and empty if the lookup fails */ }
  bridgeScan.pids = [...new Set(found)].filter((n) => n && n > 0 && n !== process.pid);
  return bridgeScan.pids;
}
function stopBridge() {
  const pids = bridgePids();
  for (const pid of pids) { try { process.kill(pid, 'SIGTERM'); } catch {} }
  if (process.platform === 'win32') { for (const pid of pids) { try { execSync('taskkill /PID ' + pid + ' /F', { stdio: 'ignore', timeout: 5000, windowsHide: true }); } catch {} } }
  if (bridgeChild && !bridgeChild.killed) { try { bridgeChild.kill(); } catch {} }
  bridgeChild = null;
  return pids.length;
}
function startBridge() {
  stopBridge();
  const script = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/,'')), 'openbot-bridge.mjs');
  const env = { ...process.env, AGENT_OFFICE_PROJECT: project, AGENT_OFFICE_URL: (listening?.urls?.[0] || 'http://127.0.0.1:4777') };
  bridgeChild = spawn(process.execPath, [script], { cwd: path.resolve(path.dirname(script), '..'), env, detached: true, stdio: 'ignore', windowsHide: true });
  bridgeChild.unref();
  return bridgeChild.pid;
}
const swarmRuns = new Map();
const OPENBOT_DB = process.env.OPENBOT_DB || path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'OpenBot', 'openbot.db');

function readJson(file, fallback = {}) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}
function readBody(req, limit = 64_000) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > limit) { req.destroy(); reject(new Error('too large')); } });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}
function openbotAutomation() {
  const root = path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'OpenBot', 'automation');
  try {
    const url = fs.readFileSync(path.join(root, 'url'), 'utf8').trim().replace(/\/$/, '');
    const token = fs.readFileSync(path.join(root, 'token'), 'utf8').trim();
    return url && token ? { url, token } : null;
  } catch { return null; }
}
async function askOpenBot(id, text) {
  const auth = openbotAutomation();
  if (!auth) return { ok: false, status: 503, error: 'OpenBot bağlantısı yok.' };
  const r = await fetch(`${auth.url}/v1/agents/${encodeURIComponent(id)}/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${auth.token}` },
    body: JSON.stringify({ text, clientMessageId: `office:${Date.now()}:${Math.random().toString(36).slice(2, 8)}` }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return { ok: false, status: r.status, error: j.error || j.message || 'Gönderilemedi.' };
  return { ok: true, status: r.status, data: j };
}

function pickAgentsForGoal(goal, pool, requested = [], max = 4) {
  const byId = new Set(requested);
  let chosen = requested.length ? pool.filter((t) => byId.has(t.id) || byId.has(t.openbotId)) : [];
  if (chosen.length) return chosen.slice(0, max);
  const g = goal.toLowerCase();
  const score = (t) => {
    const hay = (t.id + ' ' + t.name + ' ' + (t.role || '') + ' ' + (t.kind || '')).toLowerCase();
    let sc = 0;
    const bump = (words, n) => { for (const w of words) if (g.includes(w) || hay.includes(w)) sc += n; };
    bump(['ui', 'arayuz', 'tasarim', 'frontend', 'react', 'css'], hay.match(/frontend|ui|design/) ? 4 : 0);
    bump(['backend', 'api', 'server', 'db', 'veri'], hay.match(/backend|api/) ? 4 : 0);
    bump(['test', 'hata', 'bug', 'qa'], hay.match(/qa|test/) ? 4 : 0);
    bump(['guvenlik', 'security', 'siber'], hay.match(/security/) ? 4 : 0);
    bump(['deploy', 'devops', 'build'], hay.match(/devops|build/) ? 4 : 0);
    bump(['doc', 'dokum', 'belge'], hay.match(/docs|doc/) ? 4 : 0);
    bump(['plan', 'mimar', 'architect'], hay.match(/architect|manager/) ? 3 : 0);
    for (const w of g.split(/[^a-zA-Z0-9]+/).filter(x => x.length > 3)) if (hay.includes(w)) sc += 2;
    if (t.id === 'manager') sc -= 2;
    return sc;
  };
  const ranked = [...pool].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
  const top = ranked.filter((t) => score(t) > 0).slice(0, max);
  return (top.length ? top : ranked.filter((t) => t.id !== 'manager').slice(0, max));
}

function typesafeKey() {
  const key = process.env.TYPESAFE_API_KEY;
  return key && String(key).trim() ? String(key).trim() : '';
}

// Jev picks the owner and how many helpers. Keyword ranking stays the fallback.
async function jevPickAgents(goal, pool, max = 4) {
  const keyword = pickAgentsForGoal(goal, pool, [], max);
  const key = typesafeKey();
  if (!key || !pool.length) return { agents: keyword, via: 'keyword', slices: [] };
  const shortlist = pickAgentsForGoal(goal, pool, [], Math.min(8, Math.max(max, 4)));
  const criteria = {};
  for (const agent of shortlist) {
    criteria[String(agent.id)] = agent.name + '. ' + String(agent.role || agent.kind || 'genel').slice(0, 160);
  }
  criteria.none = 'None of these agents should own this goal.';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const response = await fetch('https://api.typesafe.ai/v1/systemone', {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: 'jev-latest',
        state: {
          goal: String(goal).slice(0, 2000),
          agents: shortlist.map((agent) => ({ id: agent.id, name: agent.name, role: String(agent.role || agent.kind || '').slice(0, 160) })),
        },
        questions: {
          owner: {
            type: 'choice',
            instructions: 'Which agent should own this goal? Pick none when nobody is a real fit.',
            criteria,
          },
          breadth: {
            type: 'score',
            instructions: 'How many of these agents should work on the goal together?',
            criteria: ['One specialist is enough', 'Two complementary agents', 'A small group of three', 'Four or more specialists'],
          },
          plan: {
            type: 'noul',
            instructions: 'Does this goal need a planning slice before anyone builds?',
            criteria: { true: 'The goal is broad enough that someone should write the approach first.', false: 'The goal is already one concrete change.' },
          },
          screen: {
            type: 'noul',
            instructions: 'Does this goal need a visible interface change?',
            criteria: { true: 'A person would see a new or changed screen.', false: 'No screen or layout change is required.' },
          },
          logic: {
            type: 'noul',
            instructions: 'Does this goal need data, server, or rules work behind the screen?',
            criteria: { true: 'Information is stored, fetched, or decided by the system.', false: 'There is no data or server work.' },
          },
          check: {
            type: 'noul',
            instructions: 'Does this goal need a separate check that the result works?',
            criteria: { true: 'Someone should verify the result after it is built.', false: 'A separate check would not add anything.' },
          },
        },
      }),
    });
    if (!response.ok) return { agents: keyword, via: 'keyword', slices: [] };
    const body = await response.json();
    const owner = body.answers?.owner?.choice;
    const confidence = Number(body.answers?.owner?.confidence || 0);
    const breadth = Number(body.answers?.breadth?.score);
    const count = Number.isFinite(breadth) ? Math.max(1, Math.min(max, Math.round(breadth) + 1)) : keyword.length;
    const slices = ['screen', 'logic', 'check', 'plan']
      .map((id) => ({ id, noul: Number(body.answers?.[id]?.noul) }))
      .filter((slice) => slice.noul >= 0.6)
      .sort((a, b) => b.noul - a.noul)
      .slice(0, 4);
    const via = jevVia(owner, confidence);
    const score = Number.isFinite(confidence) ? confidence : 0;
    if (via === 'unsure') return { agents: keyword.slice(0, Math.max(count, slices.length || 1)), via, slices, confidence: score };
    const chosen = shortlist.find((agent) => agent.id === owner);
    if (!chosen) return { agents: keyword.slice(0, Math.max(count, slices.length || 1)), via: 'unsure', slices, confidence: score };
    const rest = shortlist.filter((agent) => agent.id !== chosen.id);
    return { agents: [chosen, ...rest].slice(0, Math.max(count, slices.length || 1)), via: 'jev', slices, confidence: score };
  } catch {
    return { agents: keyword, via: 'keyword', slices: [] };
  } finally {
    clearTimeout(timer);
  }
}

function splitGoal(goal) {
  const parts = goal.split(/\n+|;|(?:\d+[.)]\s+)/).map((x) => x.trim()).filter(Boolean);
  if (parts.length > 1) return parts.slice(0, 8);
  const ands = goal.split(/\s+ve\s+|\s+and\s+|,\s+/).map((x) => x.trim()).filter((x) => x.length > 12);
  if (ands.length > 1 && ands.length <= 6) return ands;
  return [goal.trim()];
}

const JEV_SLICES = {
  plan: { task: 'Planı ve sınırları yaz', why: 'Jev bunu plan parçası saydı', match: /architect|manager|research|plan/ },
  screen: { task: 'Görünen arayüzü yap', why: 'Jev bunu ekran işi saydı', match: /frontend|ui|design|css/ },
  logic: { task: 'Veri ve sunucu tarafını yap', why: 'Jev bunu veri ve sunucu işi saydı', match: /backend|api|data|server/ },
  check: { task: 'Sonucun çalıştığını kontrol et', why: 'Jev bunu kontrol işi saydı', match: /qa|test|security/ },
};

function planFromSlices(goal, workers, slices) {
  const used = new Set();
  const hay = (agent) => (agent.id + ' ' + agent.name + ' ' + (agent.role || '') + ' ' + (agent.kind || '')).toLowerCase();
  return slices.map((slice) => {
    const spec = JEV_SLICES[slice.id];
    const free = workers.filter((agent) => !used.has(agent.id));
    const agent = free.find((item) => spec.match.test(hay(item))) || free[0] || workers[0];
    if (agent) used.add(agent.id);
    return {
      agent,
      task: spec.task + ': ' + String(goal).replace(/\s+/g, ' ').trim().slice(0, 160),
      why: spec.why,
    };
  }).filter((item) => item.agent);
}

function blueprintToTasks(blueprint) {
  const lines = String(blueprint || '').split(/\n/).map((l) => l.replace(/^[\s\-#*•\d.)]+/, '').trim()).filter(Boolean);
  const tasks = [];
  for (const l of lines) {
    if (l.length < 4) continue;
    if (/^https?:\/\//i.test(l)) { tasks.push('Mavi plani incele: ' + l); continue; }
    tasks.push(l);
  }
  if (!tasks.length && blueprint.trim()) tasks.push('Mavi plani analiz et ve uygulanabilir adimlara bol: ' + blueprint.trim().slice(0, 200));
  return tasks.slice(0, 10);
}


function extractEvidence(text) {
  const t = String(text || '');
  const paths = [...new Set((t.match(/[A-Za-z]:\\[^\s"']+|\/(?:[A-Za-z0-9._-]+\/)+[A-Za-z0-9._-]+/g) || []).map(x=>x.trim().replace(/[),.;]+$/,'')))].slice(0,8);
  const urls = [...new Set((t.match(/https?:\/\/[^\s"')]+/g) || []).map(x=>x.replace(/[),.;]+$/,'')))].slice(0,6);
  const diff = /(^diff --git|^@@|^\+\+\+ |^--- )/m.test(t) || t.includes(String.fromCharCode(96,96,96)+'diff');
  return { paths, urls, diff };
}

function normPath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}
function claimPaths(plan) {
  const owner = new Map();
  const locks = [];
  const conflicts = [];
  for (const p of plan) {
    const paths = [...new Set(extractEvidence(p.task).paths.map(normPath))].filter(Boolean);
    const blocked = [];
    for (const pathKey of paths) {
      const prev = owner.get(pathKey);
      if (prev && prev !== p.agentName) {
        blocked.push(pathKey);
        conflicts.push({ path: pathKey, owners: [prev, p.agentName], locked: true });
      } else if (!prev) {
        owner.set(pathKey, p.agentName);
        locks.push({ path: pathKey, owner: p.agentName, locked: true });
      }
    }
    if (blocked.length) p.task += '\nKilit: bu dosyalara dokunma, sahibi baska ajan: ' + blocked.join(', ');
  }
  return { locks, conflicts };
}
function detectConflicts(run) {
  const byPath = new Map();
  for (const r of (run.results || [])) {
    const ev = r.evidence || extractEvidence(r.latest?.lastReply || '');
    r.evidence = ev;
    for (const p of (ev.paths || [])) {
      const key = normPath(p);
      const arr = byPath.get(key) || []; arr.push(r.agentName || r.agentId); byPath.set(key, arr);
    }
  }
  for (const l of (run.assignmentLocks || [])) {
    const key = normPath(l.path);
    const arr = byPath.get(key) || [];
    if (l.owner) arr.push(l.owner);
    byPath.set(key, arr);
  }
  const conflicts = [];
  const locks = [];
  for (const [pathKey, owners] of byPath.entries()) {
    const uniq = [...new Set(owners)];
    if (uniq.length > 1) conflicts.push({ path: pathKey, owners: uniq, locked: true });
    else locks.push({ path: pathKey, owner: uniq[0], locked: true });
  }
  run.conflicts = conflicts;
  run.locks = locks;
  return conflicts;
}

function hasPathConflict(run, agentName, taskText) {
  const text = String(taskText || '');
  for (const c of (run.conflicts || [])) {
    if (text.includes(c.path) && !c.owners.includes(agentName)) return c;
  }
  for (const l of (run.locks || [])) {
    if (text.includes(l.path) && l.owner !== agentName) return { path: l.path, owners: [l.owner, agentName], locked: true };
  }
  return null;
}

async function fetchBlueprint(url) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error('Sadece http/https URL desteklenir.');
  const r = await fetch(u.toString(), { redirect: 'follow', headers: { 'user-agent': 'AgentOfficeBlueprint/1.0' } });
  const ct = (r.headers.get('content-type') || '').toLowerCase();
  const buf = Buffer.from(await r.arrayBuffer());
  if (ct.includes('image/')) {
    const b64 = buf.toString('base64').slice(0, 120000); // cap
    return { kind: 'image', url: u.toString(), contentType: ct, bytes: buf.length, dataUrl: 'data:' + ct + ';base64,' + b64, text: '' };
  }
  const html = buf.toString('utf8').slice(0, 200000);
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [,''])[1].replace(/\s+/g,' ').trim().slice(0,160);
  const headings = [...html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)].map(m => m[1].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()).filter(Boolean).slice(0,20);
  const buttons = [...html.matchAll(/<(button|a)[^>]*>([\s\S]*?)<\/(button|a)>/gi)].map(m => m[2].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()).filter(t=>t && t.length<=60).slice(0,30);
  const nav = [...html.matchAll(/<nav[\s\S]*?<\/nav>/gi)].map(m=>m[0].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()).filter(Boolean).slice(0,5);
  const text = html.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim().slice(0, 6000);
  return { kind: 'html', url: u.toString(), contentType: ct, bytes: buf.length, title, headings, buttons, nav, text };
}

function runPs(script, ms = 8000) {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true });
    let out = '';
    let err = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('timeout')); }, ms);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out.trim());
      else reject(new Error(err.trim() || 'powershell'));
    });
  });
}
function textFromGrid(raw) {
  const rows = String(raw || '').trim().split(';').map((line) => line.split(',').map(Number)).filter((r) => r.length > 2 && r.every((n) => Number.isFinite(n)));
  if (rows.length < 4) return null;
  const w = rows[0].length;
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const rowMean = rows.map(mean);
  const q = Math.floor(rows.length / 4);
  const top = mean(rowMean.slice(0, q));
  const mid = mean(rowMean.slice(q, q * 3));
  const bot = mean(rowMean.slice(q * 3));
  const left = mean(rows.flatMap((r) => r.slice(0, Math.max(1, Math.floor(w * 0.22)))));
  const rest = mean(rows.flatMap((r) => r.slice(Math.floor(w * 0.22))));
  const lines = [];
  lines.push(Math.abs(top - mid) > 18 ? 'Ust serit: sayfanin ustunde ayri bir bant var.' : 'Ust serit yok; icerik yukaridan basliyor.');
  lines.push(Math.abs(left - rest) > 15 ? 'Sol sutun: kenarda menu veya yan panel var.' : 'Yan panel yok; tek ana alan.');
  lines.push('Ana icerik ortada.');
  lines.push(Math.abs(bot - mid) > 18 ? 'Alt serit var.' : 'Ayri altbilgi seridi yok.');
  return lines.join('\n');
}
async function layoutOfImage(buf) {
  const file = path.join(os.tmpdir(), `ao-shot-${Date.now()}-${Math.random().toString(36).slice(2)}.bin`);
  fs.writeFileSync(file, buf);
  const psPath = file.replace(/'/g, "''");
  try {
    const grid = await runPs(`
Add-Type -AssemblyName System.Drawing
$img = [System.Drawing.Bitmap]::FromFile('${psPath}')
$w = 36; $h = 20
$rows = New-Object System.Collections.Generic.List[string]
for ($y = 0; $y -lt $h; $y++) {
  $vals = @()
  $py = [int]($y * ($img.Height - 1) / ($h - 1))
  for ($x = 0; $x -lt $w; $x++) {
    $px = $img.GetPixel([int]($x * ($img.Width - 1) / ($w - 1)), $py)
    $vals += [int](($px.R + $px.G + $px.B) / 3)
  }
  $rows.Add(($vals -join ','))
}
$img.Dispose()
$rows -join ';'
`);
    return textFromGrid(grid);
  } catch {
    return null;
  } finally {
    fs.rm(file, { force: true }, () => {});
  }
}
async function describeImage(dataUrl) {
  const raw = String(dataUrl || '');
  const b64 = raw.includes(',') ? raw.slice(raw.indexOf(',') + 1) : raw;
  if (b64.length < 40 || b64.length > 4_000_000) return null;
  let buf;
  try { buf = Buffer.from(b64, 'base64'); } catch { return null; }
  if (buf.length < 24) return null;
  const pixels = await layoutOfImage(buf);
  let modelText = '';
  let model = '';
  try {
    const r = await fetch('http://127.0.0.1:11434/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: 'qwen4:latest',
        stream: false,
        messages: [{ role: 'user', content: 'Bu bir arayuz ekran goruntusu. Yalnizca gorunen yapiyi Turkce kisa maddelerle yaz: ust bolum, menu, ana icerik, dugmeler, yan panel veya altbilgi. Uydurma.', images: [b64] }],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (r.ok) {
      const j = await r.json();
      modelText = String(j.message?.content || '').trim();
      if (modelText) model = 'qwen4:latest';
    }
  } catch { /* piksel yerlesimi yeter */ }
  const text = (modelText.length > 40 ? modelText : pixels) || '';
  if (!text) return null;
  return { model: model || (pixels ? 'pixels' : ''), text: text.slice(0, 4000) };
}
function rebuildTasks(capture, url) {
  const tasks = [];
  const fileLine = 'Yanitinin ilk satiri yazdigin dosyanin tam yolu olsun. Ikinci satir kisa degisiklik ozeti.';
  if (capture?.kind === 'image') {
    const lines = String(capture.text || '').split(/\n+/).map((s) => s.replace(/^[\s\-*0-9.)]+/, '').trim()).filter((s) => s.length > 8);
    if (lines.length) {
      tasks.push(`Ekran goruntusundeki sayfayi yeniden kur. Yapi: ${lines[0]}. ${fileLine}`);
      for (const line of lines.slice(1, 5)) tasks.push(`Bu bolumu bilesen olarak yaz: ${line}. ${fileLine}`);
    }
  } else if (capture) {
    const title = capture.title || url;
    tasks.push(`Sayfa kabugunu yeniden kur: ${title}. Adres: ${url}. Ust menu: ${(capture.nav || []).slice(0, 2).join(' | ') || 'yok'}. ${fileLine}`);
    for (const h of (capture.headings || []).slice(0, 4)) tasks.push(`Bolumu bilesen olarak yaz: ${h}. Adres: ${url}. ${fileLine}`);
    if ((capture.buttons || []).length) tasks.push(`Etkilesimleri yaz: ${capture.buttons.slice(0, 8).join(', ')}. Adres: ${url}. ${fileLine}`);
  }
  if (!tasks.length) tasks.push(`Bu adresteki sayfayi yeniden kur: ${url}. ${fileLine}`);
  return tasks.slice(0, 6);
}
function blueprintPlanFromCapture(capture, goal) {
  const tasks = [];
  if (!capture) return [goal];
  if (capture.kind === 'image') {
    const lines = String(capture.text || '').split(/\n+/).map((s) => s.replace(/^[\s\-*0-9.)]+/, '').trim()).filter((s) => s.length > 8);
    if (lines.length) tasks.push(...lines.slice(0, 8));
    else {
      tasks.push('Ekran goruntusundeki ana bolumleri belirle (header, nav, icerik, yan panel, footer)');
      tasks.push('Her bolum icin bilesen listesi ve durumlari (bos/yukleniyor/hata) cikar');
      tasks.push('Oncelik sirasi ve kabul olcutleri yaz');
    }
  } else {
    if (capture.title) tasks.push('Sayfa hedefi: ' + capture.title);
    for (const h of (capture.headings||[]).slice(0,6)) tasks.push('Bolum: ' + h);
    if ((capture.buttons||[]).length) tasks.push('Etkilesimler: ' + capture.buttons.slice(0,8).join(', '));
    if (!tasks.length && capture.text) tasks.push('Metinden yapisal bolumleri cikar: ' + capture.text.slice(0,180));
  }
  if (!tasks.length) tasks.push(goal || 'Mavi plani gorevlere bol');
  return tasks.slice(0,10);
}
function queryAgentStatus(agentId) {
  if (!fs.existsSync(OPENBOT_DB)) return null;
  const db = new DatabaseSync(OPENBOT_DB, { readOnly: true, timeout: 1500 });
  try {
    const row = db.prepare(`
      SELECT th.title as title, th.updated_at as updatedAt,
        (SELECT t.status FROM projection_turns t WHERE t.thread_id = th.thread_id ORDER BY t.started_at DESC LIMIT 1) as status,
        (SELECT json_extract(m.message_json, '$.text') FROM projection_thread_messages m
          WHERE m.thread_id = th.thread_id AND m.author='assistant' AND m.item_type='final_answer'
          ORDER BY m.created_at DESC LIMIT 1) as lastReply
      FROM projection_threads th WHERE th.agent_id = ? ORDER BY th.updated_at DESC LIMIT 1
    `).get(agentId);
    if (!row) return null;
    return { agentId, title: String(row.title || ''), updatedAt: Number(row.updatedAt || 0), status: String(row.status || ''), lastReply: String(row.lastReply || '').replace(/\s+/g, ' ').trim().slice(0, 300) };
  } finally { db.close(); }
}
function queryOpenBotHistory(limit = 40) {
  if (!fs.existsSync(OPENBOT_DB)) return [];
  const db = new DatabaseSync(OPENBOT_DB, { readOnly: true, timeout: 1500 });
  try {
    const rows = db.prepare(`
      SELECT th.agent_id as agentId, th.title as title, th.updated_at as updatedAt,
        (SELECT t.status FROM projection_turns t WHERE t.thread_id = th.thread_id ORDER BY t.started_at DESC LIMIT 1) as status,
        (SELECT json_extract(m.message_json, '$.text') FROM projection_thread_messages m
          WHERE m.thread_id = th.thread_id AND m.author='assistant' AND m.item_type='final_answer'
          ORDER BY m.created_at DESC LIMIT 1) as lastReply
      FROM projection_threads th
      WHERE th.agent_id LIKE 'agent-%'
      ORDER BY th.updated_at DESC LIMIT ?
    `).all(limit);
    return rows.map((r) => ({
      agentId: String(r.agentId || ''),
      title: String(r.title || ''),
      updatedAt: Number(r.updatedAt || 0),
      status: String(r.status || ''),
      lastReply: String(r.lastReply || '').replace(/\s+/g, ' ').trim().slice(0, 180),
    }));
  } finally { db.close(); }
}

function noteDirector(run) {
  if (!run || run.summary || run.status === 'held') return;
  if (!Array.isArray(run.results) || !run.results.length || !run.results.every(resultSettled)) return;
  const text = directorSentence(run);
  run.summary = { at: Date.now(), leader: 'Direktör', ok: true, text, local: true, conflicts: run.conflicts || [] };
  run.status = 'done';
  broadcast({ hook: 'SwarmAssign', agent: 'manager', text });
}

function broadcast(ev) {
  if (ev.hook === 'Service') services.set(ev.id, ev);
  if (ev.hook === 'Log') { recentLogs.push(ev); if (recentLogs.length > 40) recentLogs.shift(); }
  if (ev.hook === 'Presence' && Array.isArray(ev.people)) {
    presence.clear();
    for (const p of ev.people) if (p && p.id) presence.set(p.id, { id: p.id, name: p.name, status: p.status, task: p.task || '', reply: p.reply || '', error: p.error || '', openbotId: p.openbotId });
  }
  const data = `data: ${JSON.stringify(ev)}\n\n`;
  for (const c of clients) c.write(data);
}

const status = { docker: 'off', logs: 0 };
let listening = { port: null, host: null, urls: [], tried: [] };
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.json': 'application/json', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg', '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream',
};
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
};

function sendFile(res, file, headOnly = false) {
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  if (headOnly) { res.end(); return; }
  fs.createReadStream(file).pipe(res);
}

// Surface maps ship with the plugin. The user's own model folder wins when the same file exists.
const BUNDLED_TEXTURES = path.resolve(HERE, '..', 'premium', 'office-textures');
function modelFile(urlPath) {
  const rel = urlPath.slice('/models/'.length);
  for (const root of [path.resolve(MODELS_DIR), BUNDLED_TEXTURES]) {
    const file = path.resolve(root, rel);
    const fromRoot = path.relative(root, file);
    if (!fromRoot || fromRoot.startsWith('..') || path.isAbsolute(fromRoot)) continue;
    try {
      if (fs.existsSync(file) && fs.statSync(file).isFile()) return file;
    } catch { /* missing or unreadable */ }
  }
  return null;
}

function serveStatic(req, res) {
  const headOnly = req.method === 'HEAD';
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  // the user's own converted models (premium); a missing file is a plain 404
  if (url.startsWith('/models/')) {
    const file = modelFile(url);
    if (!file) { res.writeHead(404).end(); return; }
    sendFile(res, file, headOnly);
    return;
  }
  if (url === '/premium' || url.startsWith('/premium/')) {
    if (!premiumReady()) {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' })
        .end('The premium office is not built yet. In Claude Code run: /agent-office:premium <folder of your Synty POLYGON Office pack>');
      return;
    }
    let file = path.normalize(path.join(PREMIUM_UI_DIR, url.slice('/premium'.length) || '/'));
    if (!file.startsWith(PREMIUM_UI_DIR)) { res.writeHead(403).end(); return; }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PREMIUM_UI_DIR, 'index.html');
    sendFile(res, file, headOnly);
    return;
  }
  let file = path.normalize(path.join(UI_DIR, url === '/' ? 'index.html' : url));
  if (!file.startsWith(UI_DIR)) { res.writeHead(403).end(); return; }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(UI_DIR, 'index.html');
  if (!fs.existsSync(file)) {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
      .end('UI is not built. Run: cd app && npm install && npm run build');
    return;
  }
  sendFile(res, file, headOnly);
}

async function sendOpenBot(body, res) {
  const fail = (code, error) => res.writeHead(code, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error }));
  try {
    const parsed = JSON.parse(body || '{}');
    const id = String(parsed.id || '').trim();
    const text = String(parsed.text || '').trim().slice(0, 4000);
    if (!id || !text) { fail(400, 'id ve metin gerekli.'); return; }
    const out = await askOpenBot(id, text);
    if (!out.ok) { fail(out.status === 401 ? 401 : 502, out.error); return; }
    res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ ok: true }));
  } catch {
    fail(502, 'OpenBot görevi gönderilemedi.');
  }
}

function handler(req, res) {
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS).end(); return; }

  if (req.method === 'POST' && req.url === '/event') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 256_000) req.destroy(); });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        for (const ev of Array.isArray(parsed) ? parsed : [parsed]) if (ev && ev.hook) broadcast(ev);
        if (process.env.AGENT_OFFICE_DEBUG) console.log(body);
      } catch {}
      res.writeHead(204, CORS).end();
    });
    return;
  }

  if (req.url === '/events') {
    res.writeHead(200, { ...CORS, 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    res.write(`data: ${JSON.stringify({ hook: 'Snapshot', services: [...services.values()], logs: recentLogs, project: path.basename(project), team, severity: settingsFrom(config), presence: [...presence.values()] })}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  if (req.url === '/team') {
    res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ team, project: path.basename(project), severity: settingsFrom(config) }));
    return;
  }

  if (req.url === '/health') {
    res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({
      name: 'agent-office', ok: true, pid: process.pid, project, clients: clients.size, docker: status.docker, logs: status.logs,
      config: config.file, services: services.size, port: listening.port, urls: listening.urls, tried: listening.tried,
      premium: premiumReady(), jev: Boolean(typesafeKey()),
    }));
    return;
  }

  // Webhook endpoint for external systems
  if (req.method === 'POST' && req.url === '/webhook') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 256_000) req.destroy(); });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}');
        // Accept { agent, message, severity, status } or raw event
        if (parsed.agent && parsed.message) {
          const ev = {
            hook: 'Log',
            agent: parsed.agent,
            text: parsed.message,
            severity: parsed.severity || 'info',
            level: parsed.level || parsed.severity || 'info',
          };
          broadcast(ev);
        } else if (parsed.hook) {
          for (const ev of Array.isArray(parsed) ? parsed : [parsed]) if (ev && ev.hook) broadcast(ev);
        } else {
          broadcast({ hook: 'Log', agent: parsed.agent || 'system', text: JSON.stringify(parsed).slice(0, 200), severity: 'info' });
        }
        res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error: 'Invalid JSON' }));
      }
    });
    return;
  }

  // Collaboration endpoints
  if (req.method === 'POST' && req.url === '/collab/join') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const roomId = String(parsed.roomId || '').trim();
        const userName = String(parsed.userName || 'Anonim').trim();
        const clientId = String(parsed.clientId || Date.now());
        if (!roomId) { res.writeHead(400, CORS).end(JSON.stringify({ error: 'roomId gerekli' })); return; }
        if (!collabRooms.has(roomId)) { collabRooms.set(roomId, new Set()); collabUsers.set(roomId, new Map()); }
        collabRooms.get(roomId).add(clientId);
        collabUsers.get(roomId).set(clientId, userName);
        // Broadcast to all clients in room
        const users = [...collabUsers.get(roomId).values()];
        const data = JSON.stringify({ type: 'collab', roomId, users, event: 'join', userName });
        for (const c of clients) c.write(`data: ${data}\n\n`);
        res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, users }));
      } catch { res.writeHead(400, CORS).end(JSON.stringify({ error: 'Invalid JSON' })); }
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/collab/leave') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const roomId = String(parsed.roomId || '').trim();
        const clientId = String(parsed.clientId || '');
        if (collabRooms.has(roomId)) {
          collabRooms.get(roomId).delete(clientId);
          const userName = collabUsers.get(roomId)?.get(clientId);
          collabUsers.get(roomId)?.delete(clientId);
          const users = collabUsers.has(roomId) ? [...collabUsers.get(roomId).values()] : [];
          const data = JSON.stringify({ type: 'collab', roomId, users, event: 'leave', userName });
          for (const c of clients) c.write(`data: ${data}\n\n`);
        }
        res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ ok: true }));
      } catch { res.writeHead(400, CORS).end(JSON.stringify({ error: 'Invalid JSON' })); }
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/openbot/ask') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 16_000) req.destroy(); });
    req.on('end', () => { void sendOpenBot(body, res); });
    return;
  }

  if (req.method === 'POST' && req.url === '/bridge/service') {
    void readBody(req).then((body) => {
      const parsed = JSON.parse(body || '{}');
      const action = String(parsed.action || '');
      let result;
      if (action === 'start') result = { started: startBridge() };
      else if (action === 'stop') result = { stopped: stopBridge() };
      else if (action === 'restart') { stopBridge(); result = { restarted: startBridge() }; }
      else { res.writeHead(400, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error: 'action start|stop|restart' })); return; }
      res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, ...result, bridgeAlive: bridgePids().length > 0 }));
    }).catch(() => res.writeHead(400, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error: 'Invalid JSON' })));
    return;
  }

  if (req.method === 'POST' && req.url === '/bridge/control') {
    void readBody(req).then((body) => {
      const parsed = JSON.parse(body || '{}');
      const next = { ...readJson(CONTROL_FILE, {}), ...parsed, updatedAt: Date.now() };
      if (!Number.isFinite(Number(next.autoRetryMax))) next.autoRetryMax = 0;
      next.autoRetryMax = Math.max(0, Math.min(5, Number(next.autoRetryMax)));
      writeJson(CONTROL_FILE, next);
      res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, control: next }));
    }).catch(() => res.writeHead(400, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error: 'Invalid JSON' })));
    return;
  }

  if (req.url === '/bridge/status') {
    const control = readJson(CONTROL_FILE, { autoRetryMax: 0 });
    const pids = bridgePids();
    const bridge = { control, project, openbotDb: OPENBOT_DB, openbotDbExists: fs.existsSync(OPENBOT_DB), automation: !!openbotAutomation(), bridgeAlive: pids.length > 0, bridgePids: pids, serverPid: process.pid, port: listening?.port };
    res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify(bridge));
    return;
  }

  if (req.method === 'GET' && req.url === '/github/issues') {
    listIssues()
      .then((body) => res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify(body)))
      .catch(() => res.writeHead(502, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ repo: '', issues: [], error: 'Sorun listesi alınamadı.' })));
    return;
  }
  if (req.method === 'POST' && (req.url === '/github/worktree' || req.url === '/github/pr')) {
    const opening = req.url === '/github/pr';
    void readBody(req).then(async (body) => {
      const parsed = JSON.parse(body || '{}');
      const number = Number(parsed.number);
      if (opening && parsed.confirm !== true) {
        res.writeHead(400, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ ok: false, error: 'İstek ancak onayla açılır.' }));
        return;
      }
      const result = opening ? await openPullRequest(number, parsed.title) : await makeWorktree(number);
      res.writeHead(result.ok ? 200 : 400, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify(result));
    }).catch(() => res.writeHead(400, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ ok: false, error: 'İstek okunamadı.' })));
    return;
  }

  if (req.method === 'POST' && req.url === '/swarm/run' || req.method === 'POST' && req.url === '/swarm/rebuild') {
    const rebuild = req.url === '/swarm/rebuild';
    void readBody(req, rebuild ? 16_000 : 64_000).then(async (body) => {
      const parsed = JSON.parse(body || '{}');
      let goal = String(parsed.goal || '').trim().slice(0, 4000);
      let blueprint = String(parsed.blueprint || '').trim().slice(0, 8000);
      let subtasks = null;
      if (rebuild) {
        const pageUrl = String(parsed.url || '').trim();
        if (!pageUrl) { res.writeHead(400, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error: 'url gerekli' })); return; }
        const capture = await fetchBlueprint(pageUrl);
        if (capture.kind === 'image' && capture.dataUrl) {
          const seen = await describeImage(capture.dataUrl);
          if (seen) capture.text = seen.text;
        }
        blueprint = capture.kind === 'image'
          ? (capture.text || pageUrl)
          : [capture.title, ...(capture.headings || []).slice(0, 8), (capture.buttons || []).slice(0, 8).join(', ')].filter(Boolean).join('\n').slice(0, 4000);
        subtasks = rebuildTasks(capture, pageUrl);
        goal = 'Bu adresi yeniden yap: ' + pageUrl;
      }
      if (!goal) { res.writeHead(400, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error: 'goal gerekli' })); return; }
      const requested = Array.isArray(parsed.agentIds) ? parsed.agentIds.map((x) => String(x)) : [];
      const pool = team.filter((t) => t.openbotId);
      const autoPick = rebuild || (!requested.length && parsed.auto !== false);
      let picker = 'manual';
      let confidence = null;
      let workers;
      let slices = [];
      if (autoPick) {
        const picked = await jevPickAgents(goal + '\n' + blueprint, pool, Math.max(1, Math.min(6, Number(parsed.maxAgents) || 4)));
        workers = picked.agents;
        picker = picked.via;
        slices = picked.slices || [];
        confidence = Number.isFinite(Number(picked.confidence)) ? Number(picked.confidence) : null;
        if (rebuild && picker === 'unsure') picker = 'keyword';
      } else if (requested.length) {
        workers = pool.filter((t) => requested.includes(t.id) || requested.includes(t.openbotId));
      } else {
        workers = pool.filter((t) => t.id !== 'manager').slice(0, 4);
      }
      const finalWorkers = workers.length ? workers : pool.slice(0, 1);
      const sliced = !subtasks && !blueprint && slices.length ? planFromSlices(goal, finalWorkers, slices) : null;
      const parts = subtasks || (blueprint ? blueprintToTasks(blueprint) : splitGoal(goal));
      const plan = sliced ? sliced.map((item, i) => ({
        step: i + 1, agentId: item.agent.id, agentName: item.agent.name, role: item.agent.role || item.agent.kind || '', task: item.task, why: item.why, status: 'pending',
      })) : finalWorkers.map((w, i) => {
        const task = parts[i] || (parts.length ? ('Koordine ol: ' + parts[i % parts.length]) : goal);
        return { step: i + 1, agentId: w.id, agentName: w.name, role: w.role || w.kind || '', task, why: picker === 'jev' ? 'Jev bu ajanı seçti' : '', status: 'pending' };
      });
      const claimed = claimPaths(plan);
      const runId = 'swarm-' + Date.now();
      const hold = autoPick && picker === 'unsure';
      if (hold) {
        for (const item of plan) { item.why = 'Jev emin değil, gönderilmedi'; item.status = 'held'; }
      }
      const run = { id: runId, goal, blueprint: blueprint.slice(0, 500), createdAt: Date.now(), plan, results: [], summary: null, status: hold ? 'held' : 'running', picker, confidence, assignmentLocks: claimed.locks, locks: claimed.locks, conflicts: claimed.conflicts, rebuild };
      swarmRuns.set(runId, run);
      if (hold) {
        res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ ok: false, held: true, runId, goal, plan: run.plan, blueprint, results: [], autoPick, picker: 'unsure', confidence, locks: run.locks, conflicts: run.conflicts }));
        return;
      }
      const called = [];
      for (const p of plan) {
        if (p.agentId === 'manager' || p.agentId === 'director') continue;
        if (called.length < 5) called.push(p.agentId);
      }
      if (called.length) broadcast({ hook: 'Meeting', ids: called, holdMs: 50000, text: goal });
      if (slices.length) broadcast({ hook: 'SwarmAssign', agent: 'manager', text: 'Jev böldü: ' + plan.map((p) => p.agentName + ' / ' + (p.why || p.task)).join('; ').slice(0, 170) });
      for (const p of plan) {
        if (p.why) broadcast({ hook: 'SwarmAssign', agent: p.agentId, text: p.task + ' — ' + p.why });
      }
      for (const p of plan) {
        const text = rebuild ? [
          'Swarm gorevi (Agent Office): bu adresteki sayfayi yeniden kur.',
          'Hedef: ' + goal,
          'Mavi plan: ' + blueprint.slice(0, 1200),
          'Senin alt gorevin: ' + p.task,
          'Baska ajanin kilitledigi dosyaya dokunma.',
        ].join('\n') : [
          'Swarm gorevi (Agent Office).',
          'Hedef: ' + goal,
          blueprint ? ('Mavi plan/baglam: ' + blueprint.slice(0, 1200)) : null,
          'Senin alt gorevin: ' + p.task,
          'Rolun: ' + (p.role || p.agentName),
          'Kisa cikti ver: 1) anlayis 2) yapacaklarin 3) risk/bagimlilik 4) bitti olcutu.',
          'Gerekli olmayan dosya/sistem degisikligi yapma; sadece plan/yanit uret.',
        ].filter(Boolean).join('\n');
        const w = finalWorkers.find(x => x.id === p.agentId);
        const out = await askOpenBot(w.openbotId, text);
        const item = { agentId: p.agentId, agentName: p.agentName, openbotId: w.openbotId, task: p.task, ok: out.ok, error: out.error || null, sentAt: Date.now(), status: out.ok ? 'sent' : 'send_error' };
        run.results.push(item);
        p.status = out.ok ? 'sent' : 'error';
        broadcast({ hook: 'Log', agent: p.agentId, text: out.ok ? ('Swarm gorevi gonderildi: ' + p.task.slice(0, 90)) : ('Swarm gonderim hatasi: ' + (out.error || 'bilinmiyor')), severity: out.ok ? 'info' : 'error', level: out.ok ? 'info' : 'error' });
      }
      run.status = run.results.some(r => r.ok) ? 'running' : 'error';
      res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ ok: run.results.some(r => r.ok), held: false, runId, goal, plan: run.plan, blueprint, results: run.results, autoPick, picker, confidence, locks: run.locks, conflicts: run.conflicts }));
    }).catch((e) => res.writeHead(400, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error: String(e?.message || e || 'Invalid JSON') })));
    return;
  }

  if (req.method === 'POST' && req.url === '/swarm/blueprint') {
    void readBody(req, 4_500_000).then(async (body) => {
      const parsed = JSON.parse(body || '{}');
      const url = String(parsed.url || '').trim();
      const image = String(parsed.image || '');
      let blueprint = String(parsed.blueprint || '').trim().slice(0, 8000);
      let capture = null;
      if (image.startsWith('data:image/')) {
        const seen = await describeImage(image);
        capture = { kind: 'image', title: 'Ekran goruntusu', text: seen?.text || '', model: seen?.model || null };
        blueprint = seen?.text || 'Ekran goruntusu alindi. Yerel gorme modeli cevap vermedi; bolumleri elle yazin.';
      } else if (url) {
        try { capture = await fetchBlueprint(url); }
        catch (e) { res.writeHead(400, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error: 'URL yakalanamadi: ' + String(e?.message || e) })); return; }
        if (!blueprint && capture.kind === 'html') {
          blueprint = [capture.title ? ('Baslik: ' + capture.title) : '', ...(capture.headings||[]).map(h=>'Bolum: '+h), (capture.buttons||[]).length?('Buton/Link: '+capture.buttons.slice(0,12).join(', ')):'', capture.text?('Icerik ozeti: '+capture.text.slice(0,1200)):''].filter(Boolean).join('\n');
        }
        if (capture.kind === 'image' && capture.dataUrl) {
          const seen = await describeImage(capture.dataUrl);
          if (seen) { capture.text = seen.text; capture.model = seen.model; blueprint = seen.text; }
          else if (!blueprint) blueprint = 'Gorsel alindi ama yerel gorme modeli cevap vermedi: ' + capture.url;
        }
      } else {
        blueprint = String(parsed.blueprint || parsed.url || '').trim().slice(0, 8000);
      }
      const goal = String(parsed.goal || (capture?.title ? ('Arayuzu yeniden olustur: ' + capture.title) : 'Mavi plani uygula')).trim().slice(0, 2000);
      if (!blueprint) { res.writeHead(400, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error: 'blueprint veya url gerekli' })); return; }
      const tasks = capture ? blueprintPlanFromCapture(capture, goal) : blueprintToTasks(blueprint);
      const pool = team.filter((t) => t.openbotId);
      const suggested = pickAgentsForGoal(goal + '\n' + blueprint, pool, [], Math.min(6, Math.max(2, tasks.length)));
      const seen = capture ? { kind: capture.kind, title: capture.title || '', model: capture.model || null, url: capture.url || '' } : null;
      res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ goal, tasks, blueprint, capture: seen, suggested: suggested.map(a => ({ id: a.id, name: a.name, role: a.role || a.kind || '' })) }));
    }).catch((e) => res.writeHead(400, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error: String(e?.message || e || 'Invalid JSON') })));
    return;
  }

  if (req.method === 'POST' && req.url === '/swarm/coordinate') {
    void readBody(req).then(async (body) => {
      const parsed = JSON.parse(body || '{}');
      const runId = String(parsed.runId || '').trim();
      const run = swarmRuns.get(runId);
      if (!run) { res.writeHead(404, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error: 'run bulunamadi' })); return; }
      if (run.status === 'held') { res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ ok: false, held: true, error: 'Görev gitmedi. Önce ajan seç.', run })); return; }
      for (const r of run.results) {
        if (!r.openbotId) continue;
        const st = queryAgentStatus(r.openbotId);
        if (st) { r.latest = st; r.status = st.status || r.status; r.evidence = extractEvidence(st.lastReply || ''); }
      }
      detectConflicts(run);
      const pool = team.filter((t) => t.openbotId);
      const leader = pool.find((t) => t.id === 'manager') || pool[0];
      const conflictText = (run.conflicts||[]).map(c => c.path + ' -> ' + c.owners.join(', ')).join('; ') || 'yok';
      const report = run.results.map((r) => '- ' + r.agentName + ': ' + r.task + ' => durum=' + (r.latest?.status || r.status) + ' kanit=' + ((r.evidence?.paths||[]).slice(0,2).join(', ')||'-') + ' yanit=' + ((r.latest?.lastReply || r.error || '(yok)').slice(0, 220))).join('\n');
      const prompt = ['Swarm koordinasyon ozeti uret.', 'Hedef: ' + run.goal, 'Ajan ciktilari:', report, 'Cakismalar: ' + conflictText, 'Kisa cikti ver: 1) genel durum 2) sonraki adimlar 3) blokajlar 4) onerilen gorev dagilimi. Cakisma varsa cozum oner.'].join('\n');
      const out = await askOpenBot(leader.openbotId, prompt);
      run.summary = { at: Date.now(), leader: leader.name, ok: out.ok, text: out.ok ? '(lider ajana soruldu; yaniti gecmisten takip edin)' : (out.error || 'hata'), sent: out.ok, conflicts: run.conflicts || [] };
      run.status = run.results.length && run.results.every(r => ['completed','failed','interrupted'].includes(r.latest?.status || '')) ? 'done' : 'running';
      res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, run }));
    }).catch(() => res.writeHead(400, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error: 'Invalid JSON' })));
    return;
  }

  if (req.method === 'POST' && req.url === '/swarm/autopilot') {
    void readBody(req).then(async (body) => {
      const parsed = JSON.parse(body || '{}');
      const runId = String(parsed.runId || '').trim();
      const run = swarmRuns.get(runId);
      if (!run) { res.writeHead(404, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error: 'run bulunamadi' })); return; }
      if (run.status === 'held') { res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ ok: false, held: true, error: 'Görev gitmedi. Önce ajan seç.', run })); return; }
      run.round = Number(run.round || 0) + 1;
      if (run.round > 3) { res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ ok: false, error: 'maksimum tur (3) doldu', run })); return; }
      for (const r of run.results) {
        if (!r.openbotId) continue;
        const st = queryAgentStatus(r.openbotId);
        if (st) { r.latest = st; r.status = st.status || r.status; r.evidence = extractEvidence(st.lastReply || ''); }
      }
      detectConflicts(run);
      const blockers = run.results.filter(r => ['failed','interrupted','send_error','error'].includes(r.latest?.status || r.status));
      if (!blockers.length && !(run.conflicts||[]).length) {
        run.status = 'done';
        res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, message: 'blokaj yok', run }));
        return;
      }
      const pool = team.filter((t) => t.openbotId);
      const extra = [];
      for (const b of blockers.slice(0,3)) {
        const w = pool.find(p => p.id !== b.agentId && p.openbotId) || pool[0];
        const task = 'Blokaj cozumle: ' + b.task + ' | Onceki durum: ' + (b.latest?.status || b.status) + ' | Hata/yanit: ' + (b.latest?.lastReply || b.error || 'yok').slice(0,180);
        const conflict = hasPathConflict(run, w.name, task + ' ' + (b.evidence?.paths||[]).join(' '));
        if (conflict) { extra.push({ agentId: w.id, agentName: w.name, openbotId: w.openbotId, task, ok: false, error: 'kilit/cakisma: ' + conflict.path, sentAt: Date.now(), status: 'blocked' }); continue; }
        const text = ['Swarm autopilot tur ' + run.round, 'Hedef: ' + run.goal, 'Alt gorev: ' + task, 'Kisa cozum plani ver.'].join('\n');
        const out = await askOpenBot(w.openbotId, text);
        extra.push({ agentId: w.id, agentName: w.name, openbotId: w.openbotId, task, ok: out.ok, error: out.error || null, sentAt: Date.now(), status: out.ok ? 'sent' : 'send_error' });
      }
      for (const c of (run.conflicts||[]).slice(0,2)) {
        const w = pool.find(p => p.id === 'manager') || pool[0];
        const task = 'Cakisma coz: ' + c.path + ' dosyasinda cakisanlar: ' + c.owners.join(', ') + '. Tek sahip ve siralama oner.';
        const out = await askOpenBot(w.openbotId, ['Swarm autopilot cakisma turu ' + run.round, 'Hedef: ' + run.goal, task].join('\n'));
        extra.push({ agentId: w.id, agentName: w.name, openbotId: w.openbotId, task, ok: out.ok, error: out.error || null, sentAt: Date.now(), status: out.ok ? 'sent' : 'send_error' });
      }
      run.results.push(...extra);
      run.status = 'running';
      res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, round: run.round, added: extra.length, run }));
    }).catch(() => res.writeHead(400, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error: 'Invalid JSON' })));
    return;
  }
  if (req.url.startsWith('/swarm/status')) {
    const u = new URL(req.url, 'http://x');
    const runId = String(u.searchParams.get('runId') || '');
    const run = swarmRuns.get(runId);
    if (!run) { res.writeHead(404, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error: 'run bulunamadi' })); return; }
    for (const r of run.results) {
      if (!r.openbotId) continue;
      const st = queryAgentStatus(r.openbotId);
      if (!st || !statusIsForThisSend(st, r.sentAt)) continue;
      r.latest = st;
      r.status = st.status || r.status;
      r.evidence = extractEvidence(st.lastReply || '');
    }
    detectConflicts(run);
    if (run.status !== 'held') noteDirector(run);
    res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ run }));
    return;
  }

  if (req.url.startsWith('/openbot/history')) {
    const u = new URL(req.url, 'http://x');
    const limit = Math.max(1, Math.min(120, Number(u.searchParams.get('limit') || 40)));
    try {
      const items = queryOpenBotHistory(limit);
      res.writeHead(200, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ items }));
    } catch (e) {
      res.writeHead(500, { ...CORS, 'content-type': 'application/json' }).end(JSON.stringify({ error: String(e?.message || e) }));
    }
    return;
  }

  if (req.method === 'GET' || req.method === 'HEAD') { serveStatic(req, res); return; }
  res.writeHead(404, CORS).end();
}

// ---------- Port va manzil tanlash ----------
// 127.0.0.1 da tinglaymiz (faqat shu kompyuterdan kirish mumkin). Port band (EADDRINUSE)
// yoki Windows tomonidan zaxiraga olingan (EACCES) bo'lsa — keyingi portga o'tamiz.
// IPv4 ishlamasa — IPv6 [::1]. Hech biri bo'lmasa — tizim bergan bo'sh port.
function tryListen(port, host) {
  return new Promise((resolve) => {
    const srv = http.createServer(handler);
    const onErr = (e) => resolve({ ok: false, code: e.code, message: e.message });
    srv.once('error', onErr);
    srv.listen(port, host, () => { srv.off('error', onErr); resolve({ ok: true, srv, port: srv.address().port }); });
  });
}

async function listen() {
  const tried = [];
  for (const port of [...PORTS, 0]) {
    for (const host of ['127.0.0.1', '::1']) {
      const r = await tryListen(port, host);
      if (r.ok) return { ...r, host, tried };
      tried.push(`${host}:${port} ${r.code}`);
      if (r.code === 'EADDRINUSE') {
        // shu portda allaqachon Agent Office ishlayaptimi?
        const other = await probe(`http://${host.includes(':') ? `[${host}]` : host}:${port}`);
        if (other) return { already: other, tried };
        break; // keyingi port
      }
      if (r.code === 'EACCES') break; // zaxiraga olingan port (Windows Hyper-V/WSL) — keyingi port
      // EADDRNOTAVAIL / EAFNOSUPPORT va boshqalar: shu portda boshqa host'ni sinaymiz
    }
  }
  return { failed: true, tried };
}

const result = await listen();
if (result.already) {
  console.log(`Agent Office already running at ${result.already.base} (pid ${result.already.pid}). Exiting.`);
  process.exit(0);
}
if (result.failed) {
  console.error(`Agent Office could not listen on any port:\n  ${result.tried.join('\n  ')}`);
  process.exit(1);
}
const { port, host } = result;
const hostUrl = host.includes(':') ? `[${host}]` : host;
listening = {
  port, host, tried: result.tried,
  urls: [`http://${hostUrl}:${port}`, `http://localhost:${port}`],
};
// IPv4 bilan birga IPv6 loopback'da ham tinglaymiz (localhost ::1 ga ketsa ham ochilsin)
if (host === '127.0.0.1') {
  const v6 = await tryListen(port, '::1');
  if (v6.ok) listening.urls.push(`http://[::1]:${port}`);
}
writeState({ pid: process.pid, port, host, urls: listening.urls, project, startedAt: new Date().toISOString() });
if (result.tried.length) console.log(`Skipped: ${result.tried.join(', ')}`);
console.log(`Agent Office: ${listening.urls[0]}  (also ${listening.urls.slice(1).join(', ')})  project: ${project}`);
{
  const resolve = (name) => resolveAgent(name, config, team);
  if (config.docker !== false) startDocker(config, broadcast, status, resolve, sev);
  startFiles(config, project, broadcast, status, resolve, sev);
}

setInterval(() => { for (const c of clients) c.write(': ping\n\n'); }, 15_000);

// .agent-office.json yoki .claude/agents o'zgarsa — jamoani qayta o'qib, ofisga yuboramiz (bino o'sadi)
let sig = signature(project);
setInterval(() => {
  const now = signature(project);
  if (now === sig) return;
  sig = now;
  Object.assign(config, loadConfig(project));
  sev.reload(config);
  broadcast({ hook: 'Settings', severity: settingsFrom(config) });
  const next = computeTeam(project, config);
  if (JSON.stringify(next) !== JSON.stringify(team)) {
    team = next;
    broadcast({ hook: 'Team', team });
    console.log(`Team changed: ${team.map((r) => r.id).join(', ')}`);
  }
}, 2000);
const bye = () => { clearState(process.pid); process.exit(0); };
process.on('SIGTERM', bye);
process.on('SIGINT', bye);
