// 장비 장착·해제, 제작, 분대 확장·장교 훈련 과제(훈련 시설). 연구 규칙은 research.ts.
import { rankName } from '../content/classes';
import { DEFAULT_ARMOR, ITEMS, ITEM_SLOTS, findItem, weaponStockItem } from '../content/items';
import type { Cost, ItemDef } from '../content/items';
import { SQUAD_SIZE_UPGRADES, TRAINING_PROJECTS, findTraining } from '../content/research';
import type { SquadSizeUpgradeDef, TrainingProjectDef } from '../content/research';
import type { RankIndex } from '../squad/contract';
import type { WeaponTier } from '../squad/contract';
import { SQUAD_SIZE } from '../squad/contract';
import { MATERIAL_IDS, addStock, canAfford, pay } from './campaign';
import { hasFacility, isUnlocked } from './research';
import { trainingCost } from './strategy/bonuses';
import type { CampaignState, MetaError, MetaResult } from './types';

// ─── 장착 ───────────────────────────────────────────────

/** 장비가 해금되었는가 (해금 키가 없거나, 연구로 열었다) */
export function itemUnlocked(c: CampaignState, item: ItemDef): boolean {
  return item.unlock === undefined || isUnlocked(c, item.unlock);
}

/** 무기 단계를 쓸 수 있는가. 재래식은 항상, 나머지는 연구 완료 후 */
export function weaponTierUnlocked(c: CampaignState, tier: WeaponTier): boolean {
  const stock = weaponStockItem(tier);
  if (!stock) return true;
  const item = findItem(stock);
  return item !== undefined && itemUnlocked(c, item);
}

export type EquipSlot = 'weapon' | 'armor' | 'item';

/**
 * 장착/해제. 장착하면 재고에서 1개 빠지고, 원래 장비는 재고로 돌아간다.
 * - weapon: value 는 무기 단계(WeaponTier). null 이면 재래식. 무기 종류는 병과가 정한다.
 * - armor: value 는 방어구 ID. null 이면 기본 방탄복.
 * - item: value 는 소형 장비 ID. null 이면 해제. itemSlot 은 칸 번호(기본 0, ITEM_SLOTS 미만).
 * 부상 중인 대원도 장비를 바꿀 수 있다. 출격 중인 대원은 바꿀 수 없다.
 */
export function equip(campaign: CampaignState, soldierId: string, slot: EquipSlot, value: string | null, itemSlot = 0): MetaResult {
  const src = campaign.roster.find((s) => s.id === soldierId);
  if (!src) return { ok: false, error: 'unknown_soldier' };
  if (campaign.activeMission?.squadIds.includes(soldierId)) return { ok: false, error: 'mission_in_progress' };
  const c = structuredClone(campaign);
  const s = c.roster.find((x) => x.id === soldierId)!;
  const err = slot === 'weapon' ? equipWeapon(c, s.loadout, value) : slot === 'armor' ? equipArmor(c, s.loadout, value) : equipItem(c, s, value, itemSlot);
  return err ? { ok: false, error: err } : { ok: true, campaign: c };
}

type Loadout = CampaignState['roster'][number]['loadout'];

function takeStock(c: CampaignState, itemId: string): MetaError | null {
  if ((c.inventory[itemId] ?? 0) <= 0) return 'out_of_stock';
  c.inventory[itemId] -= 1;
  if (c.inventory[itemId] === 0) delete c.inventory[itemId];
  return null;
}

function equipWeapon(c: CampaignState, loadout: Loadout, value: string | null): MetaError | null {
  const tier = (value ?? 'conventional') as WeaponTier;
  if (tier !== 'conventional' && tier !== 'laser' && tier !== 'pulse') return 'wrong_slot';
  if (tier === loadout.weaponTier) return null;
  if (!weaponTierUnlocked(c, tier)) return 'locked';
  const newStock = weaponStockItem(tier);
  if (newStock) {
    const err = takeStock(c, newStock);
    if (err) return err;
  }
  const oldStock = weaponStockItem(loadout.weaponTier);
  if (oldStock) addStock(c, oldStock);
  loadout.weaponTier = tier;
  return null;
}

function equipArmor(c: CampaignState, loadout: Loadout, value: string | null): MetaError | null {
  const id = value ?? DEFAULT_ARMOR;
  const item = findItem(id);
  if (!item) return 'unknown_item';
  if (item.slot !== 'armor') return 'wrong_slot';
  if (id === loadout.armor) return null;
  if (!itemUnlocked(c, item)) return 'locked';
  if (!item.standard) {
    const err = takeStock(c, id);
    if (err) return err;
  }
  if (loadout.armor !== DEFAULT_ARMOR) addStock(c, loadout.armor);
  loadout.armor = id;
  return null;
}

function equipItem(c: CampaignState, s: CampaignState['roster'][number], value: string | null, index: number): MetaError | null {
  const loadout = s.loadout;
  if (!Number.isInteger(index) || index < 0 || index >= ITEM_SLOTS) return 'invalid_slot_index';
  const current = loadout.items[index];
  if (value === null) {
    if (current !== undefined) {
      addStock(c, current);
      loadout.items.splice(index, 1);
    }
    return null;
  }
  const item = findItem(value);
  if (!item) return 'unknown_item';
  if (item.slot !== 'item') return 'wrong_slot';
  if (current === value) return null;
  if (!itemUnlocked(c, item)) return 'locked';
  if (item.classes && !item.classes.includes(s.classId)) return 'class_restricted';
  const err = takeStock(c, value);
  if (err) return err;
  if (current !== undefined) {
    addStock(c, current);
    loadout.items[index] = value;
  } else {
    // 칸은 앞에서부터 채운다 (items 는 빈칸 없는 목록)
    loadout.items.push(value);
  }
  return null;
}

// ─── 제작 ───────────────────────────────────────────────

/** 지금 제작할 수 있는 장비 (해금만 본다. 자원은 canAfford 로 따로 확인). 제작 시간·기술자는 06 제작 설계 이후 */
export function craftableItems(c: CampaignState): ItemDef[] {
  return ITEMS.filter((i) => !i.standard && i.craftCost !== undefined && itemUnlocked(c, i));
}

/** 정비소 제작: 자원을 내고 재고를 count 개 늘린다 */
export function craft(campaign: CampaignState, itemId: string, count = 1): MetaResult {
  const item = findItem(itemId);
  if (!item || item.standard || !item.craftCost) return { ok: false, error: 'unknown_item' };
  if (!itemUnlocked(campaign, item)) return { ok: false, error: 'locked' };
  const n = Math.max(1, Math.floor(count));
  const total = scaleCost(item.craftCost, n);
  if (!canAfford(campaign, total)) return { ok: false, error: 'not_enough_materials' };
  const c = structuredClone(campaign);
  pay(c, total);
  addStock(c, itemId, n);
  return { ok: true, campaign: c };
}

function scaleCost(cost: Cost, n: number): Cost {
  const out: Cost = {};
  for (const m of MATERIAL_IDS) {
    const v = cost[m];
    if (v) out[m] = v * n;
  }
  return out;
}

// ─── 분대 확장 (훈련 시설) ───────────────────────────────

/** 다음 분대 확장 단계. 이미 최대면 null */
export function nextSquadUpgrade(c: CampaignState): SquadSizeUpgradeDef | null {
  return SQUAD_SIZE_UPGRADES.find((u) => u.size === c.squadSize + 1) ?? null;
}

/** 확장 조건(계급)을 만족하는가 */
export function squadUpgradeRankMet(c: CampaignState, u: SquadSizeUpgradeDef): boolean {
  return hasRank(c, u.minRank);
}

/** 장교 훈련 시설(04 1.3)이 완공되어 있는가. 분대 확장·훈련 과제의 조건 */
export function hasOfficerSchool(c: CampaignState): boolean {
  return hasFacility(c, 'officer-school');
}

export function upgradeSquadSize(campaign: CampaignState): MetaResult<{ size: number }> {
  if (campaign.squadSize >= SQUAD_SIZE.max) return { ok: false, error: 'squad_size_max' };
  const u = nextSquadUpgrade(campaign);
  if (!u) return { ok: false, error: 'squad_size_max' };
  if (!hasOfficerSchool(campaign)) return { ok: false, error: 'no_facility' };
  if (!squadUpgradeRankMet(campaign, u)) return { ok: false, error: 'rank_requirement' };
  if (!canAfford(campaign, u.cost)) return { ok: false, error: 'not_enough_materials' };
  const c = structuredClone(campaign);
  pay(c, u.cost);
  c.squadSize = u.size;
  return { ok: true, campaign: c, size: u.size };
}

/** 명단에 이 계급 이상의 대원이 있는가 */
export function hasRank(c: CampaignState, minRank: RankIndex): boolean {
  return c.roster.some((s) => s.rank >= minRank);
}

// ─── 장교 훈련 과제 ───────────────────────────────────────

export type TrainingState = 'done' | 'available' | 'locked';

/** 훈련 시설 과제 목록 (locked = 장교 훈련 시설이 없거나 장교 계급 조건 미충족) */
export function listTraining(c: CampaignState): { def: TrainingProjectDef; state: TrainingState }[] {
  const school = hasOfficerSchool(c);
  return TRAINING_PROJECTS.map((def) => ({
    def,
    state: c.training.includes(def.id) ? 'done' : school && hasRank(c, def.minRank) ? 'available' : 'locked',
  }));
}

/** 훈련 과제 이수: 자원 + 장교 계급 조건. 즉시 효과가 생기고 캠페인 끝까지 유지된다 */
export function purchaseTraining(campaign: CampaignState, trainingId: string): MetaResult {
  const def = findTraining(trainingId);
  if (!def) return { ok: false, error: 'unknown_item' };
  if (campaign.training.includes(def.id)) return { ok: false, error: 'training_done' };
  if (!hasOfficerSchool(campaign)) return { ok: false, error: 'no_facility' };
  if (!hasRank(campaign, def.minRank)) return { ok: false, error: 'rank_requirement' };
  // 장교 교류 협정(유럽 권역 보너스): 비용 50% (04 3.2)
  const cost = trainingCost(campaign, def.cost);
  if (!canAfford(campaign, cost)) return { ok: false, error: 'not_enough_materials' };
  const c = structuredClone(campaign);
  pay(c, cost);
  c.training.push(def.id);
  return { ok: true, campaign: c };
}

/** 표시용: 분대 확장 조건 계급 이름 */
export function squadUpgradeRankName(u: SquadSizeUpgradeDef): string {
  return rankName(u.minRank);
}
