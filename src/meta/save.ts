// 캠페인 저장 형식: 직렬화, 검증, 마이그레이션 (순수 함수). LocalStorage 접근은 storage.ts 한 곳에만 둔다.
// 방침: docs/decisions/ADR-003-content-and-persistence.md, docs/architecture/03-content-and-save.md
// - JSON parse → schemaVersion 확인 → 순차 마이그레이션 → 현재 형식 검증 → 반환
// - 현재보다 큰 schemaVersion(미래 버전)은 읽지 않고 덮어쓰지도 않는다
// - 알 수 없는 장비·연구·능력 ID 는 지우지 않고 quarantine 으로 격리한다
import { ABILITIES, MAX_RANK } from '../content/classes';
import { DEFAULT_ARMOR, ITEM_SLOTS, findItem } from '../content/items';
import { STORY_CHAPTER_COUNT } from '../content/missions';
import { findResearch, findTraining } from '../content/research';
import type { ClassId, InterceptorRecord, MissionKind, MissionOffer, RankIndex, SoldierRecord, WeaponTier } from '../squad/contract';
import { SQUAD_SIZE } from '../squad/contract';
import { MATERIAL_IDS } from './campaign';
import type { CampaignState, MemorialEntry, MissionLogEntry } from './types';

export const SCHEMA_VERSION = 2;
/** 콘텐츠(장비·연구 ID 체계) 버전. 저장 호환에 영향을 주는 콘텐츠 변경 시 올린다. */
export const CONTENT_VERSION = 'squad-meta-1';
/** 같은 origin 의 다른 저장과 겹치지 않도록 접두어를 쓴다 */
export const SAVE_KEY = 'survivors-lab:save:campaign';
/** 손상된 저장을 덮어쓰기 전에 원본을 옮겨 두는 키 */
export const BACKUP_KEY = 'survivors-lab:save:campaign:backup';

/** 현재 저장 형식 (schemaVersion 2: 장교 훈련 과제 training, 요격기 명단 interceptors 추가) */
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
};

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

const CLASS_IDS: readonly ClassId[] = ['rookie', 'assault', 'heavy', 'sniper', 'support'];
const RANK_IDS: readonly RankIndex[] = [0, 1, 2, 3, 4, 5, 6, 7];
const TIERS: readonly WeaponTier[] = ['conventional', 'laser', 'pulse'];
const KINDS: readonly MissionKind[] = ['recover', 'rescue', 'destroy', 'capture', 'eliminate', 'defend'];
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
  return offer;
}

function validateInterceptor(v: unknown, path: string): InterceptorRecord {
  const o = obj(v, path);
  return {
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
}

/** 저장된 캠페인을 검증하고, 알 수 없는 콘텐츠 ID 는 격리해 고친 복사본을 돌려준다. 고친 내용은 repaired 에 적는다. */
export function validateCampaign(v: unknown, repaired: string[] = []): CampaignState {
  const o = obj(v, 'campaign');
  const q = obj(o.quarantine, 'campaign.quarantine');
  const c: CampaignState = {
    seed: count(o.seed, 'seed'),
    rngCounter: count(o.rngCounter, 'rngCounter'),
    nextSoldierSerial: count(o.nextSoldierSerial, 'nextSoldierSerial'),
    nextMissionSerial: count(o.nextMissionSerial, 'nextMissionSerial'),
    materials: { sample: 0, alloy: 0, core: 0 },
    roster: [],
    memorial: [],
    inventory: {},
    research: { completed: [], active: null },
    squadSize: count(o.squadSize, 'squadSize'),
    training: [],
    interceptors: arr(o.interceptors, 'interceptors').map((x, i) => validateInterceptor(x, `interceptors[${i}]`)),
    threat: count(o.threat, 'threat'),
    storyProgress: count(o.storyProgress, 'storyProgress'),
    missions: [],
    activeMission: null,
    missionsFlown: count(o.missionsFlown, 'missionsFlown'),
    log: [],
    quarantine: {},
  };
  for (const [k, n] of Object.entries(q)) c.quarantine[k] = count(n, `quarantine.${k}`);
  if (c.squadSize < SQUAD_SIZE.initial || c.squadSize > SQUAD_SIZE.max) fail('squadSize');
  if (c.storyProgress > STORY_CHAPTER_COUNT) fail('storyProgress');

  const mats = obj(o.materials, 'materials');
  for (const m of MATERIAL_IDS) c.materials[m] = count(mats[m], `materials.${m}`);

  // 재고: 알 수 없는 장비는 격리
  for (const [id, n] of Object.entries(obj(o.inventory, 'inventory'))) {
    const qty = count(n, `inventory.${id}`);
    const item = findItem(id);
    if (!item || item.standard) {
      quarantine(c, `item:${id}`, qty);
      repaired.push(`재고의 알 수 없는 장비 ${id} ×${qty} 격리`);
    } else if (qty > 0) {
      c.inventory[id] = qty;
    }
  }

  // 연구
  const research = obj(o.research, 'research');
  for (const id of strArr(research.completed, 'research.completed')) {
    if (findResearch(id)) c.research.completed.push(id);
    else {
      quarantine(c, `research:${id}`);
      repaired.push(`알 수 없는 완료 연구 ${id} 격리`);
    }
  }
  if (research.active !== null) {
    const a = obj(research.active, 'research.active');
    const id = str(a.id, 'research.active.id');
    const progress = count(a.progress, 'research.active.progress');
    if (findResearch(id)) c.research.active = { id, progress };
    else {
      quarantine(c, `research:${id}`);
      repaired.push(`알 수 없는 진행 연구 ${id} 격리`);
    }
  }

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
      status: oneOf(s.status, ['ready', 'wounded'] as const, `${p}.status`),
      woundMissions: count(s.woundMissions, `${p}.woundMissions`),
      loadout: { weaponTier: oneOf(lo.weaponTier, TIERS, `${p}.loadout.weaponTier`), armor: DEFAULT_ARMOR, items: [] },
    };
    if (s.nickname !== undefined) soldier.nickname = str(s.nickname, `${p}.nickname`);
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
    const armorId = str(lo.armor, `${p}.loadout.armor`);
    if (findItem(armorId)?.slot === 'armor') soldier.loadout.armor = armorId;
    else {
      quarantine(c, `item:${armorId}`);
      repaired.push(`${soldier.name}의 알 수 없는 방어구 ${armorId} 격리`);
    }
    for (const id of strArr(lo.items, `${p}.loadout.items`)) {
      if (findItem(id)?.slot === 'item' && soldier.loadout.items.length < ITEM_SLOTS) soldier.loadout.items.push(id);
      else {
        quarantine(c, `item:${id}`);
        repaired.push(`${soldier.name}의 소형 장비 ${id} 격리`);
      }
    }
    c.roster.push(soldier);
  });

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
    c.memorial.push(entry);
  });

  c.missions = arr(o.missions, 'missions').map((m, i) => validateOffer(m, `missions[${i}]`));

  if (o.activeMission !== null) {
    const a = obj(o.activeMission, 'activeMission');
    const squadIds = strArr(a.squadIds, 'activeMission.squadIds');
    if (squadIds.length === 0 || !squadIds.every((id) => seen.has(id))) fail('activeMission.squadIds');
    c.activeMission = { offer: validateOffer(a.offer, 'activeMission.offer'), squadIds };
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

  return c;
}
