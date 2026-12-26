// 작전(챕터) 데이터. 출처: docs/research/story-arc-proposal-claude.md 4절 v0.3.
// 7챕터 구성과 스토리 방향은 사용자 확정(docs/decisions/2026-12-18-campaign-7-chapters.md)이지만,
// 챕터별 제목·목표·적·수치는 미확정이라 모두 [잠정]이다. UI 연결 전까지 프로덕션 화면에는 노출하지 않는다.
// 챕터 1은 현행 v0.1 규칙과 완전히 같아야 한다(덮어쓰기 없음 → 밸런스 객체를 그대로 사용).
import type { Balance, EnemyKind, LootMaterial, SpawnKind, SpawnSegment } from './balance';
import { hordeSchedule, type HordeDef } from './garrison';
import { validateBalance } from './validate';
import type { InteriorId } from './interiors';
import { CIVILIAN_HP } from './civilians';
import type { CovertMode } from './covertMissions';

/** 생존: 보스 처치 시 승리, 제한 시간 초과 시 패배 (현행 v0.1 규칙) */
export interface SurviveObjectiveDef {
  kind: 'survive';
}

/** 목표를 하다가 그 자리에서 확보하는 전리품 */
export interface ObjectiveLoot {
  key: LootMaterial;
  amount: number;
}

/** 회수: 맵에 흩어진 잔해를 모두(required 가 있으면 그만큼) 주운 뒤 후송 지점 반경 안에 들어가면 승리 */
export interface RecoverObjectiveDef {
  kind: 'recover';
  debrisCount: number; // 잔해 개수 (정수)
  /** 이만큼 모으면 수송기를 부른다 (정수, ≤ debrisCount). 없으면 전부. 남은 잔해는 떠날 때까지 더 주울 수 있다 */
  required?: number;
  /** required 를 넘겨 주운 잔해 하나마다 바로 확보하는 전리품 */
  extra?: ObjectiveLoot;
  /** 잔해를 전부 주우면 한 번 더 확보하는 전리품 */
  allBonus?: ObjectiveLoot;
  debrisDistMin: number; // 시작 지점(원점)으로부터 배치 거리 범위
  debrisDistMax: number;
  /** required 를 넘는 잔해(더 줍는 몫)만 따로 두는 배치 거리 [최소, 최대]. 없으면 나머지와 같은 거리에 섞인다 */
  extraDist?: readonly [number, number];
  /**
   * 비행체가 떨어진 자리(terrain/wreck.ts)를 따라 놓는 배치 (19 문서 12절). 없으면 출발점 둘레에 고르게 흩는다.
   * wreck = 선체 양옆·코앞과 파인 자국 뒤쪽, 수송기는 선체 앞. band = 조각이 날아온 띠를 따라 앞뒤로 (거리 범위는 그대로)
   */
  scatter?: 'wreck' | 'band';
  pickupRadius: number; // 플레이어 중심 ↔ 잔해 거리가 이 값 이하이면 획득
  extractionDistMin: number; // 후송 지점 배치 거리 범위
  extractionDistMax: number;
  extractionRadius: number; // 플레이어 중심 ↔ 후송 지점 거리가 이 값 이하이면 도착
  /** 수송기 도착 시각(초). 필요한 잔해를 다 모아도 이 시각 전에는 후송 지점이 열리지 않는다. 생략 시 0 */
  extractionOpenTime?: number;
}

/** 포획: 지정 엘리트 개체의 HP를 임계값 이하로 만들면 제압되고, 근처에 일정 시간 누적 머물면 승리 */
export interface CaptureObjectiveDef {
  kind: 'capture';
  spawnTime: number; // 엘리트 등장 시각(초)
  baseKind: EnemyKind; // 표시·기본 수치를 빌려 올 일반 적 종류 (렌더러 수정 없이 그리기 위함)
  hp: number;
  speed: number;
  contactDamage: number;
  radius: number;
  suppressHp: number; // HP가 이 값 이하가 되면 처치되지 않고 제압 상태가 된다
  holdRadius: number; // 플레이어 중심 ↔ 엘리트 중심 거리가 이 값 이하이면 확보 진행
  holdTime: number; // 누적 확보 시간(초). 반경을 벗어나도 초기화하지 않는다
  /** 보호막: HP 보다 먼저 피해를 흡수하고, regenDelay 초 동안 맞지 않으면 초당 regenRate 씩 회복한다 */
  shield?: { max: number; regenDelay: number; regenRate: number };
  /** 호위 소환: interval 초마다 주변에 kind 를 count 마리 부른다(일반 적 상한을 지킨다). 제압되면 멈춘다 */
  summon?: { interval: number; count: number; kind: EnemyKind };
}

/**
 * 구조 (챕터 4, 03 4.1): 흩어진 시민에게 대원이 다가가면 분대를 따라온다. 따라오는 시민이 required 명 이상이고
 * (보스가 있으면) 보스를 처치하면 수송기가 온다. 수송기가 떠날 때 따라오는 시민이 required 명 미만이면 실패다.
 * 시민은 적에 닿으면 다친다. 살아 있는 시민이 required 명 아래로 줄면 구조가 불가능해 자동 철수한다.
 */
export interface RescueObjectiveDef {
  kind: 'rescue';
  civilians: number; // 시민 수 (정수)
  required: number; // 구조해야 하는 최소 인원 (정수, ≤ civilians)
  distMin: number; // 시작 지점(원점)으로부터 배치 거리 범위
  distMax: number;
  findRadius: number; // 활동 대원 ↔ 시민 거리가 이 값 이하이면 따라오기 시작
  hp: number; // 시민 체력 칸 (맞을 때마다 한 칸, content/civilians.ts)
  /** 숨은 시민을 꺼내는 데 필요한 누적 시간(초). 대원이 findRadius 안에 머물러야 쌓인다. 없으면 닿는 순간 따라온다 */
  freeTime?: number;
  /**
   * 수송기 탑승 판정 (일반 구조 작전, 결정 50). true 면 수송기에 실제로 탄 시민만 구조로 세고, required 명 이상 타면 성공이다.
   * 시민 자리는 가까운 곳부터 먼 곳까지 고르게 흩어진다. 없으면 챕터 4 규칙(따라오는 인원으로 판정)
   */
  evac?: boolean;
}

/**
 * 파괴 (챕터 5, 03 4.1): 거점 구조물 structures 곳을 모두 부수면 수송기가 온다. 구조물은 움직이지 않고 적을 내보낸다
 * (수치는 balance.structure). 보스(trigger 'lastStructure')는 마지막 구조물 곁에 나타난다.
 */
export interface DestroyObjectiveDef {
  kind: 'destroy';
  structures: number; // 구조물 수 (정수)
  distMin: number;
  distMax: number;
  /** 구조물이 내보내는 적 */
  spawnKind: EnemyKind;
  /** 구조물 HP. 생략하면 balance.structure.hp */
  structureHp?: number;
  /** 목표 개체 HP 배율(위협도) 가운데 구조물에 거는 몫 0~1. 생략하면 1. 포획 대상 하나에 맞춘 배율이라 셋에는 크다 */
  hpShare?: number;
}

/**
 * 확산 저지 (일반 작전, 11 문서 3.1): 전원 장치 nodes 곳 중 required 곳을 끄면 본체를 멈출 수 있다. 끄기와 멈추기는
 * 대원이 holdRadius 안에 정해진 시간만큼 머물면 된다(누적). 남은 시간은 startTime 에서 줄고 장치를 끌 때마다 addTime 늘며,
 * 0 이 되면 실패해 자동 철수한다.
 */
export interface DefuseObjectiveDef {
  kind: 'defuse';
  nodes: number; // 전원 장치 수 (정수)
  required: number; // 꺼야 하는 수 (정수, ≤ nodes)
  distMin: number; // 시작 지점(원점)으로부터 전원 장치 거리 범위
  distMax: number;
  coreDist: number; // 시작 지점 ↔ 본체 거리
  holdRadius: number;
  holdTime: number; // 전원 장치 하나에 머무는 시간(초)
  coreHoldTime: number; // 본체에 머무는 시간(초)
  startTime: number; // 처음 남은 시간(초)
  addTime: number; // 장치 하나를 끌 때마다 늘어나는 시간(초)
}

/**
 * 호송 (일반 작전, 11 문서 3.1): 차량이 곧은 길 distance 를 초당 speed 로 나아간다. 활동 대원이 escortRadius 안에 없거나
 * 길이 막히면 멈춘다. 막힌 곳(blocks)은 대원이 clearRadius 안에 clearTime 만큼 머물면 치워진다. 차량이 부서지면 자동 철수한다.
 */
export interface EscortObjectiveDef {
  kind: 'escort';
  distance: number;
  speed: number;
  hp: number; // 차량 HP
  radius: number; // 차량 판정 반경
  escortRadius: number;
  blocks: number; // 길을 막은 곳 수 (정수, 0 가능)
  clearRadius: number;
  clearTime: number; // 초
}

/** 비밀 작전 (계획 12 의 4절): 방식마다의 수치는 content/covertMissions.ts 의 COVERT 에 있다 */
export interface CovertObjectiveDef {
  kind: 'covert';
  mode: CovertMode;
}

/**
 * 방어 (13 문서 3절): 장치를 지킨다. 장치와 침입 지점의 자리는 방어 배치(RunLaunch.defense)가 정한다.
 * 지휘실 장치를 잃으면 실패다. leader 가 있으면 그 대장을 쓰러뜨려야, 없으면 제한 시간까지 버텨야 성공한다. 수송기는 오지 않는다.
 */
export interface DefendObjectiveDef {
  kind: 'defend';
  /** 막 (초). 막 사이의 빈 시간은 숨 고르기다 */
  acts: readonly { name: string; from: number; to: number }[];
  deviceHp: number;
  keyHp: number; // 지휘실 장치 HP
  siegeShare: number; // 장치를 노리는 적의 비율 0~1
  lostRate: number; // 잃은 시설 하나마다 늘어나는 적 생성 비율
  leader?: { time: number; hp: number; speed: number; contactDamage: number; radius: number; shield: { max: number; regenDelay: number; regenRate: number } };
}

/**
 * 비행체 돌입 (일반 작전, 11 문서 3.4): 실내 맵(ChapterDef.interior)의 제어반마다 holdRadius 안에 holdTime 만큼 머물면
 * door 문이 열리고 leaderZone 에 지휘 개체가 나온다. 쓰러뜨리면 달성이다. 이름은 모두 맵의 구역·문·생성 지점 이름이다.
 */
export interface RaidObjectiveDef {
  kind: 'raid';
  /**
   * 불시착한 비행체 (19 문서 12절): 제어반에 앞서 바깥에서 여는 출입구. zone 곁에 holdTime 만큼 머물면 door 문이 열린다.
   * 경비(count × 난이도)는 시작할 때부터 문 앞을 지키고, 분대가 wakeRadius 안에 오거나 맞으면 덤빈다
   */
  hatch?: { door: string; zone: string; holdTime: number; holdRadius: number; wakeRadius: number; guards: readonly { kind: SpawnKind; count: number }[] };
  /** 제어반 구역과, 머무는 동안 경비가 나오는 생성 지점 */
  consoles: readonly { zone: string; vents: readonly string[] }[];
  /** 제어반에 머무는 동안 interval 초마다 count × 난이도 마리씩 나오는 경비 */
  alarm: { kind: EnemyKind; count: number; interval: number };
  holdRadius: number;
  holdTime: number; // 초
  door: string;
  leaderZone: string;
  /** 분대가 이 구역에 들어오거나 맞기 전에는 지휘 개체가 자리를 지킨다 */
  guardZone: string;
  leader: {
    baseKind: EnemyKind;
    hp: number;
    speed: number;
    contactDamage: number;
    radius: number;
    shield: { max: number; regenDelay: number; regenRate: number };
    summon?: { kind: EnemyKind; count: number; interval: number };
  };
}

/**
 * 작전 목표 정의. `kind` 로 구분하는 판별 유니온이다.
 *
 * 챕터 4~7 목표(예: 구조 rescue, 파괴 destroy)를 추가하는 절차:
 * 1. 이 파일에 `XxxObjectiveDef { kind: 'xxx'; ... }` 를 만들고 아래 유니온에 추가한다.
 * 2. 그러면 다음 곳이 컴파일 오류로 누락을 알려준다(모두 kind 전수 분기):
 *    - `validateChapter` 의 목표별 검증 switch (이 파일)
 *    - `ObjectiveState` 유니온과 `createObjectiveState`·`objectiveComplete` (simulation/objectives.ts)
 *    - `VICTORY_REASON` (simulation/boss.ts) → 필요하면 state.ts 의 `VictoryReason` 에 사유 추가
 * 3. 목표 진행 로직을 `updateObjective`(필요하면 `updateObjectiveSpawn`)에 넣는다.
 *
 * 2부 연속 최종 작전처럼 한 런 안에서 목표가 바뀌는 구성은 목표 종류가 아니라 챕터 쪽의 단계(stage)
 * 목록으로 표현하는 편이 자연스럽다고 본다(미구현, 제안). 그때도 각 단계는 이 유니온의 목표를 쓴다.
 */
export type ObjectiveDef = SurviveObjectiveDef | RecoverObjectiveDef | CaptureObjectiveDef | RescueObjectiveDef | DestroyObjectiveDef | DefuseObjectiveDef | EscortObjectiveDef | CovertObjectiveDef | DefendObjectiveDef | RaidObjectiveDef;

/**
 * 챕터 보스 행동 (balance.chapterBosses, 03 4.1) [잠정]. 생략하면 챕터 1 의 선봉 돌파체(돌진).
 * - brood_mother: 제자리 번식 / walker: 포격 / nest_controller: 연결체 보호막·정신 파동
 * - overseer: 흰빛 막·정예 소환, 쓰러지면 근원체(origin)가 이어 나온다 (2부 연속, 챕터 7)
 */
export type BossProfileId = 'brood_mother' | 'walker' | 'nest_controller' | 'overseer';
export type ObjectiveKind = ObjectiveDef['kind'];

/** 판별 유니온 전수 검사용. 새 목표 종류를 분기에서 빠뜨리면 여기서 컴파일 오류가 난다. */
export function assertNever(x: never): never {
  throw new Error(`처리하지 않은 목표 종류: ${JSON.stringify(x)}`);
}

/** 런 중 정해진 시각에 띄우는 1줄 무전 */
export interface RadioMessage {
  time: number; // 초
  text: string;
}

export interface ChapterDef {
  id: string;
  number: number;
  title: string; // [잠정] 임시 제목
  briefing: readonly string[]; // 작전 전 브리핑 문장들
  /** 작전 선택·브리핑에 보일 목표 한 줄 요약 */
  summary?: string;
  /** 작전 후 디브리핑 문장들 (성공/실패) */
  debrief?: { victory: readonly string[]; defeat: readonly string[] };
  objective: ObjectiveDef;
  /** 제한 시간(초). 생략하면 balance.run.timeLimit */
  timeLimit?: number;
  /**
   * 보스 사용 여부와 등장 시각(초). time 을 생략하면 balance.run.bossTime.
   * profile 은 보스 행동(생략하면 돌진형). trigger 'lastStructure' 면 파괴 목표의 구조물이 하나 남았을 때(또는 time) 그 곁에 나온다
   */
  boss: { enabled: boolean; time?: number; profile?: BossProfileId; trigger?: 'time' | 'lastStructure' };
  /**
   * 무리장 (03 3.6.4) [잠정]: 생략하면 balance.crowdRoles.packs.from 부터. false 면 이 작전에서 끈다
   * (인간 조직 작전의 유인 신호기 외계 무리는 기본 군중만, 계획 12)
   */
  packs?: { from: number } | false;
  /** 연결체 짝 생성 (03 3.2) [잠정]: from 초부터 interval 초마다 pairs 쌍. 일반 적 상한을 지킨다 */
  linkers?: { from: number; interval: number; pairs: number };
  /** 보수 드론 (03 3.6.4 E) [잠정]: 기계(거점 구조물·중보행 포대)마다 perMachine 기까지 interval 초마다 하나씩 붙인다 */
  repairDrones?: { perMachine: number; interval: number };
  /** 강하체 (03 3.6.4) [잠정]: from 초부터 interval 초마다 count 기씩 */
  gliders?: { from: number; interval: number; count: number };
  /** 통제체 (03 3.6.4) [잠정]: from 초부터 interval 초마다 count 기씩. 한 기마다 일반 생성 replaces 기를 건너뛴다(기존 적을 대신한다) */
  controllers?: { from: number; interval: number; count: number; replaces: number };
  /** 강습체 (03 3.6.4) [잠정]: controllers 와 같은 꼴. 한 기마다 일반 생성 replaces 기를 건너뛴다 */
  troopers?: { from: number; interval: number; count: number; replaces: number };
  /** 돌파체 (03 5.3) [잠정]: controllers 와 같은 꼴. 한 기마다 일반 생성 replaces 기를 건너뛴다 */
  breakers?: { from: number; interval: number; count: number; replaces: number };
  /** 야간 시야 반경(월드 단위) [잠정]. 표시층이 이 밖을 어둡게 그린다. 시뮬레이션 규칙에는 영향이 없다 */
  visibility?: number;
  /** 실내 맵 (content/interiors.ts, 결정 61). 있으면 벽과 통로가 있는 맵에서 싸운다 */
  interior?: InteriorId;
  /** 생성 일정 덮어쓰기. schedule 은 통째로 교체, weightScale 은 종류별 가중치 배율 */
  spawn?: {
    schedule?: SpawnSegment[];
    weightScale?: Partial<Record<SpawnKind, number>>;
    /** 대군 (결정 83): 무리 적을 늘리고 하나하나 약하게 한다 */
    horde?: HordeDef;
  };
  /**
   * 스토리 작전으로 처음 나갈 때만 거는 완화 [잠정] (08 3절): 신병뿐인 첫 두 작전은 배우면서 이길 만하게.
   * 같은 작전 정의를 쓰는 일반 미션에는 걸리지 않는다.
   */
  storyEase?: { rateMul: number; damageMul: number };
  /**
   * 탄에 맞을 때 쌓이는 막기 [잠정] (결정 92): 차례로 1칸, 2칸, 3칸 이상 남았을 때. 1이 되면 한 발을 막는다.
   * 체력 칸과 뱀서 전환의 많은 적을 함께 켠 런에서만 쓴다. 그런 런의 막기는 몸에 닿을 때만 쌓여(survivorShift.ts cellGuard),
   * 무리 뒤에 사격 개체가 수십 마리 쌓이는 후반에는 1칸 남은 대원이 탄 한 발에 쓰러졌다. 보스의 탄은 막지 않는다
   */
  shotGuard?: readonly [number, number, number];
  radio: readonly RadioMessage[];
}

// [잠정] 챕터 1~7. 문구는 원작 고유 명칭을 쓰지 않는 자체 가안이다.
export const CHAPTERS: readonly ChapterDef[] = [
  {
    id: 'ch1-first-signal',
    number: 1,
    title: '첫 신호', // [잠정]
    briefing: [
      // [잠정] 프롤로그 마지막 장에서 이어진다 (14 문서)
      '본부가 문을 연 첫날, 도시 외곽에서 새 신호와 함께 정체불명의 군집이 관측되었다.',
      '본부의 첫 분대로서 현장을 지키고 접근하는 대형 개체를 격파하라.',
      '지원은 없다. 버텨라.',
    ],
    summary: '5:00에 나타나는 선봉 돌파체를 6:00 전에 제거', // [잠정]
    debrief: {
      // [잠정]
      victory: ['지휘체의 잔해에서 미지의 에너지 시료를 확보했다.', '본부는 시료 분석에 착수한다. 다음 작전 지역이 지정되었다.'],
      defeat: ['현장을 지키지 못했다. 군집은 도시 안쪽으로 퍼지고 있다.', '전열을 정비해 다시 투입한다.'],
    },
    objective: { kind: 'survive' },
    boss: { enabled: true }, // 시각은 balance.run.bossTime (현행 300초)
    storyEase: { rateMul: 0.66, damageMul: 0.5 }, // [잠정] 신병 첫 작전 (08 3절)
    radio: [
      // [잠정]
      { time: 0, text: '본부: 첫 접촉 확인. 교전을 허가한다.' },
      { time: 56, text: '본부: 빠른 개체 접근. 한쪽에서 몰려온다. 반대쪽을 비워 둬라.' },
      { time: 104, text: '본부: 갑주를 두른 대형 개체다. 느리지만 단단하다. 거리를 벌려라.' },
      { time: 145, text: '본부: 큰 무리가 한 방향에서 온다. 대비하라.' },
      { time: 235, text: '본부: 더 큰 무리다. 이번만 넘기면 숨 돌릴 틈이 있다.' },
      { time: 285, text: '본부: 거대 반응 접근 중. 대비하라.' },
    ],
  },
  {
    id: 'ch2-crash-site',
    number: 2,
    title: '추락 지점', // [잠정]
    briefing: [
      // [잠정]
      '격추된 외계 비행체의 잔해가 일대에 흩어졌다.',
      '흩어진 조각을 모두 수거한 뒤 후송 지점으로 이동하라.',
      '잔해에서 나오는 신호가 놈들을 끌어들이고 있다.',
    ],
    summary: '흩어진 조각 5개를 모두 회수하고, 2:30 이후 도착하는 수송기에 탑승 (5:00 제한)', // [잠정]
    debrief: {
      // [잠정]
      victory: ['회수한 잔해에서 처음 보는 합금이 확인되었다.', '장비 연구가 가능해졌다. 그리고 잔해 속에서 낯선 지휘 신호가 잡혔다.'],
      defeat: ['잔해 회수에 실패했다. 놈들이 현장을 정리해 버렸다.', '다른 추락 지점을 찾아 다시 투입한다.'],
    },
    objective: {
      kind: 'recover',
      debrisCount: 5, // [잠정]
      debrisDistMin: 800, // [잠정] 봇 측정 후 상향 (450 → 800, 20초 만에 끝나던 문제)
      debrisDistMax: 1900, // [잠정] (1300 → 1900)
      pickupRadius: 40, // [잠정]
      extractionDistMin: 900, // [잠정] (600 → 900)
      extractionDistMax: 1400, // [잠정] (900 → 1400)
      extractionRadius: 90, // [잠정]
      extractionOpenTime: 150, // [잠정] 수송기 2:30 도착 — 원거리 개체가 섞인 중반까지 버텨야 한다
    },
    timeLimit: 300, // [잠정]
    boss: { enabled: false }, // [잠정]
    storyEase: { rateMul: 0.72, damageMul: 0.6 }, // [잠정] 두 번째 작전 (08 3절)
    packs: { from: 120 }, // [잠정] 1:35~1:55 숨 고르기 뒤부터 (level-design 측정)
    spawn: {
      // [잠정] 원거리 사격 개체(spitter) 첫 등장. 빠른 개체 비중도 약간 높다.
      schedule: [
        { from: 0, to: 25, rate: 0.8, weights: { chaser: 1 } },
        { from: 25, to: 50, rate: 1.5, weights: { chaser: 3, runner: 1 } },
        { from: 50, to: 65, rate: 0.5, arc: 0.8, weights: { spitter: 1 } }, // 새 적: 사수만 한쪽에서
        { from: 65, to: 95, rate: 2.3, arc: 1.8, weights: { chaser: 3, runner: 1.5, spitter: 0.6 } },
        { from: 95, to: 115, rate: 0.8, weights: { chaser: 3, runner: 1 } }, // 숨 고르기
        { from: 115, to: 160, rate: 3.4, arc: 2.2, weights: { chaser: 3, runner: 2, brute: 0.5, spitter: 0.8 } }, // 착륙 앞뒤 절정
        { from: 160, to: 180, rate: 2, weights: { chaser: 3, runner: 2, brute: 0.6, spitter: 0.8 } },
        { from: 180, to: 200, rate: 1, weights: { chaser: 3, runner: 1 } }, // 숨 고르기
        { from: 200, to: 240, rate: 3.5, weights: { chaser: 3, runner: 2, brute: 1, spitter: 1 } },
        { from: 240, to: 300, rate: 4, weights: { chaser: 3, runner: 2, brute: 1.2, spitter: 1.2 } },
      ],
    },
    radio: [
      // [잠정]
      { time: 0, text: '본부: 조각 신호 5개 확인. 전부 회수하라.' },
      { time: 46, text: '본부: 사격형 개체 확인. 쏘기 전에 멈춰 겨눈다. 그때 비켜라.' },
      { time: 112, text: '본부: 수송기가 가까워지자 큰 무리가 움직인다.' },
      { time: 270, text: '본부: 수송기가 기다릴 수 있는 시간이 얼마 남지 않았다.' },
    ],
  },
  {
    id: 'ch3-hunt',
    number: 3,
    title: '사냥', // [잠정]
    briefing: [
      // [잠정]
      '지휘 신호를 내보내는 개체가 확인되었다.',
      '산 채로 잡는다. 쓰러지기 직전에 멈추니 마음껏 쏘고, 확보될 때까지 곁을 지켜라.',
      '놈이 사라지면 근거지의 단서도 사라진다.',
    ],
    summary: '지휘 개체의 보호막을 벗기고 무력화한 뒤 곁에서 6초 확보 (5:00 제한)', // [잠정]
    debrief: {
      // [잠정]
      victory: ['확보한 개체를 기지로 이송해 심문했다.', '놈들의 지상 거점 좌표 일부를 알아냈다. 다음 작전은 역추적이다.'],
      defeat: ['지휘 개체를 놓쳤다. 신호는 다시 잠잠해졌다.', '다음 신호를 기다려 재투입한다.'],
    },
    objective: {
      kind: 'capture',
      spawnTime: 60, // [잠정]
      baseKind: 'brute', // [잠정] 전용 외형이 생기기 전까지 갑각형 외형을 빌린다
      hp: 1470, // [잠정] 위협도 가산(objectiveHpShare 5)을 크게 거는 대신 기본값을 낮췄다 (08 4절). 420 은 강해진 분대에 6초 만에 쓰러졌다 (결정 121)
      speed: 85, // [잠정]
      contactDamage: 18, // [잠정]
      radius: 24, // [잠정]
      suppressHp: 300, // [잠정] 최대 HP의 20%
      holdRadius: 80, // [잠정]
      holdTime: 6, // [잠정]
      shield: { max: 350, regenDelay: 6, regenRate: 30 }, // [잠정] 집중 공격해야 벗겨진다 (위협도 가산을 HP 와 같이 받는다)
      summon: { interval: 15, count: 2, kind: 'runner' }, // [잠정] 지휘 개체답게 호위를 부른다 (10초·3 → 15초·2)
    },
    timeLimit: 300, // [잠정]
    packs: { from: 90 }, // [잠정] 지휘 개체 등장 30초 뒤부터 (level-design 측정)
    boss: { enabled: false }, // [잠정]
    spawn: {
      // [잠정] 엘리트에 집중할 수 있도록 현행보다 완만한 일정
      schedule: [
        { from: 0, to: 20, rate: 1.28, weights: { chaser: 1 } },
        { from: 20, to: 45, rate: 2.88, arc: 1.8, weights: { chaser: 3, runner: 1, brute: 0.7, spitter: 0.8 } }, // 첫 물결
        { from: 45, to: 60, rate: 0.8, weights: { chaser: 1, brute: 0.7, spitter: 0.8 } }, // 지휘 개체 전 숨 고르기
        { from: 60, to: 90, rate: 2.56, weights: { chaser: 3, runner: 1, brute: 0.7, spitter: 0.8 } },
        { from: 90, to: 120, rate: 4.16, arc: 2, weights: { chaser: 3, runner: 2, brute: 1.2, spitter: 1.3 } }, // 절정
        { from: 120, to: 140, rate: 1.6, weights: { chaser: 3, runner: 1, brute: 0.7, spitter: 0.8 } }, // 숨 고르기
        { from: 140, to: 180, rate: 4.48, weights: { chaser: 3, runner: 2, brute: 1.5, spitter: 1.6 } },
        { from: 180, to: 200, rate: 1.6, weights: { chaser: 3, runner: 1, brute: 0.7, spitter: 0.8 } }, // 숨 고르기
        { from: 200, to: 300, rate: 5.44, weights: { chaser: 3, runner: 2, brute: 1.7, spitter: 1.8 } },
      ],
    },
    radio: [
      // [잠정]
      { time: 0, text: '본부: 목표 개체는 아직 나타나지 않았다. 주변을 정리하라.' },
      { time: 60, text: '본부: 지휘 신호 포착. 호위에 막히지 말고 놈을 쏴라.' },
      { time: 87, text: '본부: 호위 무리가 한쪽에서 몰려온다. 목표에서 눈을 떼지 마라.' },
      { time: 240, text: '본부: 목표를 놓치면 작전 실패다.' },
    ],
  },
  // [잠정] 챕터 4~7 (작업 04, 03 4.1). 챕터마다 목표나 보스 행동이 앞 챕터와 다르다:
  // 4 구조 + 번식 모체(처치해야 수송기), 5 구조물 파괴 + 포격 보행 포대, 6 생존 + 연결 보호막 둥지 통제체, 7 2부 연속(주재체 → 근원체).
  {
    id: 'ch4-night-of-fear',
    number: 4,
    title: '공포의 밤', // [잠정]
    briefing: [
      // [잠정]
      '도심 주거 구역이 습격당했다. 고립된 시민 신호가 다섯.',
      '시민을 찾아 데려오고, 놈들의 번식 개체를 처치해 후송로를 열어라.',
      '밤이다. 시야가 좁다. 대열을 유지하라.',
    ],
    summary: '시민 5명 중 3명 이상을 데리고, 번식 모체를 처치한 뒤 수송기로 탈출 (6:00 제한)', // [잠정]
    debrief: {
      // [잠정]
      victory: ['구조한 시민들이 놈들의 통신 장치를 봤다고 증언했다.', '회수한 장치에서 신호를 해독하면 지상 거점을 찾을 수 있다.'],
      defeat: ['시민을 지키지 못했다. 주거 구역은 놈들의 번식지가 됐다.', '다음 습격 지점에 다시 투입한다.'],
    },
    objective: { kind: 'rescue', civilians: 5, required: 3, distMin: 500, distMax: 1400, findRadius: 60, hp: CIVILIAN_HP }, // [잠정] 시민 HP 40 → 120: 40 은 따라오는 중 군중에 금방 쓰러졌다(봇 측정)
    timeLimit: 360, // [잠정]
    boss: { enabled: true, time: 150, profile: 'brood_mother' }, // [잠정] 2:30 번식 모체 — 제자리에서 번식체를 낳는다
    linkers: { from: 90, interval: 30, pairs: 1 }, // [잠정]
    visibility: 360, // [잠정] 야간 시야
    gliders: { from: 40, interval: 20, count: 2 }, // [잠정] 1기는 봇 측정에서 차이가 없었다(일지 3.16). 분대 뒤로 내려앉는 공중 기동 (03 3.6.4)
    spawn: {
      // 08 3절: 물결과 숨 고르기 반복 [잠정]
      schedule: [
        { from: 0, to: 25, rate: 1.52, weights: { chaser: 1 } },
        { from: 25, to: 60, rate: 2.66, weights: { chaser: 3, runner: 1, brute: 0.9, spitter: 1.1 } },
        { from: 60, to: 85, rate: 4.18, arc: 1.8, weights: { chaser: 3, runner: 2, brute: 0.9, spitter: 1.6 } }, // 첫 물결
        { from: 85, to: 105, rate: 1.33, weights: { chaser: 1, brute: 0.9, spitter: 1.1 } }, // 숨 고르기 — 연결체 첫 등장(1:30)
        { from: 105, to: 135, rate: 4.18, weights: { chaser: 3, runner: 2, brute: 1.3, spitter: 1.7 } },
        { from: 135, to: 150, rate: 1.14, weights: { chaser: 1, brute: 0.9, spitter: 1.1 } }, // 보스 전 숨 고르기
        { from: 150, to: 200, rate: 2.47, weights: { chaser: 3, runner: 2, brute: 0.9, spitter: 1.6 } }, // 번식 모체
        { from: 200, to: 225, rate: 4.94, arc: 2, weights: { chaser: 3, runner: 2, brute: 1.5, spitter: 1.9 } }, // 절정
        { from: 225, to: 245, rate: 1.52, weights: { chaser: 3, runner: 1, brute: 0.9, spitter: 1.1 } }, // 숨 고르기
        { from: 245, to: 300, rate: 4.56, weights: { chaser: 3, runner: 2, brute: 1.7, spitter: 2.1 } },
        { from: 300, to: 360, rate: 5.7, weights: { chaser: 3, runner: 2.5, brute: 1.9, spitter: 2.3 } },
      ],
    },
    radio: [
      // [잠정]
      { time: 0, text: '본부: 시민 신호 다섯. 찾아서 데려와라.' },
      { time: 90, text: '본부: 개체 둘이 같은 신호를 낸다. 연결을 거는 쪽을 먼저 쏴라.' },
      { time: 150, text: '본부: 바닥에… 작은 것들이 쏟아진다. 낳는 놈이 있다.' },
      { time: 300, text: '본부: 후송 가능 시간이 얼마 남지 않았다.' },
    ],
  },
  {
    id: 'ch5-backtrace',
    number: 5,
    title: '역추적', // [잠정]
    briefing: [
      // [잠정]
      '해독한 신호가 지상 거점 세 곳을 가리킨다.',
      '구조물이 놈들을 계속 내보낸다. 세 곳을 모두 부숴라.',
      '마지막 구조물에서 대형 보행 반응이 잡힌다.',
    ],
    summary: '거점 구조물 3곳을 모두 파괴한 뒤 수송기로 탈출 (7:00 제한)', // [잠정]
    debrief: {
      // [잠정]
      victory: ['구조물 핵에서 거점 내부로 이어지는 신호를 찾았다.', '놈들의 둥지가 멀지 않다.'],
      defeat: ['구조물을 다 부수지 못했다. 거점은 다시 세워질 것이다.', '전력을 정비해 다시 투입한다.'],
    },
    objective: { kind: 'destroy', structures: 3, distMin: 700, distMax: 1500, spawnKind: 'chaser', structureHp: 900 }, // [잠정]
    timeLimit: 420, // [잠정]
    boss: { enabled: true, time: 300, profile: 'walker', trigger: 'lastStructure' }, // [잠정] 마지막 구조물 곁 (늦어도 5:00)
    linkers: { from: 60, interval: 25, pairs: 1 }, // [잠정] 구조물에 연결해 지킨다
    repairDrones: { perMachine: 1, interval: 20 }, // [잠정] 구조물·중보행 포대를 고친다 (03 3.6.4 E). 03 의 2기·2% 는 봇 측정에서 D5 승률 100 → 63% 라 낮췄다
    troopers: { from: 40, interval: 30, count: 1, replaces: 4 }, // [잠정] 뭉친 분대에 투척탄 (03 3.6.4). 90일 분대가 평균 114초에 끝내므로 40초부터 (level-design 3.21절)
    breakers: { from: 40, interval: 40, count: 2, replaces: 4 }, // [잠정] 표적 고정 돌진 (03 5.3). 약한 분대·초보 봇도 100% 라 2기씩, 초보 봇 승률 96% (level-design 3.23절)
    spawn: {
      // 08 3절: 물결과 숨 고르기 반복 [잠정]
      schedule: [
        { from: 0, to: 30, rate: 1.68, weights: { chaser: 1 } },
        { from: 30, to: 60, rate: 2.73, weights: { chaser: 3, runner: 1, brute: 1, spitter: 1.2 } },
        { from: 60, to: 75, rate: 1.05, weights: { chaser: 2, brute: 2, spitter: 1.2 } }, // 연결체 첫 등장: 갑주 돌격체에 붙는다
        { from: 75, to: 110, rate: 3.99, arc: 1.8, weights: { chaser: 3, runner: 2, brute: 1.5, spitter: 1.8 } }, // 첫 물결
        { from: 110, to: 135, rate: 1.47, weights: { chaser: 3, runner: 1, brute: 1, spitter: 1.2 } }, // 숨 고르기
        { from: 135, to: 180, rate: 3.99, weights: { chaser: 3, runner: 2, brute: 1.6, spitter: 2 } },
        { from: 180, to: 210, rate: 5.46, arc: 2, weights: { chaser: 3, runner: 2, brute: 1.8, spitter: 2.2 } }, // 절정
        { from: 210, to: 235, rate: 1.47, weights: { chaser: 3, runner: 1, brute: 1, spitter: 1.2 } }, // 숨 고르기
        { from: 235, to: 290, rate: 4.2, weights: { chaser: 3, runner: 2, brute: 2, spitter: 2.2 } },
        { from: 290, to: 310, rate: 1.47, weights: { chaser: 3, runner: 1, brute: 1, spitter: 1.2 } }, // 보행 포대 전 숨 고르기
        { from: 310, to: 420, rate: 3.36, weights: { chaser: 3, runner: 2, brute: 2, spitter: 2.2 } },
      ],
    },
    radio: [
      // [잠정]
      { time: 0, text: '본부: 구조물 신호 셋. 가까운 곳부터 부숴라.' },
      { time: 60, text: '본부: 연결체가 구조물에 붙는다. 원천을 끊어라.' },
      { time: 240, text: '본부: 지면 진동. 보행 병기가 움직인다.' },
    ],
  },
  {
    id: 'ch6-nest',
    number: 6,
    title: '둥지', // [잠정]
    briefing: [
      // [잠정]
      '외계 거점 안으로 들어간다. 놈들의 수가 가장 많은 곳이다.',
      '거점을 지키는 통제 개체를 처치하라.',
      '연결된 동안 놈은 거의 다치지 않는다. 연결체부터 끊어라.',
    ],
    summary: '버티다가 4:00에 나타나는 둥지 통제체를 처치 (7:00 제한)', // [잠정]
    debrief: {
      // [잠정]
      victory: ['통제체의 장치에서 근원으로 가는 좌표를 얻었다.', '마지막 작전을 준비한다.'],
      defeat: ['둥지에서 밀려났다. 놈들은 더 단단해질 것이다.', '다시 투입한다.'],
    },
    objective: { kind: 'survive' },
    timeLimit: 420, // [잠정]
    boss: { enabled: true, time: 240, profile: 'nest_controller' }, // [잠정]
    linkers: { from: 30, interval: 20, pairs: 2 }, // [잠정]
    shotGuard: [0.9, 0.3, 0], // [잠정] 결정 92 (17 문서 7.4절)
    controllers: { from: 60, interval: 45, count: 1, replaces: 6 }, // [잠정] 정신 교란 (03 3.6.4). 한 기가 일반 적 6기를 대신한다
    troopers: { from: 90, interval: 45, count: 1, replaces: 4 }, // [잠정] 강습체 (03 3.6.4). 받는 피해 +0.2배, 승률 그대로 (level-design 3.21절)
    spawn: {
      // 08 3절: 물결과 숨 고르기 반복 [잠정]
      schedule: [
        { from: 0, to: 30, rate: 1, weights: { chaser: 3, runner: 1 } },
        { from: 30, to: 60, rate: 1.6, weights: { chaser: 3, runner: 2, spitter: 0.5 } },
        { from: 60, to: 90, rate: 2.4, arc: 1.8, weights: { chaser: 3, runner: 2, brute: 0.8, spitter: 0.8 } }, // 첫 물결
        { from: 90, to: 110, rate: 0.9, weights: { chaser: 3, runner: 1 } }, // 숨 고르기
        { from: 110, to: 150, rate: 2.3, weights: { chaser: 3, runner: 2, brute: 1, spitter: 1 } },
        { from: 150, to: 180, rate: 3.2, arc: 2.2, weights: { chaser: 3, runner: 2, brute: 1.2, spitter: 1 } }, // 절정
        { from: 180, to: 200, rate: 0.9, weights: { chaser: 3, runner: 1 } }, // 숨 고르기
        { from: 200, to: 225, rate: 2.6, weights: { chaser: 3, runner: 2, brute: 1.5, spitter: 1.2 } },
        { from: 225, to: 240, rate: 0.8, weights: { chaser: 3, runner: 1 } }, // 보스 전 숨 고르기
        { from: 240, to: 300, rate: 1.2, weights: { chaser: 3, runner: 2, brute: 0.8, spitter: 0.8 } }, // 둥지 통제체
        { from: 300, to: 325, rate: 2.3, arc: 2, weights: { chaser: 3, runner: 2, brute: 1.2, spitter: 1 } }, // 물결
        { from: 325, to: 345, rate: 0.8, weights: { chaser: 3, runner: 1 } }, // 숨 고르기
        { from: 345, to: 420, rate: 1.7, weights: { chaser: 3, runner: 2, brute: 1.2, spitter: 1 } },
      ],
    },
    radio: [
      // [잠정]
      { time: 0, text: '본부: 거점 진입. 신호가 사방에서 온다.' },
      { time: 200, text: '본부: 강한 정신 신호. 대원들의 뇌파가 흔들린다.' },
      { time: 240, text: '본부: 통제 개체 확인. 연결이 걸린 동안은 쏴도 소용없다.' },
    ],
  },
  {
    id: 'ch7-source',
    number: 7,
    title: '근원', // [잠정]
    briefing: [
      // [잠정]
      '침공의 근원을 친다. 돌아올 길은 없다.',
      '1부: 근원을 지키는 주재체를 쓰러뜨려라. 흰빛 막이 켜지면 쏘지 마라.',
      '2부: 회복 없이 곧바로 근원체와 싸운다.',
    ],
    summary: '3:00에 나타나는 주재체를 쓰러뜨리고, 이어 나오는 근원체를 처치 (10:00 제한)', // [잠정]
    debrief: {
      // [잠정]
      victory: ['근원체가 쓰러졌다. 하늘의 신호가 하나씩 꺼진다.', '침공은 끝났다.'],
      defeat: ['근원을 무너뜨리지 못했다.', '남은 전력을 모아 다시 간다.'],
    },
    objective: { kind: 'survive' },
    timeLimit: 600, // [잠정]
    boss: { enabled: true, time: 180, profile: 'overseer' }, // [잠정] 쓰러지면 4초 뒤 근원체 (balance.chapterBosses.origin.stageDelay)
    linkers: { from: 60, interval: 18, pairs: 2 }, // [잠정]
    shotGuard: [0.95, 0.45, 0.1], // [잠정] 결정 92 (17 문서 7.4절)
    spawn: {
      // 08 3절: 물결과 숨 고르기 반복 [잠정]
      schedule: [
        { from: 0, to: 30, rate: 1, weights: { chaser: 3, runner: 1 } },
        { from: 30, to: 60, rate: 1.6, weights: { chaser: 3, runner: 2, spitter: 0.8 } },
        { from: 60, to: 90, rate: 2.2, arc: 1.8, weights: { chaser: 3, runner: 2, brute: 1, spitter: 1 } }, // 첫 물결
        { from: 90, to: 110, rate: 0.8, weights: { chaser: 3, runner: 1 } }, // 숨 고르기
        { from: 110, to: 140, rate: 2.1, weights: { chaser: 3, runner: 2, brute: 1.2, spitter: 1.2 } },
        { from: 140, to: 165, rate: 2.8, arc: 2.2, weights: { chaser: 3, runner: 2, brute: 1.2, spitter: 1 } }, // 절정
        { from: 165, to: 180, rate: 0.8, weights: { chaser: 3, runner: 1 } }, // 보스 전 숨 고르기
        { from: 180, to: 260, rate: 1, weights: { chaser: 3, runner: 2, brute: 0.8, spitter: 0.8 } }, // 주재체 → 근원체
        { from: 260, to: 285, rate: 2.1, arc: 2, weights: { chaser: 3, runner: 2, brute: 1.2, spitter: 1 } }, // 물결
        { from: 285, to: 305, rate: 0.7, weights: { chaser: 3, runner: 1 } }, // 숨 고르기
        { from: 305, to: 360, rate: 1.3, weights: { chaser: 3, runner: 2, brute: 1.2, spitter: 1 } },
        { from: 360, to: 385, rate: 2.2, arc: 2, weights: { chaser: 3, runner: 2, brute: 1.5, spitter: 1.2 } }, // 물결
        { from: 385, to: 405, rate: 0.7, weights: { chaser: 3, runner: 1 } }, // 숨 고르기
        { from: 405, to: 600, rate: 1.4, weights: { chaser: 3, runner: 2, brute: 1.2, spitter: 1.2 } },
      ],
    },
    radio: [
      // [잠정]
      { time: 0, text: '본부: 근원 진입. 모든 개체가 이쪽을 본다.' },
      { time: 170, text: '본부: …이게 지휘하는 쪽이다.' },
      { time: 420, text: '본부: 버텨라. 근원이 약해지고 있다.' },
    ],
  },
];

export const DEFAULT_CHAPTER: ChapterDef = CHAPTERS[0];

export function findChapter(id: string): ChapterDef | undefined {
  return CHAPTERS.find((c) => c.id === id);
}

/**
 * 챕터의 덮어쓰기를 반영한 밸런스를 만든다. 덮어쓰기가 하나도 없으면 원본 객체를 그대로 돌려준다
 * (챕터 1 동치성). 덮어쓰기가 있으면 원본을 변경하지 않도록 복사한다.
 */
export function resolveChapterBalance(balance: Balance, chapter: ChapterDef): Balance {
  const bossTime = chapter.boss.time;
  const timeLimit = chapter.timeLimit;
  const spawn = chapter.spawn;
  if (bossTime === undefined && timeLimit === undefined && !spawn?.schedule && !spawn?.weightScale && !spawn?.horde) return balance;

  const b = structuredClone(balance);
  if (bossTime !== undefined) b.run.bossTime = bossTime;
  if (timeLimit !== undefined) b.run.timeLimit = timeLimit;
  if (spawn?.schedule) b.spawn.schedule = structuredClone(spawn.schedule);
  const scale = spawn?.weightScale;
  if (scale) {
    // 키 순서를 유지해야 같은 시드에서 같은 가중치 추첨이 된다.
    for (const seg of b.spawn.schedule) {
      for (const k in seg.weights) {
        const kind = k as SpawnKind;
        const factor = scale[kind];
        if (factor !== undefined) seg.weights[kind] = (seg.weights[kind] ?? 0) * factor;
      }
    }
  }
  if (spawn?.horde) {
    const h = spawn.horde;
    b.spawn.schedule = hordeSchedule(b.spawn.schedule, h);
    b.spawn.maxActive = h.maxActive;
    for (const k of h.crowd) {
      b.enemies[k].hp = Math.max(1, Math.round(b.enemies[k].hp * h.hpMul));
      b.enemies[k].contactDamage = Math.max(1, Math.round(b.enemies[k].contactDamage * h.damageMul));
    }
  }
  return b;
}

/** 챕터 데이터 검증. 문제 목록을 돌려준다(비어 있으면 정상). */
export function validateChapter(c: ChapterDef, balance: Balance): string[] {
  const errors: string[] = [];
  const pos = (path: string, v: number) => {
    if (!Number.isFinite(v) || v <= 0) errors.push(`${c.id}.${path}: 양수가 아님 (${v})`);
  };
  const b = resolveChapterBalance(balance, c);
  // 덮어쓴 결과(생성 일정·제한 시간)도 밸런스 규칙을 지켜야 한다. 보스를 쓰지 않는 챕터는 보스 시각 조건을 빼고 본다.
  for (const e of validateBalance(b)) {
    if (!c.boss.enabled && e.startsWith('run.timeLimit')) continue;
    errors.push(`${c.id}: ${e}`);
  }
  const limit = b.run.timeLimit;
  pos('timeLimit', limit);
  if (c.briefing.length === 0) errors.push(`${c.id}.briefing: 비어 있음`);
  if (c.boss.enabled) {
    pos('boss.time', b.run.bossTime);
    if (b.run.bossTime >= limit) errors.push(`${c.id}.boss.time: 제한 시간 ${limit} 이상`);
  }
  if (c.objective.kind === 'survive' && !c.boss.enabled) errors.push(`${c.id}: 생존 목표는 보스가 필요함`);
  const g = c.shotGuard;
  if (g && (g.some((v) => !(v >= 0 && v < 1)) || g[0] < g[1] || g[1] < g[2])) errors.push(`${c.id}.shotGuard: 0 이상 1 미만이고 칸이 많을수록 작아야 함`);
  let prev = -Infinity;
  for (const [i, m] of c.radio.entries()) {
    if (!(m.time >= 0) || m.time > limit) errors.push(`${c.id}.radio[${i}].time: 범위 밖 (${m.time})`);
    if (m.time < prev) errors.push(`${c.id}.radio[${i}]: 시각 오름차순 아님`);
    if (m.text.length === 0) errors.push(`${c.id}.radio[${i}].text: 비어 있음`);
    prev = m.time;
  }
  const o = c.objective;
  switch (o.kind) {
    case 'survive':
      break;
    case 'recover':
      validateRecover(o);
      break;
    case 'capture':
      validateCapture(o);
      break;
    case 'rescue':
      for (const k of ['distMin', 'distMax', 'findRadius', 'hp'] as const) pos(k, o[k]);
      if (!Number.isInteger(o.civilians) || o.civilians < 1) errors.push(`${c.id}.civilians: 1 이상 정수가 아님`);
      if (!Number.isInteger(o.required) || o.required < 1 || o.required > o.civilians) errors.push(`${c.id}.required: 1 이상 civilians 이하 정수가 아님`);
      if (o.distMin > o.distMax) errors.push(`${c.id}: distMin > distMax`);
      if (o.freeTime !== undefined) pos('freeTime', o.freeTime);
      break;
    case 'destroy':
      pos('distMin', o.distMin);
      pos('distMax', o.distMax);
      if (!Number.isInteger(o.structures) || o.structures < 1) errors.push(`${c.id}.structures: 1 이상 정수가 아님`);
      if (o.distMin > o.distMax) errors.push(`${c.id}: distMin > distMax`);
      if (o.structureHp !== undefined) pos('structureHp', o.structureHp);
      if (o.hpShare !== undefined && !(o.hpShare >= 0 && o.hpShare <= 1)) errors.push(`${c.id}.hpShare: 0~1 이 아님`);
      if (!(o.spawnKind in balance.enemies)) errors.push(`${c.id}.spawnKind: 없는 적 ID ${o.spawnKind}`);
      break;
    case 'defuse':
      for (const k of ['distMin', 'distMax', 'coreDist', 'holdRadius', 'holdTime', 'coreHoldTime', 'startTime', 'addTime'] as const) pos(k, o[k]);
      if (!Number.isInteger(o.nodes) || o.nodes < 1) errors.push(`${c.id}.nodes: 1 이상 정수가 아님`);
      if (!Number.isInteger(o.required) || o.required < 1 || o.required > o.nodes) errors.push(`${c.id}.required: 1 이상 nodes 이하 정수가 아님`);
      if (o.distMin > o.distMax) errors.push(`${c.id}: distMin > distMax`);
      if (o.startTime + o.addTime * o.required > limit) errors.push(`${c.id}: 확산까지의 시간이 제한 시간보다 김`);
      break;
    case 'escort':
      for (const k of ['distance', 'speed', 'hp', 'radius', 'escortRadius', 'clearRadius', 'clearTime'] as const) pos(k, o[k]);
      if (!Number.isInteger(o.blocks) || o.blocks < 0) errors.push(`${c.id}.blocks: 0 이상 정수가 아님`);
      if (o.distance / o.speed + o.blocks * o.clearTime > limit) errors.push(`${c.id}: 제한 시간 안에 도착할 수 없음`);
      break;
    case 'covert':
      if (c.boss.enabled) errors.push(`${c.id}: 비밀 작전에는 보스를 켜지 않는다`);
      break;
    case 'defend':
      pos('deviceHp', o.deviceHp);
      pos('keyHp', o.keyHp);
      if (o.acts.length === 0) errors.push(`${c.id}.acts: 비어 있음`);
      o.acts.forEach((a, i) => {
        if (!(a.to > a.from) || a.to > limit || (i > 0 && a.from < o.acts[i - 1].to)) errors.push(`${c.id}.acts[${i}]: 시각이 잘못됨`);
      });
      if (!(o.siegeShare >= 0 && o.siegeShare <= 1)) errors.push(`${c.id}.siegeShare: 0~1 이 아님`);
      if (o.leader && !(o.leader.time < limit)) errors.push(`${c.id}.leader.time: 제한 시간 이상`);
      break;
    case 'raid':
      for (const k of ['holdRadius', 'holdTime'] as const) pos(k, o[k]);
      for (const k of ['hp', 'speed', 'contactDamage', 'radius'] as const) pos(`leader.${k}`, o.leader[k]);
      pos('alarm.interval', o.alarm.interval);
      if (!Number.isInteger(o.alarm.count) || o.alarm.count < 0) errors.push(`${c.id}.alarm.count: 0 이상 정수가 아님`);
      if (!(o.alarm.kind in balance.enemies)) errors.push(`${c.id}.alarm.kind: 없는 적 ID ${o.alarm.kind}`);
      if (o.hatch) {
        for (const k of ['holdTime', 'holdRadius', 'wakeRadius'] as const) pos(`hatch.${k}`, o.hatch[k]);
        for (const g of o.hatch.guards) if (!Number.isInteger(g.count) || g.count < 1) errors.push(`${c.id}.hatch.guards: 1 이상 정수가 아님`);
      }
      if (o.consoles.length < 1) errors.push(`${c.id}.consoles: 하나 이상 필요`);
      if (!(o.leader.baseKind in balance.enemies)) errors.push(`${c.id}.leader.baseKind: 없는 적 ID ${o.leader.baseKind}`);
      if (!c.interior) errors.push(`${c.id}.interior: 비행체 돌입에는 실내 맵이 필요`);
      break;
    default:
      assertNever(o);
  }
  if (c.boss.trigger === 'lastStructure' && o.kind !== 'destroy') errors.push(`${c.id}.boss.trigger: lastStructure 는 파괴 목표에만`);
  if (c.boss.profile && !(c.boss.profile in balance.chapterBosses)) errors.push(`${c.id}.boss.profile: 없는 보스 행동 ${c.boss.profile}`);
  if (c.repairDrones) {
    pos('repairDrones.interval', c.repairDrones.interval);
    if (!Number.isInteger(c.repairDrones.perMachine) || c.repairDrones.perMachine < 1) errors.push(`${c.id}.repairDrones.perMachine: 1 이상 정수가 아님`);
  }
  if (c.gliders) {
    pos('gliders.interval', c.gliders.interval);
    if (!(c.gliders.from >= 0)) errors.push(`${c.id}.gliders.from: 음수`);
    if (!Number.isInteger(c.gliders.count) || c.gliders.count < 1) errors.push(`${c.id}.gliders.count: 1 이상 정수가 아님`);
  }
  for (const [key, p] of [['controllers', c.controllers], ['troopers', c.troopers], ['breakers', c.breakers]] as const) {
    if (!p) continue;
    pos(`${key}.interval`, p.interval);
    if (!(p.from >= 0)) errors.push(`${c.id}.${key}.from: 음수`);
    if (!(p.replaces >= 0)) errors.push(`${c.id}.${key}.replaces: 음수`);
    if (!Number.isInteger(p.count) || p.count < 1) errors.push(`${c.id}.${key}.count: 1 이상 정수가 아님`);
  }

  if (c.packs && !(c.packs.from >= 0)) errors.push(`${c.id}.packs.from: 음수`);
  if (c.linkers) {
    pos('linkers.interval', c.linkers.interval);
    if (!(c.linkers.from >= 0)) errors.push(`${c.id}.linkers.from: 음수`);
    if (!Number.isInteger(c.linkers.pairs) || c.linkers.pairs < 1) errors.push(`${c.id}.linkers.pairs: 1 이상 정수가 아님`);
  }
  if (c.visibility !== undefined) pos('visibility', c.visibility);
  return errors;

  function validateRecover(o: RecoverObjectiveDef): void {
    if (!Number.isInteger(o.debrisCount) || o.debrisCount < 1) errors.push(`${c.id}.debrisCount: 1 이상 정수가 아님`);
    const need = o.required ?? o.debrisCount;
    if (!Number.isInteger(need) || need < 1 || need > o.debrisCount) errors.push(`${c.id}.required: 1 이상 debrisCount 이하 정수가 아님`);
    if (o.extra && need >= o.debrisCount) errors.push(`${c.id}.extra: 더 주울 잔해가 없음 (required 가 debrisCount 보다 작아야 함)`);
    for (const k of ['extra', 'allBonus'] as const) {
      const g = o[k];
      if (g && (!Number.isInteger(g.amount) || g.amount < 1)) errors.push(`${c.id}.${k}.amount: 1 이상 정수가 아님`);
    }
    for (const k of ['debrisDistMin', 'debrisDistMax', 'pickupRadius', 'extractionDistMin', 'extractionDistMax', 'extractionRadius'] as const) {
      pos(k, o[k]);
    }
    if (o.debrisDistMin > o.debrisDistMax) errors.push(`${c.id}: debrisDistMin > debrisDistMax`);
    if (o.extraDist) {
      if (!(o.extraDist[0] > 0 && o.extraDist[0] <= o.extraDist[1])) errors.push(`${c.id}.extraDist: 0 < 최소 <= 최대 가 아님 (${o.extraDist.join(', ')})`);
      if (need >= o.debrisCount) errors.push(`${c.id}.extraDist: 더 주울 잔해가 없음`);
    }
    if (o.extractionDistMin > o.extractionDistMax) errors.push(`${c.id}: extractionDistMin > extractionDistMax`);
    if (o.extractionOpenTime !== undefined && !(o.extractionOpenTime >= 0 && o.extractionOpenTime < limit)) {
      errors.push(`${c.id}.extractionOpenTime: 0 이상 제한 시간 미만이 아님 (${o.extractionOpenTime})`);
    }
  }

  function validateCapture(o: CaptureObjectiveDef): void {
    for (const k of ['spawnTime', 'hp', 'speed', 'contactDamage', 'radius', 'suppressHp', 'holdRadius', 'holdTime'] as const) pos(k, o[k]);
    if (o.shield) for (const k of ['max', 'regenDelay', 'regenRate'] as const) pos(`shield.${k}`, o.shield[k]);
    if (o.summon) {
      pos('summon.interval', o.summon.interval);
      if (!Number.isInteger(o.summon.count) || o.summon.count < 1) errors.push(`${c.id}.summon.count: 1 이상 정수가 아님`);
      if (!(o.summon.kind in balance.enemies)) errors.push(`${c.id}.summon.kind: 없는 적 ID ${o.summon.kind}`);
    }
    if (o.suppressHp >= o.hp) errors.push(`${c.id}: suppressHp 가 hp 이상`);
    if (o.spawnTime >= limit) errors.push(`${c.id}: 엘리트 등장 시각이 제한 시간 이상`);
    if (o.radius > balance.boss.radius) errors.push(`${c.id}: 엘리트 반경이 공간 해시 질의 여유(보스 반경)보다 큼`);
  }
}
