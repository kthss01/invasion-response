// 요격기 격납고 규칙 (결정 47·48): 부품 사용 가능 여부, 무장·모듈 교체, 긴급 수리, 성능 비교.
// - 부품은 연구(part:<id>)·개량 공방(사격 통제기)으로 열리고, 열린 부품은 수량 제한 없이 단다 [잠정].
// - 무장은 주무장 칸과 미사일 칸(결정 56). 미사일 칸은 비울 수 있다.
// - 무장 교체는 재무장 1일(정비 중이면 그 정비에 포함), 모듈 교체는 바로. 출격 중 성장은 없고 여기서 고른 장비로만 싸운다.
import { AIR_CONTROL, AIR_MISSILES, AIR_MODULES, AIR_WEAPONS, DEFAULT_AIR_WEAPON, HULLS, PILOT_SKILL_EFFECT as PS, resolveLoadout } from '../content/aircraft';
import { PERK_FX } from '../content/pilotPerks';
import type { InterceptorRecord, PilotRecord } from '../squad/contract';
import { foundryEffectOn } from './foundry';
import { isUnlocked } from './research';
import type { CampaignState, MetaResult } from './types';

/** 긴급 수리: 남은 정비 하루당 합금 [잠정] */
export const RUSH_REPAIR_ALLOY_PER_DAY = 3;

/** 부품 사용 가능 여부 (무장·모듈 id) */
export function partUnlocked(c: CampaignState, partId: string): boolean {
  const w = AIR_WEAPONS[partId] ?? AIR_MISSILES[partId];
  if (w) return w.tier === 'conventional' || isUnlocked(c, `part:${partId}`);
  if (!AIR_MODULES[partId]) return false;
  if (partId === 'mod-fcs') return foundryEffectOn(c, 'foundry:fire-control');
  return isUnlocked(c, `part:${partId}`);
}

export interface PartOption {
  id: string;
  name: string;
  desc: string;
  /** 지금 이 기체에 달 수 있는가 */
  usable: boolean;
  /** 못 다는 이유 (연구 필요·상위 기체 전용) */
  reason: string | null;
}

/** 이 기체가 고를 수 있는 무장 목록 (전부, 못 쓰는 것은 이유와 함께) */
export function weaponOptions(c: CampaignState, icpt: InterceptorRecord): PartOption[] {
  return Object.values(AIR_WEAPONS).map((w) => {
    const reason = !partUnlocked(c, w.id) ? '연구 필요' : w.advOnly && icpt.hullType !== 'interceptor-adv' ? '상위 요격기 전용' : null;
    return { id: w.id, name: w.name, desc: w.desc, usable: reason === null, reason };
  });
}

/** 미사일 칸 목록 (비움은 화면이 따로 더한다) */
export function missileOptions(c: CampaignState): PartOption[] {
  return Object.values(AIR_MISSILES).map((m) => {
    const reason = partUnlocked(c, m.id) ? null : '연구 필요';
    return { id: m.id, name: m.name, desc: m.desc, usable: reason === null, reason };
  });
}

/** 보조 모듈 목록 */
export function moduleOptions(c: CampaignState): PartOption[] {
  return Object.values(AIR_MODULES).map((m) => {
    const reason = partUnlocked(c, m.id) ? null : m.id === 'mod-fcs' ? '개량 공방 과제 필요' : '연구 필요';
    return { id: m.id, name: m.name, desc: m.desc, usable: reason === null, reason };
  });
}

/** 무장 교체. 같은 무장이면 그대로. 대기 중이면 재무장 1일, 정비 중이면 남은 정비에 포함 */
export function equipWeapon(campaign: CampaignState, interceptorId: string, partId: string): MetaResult<object> {
  const i = campaign.interceptors.findIndex((x) => x.id === interceptorId);
  if (i < 0) return { ok: false, error: 'unknown_interceptor' };
  const opt = weaponOptions(campaign, campaign.interceptors[i]).find((o) => o.id === partId);
  if (!opt || !opt.usable) return { ok: false, error: 'unknown_part' };
  const c = structuredClone(campaign);
  const icpt = c.interceptors[i];
  if (icpt.weaponPart === partId) return { ok: true, campaign: c };
  icpt.weaponPart = partId;
  startRearm(icpt);
  return { ok: true, campaign: c };
}

/** 미사일 교체 (null = 비움). 규칙은 무장 교체와 같고, 둘을 함께 바꿔도 재무장은 1일이다 */
export function equipMissile(campaign: CampaignState, interceptorId: string, partId: string | null): MetaResult<object> {
  const i = campaign.interceptors.findIndex((x) => x.id === interceptorId);
  if (i < 0) return { ok: false, error: 'unknown_interceptor' };
  if (partId !== null && !missileOptions(campaign).some((o) => o.id === partId && o.usable)) return { ok: false, error: 'unknown_part' };
  const c = structuredClone(campaign);
  const icpt = c.interceptors[i];
  if (resolveLoadout(icpt).missilePart === partId) return { ok: true, campaign: c };
  icpt.missilePart = partId;
  startRearm(icpt);
  return { ok: true, campaign: c };
}

function startRearm(icpt: InterceptorRecord): void {
  if (icpt.status !== 'ready') return;
  icpt.status = 'rearming';
  icpt.repairDays = 1;
}

/** 모듈 교체 (칸 수 안, 같은 모듈 두 번 불가). 바로 적용 */
export function equipModules(campaign: CampaignState, interceptorId: string, modules: readonly string[]): MetaResult<object> {
  const i = campaign.interceptors.findIndex((x) => x.id === interceptorId);
  if (i < 0) return { ok: false, error: 'unknown_interceptor' };
  const icpt = campaign.interceptors[i];
  const slots = HULLS[icpt.hullType]?.moduleSlots ?? 1;
  if (modules.length > slots || new Set(modules).size !== modules.length) return { ok: false, error: 'unknown_part' };
  if (modules.some((m) => !partUnlocked(campaign, m))) return { ok: false, error: 'unknown_part' };
  const c = structuredClone(campaign);
  c.interceptors[i].moduleParts = [...modules];
  return { ok: true, campaign: c };
}

/** 긴급 수리 비용 (정비 중이 아니면 null) */
export function rushRepairCost(icpt: InterceptorRecord): number | null {
  if (icpt.status === 'ready') return null;
  return Math.max(1, icpt.repairDays) * RUSH_REPAIR_ALLOY_PER_DAY;
}

/** 긴급 수리: 합금을 내고 바로 출격 가능 (내구 가득) */
export function rushRepair(campaign: CampaignState, interceptorId: string): MetaResult<object> {
  const i = campaign.interceptors.findIndex((x) => x.id === interceptorId);
  if (i < 0) return { ok: false, error: 'unknown_interceptor' };
  const cost = rushRepairCost(campaign.interceptors[i]);
  if (cost === null) return { ok: false, error: 'interceptor_unavailable' };
  if ((campaign.materials.alloy ?? 0) < cost) return { ok: false, error: 'not_enough_materials' };
  const c = structuredClone(campaign);
  c.materials.alloy -= cost;
  const icpt = c.interceptors[i];
  icpt.status = 'ready';
  icpt.repairDays = 0;
  icpt.hull = icpt.hullMax;
  return { ok: true, campaign: c };
}

/** 성능 비교용 수치 (공중전 계산과 같은 식, 화면 표시용) */
export interface InterceptorStats {
  hullMax: number;
  speed: number;
  agility: number;
  /** 모선 상대 초당 기본 피해: 주무장 + 미사일 (피해 × 발 수 ÷ 간격 × 조준 숙련 × 모선 배율) */
  bossDps: number;
  range: number;
  /** 받는 피해 감소 % */
  armorPct: number;
  /** 회피 기동 재사용(초) */
  rollCooldown: number;
}

/** 기체 + 파일럿 + (바꿔 볼) 장비 → 수치. weaponPart·moduleParts·missilePart 를 주면 그 장비로 계산한다 */
export function interceptorStats(icpt: InterceptorRecord, pilot: PilotRecord | null, weaponPart = icpt.weaponPart, moduleParts: readonly string[] = icpt.moduleParts, missilePart: string | null = resolveLoadout(icpt).missilePart): InterceptorStats {
  const w = AIR_WEAPONS[weaponPart] ?? AIR_WEAPONS[DEFAULT_AIR_WEAPON];
  const m = missilePart ? AIR_MISSILES[missilePart] : undefined;
  const sk = pilot?.skills ?? { aim: 0, maneuver: 0, composure: 0 };
  const has = (id: string) => moduleParts.includes(id);
  const reload = pilot?.perks?.includes('quick-reload') ? PERK_FX.missileReload : 1;
  const thr = AIR_MODULES['mod-thruster'];
  const fcs = has('mod-fcs') ? (AIR_MODULES['mod-fcs'].intervalMul ?? 1) : 1;
  const plating = has('mod-plating') ? (AIR_MODULES['mod-plating'].damageReduction ?? 0) : 0;
  const dodge = has('mod-dodge') ? (AIR_MODULES['mod-dodge'].rollCooldownMul ?? 1) : 1;
  const shots = w.mode === 'beam' ? (w.beamTicks ?? 4) : Math.max(1, w.count);
  return {
    hullMax: Math.round(icpt.hullMax),
    speed: Math.round(icpt.speed * (has('mod-thruster') ? (thr.speedMul ?? 1) : 1)),
    agility: Math.min(100, Math.round(icpt.agility + (has('mod-thruster') ? (thr.agilityAdd ?? 0) : 0) + PS.maneuverAgility * sk.maneuver)),
    bossDps: Math.round((((w.damage * shots) / w.interval) * (w.bossMul ?? 1) + (m ? ((m.damage * m.count) / (m.reload * reload)) * m.bossMul : 0)) * (1 / fcs) * (1 + PS.aimDamage * sk.aim)),
    range: w.range,
    armorPct: Math.round(Math.min(0.6, plating + PS.composureReduction * sk.composure) * 100),
    rollCooldown: +(AIR_CONTROL.rollCooldown * dodge * Math.max(0.4, 1 - PS.maneuverRoll * sk.maneuver)).toFixed(2),
  };
}
