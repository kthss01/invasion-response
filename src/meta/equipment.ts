// 장비 장착·해제, 제작, 분대 확장·장교 훈련 과제(훈련 시설). 연구 규칙은 research.ts.
import { FIXED_ABILITY_RANKS, findAbility, rankName } from '../content/classes';
import { DEFAULT_ARMOR, ITEMS, ITEM_SLOTS, findItem } from '../content/items';
import { GUNS, TIER_UNLOCK, findGun, fitFireMode, fireModeAllowed, gunAllowed, gunStockItem, gunItemId, gunsForClass, isFireMode, isTargetPriority, parseGunItemId } from '../content/guns';
import type { GunDef } from '../content/guns';
import type { Cost, ItemDef } from '../content/items';
import { RETRAIN_COST_PER_CHOICE, SQUAD_SIZE_UPGRADES, TRAINING_PROJECTS, findTraining } from '../content/research';
import type { SquadSizeUpgradeDef, TrainingProjectDef } from '../content/research';
import type { RankIndex } from '../squad/contract';
import type { ClassId, FireMode, GunId, SoldierRecord, TargetPriority, WeaponTier } from '../squad/contract';
import { CLASS_DEFAULT_GUN, SQUAD_SIZE } from '../squad/contract';
import { MATERIAL_IDS, addStock, canAfford, countedLoadoutItems, loadoutGun, pay, trainingEffects } from './campaign';
import { hasFacility, isUnlocked } from './research';
import { refreshMissions } from './missions';
import { trainingCost } from './strategy/bonuses';
import type { CampaignState, MetaError, MetaResult } from './types';

// ─── 장착 ───────────────────────────────────────────────

/** 장비가 해금되었는가 (해금 키가 없거나, 연구로 열었다. requires 가 있으면 그것도 모두) */
export function itemUnlocked(c: CampaignState, item: ItemDef): boolean {
  if (item.unlock !== undefined && !isUnlocked(c, item.unlock)) return false;
  return (item.requires ?? []).every((k) => isUnlocked(c, k));
}

/** 무기 단계를 쓸 수 있는가. 재래식은 항상, 나머지는 연구 완료 후 */
export function weaponTierUnlocked(c: CampaignState, tier: WeaponTier): boolean {
  const key = TIER_UNLOCK[tier];
  return key === undefined || isUnlocked(c, key);
}

/** 총기가 해금되었는가 (재래식 기준: 기본 총·처음부터 제작 가능한 총은 항상, 나머지는 연구 후) */
export function gunUnlocked(c: CampaignState, gun: GunId): boolean {
  const def = findGun(gun);
  return def !== undefined && (def.unlock === undefined || isUnlocked(c, def.unlock));
}

/** 출격 준비 화면용 총기 선택지 한 줄 (결정 35) */
export interface GunOption {
  gun: GunDef;
  tier: WeaponTier;
  /** 재고 장비 ID. 무한 지급이면 없다 */
  stockItem?: string;
  /** 지금 재고 수 (무한 지급이면 Infinity) */
  stock: number;
  /** 총기·단계 모두 해금 */
  unlocked: boolean;
  /** 이 대원이 지금 들고 있다 */
  equipped: boolean;
}

/** 대원이 고를 수 있는 총기 × 단계 목록 (병과 제한 안, 해금 안 된 것도 unlocked=false 로 보인다) */
export function gunOptions(c: CampaignState, s: SoldierRecord): GunOption[] {
  const current = loadoutGun(s);
  const out: GunOption[] = [];
  for (const g of gunsForClass(s.classId)) {
    for (const tier of ['conventional', 'laser', 'pulse'] as const) {
      const stockItem = gunStockItem(g.id, tier);
      out.push({
        gun: g,
        tier,
        ...(stockItem ? { stockItem } : {}),
        stock: stockItem ? (c.inventory[stockItem] ?? 0) : Infinity,
        unlocked: gunUnlocked(c, g.id) && weaponTierUnlocked(c, tier),
        equipped: current === g.id && s.loadout.weaponTier === tier,
      });
    }
  }
  return out;
}

/** 이 병과가 쓸 수 있는 총기 ID */
export function classGuns(classId: ClassId): GunId[] {
  return gunsForClass(classId).map((g) => g.id);
}

/** 전체 총기 정의 (표시용 재노출) */
export const ALL_GUNS = GUNS;

export type EquipSlot = 'weapon' | 'armor' | 'item';

/**
 * 장착/해제. 장착하면 재고에서 1개 빠지고, 원래 장비는 재고로 돌아간다.
 * - weapon: value 는 총기 × 단계 장비 ID(gun_<총기>_<단계>, 결정 35) 또는 무기 단계(WeaponTier: 지금 총기의 단계만 바꾼다).
 *   null 이면 지금 총기의 재래식. 병과가 쓸 수 없는 총은 class_restricted.
 * - armor: value 는 방어구 ID. null 이면 기본 방탄복.
 * - item: value 는 소형 장비 ID. null 이면 해제. itemSlot 은 칸 번호(기본 0, ITEM_SLOTS 미만).
 * 부상 중인 대원도 장비를 바꿀 수 있다. 출격 중인 대원은 바꿀 수 없다.
 */
export function equip(campaign: CampaignState, soldierId: string, slot: EquipSlot, value: string | null, itemSlot = 0): MetaResult {
  const err = equipBlock(campaign, soldierId, slot, value, itemSlot);
  if (err) return { ok: false, error: err };
  const c = structuredClone(campaign);
  applyEquip(c, c.roster.find((x) => x.id === soldierId)!, slot, value, itemSlot);
  return { ok: true, campaign: c };
}

/**
 * 이 장비를 지금 장착할 수 없는 이유 (장착할 수 있거나 이미 장착했으면 null). 상태를 바꾸지 않는다.
 * equip 이 같은 판정을 쓰므로, 화면이 미리 보인 이유와 실제 결과가 갈리지 않는다. 인자는 equip 과 같다 (결정 67)
 */
export function equipBlock(c: CampaignState, soldierId: string, slot: EquipSlot, value: string | null, itemSlot = 0): MetaError | null {
  const s = c.roster.find((x) => x.id === soldierId);
  if (!s) return 'unknown_soldier';
  if (onMission(c, soldierId)) return 'mission_in_progress';
  // 개조 중에 끼우면 개조가 끝난 뒤 그 장비가 묶이므로 그때도 막는다
  if (s.enhance?.mech || c.enhanceJobs.some((j) => j.soldierId === s.id && j.kind === 'mech')) return 'mech_gear';
  return slot === 'weapon' ? weaponBlock(c, s, value) : slot === 'armor' ? armorBlock(c, s, value) : itemBlock(c, s, value, itemSlot);
}

/** 출격 중이라 장비·사격 방식·표적을 바꿀 수 없는가 */
export function onMission(c: CampaignState, soldierId: string): boolean {
  return c.activeMission?.squadIds.includes(soldierId) ?? false;
}

/** 이 장비(재고로 세는 것)를 지금 장착한 대원들. 재고가 없을 때 누가 쓰는지 보여 준다 (결정 67) */
export function equippedBy(c: CampaignState, itemId: string): SoldierRecord[] {
  return c.roster.filter((s) => countedLoadoutItems(s).includes(itemId));
}

/**
 * 장비를 모두 벗겨 창고로 돌린다 (결정 67): 병과 기본 총의 재래식·기본 방탄복·빈 소형 장비 칸.
 * 무한 지급 장비는 돌려줄 것이 없다. returned 는 창고로 돌아간 장비 ID. 이미 기본 장비뿐이면 nothing_equipped
 */
export function unequipAll(campaign: CampaignState, soldierId: string): MetaResult<{ returned: string[] }> {
  const src = campaign.roster.find((s) => s.id === soldierId);
  if (!src) return { ok: false, error: 'unknown_soldier' };
  if (onMission(campaign, soldierId)) return { ok: false, error: 'mission_in_progress' };
  const returned = countedLoadoutItems(src);
  if (returned.length === 0) return { ok: false, error: 'nothing_equipped' };
  const c = structuredClone(campaign);
  const s = c.roster.find((x) => x.id === soldierId)!;
  applyEquip(c, s, 'weapon', gunItemId(CLASS_DEFAULT_GUN[s.classId], 'conventional'), 0);
  applyEquip(c, s, 'armor', null, 0);
  while (s.loadout.items.length > 0) applyEquip(c, s, 'item', null, 0);
  return { ok: true, campaign: c, returned };
}

function hasStock(c: CampaignState, itemId: string): boolean {
  return (c.inventory[itemId] ?? 0) > 0;
}

function takeStock(c: CampaignState, itemId: string): void {
  c.inventory[itemId] -= 1;
  if (c.inventory[itemId] === 0) delete c.inventory[itemId];
}

function weaponBlock(c: CampaignState, s: SoldierRecord, value: string | null): MetaError | null {
  const target = parseWeaponValue(value ?? 'conventional', loadoutGun(s));
  if (!target) return findItem(value ?? '') ? 'wrong_slot' : 'unknown_item';
  const { gun, tier } = target;
  if (gun === loadoutGun(s) && tier === s.loadout.weaponTier) return null;
  if (!gunAllowed(gun, s.classId)) return 'class_restricted';
  if (!gunUnlocked(c, gun) || !weaponTierUnlocked(c, tier)) return 'locked';
  const stock = gunStockItem(gun, tier);
  return stock && !hasStock(c, stock) ? 'out_of_stock' : null;
}

function armorBlock(c: CampaignState, s: SoldierRecord, value: string | null): MetaError | null {
  const id = value ?? DEFAULT_ARMOR;
  const item = findItem(id);
  if (!item) return 'unknown_item';
  if (item.slot !== 'armor') return 'wrong_slot';
  if (id === s.loadout.armor) return null;
  if (!itemUnlocked(c, item)) return 'locked';
  return !item.standard && !hasStock(c, id) ? 'out_of_stock' : null;
}

function itemBlock(c: CampaignState, s: SoldierRecord, value: string | null, index: number): MetaError | null {
  if (!Number.isInteger(index) || index < 0 || index >= ITEM_SLOTS) return 'invalid_slot_index';
  if (value === null) return null;
  const item = findItem(value);
  if (!item) return 'unknown_item';
  if (item.slot !== 'item') return 'wrong_slot';
  if (s.loadout.items[index] === value) return null;
  if (!itemUnlocked(c, item)) return 'locked';
  if (item.classes && !item.classes.includes(s.classId)) return 'class_restricted';
  return hasStock(c, value) ? null : 'out_of_stock';
}

/** 장착을 실제로 반영한다. equipBlock 이 null 일 때만 부른다. 원래 장비는 재고로 돌아간다 */
function applyEquip(c: CampaignState, s: SoldierRecord, slot: EquipSlot, value: string | null, index: number): void {
  const loadout = s.loadout;
  if (slot === 'weapon') {
    const { gun, tier } = parseWeaponValue(value ?? 'conventional', loadoutGun(s))!;
    if (gun !== loadoutGun(s) || tier !== loadout.weaponTier) {
      const newStock = gunStockItem(gun, tier);
      if (newStock) takeStock(c, newStock);
      const oldStock = gunStockItem(loadoutGun(s), loadout.weaponTier);
      if (oldStock) addStock(c, oldStock);
    }
    loadout.gun = gun;
    loadout.weaponTier = tier;
    // 새 총이 못 쓰는 사격 방식이면 그 총의 기본 방식으로 (결정 38)
    loadout.fireMode = fitFireMode(gun, loadout.fireMode);
  } else if (slot === 'armor') {
    const id = value ?? DEFAULT_ARMOR;
    if (id === loadout.armor) return;
    if (!findItem(id)!.standard) takeStock(c, id);
    if (loadout.armor !== DEFAULT_ARMOR) addStock(c, loadout.armor);
    loadout.armor = id;
  } else {
    const current = loadout.items[index];
    if (current === (value ?? undefined)) return;
    if (value !== null) takeStock(c, value);
    if (current !== undefined) addStock(c, current);
    // 칸은 앞에서부터 채운다 (items 는 빈칸 없는 목록)
    if (value === null) loadout.items.splice(index, 1);
    else if (current !== undefined) loadout.items[index] = value;
    else loadout.items.push(value);
  }
}

// ─── 사격 방식·표적 우선순위 (결정 38·39) ─────────────────

/** 사격 방식을 고른다. 지금 든 총이 쓸 수 있는 방식만. 출격 중에는 바꿀 수 없다 */
export function setFireMode(campaign: CampaignState, soldierId: string, mode: FireMode): MetaResult {
  const src = campaign.roster.find((s) => s.id === soldierId);
  if (!src) return { ok: false, error: 'unknown_soldier' };
  if (onMission(campaign, soldierId)) return { ok: false, error: 'mission_in_progress' };
  if (!isFireMode(mode) || !fireModeAllowed(loadoutGun(src), mode)) return { ok: false, error: 'invalid_fire_mode' };
  const c = structuredClone(campaign);
  const s = c.roster.find((x) => x.id === soldierId)!;
  s.loadout.gun = loadoutGun(s);
  s.loadout.fireMode = mode;
  return { ok: true, campaign: c };
}

/** 표적 우선순위를 고른다. 출격 중에는 바꿀 수 없다 */
export function setTargetPriority(campaign: CampaignState, soldierId: string, priority: TargetPriority): MetaResult {
  const src = campaign.roster.find((s) => s.id === soldierId);
  if (!src) return { ok: false, error: 'unknown_soldier' };
  if (onMission(campaign, soldierId)) return { ok: false, error: 'mission_in_progress' };
  if (!isTargetPriority(priority)) return { ok: false, error: 'invalid_target_priority' };
  const c = structuredClone(campaign);
  c.roster.find((x) => x.id === soldierId)!.targetPriority = priority;
  return { ok: true, campaign: c };
}

/** 총기 × 단계 장비 ID 또는 단계 이름 → 총기·단계 */
function parseWeaponValue(value: string, currentGun: GunId): { gun: GunId; tier: WeaponTier } | null {
  if (value === 'conventional' || value === 'laser' || value === 'pulse') return { gun: currentGun, tier: value };
  return parseGunItemId(value);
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
  // 제작품이 스토리 관문 조건(예: 진입 열쇠)이면 바로 스토리 작전이 나오게 한다
  refreshMissions(c, false);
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

// ─── 능력 재훈련 (결정 54, 07 11절 4) ───────────────────────

/** 재훈련으로 비울 능력: 2~6계급에서 고른 능력 (고정 계급 1·7 능력은 남는다) */
export function retrainableAbilities(s: SoldierRecord): string[] {
  return s.abilities.filter((id) => {
    const a = findAbility(id);
    return !!a && !FIXED_ABILITY_RANKS.includes(a.rank);
  });
}

export interface RetrainInfo {
  /** 비울 능력 ID */
  cleared: string[];
  /** 권역 할인을 반영한 비용 */
  cost: Cost;
  /** 지금 할 수 없으면 사유 (자원 부족 포함) */
  block: MetaError | null;
}

/** 표시용: 이 대원을 지금 재훈련할 수 있는가와 비용 */
export function retrainInfo(c: CampaignState, soldierId: string): RetrainInfo | null {
  const s = c.roster.find((x) => x.id === soldierId);
  if (!s) return null;
  const cleared = retrainableAbilities(s);
  const cost = trainingCost(c, { sample: RETRAIN_COST_PER_CHOICE.sample * cleared.length });
  let block: MetaError | null = null;
  if (!trainingEffects(c).abilityRetrain) block = 'retrain_locked';
  else if (!hasOfficerSchool(c)) block = 'no_facility';
  else if (c.activeMission?.squadIds.includes(s.id)) block = 'soldier_unavailable';
  else if (cleared.length === 0) block = 'nothing_to_retrain';
  else if (!canAfford(c, cost)) block = 'not_enough_materials';
  return { cleared, cost, block };
}

/**
 * 능력 재훈련: 2~6계급 선택을 모두 비운다. 비운 계급은 진급 대기와 같아져 가장 낮은 계급부터 다시 고른다(chooseAbility).
 * 계급·경험치·병과·고정 능력은 그대로다. 비용은 비우는 선택 수만큼 든다
 */
export function retrainAbilities(campaign: CampaignState, soldierId: string): MetaResult<{ cleared: string[] }> {
  const info = retrainInfo(campaign, soldierId);
  if (!info) return { ok: false, error: 'unknown_soldier' };
  if (info.block) return { ok: false, error: info.block };
  const c = structuredClone(campaign);
  pay(c, info.cost);
  const s = c.roster.find((x) => x.id === soldierId)!;
  s.abilities = s.abilities.filter((id) => !info.cleared.includes(id));
  return { ok: true, campaign: c, cleared: info.cleared };
}

/** 표시용: 분대 확장 조건 계급 이름 */
export function squadUpgradeRankName(u: SquadSizeUpgradeDef): string {
  return rankName(u.minRank);
}
