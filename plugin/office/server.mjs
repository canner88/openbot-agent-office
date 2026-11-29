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
import path from 'node:path';
import { UI_DIR, PREMIUM_UI_DIR, MODELS_DIR, premiumReady, loadConfig, resolveAgent, makeClassifier } from './common.mjs';
import { settingsFrom } from './severity.mjs';
import { PORTS, probe, writeState, clearState } from './net.mjs';
import { startDocker } from './watch-docker.mjs';
import { startFiles } from './watch-files.mjs';
import { computeTeam, signature } from './team.mjs';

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

function serveStatic(req, res) {
  const headOnly = req.method === 'HEAD';
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  // the user's own converted models (premium); a missing file is a plain 404
  if (url.startsWith('/models/')) {
    const file = path.normalize(path.join(MODELS_DIR, url.slice('/models/'.length)));
    if (!file.startsWith(MODELS_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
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
    const root = path.join(process.env.APPDATA || '', 'OpenBot', 'automation');
    const url = fs.readFileSync(path.join(root, 'url'), 'utf8').trim().replace(/\/$/, '');
    const token = fs.readFileSync(path.join(root, 'token'), 'utf8').trim();
    if (!url || !token) { fail(503, 'OpenBot bağlantısı yok.'); return; }
    const r = await fetch(`${url}/v1/agents/${encodeURIComponent(id)}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ text, clientMessageId: `office:${Date.now()}` }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { fail(r.status === 401 ? 401 : 502, j.error || j.message || 'Gönderilemedi.'); return; }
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
      premium: premiumReady(),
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
