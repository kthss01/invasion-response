// 자원 경제 측정 도구 (결정 51, 리뷰 2026-12-19 7.4). 고정 시드 캠페인을 메타 규칙으로 자동 진행하며
// 3·5·10번째 작전과 한 달(30일) 시점의 자원 수입·지출, 자원이 모자라 못 한 연구·제작을 장부로 남긴다.
// 실행: npm run sim:economy  (환경 변수: SEEDS=10 SEED0=1 MISSIONS=14 MAX_DAY=없음 SCENARIO=base|fail2|noair|wound|harsh OUT=결과 파일. 시드 10개 약 4초)
//   결정 91 인원 측정: SCENARIO=battle BATTLE=level-sim 원자료(쉼표로 여럿) CELL_WOUND='{"downed":3}' SQUAD_POLICY=fixed|pair|shift TEAM=10 RECRUIT_POLICY=on ROSTER_GOAL=12 RESCUED=3.
//   결과의 "인원" 구역에 출격 때 나갈 수 있던 대원 수, 4명을 못 채운 출격, 작전이 있는데 아무도 못 나간 날이 나온다
//   SCENARIO=wound: 성공할 때마다 분대원 하나가 부상(돌아가며), 8번째 작전마다 철수하며 한 명 전사 [가정]. 하한 측정용
// - 지상 런은 돌리지 않는다(1분 안팎 제한). 현장 획득(materialsGained)은 레벨 디자인 측정 도구(scripts/level-sim.mjs, 표준 봇,
//   결정 53)로 잰 작전 종류 × 경과 개월 표(FIELD_LOOT)를 선형 보간한다. 파편 1·유해 2구는 고정. 철수 = 절반, 전멸 = 없음.
// - 공중전도 돌리지 않는다: 탐지 접촉은 출격 가능한 요격기가 있으면 요격하고, 시드·ID 해시로 70% 격추로 정한다.
//   격추 가운데 BREAKUP(기본 0.3)은 미사일로 끝나 공중 폭파된다 [가정, 봇 측정 5~50%]. 첫 격추는 늘 추락한다. BREAKUP=0 이면 모두 추락
// - 정책(사람 대신 고르는 규칙): 연구는 늘 하나 진행(스토리 → 분석 → 그 밖), 장비는 분대원마다 해금된 가장 높은 무기 단계 →
//   방어구 → 조끼 → 조준경 순으로
//   살 수 있을 때 산다(다음 연구 재료는 남긴다), 구조 작전에서 셋을 태워 원하는 사람은 명단 10명까지 영입한다(결정 50),
//   다음 스토리 관문에 필요한 시설과 전력이 모자라면 짓고(굴착 포함), 위성은 용량이 비면 주문·발사.
//   분대 확장은 계급 조건을 채우면 장교 훈련 시설을 짓고 산다. 부상은 없다고 본다(표준 봇은 거의 쓰러지지 않는다).
//   작전은 스토리 → 착륙지·추락지 → 테러 → 협약 특수 임무 → 자원 미션 → 납치 순으로 고른다.
// 결과는 상대 비교(수치 변경 전/후)용이다. 사람이 직접 한 판을 대신하지 않는다.
import { readFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { GRID_COLS, GRID_FLOORS, SHAFT_COL, findFacility, type FacilityId } from '../src/content/facilities';
import { findItem } from '../src/content/items';
import { FATIGUE, FATIGUE_STAGES, fatigueStage } from '../src/content/fatigue';
import { AIR_RUN } from '../src/content/airWaves';
import { CHAPTERS } from '../src/content/chapters';
import { SQUAD_ROSTER } from '../src/content/squads';
import { gunItemId } from '../src/content/guns';
import { RESEARCH, findResearch } from '../src/content/research';
import { COMBAT_CLASSES } from '../src/content/classes';
import { SQUAD_SIZE, type CombatClassId, type MissionOffer, type MissionReport, type RunLaunch, type SoldierRecord, type SoldierRunResult } from '../src/squad/contract';
import {
  airLaunchFor,
  applyAirReport,
  buildFacility,
  excavateCell,
  quoteBuildFacility,
  quoteExcavateCell,
  applyMissionReport,
  chooseMission,
  craft,
  equip,
  launchSatellite,
  listResearch,
  newCampaign,
  orderSatellites,
  passDays,
  enlistCandidate,
  requestRecruit,
  returnCandidate,
  startResearch,
  hasOfficerSchool,
  hasRank,
  loadoutGun,
  nextSquadUpgrade,
  pickSortie,
  upgradeSquadSize,
  weaponTierUnlocked,
  type CampaignState,
} from '../src/meta';
import { canDeploy } from '../src/meta/enhance';
import { RECRUITMENT } from '../src/content/recruitment';
import { RESCUE_RULES, RESCUE_SUPPORT } from '../src/content/rescue';
import { HP_CELLS_BALANCE } from '../src/content/healthCells';
import { chooseAbility, chooseClass, pendingAbilityChoices, pendingClassChoices } from '../src/meta/promotion';
import { setSquadSpecialty } from '../src/meta/squads';
import { SQUAD_SPECIALTY_IDS } from '../src/content/squadSpecialties';
import { craftableItems } from '../src/meta/equipment';
import { WOUND, nextStoryMission } from '../src/meta/missions';
import { alienStage } from '../src/meta/air';
import { researchRate } from '../src/meta/research';
import { rushFinish, rushQuote, type RushTarget } from '../src/meta';
import { satelliteCapacity, satellitesInUse, type StrategyEvent } from '../src/meta/strategy';

const SEEDS = Number(process.env.SEEDS ?? 10);
const SEED0 = Number(process.env.SEED0 ?? 1);
/** 작전마다 이른 분대 레벨 [가정]. 분대의 누적 레벨이 이것으로 쌓인다 */
const BATTLE_LEVEL = Number(process.env.BATTLE_LEVEL ?? 12);
/** 격추 가운데 공중 폭파의 비율 [가정] */
const BREAKUP = Number(process.env.BREAKUP ?? 0.3);
/** 잔해 지대에서 필요한 수를 넘겨 주운 조각의 합금: 봇이 7~8개에서 돌아선다 (2.4개 × 4, 검토 기록 42번) */
const DEBRIS_EXTRA_ALLOY = 10;
const MISSIONS = Number(process.env.MISSIONS ?? 14);
/** 이 날짜에 이르면 작전 수와 상관없이 멈춘다 (없으면 작전 수로만 멈춘다) */
const MAX_DAY = Number(process.env.MAX_DAY ?? Infinity);
/** 해금 날짜를 기록할 연구 */
const TRACK_UNLOCKS = ['tier:laser', 'tier:pulse', 'analysis:rare'];
/** base = 기본, fail2 = 두 번째 작전 전멸, noair = 요격하지 않음 */
const SCENARIO = process.env.SCENARIO ?? 'base';
/** 분대 고르기: fixed = 늘 명단 앞 대원, rotate = 덜 지친 대원부터, rest = 앞 대원이 탈진하면 쉰다, pair = 여섯 명씩 두 분대를 번갈아, squad = 앞 6명 분대에서 탈진한 대원만 교대, shift = 앞 TEAM(기본 10)명 분대에서 출격 준비의 자동 채움이 고르는 대로 (16 문서 피로도 측정) */
const SQUAD_POLICY = process.env.SQUAD_POLICY ?? 'fixed';
const TEAM = Number(process.env.TEAM ?? SQUAD_ROSTER.capacity);
/** 일반 모집(결정 84): off 쓰지 않음 · on 명단이 ROSTER_GOAL(10명)보다 적으면 신청 */
const RECRUIT_POLICY = process.env.RECRUIT_POLICY ?? 'off';
const staffing = { sorties: 0, short: 0, roster: 0, spent: 0 };
/**
 * 전투 결과 입력 (결정 91): level-sim 의 --json 원자료 파일. SCENARIO=battle 이면 그 시기의 판을 하나 뽑아 대원마다 그대로 겪게 한다.
 * 대원끼리 함께 쓰러지는 경향이 남도록 비율이 아니라 판 단위로 뽑는다. 칸 규칙의 쉬는 작전 수는 HP_CELLS_BALANCE.wound 로 계산하므로,
 * 전투를 다시 재지 않고 CELL_WOUND='{"hurt":0}' 처럼 값만 바꿔 볼 수 있다.
 * 한계: 실력이 낮은 신병이 섞이거나 지쳐도 뽑는 판은 달라지지 않는다. 그래서 전사가 많은 경우는 실제보다 좋게 나온다.
 */
type Fate = ['ok' | 'wounded' | 'kia', downed: number, low: number | null, damage?: number];
interface BattleRow {
  key: string;
  outcome: MissionReport['outcome'];
  fates: Fate[];
}
const BATTLES: BattleRow[] = (process.env.BATTLE ?? '').split(',').filter(Boolean).flatMap((f) => readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as BattleRow));
/** 메타 수치를 바꿔 볼 때: TUNE='{"recruitment":{"days":6},"support":{"guaranteeBelow":4},"fatigue":{"perSortie":15}}' */
const TUNE = JSON.parse(process.env.TUNE ?? '{}') as { recruitment?: object; support?: object; rescue?: object; fatigue?: object; wound?: object };
Object.assign(RECRUITMENT, TUNE.recruitment);
Object.assign(RESCUE_SUPPORT, TUNE.support);
Object.assign(RESCUE_RULES, TUNE.rescue);
Object.assign(FATIGUE, TUNE.fatigue);
Object.assign(WOUND, TUNE.wound);
const CELL_WOUND = { ...HP_CELLS_BALANCE.wound, ...(JSON.parse(process.env.CELL_WOUND ?? '{}') as Partial<typeof HP_CELLS_BALANCE.wound>) };
/** 측정 단계(tools/level/stages.ts)의 위협도. A 는 첫 작전만 */
const STAGE_THREAT: Readonly<Record<string, number>> = { B: 1, C: 3, D: 4, E: 6, F: 7, G: 9 };

/** 일반 작전 종류 → 측정 칸의 작전 (챕터 1~3은 소탕·회수·포획을 그대로 쓴다) */
const KIND_CODE: Partial<Record<MissionOffer['kind'], string>> = { eliminate: '1', recover: '2', capture: '3' };

/** 이 작전에서 겪을 판. 스토리는 그 챕터, 일반은 같은 종류의 판 가운데(없으면 전부) 출격 위협도에 가장 가까운 단계의 판 가운데 하나를 결정적으로 고른다 (지원 대원이 낀 구조는 위협도 2 이하) */
function battleFor(r: Run, offer: MissionOffer): BattleRow {
  const threat = r.lastThreat;
  const code = offer.story ? String(offer.chapterId ? CHAPTERS.find((x) => x.id === offer.chapterId)?.number : '') : (KIND_CODE[offer.kind] ?? offer.kind);
  const same = BATTLES.filter((b) => b.key.slice(1) === code);
  const rows = same.length > 0 ? same : BATTLES.filter((b) => !/[4-7]$/.test(b.key));
  const stages = [...new Set(rows.map((b) => b.key[0]))];
  const near = stages.filter((k) => k in STAGE_THREAT).sort((a, b) => Math.abs(STAGE_THREAT[a] - threat) - Math.abs(STAGE_THREAT[b] - threat))[0];
  const stage = r.missions <= 1 && stages.includes('A') ? 'A' : near;
  const pool = rows.filter((b) => b.key[0] === stage);
  return pool[hash(`${r.c.seed}:${offer.id}:${r.missions}`) % pool.length];
}

/** 칸 규칙의 쉬는 작전 수 (simulation/healthCells.ts cellWoundMissions 와 같은 식) */
function restMissions(downed: number, low: number): number {
  if (downed > 0) return CELL_WOUND.downed + downed - 1;
  return low <= CELL_WOUND.hurtAt ? CELL_WOUND.hurt : 0;
}

/** 인원 측정 (결정 91). 하루 = 작전이 있는데 나갈지 정한 순간이 하나라도 있는 날 */
const crew = {
  /** 출격할 때 나갈 수 있던 대원 수 → 횟수 */
  ready: {} as Record<number, number>,
  sorties: 0,
  /** 자기 대원 4명을 못 채운 출격, 협약 지원 대원이 낀 출격 */
  under4: 0,
  support: 0,
  /** 두 분대를 번갈아 쓰는 정책에서 다른 분대·예비를 섞은 출격 */
  mixed: 0,
  /** 작전이 있는데 사람이 없어 넘긴 날, 가장 길게 이어진 날 */
  blockedDays: 0,
  longestBlock: 0,
  /** 한 번이라도 아무도 못 나간 캠페인, 끝까지 진행이 끊긴 캠페인 */
  hit: 0,
  lost: 0,
  soldiers: 0,
  wounded: 0,
  kia: 0,
  /** 월마다 [출격, 4명 미만, 나갈 수 있던 대원 합, 명단 합] */
  months: {} as Record<number, [number, number, number, number]>,
};
/** 스토리 작전에 나간 분대 (결정 92): 챕터 번호 → 출격마다. 전투 측정 단계(tools/level/stages.ts)의 계급·장비 가정과 견준다 */
const storySorties: Record<number, { seed: number; day: number; threat: number; ranks: number[]; tiers: string[]; armor: string[]; won: boolean }[]> = {};
/** LAUNCHES=파일: 캠페인마다 각 챕터의 첫 스토리 출격 데이터를 남긴다 (scripts/level-sim.mjs --launches 의 입력) */
const storyLaunches: { chapter: number; seed: number; day: number; launch: RunLaunch }[] = [];
/** 명단이 이보다 적으면 영입·모집한다 */
const ROSTER_GOAL = Number(process.env.ROSTER_GOAL ?? 10);
/** 구조 작전 한 번에 태운 사람 수 (전장 구조 표준 봇은 3명쯤) */
const RESCUED = Number(process.env.RESCUED ?? 3);
const DAY_SNAPS = (process.env.DAY_SNAPS ?? '30').split(',').map(Number);
const SNAP_AT = (process.env.SNAP_AT ?? '1,2,3,5,10').split(',').map(Number);
const RES = ['sample', 'alloy', 'core', 'fragment', 'rare', 'ufoPower', 'ufoNav'] as const;
type Res = (typeof RES)[number];
type Bag = Partial<Record<Res, number>>;

const CLASSES: readonly CombatClassId[] = COMBAT_CLASSES;
/** 분대원 장비 목표 (앞부터 산다) */
const WANT_ARMOR = ['armor_alloy', 'armor_reinforced'];
const WANT_ITEMS = ['vest', 'scope'];

interface Ledger {
  income: Record<string, Bag>;
  spend: Record<string, Bag>;
}

function have(c: CampaignState): Record<Res, number> {
  return {
    sample: c.materials.sample,
    alloy: c.materials.alloy,
    core: c.materials.core,
    fragment: c.stores.fragment ?? 0,
    rare: c.stores.rare ?? 0,
    ufoPower: c.stores['craft:ufo-power'] ?? 0, // 비행체 부품: 추락지와 잔해 지대의 맞바꿈(결정 107)을 본다
    ufoNav: c.stores['craft:ufo-nav'] ?? 0,
  };
}

/** before → after 차이를 장부 항목에 더한다 (늘면 수입, 줄면 지출) */
function book(l: Ledger, key: string, before: Record<Res, number>, after: Record<Res, number>): void {
  for (const r of RES) {
    const d = after[r] - before[r];
    if (d > 0) (l.income[key] ??= {})[r] = ((l.income[key] ??= {})[r] ?? 0) + d;
    if (d < 0) (l.spend[key] ??= {})[r] = ((l.spend[key] ??= {})[r] ?? 0) - d;
  }
}

function bagText(b: Bag | undefined): string {
  if (!b) return '-';
  const parts = RES.filter((r) => (b[r] ?? 0) > 0).map((r) => `${r} ${b[r]}`);
  return parts.length ? parts.join(', ') : '-';
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

interface Snapshot {
  label: string;
  day: number;
  missions: number;
  story: number;
  have: Record<Res, number>;
  ledger: Ledger;
  /** 비기본 방어구·추가 소형 장비를 든 분대원 수 / 분대 정원 */
  upgraded: string;
  /** 분대원이 든 쓸 만한 장비 수 합계 */
  gear: number;
  blockedResearch: string[];
  blockedCraft: string[];
  /** 스냅샷 시점에 재료가 모자라 시작할 수 없는 연구 */
  blockedNow: string[];
  /** 다음 스토리 관문에서 모자란 것 */
  gateMissing: string;
  ignored: number;
  outcomes: string;
  /** 외계 진척 단계, 마지막 작전 위협도, 지역 공포 평균 */
  stage: number;
  threat: number;
  panic: number;
  /** 마지막 출격 분대 (인원·평균 계급·무기 단계)와 지금까지 작전 종류별·출처별 횟수 */
  squadSize: number;
  squadRank: number;
  tiers: Record<string, number>;
  kinds: Record<string, number>;
  origins: Record<string, number>;
  unlocks: Record<string, number>;
  kia: number;
  roster: number;
  /** 지금까지 끝난 시설 · 굴착 · 연구, 서둘러 끝낸 횟수, 공사가 없던 날 · 연구가 없던 날 */
  pace: { built: number; dug: number; researched: number; rushed: number; idleBuild: number; idleLab: number; scientists: number; rate: number };
}

/**
 * 성공한 작전 하나에서 실제로 가져오는 자원 (임무 보상 제외). 키는 경과 개월(0 = 첫 작전), 값은 [시료, 합금, 핵].
 * 소탕·회수: level-design 실측(표준 봇, 3~6시드, 2026-12-23). 파괴·해제·호송·구조: 이 도구용 실측(같은 도구, 3시드).
 * 포획은 따로 재지 않아 회수 표를 쓴다 [가정]. 방어는 소탕 표를 쓴다 [가정].
 */
type LootRow = readonly [month: number, sample: number, alloy: number, core: number];
const SWEEP: readonly LootRow[] = [[0, 29, 7, 1], [1, 35, 9, 1], [2, 42, 12, 1], [3, 43, 12, 0.8], [4, 64, 14, 1], [5, 48, 17, 0.8], [7, 85, 36, 1]];
const RECOVER: readonly LootRow[] = [[0, 9, 1, 0], [1, 12, 1, 0], [2, 13, 0, 0], [3, 17, 0, 0], [4, 19, 2, 0], [5, 24, 1, 0]];
const FIELD_LOOT: Readonly<Record<MissionOffer['kind'], readonly LootRow[]>> = {
  eliminate: SWEEP,
  defend: SWEEP,
  recover: RECOVER,
  capture: RECOVER,
  // 파괴는 후반일수록 빨리 끝나 처치가 줄어든다 (A 121초 → G 63초)
  destroy: [[0, 5.7, 0, 0], [2, 9, 0, 0], [4, 3, 0, 0], [7, 0.7, 0, 0]],
  defuse: [[0, 5.7, 0, 0], [2, 6.7, 0, 0], [4, 7, 0, 0], [7, 13, 0.7, 0]],
  escort: [[0, 6.3, 0, 0], [2, 8, 0, 0], [4, 8, 0, 0], [7, 16.3, 0, 0]],
  rescue: [[0, 4, 0, 0], [2, 4, 0, 0], [4, 5, 0.3, 0], [7, 9.3, 2.3, 0]],
};

/** 출격 위협도에서 표를 선형 보간한다 (끝 밖은 끝값) */
export function fieldLoot(kind: MissionOffer['kind'], month: number): { sample: number; alloy: number; core: number } {
  const rows = FIELD_LOOT[kind];
  let i = 0;
  while (i + 1 < rows.length && rows[i + 1][0] <= month) i++;
  const a = rows[i];
  const b = rows[Math.min(i + 1, rows.length - 1)];
  const t = b[0] > a[0] ? Math.max(0, Math.min(1, (month - a[0]) / (b[0] - a[0]))) : 0;
  const lerp = (k: 1 | 2 | 3): number => a[k] + (b[k] - a[k]) * t;
  return { sample: lerp(1), alloy: lerp(2), core: lerp(3) };
}

interface Run {
  c: CampaignState;
  ledger: Ledger;
  missions: number;
  blockedResearch: Set<string>;
  blockedCraft: Set<string>;
  ignored: number;
  outcomes: Record<string, number>;
  /** 마지막으로 출격한 작전의 RunLaunch.threat */
  lastThreat: number;
  /** 마지막 출격 분대: 인원(지원 대원 포함), 평균 계급, 무기 단계별 인원 */
  lastSquad: { size: number; rank: number; tiers: Record<string, number> };
  /** 지금까지 출격한 작전 종류별·출처별 횟수 */
  kinds: Record<string, number>;
  origins: Record<string, number>;
  /** 핵 소수 몫을 결정적으로 반올림하기 위한 누적 */
  coreCarry: number;
  /** TRACK_UNLOCKS 연구를 마친 날짜 */
  unlockDay: Record<string, number>;
  /** 전사 누계 */
  kia: number;
  rushed: number;
  idleBuild: number;
  idleLab: number;
  /** 놀고 있는지 센 마지막 날 */
  idleDay: number;
}

function trackUnlocks(r: Run): void {
  for (const id of TRACK_UNLOCKS) if (r.unlockDay[id] === undefined && r.c.research.done.includes(id)) r.unlockDay[id] = r.c.day;
}

const TIER_RANK = { conventional: 0, laser: 1, pulse: 2 } as const;

/** pair: 앞 6명과 다음 6명을 두 분대로 보고, 4명을 채울 수 있는 분대 가운데 덜 지친 쪽을 보낸다. 둘 다 모자라면 아무나 섞는다 */
function pairIds(c: CampaignState, ready: SoldierRecord[]): string[] {
  const teams = [c.roster.slice(0, 6), c.roster.slice(6, 12)].map((t) => t.filter(canDeploy).sort((a, b) => (a.fatigue ?? 0) - (b.fatigue ?? 0)).slice(0, c.squadSize));
  const tired = (t: SoldierRecord[]): number => t.reduce((a, s) => a + (s.fatigue ?? 0), 0) / Math.max(1, t.length);
  const full = teams.filter((t) => t.length >= 4).sort((a, b) => tired(a) - tired(b));
  return (full[0] ?? ready.slice(0, c.squadSize)).map((s) => s.id);
}

function squadIds(c: CampaignState): string[] {
  const ready = c.roster.filter(canDeploy);
  if (SQUAD_POLICY === 'pair') return pairIds(c, ready);
  // rotate: 피로가 적은 대원부터 (같으면 명단 순)
  if (SQUAD_POLICY === 'rotate') ready.sort((a, b) => (a.fatigue ?? 0) - (b.fatigue ?? 0));
  // squad: 출격 준비의 자동 채움처럼 앞 6명을 한 분대로 보고 탈진한 대원만 뒤로 미룬다
  if (SQUAD_POLICY === 'squad') {
    const six = c.roster.slice(0, 6).filter((s) => s.status === 'ready');
    const spent = (s: (typeof six)[number]): number => Number(fatigueStage(s.fatigue).id === 'exhausted');
    return six.sort((a, b) => spent(a) - spent(b)).slice(0, c.squadSize).map((s) => s.id);
  }
  if (SQUAD_POLICY === 'shift') return pickSortie(c.roster.slice(0, TEAM).filter(canDeploy), c.squadSize).map((s) => s.id);
  return ready.slice(0, c.squadSize).map((s) => s.id);
}

/** rest: 나갈 대원 중 탈진한 사람이 있으면 하루 더 쉰다 */
function needsRest(c: CampaignState, ids: string[]): boolean {
  return SQUAD_POLICY === 'rest' && ids.some((id) => fatigueStage(c.roster.find((s) => s.id === id)?.fatigue).id === 'exhausted');
}

/** 출격 때의 피로 단계별 인원 (모든 캠페인 합계) */
const sortieFatigue: Record<string, number> = { fresh: 0, tired: 0, exhausted: 0 };
/** 출격 때 피로의 합과, 출격 인원 수별 단계 (분대가 커질수록 교대할 사람이 준다) */
let fatigueSum = 0;
const bySize: Record<number, Record<string, number>> = {};

/** 쓸 만한 장비: 기본 아닌 방어구, 재래식 아닌 총, 조끼·조준경·확장 탄창 (분대원 하나의 개수) */
const USEFUL_ITEMS = new Set(['vest', 'scope', 'extended_mag']);
function usefulGear(s: CampaignState['roster'][number]): number {
  return (s.loadout.armor !== 'armor_basic' ? 1 : 0) + (s.loadout.weaponTier !== 'conventional' ? 1 : 0) + s.loadout.items.filter((i) => USEFUL_ITEMS.has(i)).length;
}
function upgradedCount(c: CampaignState): number {
  return c.roster.filter((s) => s.status !== 'kia').slice(0, c.squadSize).filter((s) => usefulGear(s) > 0).length;
}
function gearTotal(c: CampaignState): number {
  return c.roster.filter((s) => s.status !== 'kia').slice(0, c.squadSize).reduce((a, s) => a + usefulGear(s), 0);
}

/** 시설 하나를 지을 자리를 찾아 착공한다. 굴착이 먼저 필요하면 굴착만 한다. 착공·굴착하면 true */
/** 시설 건설에 드는 재료(자금 제외) */
function facilityItems(id: FacilityId): Record<string, number> {
  return { ...(findFacility(id)?.items ?? {}) } as Record<string, number>;
}

/** 재료 키의 지금 보유량 (재료·재고 모두) */
function stockOf(c: CampaignState, key: string): number {
  return (c.materials as Record<string, number>)[key] ?? c.stores[key] ?? 0;
}

function tryBuild(r: Run, id: FacilityId): boolean {
  const c = r.c;
  if (c.base.jobs.some((j) => j.kind === 'build' && j.facility === id)) return false;
  let digAt: [number, number] | null = null;
  for (let floor = 1; floor <= GRID_FLOORS; floor++) {
    for (let col = 0; col < GRID_COLS; col++) {
      if (col === SHAFT_COL) continue;
      const q = quoteBuildFacility(c, floor, col, id);
      if (q.shortages.length === 0) {
        const before = have(c);
        const res = buildFacility(c, floor, col, id);
        if (res.ok) {
          r.c = res.campaign;
          book(r.ledger, '건설·굴착', before, have(r.c));
          return true;
        }
      }
      const kinds = q.shortages.map((x) => x.kind);
      // 굴착 말고는 재료·자금만 모자라면 굴착은 미리 해 둔다 (재료가 모이는 동안 자리를 만든다)
      const placeOnly = kinds.filter((k) => k !== 'material' && k !== 'funds');
      if (!digAt && placeOnly.length === 1 && placeOnly[0] === 'notExcavated' && quoteExcavateCell(c, floor, col).shortages.length === 0) digAt = [floor, col];
      if (q.shortages.some((x) => x.kind === 'funds')) r.blockedCraft.add(`시설:${id}`);
    }
  }
  // 지을 칸이 이미 비어 있으면 더 파지 않는다 (자금만 모자란 때)
  if (c.base.cells.some((x) => x.excavated && !x.facility && x.col !== SHAFT_COL && !c.base.jobs.some((j) => j.floor === x.floor && j.col === x.col))) return false;
  if (digAt && !c.base.jobs.some((j) => j.kind === 'excavate')) {
    const before = have(c);
    const res = excavateCell(c, digAt[0], digAt[1]);
    if (res.ok) {
      r.c = res.campaign;
      book(r.ledger, '건설·굴착', before, have(r.c));
      return true;
    }
  }
  // 이 층에 자리가 없으면 아래층을 연다: 승강 통로 칸에 승강기를 짓고, 아래층 통로 칸을 굴착한다
  if (!digAt && !c.base.jobs.length) return openNextFloor(r);
  return false;
}

function openNextFloor(r: Run): boolean {
  const c = r.c;
  for (let floor = 1; floor < GRID_FLOORS; floor++) {
    const shaft = c.base.cells.find((x) => x.floor === floor && x.col === SHAFT_COL);
    if (!shaft?.excavated) return false;
    if (shaft.facility !== 'lift') {
      const before = have(c);
      const res = buildFacility(c, floor, SHAFT_COL, 'lift');
      if (!res.ok) return false;
      r.c = res.campaign;
      book(r.ledger, '건설·굴착', before, have(r.c));
      return true;
    }
    const below = c.base.cells.find((x) => x.floor === floor + 1 && x.col === SHAFT_COL);
    if (below && !below.excavated) {
      const before = have(c);
      const res = excavateCell(c, floor + 1, SHAFT_COL);
      if (!res.ok) return false;
      r.c = res.campaign;
      book(r.ledger, '건설·굴착', before, have(r.c));
      return true;
    }
  }
  return false;
}

/** 건설 정책 (결정 118): gate = 스토리 관문과 장교 훈련 시설만, free = 자금이 남으면 도움이 되는 시설도 차례로 짓는다 (사람에 가깝다) */
const BUILD_POLICY = process.env.BUILD ?? 'gate';
const FREE_BUILDS: readonly FacilityId[] = ['lab', 'uplink', 'workshop', 'foundry', 'lab', 'gene-lab', 'workshop', 'uplink', 'mech-lab', 'psi-lab', 'lab'];

function buildFree(r: Run): void {
  if (BUILD_POLICY !== 'free' || r.c.base.jobs.length > 0) return;
  const left = new Map<FacilityId, number>();
  for (const x of r.c.base.cells) if (x.facility) left.set(x.facility, (left.get(x.facility) ?? 0) + 1);
  for (const f of FREE_BUILDS) {
    const n = left.get(f) ?? 0;
    if (n > 0) {
      left.set(f, n - 1);
      continue;
    }
    const q = quoteBuildFacility(r.c, 1, 0, f);
    if (q.shortages.some((x) => x.kind === 'research' || x.kind === 'scientists' || x.kind === 'engineers' || x.kind === 'material')) continue;
    if (r.c.materials.sample < q.funds + 40) return;
    if (q.shortages.some((x) => x.kind === 'power')) tryBuild(r, 'power');
    else tryBuild(r, f);
    return;
  }
}

/** 서둘러 끝내기 (결정 118): RUSH=숫자면 내고도 그만큼 남을 때마다 진행 중인 공사와 연구를 바로 끝낸다 (돈을 다 여기에 쓰는 사람) */
const RUSH_KEEP = process.env.RUSH === undefined ? null : Number(process.env.RUSH);

function rushAll(r: Run): boolean {
  if (RUSH_KEEP === null) return false;
  const targets: RushTarget[] = [...(r.c.research.active ? [{ kind: 'research' as const, id: r.c.research.active }] : []), ...r.c.base.jobs.map((j) => ({ kind: 'base' as const, id: j.id }))];
  for (const t of targets) {
    const q = rushQuote(r.c, t);
    if (!q || q.after < RUSH_KEEP) continue;
    const before = have(r.c);
    const res = rushFinish(r.c, t);
    if (!res.ok) continue;
    book(r.ledger, '서둘러 끝내기', before, have(res.campaign));
    r.c = res.campaign;
    r.rushed += 1;
    return true;
  }
  return false;
}

/** 하루에 한 번, 공사나 연구가 비어 있었는지 센다 */
function countIdle(r: Run): void {
  if (r.c.day <= r.idleDay) return;
  const days = r.c.day - r.idleDay;
  r.idleDay = r.c.day;
  if (r.c.base.jobs.length === 0) r.idleBuild += days;
  if (!r.c.research.active) r.idleLab += days;
}

function gateMissing(c: CampaignState): string {
  const n = nextStoryMission(c);
  if (!n) return '완료';
  const g = n.gate;
  const parts = [...g.missingResearch, ...g.missingFacilities.map((f) => `시설:${f}`), ...Object.keys(g.missingItems).map((i) => `물품:${i}`)];
  return `${n.def.number}장 ${parts.join(' ') || '충족'}`;
}

/** 기지 정책: 병과 선택 → 연구 → 모집 → 시설 → 장비 → 위성 */
function basePhase(r: Run): void {
  let c = r.c;
  for (const id of pendingClassChoices(c)) {
    const res = chooseClass(c, id, CLASSES[hash(id) % CLASSES.length]);
    if (res.ok) c = res.campaign;
  }
  // 진급 스킬은 갈래를 시드마다 섞어 고르고, 분대 특기는 시드마다 하나씩 돌려 쓴다 (--launches 로 싸움을 잴 때 실제 분대가 되게)
  for (const { id } of c.roster) {
    for (let s = c.roster.find((x) => x.id === id)!, open = pendingAbilityChoices(s); open.length > 0; s = c.roster.find((x) => x.id === id)!, open = pendingAbilityChoices(s)) {
      const res = chooseAbility(c, id, open[hash(`${c.seed}:${id}:${open[0].id}`) % open.length].id);
      if (!res.ok) break;
      c = res.campaign;
    }
  }
  const specialty = SQUAD_SPECIALTY_IDS[c.seed % SQUAD_SPECIALTY_IDS.length];
  if (c.squads[0].specialty !== specialty) {
    const res = setSquadSpecialty(c, c.squads[0].id, specialty);
    if (res.ok) c = res.campaign;
  }
  // 연구: 진행 중이 없으면 우선순위대로 시작. 재료 부족(blocked)은 기록
  if (!c.research.active) {
    const views = listResearch(c);
    // 다음 스토리 관문의 연구와 그 선행 연구를 먼저, 그다음 스토리 → 분석 → 해부 → 그 밖
    const wanted = new Set<string>();
    const add = (id: string): void => {
      if (wanted.has(id) || c.research.done.includes(id)) return;
      wanted.add(id);
      for (const p of findResearch(id)?.prereqs ?? []) add(p);
    };
    const gate = nextStoryMission(c)?.gate;
    for (const id of gate?.missingResearch ?? []) add(id);
    // 관문 시설을 여는 연구 (예: 격리 수용실 = 외계 생체 기초)
    for (const f of gate?.missingFacilities ?? []) for (const d of RESEARCH) if (d.unlocks.includes(`facility:${f}`)) add(d.id);
    const order = (id: string, k: string): number => (wanted.has(id) ? -1 : k === 'story' ? 0 : k === 'analysis' ? 1 : k === 'autopsy' ? 2 : 3);
    // 관문 시설 재료(예: 관문실의 희귀 10)는 남긴다: 관문과 상관없는 연구가 그 재료를 써서 모자라게 만들면 미룬다
    const reserve: Record<string, number> = {};
    for (const f of gate?.missingFacilities ?? []) for (const [k, v] of Object.entries(facilityItems(f))) reserve[k] = (reserve[k] ?? 0) + v;
    const keepsReserve = (id: string): boolean =>
      wanted.has(id) || Object.entries(findResearch(id)?.cost ?? {}).every(([k, v]) => !reserve[k] || stockOf(c, k) - Number(v ?? 0) >= reserve[k]);
    const avail = views
      .filter((v) => v.status === 'available' && keepsReserve(v.def.id))
      .sort((a, b) => order(a.def.id, a.def.kind) - order(b.def.id, b.def.kind));
    for (const v of views) if (v.status === 'blocked') r.blockedResearch.add(v.def.id);
    if (avail[0]) {
      const before = have(c);
      const res = startResearch(c, avail[0].def.id);
      if (res.ok) {
        book(r.ledger, '연구', before, have(res.campaign));
        c = res.campaign;
      }
    }
  }
  // 구조한 사람 (결정 50): 입대를 원하면 명단 10명까지 영입하고, 나머지는 돌려보낸다
  for (const x of c.rescue.candidates) {
    const before = have(c);
    const res = x.willing && c.roster.length < ROSTER_GOAL ? enlistCandidate(c, x.id) : returnCandidate(c, x.id);
    if (!res.ok) continue;
    book(r.ledger, '시민 귀향', before, have(res.campaign));
    c = res.campaign;
  }
  if (RECRUIT_POLICY === 'on' && c.roster.length < ROSTER_GOAL) {
    const before = have(c);
    const res = requestRecruit(c);
    if (res.ok) {
      book(r.ledger, '일반 모집', before, have(res.campaign));
      staffing.spent += 1;
      c = res.campaign;
    }
  }
  // 시설: 다음 스토리 관문이 요구하는 시설 (전력이 모자라면 발전실 먼저)
  r.c = c;
  const story = nextStoryMission(c);
  for (const f of story?.gate.missingFacilities ?? []) {
    const q = quoteBuildFacility(r.c, 1, 0, f);
    if (q.shortages.some((x) => x.kind === 'power')) tryBuild(r, 'power');
    else tryBuild(r, f);
  }
  // 관문 물품(예: 진입 열쇠): 만들 수 있으면 만든다
  for (const [item, n] of Object.entries(story?.gate.missingItems ?? {})) {
    for (let k = 0; k < (n ?? 0); k++) {
      const before = have(r.c);
      const res = craft(r.c, item);
      if (!res.ok) {
        r.blockedCraft.add(`관문:${item}`);
        break;
      }
      book(r.ledger, '제작', before, have(res.campaign));
      r.c = res.campaign;
    }
  }
  // 분대 확장: 계급 조건을 채우면 장교 훈련 시설을 짓고(전력이 모자라면 발전실 먼저), 다 지으면 산다
  const up = nextSquadUpgrade(r.c);
  if (up && hasRank(r.c, up.minRank)) {
    if (!hasOfficerSchool(r.c)) {
      const q = quoteBuildFacility(r.c, 1, 0, 'officer-school');
      if (q.shortages.some((x) => x.kind === 'power')) tryBuild(r, 'power');
      else tryBuild(r, 'officer-school');
    } else {
      const before = have(r.c);
      const res = upgradeSquadSize(r.c);
      if (res.ok) {
        book(r.ledger, '분대 확장', before, have(res.campaign));
        r.c = res.campaign;
      } else if (res.error === 'not_enough_materials') r.blockedCraft.add(`squad-size-${up.size}`);
    }
  }
  buildFree(r);
  c = r.c;
  // 장비: 분대원마다 방어구 → 소형 장비. 다음 연구(대기 중인 첫 연구)의 재료는 남긴다. 영입은 무료라 모집비는 남기지 않는다
  const reserve = 0;
  const nextResearch = listResearch(c).find((v) => v.status === 'blocked' && (v.def.kind === 'story' || v.def.kind === 'analysis'));
  const alloyReserve = Number((nextResearch?.def.cost as Record<string, number> | undefined)?.alloy ?? 0);
  const craftable = new Set(craftableItems(c).map((i) => i.id));
  for (const id of squadIds(c)) {
    const s = c.roster.find((x) => x.id === id)!;
    const armor = WANT_ARMOR.find((a) => craftable.has(a));
    const wants: { slot: 'weapon' | 'armor' | 'item'; item: string }[] = [];
    // 무기: 해금된 가장 높은 단계로 지금 총을 바꾼다 (펄스 → 레이저 순으로 본다)
    const tier = (['pulse', 'laser'] as const).find((t) => weaponTierUnlocked(c, t));
    if (tier && TIER_RANK[tier] > TIER_RANK[s.loadout.weaponTier]) wants.push({ slot: 'weapon', item: gunItemId(loadoutGun(s), tier) });
    if (armor && s.loadout.armor !== armor && WANT_ARMOR.indexOf(s.loadout.armor) < 0) wants.push({ slot: 'armor', item: armor });
    for (const it of WANT_ITEMS) if (!s.loadout.items.includes(it)) wants.push({ slot: 'item', item: it });
    for (const w of wants) {
      const cost = findItem(w.item)?.craftCost ?? {};
      if ((c.inventory[w.item] ?? 0) < 1) {
        if (c.materials.sample - (cost.sample ?? 0) < reserve || c.materials.alloy - (cost.alloy ?? 0) < alloyReserve) {
          r.blockedCraft.add(w.item);
          continue;
        }
        const before = have(c);
        const res = craft(c, w.item);
        if (!res.ok) {
          r.blockedCraft.add(w.item);
          continue;
        }
        book(r.ledger, '제작', before, have(res.campaign));
        c = res.campaign;
      }
      const slot = w.slot === 'item' ? Math.min(s.loadout.items.length, 1) : 0;
      const e = equip(c, id, w.slot, w.item, slot);
      if (e.ok) c = e.campaign;
    }
  }
  // 위성: 용량이 비면 재고를 발사하고, 재고가 없으면 주문 (모집비 + 100 이상일 때)
  const free = satelliteCapacity(c) - satellitesInUse(c.strategy);
  if (free > 0 && c.strategy.satelliteStock > 0) {
    const target = c.strategy.regions.filter((x) => !x.left && x.satellite === 'none').sort((a, b) => b.panic - a.panic)[0];
    if (target) {
      const res = launchSatellite(c, target.id);
      if (res.ok) c = res.campaign;
    }
  } else if (free > 0 && c.strategy.satelliteOrders.length === 0 && c.materials.sample >= 100 + reserve) {
    const before = have(c);
    const res = orderSatellites(c, 1);
    if (res.ok) {
      book(r.ledger, '위성', before, have(res.campaign));
      c = res.campaign;
    }
  }
  r.c = c;
  // 서두른 만큼 새 일이 바로 시작되므로 다시 정한다
  if (rushAll(r)) basePhase(r);
}

const PRIORITY: Record<string, number> = { story: 0, landed: 1, crash: 1, debris: 1, terror: 2, council: 3, supply: 4, salvage: 4, rescue: 4, abduction: 5 };

/** 스토리 작전에 진 뒤 이 날까지는 다른 작전으로 대원을 다시 모은다 [가정] */
const STORY_RETRY_DAYS = 14;

function pickMission(c: CampaignState, storyFrom = 0): MissionOffer | null {
  const sorted = c.missions.filter((m) => !m.story || c.day >= storyFrom).sort((a, b) => (PRIORITY[a.story ? 'story' : (a.origin ?? 'abduction')] ?? 9) - (PRIORITY[b.story ? 'story' : (b.origin ?? 'abduction')] ?? 9));
  // 전투 결과를 넣은 측정: 나갈 수 있는 대원이 넷보다 적으면 지원 대원이 붙는 구조 요청을 먼저 고른다 (화면이 권하는 길)
  if (BATTLES.length > 0 && c.roster.filter(canDeploy).length < RESCUE_SUPPORT.fillTo) return sorted.find((m) => m.origin === 'rescue') ?? sorted[0] ?? null;
  return sorted[0] ?? null;
}

function trackEvents(r: Run, events: readonly StrategyEvent[]): void {
  for (const e of events) if (e.kind === 'missionIgnored') r.ignored += 1;
}

/** 공중전 가정: 요격기가 있으면 요격, 70% 격추 */
function handleContacts(r: Run): void {
  if (SCENARIO === 'noair') return;
  for (const k of r.c.contacts) {
    if (k.detected === false || k.engaged) continue;
    const icpt = r.c.interceptors.find((i) => i.status === 'ready');
    if (!icpt) return;
    const l = airLaunchFor(r.c, k.id, icpt.id);
    if (!l.ok) continue;
    const down = hash(`${r.c.seed}:${k.id}`) % 100 < 70;
    const breakup = !l.launch.firstKill && hash(`${r.c.seed}:${k.id}:fall`) % 100 < BREAKUP * 100;
    const res = applyAirReport(l.campaign, {
      contactId: k.id,
      interceptorId: icpt.id,
      outcome: down ? 'shotDown' : 'escaped',
      hullAfter: Math.round(icpt.hullMax * 0.6),
      bossHpFracAfter: down ? 0 : 0.4,
      escortKills: 6,
      damageTaken: Math.round(icpt.hullMax * 0.4),
      disruptorKill: false,
      crashSite: !down
        ? null
        : breakup
          ? { ufoClass: k.ufoClass, missionKind: 'recover', expiresInHours: AIR_RUN.debrisExpiresHours, salvageFrac: 0, breakup: true }
          : { ufoClass: k.ufoClass, missionKind: 'recover', expiresInHours: 48, salvageFrac: 0.5 },
      timeSec: 120,
    });
    if (res.ok) r.c = res.campaign;
  }
}

/** 지상 런 가정으로 보고를 만든다 */
/** 대원 하나의 결과. wound 시나리오: 성공하면 하나가 부상(작전마다 돌아가며), 철수하면 하나 전사 */
function battleSoldier(row: BattleRow, i: number, shift: number): Pick<SoldierRunResult, 'outcome' | 'downedCount' | 'woundMissions' | 'damageTaken'> {
  const [outcome, downed, low, damageTaken = 0] = row.fates[(i + shift) % row.fates.length];
  if (outcome === 'kia' || low === null) return { outcome, downedCount: downed, damageTaken };
  const rest = restMissions(downed, low);
  return { outcome: rest > 0 ? 'wounded' : 'ok', downedCount: downed, woundMissions: rest, damageTaken };
}

function soldierOutcome(r: Run, outcome: MissionReport['outcome'], i: number, n: number): 'ok' | 'wounded' | 'kia' {
  if (outcome === 'failed') return 'kia';
  // 다치는 사람이 많은 경우 (체력 칸 대비): 작전마다 절반이 부상, 네 번에 한 번 전사 1명
  if (SCENARIO === 'harsh') {
    if (r.missions % 4 === 0 && i === 0) {
      r.kia += 1;
      return 'kia';
    }
    return (i + r.missions) % 2 === 0 ? 'wounded' : 'ok';
  }
  if (SCENARIO !== 'wound' || i !== r.missions % Math.max(1, n)) return 'ok';
  if (outcome === 'aborted') {
    r.kia += 1;
    return 'kia';
  }
  return 'wounded';
}

function fakeReport(r: Run, c: CampaignState, offer: MissionOffer, ids: string[], outcome: MissionReport['outcome'], battle?: BattleRow): MissionReport {
  const half = outcome === 'aborted' ? 0.5 : outcome === 'failed' ? 0 : 1;
  // 첫 작전은 0개월, 그 뒤는 날짜 기준 경과 개월 (level-design 측정 단계와 같은 뜻)
  const loot = fieldLoot(offer.kind, r.missions <= 1 ? 0 : c.day / 30);
  r.coreCarry += loot.core * half;
  const core = Math.floor(r.coreCarry);
  r.coreCarry -= core;
  const specimens = ['chaser', 'runner', 'brute', 'spitter'];
  const sp1 = specimens[hash(offer.id) % specimens.length];
  const sp2 = specimens[(hash(offer.id) >> 3) % specimens.length];
  const items: Record<string, number> = {};
  if (half > 0) {
    items.fragment = 1;
    items[`specimen:${sp1}`] = 1;
    if (half === 1) items[`specimen:${sp2}`] = (items[`specimen:${sp2}`] ?? 0) + 1;
  }
  return {
    missionId: offer.id,
    outcome,
    soldiers: ids.map((id, i) => ({ id, outcome: battle ? 'ok' : soldierOutcome(r, outcome, i, ids.length), kills: 45, damageTaken: 60, downedCount: 0, shotsFired: 400, shotsHit: 220, ...(battle ? battleSoldier(battle, i, hash(offer.id) % battle.fates.length) : {}) })),
    materialsGained: { sample: Math.round(loot.sample * half), alloy: Math.round((loot.alloy + (offer.origin === 'debris' ? DEBRIS_EXTRA_ALLOY : 0)) * half), ...(core > 0 ? { core } : {}) },
    timeSec: 300,
    squadLevel: BATTLE_LEVEL,
    loot: { killsByEnemy: {}, explosiveKillsByEnemy: {}, captives: [], items },
    ...(offer.kind === 'rescue' ? { rescue: { total: 4, boarded: outcome === 'success' ? [0, 1, 2].slice(0, RESCUED) : [], lost: 0 } } : {}),
  };
}

function snapshot(r: Run, label: string): Snapshot {
  return {
    label,
    day: r.c.day,
    missions: r.missions,
    story: r.c.storyProgress,
    have: have(r.c),
    ledger: structuredClone(r.ledger),
    upgraded: `${upgradedCount(r.c)}/${r.c.squadSize}`,
    gear: gearTotal(r.c),
    blockedResearch: [...r.blockedResearch],
    blockedCraft: [...r.blockedCraft],
    blockedNow: listResearch(r.c).filter((v) => v.status === 'blocked').map((v) => v.def.id),
    gateMissing: gateMissing(r.c),
    ignored: r.ignored,
    squadSize: r.lastSquad.size,
    squadRank: r.lastSquad.rank,
    tiers: { ...r.lastSquad.tiers },
    kinds: { ...r.kinds },
    origins: { ...r.origins },
    unlocks: { ...r.unlockDay },
    kia: r.kia,
    roster: r.c.roster.length,
    pace: {
      built: r.c.base.cells.filter((x) => x.facility).length,
      dug: r.c.base.cells.filter((x) => x.excavated).length,
      researched: r.c.research.done.length,
      rushed: r.rushed,
      idleBuild: r.idleBuild,
      idleLab: r.idleLab,
      scientists: r.c.staffing.scientists,
      rate: researchRate(r.c),
    },
    stage: alienStage(r.c),
    threat: r.lastThreat,
    panic: r.c.strategy.regions.reduce((a, x) => a + x.panic, 0) / r.c.strategy.regions.length,
    outcomes: Object.entries(r.outcomes)
      .map(([k, v]) => `${k} ${v}`)
      .join(', '),
  };
}

function runCampaign(seed: number): Snapshot[] {
  const r: Run = {
    c: newCampaign(seed),
    ledger: { income: {}, spend: {} },
    missions: 0,
    blockedResearch: new Set(),
    blockedCraft: new Set(),
    ignored: 0,
    outcomes: {},
    lastThreat: 0,
    lastSquad: { size: 0, rank: 0, tiers: {} },
    kinds: {},
    origins: {},
    coreCarry: 0,
    unlockDay: {},
    kia: 0,
    rushed: 0,
    idleBuild: 0,
    idleLab: 0,
    idleDay: 0,
  };
  const snaps: Snapshot[] = [];
  const dayTaken = new Set<number>();
  const takeDaySnaps = (): void => {
    for (const d of DAY_SNAPS) {
      if (dayTaken.has(d) || r.c.day < d) continue;
      dayTaken.add(d);
      snaps.push(snapshot(r, `${d}일`));
    }
  };
  let guard = 0;
  let block = 0;
  let hit = false;
  let storyFrom = 0;
  basePhase(r);
  while (r.missions < MISSIONS && r.c.day < MAX_DAY && guard++ < 3000) {
    trackUnlocks(r);
    countIdle(r);
    // 작전이 있으면 출격, 없으면 하루 감시
    const offer = pickMission(r.c, storyFrom);
    const ids = squadIds(r.c);
    if (offer && !needsRest(r.c, ids) && (ids.length > 0 || offer.origin === 'rescue') && (SQUAD_SIZE.initial > 0)) {
      const ch = chooseMission(r.c, offer.id, ids);
      if (ch.ok) {
        r.lastThreat = ch.launch.threat;
        block = 0;
        const readyNow = r.c.roster.filter(canDeploy).length;
        crew.sorties += 1;
        crew.ready[readyNow] = (crew.ready[readyNow] ?? 0) + 1;
        crew.under4 += ids.length < 4 ? 1 : 0;
        crew.support += ch.launch.squad.length > ids.length ? 1 : 0;
        const team = (id: string): number => Math.min(2, Math.floor(r.c.roster.findIndex((s) => s.id === id) / 6));
        crew.mixed += new Set(ids.map(team)).size > 1 ? 1 : 0;
        const mon = (crew.months[Math.floor(r.c.day / 30) + 1] ??= [0, 0, 0, 0]);
        mon[0] += 1;
        mon[1] += ids.length < 4 ? 1 : 0;
        mon[2] += readyNow;
        mon[3] += r.c.roster.length;
        staffing.sorties += 1;
        staffing.short += ids.length < ch.campaign.squadSize ? 1 : 0;
        staffing.roster += ch.campaign.roster.length;
        for (const id of ids) {
          const f = ch.campaign.roster.find((s) => s.id === id)?.fatigue;
          const stage = fatigueStage(f).id;
          sortieFatigue[stage] += 1;
          fatigueSum += f ?? 0;
          (bySize[ch.campaign.squadSize] ??= { fresh: 0, tired: 0, exhausted: 0 })[stage] += 1;
        }
        const squad = ch.launch.squad;
        const tiers: Record<string, number> = {};
        for (const m of squad) tiers[m.loadout.weaponTier] = (tiers[m.loadout.weaponTier] ?? 0) + 1;
        r.lastSquad = { size: squad.length, rank: squad.reduce((a, m) => a + m.rank, 0) / Math.max(1, squad.length), tiers };
        r.kinds[offer.kind] = (r.kinds[offer.kind] ?? 0) + 1;
        const originKey = offer.story ? 'story' : (offer.origin ?? 'general');
        r.origins[originKey] = (r.origins[originKey] ?? 0) + 1;
        trackEvents(r, ch.strategyEvents);
        r.missions += 1;
        const battle = BATTLES.length > 0 ? battleFor(r, offer) : undefined;
        const outcome: MissionReport['outcome'] =
          battle ? battle.outcome : SCENARIO === 'fail2' && r.missions === 2 ? 'failed' : SCENARIO === 'wound' && r.missions % 8 === 0 ? 'aborted' : 'success';
        if (offer.story && offer.chapterId) {
          (storySorties[CHAPTERS.find((x) => x.id === offer.chapterId)?.number ?? 0] ??= []).push({
            seed: r.c.seed, day: r.c.day, threat: ch.launch.threat, ranks: squad.map((m) => m.rank), tiers: squad.map((m) => m.loadout.weaponTier), armor: squad.map((m) => m.loadout.armor), won: outcome === 'success',
          });
        }
        if (process.env.LAUNCHES && offer.story && offer.chapterId) storyLaunches.push({ chapter: CHAPTERS.find((x) => x.id === offer.chapterId)?.number ?? 0, seed: r.c.seed, day: r.c.day, launch: ch.launch });
        const before = have(ch.campaign);
        const res = applyMissionReport(ch.campaign, fakeReport(r, ch.campaign, offer, ids, outcome, battle));
        if (res.ok) {
          const d = res.debrief;
          crew.soldiers += ids.length;
          crew.wounded += d.wounded.length;
          crew.kia += d.kia.length;
          if (battle) r.kia += d.kia.length;
          if (battle && offer.story && outcome !== 'success') storyFrom = res.campaign.day + STORY_RETRY_DAYS;
          // 성공 기본 보상 / 현장 회수·노획 / 그 사이 흐른 3일의 월간 보고를 나눠 적는다
          const after = have(res.campaign);
          const reward: Record<Res, number> = { ...before };
          if (outcome === 'success') for (const [k, v] of Object.entries(offer.rewards)) reward[k as Res] += v ?? 0;
          book(r.ledger, offer.story ? '스토리 보상' : `작전 보상(${offer.origin ?? '일반'})`, before, reward);
          const monthly = d.strategyEvents.find((e) => e.kind === 'monthlyReport');
          const field = { ...after };
          if (monthly && monthly.kind === 'monthlyReport') field.sample -= monthly.report.net;
          book(r.ledger, '현장 회수·노획', reward, field);
          if (monthly && monthly.kind === 'monthlyReport') book(r.ledger, '월간 보고(순)', field, after);
          trackEvents(r, d.strategyEvents);
          r.outcomes[outcome] = (r.outcomes[outcome] ?? 0) + 1;
          r.c = res.campaign;
        } else {
          r.c = ch.campaign;
        }
        handleContacts(r);
        basePhase(r);
        if (SNAP_AT.includes(r.missions)) snaps.push(snapshot(r, `작전 ${r.missions}`));
        takeDaySnaps();
        continue;
      }
    }
    if (r.c.strategy.lost) {
      crew.lost += 1;
      break;
    }
    if (offer && ids.length === 0) {
      crew.blockedDays += 1;
      crew.longestBlock = Math.max(crew.longestBlock, ++block);
      if (!hit) crew.hit += 1;
      hit = true;
    }
    const before = have(r.c);
    const p = passDays(r.c, 1);
    if (!p.ok) break;
    book(r.ledger, '감시 중(월간 보고 등)', before, have(p.campaign));
    trackEvents(r, p.strategyEvents);
    r.c = p.campaign;
    handleContacts(r);
    basePhase(r);
    takeDaySnaps();
  }
  trackUnlocks(r);
  snaps.push(snapshot(r, '끝'));
  return snaps;
}

function sum(bags: (Bag | undefined)[]): Bag {
  const out: Bag = {};
  for (const b of bags) for (const r of RES) if (b?.[r]) out[r] = (out[r] ?? 0) + b[r]!;
  return out;
}

function avgBag(bags: Bag[], n: number): Bag {
  const s = sum(bags);
  const out: Bag = {};
  for (const r of RES) if (s[r]) out[r] = Math.round((s[r]! / n) * 10) / 10;
  return out;
}

it('자원 경제 측정', () => {
  const all: Snapshot[][] = [];
  for (let s = SEED0; s < SEED0 + SEEDS; s++) all.push(runCampaign(s));
  const rows: string[] = [
    `# 자원 경제 측정 — SCENARIO=${SCENARIO}, 시드 ${SEED0}~${SEED0 + SEEDS - 1}, 작전 ${MISSIONS}회`,
    '',
    '현장 획득은 작전 종류 × 경과 개월 실측 표(FIELD_LOOT), 공중전은 70% 격추 가정이다. 상대 비교용.',
  ];
  const flown = Object.values(sortieFatigue).reduce((a, b) => a + b, 0);
  rows.push('', `분대 정책 ${SQUAD_POLICY}: 출격 때 피로 단계 ${FATIGUE_STAGES.map((d) => `${d.name} ${Math.round((sortieFatigue[d.id] / Math.max(1, flown)) * 100)}%`).join(', ')} (연인원 ${flown}명, 평균 피로 ${(fatigueSum / Math.max(1, flown)).toFixed(0)})`);
  for (const [n, k] of Object.entries(bySize)) rows.push(`- 출격 ${n}명일 때: ${FATIGUE_STAGES.map((d) => `${d.name} ${Math.round((k[d.id] / Math.max(1, Object.values(k).reduce((a, b) => a + b, 0))) * 100)}%`).join(', ')}`);
  rows.push(`일반 모집 ${RECRUIT_POLICY}: 인원이 모자란 채 출격 ${Math.round((staffing.short / Math.max(1, staffing.sorties)) * 100)}%, 출격 때 명단 평균 ${(staffing.roster / Math.max(1, staffing.sorties)).toFixed(1)}명, 신청 캠페인당 ${(staffing.spent / SEEDS).toFixed(1)}회`);
  const pc = (a: number, b: number): string => `${Math.round((a / Math.max(1, b)) * 100)}%`;
  const readyKeys = Object.keys(crew.ready).map(Number).sort((a, b) => a - b);
  rows.push(
    '',
    '## 인원 (결정 91)',
    '',
    `- 전투 입력 ${process.env.BATTLE ?? SCENARIO}, 칸 부상 ${JSON.stringify(CELL_WOUND)}, 분대 ${SQUAD_POLICY}, 모집 ${RECRUIT_POLICY}`,
    `- 연인원 ${crew.soldiers}명 가운데 부상 ${pc(crew.wounded, crew.soldiers)}, 전사 ${pc(crew.kia, crew.soldiers)} (캠페인당 전사 ${(crew.kia / SEEDS).toFixed(1)}명)`,
    `- 출격 ${crew.sorties}회: 자기 대원 4명 미만 ${pc(crew.under4, crew.sorties)}, 지원 대원이 낀 출격 ${pc(crew.support, crew.sorties)}, 분대를 섞은 출격 ${pc(crew.mixed, crew.sorties)}`,
    `- 출격 때 나갈 수 있던 대원 수: ${readyKeys.map((k) => `${k}명 ${pc(crew.ready[k], crew.sorties)}`).join(', ')}`,
    `- 작전이 있는데 아무도 못 나간 날: 캠페인당 ${(crew.blockedDays / SEEDS).toFixed(1)}일, 가장 길게 ${crew.longestBlock}일, 겪은 캠페인 ${crew.hit}/${SEEDS}, 전략 패배 ${crew.lost}/${SEEDS}`,
    ...Object.entries(crew.months).map(([m, [n, u, a, b]]) => `- ${m}개월째: 출격 ${n}, 4명 미만 ${pc(u, n)}, 나갈 수 있는 대원 평균 ${(a / n).toFixed(1)} / 명단 ${(b / n).toFixed(1)}`),
  );
  rows.push('', '## 스토리 작전에 나간 분대 (첫 출격 평균 / 모든 출격)', '');
  for (const [n, list] of Object.entries(storySorties)) {
    const first = list.filter((x, i) => list.findIndex((y) => y.seed === x.seed) === i);
    const mean = (xs: number[]): string => (xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length)).toFixed(1);
    const share = (of: (x: (typeof list)[number]) => string[]): string => {
      const all = first.flatMap(of);
      return [...new Set(all)].sort().map((k) => `${k} ${pc(all.filter((x) => x === k).length, all.length)}`).join('·');
    };
    rows.push(`- 챕터 ${n}: 첫 출격 ${first.length}개 캠페인, ${mean(first.map((x) => x.day))}일(${first.map((x) => Math.round(x.day)).join(' ')}), 위협도 ${mean(first.map((x) => x.threat))}, ${mean(first.map((x) => x.ranks.length))}명, 계급 ${mean(first.map((x) => x.ranks.reduce((a, b) => a + b, 0) / x.ranks.length))}(${first.map((x) => x.ranks.join('')).join(' ')}), ${share((x) => x.tiers)}, ${share((x) => x.armor)} / 출격 ${list.length}회, 이긴 캠페인 ${new Set(list.filter((x) => x.won).map((x) => x.seed)).size} (이긴 날 ${list.filter((x) => x.won).map((x) => Math.round(x.day)).join(' ')})`);
  }
  // 캠페인마다 주요 연구를 마친 날짜 (끝까지 못 하면 -)
  const finals = all.map((a) => a.find((x) => x.label === '끝')!);
  rows.push('', '## 주요 연구 해금 날짜 (캠페인별)', '');
  for (const id of TRACK_UNLOCKS) {
    const days = finals.map((f) => f.unlocks[id]);
    const got = days.filter((d): d is number => d !== undefined).sort((a, b) => a - b);
    const median = got.length * 2 >= finals.length ? got[Math.ceil(finals.length / 2) - 1] : undefined;
    rows.push(`- ${id}: ${days.map((d) => d ?? '-').join(' ')} (해금 ${got.length}/${finals.length}, 중앙값 ${median ?? '-'}일, 마지막 날짜 ${finals.map((f) => f.day).join(' ')})`);
  }
  // 한 달의 속도 (결정 118): 작전 몇 번 사이에 공사와 연구가 몇 개 끝나는가
  rows.push('', `## 한 달의 속도 (건설 정책 ${BUILD_POLICY})`, '', '| 달 | 작전 | 끝난 시설 | 끝난 굴착 | 끝난 연구 | 스토리 | 남은 자금 | 공사 없는 날 | 연구 없는 날 | 서두름 | 과학자 | 하루 연구량 |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  DAY_SNAPS.forEach((d, i) => {
    const at = (day: number): Snapshot[] => all.map((a) => a.find((x) => x.label === `${day}일`)).filter((x): x is Snapshot => !!x);
    const now = at(d);
    const prev = i > 0 ? at(DAY_SNAPS[i - 1]) : [];
    if (now.length === 0) return;
    const mean = (xs: Snapshot[], f: (x: Snapshot) => number): number => (xs.length ? xs.reduce((a, x) => a + f(x), 0) / xs.length : 0);
    // 첫 달은 시작할 때 있던 칸을 뺀다
    const start = newCampaign(SEED0).base.cells;
    const base = { built: start.filter((x) => x.facility).length, dug: start.filter((x) => x.excavated).length };
    const diff = (f: (x: Snapshot) => number, first = 0): string => (mean(now, f) - (prev.length ? mean(prev, f) : first)).toFixed(1);
    rows.push(`| ~${d}일 | ${diff((x) => x.missions)} | ${diff((x) => x.pace.built, base.built)} | ${diff((x) => x.pace.dug, base.dug)} | ${diff((x) => x.pace.researched)} | ${mean(now, (x) => x.story).toFixed(1)}장 | ${mean(now, (x) => x.have.sample).toFixed(0)} | ${diff((x) => x.pace.idleBuild)} | ${diff((x) => x.pace.idleLab)} | ${diff((x) => x.pace.rushed)} | ${mean(now, (x) => x.pace.scientists).toFixed(1)} | ${mean(now, (x) => x.pace.rate).toFixed(0)} |`);
  });
  for (const label of [...SNAP_AT.map((n) => `작전 ${n}`), ...DAY_SNAPS.map((d) => `${d}일`)]) {
    const snaps = all.map((a) => a.find((x) => x.label === label)).filter((x): x is Snapshot => !!x);
    if (snaps.length === 0) continue;
    const n = snaps.length;
    rows.push('', `## ${label} (${n}개 캠페인 평균)`, '');
    rows.push(`- 날짜 ${(snaps.reduce((a, x) => a + x.day, 0) / n).toFixed(1)}일, 작전 ${(snaps.reduce((a, x) => a + x.missions, 0) / n).toFixed(1)}회, 스토리 ${(snaps.reduce((a, x) => a + x.story, 0) / n).toFixed(1)}`);
    rows.push(`- 보유: ${bagText(avgBag(snaps.map((x) => x.have), n))}`);
    rows.push(`- 외계 진척 단계 ${(snaps.reduce((a, x) => a + x.stage, 0) / n).toFixed(1)}, 마지막 작전 위협도(RunLaunch.threat) 평균 ${(snaps.reduce((a, x) => a + x.threat, 0) / n).toFixed(2)} (${snaps.map((x) => x.threat).join(' ')}), 지역 공포 평균 ${(snaps.reduce((a, x) => a + x.panic, 0) / n).toFixed(2)}`);
    const avgRec = (pick: (x: Snapshot) => Record<string, number>): string => {
      const keys = [...new Set(snaps.flatMap((x) => Object.keys(pick(x))))].sort();
      return keys.map((k) => `${k} ${(snaps.reduce((a, x) => a + (pick(x)[k] ?? 0), 0) / n).toFixed(1)}`).join(', ');
    };
    rows.push(`- 마지막 출격 분대: 인원 평균 ${(snaps.reduce((a, x) => a + x.squadSize, 0) / n).toFixed(1)}, 평균 계급 ${(snaps.reduce((a, x) => a + x.squadRank, 0) / n).toFixed(2)} (${snaps.map((x) => x.squadRank.toFixed(1)).join(' ')}), 무기 단계별 인원 ${avgRec((x) => x.tiers)}`);
    if (SCENARIO === 'wound') rows.push(`- 명단 인원 평균 ${(snaps.reduce((a, x) => a + x.roster, 0) / n).toFixed(1)}, 전사 누계 평균 ${(snaps.reduce((a, x) => a + x.kia, 0) / n).toFixed(1)}`);
    rows.push(`- 지금까지 작전 종류별 횟수: ${avgRec((x) => x.kinds)} / 출처별: ${avgRec((x) => x.origins)}`);
    rows.push(`- 쓸 만한 장비(방어구·상위 총·조끼·조준경·확장 탄창)를 하나 이상 든 분대원: ${snaps.map((x) => x.upgraded).join(' ')} (장비 수 평균 ${(snaps.reduce((a, x) => a + x.gear, 0) / n).toFixed(1)})`);
    rows.push(`- 미대응으로 사라진 작전(평균): ${(snaps.reduce((a, x) => a + x.ignored, 0) / n).toFixed(1)}`);
    const keys = new Set<string>();
    for (const x of snaps) for (const k of [...Object.keys(x.ledger.income), ...Object.keys(x.ledger.spend)]) keys.add(k);
    rows.push('', '| 항목 | 수입(평균 누계) | 지출(평균 누계) |', '| --- | --- | --- |');
    for (const k of [...keys].sort()) {
      rows.push(`| ${k} | ${bagText(avgBag(snaps.map((x) => x.ledger.income[k] ?? {}), n))} | ${bagText(avgBag(snaps.map((x) => x.ledger.spend[k] ?? {}), n))} |`);
    }
    const br = new Map<string, number>();
    const bc = new Map<string, number>();
    for (const x of snaps) {
      for (const id of x.blockedResearch) br.set(id, (br.get(id) ?? 0) + 1);
      for (const id of x.blockedCraft) bc.set(id, (bc.get(id) ?? 0) + 1);
    }
    rows.push('', `- 재료 부족으로 막힌 연구(캠페인 수): ${[...br].map(([k, v]) => `${k} ${v}`).join(', ') || '없음'}`);
    rows.push(`- 자원 부족으로 못 산 장비(캠페인 수): ${[...bc].map(([k, v]) => `${k} ${v}`).join(', ') || '없음'}`);
    const bn = new Map<string, number>();
    for (const x of snaps) for (const id of x.blockedNow) bn.set(id, (bn.get(id) ?? 0) + 1);
    rows.push(`- 그 시점에 재료가 모자라 시작할 수 없는 연구(캠페인 수): ${[...bn].map(([k, v]) => `${k} ${v}`).join(', ') || '없음'}`);
    rows.push(`- 다음 스토리 관문: ${snaps.map((x) => x.gateMissing).join(' / ')}`);
    rows.push(`- 결과: ${snaps.map((x) => x.outcomes).join(' / ')}`);
  }
  const out = rows.join('\n');
  console.log(out);
  if (process.env.OUT) writeFileSync(process.env.OUT, out);
  const first = storyLaunches.filter((x, i) => storyLaunches.findIndex((y) => y.seed === x.seed && y.chapter === x.chapter) === i);
  if (process.env.LAUNCHES) writeFileSync(process.env.LAUNCHES, first.map((x) => JSON.stringify(x)).join('\n') + '\n');
}, 120000);
