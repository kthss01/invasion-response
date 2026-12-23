// 기갑병의 기지 규칙 (강화 병사 09 4절): 개조, 슈트 올리기와 다시 만들기, 기관포 올리기, 수송기 자리. 결정적이고 무작위를 쓰지 않는다.
// 개조는 기갑 연구실에서 며칠 걸리는 강화 작업(enhance.ts)이고, 슈트와 기관포는 다른 장비처럼 정비소에서 바로 만든다.
import { findAbility } from '../content/classes';
import { findGene } from '../content/genes';
import { MECH_CANNON_COST, MECH_CONVERT, MECH_REBUILD_RATE, MECH_SEATS, MECH_SUIT_COST, mechOptions, type MechSuitTier } from '../content/mech';
import type { ResourceBag, SoldierRecord, UnlockId, WeaponTier } from '../squad/contract';
import { beginEnhance, enhanceBlock } from './enhance';
import { onMission, unequipAll } from './equipment';
import { payBag, resolveBag } from './campaign';
import { hasFacility, isUnlocked } from './research';
import type { CampaignState, EnhanceJob, MetaError, MetaResult } from './types';

/** 이 분대가 쓰는 수송기 자리. 기갑병 한 명이 MECH_SEATS 칸을 쓴다 [잠정, 사용자 미확정] */
export function squadSeats(squad: readonly Pick<SoldierRecord, 'enhance'>[]): number {
  return squad.reduce((n, s) => n + (s.enhance?.mech ? MECH_SEATS : 1), 0);
}

/** 개조하면 사라지는 것 (화면이 확인 전에 보여 준다) */
export interface MechLoss {
  /** 쓰지 못하게 되는 병과 능력 ID */
  abilities: string[];
  /** 사라지는 유전자 ID */
  genes: string[];
  /** 감응 재능이 사라지는가 */
  psi: boolean;
}

export interface MechConvertInfo {
  cost: ResourceBag;
  days: number;
  loss: MechLoss;
  /** 지금 할 수 없으면 사유 (재료 부족 포함) */
  block: MetaError | null;
}

/** 표시용: 이 대원을 기갑병으로 개조할 수 있는가. 이미 기갑병이면 null */
export function mechConvertInfo(c: CampaignState, soldierId: string): MechConvertInfo | null {
  const s = c.roster.find((x) => x.id === soldierId);
  if (!s || s.enhance?.mech) return null;
  const cost = MECH_SUIT_COST[1].cost;
  let block = enhanceBlock(c, s, 'mech');
  if (!block && (s.classId === 'rookie' || s.rank < MECH_CONVERT.minRank)) block = 'rank_requirement';
  if (!block && !resolveBag(c, cost)) block = 'not_enough_materials';
  return {
    cost: { ...cost },
    days: MECH_CONVERT.days,
    loss: {
      abilities: s.abilities.filter((id) => findAbility(id)),
      genes: Object.values(s.enhance?.genes ?? {}).filter((id) => findGene(id)),
      psi: s.enhance?.psi?.gifted ?? false,
    },
    block,
  };
}

/** 기갑병 개조를 시작한다. pick 은 1단계 능력. 낀 장비는 창고로 돌아간다(기갑병은 슈트 장비만 쓴다) */
export function convertToMech(campaign: CampaignState, soldierId: string, pick: string): MetaResult<{ job: EnhanceJob }> {
  const info = mechConvertInfo(campaign, soldierId);
  if (!info) return { ok: false, error: campaign.roster.some((s) => s.id === soldierId) ? 'mech_already' : 'unknown_soldier' };
  if (info.block) return { ok: false, error: info.block };
  if (!mechOptions(1).some((o) => o.id === pick)) return { ok: false, error: 'invalid_ability' };
  const bare = unequipAll(campaign, soldierId);
  return beginEnhance(bare.ok ? bare.campaign : campaign, soldierId, { kind: 'mech', days: info.days, mech: { suit: 1, pick } }, info.cost);
}

/** 정비소에서 이 기갑병에게 만들어 줄 수 있는 것 하나 */
export interface MechWork {
  cost: ResourceBag;
  /** 연구로 열려 있어야 하는 것. 이미 열렸거나 조건이 없으면 없다 */
  needs?: UnlockId;
  block: MetaError | null;
}

export interface MechWorkshop {
  /** 다음 슈트. rebuild 면 잃은 슈트를 같은 단계로 다시 만든다(고른 능력은 그대로). 최고 단계면 null */
  suit: (MechWork & { tier: MechSuitTier; rebuild: boolean }) | null;
  /** 다음 기관포 단계. 최고 단계면 null */
  cannon: (MechWork & { tier: Exclude<WeaponTier, 'conventional'> }) | null;
}

function workBlock(c: CampaignState, s: SoldierRecord, w: { cost: ResourceBag; unlock?: UnlockId }): MechWork {
  const locked = w.unlock !== undefined && !isUnlocked(c, w.unlock);
  let block: MetaError | null = null;
  if (!hasFacility(c, 'mech-lab')) block = 'no_facility';
  else if (onMission(c, s.id)) block = 'mission_in_progress';
  else if (locked) block = 'locked';
  else if (!resolveBag(c, w.cost)) block = 'not_enough_materials';
  return { cost: w.cost, ...(locked ? { needs: w.unlock } : {}), block };
}

/** 표시용: 이 기갑병의 다음 슈트와 다음 기관포. 기갑병이 아니면 null */
export function mechWorkshop(c: CampaignState, soldierId: string): MechWorkshop | null {
  const s = c.roster.find((x) => x.id === soldierId);
  const m = s?.enhance?.mech;
  if (!s || !m) return null;
  const rebuild = m.suit === 0;
  // 잃은 슈트의 단계는 고른 능력 수로 안다 (단계마다 하나씩 고른다)
  const tier = (rebuild ? Math.min(3, Math.max(1, m.picks.length)) : m.suit + 1) as MechSuitTier;
  const def = tier <= 3 ? MECH_SUIT_COST[tier] : null;
  const cost = def && rebuild ? Object.fromEntries(Object.entries(def.cost).map(([k, n]) => [k, Math.ceil((n ?? 0) * MECH_REBUILD_RATE)])) : def?.cost;
  const next = m.weaponTier === 'conventional' ? 'laser' : m.weaponTier === 'laser' ? 'pulse' : null;
  return {
    suit: def && cost ? { tier, rebuild, ...workBlock(c, s, rebuild ? { cost } : { ...def, cost }) } : null,
    cannon: next ? { tier: next, ...workBlock(c, s, MECH_CANNON_COST[next]) } : null,
  };
}

/** 다음 슈트를 만든다. 단계를 올리면 pick 으로 그 단계 능력을 고르고, 잃은 슈트를 다시 만들 때는 고른 능력이 그대로다 */
export function buildSuit(campaign: CampaignState, soldierId: string, pick?: string): MetaResult<{ suit: MechSuitTier }> {
  const w = mechWorkshop(campaign, soldierId);
  if (!w) return { ok: false, error: campaign.roster.some((s) => s.id === soldierId) ? 'not_mech' : 'unknown_soldier' };
  if (!w.suit) return { ok: false, error: 'mech_max' };
  const { tier, rebuild, block, cost } = w.suit;
  if (block) return { ok: false, error: block };
  if (!rebuild && !mechOptions(tier).some((o) => o.id === pick)) return { ok: false, error: 'invalid_ability' };
  const c = structuredClone(campaign);
  payBag(c, cost);
  const m = c.roster.find((x) => x.id === soldierId)!.enhance!.mech!;
  m.suit = tier;
  if (!rebuild) m.picks = [...m.picks.slice(0, tier - 1), pick!];
  return { ok: true, campaign: c, suit: tier };
}

/** 회전식 기관포를 한 단계 올린다. 슈트를 잃은 동안에도 할 수 있다 */
export function upgradeCannon(campaign: CampaignState, soldierId: string): MetaResult<{ tier: WeaponTier }> {
  const w = mechWorkshop(campaign, soldierId);
  if (!w) return { ok: false, error: campaign.roster.some((s) => s.id === soldierId) ? 'not_mech' : 'unknown_soldier' };
  if (!w.cannon) return { ok: false, error: 'mech_max' };
  if (w.cannon.block) return { ok: false, error: w.cannon.block };
  const c = structuredClone(campaign);
  payBag(c, w.cannon.cost);
  c.roster.find((x) => x.id === soldierId)!.enhance!.mech!.weaponTier = w.cannon.tier;
  return { ok: true, campaign: c, tier: w.cannon.tier };
}
