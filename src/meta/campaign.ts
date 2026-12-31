// 캠페인 생성, 자원, 명단(시작 신병·해고, 영입은 rescue.ts), 출격 대원 변환.
// 규칙 함수는 입력 캠페인을 바꾸지 않고 복사본을 돌려준다(MetaResult).
import { startingInterceptors } from './air';
import { startingPilots } from './pilots';
import { newBaseLayout } from './facilities';
import { RANK_XP, RECRUIT, RECRUIT_STATS, STAT_CAP } from '../content/classes';
import { DEFAULT_ARMOR, STARTING_GRENADIERS, STARTING_INVENTORY, findItem } from '../content/items';
import { gunStockItem } from '../content/guns';
import type { Cost } from '../content/items';
import { RESCUE_MISSION } from '../content/rescue';
import type { Rng } from '../core/rng';
import { FAMILY_NAMES, GIVEN_NAMES } from '../content/names';
import { CAMPAIGN_START_HOUR, STARTING_MATERIALS, STARTING_STAFFING, findTraining } from '../content/research';
import type { TrainingEffect } from '../content/research';
import type { DeployedSoldier, GunId, MaterialId, MechBuild, PsiLevel, TargetPriority, RankIndex, ResourceBag, SoldierRecord } from '../squad/contract';
import { CLASS_DEFAULT_GUN, CLASS_DEFAULT_TARGET, OFFICER_MIN_RANK, SQUAD_SIZE } from '../squad/contract';
import { CAMPAIGN_RULES } from '../content/campaignRules';
import { applyFatigue } from './fatigue';
import { refreshMissions } from './missions';
import { foundingSquads, leaveSquad } from './squads';
import type { StrategyDifficulty } from '../content/strategy';
import { newStrategyState, syncThreat } from './strategy';
import { nextRng, pick, randInt } from './random';
import type { CampaignState, MetaResult } from './types';

export const MATERIAL_IDS: readonly MaterialId[] = ['sample', 'alloy', 'core'];

export interface NewCampaignOptions {
  /** 시작 신병 수. 생략하면 RECRUIT.initialRoster 범위에서 시드로 정한다. */
  rosterSize?: number;
  /** 본부 지역 (전략층 04 3.2, src/content/strategy.ts). 생략하면 DEFAULT_HQ_REGION */
  hqRegion?: string;
  /** 난이도 (04 3.3). 생략하면 보통 */
  difficulty?: StrategyDifficulty;
}

/** 새 캠페인. 같은 시드는 같은 명단·미션을 만든다. */
export function newCampaign(seed: number, options: NewCampaignOptions = {}): CampaignState {
  const c: CampaignState = {
    seed: seed >>> 0,
    rngCounter: 0,
    nextSoldierSerial: 1,
    nextMissionSerial: 1,
    materials: { ...STARTING_MATERIALS },
    roster: [],
    memorial: [],
    inventory: { ...STARTING_INVENTORY },
    stores: {},
    research: { active: null, queue: [], started: {}, done: [], credits: [] },
    day: 0,
    hour: CAMPAIGN_START_HOUR,
    staffing: { ...STARTING_STAFFING },
    base: newBaseLayout(seed >>> 0),
    foundry: { active: [], done: [] },
    contacts: [],
    interceptorMemorial: [],
    ufosShotDown: 0,
    squadSize: SQUAD_SIZE.initial,
    training: [],
    interceptors: startingInterceptors(seed >>> 0),
    pilots: startingPilots(seed >>> 0, startingInterceptors(seed >>> 0)),
    strategy: newStrategyState(options.hqRegion, { seed, difficulty: options.difficulty }),
    rescue: { candidates: [], nextMissionDay: RESCUE_MISSION.firstDay, enlisted: 0, returned: 0 },
    squads: [],
    nextSquadSerial: 1,
    recruitOrder: null,
    enhanceJobs: [],
    threat: 0,
    storyProgress: 0,
    missions: [],
    activeMission: null,
    missionsFlown: 0,
    log: [],
    quarantine: {},
  };
  const [min, max] = RECRUIT.initialRoster;
  const count = options.rosterSize ?? randInt(nextRng(c), min, max);
  for (let i = 0; i < count; i++) c.roster.push(createRecruit(c));
  Object.assign(c, foundingSquads(c.roster));
  // 첫 작전부터 수류탄을 쓸 수 있게 첫 분대 뒤쪽 대원들이 들고 시작한다 (결정 94). 창고 재고와는 별개다
  for (const id of c.squads[0].memberIds.slice(SQUAD_SIZE.initial - STARTING_GRENADIERS, SQUAD_SIZE.initial)) {
    c.roster.find((s) => s.id === id)?.loadout.items.push('grenade');
  }
  // 방패도 첫 작전에서 바로 보이게 한 명이 들고 시작한다 (19 문서 6절)
  c.roster.find((s) => s.id === c.squads[0].memberIds[0] && s.loadout.items.length === 0)?.loadout.items.push('riot_shield');
  refreshMissions(c, true);
  syncThreat(c);
  return c;
}

/** 신병 한 명을 만든다(캠페인의 일련번호·무작위를 소비한다). 명단에 넣지는 않는다. */
export function createRecruit(c: CampaignState): SoldierRecord {
  return rollRecruit(c, nextRng(c));
}

/** 주어진 무작위로 신병을 굴린다. 일련번호만 쓴다 (시작 명단·일반 모집 공용) */
export function rollRecruit(c: CampaignState, rng: Rng): SoldierRecord {
  const used = new Set([...c.roster, ...c.memorial, ...c.rescue.candidates].map((p) => p.name));
  let name = '';
  // 이름이 겹치지 않게 몇 번 다시 뽑는다. 그래도 겹치면 그대로 쓴다(이름은 식별자가 아니다).
  for (let tries = 0; tries < 8; tries++) {
    name = pick(rng, FAMILY_NAMES) + pick(rng, GIVEN_NAMES);
    if (!used.has(name)) break;
  }
  const id = `s${c.nextSoldierSerial}`;
  c.nextSoldierSerial += 1;
  // 능력치를 굴리는 순서를 바꾸지 않는다 (같은 시드 = 같은 명단)
  const aim = randInt(rng, RECRUIT_STATS.aim[0], RECRUIT_STATS.aim[1]);
  const maxHp = randInt(rng, RECRUIT_STATS.maxHp[0], RECRUIT_STATS.maxHp[1]);
  const mobility = randInt(rng, RECRUIT_STATS.mobility[0], RECRUIT_STATS.mobility[1]);
  const will = randInt(rng, RECRUIT_STATS.will[0], RECRUIT_STATS.will[1]);
  return rookieRecord(id, name, { aim, maxHp, mobility, will });
}

/** 새로 들어온 대원의 경험치: 선발 입대 과정을 마쳤으면 바로 병과를 고르는 일병 경험치(결정 37), 아니면 경력만큼 */
export function recruitExperience(c: CampaignState, experience = 0): number {
  return trainingEffects(c).recruitRank1 ? Math.max(RANK_XP[1], experience) : experience;
}

/** 기본 장비를 든 신병 기록 (시작 명단·구조 영입·지원 대원 공용) */
export function rookieRecord(id: string, name: string, stats: { aim: number; maxHp: number; mobility: number; will: number }): SoldierRecord {
  return {
    id,
    name,
    classId: 'rookie',
    rank: 0,
    aim: stats.aim,
    maxHp: stats.maxHp,
    mobility: stats.mobility,
    will: stats.will,
    defense: RECRUIT_STATS.defense,
    xp: 0,
    abilities: [],
    kills: 0,
    missions: 0,
    shotsFired: 0,
    shotsHit: 0,
    status: 'ready',
    woundMissions: 0,
    loadout: { weaponTier: 'conventional', gun: CLASS_DEFAULT_GUN.rookie, armor: DEFAULT_ARMOR, items: [] },
    targetPriority: CLASS_DEFAULT_TARGET.rookie,
  };
}

/** 해고: 명단에서 빼고 장비를 재고로 돌린다(추모 명단에는 남지 않는다). 출격 중인 대원은 해고할 수 없다. */
export function dismissSoldier(campaign: CampaignState, soldierId: string): MetaResult {
  const idx = campaign.roster.findIndex((s) => s.id === soldierId);
  if (idx < 0) return { ok: false, error: 'unknown_soldier' };
  if (campaign.activeMission?.squadIds.includes(soldierId)) return { ok: false, error: 'mission_in_progress' };
  if (campaign.roster[idx].status === 'enhancing') return { ok: false, error: 'soldier_enhancing' };
  const c = structuredClone(campaign);
  const [s] = c.roster.splice(idx, 1);
  returnLoadoutToStock(c, s);
  leaveSquad(c, s.id);
  return { ok: true, campaign: c };
}

export function findSoldier(c: CampaignState, soldierId: string): SoldierRecord | undefined {
  return c.roster.find((s) => s.id === soldierId);
}

/** 기지 기록 → 런에 넘길 출격 대원. 능력치는 기록에 피로 불이익(fatigue.ts)만 반영하고, 장비 효과(조준경·방어구)는 시뮬레이션이 loadout 으로 더한다. */
export function toDeployed(s: SoldierRecord): DeployedSoldier {
  const d: DeployedSoldier = {
    id: s.id,
    name: s.name,
    classId: s.classId,
    rank: s.rank,
    aim: s.aim,
    maxHp: s.maxHp,
    mobility: s.mobility,
    will: s.will,
    defense: s.defense,
    abilities: s.abilities.slice(),
    loadout: { weaponTier: s.loadout.weaponTier, gun: loadoutGun(s), armor: s.loadout.armor, items: s.loadout.items.slice() },
    targetPriority: soldierTargetPriority(s),
  };
  if (s.nickname !== undefined) d.nickname = s.nickname;
  const e = s.enhance;
  if (e?.genes) d.genes = { ...e.genes };
  if (e?.psi?.gifted && e.psi.level > 0) d.psi = { level: e.psi.level as PsiLevel, picks: e.psi.picks.slice() };
  if (e?.mech && e.mech.suit > 0) {
    // 기갑병은 병과 능력을 쓰지 않고 전용 기관포를 쓴다 (09 4절)
    d.mech = { suit: e.mech.suit as MechBuild['suit'], picks: e.mech.picks.slice() };
    d.abilities = [];
    d.loadout.weaponTier = e.mech.weaponTier;
  }
  applyFatigue(d, s.fatigue, CAMPAIGN_RULES.hpCells);
  return d;
}

/** 이수한 훈련 과제 효과 합계 */
export function trainingEffects(c: CampaignState): Required<TrainingEffect> {
  const out: Required<TrainingEffect> = { recruitRank1: false, woundReduction: 0, killXpCapBonus: 0, bleedOutBonusSec: 0, willGrowthBonus: 0, abilityRetrain: false };
  for (const id of c.training) {
    const e = findTraining(id)?.effect;
    if (!e) continue;
    out.recruitRank1 ||= e.recruitRank1 ?? false;
    out.woundReduction += e.woundReduction ?? 0;
    out.killXpCapBonus += e.killXpCapBonus ?? 0;
    out.bleedOutBonusSec += e.bleedOutBonusSec ?? 0;
    out.willGrowthBonus += e.willGrowthBonus ?? 0;
    out.abilityRetrain ||= e.abilityRetrain ?? false;
  }
  return out;
}

/** 장비를 반영한 능력치 (표시용) */
export interface EffectiveStats {
  aim: number;
  maxHp: number;
  mobility: number;
  will: number;
  /** 받는 피해 감소(%) = 기본 방어 + 방어구 피해 감소 × 100 */
  defense: number;
}

/**
 * 대원 기록 + 장착 장비(방어구·소형 장비 effect) = 실효 능력치. 병영·출격 준비 화면 표시용이다.
 * 런에 넘기는 DeployedSoldier 는 기본 능력치이고, 시뮬레이션이 loadout 의 장비 효과를 직접 더한다(이중 적용 방지).
 */
export function effectiveStats(s: SoldierRecord): EffectiveStats {
  const out: EffectiveStats = { aim: s.aim, maxHp: s.maxHp, mobility: s.mobility, will: s.will, defense: s.defense };
  for (const id of [s.loadout.armor, ...s.loadout.items]) {
    const e = findItem(id)?.effect;
    if (!e) continue;
    out.aim += e.aim ?? 0;
    out.maxHp += e.maxHp ?? 0;
    out.mobility += e.mobility ?? 0;
    out.will += e.will ?? 0;
    out.defense += Math.round((e.damageReduction ?? 0) * 100);
  }
  out.aim = Math.min(STAT_CAP.aim, out.aim);
  out.will = Math.min(STAT_CAP.will, out.will);
  return out;
}

/**
 * 분대장: 출격 분대에서 계급이 가장 높은 장교(소위 이상). 같은 계급이면 앞 순서. 장교가 없으면 null (설계 3.2).
 * 지휘 보너스 수치와 적용은 시뮬레이션 몫이다.
 */
export function squadLeader<T extends { rank: RankIndex }>(squad: readonly T[]): T | null {
  let best: T | null = null;
  for (const s of squad) {
    if (s.rank >= OFFICER_MIN_RANK && (!best || s.rank > best.rank)) best = s;
  }
  return best;
}

export function canAfford(c: CampaignState, cost: Cost): boolean {
  return MATERIAL_IDS.every((m) => c.materials[m] >= (cost[m] ?? 0));
}

/** 자원 차감. 호출 전에 canAfford 로 확인한다. */
export function pay(c: CampaignState, cost: Cost): void {
  for (const m of MATERIAL_IDS) c.materials[m] -= cost[m] ?? 0;
}

export function gain(c: CampaignState, amount: Partial<Record<MaterialId, number>>): void {
  for (const m of MATERIAL_IDS) c.materials[m] += Math.max(0, Math.floor(amount[m] ?? 0));
}

export function addStock(c: CampaignState, itemId: string, n = 1): void {
  c.inventory[itemId] = (c.inventory[itemId] ?? 0) + n;
}

/** 장착 장비 중 재고로 세는 것(기본 지급이 아닌 것)을 재고로 돌린다. 장착은 기본값으로 되돌리지 않는다. */
export function returnLoadoutToStock(c: CampaignState, s: SoldierRecord): void {
  for (const id of countedLoadoutItems(s)) addStock(c, id);
}

/** 대원이 든 총기 (결정 35). 이전 데이터처럼 비어 있으면 병과 기본 총 */
export function loadoutGun(s: Pick<SoldierRecord, 'classId' | 'loadout'>): GunId {
  return s.loadout.gun ?? CLASS_DEFAULT_GUN[s.classId];
}

/** 대원의 표적 우선순위 (결정 39). 비었으면 병과 기본값 */
export function soldierTargetPriority(s: Pick<SoldierRecord, 'classId' | 'targetPriority'>): TargetPriority {
  return s.targetPriority ?? CLASS_DEFAULT_TARGET[s.classId];
}

/** 대원 장착 장비 중 재고로 세는 장비 ID 목록 (총기 × 단계 재고, 방어구, 소형 장비) */
export function countedLoadoutItems(s: SoldierRecord): string[] {
  const out: string[] = [];
  const weapon = gunStockItem(loadoutGun(s), s.loadout.weaponTier);
  if (weapon) out.push(weapon);
  if (s.loadout.armor !== DEFAULT_ARMOR) out.push(s.loadout.armor);
  out.push(...s.loadout.items);
  return out;
}

// ─── 연구 재료 (ItemKey 묶음) ─────────────────────────────

export function isMaterialId(key: string): key is MaterialId {
  return (MATERIAL_IDS as readonly string[]).includes(key);
}

/** 재료 키 하나의 보유량. 기본 3종은 materials, 나머지는 stores */
export function bagCount(c: CampaignState, key: string): number {
  return isMaterialId(key) ? c.materials[key] : (c.stores[key] ?? 0);
}

/**
 * 묶음을 실제로 낼 키·수량으로 푼다. `weapon:*` 같은 와일드카드는 그 접두사의 보유 키를 이름순으로 골라 채운다.
 * 모자라면 null.
 */
export function resolveBag(c: CampaignState, bag: ResourceBag): Record<string, number> | null {
  const out: Record<string, number> = {};
  const entries = Object.entries(bag) as [string, number][];
  for (const [key, n] of entries) {
    if (!key.endsWith(':*') && n > 0) out[key] = (out[key] ?? 0) + n;
  }
  for (const [key, n] of entries) {
    if (!key.endsWith(':*') || n <= 0) continue;
    const prefix = key.slice(0, -1);
    let need = n;
    for (const k of Object.keys(c.stores).filter((x) => x.startsWith(prefix)).sort()) {
      const free = bagCount(c, k) - (out[k] ?? 0);
      const take = Math.min(free, need);
      if (take > 0) {
        out[k] = (out[k] ?? 0) + take;
        need -= take;
      }
      if (need === 0) break;
    }
    if (need > 0) return null;
  }
  return Object.entries(out).every(([k, n]) => bagCount(c, k) >= n) ? out : null;
}

export function canAffordBag(c: CampaignState, bag: ResourceBag): boolean {
  return resolveBag(c, bag) !== null;
}

/** 묶음을 낸다(복사본에만 호출). 낸 키·수량을 돌려주고, 모자라면 아무것도 내지 않고 null */
export function payBag(c: CampaignState, bag: ResourceBag): Record<string, number> | null {
  const resolved = resolveBag(c, bag);
  if (!resolved) return null;
  for (const [k, n] of Object.entries(resolved)) addKey(c, k, -n);
  return resolved;
}

/** 재료 키에 n 을 더한다(음수면 뺀다). stores 에서 0 이 되면 키를 지운다 */
export function addKey(c: CampaignState, key: string, n: number): void {
  if (isMaterialId(key)) {
    c.materials[key] += n;
    return;
  }
  const v = (c.stores[key] ?? 0) + n;
  if (v > 0) c.stores[key] = v;
  else delete c.stores[key];
}
