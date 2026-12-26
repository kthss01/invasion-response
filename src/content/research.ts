// 연구·훈련 시설 데이터 (분대 메타). 연구 설계: docs/design/05-research.md(개정 2, bb94fb2), 적 ID: docs/design/03-enemies.md 3.3,
// 시설·요격기 부품 ID: docs/design/04-strategy-layer.md, 훈련 시설: docs/design/02-squad-system.md 3.2.
// 명칭과 수치는 모두 [잠정]이며 원작 명칭을 쓰지 않는다.
//
// 연구 규칙 요약 (05 3절, 규칙 구현은 src/meta/research.ts):
// - 연구량(RP)으로 잰다. 일일 연구량 = (과학자 + 앞의 10명까지 한 번 더) × (1 + 0.2 × 연구동 + 0.1 × 맞닿은 연구동 쌍)
// - 필요 연구량 = 기본 RP × 0.5^(맞는 크레딧 수) × 다른 연구 보정, 하한 기본의 25%
// - 진행 중 연구는 0~1개, 바꿔도 진행도 유지, 예약 대기열 3칸, 하루에 하나만 끝난다
// - 시작할 때 재료를 한 번만 낸다 (전환 후 다시 시작해도 다시 내지 않는다)
import type {
  CreditCategory,
  MaterialId,
  RankIndex,
  ResearchId,
  ResearchKind,
  ResearchStaffing,
  ResourceBag,
  UnlockId,
} from '../squad/contract';
import type { Cost } from './items';

// ─── 연구 속도·시간 ─────────────────────────────────────

/**
 * 일일 연구량 공식 상수 (05 3.2, 원작 수치 [2차]: 연구동 +20%, 인접 +10%, 합산).
 * 과학자 한 명이 하루에 1씩 쌓고, 처음 leadScientists 명은 leadBonus 만큼 더 쌓는다. 결정 118 [잠정]: 초반 연구는 절반으로 줄고 후반은 3분의 2쯤이 된다.
 * 필요 연구량(baseRp)은 그대로라 진행 중인 연구도 바로 빨라진다
 */
export const RESEARCH_RATE = { leadScientists: 10, leadBonus: 1, perLab: 0.2, perAdjacentPair: 0.1 } as const;

/** 크레딧 하나당 필요 연구량 배율과 하한 (하한은 [제안]) */
export const RESEARCH_CREDIT = { factor: 0.5, floor: 0.25 } as const;

/** 예약 대기열 칸 수 [제안] */
export const RESEARCH_QUEUE_MAX = 3;

/** 옛 과도기 규칙: 작전 1회 = 3일 (05 3.3). 지금은 저장 형식 3 이전 데이터를 옮길 때만 쓴다 */
export const DAYS_PER_MISSION = 3;

/**
 * 지상 작전 1회가 쓰는 캠페인 시간(시간 단위) [잠정]. 수송기 왕복·작전·귀환을 한데 친 값이다(04 3.6 수송기 12시간 정비는 따로 두지 않는다).
 * 결정 51의 5: 예전 "작전 1회 = 3일"은 48시간 추락지를 작전 한 번에 지워 버렸다.
 */
export const MISSION_HOURS = 12;

/** 새 캠페인의 첫 시각 (그날 8시) */
export const CAMPAIGN_START_HOUR = 8;

/** 새 캠페인 연구 인력 (04: 시작 과학자 5, 연구동 0). 전략층이 들어오면 거기서 관리한다 */
export const STARTING_STAFFING: Readonly<ResearchStaffing> = { scientists: 5, labs: 0, labAdjacency: 0 };

/** 비행체 부품 키 (craft:<partId>, 04 2.4). 공중전 격추 → 추락지에서 얻는다 */
export const UFO_PARTS = ['ufo-power', 'ufo-nav'] as const;

/** 재료 키가 비행체 부품(craft:ufo-power 등)인가. 제작법 해금 키 craft:<itemId> 와는 다른 키 공간이다 (05 4.5) */
export function isUfoPartKey(key: string): boolean {
  return (UFO_PARTS as readonly string[]).some((p) => key === `craft:${p}`);
}

// ─── 폭발 처치 (사용자 결정 20) ────────────────────────────

/**
 * 폭발 처치 시 잃는 드롭 비율 (재료 키 → 0~1). 사용자 확정 결정 20: 원작대로 무기 파편만 파괴, 유해와 다른 자원은 남는다.
 */
export const EXPLOSIVE_KILL_LOSS: Readonly<Partial<Record<MaterialId | 'fragment' | 'rare', number>>> = { fragment: 1 };

/** 개량 공방 "정밀 회수 기법"(foundry:salvage)을 마치면 폭발 처치 손실에 곱하는 값 (05 5.2: 100% → 50%) */
export const SALVAGE_LOSS_FACTOR = 0.5;

/**
 * 폭발로 처치한 적이 이 재료를 떨어뜨릴 때 곱할 배율 (1 = 그대로, 0 = 드롭 없음). 시뮬레이션이 드롭 판정에 쓴다.
 * 유해(종류마다 1구)는 메타가 killsByEnemy 로 따로 주므로 폭발과 무관하다.
 */
export function explosiveDropMultiplier(material: string, options: { salvage?: boolean } = {}): number {
  const loss = EXPLOSIVE_KILL_LOSS[material as keyof typeof EXPLOSIVE_KILL_LOSS] ?? 0;
  return 1 - loss * (options.salvage ? SALVAGE_LOSS_FACTOR : 1);
}

/** 격리 수용실 하나에 둘 수 있는 포로 수 [잠정]. 넘치는 포로는 유해로 바뀐다 (05 4.2) */
export const CONTAINMENT_CAPACITY = 2;

// ─── 적별 해부·심문 (05 4.1·4.2, 적 ID 는 03 3.3) ──────────────

export interface EnemyResearchDef {
  /** 적 설계의 안정 ID */
  id: string;
  /** 표시명 [잠정] (03 문서) */
  name: string;
  /** 생포 가능 (03 3.3 capturable) */
  capturable: boolean;
  /** 무장. 생포하면 노획 무기 weapon:<id> 도 들어온다 */
  armed: boolean;
  /** 해부 (없으면 유해가 남지 않는 적: 숙주·근원체) */
  autopsy?: { rp: number; unlocks: UnlockId[]; name?: string };
  /** 심문 (생포 가능한 적만) */
  interrogation?: { rp: number; credit: CreditCategory; unlocks: UnlockId[] };
  /** 생포하면 바로 받는 장비 재고 (05 7.2: 강습체 → 투척탄 2개) */
  captureBonusItems?: Readonly<Record<string, number>>;
}

export const ENEMY_RESEARCH: readonly EnemyResearchDef[] = [
  // 표시명 "외계 생체 기초": 격리 수용실을 열고 제압 충격기 연구의 선행이 된다 (G2 조건)
  { id: 'chaser', name: '잿빛 척후체', capturable: false, armed: false, autopsy: { rp: 20, name: '외계 생체 기초', unlocks: ['facility:containment'] } },
  { id: 'runner', name: '추진 척후체', capturable: false, armed: false, autopsy: { rp: 20, unlocks: ['craft:reflex_stim'] } },
  { id: 'brute', name: '갑주 돌격체', capturable: false, armed: false, autopsy: { rp: 25, unlocks: ['craft:carapace_plate'] } },
  { id: 'invasion_leader', name: '선봉 돌파체', capturable: false, armed: false, autopsy: { rp: 30, unlocks: ['part:mod-track'] } },
  {
    id: 'spitter', name: '잿빛 사수', capturable: true, armed: true,
    autopsy: { rp: 25, unlocks: ['foundry:acid-coating', 'part:mod-dodge'] },
    interrogation: { rp: 30, credit: 'armor', unlocks: [] },
  },
  {
    id: 'warden', name: '지휘 개체', capturable: true, armed: true,
    autopsy: { rp: 40, unlocks: ['foundry:command-link'] },
    // G3: 챕터 4 공포의 밤
    interrogation: { rp: 40, credit: 'laser', unlocks: ['chapter:ch4-night-of-fear'] },
  },
  {
    id: 'linker', name: '연결체', capturable: true, armed: false,
    autopsy: { rp: 25, unlocks: ['part:mod-aim'] },
    interrogation: { rp: 30, credit: 'bio', unlocks: [] },
  },
  {
    id: 'trooper', name: '강습체', capturable: true, armed: true,
    autopsy: { rp: 35, unlocks: ['craft:alien_grenade', 'foundry:mag-feed'] },
    interrogation: { rp: 40, credit: 'armor', unlocks: [] },
    captureBonusItems: { alien_grenade: 2 },
  },
  {
    id: 'elite_trooper', name: '정예 강습체', capturable: true, armed: true,
    autopsy: { rp: 50, unlocks: ['foundry:heavy-barrel'] },
    interrogation: { rp: 60, credit: 'pulse', unlocks: [] },
  },
  {
    id: 'glider', name: '강하체', capturable: true, armed: true,
    autopsy: { rp: 30, unlocks: ['craft:thrust_pack', 'part:mod-thruster'] },
    interrogation: { rp: 35, credit: 'aero', unlocks: [] },
  },
  {
    id: 'heavy_glider', name: '중강하체', capturable: true, armed: true,
    autopsy: { rp: 45, unlocks: [] },
    interrogation: { rp: 50, credit: 'aero', unlocks: [] },
  },
  {
    id: 'mimic', name: '의태체', capturable: true, armed: false,
    autopsy: { rp: 35, unlocks: ['foundry:medkit-plus', 'craft:mimic_sensor'] },
    interrogation: { rp: 40, credit: 'bio', unlocks: [] },
  },
  { id: 'infector', name: '번식체', capturable: false, armed: false, autopsy: { rp: 35, unlocks: ['craft:toxin_liner', 'foundry:bleed-out'] } },
  { id: 'host', name: '숙주', capturable: false, armed: false },
  { id: 'brood_mother', name: '번식 모체', capturable: false, armed: false, autopsy: { rp: 50, unlocks: ['craft:brood_inhibitor'] } },
  { id: 'repair_drone', name: '보수 드론', capturable: false, armed: false, autopsy: { rp: 30, unlocks: ['craft:repair_drone', 'foundry:stun-plus'] } },
  { id: 'unfolder', name: '전개 포대', capturable: false, armed: true, autopsy: { rp: 45, unlocks: ['foundry:rocket-plus', 'craft:deploy_plate'] } },
  {
    id: 'breaker', name: '돌파체', capturable: true, armed: false,
    autopsy: { rp: 45, unlocks: ['craft:impact_plate', 'craft:combat_stim'] },
    interrogation: { rp: 50, credit: 'armor', unlocks: [] },
  },
  { id: 'walker', name: '중보행 포대', capturable: false, armed: true, autopsy: { rp: 60, unlocks: ['foundry:construction'] } },
  { id: 'grappler', name: '포박체', capturable: false, armed: false, autopsy: { rp: 50, unlocks: ['craft:rebreather', 'craft:stealth_smoke'] } },
  {
    id: 'controller', name: '통제체', capturable: true, armed: true,
    autopsy: { rp: 60, unlocks: [] },
    interrogation: { rp: 60, credit: 'pulse', unlocks: [] },
  },
  {
    id: 'nest_controller', name: '둥지 통제체', capturable: true, armed: true,
    autopsy: { rp: 70, unlocks: ['foundry:command-link-2'] },
    interrogation: { rp: 70, credit: 'pulse', unlocks: [] },
  },
  {
    id: 'overseer', name: '주재체', capturable: true, armed: false,
    autopsy: { rp: 80, unlocks: ['craft:psi_guard'] },
    interrogation: { rp: 80, credit: 'all', unlocks: [] },
  },
  { id: 'origin', name: '근원체', capturable: false, armed: false },
];

export function findEnemyResearch(enemyId: string): EnemyResearchDef | undefined {
  return ENEMY_RESEARCH.find((e) => e.id === enemyId);
}

/**
 * 연구 재료 창고(campaign.stores)에 둘 수 있는 키인가: fragment, rare, gel(공생 겔), craft:ufo-*, artifact:*,
 * 해부가 있는 적의 specimen:*, 생포 가능한 적의 captive:*, 무장한 적의 weapon:*
 */
export function isStoreKey(key: string): boolean {
  if (key === 'fragment' || key === 'rare' || key === 'gel' || isUfoPartKey(key)) return true;
  const [prefix, id] = key.split(':', 2);
  if (!id) return false;
  if (prefix === 'artifact') return true;
  const e = findEnemyResearch(id);
  if (!e) return false;
  if (prefix === 'specimen') return e.autopsy !== undefined;
  if (prefix === 'captive') return e.capturable;
  if (prefix === 'weapon') return e.armed;
  return false;
}

// ─── 연구 정의 ──────────────────────────────────────────

export interface ResearchDef {
  id: ResearchId;
  name: string; // [잠정]
  kind: ResearchKind;
  description: string;
  /** 모두 끝나야 착수 가능 */
  prereqs: readonly ResearchId[];
  /** 묶음마다 하나 이상 끝나야 한다 (예: 정신 차폐는 연결체 또는 통제체 해부) */
  prereqsAny?: readonly (readonly ResearchId[])[];
  /** 시작할 때 한 번 내는 재료. `weapon:*` 처럼 `:*` 로 끝나는 키는 그 종류 아무거나 (키 이름순으로 고른다) */
  cost: ResourceBag;
  /** 기본 연구량 (시작 속도 5 RP/일 기준) */
  baseRp: number;
  creditTags: readonly CreditCategory[];
  /** 다른 연구를 끝냈으면 필요 연구량을 ratio 만큼 줄인다 (곱으로 겹친다) */
  rpDiscounts?: readonly { by: ResearchId; ratio: number }[];
  /**
   * 완료 효과 (05 4.5): tier:*, craft:<제작법>, foundry:*, facility:<FacilityId>, part:<04 부품>, codex:<enemyId>, chapter:<chapterId>.
   * 시설은 그 시설을 unlocks 에 둔 연구를 모두 끝내야 열린다 (결정 발전실 = 동력 장치 분석 + 공명 결정 분석).
   */
  unlocks: readonly UnlockId[];
  /** 심문 완료 시 얻는 크레딧 */
  grantsCredit?: CreditCategory;
  /** 이 재료를 가지고 있거나 이미 착수·완료한 경우에만 목록에 보인다 (해부: 유해, 심문: 포로, 스토리: 노획물) */
  visibleWhen?: { has: ResourceBag };
  /** 이 시설이 있어야 착수 가능 (심문: 격리 수용실) */
  requiresFacility?: string;
  /** 완료 보고서 2~3줄 (05 8.2, 자체 작성) */
  report: readonly string[];
}

/** 기술·장비·스토리 연구 (05 6.2) [잠정] */
const STATIC_RESEARCH: readonly ResearchDef[] = [
  {
    id: 'story:signal-analysis', name: '침공 신호 분석', kind: 'story', description: '첫 신호 작전에서 회수한 에너지 시료로 침공 신호를 분석한다',
    prereqs: [], cost: { 'artifact:energy-sample': 1 }, baseRp: 20, creditTags: [], unlocks: ['chapter:ch2-crash-site'],
    visibleWhen: { has: { 'artifact:energy-sample': 1 } },
    report: ['신호는 무작위 잡음이 아니다. 일정한 주기로 좌표를 되풀이한다.', '그 좌표로 무언가가 내려오고 있다. 요격하면 떨어진 자리를 뒤질 수 있다.'],
  },
  {
    id: 'equipment:stun-device', name: '제압 충격기', kind: 'equipment', description: '외계체를 산 채로 제압하는 소형 장비',
    prereqs: ['autopsy:chaser'], cost: { alloy: 5 }, baseRp: 25, creditTags: [], unlocks: ['craft:stun_device', 'foundry:stun-plus'],
    report: ['신경 말단에 맞춘 전기 충격으로 외계체를 몇 초간 굳힐 수 있다.', '굳은 개체를 업어 오면 심문할 수 있다.'],
  },
  {
    id: 'analysis:fragments', name: '무기 파편 분석', kind: 'analysis', description: '외계 무기 파편의 집광 구조',
    prereqs: [], cost: { fragment: 10 }, baseRp: 25, creditTags: ['laser'],
    unlocks: ['foundry:scope-plus', 'foundry:salvage', 'foundry:autocannon', 'gun:auto-shotgun', 'gun:dmr'],
    report: ['파편 속에 빛을 모으는 소자가 들어 있다. 우리 공정으로도 다룰 수 있다.'],
  },
  {
    id: 'analysis:alloy', name: '외계 합금 분석', kind: 'analysis', description: '가볍고 단단한 외계 합금의 가공법',
    prereqs: [], cost: { alloy: 5 }, baseRp: 25, creditTags: ['armor'],
    unlocks: ['craft:armor_reinforced', 'part:mod-plating', 'foundry:air-repair', 'gun:lmg'],
    report: ['합금은 충격을 넓게 흩어 버린다. 방호복에 덧대기 좋다.'],
  },
  {
    id: 'story:wreck-analysis', name: '추락선 잔해 분석', kind: 'story', description: '추락선 핵심 잔해에서 지휘 신호의 출처를 찾는다',
    prereqs: ['analysis:alloy'], cost: { 'artifact:crash-core': 1 }, baseRp: 40, creditTags: [],
    rpDiscounts: [{ by: 'autopsy:invasion_leader', ratio: 0.2 }], unlocks: ['chapter:ch3-hunt'],
    visibleWhen: { has: { 'artifact:crash-core': 1 } },
    report: ['잔해의 수신기는 한 개체의 신호에만 반응했다. 그 개체를 산 채로 잡아야 한다.', '잡아 둘 격리 수용실과 제압 장비가 필요하다.'],
  },
  {
    id: 'tier:laser', name: '레이저 무기', kind: 'analysis', description: '네 병과 무기의 2단계와 요격기 레이저 포·대형 대함 미사일',
    prereqs: ['analysis:fragments', 'analysis:alloy'], cost: { fragment: 10, alloy: 5 }, baseRp: 60, creditTags: ['laser'],
    unlocks: ['tier:laser', 'craft:weapon_laser', 'part:air-laser', 'part:air-missile-heavy', 'foundry:extended-mag'],
    report: ['파편 속 집광 소자를 우리 총열에 맞췄다. 탄약 대신 전지를 쓰고, 탄이 빛에 가까운 속도로 날아간다.'],
  },
  {
    id: 'armor:alloy', name: '외계 합금 장갑', kind: 'analysis', description: '외계 합금 장갑 제작',
    prereqs: ['analysis:alloy', 'autopsy:brute'], cost: { alloy: 20 }, baseRp: 50, creditTags: ['armor'], unlocks: ['craft:armor_alloy'],
    report: ['갑주 돌격체의 장갑 구조를 본떠 합금판을 겹쳤다. 무겁지만 버틴다.'],
  },
  {
    id: 'analysis:core', name: '핵심 부품 분석', kind: 'analysis', description: '외계 동력 핵심 부품의 원리',
    prereqs: ['analysis:alloy'], cost: { core: 1 }, baseRp: 50, creditTags: ['pulse'], unlocks: [],
    report: ['부품은 작은 공간에 큰 에너지를 가둬 둔다. 무기에 쓰려면 출력을 다스릴 방법이 더 필요하다.'],
  },
  {
    id: 'analysis:craft', name: '비행체 기술 분석', kind: 'analysis', description: '외계 비행체 항법 장치 분석',
    prereqs: ['analysis:alloy'], cost: { 'craft:ufo-nav': 1 }, baseRp: 60, creditTags: ['aero'],
    unlocks: ['part:interceptor-adv', 'facility:uplink-large', 'foundry:fire-control', 'foundry:interceptor-guns'],
    report: ['외계 비행체는 날개 없이 뜬다. 그 원리의 일부를 요격기와 관제소에 옮길 수 있다.'],
  },
  {
    id: 'analysis:ufo-power', name: '동력 장치 분석', kind: 'analysis', description: '외계 비행체 동력 장치 분석',
    prereqs: ['analysis:core'], cost: { 'craft:ufo-power': 1 }, baseRp: 50, creditTags: ['aero'], unlocks: ['facility:power-crystal'],
    report: ['동력 장치는 결정 하나로 비행체 전체를 띄운다. 결정을 다룰 수 있으면 우리 발전실에도 쓸 수 있다.'],
  },
  {
    id: 'analysis:rare', name: '공명 결정 분석', kind: 'analysis', description: '공명 결정의 성질',
    prereqs: ['analysis:core'], cost: { rare: 5 }, baseRp: 50, creditTags: ['pulse'], unlocks: ['facility:power-crystal'],
    report: ['결정은 핵심 부품의 출력을 일정하게 붙잡아 둔다. 빠진 조각이 맞춰졌다.'],
  },
  {
    // 강화 병사 (09 3절): 통을 하나라도 확보하면 보인다
    id: 'analysis:gel', name: '공생 겔 분석', kind: 'analysis', description: '외계체의 몸과 기계를 잇는 겔을 사람 몸에 쓰는 방법',
    prereqs: ['autopsy:chaser'], cost: { gel: 5 }, baseRp: 40, creditTags: ['bio'], unlocks: ['facility:gene-lab'],
    visibleWhen: { has: { gel: 1 } },
    report: ['겔은 살과 금속을 가리지 않고 붙어 서로를 제 몸으로 여기게 만든다.', '유전자 연구실을 지으면 대원의 몸 한 부위씩 바꿀 수 있다. 부위마다 맞는 외계체 해부가 먼저다.'],
  },
  {
    id: 'analysis:mech-frame', name: '기갑 골격', kind: 'analysis', description: '겔로 사람과 이어지는 전투용 기갑 골격',
    prereqs: ['analysis:gel', 'armor:alloy'], cost: { gel: 10, alloy: 20 }, baseRp: 70, creditTags: ['armor'], unlocks: ['facility:mech-lab'],
    report: ['합금 골격에 겔을 채우자 조종하는 사람의 움직임을 그대로 따라왔다.', '기갑 연구실을 지으면 대원을 기갑병으로 개조할 수 있다. 한 번 바꾸면 되돌릴 수 없다.'],
  },
  {
    // 강화 병사 (09 6절) [잠정]: 정신 연결을 쓰는 적을 해부하면 열린다. 마지막 작전에 꼭 필요하지는 않다
    id: 'analysis:psi', name: '감응 신호 분석', kind: 'analysis', description: '외계체가 서로의 정신을 잇는 신호를 사람이 쓰는 방법',
    prereqs: ['analysis:rare'], prereqsAny: [['autopsy:linker', 'autopsy:controller']], cost: { rare: 3, core: 1 }, baseRp: 80, creditTags: ['bio'], unlocks: ['facility:psi-lab'],
    report: ['공명 결정 곁에서 몇몇 대원이 같은 소리를 들었다고 한다. 녹음에는 아무것도 없었다.', '감응 시험실을 지으면 누구에게 그 재능이 있는지 알아낼 수 있다. 의지가 강한 대원일수록 가능성이 높다.'],
  },
  {
    id: 'story:signal-decode', name: '외계 통신 해독', kind: 'story', description: '공포의 밤에서 회수한 외계 통신 장치를 해독한다',
    prereqs: ['interrogate:warden'], cost: { 'artifact:comm-device': 1 }, baseRp: 60, creditTags: [],
    unlocks: ['facility:signal-decoder', 'chapter:ch5-backtrace'],
    visibleWhen: { has: { 'artifact:comm-device': 1 } },
    report: ['통신 장치의 주파수를 따라가면 지상 거점이 나온다.', '통신 해독실을 지으면 다음 송신을 추적할 수 있다.'],
  },
  {
    id: 'equipment:personal-shield', name: '개인 보호막', kind: 'equipment', description: '첫 피격을 막는 소형 장비',
    prereqs: ['autopsy:warden', 'analysis:core'], cost: { core: 1 }, baseRp: 50, creditTags: ['armor'], unlocks: ['craft:personal_shield'],
    report: ['지휘 개체를 감싸던 막을 작게 줄였다. 한 번 막고 나면 다시 차오를 때까지 시간이 걸린다.'],
  },
  {
    id: 'analysis:captured-weapon', name: '노획 무기 분석', kind: 'analysis', description: '생포 개체에게서 얻은 온전한 외계 무기',
    prereqs: ['tier:laser'], cost: { 'weapon:*': 1 }, baseRp: 70, creditTags: ['pulse'], unlocks: [],
    report: ['생포 개체의 무기는 주인이 살아 있는 동안에만 작동을 멈추지 않는다. 자폭 회로를 우회하는 데 성공했다.', '남은 것은 같은 출력을 낼 에너지원이다.'],
  },
  {
    id: 'tier:pulse', name: '펄스 무기', kind: 'analysis', description: '네 병과 무기의 3단계와 요격기 펄스 포',
    prereqs: ['analysis:captured-weapon', 'analysis:core', 'analysis:rare'], cost: { fragment: 30, rare: 10 }, baseRp: 120,
    creditTags: ['pulse'], unlocks: ['tier:pulse', 'craft:weapon_pulse', 'part:air-pulse'],
    report: ['노획 무기의 구조에 공명 결정을 물렸다. 우리 손으로 같은 탄을 쏠 수 있다.'],
  },
  {
    id: 'analysis:disruptor', name: '전자 교란 분석', kind: 'analysis', description: '외계 비행체를 부수지 않고 떨어뜨리는 무장',
    prereqs: ['autopsy:warden', 'tier:pulse'], cost: { core: 1, fragment: 10 }, baseRp: 60, creditTags: ['pulse'], unlocks: ['part:air-disruptor'],
    report: ['지휘 개체의 신경 신호를 흉내 내 비행체의 제어를 끊는다. 떨어진 비행체는 거의 온전하다.'],
  },
  {
    id: 'equipment:mind-shield', name: '정신 차폐 장치', kind: 'equipment', description: '정신 교란에 버티는 소형 장비',
    prereqs: [], prereqsAny: [['autopsy:linker', 'autopsy:controller']], cost: { core: 1, rare: 5 }, baseRp: 60, creditTags: ['bio'],
    unlocks: ['craft:mind_shield'],
    report: ['연결 신호가 지나가는 주파수를 찾았다. 그 대역만 막으면 머릿속 목소리가 흐려진다.'],
  },
  {
    // 05 결정 필요 3(방어구 4단계 여부) 대기. 데이터로만 둔다
    id: 'armor:top', name: '최상위 방어구', kind: 'analysis', description: '외계 합금 장갑 다음 단계 (명칭 미정)',
    prereqs: ['armor:alloy', 'analysis:rare'], prereqsAny: [['autopsy:walker', 'autopsy:elite_trooper']],
    cost: { alloy: 40, rare: 10 }, baseRp: 120, creditTags: ['armor'], unlocks: ['craft:armor_top'],
    report: ['결정으로 합금판 사이에 힘의 막을 걸었다. 같은 무게로 두 배를 버틴다.'],
  },
  {
    id: 'story:nest-key', name: '거점 핵 분석', kind: 'story', description: '역추적 작전에서 회수한 거점 핵으로 둥지 진입 방법을 찾는다',
    prereqs: ['story:signal-decode'], cost: { 'artifact:nest-core': 1 }, baseRp: 80, creditTags: [],
    unlocks: ['craft:nest-key', 'chapter:ch6-nest'],
    visibleWhen: { has: { 'artifact:nest-core': 1 } },
    report: ['거점 핵은 문을 여는 열쇠의 반쪽이다. 나머지는 우리가 만들 수 있다.', '정비 본부에서 진입 열쇠를 만들면 둥지로 들어갈 수 있다.'],
  },
  {
    id: 'analysis:lance', name: '융합 창', kind: 'analysis', description: '상위 요격기 전용 무장',
    prereqs: ['story:nest-key', 'analysis:craft'], cost: { rare: 10, core: 2 }, baseRp: 100, creditTags: ['aero'], unlocks: ['part:air-lance'],
    report: ['거점 핵의 에너지 흐름을 한 줄기로 묶었다. 상위 요격기만 그 반동을 버틴다.'],
  },
  {
    id: 'story:source-coordinates', name: '근원 좌표 계산', kind: 'story', description: '둥지 통제 장치로 침공의 근원 좌표를 계산한다',
    prereqs: ['story:nest-key'], cost: { 'artifact:nest-device': 1 }, baseRp: 120, creditTags: [],
    rpDiscounts: [
      { by: 'autopsy:nest_controller', ratio: 0.2 },
      { by: 'interrogate:controller', ratio: 0.2 },
      { by: 'interrogate:nest_controller', ratio: 0.2 },
    ],
    unlocks: ['facility:gate-chamber', 'chapter:ch7-source'],
    visibleWhen: { has: { 'artifact:nest-device': 1 } },
    report: ['좌표가 나왔다. 그곳으로 가는 문을 열 진입 관문실이 필요하다.', '관문실을 가동하면 되돌아올 수 없다. 근원과 이어질 대원 한 명을 정해야 한다.'],
  },
];

function autopsyDefs(): ResearchDef[] {
  return ENEMY_RESEARCH.flatMap((e): ResearchDef[] => {
    if (!e.autopsy) return [];
    const key = `specimen:${e.id}` as const;
    return [{
      id: `autopsy:${e.id}`,
      name: e.autopsy.name ? `${e.autopsy.name} (${e.name} 해부)` : `${e.name} 해부`,
      kind: 'autopsy',
      description: `${e.name} 유해를 해부해 외계체 기록과 대응 장비를 연다`,
      prereqs: [],
      cost: { [key]: 1 },
      baseRp: e.autopsy.rp,
      creditTags: ['bio'],
      unlocks: [`codex:${e.id}`, ...e.autopsy.unlocks],
      visibleWhen: { has: { [key]: 1 } },
      report: [`${e.name}의 구조와 행동을 외계체 기록에 남겼다.`],
    }];
  });
}

function interrogationDefs(): ResearchDef[] {
  return ENEMY_RESEARCH.flatMap((e): ResearchDef[] => {
    if (!e.capturable || !e.interrogation) return [];
    const key = `captive:${e.id}` as const;
    return [{
      id: `interrogate:${e.id}`,
      name: `${e.name} 심문`,
      kind: 'interrogation',
      description: `생포한 ${e.name}에게서 정보를 끌어낸다 (포로는 소모된다)`,
      prereqs: [],
      cost: { [key]: 1 },
      baseRp: e.interrogation.rp,
      creditTags: [],
      unlocks: e.interrogation.unlocks,
      grantsCredit: e.interrogation.credit,
      visibleWhen: { has: { [key]: 1 } },
      requiresFacility: 'containment',
      report: [`${e.name} 심문을 마쳤다. 관련 연구를 앞당길 단서(연구 크레딧)를 얻었다.`],
    }];
  });
}

/** 전체 연구 (기술·장비·스토리 + 적별 해부·심문 자동 생성) */
export const RESEARCH: readonly ResearchDef[] = [...STATIC_RESEARCH, ...autopsyDefs(), ...interrogationDefs()];

export function findResearch(id: string): ResearchDef | undefined {
  return RESEARCH.find((r) => r.id === id);
}

// ─── 훈련 시설 ──────────────────────────────────────────

export interface SquadSizeUpgradeDef {
  /** 업그레이드 후 분대 크기 */
  size: 5 | 6;
  name: string; // [잠정]
  cost: Cost;
  /** 명단에 이 계급 이상의 대원이 한 명 이상 있어야 한다 */
  minRank: RankIndex;
}

/** 장교 훈련 시설: 분대 확장 I(5명, 소위 이상 보유), II(6명, 대위 이상 보유). 비용 = 자원 + 장교 조건 [잠정] (설계 3.2) */
export const SQUAD_SIZE_UPGRADES: readonly SquadSizeUpgradeDef[] = [
  { size: 5, name: '분대 확장 I', cost: { sample: 60, alloy: 15 }, minRank: 4 },
  { size: 6, name: '분대 확장 II', cost: { sample: 100, alloy: 40, core: 2 }, minRank: 6 },
];

/** 장교 훈련 과제 효과 (메타 규칙이 적용한다) */
export interface TrainingEffect {
  /** 새 신병이 일병(병과 배정 완료)으로 입대한다 */
  recruitRank1?: boolean;
  /** 부상 기간(작전 수) 감소. 최소 1은 남는다 */
  woundReduction?: number;
  /** 작전당 처치 경험치 상한 가산 */
  killXpCapBonus?: number;
  /** 쓰러짐 출혈 시간 가산(초). 런에 RunLaunch.campaignMods.bleedOutBonusSec 로 넘긴다 */
  bleedOutBonusSec?: number;
  /** 진급할 때마다 의지 추가 상승 (육성 설계 07 7절) */
  willGrowthBonus?: number;
  /** 능력 재훈련을 연다: 대원마다 비용을 내고 2~7계급 선택을 비워 다시 고른다 (결정 54, 07 11절 4) */
  abilityRetrain?: boolean;
}

export interface TrainingProjectDef {
  id: string;
  name: string; // [잠정] 자체 명칭
  description: string;
  cost: Cost;
  /** 명단에 이 계급 이상의 장교가 한 명 이상 있어야 한다 */
  minRank: RankIndex;
  effect: TrainingEffect;
}

/**
 * 장교 훈련 시설의 그 밖의 과제 (설계 3.2: 신병이 일병으로 입대, 부상 회복 단축, 출혈 시간 연장, 처치 경험치 증가) [잠정].
 * 한 번 이수하면 캠페인 끝까지 유지된다.
 */
export const TRAINING_PROJECTS: readonly TrainingProjectDef[] = [
  {
    id: 'training_field_rehab', name: '야전 재활 과정', description: '부상 회복 기간 1작전 단축 (최소 1)',
    cost: { sample: 60, alloy: 10 }, minRank: 4, effect: { woundReduction: 1 },
  },
  {
    id: 'training_veteran_intake', name: '선발 입대 과정', description: '새 신병이 일병 진급 대기로 입대 (바로 병과를 고른다)',
    cost: { sample: 80, alloy: 20 }, minRank: 4, effect: { recruitRank1: true },
  },
  {
    id: 'training_bleed_control', name: '지혈 숙달 과정', description: '쓰러진 대원의 출혈 시간 +10초',
    cost: { sample: 70, alloy: 15 }, minRank: 5, effect: { bleedOutBonusSec: 10 },
  },
  {
    id: 'training_after_action', name: '전투 사후 분석', description: '작전당 처치 경험치 상한 +10',
    cost: { sample: 70, alloy: 20, core: 1 }, minRank: 5, effect: { killXpCapBonus: 10 },
  },
  {
    id: 'training_iron_resolve', name: '의지 단련 과정', description: '진급할 때마다 의지 +2 추가',
    cost: { sample: 60, alloy: 10 }, minRank: 4, effect: { willGrowthBonus: 2 },
  },
  {
    // 결정 54 (07 11절 4): 과정을 이수하면 대원마다 비용(RETRAIN_COST_PER_CHOICE × 비울 선택 수)을 내고 재훈련한다
    id: 'training_retrain', name: '전술 재훈련 과정', description: '대원의 2~7계급 능력 선택을 비우고 다시 고를 수 있다 (대원마다 비용)',
    cost: { sample: 60, alloy: 15 }, minRank: 4, effect: { abilityRetrain: true },
  },
];

/** 능력 재훈련 비용: 비우는 선택 하나마다 [잠정]. 권역 훈련 할인(trainingCost)도 받는다 */
export const RETRAIN_COST_PER_CHOICE: Readonly<Record<'sample', number>> = { sample: 10 };

export function findTraining(id: string): TrainingProjectDef | undefined {
  return TRAINING_PROJECTS.find((t) => t.id === id);
}

/** 새 캠페인 시작 자원 [잠정] */
export const STARTING_MATERIALS: Readonly<Record<MaterialId, number>> = { sample: 60, alloy: 0, core: 0 };
