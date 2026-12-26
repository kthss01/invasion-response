// 캠페인 저장 형식: 직렬화, 검증, 마이그레이션 (순수 함수). LocalStorage 접근은 storage.ts 한 곳에만 둔다.
// 방침: docs/decisions/ADR-003-content-and-persistence.md, docs/architecture/03-content-and-save.md
// - JSON parse → schemaVersion 확인 → 순차 마이그레이션 → 현재 형식 검증 → 반환
// - 현재보다 큰 schemaVersion(미래 버전)은 읽지 않고 덮어쓰지도 않는다
// - 알 수 없는 장비·연구·능력 ID 는 지우지 않고 quarantine 으로 격리한다
import { ABILITIES, FIXED_ABILITY_RANKS, MAX_RANK, abilityOptions } from '../content/classes';
import { DEFAULT_ARMOR, ITEM_SLOTS, findItem } from '../content/items';
import { STORY_CHAPTER_COUNT, STORY_MISSIONS } from '../content/missions';
import { CAMPAIGN_START_HOUR, DAYS_PER_MISSION, RESEARCH_QUEUE_MAX, STARTING_STAFFING, findResearch, findTraining, isStoreKey } from '../content/research';
import type { ClassId, CreditCategory, InterceptorRecord, PilotRecord, PilotSortie, UfoClass, MissionKind, MissionOffer, RankIndex, SoldierRecord, WeaponTier } from '../squad/contract';
import { CLASS_DEFAULT_GUN, CLASS_DEFAULT_TARGET, SQUAD_SIZE } from '../squad/contract';
import { GUN_CRAFT_COST, findGun, gunAllowed, gunItemId, isGunId, isTargetPriority } from '../content/guns';
import type { FacilityId } from '../content/facilities';
import { findFoundryProject } from '../content/foundry';
import { AIR_MISSILES, DEFAULT_AIR_MISSILE, DEFAULT_AIR_WEAPON, PILOT_SKILL_EFFECT } from '../content/aircraft';
import { metUfoClasses, startingInterceptors, ufoSightKey } from './air';
import { INTERCEPTOR_ORDERS } from '../content/ufos';
import { PILOT_LOG_MAX, startingPilots } from './pilots';
import { findPerk } from '../content/pilotPerks';
import { legacyBaseLayout, syncStaffing } from './base';
import { MATERIAL_IDS } from './campaign';
import { refreshMissions } from './missions';
import { shortenJobs } from './pace';
import { parseBaseLayout } from './facilities';
import { findStrategyRegion } from '../content/strategy';
import { newStrategyState, parseStrategy, syncThreat } from './strategy';
import { RESCUE_MISSION, findAptitude } from '../content/rescue';
import { validateEnhance, validateEnhanceJobs } from './saveEnhance';
import { migrateClassesV19 } from './saveClasses';
import { migrateSquadsV18, validateFatigue, validateRecruitOrder, validateSquads } from './saveSquads';
import { foundingSquads } from './squads';
import type { CampaignState, InterceptorLoss, LeftBehind, MemorialEntry, MissionLogEntry, RescueCandidate, RescueState, UfoContactState } from './types';

export const SCHEMA_VERSION = 19;
const PILOT_SKILL_MAX = PILOT_SKILL_EFFECT.max;
/** 콘텐츠(장비·연구 ID 체계) 버전. 저장 호환에 영향을 주는 콘텐츠 변경 시 올린다. */
export const CONTENT_VERSION = 'squad-meta-4';
/**
 * 같은 origin 의 다른 저장과 겹치지 않도록 접두어를 쓴다.
 * 게임 이름은 Invasion Response 로 바뀌었지만 키는 그대로 둔다. 바꾸면 하던 캠페인을 잃는다 (결정 95)
 */
export const SAVE_KEY = 'survivors-lab:save:campaign';
/** 손상된 저장을 덮어쓰기 전에 원본을 옮겨 두는 키 */
export const BACKUP_KEY = 'survivors-lab:save:campaign:backup';

/** 현재 저장 형식 (schemaVersion 19: 병과 일곱 종 (19 문서 2절). 18: 분대 특기 specialty, 누적 점수 points, 임명한 분대장 leaderId (18 문서). 17: 분대 배속 squads, 대원 피로 SoldierRecord.fatigue, 일반 모집 recruitOrder (16 문서). 16: 대원 강화 상태 SoldierRecord.enhance 와 강화 작업 enhanceJobs (강화 병사 09). 15: 구조 후보와 구조 요청 일정 rescue (결정 50). 14: 요격기 미사일 칸 missilePart (결정 56). 13: 요격기 파일럿 pilots (결정 47·48). 12: 캠페인 시계의 그날 시각 hour. 11: 병과 능력 두 갈래. 7: 전략층 strategy — 지역 공포·위성·월간 보고, 위협도는 호환 값. 6: 요격기·비행체 접촉 추가. 5: 개량 공방 foundry 추가. 4: 기지 건설 base 추가. 3: 연구 확장 — 연구량·대기열·크레딧, 연구 재료 stores, 날짜 day, 연구 인력 staffing) */
export interface SaveFile {
  schemaVersion: typeof SCHEMA_VERSION;
  contentVersion: string;
  /** ISO 시각. 저장 어댑터가 만든다(게임 규칙 시간이 아니다). */
  updatedAt: string;
  campaign: CampaignState;
}

export type LoadResult =
  | { status: 'success'; campaign: CampaignState; updatedAt: string; contentVersion: string; migratedFrom: number | null; repaired: string[] }
  | { status: 'missing' }
  | { status: 'invalid'; reason: string }
  | { status: 'futureVersion'; schemaVersion: number }
  | { status: 'unavailable'; reason: string };

type Json = Record<string, unknown>;

/**
 * 마이그레이션 표: MIGRATIONS[n] 은 schemaVersion n 데이터를 n+1 로 바꾸는 순수 함수다.
 * 형식을 바꿀 때 SCHEMA_VERSION 을 올리고 여기에 n → n+1 을 추가한다. 입력은 바꾸지 않는다.
 * 전략층(기지 시설·자금·위성·지역 공포)과 연구 확장(과학자·해부·심문)도 이 방식으로 필드를 더한다.
 */
export const MIGRATIONS: Readonly<Record<number, (data: Json) => Json>> = {
  // 1 → 2: 장교 훈련 과제(training)와 요격기 명단 자리(interceptors) 추가
  1: (v1) => ({ ...v1, schemaVersion: 2, campaign: { ...(v1.campaign as Json), training: [], interceptors: [] } }),
  // 2 → 3: 연구 확장 (docs/design/05-research.md)
  2: (v2) => ({ ...v2, schemaVersion: 3, campaign: migrateResearchV3(v2.campaign as Json) }),
  // 3 → 4: 기지 건설 (전략층 04 1절) — 과도기 규칙으로 이미 있던 시설을 놓은 기지
  3: (v3) => ({ ...v3, schemaVersion: 4, campaign: migrateBaseV4(v3.campaign as Json) }),
  // 4 → 5: 개량 공방 과제 (06 6절) — 빈 상태로 시작
  4: (v4) => ({ ...v4, schemaVersion: 5, campaign: { ...(v4.campaign as Json), foundry: { active: [], done: [] } } }),
  // 5 → 6: 요격기·비행체 접촉 (04 4절) — 요격기가 없던 저장에는 시작 요격기 2기를 준다
  5: (v5) => {
    const c = v5.campaign as Json;
    const interceptors = Array.isArray(c.interceptors) && c.interceptors.length > 0 ? c.interceptors : startingInterceptors(typeof c.seed === 'number' ? c.seed : 0);
    return { ...v5, schemaVersion: 6, campaign: { ...c, interceptors, contacts: [], interceptorMemorial: [], ufosShotDown: 0 } };
  },
  // 6 → 7: 전략층 (04 3절) — 모든 지역 공포 1, 본부 지역 위성으로 시작. 단일 위협도는 공포에서 다시 계산한다(검증 단계).
  // 이전 일반 미션(origin 없음)은 그대로 남아 고르면 나머지가 사라지는 전략층 이전 규칙을 따른다.
  6: (v6) => ({ ...v6, schemaVersion: 7, campaign: { ...(v6.campaign as Json), strategy: newStrategyState() } }),
  // 7 → 8: 총기 종류 확장 (결정 35, 02 12.3) — 대원은 병과 기본 총(기관총 → 경기관총)을 든다. 재고 단위가 "총기 × 단계"로 바뀌어
  // 어느 병과든 쓰던 단계 재고(weapon_laser·weapon_pulse)는 총기를 정할 수 없으므로 제작 비용을 재료로 돌려준다.
  7: (v7) => ({ ...v7, schemaVersion: 8, campaign: migrateGunsV8(v7.campaign as Json) }),
  // 8 → 9: 대원별 사격 방식·표적 우선순위 (결정 38·39, 02 12.5·12.6) — 총 기본 방식과 병과 기본 우선순위로 채운다
  8: (v8) => ({ ...v8, schemaVersion: 9, campaign: migrateFireModesV9(v8.campaign as Json) }),
  // 9 → 10: 병과 대표 무기·의무병 개편 (결정 43·45, 02 12.7·12.10)
  9: (v9) => ({ ...v9, schemaVersion: 10, campaign: migrateClassWeaponsV10(v9.campaign as Json) }),
  // 10 → 11: 병과 능력 두 갈래 재설계 (결정 54, 07 개정 4). 바뀐 능력은 같은 계급·같은 갈래의 새 능력으로 옮긴다
  10: (v10) => ({ ...v10, schemaVersion: 11, campaign: migrateAbilitiesV11(v10.campaign as Json) }),
  // 11 → 12: 캠페인 시계의 그날 시각 hour (결정 51의 5). 예전 저장은 그날 8시(새 캠페인 시작 시각)로 둔다
  11: (v11) => ({ ...v11, schemaVersion: 12, campaign: { ...(v11.campaign as Json), hour: CAMPAIGN_START_HOUR } }),
  // 12 → 13: 요격기 파일럿 (결정 47·48) — 시드로 시작 파일럿 2명을 만들어 남은 요격기에 순서대로 배치한다.
  // 요격기 기록(내구·부품·전적)은 그대로 둔다. 기체 전적을 파일럿 경험으로 옮기지 않는다 (검토 문서 3.2).
  12: (v12) => {
    const c = v12.campaign as Json;
    const icpts = Array.isArray(c.interceptors) ? (c.interceptors as InterceptorRecord[]) : [];
    const pilots = Array.isArray(c.pilots) ? c.pilots : startingPilots(typeof c.seed === 'number' ? c.seed : 0, icpts);
    return { ...v12, schemaVersion: 13, campaign: { ...c, pilots } };
  },
  // 13 → 14: 요격기 미사일 칸 (결정 56, 04 4.14.2). 주무장 칸의 유도 미사일 포드는 미사일 칸으로 옮기고 기본 기관포를 단다.
  // 다른 무장은 그대로 두고 기본 지급 미사일을 더한다. 내구·전적·모듈은 그대로이고 없어지는 부품은 없다.
  13: (v13) => ({ ...v13, schemaVersion: 14, campaign: migrateAirMissilesV14(v13.campaign as Json) }),
  // 14 → 15: 구조 후보와 구조 요청 일정 (결정 50). 이미 모집한 대원은 그대로 두고, 다음 날부터 구조 요청이 생길 수 있다
  14: (v14) => {
    const c = v14.campaign as Json;
    const day = typeof c.day === 'number' ? c.day : 0;
    return { ...v14, schemaVersion: 15, campaign: { ...c, rescue: { candidates: [], nextMissionDay: Math.max(day + 1, RESCUE_MISSION.firstDay), enlisted: 0, returned: 0 } } };
  },
  // 15 → 16: 강화 병사 (09) — 강화 상태(enhance)는 선택 필드라 옛 대원은 강화 없음이 되고, 진행 중 작업만 빈 목록으로 채운다
  15: (v15) => ({ ...v15, schemaVersion: 16, campaign: { ...(v15.campaign as Json), enhanceJobs: [] } }),
  // 16 → 17: 분대 배속, 피로도, 일반 모집 (16 문서) — 지금 명단으로 첫 분대를 만든다. 피로는 선택 필드라 0에서 시작한다
  16: (v16) => {
    const c = v16.campaign as Json;
    const roster = Array.isArray(c.roster) ? (c.roster as Pick<SoldierRecord, 'id' | 'rank'>[]) : [];
    return { ...v16, schemaVersion: 17, campaign: { ...c, ...foundingSquads(roster), recruitOrder: null } };
  },
  // 17 → 18: 분대 특기와 누적 점수 (18 문서) — 지금까지의 출격 기록을 점수로 바꾼다. 분대장은 선택 필드라 자동에서 시작한다
  17: (v17) => {
    const c = v17.campaign as Json;
    return { ...v17, schemaVersion: 18, campaign: { ...c, squads: migrateSquadsV18(c.squads) } };
  },
  // 18 → 19: 병과 일곱 종 (19 문서 2.2) — 로켓 갈래의 중화기병은 로켓병이 되고, 사라지거나 옮겨 간 능력의 계급은 다시 고른다
  18: (v18) => ({ ...v18, schemaVersion: 19, campaign: migrateClassesV19(v18.campaign as Json) }),
};

function migrateAirMissilesV14(c: Json): Json {
  if (!Array.isArray(c.interceptors)) return c;
  return {
    ...c,
    interceptors: c.interceptors.map((i) => {
      if (!isObj(i) || i.missilePart !== undefined) return i;
      if (typeof i.weaponPart === 'string' && AIR_MISSILES[i.weaponPart]) return { ...i, weaponPart: DEFAULT_AIR_WEAPON, missilePart: i.weaponPart };
      return { ...i, missilePart: DEFAULT_AIR_MISSILE };
    }),
  };
}

/**
 * 결정 54로 바뀐 능력 → 같은 계급·같은 갈래 자리의 새 능력. 짝이 없는 옛 능력은 검증 단계가 격리하고
 * 그 계급은 다시 고르게 된다(pendingAbilityChoices). 효과만 바뀐 능력(돌파 사격·재빠른 몸놀림·광란 돌격·엄호 경계)은 ID 그대로다
 */
export const V11_ABILITY_MAP: Readonly<Record<string, string>> = {
  assault_tough: 'assault_grit',
  assault_quick_hands: 'assault_hit_and_run',
  assault_plating: 'assault_counter',
  heavy_long_burst: 'heavy_spin_up',
  heavy_bulwark: 'heavy_suppress',
  sniper_swift_reload: 'sniper_stagger',
  sniper_quick_hands: 'sniper_execute',
};

function migrateAbilitiesV11(c: Json): Json {
  const roster = Array.isArray(c.roster)
    ? c.roster.map((s) => {
        if (!isObj(s) || !Array.isArray(s.abilities)) return s;
        return { ...s, abilities: s.abilities.map((a) => (typeof a === 'string' && V11_ABILITY_MAP[a] ? V11_ABILITY_MAP[a] : a)) };
      })
    : c.roster;
  return { ...c, roster };
}

/** 의무병 능력 트리 개편(결정 45) 전의 선택 능력 — 이 능력을 가진 의무병은 2~6계급을 다시 고른다 */
const V9_SUPPORT_CHOICES = new Set([
  'support_field_care', 'support_long_smoke', 'support_stabilize_reach', 'support_dense_smoke', 'support_quick_care',
  'support_strong_back', 'support_rally', 'support_ammo_share', 'support_combat_care', 'support_shelter',
]);

/**
 * 9 → 10 (결정 43·45):
 * - 돌격병은 산탄총만 쓴다: 소총 장착은 펌프 산탄총(재래식)으로 바꾸고, 재고로 세던 소총은 창고에 돌려준다.
 * - 중화기병 기본 총이 중기관총이 된다: 경기관총 장착은 같은 단계의 중기관총으로 바꾼다(장비를 바꿔 끼울 뿐 늘리지 않는다).
 *   재래식 중기관총은 이제 무한 지급이므로 제작해 둔 재고는 제작 비용을 재료로 돌려준다.
 * - 의무병 능력 트리 재구성: 선택 능력(2~6계급)을 비워 다시 고르게 하고, 일병 고정 능력 '야전 지휘'를 준다(검증 단계가 고정 능력을 채운다).
 */
function migrateClassWeaponsV10(c: Json): Json {
  const inventory: Json = isObj(c.inventory) ? { ...c.inventory } : {};
  const materials: Json = isObj(c.materials) ? { ...c.materials } : {};
  const addInv = (id: string): void => {
    inventory[id] = (typeof inventory[id] === 'number' ? inventory[id] : 0) + 1;
  };
  const hmgStock = gunItemId('hmg', 'conventional');
  const hmgCount = typeof inventory[hmgStock] === 'number' ? inventory[hmgStock] : 0;
  delete inventory[hmgStock];
  if (hmgCount > 0) {
    for (const [m, v] of Object.entries(GUN_CRAFT_COST.conventional)) {
      materials[m] = (typeof materials[m] === 'number' ? materials[m] : 0) + (v ?? 0) * hmgCount;
    }
  }
  const roster = Array.isArray(c.roster)
    ? c.roster.map((s) => {
        if (!isObj(s) || !isObj(s.loadout)) return s;
        const lo = s.loadout;
        const tier = typeof lo.weaponTier === 'string' ? (lo.weaponTier as WeaponTier) : 'conventional';
        if (s.classId === 'assault' && isGunId(lo.gun) && findGun(lo.gun)?.family === 'rifle') {
          // 결정 35 때 재래식 돌격소총만 무한 지급이었다. 나머지 소총은 재고로 돌려준다
          if (!(lo.gun === 'assaultRifle' && tier === 'conventional')) addInv(gunItemId(lo.gun, tier));
          return { ...s, loadout: { ...lo, gun: 'pumpShotgun', weaponTier: 'conventional', fireMode: legacyFireMode('pumpShotgun') } };
        }
        if (s.classId === 'heavy' && (lo.gun === 'lmg' || lo.gun === undefined)) {
          return { ...s, loadout: { ...lo, gun: 'hmg', fireMode: legacyFireMode('hmg', lo.fireMode) } };
        }
        if (s.classId === 'support' && Array.isArray(s.abilities)) {
          return { ...s, abilities: s.abilities.filter((a) => !(typeof a === 'string' && V9_SUPPORT_CHOICES.has(a))) };
        }
        return s;
      })
    : c.roster;
  return { ...c, inventory, materials, roster };
}

/**
 * 옛 저장 변환(v9~v10)이 적던 사격 방식 (결정 38). 결정 81로 사격 방식 선택을 없애 지금 게임은 이 값을 읽지 않는다.
 * 변환 단계의 결과 모양을 그대로 두려고 당시 총별 기본 방식과 허용 방식을 여기에 얼려 둔다.
 */
const LEGACY_FIRE_MODES: Readonly<Record<string, readonly string[]>> = {
  assaultRifle: ['burst', 'single', 'auto'],
  battleRifle: ['single', 'burst'],
  carbine: ['auto', 'single'],
  pumpShotgun: ['buckshot', 'slug'],
  autoShotgun: ['auto', 'single'],
  sniperRifle: ['aimed', 'rapid'],
  dmr: ['rapid', 'single'],
  lmg: ['sustained', 'shortBurst'],
  hmg: ['sustained', 'shortBurst'],
};

/** 옛 변환용: 그 총에 맞는 방식이면 그대로, 아니면 당시 기본 방식(목록 첫째) */
function legacyFireMode(gun: string, mode?: unknown): string {
  const list = LEGACY_FIRE_MODES[gun] ?? ['single'];
  return typeof mode === 'string' && list.includes(mode) ? mode : list[0];
}

function migrateFireModesV9(c: Json): Json {
  const roster = Array.isArray(c.roster)
    ? c.roster.map((s) => {
        if (!isObj(s) || !isObj(s.loadout) || typeof s.classId !== 'string') return s;
        const cls = s.classId as ClassId;
        const gun = isGunId(s.loadout.gun) ? s.loadout.gun : (CLASS_DEFAULT_GUN[cls] ?? CLASS_DEFAULT_GUN.rookie);
        return { ...s, targetPriority: CLASS_DEFAULT_TARGET[cls] ?? CLASS_DEFAULT_TARGET.rookie, loadout: { ...s.loadout, fireMode: legacyFireMode(gun) } };
      })
    : c.roster;
  return { ...c, roster };
}

/** 저장 형식 7의 단계 재고 → 재료 환급 */
const V7_TIER_STOCK: Readonly<Record<string, WeaponTier>> = { weapon_laser: 'laser', weapon_pulse: 'pulse' };

function migrateGunsV8(c: Json): Json {
  const inventory: Json = isObj(c.inventory) ? { ...c.inventory } : {};
  const materials: Json = isObj(c.materials) ? { ...c.materials } : {};
  for (const [id, tier] of Object.entries(V7_TIER_STOCK)) {
    const n = typeof inventory[id] === 'number' ? inventory[id] : 0;
    delete inventory[id];
    if (n <= 0) continue;
    for (const [m, v] of Object.entries(GUN_CRAFT_COST[tier])) {
      materials[m] = (typeof materials[m] === 'number' ? materials[m] : 0) + (v ?? 0) * n;
    }
  }
  const roster = Array.isArray(c.roster)
    ? c.roster.map((s) => {
        if (!isObj(s) || !isObj(s.loadout) || typeof s.classId !== 'string') return s;
        const gun = CLASS_DEFAULT_GUN[s.classId as ClassId] ?? CLASS_DEFAULT_GUN.rookie;
        return { ...s, loadout: { ...s.loadout, gun } };
      })
    : c.roster;
  return { ...c, inventory, materials, roster };
}

/** 과도기 규칙에서 "있는" 것으로 보던 시설 가운데 규칙에 쓰이는 것 (놓는 순서) */
const LEGACY_FACILITIES: readonly FacilityId[] = ['officer-school', 'containment', 'signal-decoder', 'gate-chamber'];

function migrateBaseV4(c: Json): Json {
  const research = isObj(c.research) ? c.research : {};
  const done = Array.isArray(research.done) ? research.done.filter((x): x is string => typeof x === 'string') : [];
  const unlocked = new Set(done.flatMap((id) => findResearch(id)?.unlocks ?? []));
  const training = Array.isArray(c.training) ? c.training : [];
  const squadSize = typeof c.squadSize === 'number' ? c.squadSize : SQUAD_SIZE.initial;
  // 장교 훈련 시설: 이전에는 시설 없이 훈련·분대 확장을 했으므로, 그것을 쓴 캠페인에만 놓는다
  const usedSchool = training.length > 0 || squadSize > SQUAD_SIZE.initial;
  const facilities = LEGACY_FACILITIES.filter((id) => (id === 'officer-school' ? usedSchool : unlocked.has(`facility:${id}`)));
  const seed = typeof c.seed === 'number' ? c.seed : 0;
  return { ...c, base: legacyBaseLayout(seed, facilities) };
}

/** 저장 형식 2의 단순형 연구 ID → 05 연구 ID. 대응이 없는 연구(research_optics: 조준경은 이제 처음부터 제작 가능)는 검증에서 격리된다 */
const V2_RESEARCH_IDS: Readonly<Record<string, string>> = {
  research_laser: 'tier:laser',
  research_pulse: 'tier:pulse',
  research_reinforced_armor: 'analysis:alloy',
  research_alloy_armor: 'armor:alloy',
};

function migrateResearchV3(c: Json): Json {
  const old = isObj(c.research) ? c.research : {};
  const mapId = (id: unknown): unknown => (typeof id === 'string' ? (V2_RESEARCH_IDS[id] ?? id) : id);
  const done = Array.isArray(old.completed) ? old.completed.map(mapId) : [];
  const started: Record<string, number> = {};
  let active: unknown = null;
  if (isObj(old.active)) {
    active = mapId(old.active.id);
    // 작전 수 진행도 → 연구량 (작전 1회 = DAYS_PER_MISSION 일, 시작 속도)
    const progress = typeof old.active.progress === 'number' ? old.active.progress : 0;
    if (typeof active === 'string') started[active] = progress * DAYS_PER_MISSION * STARTING_STAFFING.scientists;
  }
  const inventory: Json = isObj(c.inventory) ? { ...c.inventory } : {};
  const stores: Record<string, number> = {};
  // 노획한 외계 무기 → 지휘 개체의 노획 무기 (챕터 3 사냥 대상)
  if (typeof inventory.alien_weapon === 'number') {
    stores['weapon:warden'] = inventory.alien_weapon;
    delete inventory.alien_weapon;
  }
  // 이미 진행한 스토리가 새 관문에 막히지 않도록, 다음 챕터까지의 관문 연구는 끝낸 것으로, 관문 제작품은 있는 것으로 본다
  const progress = typeof c.storyProgress === 'number' ? c.storyProgress : 0;
  for (const def of STORY_MISSIONS.slice(0, progress + 1)) {
    for (const id of def.gate.research) if (!done.includes(id)) done.push(id);
    for (const [id, n] of Object.entries(def.gate.items)) {
      const have = typeof inventory[id] === 'number' ? inventory[id] : 0;
      if (have < n) inventory[id] = n;
    }
  }
  const flown = typeof c.missionsFlown === 'number' ? c.missionsFlown : 0;
  return {
    ...c,
    inventory,
    stores,
    research: { active, queue: [], started, done, credits: [] },
    day: flown * DAYS_PER_MISSION,
    staffing: { ...STARTING_STAFFING },
  };
}

export function serializeSave(campaign: CampaignState, updatedAt: string): string {
  const file: SaveFile = { schemaVersion: SCHEMA_VERSION, contentVersion: CONTENT_VERSION, updatedAt, campaign };
  return JSON.stringify(file);
}

/** 저장 문자열 → 캠페인. raw 가 null 이면 missing. 마이그레이션 표를 바꿔 끼워 시험할 수 있다. */
export function parseSave(raw: string | null, migrations: Readonly<Record<number, (data: Json) => Json>> = MIGRATIONS, currentVersion = SCHEMA_VERSION): LoadResult {
  if (raw === null) return { status: 'missing' };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { status: 'invalid', reason: 'JSON 형식이 아닙니다' };
  }
  if (!isObj(data)) return { status: 'invalid', reason: '저장 데이터가 객체가 아닙니다' };
  const version = data.schemaVersion;
  if (!isInt(version) || version < 1) return { status: 'invalid', reason: 'schemaVersion 이 없습니다' };
  if (version > currentVersion) return { status: 'futureVersion', schemaVersion: version };

  let migrated: Json = data;
  for (let v = version; v < currentVersion; v++) {
    const fn = migrations[v];
    if (!fn) return { status: 'invalid', reason: `schemaVersion ${v} → ${v + 1} 마이그레이션이 없습니다` };
    try {
      migrated = fn(migrated);
    } catch {
      return { status: 'invalid', reason: `schemaVersion ${v} 마이그레이션 실패` };
    }
  }
  if (migrated.schemaVersion !== currentVersion) return { status: 'invalid', reason: '마이그레이션 후 버전이 맞지 않습니다' };
  if (typeof migrated.updatedAt !== 'string' || typeof migrated.contentVersion !== 'string') {
    return { status: 'invalid', reason: '저장 머리말이 올바르지 않습니다' };
  }
  const repaired: string[] = [];
  let campaign: CampaignState;
  try {
    campaign = validateCampaign(migrated.campaign, repaired);
    // 비행체의 조우 기록은 17 → 18 무렵에 생겼다. 옛 저장은 남은 기록에서 마주친 급을 채워, 격추했던 급이 "처음 보는 급"이 되지 않게 한다
    if (version < UFO_SIGHT_VERSION) noteMetUfos(campaign);
    // 관문이 이미 채워졌는데 스토리 작전이 없는 저장(갱신 누락 시절의 저장 포함)을 불러오면 바로 스토리 작전을 만든다
    refreshMissions(campaign, false);
  } catch (e) {
    return { status: 'invalid', reason: e instanceof SaveFormatError ? e.message : '캠페인 데이터 검증 실패' };
  }
  return {
    status: 'success',
    campaign,
    updatedAt: migrated.updatedAt,
    contentVersion: migrated.contentVersion,
    migratedFrom: version === currentVersion ? null : version,
    repaired,
  };
}

/** 이 형식보다 낮은 저장에는 비행체의 조우 기록이 없다 */
const UFO_SIGHT_VERSION = 18;

/** 마주친 비행체의 급을 조우 기록에 적는다. 파일럿의 출격 기록은 12번까지만 남으므로 이전할 때 옮겨 둔다. 검증을 마친 캠페인에 쓴다 */
function noteMetUfos(c: CampaignState): void {
  const known = new Set(c.encountered ?? []);
  const fresh = [...metUfoClasses(c)].map(ufoSightKey).filter((k) => !known.has(k));
  if (fresh.length > 0) c.encountered = [...known, ...fresh];
}

// ─── 검증 ───────────────────────────────────────────────

class SaveFormatError extends Error {}

function fail(path: string): never {
  throw new SaveFormatError(`잘못된 값: ${path}`);
}

function isObj(v: unknown): v is Json {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v);
}
function obj(v: unknown, path: string): Json {
  return isObj(v) ? v : fail(path);
}
function arr(v: unknown, path: string): unknown[] {
  return Array.isArray(v) ? v : fail(path);
}
function str(v: unknown, path: string): string {
  return typeof v === 'string' ? v : fail(path);
}
/** 그날 시각 0~23 */
function hourOfDay(v: unknown): number {
  return isInt(v) && v >= 0 && v < 24 ? v : fail('hour');
}
function count(v: unknown, path: string): number {
  return isInt(v) && v >= 0 ? v : fail(path);
}
function num(v: unknown, path: string): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fail(path);
}
function bool(v: unknown, path: string): boolean {
  return typeof v === 'boolean' ? v : fail(path);
}
function oneOf<T extends string | number>(v: unknown, options: readonly T[], path: string): T {
  return options.includes(v as T) ? (v as T) : fail(path);
}
function strArr(v: unknown, path: string): string[] {
  return arr(v, path).map((x, i) => str(x, `${path}[${i}]`));
}
function materials(v: unknown, path: string): Partial<Record<(typeof MATERIAL_IDS)[number], number>> {
  const o = obj(v, path);
  const out: Partial<Record<(typeof MATERIAL_IDS)[number], number>> = {};
  for (const [k, val] of Object.entries(o)) out[oneOf(k, MATERIAL_IDS, `${path}.${k}`)] = count(val, `${path}.${k}`);
  return out;
}

const CLASS_IDS: readonly ClassId[] = ['rookie', 'assault', 'infantry', 'rocketeer', 'heavy', 'sniper', 'support', 'engineer'];
const RANK_IDS: readonly RankIndex[] = [0, 1, 2, 3, 4, 5, 6, 7];
const TIERS: readonly WeaponTier[] = ['conventional', 'laser', 'pulse'];
const KINDS: readonly MissionKind[] = ['recover', 'rescue', 'destroy', 'capture', 'eliminate', 'defend', 'defuse', 'escort', 'raid'];
const OUTCOMES = ['success', 'aborted', 'failed'] as const;

function quarantine(c: { quarantine: Record<string, number> }, key: string, n = 1): void {
  c.quarantine[key] = (c.quarantine[key] ?? 0) + n;
}

function validateOffer(v: unknown, path: string): MissionOffer {
  const o = obj(v, path);
  const offer: MissionOffer = {
    id: str(o.id, `${path}.id`),
    kind: oneOf(o.kind, KINDS, `${path}.kind`),
    title: str(o.title, `${path}.title`),
    region: str(o.region, `${path}.region`),
    difficulty: oneOf(o.difficulty, [1, 2, 3] as const, `${path}.difficulty`),
    story: bool(o.story, `${path}.story`),
    rewards: materials(o.rewards, `${path}.rewards`),
    threatOnIgnore: count(o.threatOnIgnore, `${path}.threatOnIgnore`),
    seed: count(o.seed, `${path}.seed`),
  };
  if (o.chapterId !== undefined) offer.chapterId = str(o.chapterId, `${path}.chapterId`);
  if (o.origin !== undefined) offer.origin = oneOf(o.origin, ['crash', 'debris', 'grounded', 'abduction', 'terror', 'council', 'landed', 'supply', 'salvage', 'rescue'] as const, `${path}.origin`);
  if (o.regionId !== undefined) {
    offer.regionId = str(o.regionId, `${path}.regionId`);
    if (!findStrategyRegion(offer.regionId)) fail(`${path}.regionId`);
  }
  if (o.groupId !== undefined) offer.groupId = str(o.groupId, `${path}.groupId`);
  if (o.ufoClass !== undefined) offer.ufoClass = oneOf(o.ufoClass, UFO_CLASSES, `${path}.ufoClass`);
  if (o.expiresAtHour !== undefined) offer.expiresAtHour = count(o.expiresAtHour, `${path}.expiresAtHour`);
  if (o.salvageFrac !== undefined) {
    offer.salvageFrac = num(o.salvageFrac, `${path}.salvageFrac`);
    if (offer.salvageFrac < 0 || offer.salvageFrac > 1) fail(`${path}.salvageFrac`);
  }
  if (o.staffReward !== undefined) {
    const r = obj(o.staffReward, `${path}.staffReward`);
    offer.staffReward = {
      kind: oneOf(r.kind, ['scientists', 'engineers'] as const, `${path}.staffReward.kind`),
      count: count(r.count, `${path}.staffReward.count`),
    };
  }
  return offer;
}

const LEFT_ORIGINS = ['abduction', 'terror', 'council', 'landed'] as const;

/** 포기한 곳의 기록 (표시용): 모양이 틀린 항목은 버린다 */
function parseLeftBehind(v: unknown): LeftBehind[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x): LeftBehind[] => {
    if (!isObj(x) || typeof x.missionId !== 'string' || typeof x.regionId !== 'string' || !findStrategyRegion(x.regionId) || !isObj(x.panic)) return [];
    const origin = LEFT_ORIGINS.find((o) => o === x.origin);
    if (!origin) return [];
    const panic: Record<string, number> = {};
    for (const [k, n] of Object.entries(x.panic)) if (findStrategyRegion(k) && isInt(n)) panic[k] = n;
    return [{ missionId: x.missionId, origin, regionId: x.regionId, panic }];
  });
}

const CREDITS: readonly CreditCategory[] = ['laser', 'pulse', 'armor', 'aero', 'bio', 'all'];

function validateStaffing(v: unknown): CampaignState['staffing'] {
  const o = obj(v, 'staffing');
  return {
    scientists: count(o.scientists, 'staffing.scientists'),
    labs: count(o.labs, 'staffing.labs'),
    labAdjacency: count(o.labAdjacency, 'staffing.labAdjacency'),
  };
}

function validateStores(c: CampaignState, v: unknown, repaired: string[]): void {
  for (const [key, n] of Object.entries(obj(v, 'stores'))) {
    const qty = count(n, `stores.${key}`);
    if (qty === 0) continue;
    if (isStoreKey(key)) c.stores[key] = qty;
    else {
      quarantine(c, `store:${key}`, qty);
      repaired.push(`알 수 없는 연구 재료 ${key} ×${qty} 격리`);
    }
  }
}

function validateResearch(c: CampaignState, v: unknown, repaired: string[]): void {
  const r = obj(v, 'research');
  const known = (id: string, what: string): boolean => {
    if (findResearch(id)) return true;
    quarantine(c, `research:${id}`);
    repaired.push(`알 수 없는 ${what} ${id} 격리`);
    return false;
  };
  for (const id of strArr(r.done, 'research.done')) {
    if (known(id, '완료 연구') && !c.research.done.includes(id)) c.research.done.push(id);
  }
  for (const [id, n] of Object.entries(obj(r.started, 'research.started'))) {
    const rp = num(n, `research.started.${id}`);
    if (rp < 0) fail(`research.started.${id}`);
    if (known(id, '착수 연구') && !c.research.done.includes(id)) c.research.started[id] = rp;
  }
  if (r.active !== null) {
    const id = str(r.active, 'research.active');
    if (known(id, '진행 연구') && !c.research.done.includes(id)) {
      c.research.active = id;
      c.research.started[id] ??= 0;
    }
  }
  for (const id of strArr(r.queue, 'research.queue')) {
    if (!known(id, '예약 연구')) continue;
    if (c.research.done.includes(id) || id === c.research.active || c.research.queue.includes(id)) continue;
    if (c.research.queue.length < RESEARCH_QUEUE_MAX) c.research.queue.push(id);
  }
  for (const k of strArr(r.credits, 'research.credits')) {
    if ((CREDITS as readonly string[]).includes(k)) c.research.credits.push(k as CreditCategory);
    else {
      quarantine(c, `credit:${k}`);
      repaired.push(`알 수 없는 연구 크레딧 ${k} 격리`);
    }
  }
}

function validateInterceptor(v: unknown, path: string): InterceptorRecord {
  const o = obj(v, path);
  const rec: InterceptorRecord = {
    id: str(o.id, `${path}.id`),
    name: str(o.name, `${path}.name`),
    hullType: str(o.hullType, `${path}.hullType`),
    hull: num(o.hull, `${path}.hull`),
    hullMax: num(o.hullMax, `${path}.hullMax`),
    speed: num(o.speed, `${path}.speed`),
    agility: num(o.agility, `${path}.agility`),
    weaponPart: str(o.weaponPart, `${path}.weaponPart`),
    moduleParts: strArr(o.moduleParts, `${path}.moduleParts`),
    kills: count(o.kills, `${path}.kills`),
    sorties: count(o.sorties, `${path}.sorties`),
    status: oneOf(o.status, ['ready', 'repairing', 'rearming'] as const, `${path}.status`),
    repairDays: count(o.repairDays, `${path}.repairDays`),
  };
  // 없으면 기본 지급 미사일, null 이면 비움 (resolveLoadout)
  if (o.missilePart !== undefined) rec.missilePart = o.missilePart === null ? null : str(o.missilePart, `${path}.missilePart`);
  if (o.escortKills !== undefined) rec.escortKills = count(o.escortKills, `${path}.escortKills`);
  if (o.damageTaken !== undefined) rec.damageTaken = count(o.damageTaken, `${path}.damageTaken`);
  return rec;
}

function validatePilot(v: unknown, path: string): PilotRecord {
  const o = obj(v, path);
  const sk = obj(o.skills, `${path}.skills`);
  const skill = (x: unknown, p: string) => Math.min(PILOT_SKILL_MAX, count(x, p));
  return {
    id: str(o.id, `${path}.id`),
    name: str(o.name, `${path}.name`),
    callsign: str(o.callsign, `${path}.callsign`),
    rank: count(o.rank, `${path}.rank`),
    xp: count(o.xp, `${path}.xp`),
    skills: { aim: skill(sk.aim, `${path}.skills.aim`), maneuver: skill(sk.maneuver, `${path}.skills.maneuver`), composure: skill(sk.composure, `${path}.skills.composure`) },
    sorties: count(o.sorties, `${path}.sorties`),
    kills: count(o.kills, `${path}.kills`),
    escortKills: count(o.escortKills, `${path}.escortKills`),
    status: oneOf(o.status, ['ready', 'resting', 'wounded'] as const, `${path}.status`),
    restDays: count(o.restDays, `${path}.restDays`),
    interceptorId: o.interceptorId === null ? null : str(o.interceptorId, `${path}.interceptorId`),
    // 결정 89: 옛 저장에는 없는 선택 필드. 저장 번호를 올리지 않는다
    ...(o.perks !== undefined ? { perks: fixPerks(strArr(o.perks, `${path}.perks`), count(o.rank, `${path}.rank`)) } : {}),
    ...(Array.isArray(o.log) ? { log: o.log.slice(0, PILOT_LOG_MAX).map((x, i) => validateSortie(x, `${path}.log[${i}]`)) } : {}),
  };
}

/** 모르는 특기, 계급보다 높은 특기, 같은 계급의 두 번째 특기는 버린다 (버린 자리는 다시 고를 수 있다) */
function fixPerks(ids: readonly string[], rank: number): string[] {
  const taken = new Set<number>();
  return ids.filter((id) => {
    const d = findPerk(id);
    if (!d || d.rank > rank || taken.has(d.rank)) return false;
    taken.add(d.rank);
    return true;
  });
}

function validateSortie(v: unknown, path: string): PilotSortie {
  const o = obj(v, path);
  return {
    day: count(o.day, `${path}.day`),
    ufoClass: oneOf(o.ufoClass, UFO_CLASSES, `${path}.ufoClass`),
    outcome: oneOf(o.outcome, ['shotDown', 'escaped', 'aborted', 'lost'] as const, `${path}.outcome`),
    craft: str(o.craft, `${path}.craft`),
    escortKills: count(o.escortKills, `${path}.escortKills`),
    xp: count(o.xp, `${path}.xp`),
    ...(o.promotedTo !== undefined ? { promotedTo: count(o.promotedTo, `${path}.promotedTo`) } : {}),
    ...(o.bailedOut === true ? { bailedOut: true } : {}),
  };
}

/** 파일럿 배치 정리: 없는 기체·한 기체에 두 명이면 뒤 사람을 내린다 */
function fixPilotAssignments(c: CampaignState, repaired: string[]): void {
  const ids = new Set(c.interceptors.map((i) => i.id));
  const taken = new Set<string>();
  for (const p of c.pilots) {
    if (p.interceptorId === null) continue;
    if (!ids.has(p.interceptorId) || taken.has(p.interceptorId)) {
      repaired.push(`파일럿 ${p.callsign} 배치 해제 (요격기 ${p.interceptorId} 없음 또는 중복)`);
      p.interceptorId = null;
    } else taken.add(p.interceptorId);
  }
}

const UFO_CLASSES: readonly UfoClass[] = ['scoutSmall', 'scoutLarge', 'abductor', 'transport', 'warship', 'command', 'hunter'];

function validateContact(v: unknown, path: string): UfoContactState {
  const o = obj(v, path);
  const bossHpFrac = num(o.bossHpFrac, `${path}.bossHpFrac`);
  if (bossHpFrac < 0 || bossHpFrac > 1) fail(`${path}.bossHpFrac`);
  const contact: UfoContactState = {
    id: str(o.id, `${path}.id`),
    ufoClass: oneOf(o.ufoClass, UFO_CLASSES, `${path}.ufoClass`),
    bossHpFrac,
    detectedDay: count(o.detectedDay, `${path}.detectedDay`),
    endsDay: count(o.endsDay, `${path}.endsDay`),
    engaged: bool(o.engaged, `${path}.engaged`),
  };
  // 전략층 필드 (형식 6 접촉에는 없다)
  if (o.regionId !== undefined && typeof o.regionId === 'string' && findStrategyRegion(o.regionId)) contact.regionId = o.regionId;
  if (o.detected !== undefined) contact.detected = bool(o.detected, `${path}.detected`);
  if (o.purpose !== undefined) contact.purpose = oneOf(o.purpose, ['scout', 'huntSatellite', 'land'] as const, `${path}.purpose`);
  return contact;
}

function validateLoss(v: unknown, path: string): InterceptorLoss {
  const o = obj(v, path);
  return {
    id: str(o.id, `${path}.id`),
    name: str(o.name, `${path}.name`),
    hullType: str(o.hullType, `${path}.hullType`),
    sorties: count(o.sorties, `${path}.sorties`),
    kills: count(o.kills, `${path}.kills`),
    lostDay: count(o.lostDay, `${path}.lostDay`),
    ufoClass: oneOf(o.ufoClass, UFO_CLASSES, `${path}.ufoClass`),
  };
}

/** 개량 공방: 모르는 과제는 격리(foundry:<id> 는 과제 ID 그대로 키로 쓴다), 중복은 버린다 */
function validateFoundry(c: CampaignState, v: unknown, repaired: string[]): void {
  const f = obj(v, 'foundry');
  const seen = new Set<string>();
  const known = (id: string): boolean => {
    if (findFoundryProject(id) && !seen.has(id)) {
      seen.add(id);
      return true;
    }
    if (!findFoundryProject(id)) {
      quarantine(c, `foundry-project:${id}`);
      repaired.push(`알 수 없는 개량 과제 ${id} 격리`);
    }
    return false;
  };
  for (const id of strArr(f.done, 'foundry.done')) if (known(id)) c.foundry.done.push(id);
  arr(f.active, 'foundry.active').forEach((x, i) => {
    const path = `foundry.active[${i}]`;
    const j = obj(x, path);
    const id = str(j.id, `${path}.id`);
    if (!known(id)) return;
    const paid = obj(j.paid, `${path}.paid`);
    const items: Record<string, number> = {};
    for (const [k, n] of Object.entries(obj(paid.items, `${path}.paid.items`))) items[k] = count(n, `${path}.paid.items.${k}`);
    const days = count(j.days, `${path}.days`);
    const daysLeft = count(j.daysLeft, `${path}.daysLeft`);
    if (days < 1 || daysLeft < 1 || daysLeft > days) fail(`${path}.daysLeft`);
    c.foundry.active.push({ id, days, daysLeft, paid: { funds: count(paid.funds, `${path}.paid.funds`), items } });
  });
}

/** 저장된 캠페인을 검증하고, 알 수 없는 콘텐츠 ID 는 격리해 고친 복사본을 돌려준다. 고친 내용은 repaired 에 적는다. */
/** 구조 후보와 일정 (결정 50). 콘텐츠에서 사라진 배경은 화면이 기본 문구로 보이고, 모르는 적성은 평범함으로 읽는다 */
function validateRescue(v: unknown): RescueState {
  const o = obj(v, 'rescue');
  return {
    candidates: arr(o.candidates, 'rescue.candidates').map((raw, i): RescueCandidate => {
      const p = `rescue.candidates[${i}]`;
      const r = obj(raw, p);
      const candidate: RescueCandidate = {
        id: str(r.id, `${p}.id`),
        name: str(r.name, `${p}.name`),
        background: str(r.background, `${p}.background`),
        aptitude: findAptitude(str(r.aptitude, `${p}.aptitude`))?.id ?? 'none',
        willing: bool(r.willing, `${p}.willing`),
        aim: num(r.aim, `${p}.aim`),
        maxHp: num(r.maxHp, `${p}.maxHp`),
        mobility: num(r.mobility, `${p}.mobility`),
        will: num(r.will, `${p}.will`),
        missionId: str(r.missionId, `${p}.missionId`),
        missionTitle: str(r.missionTitle, `${p}.missionTitle`),
        rescuedDay: count(r.rescuedDay, `${p}.rescuedDay`),
        calmed: bool(r.calmed, `${p}.calmed`),
      };
      if (candidate.maxHp <= 0) fail(`${p}.maxHp`);
      if (typeof r.regionId === 'string' && findStrategyRegion(r.regionId)) candidate.regionId = r.regionId;
      return candidate;
    }),
    nextMissionDay: count(o.nextMissionDay, 'rescue.nextMissionDay'),
    enlisted: count(o.enlisted, 'rescue.enlisted'),
    returned: count(o.returned, 'rescue.returned'),
  };
}

export function validateCampaign(v: unknown, repaired: string[] = []): CampaignState {
  const o = obj(v, 'campaign');
  const q = obj(o.quarantine, 'campaign.quarantine');
  // 기지: 모양이 틀리면 실패, 알 수 없는 시설은 칸·작업에서 빼고 facility:<id> 로 격리
  const baseQuarantine: string[] = [];
  const validBase = parseBaseLayout(o.base, baseQuarantine) ?? fail('base');
  const c: CampaignState = {
    seed: count(o.seed, 'seed'),
    rngCounter: count(o.rngCounter, 'rngCounter'),
    nextSoldierSerial: count(o.nextSoldierSerial, 'nextSoldierSerial'),
    nextMissionSerial: count(o.nextMissionSerial, 'nextMissionSerial'),
    materials: { sample: 0, alloy: 0, core: 0 },
    roster: [],
    memorial: [],
    inventory: {},
    stores: {},
    research: { active: null, queue: [], started: {}, done: [], credits: [] },
    day: count(o.day, 'day'),
    hour: hourOfDay(o.hour),
    staffing: validateStaffing(o.staffing),
    base: validBase,
    foundry: { active: [], done: [] },
    contacts: arr(o.contacts, 'contacts').map((x, i) => validateContact(x, `contacts[${i}]`)),
    interceptorMemorial: arr(o.interceptorMemorial, 'interceptorMemorial').map((x, i) => validateLoss(x, `interceptorMemorial[${i}]`)),
    ufosShotDown: count(o.ufosShotDown, 'ufosShotDown'),
    squadSize: count(o.squadSize, 'squadSize'),
    training: [],
    interceptors: arr(o.interceptors, 'interceptors').map((x, i) => validateInterceptor(x, `interceptors[${i}]`)),
    ...(o.interceptorOrders !== undefined
      ? {
          interceptorOrders: arr(o.interceptorOrders, 'interceptorOrders').map((x, i) => {
            const p = `interceptorOrders[${i}]`;
            const r = obj(x, p);
            const hullType = str(r.hullType, `${p}.hullType`);
            if (!INTERCEPTOR_ORDERS[hullType]) fail(`${p}.hullType`);
            return { id: count(r.id, `${p}.id`), hullType, days: count(r.days, `${p}.days`), daysLeft: count(r.daysLeft, `${p}.daysLeft`) };
          }),
        }
      : {}),
    // 짜 둔 편대와 명령 안내 (선택, 19 문서 8절): 잃은 기체는 빼고 읽는다
    ...(Array.isArray(o.wingPlan) ? { wingPlan: [...new Set(o.wingPlan)].filter((k): k is string => typeof k === 'string' && arr(o.interceptors, 'interceptors').some((i) => (i as Json | null)?.id === k)) } : {}),
    ...(o.wingBriefed === true ? { wingBriefed: true as const } : {}),
    pilots: arr(o.pilots, 'pilots').map((x, i) => validatePilot(x, `pilots[${i}]`)),
    strategy: parseStrategy(o.strategy, repaired, typeof o.day === 'number' ? o.day : 0) ?? fail('strategy'),
    // 첫 조우 기록 (선택, 03 4.2): 문자열이 아닌 항목은 버린다
    ...(Array.isArray(o.encountered) ? { encountered: o.encountered.filter((k): k is string => typeof k === 'string') } : {}),
    rescue: validateRescue(o.rescue),
    squads: [],
    nextSquadSerial: 1,
    recruitOrder: validateRecruitOrder(o.recruitOrder),
    enhanceJobs: [],
    threat: count(o.threat, 'threat'),
    storyProgress: count(o.storyProgress, 'storyProgress'),
    missions: [],
    activeMission: null,
    missionsFlown: count(o.missionsFlown, 'missionsFlown'),
    log: [],
    quarantine: {},
  };
  for (const [k, n] of Object.entries(q)) c.quarantine[k] = count(n, `quarantine.${k}`);
  fixPilotAssignments(c, repaired);
  for (const k of baseQuarantine) {
    quarantine(c, k);
    repaired.push(`알 수 없는 기지 시설 ${k.slice('facility:'.length)} 격리`);
  }
  if (c.squadSize < SQUAD_SIZE.initial || c.squadSize > SQUAD_SIZE.max) fail('squadSize');
  if (c.storyProgress > STORY_CHAPTER_COUNT) fail('storyProgress');

  const mats = obj(o.materials, 'materials');
  for (const m of MATERIAL_IDS) c.materials[m] = count(mats[m], `materials.${m}`);

  // 재고: 알 수 없는 장비는 격리
  for (const [id, n] of Object.entries(obj(o.inventory, 'inventory'))) {
    const qty = count(n, `inventory.${id}`);
    const item = findItem(id);
    if (item?.standard && item.gun) {
      // 카빈이 기본 지급이 되었다 (19 문서 3절): 만들어 둔 재래식 카빈은 제작에 든 재료로 돌려준다
      for (const [m, v] of Object.entries(GUN_CRAFT_COST.conventional)) c.materials[m as keyof typeof c.materials] += (v ?? 0) * qty;
      if (qty > 0) repaired.push(`기본 지급이 된 ${item.name} ×${qty} → 제작 재료로 돌려줌`);
    } else if (!item || item.standard) {
      quarantine(c, `item:${id}`, qty);
      repaired.push(`재고의 알 수 없는 장비 ${id} ×${qty} 격리`);
    } else if (qty > 0) {
      c.inventory[item.id] = (c.inventory[item.id] ?? 0) + qty; // 합쳐진 장비는 바뀐 이름으로 더한다 (items.ts MERGED_ITEMS)
    }
  }

  validateResearch(c, o.research, repaired);
  validateStores(c, o.stores, repaired);

  // 명단
  const abilityIds = new Set(ABILITIES.map((a) => a.id));
  const seen = new Set<string>();
  arr(o.roster, 'roster').forEach((raw, i) => {
    const p = `roster[${i}]`;
    const s = obj(raw, p);
    const lo = obj(s.loadout, `${p}.loadout`);
    const soldier: SoldierRecord = {
      id: str(s.id, `${p}.id`),
      name: str(s.name, `${p}.name`),
      classId: oneOf(s.classId, CLASS_IDS, `${p}.classId`),
      rank: oneOf(s.rank, RANK_IDS, `${p}.rank`),
      aim: num(s.aim, `${p}.aim`),
      maxHp: num(s.maxHp, `${p}.maxHp`),
      mobility: num(s.mobility, `${p}.mobility`),
      will: num(s.will, `${p}.will`),
      defense: num(s.defense, `${p}.defense`),
      xp: count(s.xp, `${p}.xp`),
      abilities: [],
      kills: count(s.kills, `${p}.kills`),
      missions: count(s.missions, `${p}.missions`),
      shotsFired: count(s.shotsFired, `${p}.shotsFired`),
      shotsHit: count(s.shotsHit, `${p}.shotsHit`),
      status: oneOf(s.status, ['ready', 'wounded', 'enhancing'] as const, `${p}.status`),
      woundMissions: count(s.woundMissions, `${p}.woundMissions`),
      loadout: { weaponTier: oneOf(lo.weaponTier, TIERS, `${p}.loadout.weaponTier`), armor: DEFAULT_ARMOR, items: [] },
    };
    if (s.nickname !== undefined) soldier.nickname = str(s.nickname, `${p}.nickname`);
    // 총기 (결정 35): 없거나 병과가 쓸 수 없는 총이면 병과 기본 총으로 고친다 (모르는 총은 격리)
    if (isGunId(lo.gun) && gunAllowed(lo.gun, soldier.classId)) soldier.loadout.gun = lo.gun;
    else {
      soldier.loadout.gun = CLASS_DEFAULT_GUN[soldier.classId];
      if (lo.gun !== undefined) {
        if (!isGunId(lo.gun)) quarantine(c, `gun:${String(lo.gun)}`);
        repaired.push(`${soldier.name}의 총기 ${String(lo.gun)} → 병과 기본 총`);
      }
    }
    // 옛 저장의 사격 방식(loadout.fireMode)은 결정 81로 쓰지 않는다: 읽지 않고 버린다 (고침 기록 없음)
    // 표적 우선순위 (결정 39): 없거나 맞지 않으면 병과 기본값으로 고친다
    if (isTargetPriority(s.targetPriority)) soldier.targetPriority = s.targetPriority;
    else {
      soldier.targetPriority = CLASS_DEFAULT_TARGET[soldier.classId];
      if (s.targetPriority !== undefined) repaired.push(`${soldier.name}의 표적 우선순위 ${String(s.targetPriority)} → 병과 기본값`);
    }
    if (soldier.maxHp <= 0) fail(`${p}.maxHp`);
    if (seen.has(soldier.id)) fail(`${p}.id 중복`);
    seen.add(soldier.id);
    if (soldier.rank > MAX_RANK) fail(`${p}.rank`);
    for (const a of strArr(s.abilities, `${p}.abilities`)) {
      // 알 수 없는 능력은 빼서 격리한다. 그 계급은 다시 능력을 고를 수 있게 된다.
      if (abilityIds.has(a)) soldier.abilities.push(a);
      else {
        quarantine(c, `ability:${a}`);
        repaired.push(`${soldier.name}의 알 수 없는 능력 ${a} 격리`);
      }
    }
    const enhance = validateEnhance(c, s.enhance, `${p}.enhance`, soldier.name, repaired);
    if (enhance) soldier.enhance = enhance;
    const fatigue = validateFatigue(s.fatigue);
    if (fatigue !== undefined) soldier.fatigue = fatigue;
    // 고정 계급 능력은 계급에서 정해지므로 빠져 있으면 채운다
    for (const r of FIXED_ABILITY_RANKS) {
      if (r > soldier.rank || soldier.enhance?.mech) continue;
      for (const def of abilityOptions(soldier.classId, r)) if (!soldier.abilities.includes(def.id)) soldier.abilities.push(def.id);
    }
    const armorId = str(lo.armor, `${p}.loadout.armor`);
    if (findItem(armorId)?.slot === 'armor') soldier.loadout.armor = armorId;
    else {
      quarantine(c, `item:${armorId}`);
      repaired.push(`${soldier.name}의 알 수 없는 방어구 ${armorId} 격리`);
    }
    for (const id of strArr(lo.items, `${p}.loadout.items`)) {
      const item = findItem(id);
      if (item?.slot === 'item' && soldier.loadout.items.length < ITEM_SLOTS) soldier.loadout.items.push(item.id);
      else {
        quarantine(c, `item:${id}`);
        repaired.push(`${soldier.name}의 소형 장비 ${id} 격리`);
      }
    }
    c.roster.push(soldier);
  });

  validateEnhanceJobs(c, o.enhanceJobs, repaired);
  validateSquads(c, o.squads, o.nextSquadSerial, repaired);

  if (new Set(c.rescue.candidates.map((x) => x.id)).size !== c.rescue.candidates.length || c.rescue.candidates.some((x) => seen.has(x.id))) fail('rescue.candidates 중복');

  arr(o.memorial, 'memorial').forEach((raw, i) => {
    const p = `memorial[${i}]`;
    const m = obj(raw, p);
    const entry: MemorialEntry = {
      id: str(m.id, `${p}.id`),
      name: str(m.name, `${p}.name`),
      classId: oneOf(m.classId, CLASS_IDS, `${p}.classId`),
      rank: oneOf(m.rank, RANK_IDS, `${p}.rank`),
      officer: bool(m.officer, `${p}.officer`),
      kills: count(m.kills, `${p}.kills`),
      missions: count(m.missions, `${p}.missions`),
      missionId: str(m.missionId, `${p}.missionId`),
      missionTitle: str(m.missionTitle, `${p}.missionTitle`),
      missionNumber: count(m.missionNumber, `${p}.missionNumber`),
    };
    if (m.nickname !== undefined) entry.nickname = str(m.nickname, `${p}.nickname`);
    const enhance = validateEnhance(c, m.enhance, `${p}.enhance`, entry.name, repaired);
    if (enhance) entry.enhance = enhance;
    c.memorial.push(entry);
  });

  c.missions = arr(o.missions, 'missions').map((m, i) => validateOffer(m, `missions[${i}]`));

  if (o.activeMission !== null) {
    const a = obj(o.activeMission, 'activeMission');
    const squadIds = strArr(a.squadIds, 'activeMission.squadIds');
    const offer = validateOffer(a.offer, 'activeMission.offer');
    // 구조 요청은 협약 지원 대원만으로도 나갈 수 있다 (결정 50 막힘 방지)
    if ((squadIds.length === 0 && offer.origin !== 'rescue') || !squadIds.every((id) => seen.has(id))) fail('activeMission.squadIds');
    c.activeMission = { offer, squadIds };
    // 포기한 곳의 기록은 표시용이라 모양이 맞는 것만 남긴다 (없는 옛 저장도 그대로 읽는다)
    const left = parseLeftBehind(a.leftBehind);
    if (left.length > 0) c.activeMission.leftBehind = left;
  }

  for (const id of strArr(o.training, 'training')) {
    if (findTraining(id)) {
      if (!c.training.includes(id)) c.training.push(id);
    } else {
      quarantine(c, `training:${id}`);
      repaired.push(`알 수 없는 훈련 과제 ${id} 격리`);
    }
  }

  c.log = arr(o.log, 'log').map((raw, i): MissionLogEntry => {
    const p = `log[${i}]`;
    const l = obj(raw, p);
    return {
      missionNumber: count(l.missionNumber, `${p}.missionNumber`),
      missionId: str(l.missionId, `${p}.missionId`),
      title: str(l.title, `${p}.title`),
      story: bool(l.story, `${p}.story`),
      outcome: oneOf(l.outcome, OUTCOMES, `${p}.outcome`),
      kia: count(l.kia, `${p}.kia`),
    };
  });

  validateFoundry(c, o.foundry, repaired);
  shortenJobs(c); // 옛 기간으로 시작한 일 (결정 118)
  // 연구동·인접 수는 기지에서 다시 계산한다 (저장값과 어긋나도 기지가 기준)
  syncStaffing(c);
  // 위협도는 전략층 공포에서 다시 계산한 호환 값이다
  syncThreat(c);
  return c;
}
