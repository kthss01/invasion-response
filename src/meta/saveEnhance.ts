// 강화 상태와 강화 작업의 저장 검증 (저장 형식 16). 모르는 유전자는 격리하고, 짝이 맞지 않는 작업은 풀어 준다.
// 기갑 장비·감응 능력 ID 는 각 콘텐츠가 정하므로 여기서는 문자열인지만 본다 (모르는 ID 는 시뮬레이션이 무시한다).
import { GENE_SLOTS, findGene } from '../content/genes';
import type { EnhanceKind, MechRecord, PsiRecord, SoldierEnhance, WeaponTier } from '../squad/contract';
import type { CampaignState, EnhanceJob } from './types';

const KINDS: readonly EnhanceKind[] = ['gene', 'mech', 'psi'];
const TIERS: readonly WeaponTier[] = ['conventional', 'laser', 'pulse'];

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const whole = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : null);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export function validateEnhance(c: Pick<CampaignState, 'quarantine'>, v: unknown, path: string, name: string, repaired: string[]): SoldierEnhance | undefined {
  if (v === undefined) return undefined;
  if (!isObj(v)) {
    repaired.push(`${name}의 강화 상태를 읽을 수 없어 비움 (${path})`);
    return undefined;
  }
  const mech = parseMech(v.mech);
  if (mech) return { mech }; // 기갑병은 다른 강화를 가질 수 없다
  const out: SoldierEnhance = {};
  if (isObj(v.genes)) {
    const genes: NonNullable<SoldierEnhance['genes']> = {};
    for (const [slot, id] of Object.entries(v.genes)) {
      const known = GENE_SLOTS.find((x) => x === slot);
      if (known && typeof id === 'string' && findGene(id)?.slot === known) genes[known] = id;
      else {
        const key = `gene:${String(id)}`;
        c.quarantine[key] = (c.quarantine[key] ?? 0) + 1;
        repaired.push(`${name}의 알 수 없는 유전자 강화 ${String(id)} 격리`);
      }
    }
    if (Object.keys(genes).length > 0) out.genes = genes;
  }
  const psi = parsePsi(v.psi);
  if (psi) out.psi = psi;
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseMech(v: unknown): MechRecord | null {
  if (!isObj(v)) return null;
  const suit = whole(v.suit, 0, 3);
  return suit === null ? null : { suit: suit as MechRecord['suit'], picks: strings(v.picks).slice(0, 3), weaponTier: TIERS.find((t) => t === v.weaponTier) ?? 'conventional' };
}

function parsePsi(v: unknown): PsiRecord | null {
  if (!isObj(v) || typeof v.gifted !== 'boolean') return null;
  const tests = whole(v.tests, 0, Number.MAX_SAFE_INTEGER) ?? 1;
  if (!v.gifted) return { gifted: false, tests, level: 0, xp: 0, picks: [] };
  return { gifted: true, tests, level: (whole(v.level, 1, 3) ?? 1) as PsiRecord['level'], xp: whole(v.xp, 0, Number.MAX_SAFE_INTEGER) ?? 0, picks: strings(v.picks).slice(0, 2) };
}

function parseJob(v: unknown): EnhanceJob | null {
  if (!isObj(v) || typeof v.soldierId !== 'string') return null;
  const kind = KINDS.find((k) => k === v.kind);
  const days = whole(v.days, 1, 999);
  const daysLeft = whole(v.daysLeft, 1, 999);
  if (!kind || days === null || daysLeft === null || daysLeft > days) return null;
  const paid: Record<string, number> = {};
  if (isObj(v.paid)) for (const [k, n] of Object.entries(v.paid)) if (whole(n, 1, Number.MAX_SAFE_INTEGER) !== null) paid[k] = n as number;
  const job: EnhanceJob = { soldierId: v.soldierId, kind, days, daysLeft, paid };
  if (kind === 'gene') {
    const g = v.gene;
    const def = isObj(g) && typeof g.id === 'string' ? findGene(g.id) : undefined;
    if (!def) return null;
    job.gene = { slot: def.slot, id: def.id };
  }
  if (kind === 'mech') {
    const m = v.mech;
    const suit = isObj(m) ? whole(m.suit, 1, 3) : null;
    if (suit === null) return null;
    job.mech = { suit: suit as 1 | 2 | 3, ...(isObj(m) && typeof m.pick === 'string' ? { pick: m.pick } : {}) };
  }
  const chance = kind === 'psi' ? whole(v.chance, 0, 100) : null;
  if (chance !== null) job.chance = chance;
  return job;
}

/** 작업을 읽고 대원 상태와 맞춘다: 대원이 없거나 겹친 작업은 버리고, 작업 없이 'enhancing' 인 대원은 돌려보낸다 */
export function validateEnhanceJobs(c: CampaignState, v: unknown, repaired: string[]): void {
  for (const raw of Array.isArray(v) ? v : []) {
    const job = parseJob(raw);
    const s = job && c.roster.find((x) => x.id === job.soldierId);
    if (!job || !s || s.status !== 'enhancing' || c.enhanceJobs.some((j) => j.soldierId === job.soldierId)) {
      repaired.push('맞는 대원이 없거나 읽을 수 없는 강화 작업을 버림');
      continue;
    }
    c.enhanceJobs.push(job);
  }
  for (const s of c.roster) {
    if (s.status !== 'enhancing' || c.enhanceJobs.some((j) => j.soldierId === s.id)) continue;
    s.status = 'ready';
    repaired.push(`${s.name}의 강화 작업이 없어 대기로 되돌림`);
  }
}
