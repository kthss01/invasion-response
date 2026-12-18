// 캠페인 생성, 자원, 명단(신병 모집·해고), 출격 대원 변환.
// 규칙 함수는 입력 캠페인을 바꾸지 않고 복사본을 돌려준다(MetaResult).
import { RECRUIT, RECRUIT_STATS } from '../content/classes';
import { DEFAULT_ARMOR, STARTING_INVENTORY, weaponStockItem } from '../content/items';
import type { Cost } from '../content/items';
import { FAMILY_NAMES, GIVEN_NAMES } from '../content/names';
import { STARTING_MATERIALS } from '../content/research';
import type { DeployedSoldier, MaterialId, SoldierRecord } from '../squad/contract';
import { SQUAD_SIZE } from '../squad/contract';
import { refreshMissions } from './missions';
import { nextRng, pick, randInt } from './random';
import type { CampaignState, MetaResult } from './types';

export const MATERIAL_IDS: readonly MaterialId[] = ['sample', 'alloy', 'core'];

export interface NewCampaignOptions {
  /** 시작 신병 수. 생략하면 RECRUIT.initialRoster 범위에서 시드로 정한다. */
  rosterSize?: number;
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
    research: { completed: [], active: null },
    squadSize: SQUAD_SIZE.initial,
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
  refreshMissions(c, true);
  return c;
}

/** 신병 한 명을 만든다(캠페인의 일련번호·무작위를 소비한다). 명단에 넣지는 않는다. */
export function createRecruit(c: CampaignState): SoldierRecord {
  const rng = nextRng(c);
  const used = new Set(c.roster.map((s) => s.name).concat(c.memorial.map((m) => m.name)));
  let name = '';
  // 이름이 겹치지 않게 몇 번 다시 뽑는다. 그래도 겹치면 그대로 쓴다(이름은 식별자가 아니다).
  for (let tries = 0; tries < 8; tries++) {
    name = pick(rng, FAMILY_NAMES) + pick(rng, GIVEN_NAMES);
    if (!used.has(name)) break;
  }
  const id = `s${c.nextSoldierSerial}`;
  c.nextSoldierSerial += 1;
  return {
    id,
    name,
    classId: 'rookie',
    rank: 0,
    aim: randInt(rng, RECRUIT_STATS.aim[0], RECRUIT_STATS.aim[1]),
    maxHp: randInt(rng, RECRUIT_STATS.maxHp[0], RECRUIT_STATS.maxHp[1]),
    mobility: randInt(rng, RECRUIT_STATS.mobility[0], RECRUIT_STATS.mobility[1]),
    will: randInt(rng, RECRUIT_STATS.will[0], RECRUIT_STATS.will[1]),
    defense: RECRUIT_STATS.defense,
    xp: 0,
    abilities: [],
    kills: 0,
    missions: 0,
    shotsFired: 0,
    shotsHit: 0,
    status: 'ready',
    woundMissions: 0,
    loadout: { weaponTier: 'conventional', armor: DEFAULT_ARMOR, items: [] },
  };
}

/** 신병 모집: 자원을 내고 명단에 신병 1명을 더한다. */
export function recruit(campaign: CampaignState): MetaResult<{ soldier: SoldierRecord }> {
  if (campaign.roster.length >= RECRUIT.rosterMax) return { ok: false, error: 'roster_full' };
  if (!canAfford(campaign, RECRUIT.cost)) return { ok: false, error: 'not_enough_materials' };
  const c = structuredClone(campaign);
  pay(c, RECRUIT.cost);
  const soldier = createRecruit(c);
  c.roster.push(soldier);
  return { ok: true, campaign: c, soldier: structuredClone(soldier) };
}

/** 해고: 명단에서 빼고 장비를 재고로 돌린다(추모 명단에는 남지 않는다). 출격 중인 대원은 해고할 수 없다. */
export function dismissSoldier(campaign: CampaignState, soldierId: string): MetaResult {
  const idx = campaign.roster.findIndex((s) => s.id === soldierId);
  if (idx < 0) return { ok: false, error: 'unknown_soldier' };
  if (campaign.activeMission?.squadIds.includes(soldierId)) return { ok: false, error: 'mission_in_progress' };
  const c = structuredClone(campaign);
  const [s] = c.roster.splice(idx, 1);
  returnLoadoutToStock(c, s);
  return { ok: true, campaign: c };
}

export function findSoldier(c: CampaignState, soldierId: string): SoldierRecord | undefined {
  return c.roster.find((s) => s.id === soldierId);
}

/** 기지 기록 → 런에 넘길 출격 대원. 능력치는 기록 그대로이고, 장비 효과(조준경·방어구)는 시뮬레이션이 loadout 으로 더한다. */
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
    loadout: { weaponTier: s.loadout.weaponTier, armor: s.loadout.armor, items: s.loadout.items.slice() },
  };
  if (s.nickname !== undefined) d.nickname = s.nickname;
  return d;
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

/** 대원 장착 장비 중 재고로 세는 장비 ID 목록 (무기 단계 재고, 방어구, 소형 장비) */
export function countedLoadoutItems(s: SoldierRecord): string[] {
  const out: string[] = [];
  const weapon = weaponStockItem(s.loadout.weaponTier);
  if (weapon) out.push(weapon);
  if (s.loadout.armor !== DEFAULT_ARMOR) out.push(s.loadout.armor);
  out.push(...s.loadout.items);
  return out;
}
