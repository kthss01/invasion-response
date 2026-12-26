// 캠페인 상태(squad-meta, src/meta) ↔ 기지 화면(BaseViewModel·BaseActions) 어댑터.
// - campaignToBaseVm(c): 캠페인 → 표시용 뷰 모델 (순수 함수, DOM·저장 없음)
// - campaignActions.*: 화면 행동 → 메타 규칙 함수 호출. 입력 캠페인은 바꾸지 않고 "새 캠페인 + 저장 필요 여부"를 돌려준다
// - bindBaseActions(): BaseScreen 에 넘길 BaseActions 를 만든다. 저장·화면 갱신·출격은 소유자(app.ts)가 콜백으로 처리한다
// 메타 함수 이름은 src/meta/index.ts 공개 API 를 그대로 쓴다.
import { abilityName, cellRules, withCellText } from '../../content/cellText';
import { bodyCellsText } from '../cells/soldierCells';
import { ABILITIES, RANK_XP, RECRUIT, WEAPON_MAGAZINES, findAbility } from '../../content/classes';
import { DEFAULT_ARMOR, ITEMS, WEAPON_TIERS, findItem, type ItemDef } from '../../content/items';
import { STORY_CHAPTER_COUNT, THREAT } from '../../content/missions';
import { RESEARCH, RESEARCH_QUEUE_MAX, SQUAD_SIZE_UPGRADES, findResearch } from '../../content/research';
import type { FacilityId } from '../../content/facilities';
import type { WeaponKind } from '../../content/visuals';
import { findFoundryProject } from '../../content/foundry';
import { MECH_CONVERT, MECH_SUIT_NAMES } from '../../content/mech';
import { mechBayView } from './mechView';
import { facilityDef } from '../../content/facilities';
import type { BaseEvent } from '../../meta/facilities';
import {
  resourceShortages,
  META_ERROR_TEXT,
  buildContext,
  buildFacility,
  buildSuit,
  cancelBaseJob,
  cancelEnhance,
  cancelFoundry,
  convertToMech,
  upgradeCannon,
  chooseAbility,
  chooseMission,
  craft,
  dismantleFacility,
  enqueueResearch,
  equip,
  equipBlock,
  equippedBy,
  onMission,
  unequipAll,
  beginGene,
  beginPsiTests,
  choosePsiAbility,
  countedLoadoutItems,
  researchVisible,
  isUnlocked,
  hasOfficerSchool,
  excavateCell,
  itemUnlocked,
  listFoundry,
  listMissions,
  listResearch,
  orderSatellites,
  councilRequestViews,
  fulfillCouncilRequest,
  listTraining,
  purchaseTraining,
  retrainInfo,
  retrainAbilities,
  createSquad,
  renameSquad,
  disbandSquad,
  assignToSquad,
  fillSquad,
  setTargetPriority,
  trainingCost,
  gunOptions,
  classGuns,
  chooseClass,
  classAssignmentWeights,
  pendingClassChoices,
  passDays,
  pendingAbilityChoices,
  pendingAbilityRanks,
  candidateRegionName,
  enlistCandidate,
  recruitBlock,
  requestRecruit,
  rushFinish,
  rushQuote,
  type RushDone,
  type RushTarget,
  setSquadEmblem,
  setSquadSpecialty,
  appointSquadLeader,
  returnCandidate,
  returnReward,
  supportCount,
  type ReturnReward,
  squadUpgradeRankMet,
  squadUpgradeRankName,
  startFoundry,
  startResearch,
  totalEngineers,
  upgradeSquadSize,
  weaponTierUnlocked,
  type BaseActionResult,
  enhanceResultText,
  type CampaignState,
  type EnhanceJob,
  type MetaError,
  type MetaResult,
  type ResearchView as MetaResearchView,
} from '../../meta';
import { enhanceView } from '../enhance/model';
import { currentMonth, regionsLeft, satelliteCapacity, satellitesInUse } from '../../meta/strategy';
import { SQUAD_ROSTER } from '../../content/squads';
import { DEFECTION, SATELLITE, STRATEGY_REGIONS, findStrategyArea } from '../../content/strategy';
import type { DefeatView } from './defeat';
import { gunDisplayName, gunStats, gunItemId, findGun } from '../../content/guns';
import { CLASS_NAMES, MATERIAL_NAMES } from '../../content/content';
import { RECRUITMENT } from '../../content/recruitment';
import { RESCUE_RULES, findAptitude, findBackground } from '../../content/rescue';
import { COMBAT_CLASSES, abilityOptions, classRule, type CombatClassId } from '../../content/classes';
import { classTraitText, costEntries, recommendedClasses, type RecruitmentView, type ClassChoiceView, type CouncilRequestRow, type GunOptionView, type RescueView, type RetrainView, type TrainingRow } from './model';
import { RANK_NAMES } from '../../content/content';
import type { MaterialId, RunLaunch, SoldierRecord, TargetPriority } from '../../squad/contract';
import { shortageText, type BaseActivity } from '../basebuild/model';
import type { ProgressRush } from '../progress/model';
import type { BaseActions } from './baseScreen';
import type {
  AbilityView,
  BaseViewModel,
  Cost,
  CraftView,
  EquipChange,
  GearView,
  MemorialEntry,
  PromotionView,
  ResearchView,
  SquadUpgradeView,
  SquadView,
  WeaponStatView,
} from './model';
import { MATERIAL_ORDER, type LoadoutOption, type SoldierLoadoutView } from './model';
import { emptyItemOption } from '../loadout/model';
import { lonLatToMap } from '../command/geo';
import { missionIntel } from './missionIntel';
import { craftDetail, researchDetail, storyGateView, storyResearch, trainingNeeds, trainingTarget, upgradeNeeds } from './facilityInfo';

/** 기지 이름 [잠정] */
export const BASE_NAME = '전진 작전 기지';

/** 어댑터 행동 결과: 성공이면 새 캠페인(저장 필요), 실패면 한국어 사유 */
/** 재고 상한이 있는 제작품 (items.ts 설명 "재고 최대 1"). 규칙 층에 상한이 생기면 그쪽으로 옮긴다 */
export const CRAFT_MAX: Readonly<Record<string, number>> = { nest_key: 1 };

export type AdapterResult<T extends object = object> =
  | ({ ok: true; campaign: CampaignState; save: boolean; notices: string[] } & T)
  | { ok: false; message: string };

export interface BaseVmOptions {
  /** 시설 화면 위 알림 (예: 디브리핑 뒤 debriefNotices(debrief)) */
  notices?: string[];
  /** 방금 끝난 연구 ID: 그 알림에 그림과 함께 보인다 */
  finishedResearch?: readonly string[];
}

// ─── 캠페인 → 뷰 모델 ─────────────────────────────────────

function isMaterial(key: string): key is MaterialId {
  return (MATERIAL_ORDER as readonly string[]).includes(key);
}

/** ResourceBag → 기본 3종(Cost) + 그 밖의 재료 목록 */
export function splitCost(bag: Partial<Record<string, number>>): { cost: Cost; items: [string, number][] } {
  const cost: Cost = {};
  const items: [string, number][] = [];
  for (const [k, n] of Object.entries(bag)) {
    if (!n) continue;
    if (isMaterial(k)) cost[k] = n;
    else items.push([k, n]);
  }
  return { cost, items };
}

/** 장착 중인 수 (재고는 장착하지 않은 수만 센다) */
function equippedCount(c: CampaignState, id: string): number {
  let n = 0;
  for (const s of c.roster) {
    if (s.loadout.armor === id) n++;
    for (const it of s.loadout.items) if (it === id) n++;
  }
  return n;
}

function gearView(c: CampaignState, def: ItemDef): GearView {
  return {
    id: def.id,
    name: def.name,
    desc: withCellText(def).description,
    owned: def.standard ? null : (c.inventory[def.id] ?? 0) + equippedCount(c, def.id),
  };
}

function researchRow(c: CampaignState, v: MetaResearchView, story: ReadonlyMap<string, 'gate' | 'path'>): ResearchView {
  const { cost, items } = splitCost(v.paid ? {} : v.def.cost);
  const row: ResearchView = {
    id: v.def.id,
    name: v.def.name,
    desc: v.def.description,
    cost,
    state: v.status === 'done' ? 'done' : v.status === 'active' ? 'active' : v.status === 'locked' ? 'locked' : 'available',
  };
  if (items.length > 0) row.costItems = items;
  if (v.status === 'active') {
    row.progress = v.required > 0 ? Math.min(1, v.progress / v.required) : 0;
    row.note = v.daysLeft === null ? '연구 인력이 없어 멈춤' : `남은 ${v.daysLeft}일`;
  } else if (v.status === 'queued') {
    row.note = `대기열 ${v.queuePos}번`;
  } else if (v.status === 'blocked') {
    row.blocked = true;
    row.note = '재료 부족';
  } else if (v.status === 'locked') {
    const missing = v.def.prereqs.filter((p) => !c.research.done.includes(p)).map((p) => findResearch(p)?.name ?? p);
    row.note = missing.length > 0 ? `선행 연구: ${missing.join(', ')}` : v.def.requiresFacility ? '필요한 시설이 없다' : '조건 미충족';
  }
  Object.assign(row, researchDetail(c, v, story));
  if (v.paid && v.status === 'available' && v.progress > 0) row.note = `착수함 · ${Math.round((v.progress / Math.max(1, v.required)) * 100)}%`;
  return row;
}

const SIM_TO_VIEW_KIND: Record<keyof typeof WEAPON_MAGAZINES, WeaponKind> = {
  rifle: 'rifle',
  shotgun: 'shotgun',
  sniperRifle: 'sniper',
  mg: 'mg',
};

function weaponStats(): Partial<Record<WeaponKind, WeaponStatView>> {
  const out: Partial<Record<WeaponKind, WeaponStatView>> = {};
  for (const [k, m] of Object.entries(WEAPON_MAGAZINES) as [keyof typeof WEAPON_MAGAZINES, (typeof WEAPON_MAGAZINES)[keyof typeof WEAPON_MAGAZINES]][]) {
    out[SIM_TO_VIEW_KIND[k]] = { magazine: m.magazine, reloadSec: m.reloadSec, perShell: m.reloadPerRound || undefined };
  }
  return out;
}

const abilityView = (a: { id: string; name: string; description: string }): AbilityView => ({ id: a.id, name: a.name, desc: a.description });

function promotions(c: CampaignState): PromotionView[] {
  const out: PromotionView[] = [];
  for (const s of c.roster) {
    const ranks = pendingAbilityRanks(s);
    const choices = pendingAbilityChoices(s);
    if (ranks.length === 0 || choices.length < 2) continue;
    const view = (a: (typeof choices)[number]): AbilityView => abilityView(withCellText(a));
    out.push({ soldierId: s.id, rank: ranks[0], choices: [view(choices[0]), view(choices[1])], aimGain: 0 });
  }
  return out;
}

/** 능력 ID 목록 → "의무 드론, 제압 사격" (모르는 ID 는 그대로) */
function abilityNames(ids: readonly string[]): string {
  return ids.map(abilityName).join(', ');
}

/** 협약 요청 납품을 막는 이유 문구 */
const REQUEST_BLOCK_TEXT: Record<string, string> = {
  region_unavailable: '이탈한 지역',
  no_satellite: '위성 재고 없음',
  satellite_capacity: '위성 통신소 용량 부족',
  unknown_request: '만료된 요청',
};

function councilRequestRows(c: CampaignState): CouncilRequestRow[] {
  return councilRequestViews(c).map((r) => ({
    id: r.id,
    regionName: r.regionName,
    label: r.label,
    item: r.kind === 'item' ? r.key : 'satellite',
    quantity: r.quantity,
    have: r.have,
    rewardText: r.rewardText,
    daysLeft: r.daysLeft,
    block: r.block === null ? null : r.block === 'not_enough_materials' ? `보유 ${r.have}/${r.quantity}` : (REQUEST_BLOCK_TEXT[r.block] ?? r.block),
  }));
}

/** 장교 훈련 과제: 권역 보너스(유럽, 장교 교류 협정)면 비용 50% — 할인 전 비용을 함께 준다 */
function trainingRows(c: CampaignState): TrainingRow[] {
  return listTraining(c).map(({ def, state }) => {
    const cost = trainingCost(c, def.cost);
    const discounted = Object.keys(def.cost).some((k) => cost[k as MaterialId] !== def.cost[k as MaterialId]);
    return {
      id: def.id,
      name: def.name,
      desc: def.description,
      state,
      cost,
      ...(discounted ? { baseCost: def.cost } : {}),
      requirement: `${RANK_NAMES[def.minRank]} 이상 장교 1명 · 장교 훈련 시설`,
      needs: trainingNeeds(c, def.minRank),
      target: trainingTarget(def.effect, c.roster),
    };
  });
}

/** 대원별 능력 재훈련 (결정 54): 병과가 있는 대원만 */
function retrainViews(c: CampaignState): Record<string, RetrainView> {
  const out: Record<string, RetrainView> = {};
  for (const s of c.roster) {
    if (s.classId === 'rookie') continue;
    const r = retrainInfo(c, s.id);
    if (!r) continue;
    out[s.id] = { count: r.cleared.length, cost: r.cost, block: r.block ? META_ERROR_TEXT[r.block] : null, unlocked: r.block !== 'retrain_locked' };
  }
  return out;
}

/** 메타 gunOptions → 출격 준비 화면 총기 선택지 (결정 35) */
function soldierGunOptions(c: CampaignState, s: CampaignState['roster'][number]): GunOptionView[] {
  const mags = weaponStats();
  return gunOptions(c, s).map((o) => ({
    // 탄창 표(WEAPON_MAGAZINES)는 계열 기본 총 기준이라 한 발씩 장전 여부도 기본 총에만 붙인다
    ...(o.gun.standard && mags[o.gun.family]?.perShell ? { perShell: true } : {}),
    gun: o.gun.id,
    tier: o.tier,
    name: gunDisplayName(o.gun.id, o.tier),
    desc: o.gun.description,
    stock: Number.isFinite(o.stock) ? o.stock : null,
    unlocked: o.unlocked,
    equipped: o.equipped,
    stats: gunStats(o.gun.id, o.tier),
  }));
}

/** 장비 해금에 필요한데 아직 끝내지 않은 연구 이름. 아직 목록에 보이지 않는 연구(해부·심문)는 이름을 밝히지 않는다 */
function missingResearch(c: CampaignState, item: ItemDef): string | null {
  for (const key of [item.unlock, ...(item.requires ?? [])]) {
    if (key === undefined || isUnlocked(c, key)) continue;
    const def = RESEARCH.find((r) => r.unlocks.includes(key) && researchVisible(c, r));
    if (def) return def.name;
  }
  return null;
}

/** 장착할 수 없는 이유 문구 (결정 67). 판정은 메타 equipBlock, 여기서는 누가 쓰는지·무엇을 연구할지만 덧붙인다 */
function equipBlockText(c: CampaignState, err: MetaError, item: ItemDef): string {
  switch (err) {
    case 'locked': {
      const name = missingResearch(c, item);
      return name ? `연구 필요: ${name}` : '연구 필요';
    }
    case 'class_restricted':
      return `${(item.classes ?? []).map((k) => CLASS_NAMES[k]).join('·')} 전용`;
    case 'out_of_stock': {
      const users = equippedBy(c, item.id).map((s) => s.name);
      if (users.length === 0) return '재고 없음 · 정비소에서 제작';
      return `${users[0]}${users.length > 1 ? ` 외 ${users.length - 1}명` : ''} 사용 중`;
    }
    case 'mission_in_progress':
      return '출격 중';
    default:
      return META_ERROR_TEXT[err];
  }
}

/** 대원의 장비 선택지: 병영 장비 창과 출격 준비 칸이 함께 쓴다 (결정 67) */
export function soldierLoadout(c: CampaignState, s: CampaignState['roster'][number]): SoldierLoadoutView {
  const block = (slot: 'weapon' | 'armor' | 'item', id: string): string | null => {
    const err = equipBlock(c, s.id, slot, id);
    return err ? equipBlockText(c, err, findItem(id)!) : null;
  };
  const gear = (slot: 'armor' | 'item', d: ItemDef): LoadoutOption => ({
    key: d.id,
    name: d.name,
    desc: withCellText(d).description,
    stock: d.standard ? null : (c.inventory[d.id] ?? 0),
    equipped: slot === 'armor' ? s.loadout.armor === d.id : s.loadout.items[0] === d.id,
    block: block(slot, d.id),
    change: slot === 'armor' ? { slot, id: d.id } : { slot, index: 0, id: d.id },
  });
  return {
    locked: onMission(c, s.id) ? '출격 중 — 돌아온 뒤에 장비를 바꿀 수 있다' : null,
    weapon: gunOptions(c, s).map((o) => ({
      key: `${o.gun.id}:${o.tier}`,
      name: gunDisplayName(o.gun.id, o.tier),
      desc: o.gun.description,
      stock: Number.isFinite(o.stock) ? o.stock : null,
      equipped: o.equipped,
      block: block('weapon', gunItemId(o.gun.id, o.tier)),
      change: { slot: 'weapon', gun: o.gun.id, tier: o.tier },
    })),
    armor: ITEMS.filter((d) => d.slot === 'armor').map((d) => gear('armor', d)),
    item: [emptyItemOption(s.loadout.items.length === 0), ...ITEMS.filter((d) => d.slot === 'item').map((d) => gear('item', d))],
    returnable: countedLoadoutItems(s).map((id) => findItem(id)?.name ?? id),
  };
}

/** 병과 선택 (결정 37): 대기 대원과 일곱 병과의 특성·일병 능력·총기·추천 */
function classChoiceView(c: CampaignState): ClassChoiceView {
  const rec = recommendedClasses(classAssignmentWeights(c.roster));
  return {
    pending: pendingClassChoices(c),
    options: COMBAT_CLASSES.map((cls) => {
      return {
        classId: cls,
        trait: classTraitText(classRule(cls).trait),
        abilities: abilityOptions(cls, 1).map((a) => abilityView(withCellText(a))),
        guns: classGuns(cls).map((g) => findGun(g)?.name ?? g),
        recommended: rec.includes(cls),
      };
    }),
  };
}

/** 캠페인 상태 → 기지 화면 뷰 모델 */
export function campaignToBaseVm(c: CampaignState, options: BaseVmOptions = {}): BaseViewModel {
  const abilities: Record<string, AbilityView> = {};
  for (const a of ABILITIES) abilities[a.id] = abilityView(withCellText(a));
  // 고정 능력 등 ABILITIES 밖의 ID 도 이름을 찾는다
  for (const s of c.roster)
    for (const id of s.abilities) if (!abilities[id]) {
      const a = findAbility(id);
      abilities[id] = a ? abilityView(withCellText(a)) : { id, name: id, desc: '' };
    }
  const memorial: MemorialEntry[] = c.memorial.map((m) => ({
    id: m.id,
    name: m.nickname ? `${m.name} 「${m.nickname}」` : m.name,
    classId: m.classId,
    rank: m.rank,
    missions: m.missions,
    kills: m.kills,
    lostIn: m.missionTitle,
    ...(m.enhance ? { enhance: m.enhance } : {}),
  }));
  // 장착하지 않는 제작품(진입 열쇠, slot 'artifact')도 정비소에서 만든다. 관문 조건이라 빠지면 챕터 6에 갈 수 없다
  const crafts: CraftView[] = ITEMS.filter((d) => !d.standard && d.craftCost).map((d) => ({
    id: d.id,
    name: d.name,
    desc: withCellText(d).description,
    cost: d.craftCost!,
    unlocked: itemUnlocked(c, d),
    owned: c.inventory[d.id] ?? 0,
    ...(CRAFT_MAX[d.id] !== undefined ? { max: CRAFT_MAX[d.id] } : {}),
    ...craftDetail(c, d),
  }));
  const squadUpgrades: SquadUpgradeView[] = SQUAD_SIZE_UPGRADES.map((u) => ({
    size: u.size,
    name: u.name,
    cost: u.cost,
    requirement: `${squadUpgradeRankName(u)} 이상 대원 1명 · 장교 훈련 시설`,
    requirementMet: squadUpgradeRankMet(c, u) && hasOfficerSchool(c),
    done: c.squadSize >= u.size,
    needs: upgradeNeeds(c, u),
  }));
  const gate = storyGateView(c);
  const mech = mechBayView(c);
  const enhance = enhanceView(c, { mech: mech.open });
  const story = storyResearch(c);
  const vm: BaseViewModel = {
    baseName: BASE_NAME,
    materials: { ...c.materials },
    threat: c.threat,
    threatMax: THREAT.display,
    storyProgress: `스토리 ${c.storyProgress} / 7`,
    missions: listMissions(c),
    missionIntel: Object.fromEntries(listMissions(c).map((m) => [m.id, missionIntel(c, m)])),
    roster: c.roster.map((s) => structuredClone(s)),
    abilities,
    promotions: promotions(c),
    memorial,
    armors: ITEMS.filter((d) => d.slot === 'armor').map((d) => gearView(c, d)),
    items: ITEMS.filter((d) => d.slot === 'item').map((d) => gearView(c, d)),
    crafts,
    research: listResearch(c).map((v) => researchRow(c, v, story)),
    shortages: resourceShortages(c),
    ...(gate ? { storyGate: gate } : {}),
    officerSchool: hasOfficerSchool(c),
    researchQueueMax: RESEARCH_QUEUE_MAX,
    gunOptions: Object.fromEntries(c.roster.map((s) => [s.id, soldierGunOptions(c, s)])),
    loadouts: Object.fromEntries(c.roster.map((s) => [s.id, soldierLoadout(c, s)])),
    classChoice: classChoiceView(c),
    ...(enhance ? { enhance } : {}),
    councilRequests: councilRequestRows(c),
    trainings: trainingRows(c),
    retrain: retrainViews(c),
    satellites: {
      stock: c.strategy.satelliteStock,
      inUse: satellitesInUse(c.strategy),
      capacity: satelliteCapacity(c),
      orders: c.strategy.satelliteOrders.map((o) => ({ id: o.id, quantity: o.quantity, daysLeft: o.daysLeft, days: o.days })),
      unitCost: SATELLITE.cost,
      minEngineers: SATELLITE.minEngineers,
      days: SATELLITE.buildDays,
      engineers: totalEngineers(c),
      funds: c.materials.sample,
    },
    unlockedTiers: WEAPON_TIERS.map((t) => t.tier).filter((t) => weaponTierUnlocked(c, t)),
    squadSize: c.squadSize,
    squads: squadViews(c),
    maxSquads: SQUAD_ROSTER.maxSquads,
    recruitment: recruitmentView(c),
    squadUpgrades,
    rescue: rescueView(c),
    rankXp: RANK_XP.slice(1),
    base: { layout: c.base, ctx: buildContext(c), activity: baseActivity(c), rush: rushViews(c) },
    hangar: { interceptors: c.interceptors.length, pilots: c.pilots.length },
    hangarCampaign: c,
    foundry: listFoundry(c),
    rush: rushViews(c),
    mech,
    engineers: totalEngineers(c),
    weaponStats: weaponStats(),
  };
  if (options.notices && options.notices.length > 0) vm.notices = options.notices.slice();
  if (options.finishedResearch && options.finishedResearch.length > 0) vm.finishedResearch = options.finishedResearch.slice();
  return vm;
}

/** 분대 편성과 출격 기록 (결정 80). 전사자는 추모 명단에서 이름을 찾는다 */
function squadViews(c: CampaignState): SquadView[] {
  return c.squads.map((q) => ({
    id: q.id,
    name: q.name,
    emblem: q.emblem,
    memberIds: q.memberIds.slice(),
    capacity: SQUAD_ROSTER.capacity,
    sorties: q.sorties,
    successes: q.successes,
    kills: q.kills,
    fallen: q.fallenIds.map((id) => c.memorial.find((m) => m.id === id)?.name ?? '이름을 알 수 없는 대원'),
    specialty: q.specialty,
    points: q.points,
    ...(q.leaderId ? { leaderId: q.leaderId } : {}),
  }));
}

/** 느린 일반 모집 (결정 84) */
function recruitmentView(c: CampaignState): RecruitmentView {
  const block = recruitBlock(c);
  return {
    daysLeft: c.recruitOrder?.daysLeft ?? null,
    days: RECRUITMENT.days,
    costText: costEntries(RECRUITMENT.cost).map(([m, n]) => `${MATERIAL_NAMES[m]} ${n}`).join(' · '),
    block: block ? META_ERROR_TEXT[block] : null,
  };
}

function returnRewardText(r: ReturnReward): string {
  return r.kind === 'panic' ? `${STRATEGY_REGIONS.find((x) => x.id === r.regionId)?.name ?? r.regionId} 공포 −1` : `${MATERIAL_NAMES.sample} +${r.amount}`;
}

/** 구조한 사람 목록 (결정 50) */
export function rescueView(c: CampaignState): RescueView {
  const full = c.roster.length >= RECRUIT.rosterMax;
  const request = c.missions.find((m) => m.origin === 'rescue');
  return {
    candidates: c.rescue.candidates.map((x) => {
      const apt = findAptitude(x.aptitude)!;
      return {
        id: x.id,
        name: x.name,
        background: findBackground(x.background)?.name ?? '시민',
        backgroundId: x.background,
        region: candidateRegionName(x),
        aptitude: apt.name,
        aptitudeText: `${cellRules() && apt.bonus.maxHp ? '진급하면 체력 칸이 빨리 는다' : apt.text} · 생존 경험 +${RESCUE_RULES.enlistXp}`,
        ...(apt.suggests ? { suggests: CLASS_NAMES[apt.suggests] } : {}),
        willing: x.willing,
        stats: [['조준', x.aim], ['체력', cellRules() ? bodyCellsText(x.maxHp) : x.maxHp], ['기동', x.mobility], ['의지', x.will]],
        enlistBlock: !x.willing ? '입대를 원하지 않아 영입할 수 없다' : full ? `명단이 가득 찼다 (${RECRUIT.rosterMax}명). 자리가 나면 영입할 수 있다` : null,
        returnText: returnRewardText(returnReward(c, x)),
      };
    }),
    roster: { count: c.roster.length, max: RECRUIT.rosterMax },
    request: request ? { id: request.id, title: request.title } : null,
    support: supportCount(c, { origin: 'rescue' }),
  };
}

/** 디브리핑·시간 경과 뒤 본부 알림 문구 (연구 완료, 개량 완료, 시설 완공) */
export function completionNotices(r: {
  researchCompleted?: readonly string[];
  completed?: readonly string[];
  foundryCompleted?: readonly string[];
  enhanceCompleted?: readonly EnhanceJob[];
  recruitsArrived?: readonly SoldierRecord[];
  baseEvents?: readonly BaseEvent[];
}, c?: CampaignState): string[] {
  const out: string[] = [];
  for (const e of r.baseEvents ?? []) if (e.kind === 'built') out.push(`완공: ${facilityDef(e.facility).name}`);
  for (const id of [...(r.researchCompleted ?? []), ...(r.completed ?? [])]) out.push(`연구 완료: ${findResearch(id)?.name ?? id}`);
  for (const id of r.foundryCompleted ?? []) out.push(`개량 완료: ${listFoundryName(id)}`);
  for (const s of r.recruitsArrived ?? []) out.push(`신병 도착: ${s.name} — 지금은 예비 인원이다`);
  for (const job of c ? (r.enhanceCompleted ?? []) : []) {
    const t = enhanceResultText(c!, job);
    if (t) out.push(`${t.name} — ${t.result}`);
  }
  return out;
}

/** 서둘러 끝낼 수 있는 일과 값 (결정 118): 연구실·정비소·기지 건설의 단추가 쓴다 */
function rushViews(c: CampaignState): Record<string, ProgressRush> {
  const targets: RushTarget[] = [
    ...(c.research.active ? [{ kind: 'research' as const, id: c.research.active }] : []),
    ...c.foundry.active.map((f) => ({ kind: 'foundry' as const, id: f.id })),
    ...c.base.jobs.map((j) => ({ kind: 'base' as const, id: j.id })),
    ...c.strategy.satelliteOrders.map((o) => ({ kind: 'satellite' as const, id: o.id })),
  ];
  const out: Record<string, ProgressRush> = {};
  for (const target of targets) {
    const q = rushQuote(c, target);
    if (q) out[`${target.kind}:${target.id}`] = { target, currency: 'sample', cost: q.cost, after: q.after, ok: q.ok };
  }
  return out;
}

/** 단면도 연출 입력 (결정 57, basebuild BaseActivity): 연구·개량·제작 주문·포로 */
export function baseActivity(c: CampaignState): BaseActivity {
  let captives = 0;
  for (const [k, n] of Object.entries(c.inventory)) if (k.startsWith('captive:')) captives += n;
  const foundry = c.foundry.active.length > 0;
  return {
    research: c.research.active !== null,
    engineering: foundry || c.strategy.satelliteOrders.length > 0,
    foundry,
    captives,
    enhancing: c.enhanceJobs.map((j) => j.kind),
  };
}

function listFoundryName(id: string): string {
  return findFoundryProject(id)?.name ?? id;
}

// ─── 화면 행동 → 메타 규칙 ────────────────────────────────

function fromMeta<T extends object>(r: MetaResult<T>, notices: string[] = []): AdapterResult<Omit<T, 'campaign'>> {
  if (!r.ok) return { ok: false, message: META_ERROR_TEXT[r.error] };
  const rest: Record<string, unknown> = { ...r };
  delete rest.ok;
  delete rest.campaign;
  return { ok: true, campaign: r.campaign, save: true, notices, ...(rest as Omit<T, 'campaign'>) };
}

function fromBase(r: BaseActionResult): AdapterResult {
  if (!r.ok) {
    const why = r.shortages.map((s) => shortageText(s)).join(' · ');
    return { ok: false, message: why || META_ERROR_TEXT[r.error] };
  }
  return { ok: true, campaign: r.campaign, save: true, notices: [] };
}

export const campaignActions = {
  equip(c: CampaignState, soldierId: string, change: EquipChange): AdapterResult {
    switch (change.slot) {
      case 'weapon':
        // 총기를 고르면 "총기 × 단계" 장비 ID, 단계만 바꾸면 단계 이름 (결정 35, 메타 equip)
        return fromMeta(equip(c, soldierId, 'weapon', change.gun ? gunItemId(change.gun, change.tier) : change.tier));
      case 'armor':
        return fromMeta(equip(c, soldierId, 'armor', change.id === DEFAULT_ARMOR ? null : change.id));
      case 'item':
        return fromMeta(equip(c, soldierId, 'item', change.id, change.index));
    }
  },
  /** 장비를 모두 벗겨 창고로 (결정 67) */
  unequipAll(c: CampaignState, soldierId: string): AdapterResult {
    return fromMeta(unequipAll(c, soldierId));
  },
  /** 유전자 시술 시작 (강화 병사 09) */
  gene(c: CampaignState, soldierId: string, geneId: string): AdapterResult {
    return fromMeta(beginGene(c, soldierId, geneId));
  },
  /** 진행 중인 강화 취소: 재료 절반을 돌려받는다 */
  cancelEnhance(c: CampaignState, soldierId: string): AdapterResult {
    return fromMeta(cancelEnhance(c, soldierId));
  },
  /** 감응 시험: 고른 대원을 함께 시작한다 */
  psiTest(c: CampaignState, soldierIds: string[]): AdapterResult {
    return fromMeta(beginPsiTests(c, soldierIds));
  },
  /** 감응병의 단계 상승 능력 2택 */
  psiChoose(c: CampaignState, soldierId: string, abilityId: string): AdapterResult {
    return fromMeta(choosePsiAbility(c, soldierId, abilityId));
  },
  /** 협약 요청 납품 (04 3.6): 보상 자금·인력·공포 −1 */
  fulfillRequest(c: CampaignState, requestId: string): AdapterResult {
    const r = fulfillCouncilRequest(c, requestId);
    if (!r.ok) return { ok: false, message: META_ERROR_TEXT[r.error] };
    const v = councilRequestViews(c).find((x) => x.id === requestId);
    return { ok: true, campaign: r.campaign, save: true, notices: [v ? `협약 요청 납품: ${v.regionName} — ${v.label} (${v.rewardText})` : '협약 요청 납품 완료'] };
  },
  /** 표적 우선순위 (결정 39) */
  targetPriority(c: CampaignState, soldierId: string, priority: TargetPriority): AdapterResult {
    return fromMeta(setTargetPriority(c, soldierId, priority));
  },
  /** 장교 훈련 과제 이수 (비용은 메타가 권역 할인을 적용) */
  training(c: CampaignState, trainingId: string): AdapterResult {
    return fromMeta(purchaseTraining(c, trainingId));
  },
  /** 능력 재훈련 (결정 54): 2계급부터 고른 능력을 비운다 */
  retrain(c: CampaignState, soldierId: string): AdapterResult {
    const s = c.roster.find((x) => x.id === soldierId);
    const r = retrainAbilities(c, soldierId);
    return fromMeta(r, r.ok ? [`${s?.name ?? '대원'}: 전술 재훈련 — 능력 선택 ${r.cleared.length}개를 비웠다. 스킬 트리에서 다시 고른다`] : []);
  },
  /** 일병 진급 병과 선택 (결정 37). 알림은 기존 진급 알림 형식 */
  chooseClass(c: CampaignState, soldierId: string, classId: CombatClassId): AdapterResult {
    const r = chooseClass(c, soldierId, classId);
    if (!r.ok) return { ok: false, message: META_ERROR_TEXT[r.error] };
    const s = r.campaign.roster.find((x) => x.id === soldierId);
    const granted = abilityNames(r.notice.grantedAbilities);
    return {
      ok: true,
      campaign: r.campaign,
      save: true,
      notices: [`${s?.name ?? '대원'}: 일병 진급 — ${CLASS_NAMES[classId]} 병과${granted ? ` · 능력 획득: ${granted}` : ''}`],
    };
  },
  promote(c: CampaignState, soldierId: string, abilityId: string): AdapterResult {
    return fromMeta(chooseAbility(c, soldierId, abilityId));
  },
  /** 구조한 사람을 대원으로 영입 (결정 50) */
  enlist(c: CampaignState, candidateId: string): AdapterResult {
    const r = enlistCandidate(c, candidateId);
    return fromMeta(r, r.ok ? [`${r.soldier.name}: 신병으로 입대했다. 지금은 예비 인원이다 — 분대 화면에서 배속한다`] : []);
  },
  /** 구조한 사람을 시민으로 돌려보내기 (결정 50) */
  returnHome(c: CampaignState, candidateId: string): AdapterResult {
    const r = returnCandidate(c, candidateId);
    return fromMeta(r, r.ok ? [`${r.name}: 집으로 돌아갔다 — ${returnRewardText(r.reward)}`] : []);
  },
  /** 분대 편성 (결정 80·90) */
  squadCreate(c: CampaignState): AdapterResult<{ squadId: string }> {
    return fromMeta(createSquad(c));
  },
  squadRename(c: CampaignState, squadId: string, name: string): AdapterResult {
    return fromMeta(renameSquad(c, squadId, name));
  },
  squadDisband(c: CampaignState, squadId: string): AdapterResult {
    return fromMeta(disbandSquad(c, squadId));
  },
  squadEmblem(c: CampaignState, squadId: string, emblemId: string): AdapterResult {
    return fromMeta(setSquadEmblem(c, squadId, emblemId));
  },
  /** 분대 특기 바꾸기와 분대장 임명 (18 문서 2·4절). soldierId 가 null 이면 자동(계급이 가장 높은 장교)으로 돌린다 */
  squadSpecialty(c: CampaignState, squadId: string, specialtyId: string): AdapterResult {
    return fromMeta(setSquadSpecialty(c, squadId, specialtyId));
  },
  squadLeader(c: CampaignState, squadId: string, soldierId: string | null): AdapterResult {
    return fromMeta(appointSquadLeader(c, squadId, soldierId));
  },
  /** 일반 모집 신청 (결정 84) */
  requestRecruit(c: CampaignState): AdapterResult {
    return fromMeta(requestRecruit(c), [`신병 모집을 신청했다 — ${RECRUITMENT.days}일 뒤 한 명이 온다`]);
  },
  squadAssign(c: CampaignState, soldierId: string, squadId: string | null): AdapterResult {
    return fromMeta(assignToSquad(c, soldierId, squadId));
  },
  squadFill(c: CampaignState, squadId: string): AdapterResult {
    return fromMeta(fillSquad(c, squadId));
  },
  craft(c: CampaignState, itemId: string): AdapterResult {
    const max = CRAFT_MAX[itemId];
    if (max !== undefined && (c.inventory[itemId] ?? 0) >= max) return { ok: false, message: `이미 ${max}개 보유 — 더 만들 수 없다` };
    return fromMeta(craft(c, itemId));
  },
  /** 진행 중 연구가 없거나 대기열에 있는 연구면 시작(전환), 진행 중이면 대기열에 추가 */
  research(c: CampaignState, researchId: string): AdapterResult {
    const r = c.research;
    if (r.active === null || r.queue.includes(researchId)) return fromMeta(startResearch(c, researchId));
    return fromMeta(enqueueResearch(c, researchId));
  },
  squadUpgrade(c: CampaignState, size: number): AdapterResult {
    if (size !== c.squadSize + 1) return { ok: false, message: META_ERROR_TEXT.squad_size_max };
    return fromMeta(upgradeSquadSize(c));
  },
  /** 출격: 화면이 조립한 입력에서 작전·분대만 쓰고, 실제 RunLaunch(보정 포함)는 메타 chooseMission 이 만든다 */
  launch(c: CampaignState, launch: RunLaunch): AdapterResult<{ launch: RunLaunch; threatDelta: number }> {
    return fromMeta(chooseMission(c, launch.mission.id, launch.squad.map((s) => s.id)));
  },
  excavate(c: CampaignState, floor: number, col: number): AdapterResult {
    return fromBase(excavateCell(c, floor, col));
  },
  build(c: CampaignState, floor: number, col: number, facility: FacilityId): AdapterResult {
    return fromBase(buildFacility(c, floor, col, facility));
  },
  cancelBaseJob(c: CampaignState, jobId: number): AdapterResult {
    return fromBase(cancelBaseJob(c, jobId));
  },
  dismantle(c: CampaignState, floor: number, col: number): AdapterResult {
    return fromBase(dismantleFacility(c, floor, col));
  },
  foundryStart(c: CampaignState, id: string): AdapterResult {
    return fromMeta(startFoundry(c, id));
  },
  foundryCancel(c: CampaignState, id: string): AdapterResult {
    return fromMeta(cancelFoundry(c, id));
  },
  /** 기갑병 개조 시작 (09 4절). 확인 두 번은 화면(mechPanel.ts)이 한다 */
  mechConvert(c: CampaignState, soldierId: string, pick: string): AdapterResult {
    return fromMeta(convertToMech(c, soldierId, pick), [`기갑병 개조 시작 — ${MECH_CONVERT.days}일 뒤 완료`]);
  },
  mechCancel(c: CampaignState, soldierId: string): AdapterResult {
    return fromMeta(cancelEnhance(c, soldierId), ['기갑병 개조 취소 — 재료 절반을 돌려받았다']);
  },
  mechSuit(c: CampaignState, soldierId: string, pick?: string): AdapterResult {
    const r = buildSuit(c, soldierId, pick);
    return fromMeta(r, r.ok ? [`${MECH_SUIT_NAMES[r.suit]} 완성`] : []);
  },
  mechCannon(c: CampaignState, soldierId: string): AdapterResult {
    return fromMeta(upgradeCannon(c, soldierId), ['회전식 기관포를 올렸다']);
  },
  /** 서둘러 끝내기 (결정 118). 소유자가 done 으로 지구본의 완료 보고도 올린다 */
  rush(c: CampaignState, target: RushTarget): AdapterResult<{ rushed: { target: RushTarget; done: RushDone } }> {
    const r = rushFinish(c, target);
    if (!r.ok) return { ok: false, message: META_ERROR_TEXT[r.error] };
    return { ok: true, campaign: r.campaign, save: true, notices: [...completionNotices(r.done, r.campaign), `서둘러 끝냈다 — 자금 ${r.cost}`], rushed: { target, done: r.done } };
  },
  /** 위성 제작 주문: 기술자 5+, 한 기당 자금 100, 6일 (04 3.4, 결정 118) */
  orderSatellites(c: CampaignState, quantity: number): AdapterResult<{ orderId: number }> {
    return fromMeta(orderSatellites(c, quantity), [`위성 ${quantity}기 제작 주문 — ${SATELLITE.buildDays}일 뒤 완성`]);
  },
  /** 개발용 시간 진행 (전략층 시계 전에는 작전 1회 = 3일이 메타 applyMissionReport 안에서 흐른다) */
  passDays(c: CampaignState, days: number): AdapterResult {
    const r = passDays(c, days);
    if (!r.ok) return { ok: false, message: META_ERROR_TEXT[r.error] };
    return { ok: true, campaign: r.campaign, save: true, notices: completionNotices(r, r.campaign) };
  },
};

// ─── 캠페인 패배 화면 (04 3.3) ───────────────────────────

/** 패배 화면 뷰 모델: 지구 상황(지역 이탈·공포), 최종 통계, 추모 명단. 캠페인을 바꾸지 않는다 */
export function campaignToDefeatView(c: CampaignState): DefeatView {
  const byId = new Map(c.strategy.regions.map((r) => [r.id, r]));
  const regions = STRATEGY_REGIONS.map((d) => {
    const r = byId.get(d.id);
    return { id: d.id, name: d.name, area: findStrategyArea(d.area)?.name ?? d.area, left: r?.left ?? false, panic: r?.panic ?? 0, ...lonLatToMap(d.lon, d.lat) };
  });
  const fallen = c.memorial.map((m) => ({
    id: m.id,
    name: m.name,
    ...(m.nickname ? { nickname: m.nickname } : {}),
    classId: m.classId,
    rank: m.rank,
    officer: m.officer,
    missions: m.missions,
    kills: m.kills,
    lostIn: m.missionTitle,
    missionNumber: m.missionNumber,
    ...(m.enhance ? { enhance: m.enhance } : {}),
  }));
  const kills = (list: readonly { kills: number }[]): number => list.reduce((n, s) => n + s.kills, 0);
  return {
    day: c.day,
    months: currentMonth(c),
    missionsFlown: c.missionsFlown,
    storyProgress: c.storyProgress,
    storyTotal: STORY_CHAPTER_COUNT,
    ufosShotDown: c.ufosShotDown,
    alienKills: kills(c.roster) + kills(c.memorial),
    regions,
    regionsLeft: regionsLeft(c.strategy),
    regionsLeftLimit: DEFECTION.loseAt,
    fallen,
    interceptorsLost: c.interceptorMemorial.map((p) => ({ name: p.name, kills: p.kills })),
    survivors: c.roster.length,
  };
}

// ─── BaseScreen 연결 ─────────────────────────────────────

export interface BindBaseOptions {
  /** 지금 캠페인 */
  getCampaign(): CampaignState;
  /** 행동이 성공했을 때: 소유자가 캠페인을 바꾸고 저장(result.save)한 뒤 screen.update(campaignToBaseVm(campaign, { notices })) 한다 */
  commit(result: Extract<AdapterResult, { ok: true }> & { rushed?: { target: RushTarget; done: RushDone } }): void;
  /** 행동이 거부됐을 때 (한국어 사유). 없으면 무시 */
  onError?(message: string): void;
  /** 출격 확정: 새 캠페인(activeMission 저장됨)과 런 입력. 소유자가 저장 후 런을 시작한다 */
  onLaunch(campaign: CampaignState, launch: RunLaunch): void;
  /** 타이틀로 */
  onExit(): void;
  /** 개발용 시간 진행 버튼(기지 건설 화면)을 켠다 */
  devAdvance?: boolean;
}

/** BaseScreen 에 넘길 행동 묶음을 만든다 */
export function bindBaseActions(o: BindBaseOptions): BaseActions {
  const run = (r: AdapterResult): void => {
    if (r.ok) o.commit(r);
    else o.onError?.(r.message);
  };
  const c = (): CampaignState => o.getCampaign();
  return {
    equip: (id, change) => run(campaignActions.equip(c(), id, change)),
    unequipAll: (id) => run(campaignActions.unequipAll(c(), id)),
    enhance: {
      gene: (id, gene) => run(campaignActions.gene(c(), id, gene)),
      cancel: (id) => run(campaignActions.cancelEnhance(c(), id)),
      psi: { onTest: (ids) => run(campaignActions.psiTest(c(), ids)), onChoose: (id, ability) => run(campaignActions.psiChoose(c(), id, ability)) },
    },
    promote: (id, ability) => run(campaignActions.promote(c(), id, ability)),
    chooseClass: (id, cls) => run(campaignActions.chooseClass(c(), id, cls)),
    fulfillRequest: (id) => run(campaignActions.fulfillRequest(c(), id)),
    training: (id) => run(campaignActions.training(c(), id)),
    retrain: (id) => run(campaignActions.retrain(c(), id)),
    targetPriority: (id, p) => run(campaignActions.targetPriority(c(), id, p)),
    rescue: {
      enlist: (id) => run(campaignActions.enlist(c(), id)),
      returnHome: (id) => run(campaignActions.returnHome(c(), id)),
    },
    squads: {
      create: () => run(campaignActions.squadCreate(c())),
      rename: (id, name) => run(campaignActions.squadRename(c(), id, name)),
      disband: (id) => run(campaignActions.squadDisband(c(), id)),
      assign: (id, squadId) => run(campaignActions.squadAssign(c(), id, squadId)),
      fill: (id) => run(campaignActions.squadFill(c(), id)),
      emblem: (id, emblem) => run(campaignActions.squadEmblem(c(), id, emblem)),
      specialty: (id, specialty) => run(campaignActions.squadSpecialty(c(), id, specialty)),
      leader: (id, soldierId) => run(campaignActions.squadLeader(c(), id, soldierId)),
    },
    requestRecruit: () => run(campaignActions.requestRecruit(c())),
    craft: (id) => run(campaignActions.craft(c(), id)),
    research: (id) => run(campaignActions.research(c(), id)),
    squadUpgrade: (size) => run(campaignActions.squadUpgrade(c(), size)),
    launch: (l) => {
      const r = campaignActions.launch(c(), l);
      if (r.ok) o.onLaunch(r.campaign, r.launch);
      else o.onError?.(r.message);
    },
    exit: () => o.onExit(),
    hangarChange: (next) => o.commit({ ok: true, campaign: next, save: true, notices: [] }),
    baseBuild: {
      excavate: (f, col) => run(campaignActions.excavate(c(), f, col)),
      build: (f, col, id) => run(campaignActions.build(c(), f, col, id)),
      cancel: (jobId) => run(campaignActions.cancelBaseJob(c(), jobId)),
      dismantle: (f, col) => run(campaignActions.dismantle(c(), f, col)),
      ...(o.devAdvance ? { advance: (n: number) => run(campaignActions.passDays(c(), n)) } : {}),
    },
    rush: (target) => run(campaignActions.rush(c(), target)),
    foundryStart: (id) => run(campaignActions.foundryStart(c(), id)),
    orderSatellites: (q) => run(campaignActions.orderSatellites(c(), q)),
    foundryCancel: (id) => run(campaignActions.foundryCancel(c(), id)),
    mech: {
      convert: (id, pick) => run(campaignActions.mechConvert(c(), id, pick)),
      cancel: (id) => run(campaignActions.mechCancel(c(), id)),
      suit: (id, pick) => run(campaignActions.mechSuit(c(), id, pick)),
      cannon: (id) => run(campaignActions.mechCannon(c(), id)),
    },
  };
}
