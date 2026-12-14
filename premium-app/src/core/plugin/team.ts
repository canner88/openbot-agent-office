// The plugin's team (from /agent-office:setup) mapped onto the premium office's five seats.
// The Manager is the main Claude session; every other role takes the seat that fits it best.
// Names are the same people as in the free office (app/src/crew.js), and each gets a
// Synty character of the matching gender.
import { setAgentIds, type AgentId } from '../types';
import { PROFILES } from '../agents';
import { assignDesks } from '../../world/layout';
import { ensureBody } from '../../world/runtime';
import type { Palette } from '../../scene/assets';
import type { Wearable } from '../../scene/SyntyAvatar';

export interface TeamRole { id: string; name?: string; kind?: string; role?: string; openbotId?: string }

// Stable role → person mapping from upstream 1.6.0 (CLAUDE / CODEX sessions share these seats).
type G = 'f' | 'm';
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const FIXED: Record<string, [string, G]> = {
  manager: ['Michael', 'm'], backend: ['Emma', 'f'], frontend: ['Jake', 'm'], qa: ['Olivia', 'f'], devops: ['Ryan', 'm'],
  mobile: ['Ava', 'f'], data: ['Ethan', 'm'], design: ['Sophia', 'f'], security: ['Noah', 'm'], docs: ['Grace', 'f'],
};
const POOL: [string, G][] = [
  ['Lucas', 'm'], ['Mia', 'f'], ['Daniel', 'm'], ['Chloe', 'f'], ['Henry', 'm'], ['Lily', 'f'], ['Owen', 'm'], ['Zoe', 'f'], ['Caleb', 'm'], ['Nora', 'f'],
];
export function person(roleId: string): [string, G] {
  const key = roleId.toLowerCase();
  return FIXED[key] ?? POOL[hash(key) % POOL.length];
}

const SPECIAL: Record<string, string> = { devops: 'DevOps', ios: 'iOS', ml: 'ML', ai: 'AI', qa: 'QA', ui: 'UI', ux: 'UX', sre: 'SRE', api: 'API' };
export const prettyRole = (id: string) => id.split(/[-_ ]/).map((w) => SPECIAL[w.toLowerCase()] ?? w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

const KIND_COLOR: Record<string, string> = {
  backend: '#3b82f6', frontend: '#ec4899', devops: '#22c55e', mobile: '#0ea5e9', qa: '#a855f7',
  data: '#7c4dff', design: '#f472b6', docs: '#d97706', security: '#ef4444',
};

const COLORS = ['#3b82f6', '#ec4899', '#22c55e', '#0ea5e9', '#a855f7', '#7c4dff', '#f472b6', '#d97706', '#ef4444', '#14b8a6'];
const CAST = [
  'SK_Chr_Developer_Male_01', 'SK_Chr_Developer_Female_01', 'SK_Chr_Developer_Male_02', 'SK_Chr_Developer_Female_02',
  'SK_Chr_Business_Male_01', 'SK_Chr_Business_Female_01', 'SK_Chr_Business_Male_02', 'SK_Chr_Business_Female_02',
  'SK_Chr_Business_Male_03', 'SK_Chr_Business_Female_03', 'SK_Chr_Business_Male_04', 'SK_Chr_Business_Female_04',
  'SK_Chr_Developer_Male_02',
];

/** Synty character per seat; changed when the team arrives. */
export const SEAT_MODEL: Record<string, string> = {
  manager: 'SK_Chr_Boss_Male_01',
  research: 'SK_Chr_Business_Male_02',
  developer: 'SK_Chr_Developer_Male_01',
  designer: 'SK_Chr_Developer_Female_01',
  qa: 'SK_Chr_Developer_Male_02',
};

/** Visual variety per seat (palette + wearable props). */
export const SEAT_PALETTE: Record<string, Palette> = {
  manager: '01',
  research: '02',
  developer: '03',
  designer: '04',
  qa: '02B',
};

export const SEAT_WEAR: Record<string, Wearable[]> = {
  manager: ['Nametag', 'Identity'],
  research: ['Nametag', 'Pens'],
  developer: ['Nametag', 'Headset'],
  designer: ['Nametag', 'Earpiece'],
  qa: ['Nametag', 'Pens'],
};

/** OpenBot agent id for a seat. The director uses the manager seat. */
export const OPENBOT = new Map<string, string>();

/** role id (as Claude Code names the sub-agent) → seat */
export const roleSeat = new Map<string, AgentId>();

const isBoss = (r: TeamRole) => r.id.toLowerCase() === 'director' || /^director$/i.test(r.name ?? '');

export function seatFor(roleId: string | undefined | null): AgentId {
  if (!roleId) return 'manager';
  const id = roleId.replace(/^.*:/, '').toLowerCase();
  if (id === 'manager' || id === 'main' || id === 'director') return 'manager';
  return roleSeat.get(id) ?? (PROFILES[id] ? id : 'manager');
}

export const isVacant = (seat: AgentId) => seat !== 'manager' && !roleSeat.has(seat);

/** One desk per teammate. The director sits in the corner office. */
export function applyTeam(team: TeamRole[]): AgentId[] {
  roleSeat.clear();
  OPENBOT.clear();
  const boss = team.find(isBoss);
  const workers = team.filter((r) => r !== boss && r.id.toLowerCase() !== 'manager');
  Object.assign(PROFILES.manager, {
    name: boss?.name || person('manager')[0],
    role: boss?.role || 'Manager',
    bio: boss?.role || 'The main session (Claude Code or Codex): reads your prompt, plans and hands work to the team.',
  });
  SEAT_MODEL.manager = person('manager')[1] === 'f' ? 'SK_Chr_Boss_Female_01' : 'SK_Chr_Boss_Male_01';
  if (boss?.openbotId) OPENBOT.set('manager', boss.openbotId);
  roleSeat.set('manager', 'manager');
  roleSeat.set('director', 'manager');
  const ids = ['manager'];
  const usedNames = new Map<string, number>();
  const uniqueName = (base: string) => {
    const key = base.trim().toLowerCase();
    const n = (usedNames.get(key) || 0) + 1;
    usedNames.set(key, n);
    return n === 1 ? base : `${base} ${n}`;
  };
  if (boss?.name) usedNames.set(boss.name.trim().toLowerCase(), 1);
  const PALETTES: Palette[] = ['01','02','03','04','01B','02B','03B','04B','01C','02C','03C','04C'];
  const WEARS: Wearable[][] = [
    ['Nametag'],
    ['Nametag', 'Pens'],
    ['Nametag', 'Headset'],
    ['Nametag', 'Earpiece'],
    ['Nametag', 'Identity'],
  ];
  workers.forEach((r, i) => {
    const id = r.id.toLowerCase();
    ids.push(id);
    roleSeat.set(id, id);
    const kind = (r.kind || '').toLowerCase();
    const roleText = (r.role || '').toLowerCase();
    PROFILES[id] = {
      id,
      name: uniqueName(r.name || prettyRole(id)),
      role: r.role && r.role.trim().toLowerCase() !== (r.name || '').trim().toLowerCase() ? r.role : prettyRole(id),
      color: KIND_COLOR[r.kind || ''] ?? COLORS[i % COLORS.length],
      bio: r.role || '',
    };
    const who = `${kind} ${roleText}`;
    SEAT_MODEL[id] = /security|güvenlik|guvenlik/.test(who)
      ? (i % 2 === 0 ? 'SK_Chr_Security_Male_01' : 'SK_Chr_Security_Female_01')
      : /clean|temizlik/.test(who)
        ? (i % 2 === 0 ? 'SK_Chr_Cleaner_Male_01' : 'SK_Chr_Cleaner_Female_01')
        : CAST[i % CAST.length];
    SEAT_PALETTE[id] = PALETTES[i % PALETTES.length];
    const wear: Wearable[] =
      kind.includes('qa') || roleText.includes('test')
        ? ['Nametag', 'Headset']
        : kind.includes('design') || roleText.includes('design')
          ? ['Nametag', 'Earpiece']
          : kind.includes('data') || kind.includes('research') || roleText.includes('research')
            ? ['Nametag', 'Pens']
            : kind.includes('security') || kind.includes('devops') || roleText.includes('security') || roleText.includes('devops')
              ? ['Nametag', 'Identity']
              : kind.includes('backend') || kind.includes('frontend') || kind.includes('mobile') || roleText.includes('develop')
                ? (i % 2 === 0 ? ['Nametag', 'Headset'] : ['Nametag'])
                : (WEARS[i % WEARS.length] ?? ['Nametag']);
    SEAT_WEAR[id] = wear;
    if (r.openbotId) OPENBOT.set(id, r.openbotId);
  });
  setAgentIds(ids);
  assignDesks(workers.map((r) => r.id.toLowerCase()));
  for (const id of ids) ensureBody(id);
  return ids;
}
