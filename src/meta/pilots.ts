// 요격기 파일럿 (결정 47·48): 기체와 따로 있는 인물. 이름·초상(병사 초상 생성기를 id 로 재사용)·호출부호·전적·숙련·상태.
// - 런 안에서는 자라지 않고, 귀환 보고(applyPilotReport)에서만 경험·계급·숙련이 오른다.
// - 결정적: 시작 파일럿은 캠페인 시드로만 만든다 (rngCounter 를 쓰지 않아 기존 저장 마이그레이션도 같은 결과).
// - 여러 대 편대(작업 05)를 위해 배치는 파일럿 쪽 interceptorId 하나로 표현한다. 한 기체에 파일럿 한 명.
import { FAMILY_NAMES, GIVEN_NAMES } from '../content/names';
import {
  PILOT_CALLSIGNS,
  PILOT_RANK_XP,
  PILOT_REST_DAYS,
  PILOT_SKILL_ORDER,
  PILOT_WOUND_DAYS,
  PILOT_XP,
  STARTING_PILOTS,
  STARTING_SKILL_POINTS,
} from '../content/pilots';
import { PILOT_SKILL_EFFECT } from '../content/aircraft';
import { PERK_RANKS, PILOT_PERK_PAIRS, findPerk } from '../content/pilotPerks';
import { Rng } from '../core/rng';
import type { AirCrewResult, AirReport, InterceptorRecord, PilotRecord, PilotSkills, PilotSortie } from '../squad/contract';
import { mixSeed } from './random';
import type { CampaignState, MetaResult } from './types';

const PILOT_SALT = 0x9170;
/** 복무 기록에 남기는 최근 출격 수 */
export const PILOT_LOG_MAX = 12;

/** 시작 파일럿. 요격기 순서대로 한 명씩 배치한다 (요격기가 적으면 남는 파일럿은 대기) */
export function startingPilots(seed: number, interceptors: readonly InterceptorRecord[]): PilotRecord[] {
  const rng = new Rng(mixSeed(seed, PILOT_SALT));
  const calls = rng.shuffle(PILOT_CALLSIGNS);
  const used = new Set<string>();
  const out: PilotRecord[] = [];
  for (let i = 0; i < STARTING_PILOTS; i++) out.push(rollPilot(rng, i + 1, calls[i % calls.length], used, interceptors[i]?.id ?? null));
  return out;
}

/** 파일럿 한 명을 굴린다 (이름은 used 와 겹치지 않게 하고 넣어 둔다) */
function rollPilot(rng: Rng, serial: number, callsign: string, used: Set<string>, interceptorId: string | null): PilotRecord {
  let name = '';
  for (let t = 0; t < 8; t++) {
    name = FAMILY_NAMES[Math.floor(rng.next() * FAMILY_NAMES.length)] + GIVEN_NAMES[Math.floor(rng.next() * GIVEN_NAMES.length)];
    if (!used.has(name)) break;
  }
  used.add(name);
  const skills: PilotSkills = { aim: 0, maneuver: 0, composure: 0 };
  for (let p = 0; p < STARTING_SKILL_POINTS; p++) {
    const open = PILOT_SKILL_ORDER.filter((k) => skills[k] < 2);
    skills[open[Math.floor(rng.next() * open.length)]] += 1;
  }
  return { id: `pilot_${serial}`, name, callsign, rank: 0, xp: 0, skills, sorties: 0, kills: 0, escortKills: 0, status: 'ready', restDays: 0, interceptorId };
}

/** 새 기체와 함께 오는 조종사 (결정 56 [잠정]). 이름·호출부호는 지금 명단과 겹치지 않게 한다 */
export function newPilot(c: CampaignState, interceptorId: string | null): PilotRecord {
  const serial = 1 + Math.max(0, ...c.pilots.map((p) => Number(p.id.split('_')[1]) || 0));
  const rng = new Rng(mixSeed(c.seed, PILOT_SALT + serial));
  const calls = rng.shuffle(PILOT_CALLSIGNS);
  const free = calls.find((k) => !c.pilots.some((p) => p.callsign === k)) ?? calls[0];
  return rollPilot(rng, serial, free, new Set(c.pilots.map((p) => p.name)), interceptorId);
}

/** 요격기에 배치된 파일럿 */
export function pilotOf(c: CampaignState, interceptorId: string): PilotRecord | null {
  return c.pilots.find((p) => p.interceptorId === interceptorId) ?? null;
}

/** 출격 가능: 기체 정비 끝 + 배치된 파일럿이 대기 상태 */
export function canLaunch(c: CampaignState, icpt: InterceptorRecord): boolean {
  if (icpt.status !== 'ready') return false;
  const p = pilotOf(c, icpt.id);
  return p !== null && p.status === 'ready';
}

/** 출격 불가 이유 (격납고·요격 선택 화면 표시용). 가능하면 null */
export function launchBlocker(c: CampaignState, icpt: InterceptorRecord): string | null {
  if (icpt.status === 'repairing') return `수리 ${icpt.repairDays}일`;
  if (icpt.status === 'rearming') return '재무장 중';
  const p = pilotOf(c, icpt.id);
  if (!p) return '조종사 없음';
  if (p.status === 'resting') return `${p.callsign} 휴식 ${p.restDays}일`;
  if (p.status === 'wounded') return `${p.callsign} 부상 ${p.restDays}일`;
  return null;
}

/**
 * 파일럿 배치 (복사본에서). interceptorId 가 null 이면 내린다.
 * 대상 기체에 다른 파일럿이 있으면 서로 자리를 바꾼다(그 파일럿은 이 파일럿의 원래 기체로, 없으면 대기).
 * 부상자는 배치할 수 있지만 출격은 회복 뒤에 된다.
 */
export function assignPilot(campaign: CampaignState, pilotId: string, interceptorId: string | null): MetaResult<object> {
  const pi = campaign.pilots.findIndex((p) => p.id === pilotId);
  if (pi < 0) return { ok: false, error: 'unknown_pilot' };
  if (interceptorId !== null && !campaign.interceptors.some((i) => i.id === interceptorId)) return { ok: false, error: 'unknown_interceptor' };
  const c = structuredClone(campaign);
  const p = c.pilots[pi];
  const from = p.interceptorId;
  if (interceptorId !== null) {
    const other = c.pilots.find((o) => o.id !== p.id && o.interceptorId === interceptorId);
    if (other) other.interceptorId = from;
  }
  p.interceptorId = interceptorId;
  return { ok: true, campaign: c };
}

/** 특기를 아직 고르지 않은 계급 (낮은 순). 옛 저장의 파일럿도 지금 계급까지 모두 고를 수 있다 */
export function pendingPerkRanks(p: Pick<PilotRecord, 'rank' | 'perks'>): number[] {
  return PERK_RANKS.filter((r) => r <= p.rank && !PILOT_PERK_PAIRS[r].some((d) => p.perks?.includes(d.id)));
}

/** 특기 선택 (복사본에서, 되돌릴 수 없다). 계급이 모자라거나 그 계급의 특기를 이미 골랐으면 거절한다 */
export function choosePerk(campaign: CampaignState, pilotId: string, perkId: string): MetaResult<object> {
  const i = campaign.pilots.findIndex((p) => p.id === pilotId);
  if (i < 0) return { ok: false, error: 'unknown_pilot' };
  const def = findPerk(perkId);
  if (!def || !pendingPerkRanks(campaign.pilots[i]).includes(def.rank)) return { ok: false, error: 'perk_unavailable' };
  const c = structuredClone(campaign);
  c.pilots[i].perks = [...(c.pilots[i].perks ?? []), perkId];
  return { ok: true, campaign: c };
}

/** 누적 경험 → 계급 */
export function rankForXp(xp: number): number {
  let r = 0;
  for (let i = 0; i < PILOT_RANK_XP.length; i++) if (xp >= PILOT_RANK_XP[i]) r = i;
  return r;
}

/** 계급이 오를 때 올릴 숙련: 가장 낮은 것, 같으면 조준 > 기동 > 침착. 모두 상한이면 null */
export function skillToRaise(s: PilotSkills): keyof PilotSkills | null {
  let best: keyof PilotSkills | null = null;
  for (const k of PILOT_SKILL_ORDER) {
    if (s[k] >= PILOT_SKILL_EFFECT.max) continue;
    if (best === null || s[k] < s[best]) best = k;
  }
  return best;
}

/** 파일럿 한 명의 귀환 결과 요약 (지휘소 결과 알림용) */
export interface PilotDebrief {
  pilotId: string;
  name: string;
  callsign: string;
  xpGained: number;
  rankBefore: number;
  rankAfter: number;
  raised: (keyof PilotSkills)[];
  wounded: boolean;
  /** 고를 특기가 있다 (결정 89) */
  perkReady: boolean;
}

/** 보고에서 기체별 결과를 꺼낸다 (crew 가 없는 예전 보고는 단일 기체로 해석) */
export function crewOf(report: AirReport): AirCrewResult[] {
  if (report.crew && report.crew.length > 0) return report.crew;
  return [
    {
      interceptorId: report.interceptorId,
      pilotId: report.pilotId ?? null,
      survived: report.outcome !== 'lost',
      hullAfter: report.hullAfter,
      escortKills: report.escortKills,
      damageTaken: report.damageTaken,
    },
  ];
}

/**
 * 귀환 보고를 파일럿에게 반영한다 (c 는 복사본, applyAirReport 가 부른다).
 * - 출격 수·처치 수 +, 격추면 격추 수 +1
 * - 경험: 살아 돌아오면 출격 1 + 처치 5마다 1 + 격추 3 [잠정]. 기체를 잃으면 경험 없음
 * - 계급이 오른 만큼 가장 낮은 숙련 +1
 * - 상태: 귀환 → 휴식 1일, 기체 손실 → 탈출·부상 6일 (기체 배치 해제)
 */
export function applyPilotReport(c: CampaignState, report: AirReport): PilotDebrief[] {
  const out: PilotDebrief[] = [];
  for (const crew of crewOf(report)) {
    if (!crew.pilotId) continue;
    const p = c.pilots.find((x) => x.id === crew.pilotId);
    if (!p) continue;
    p.sorties += 1;
    p.escortKills += Math.max(0, Math.floor(crew.escortKills || 0));
    const shotDown = report.outcome === 'shotDown';
    if (shotDown) p.kills += 1;
    let xp = 0;
    if (crew.survived) {
      xp = PILOT_XP.sortie + Math.floor(Math.max(0, crew.escortKills || 0) / PILOT_XP.escortKillsPerXp) + (shotDown ? PILOT_XP.shotDown : 0);
    }
    const rankBefore = p.rank;
    p.xp += xp;
    const rankAfter = Math.max(p.rank, rankForXp(p.xp));
    const raised: (keyof PilotSkills)[] = [];
    for (let r = p.rank; r < rankAfter; r++) {
      const k = skillToRaise(p.skills);
      if (!k) break;
      p.skills[k] += 1;
      raised.push(k);
    }
    p.rank = rankAfter;
    if (crew.survived) {
      p.status = 'resting';
      p.restDays = PILOT_REST_DAYS;
    } else {
      p.status = 'wounded';
      p.restDays = PILOT_WOUND_DAYS;
      p.interceptorId = null;
    }
    const entry: PilotSortie = {
      day: c.day,
      ufoClass: c.contacts.find((k) => k.id === report.contactId)?.ufoClass ?? 'scoutSmall',
      outcome: report.outcome,
      craft: c.interceptors.find((x) => x.id === crew.interceptorId)?.name ?? c.interceptorMemorial.find((x) => x.id === crew.interceptorId)?.name ?? '',
      escortKills: Math.max(0, Math.floor(crew.escortKills || 0)),
      xp,
      ...(rankAfter > rankBefore ? { promotedTo: rankAfter } : {}),
      ...(crew.survived ? {} : { bailedOut: true }),
    };
    p.log = [entry, ...(p.log ?? [])].slice(0, PILOT_LOG_MAX);
    out.push({ perkReady: pendingPerkRanks(p).length > 0, pilotId: p.id, name: p.name, callsign: p.callsign, xpGained: xp, rankBefore, rankAfter, raised, wounded: !crew.survived });
  }
  // 잃은 기체에 배치돼 있던 파일럿은 (보고에 파일럿이 없던 예전 형식이라도) 배치를 푼다
  for (const crew of crewOf(report)) {
    if (crew.survived) continue;
    for (const p of c.pilots) if (p.interceptorId === crew.interceptorId) p.interceptorId = null;
  }
  return out;
}

/** 하루 진행: 휴식·부상 회복 (c 는 복사본) */
export function advancePilotDay(c: CampaignState): void {
  for (const p of c.pilots) {
    if (p.status === 'ready') continue;
    p.restDays = Math.max(0, p.restDays - 1);
    if (p.restDays === 0) p.status = 'ready';
  }
}
