// GitHub issue board for the office repo. Listing is read-only.
// A worktree stays on this computer. A pull request is created only when the desk button confirms it.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HERE } from './common.mjs';

export const OFFICE_REPO = path.resolve(HERE, '..', '..');
const WORK = path.join(os.homedir(), 'OpenBot', 'Shared', 'worktrees');

const plain = (s) => `${s || ''}`.replace(/\u001b\[[0-9;]*m/g, '');

function run(cmd, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, windowsHide: true, shell: false });
    let out = '';
    let err = '';
    child.stdout?.on('data', (d) => { out += d; });
    child.stderr?.on('data', (d) => { err += d; });
    child.on('error', (e) => resolve({ code: 1, out, err: e.message }));
    child.on('close', (code) => resolve({ code: code ?? 1, out, err }));
  });
}

function repoFrom(url) {
  const m = `${url || ''}`.trim().match(/github\.com[:/]([^/]+)\/([^/.]+)/i);
  return m ? `${m[1]}/${m[2]}` : '';
}

export async function repoName() {
  const mine = await run('git', ['-C', OFFICE_REPO, 'remote', 'get-url', 'mine'], OFFICE_REPO);
  const own = repoFrom(mine.out);
  if (own) return own;
  const origin = await run('git', ['-C', OFFICE_REPO, 'remote', 'get-url', 'origin'], OFFICE_REPO);
  return repoFrom(origin.out);
}

export async function listIssues() {
  const repo = await repoName();
  if (!repo) return { repo: '', issues: [], error: 'Bu klasörün GitHub adresi okunamadı.' };
  const r = await run('gh', ['issue', 'list', '--repo', repo, '--state', 'open', '--limit', '12', '--json', 'number,title,url,updatedAt'], OFFICE_REPO);
  if (r.code !== 0) return { repo, issues: [], error: `${r.err || r.out || 'Sorun listesi alınamadı.'}`.trim().slice(0, 240) };
  const text = plain(r.out).trim();
  const start = text.indexOf('[');
  if (!text) return { repo, issues: [], error: '' };
  try {
    const issues = JSON.parse(start >= 0 ? text.slice(start) : text);
    return { repo, issues: Array.isArray(issues) ? issues : [], error: '' };
  } catch {
    return { repo, issues: [], error: 'Sorun listesi okunamadı.' };
  }
}

export async function makeWorktree(number) {
  const n = Number(number);
  if (!Number.isInteger(n) || n < 1) return { ok: false, error: 'Sorun numarası gerekli.' };
  const dir = path.join(WORK, `issue-${n}`);
  const branch = `office/issue-${n}`;
  if (fs.existsSync(path.join(dir, '.git')) || fs.existsSync(dir)) return { ok: true, path: dir, branch, existed: true };
  fs.mkdirSync(WORK, { recursive: true });
  let made = await run('git', ['-C', OFFICE_REPO, 'worktree', 'add', '-b', branch, dir, 'HEAD'], OFFICE_REPO);
  if (made.code !== 0) made = await run('git', ['-C', OFFICE_REPO, 'worktree', 'add', dir, branch], OFFICE_REPO);
  if (made.code !== 0) return { ok: false, error: `${made.err || made.out || 'Kopya açılamadı.'}`.trim().slice(0, 300) };
  return { ok: true, path: dir, branch, existed: false };
}

export async function openPullRequest(number, title) {
  const n = Number(number);
  const dir = path.join(WORK, `issue-${n}`);
  const branch = `office/issue-${n}`;
  if (!fs.existsSync(dir)) return { ok: false, error: 'Önce klasör kopyasını aç.' };
  const repo = await repoName();
  if (!repo) return { ok: false, error: 'GitHub adresi yok.' };
  const push = await run('git', ['-C', dir, 'push', '-u', 'origin', branch], dir);
  if (push.code !== 0) return { ok: false, error: `${push.err || push.out || 'Dal gönderilemedi.'}`.trim().slice(0, 300) };
  const pr = await run('gh', ['pr', 'create', '--repo', repo, '--head', branch, '--title', String(title || `Issue #${n}`).slice(0, 120), '--body', `Ofis panosundan. Sorun #${n}.`], dir);
  if (pr.code !== 0) return { ok: false, error: `${pr.err || pr.out || 'İstek açılamadı.'}`.trim().slice(0, 300) };
  const url = plain(pr.out).trim().split(/\s+/).find((s) => s.startsWith('http')) || '';
  return { ok: true, url };
}
