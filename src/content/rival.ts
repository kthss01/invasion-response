// 인간 적 조직 "응답회" 데이터 (계획 12, 결정 58·64·65). 테스트 모드에서만 나온다. 모든 수치는 [잠정].
// 1단계: 침투원 한 조. 2단계: 병과 여섯과 유인 신호기. 비밀 작전의 작전 정의는 content/covertMissions.ts.

/** 병과. 수석 응답자(chief)는 본부 습격에만 나온다 */
export type RivalBranch = 'agent' | 'shield' | 'gunner' | 'marksman' | 'medic' | 'leader' | 'chief';
/** 적 안정 ID (Enemy.role) */
export type RivalRole = `rival_${RivalBranch}` | 'rival_beacon';

/** 이 안정 ID 가 응답회 사람인가 (신호기는 아니다) */
export function isRivalPerson(id: string | undefined): boolean {
  return id !== undefined && id.startsWith('rival_') && id !== 'rival_beacon';
}

/** 조 편성: agents = 침투원만(1단계), mixed = 병과를 섞은 조, 나머지는 한 병과를 가까이 보기 위한 편성 */
export type RivalTeam = 'agents' | 'mixed' | 'shield' | 'gunner' | 'marksman' | 'medic';

/** 편성마다 돌아가며 쓰는 목록. 앞에서부터 인원만큼 나온다 */
export const RIVAL_TEAMS: Record<RivalTeam, readonly (readonly RivalBranch[])[]> = {
  agents: [['agent', 'agent', 'agent', 'agent', 'agent']],
  mixed: [
    ['leader', 'agent', 'shield', 'medic', 'agent'],
    ['leader', 'agent', 'gunner', 'marksman', 'agent'],
    ['leader', 'shield', 'medic', 'gunner', 'agent'],
    ['leader', 'agent', 'marksman', 'medic', 'shield'],
  ],
  shield: [['shield', 'shield', 'agent', 'agent', 'agent']],
  gunner: [['gunner', 'agent', 'agent', 'agent', 'agent']],
  marksman: [['marksman', 'agent', 'agent', 'agent', 'agent']],
  medic: [['medic', 'agent', 'agent', 'agent', 'agent']],
};

/** 함께 나오는 외계 무리 비율 선택지 (평소 생성 속도 대비, 계획 12 의 3.5) */
export const RIVAL_CROWD_RATIOS: readonly number[] = [0, 0.4, 0.7];

export const RIVAL_NAMES = {
  faction: '응답회',
  agent: '응답회 침투원',
  shield: '응답회 방패수',
  gunner: '응답회 제압수',
  marksman: '응답회 관측 사수',
  medic: '응답회 응급수',
  leader: '응답회 조장',
  chief: '수석 응답자',
  beacon: '유인 신호기',
} as const;

/** 안정 ID → 표시 이름. 응답회가 아니면 undefined */
export function rivalName(id: string): string | undefined {
  return id.startsWith('rival_') ? RIVAL_NAMES[id.slice('rival_'.length) as RivalBranch | 'beacon'] : undefined;
}

/** 병과별 몸 수치. hold = 유지 거리(화면 밖으로는 나가지 않는다), threat = '위험한 적' 우선순위 점수 */
export const RIVAL_STATS: Record<RivalBranch, { hp: number; radius: number; speed: number; hold: number; fireRange: number; threat: number }> = {
  agent: { hp: 60, radius: 12, speed: 130, hold: 300, fireRange: 420, threat: 1 },
  shield: { hp: 90, radius: 14, speed: 140, hold: 180, fireRange: 260, threat: 1 },
  gunner: { hp: 130, radius: 14, speed: 110, hold: 380, fireRange: 480, threat: 1.4 },
  marksman: { hp: 55, radius: 12, speed: 125, hold: 560, fireRange: 700, threat: 1.6 },
  medic: { hp: 70, radius: 12, speed: 130, hold: 360, fireRange: 0, threat: 1.6 },
  leader: { hp: 180, radius: 13, speed: 130, hold: 340, fireRange: 440, threat: 1.5 },
  chief: { hp: 1200, radius: 20, speed: 105, hold: 300, fireRange: 480, threat: 1.5 },
};

export const RIVAL = {
  /** 난이도·위협도 HP 배율의 지수. 사람은 외계인만큼 단단해지지 않는다 (1 이면 단계 C 에서 4.6배가 되어 한 조와 30~60초를 싸웠다) */
  hpExp: 0.5,
  /** 유지 거리에서 이만큼 벗어날 때까지는 옆으로만 돈다 */
  agent: { holdBand: 40 },
  cell: {
    size: 4,
    maxSize: 5, // 돌아온 사람을 더한 상한
    maxCells: 2, // 동시에 있는 조 (최대 10명)
    hackerReach: 40, // 침투를 맡은 사람이 장치에 붙는 거리
    firstArrival: 8, // 첫 조가 나타나는 시각(초)
    nextDelay: 14, // 한 조가 사라진 뒤 다음 조까지(초)
    lastCall: 15, // 수송기 착륙까지 이만큼도 안 남았으면 새 조가 오지 않는다(초)
    lateral: 70, // 등장할 때 옆 간격
    spacing: 110, // 조원끼리 벌리려는 거리
    engageDistance: 460, // 조 중심이 이 안에 들어오면 교전
    regroupDistance: 1000, // 이보다 뒤처지면 화면 밖 앞쪽에서 다시 나타난다
  },
  /** 교대 사격: 둘이 멈춰 쏘는 동안 나머지는 자리를 옮긴다 */
  fire: { maxShooters: 2, swapTime: 3.4, interval: 1.1, stagger: 0.4, telegraph: 0.6, damage: 8, speed: 340, radius: 5, range: 640 },
  /**
   * 집중 사격: 예고선 여러 개가 대원 한 명에게 모인 뒤 함께 쏜다. 방향은 예고를 시작할 때 고정한다.
   * 대원은 맞은 뒤 0.75초 무적이라 한 사람에게는 한 발만 들어간다 → 한 발이 신병 체력(100)의 20%
   */
  volley: { interval: 8, telegraph: 1, minShooters: 2, maxShooters: 3, damage: 20, speed: 420 },
  /**
   * 앞서 겨누기: 분대가 움직이는 방향으로 탄이 닿을 때 있을 자리를 얼마나 앞서 겨누는가 (0 = 지금 자리, 1 = 예상 자리).
   * 예고 뒤에는 방향이 고정되므로, 예고를 보고 방향을 바꾸면 빗나간다. 일반 사격은 자리 번호가 홀수인 사람만 앞서 겨눈다
   */
  lead: { volley: 0.9, odd: 0.8, even: 0 },
  /** 후퇴: 처음 인원의 이 비율 이하가 되면 물러난다. 화면 밖으로 나가면 사라지고 다음 조에 섞여 돌아온다 */
  withdraw: { atFrac: 0.5, speedMul: 1.25, offscreen: 60 },
  /** 방패: 앞쪽 arc(라디안) 안에서 오는 총알을 막는다. 저격과 폭발은 막지 못한다. turn = 방패를 돌리는 속도(라디안/초) */
  shield: { hp: 80, arc: (Math.PI * 2) / 3, turn: 0.9 },
  /** 방패수의 산탄: 부채꼴로 알 여러 개. 한 사람에게는 무적 시간 때문에 한 알만 들어간다 */
  shotgun: { interval: 2.4, telegraph: 0.5, pellets: 5, cone: 0.6, damage: 10, speed: 360, range: 300 },
  /** 제압 사격: 고정한 방향의 부채꼴로 이어 쏜다. 안에 있으면 분대가 느려진다 */
  suppress: { interval: 6, telegraph: 0.9, shots: 12, gap: 0.14, cone: 0.44, damage: 7, speed: 400, range: 500, slow: 0.7 },
  /** 로켓: 바닥 원이 다 차면 터진다 */
  rocket: { first: 6, interval: 12, telegraph: 1.2, radius: 70, damage: 26, lead: 0.5, range: 520 },
  /** 저격: 가늘고 긴 조준선 뒤 한 발. 3초 넘게 멈춘 대원을 먼저 고른다. 쏘고 나면 relocate 초 동안 자리를 옮긴다 */
  snipe: { interval: 3.6, telegraph: 1.2, damage: 32, speed: 900, range: 760, stillSec: 3, relocate: 2.4 },
  /** 회복선: 가장 다친 동료를 초당 rate 회복. 응급수가 맞으면 block 초 끊긴다 */
  heal: { rate: 4, range: 260, block: 1 },
  /** 응급수의 연막 (조마다 한 번): 안의 응답회를 겨눈 총알이 더 퍼진다 */
  smoke: { radius: 95, sec: 6, spreadMul: 1.8 },
  /** 동시에 뜨는 큰 예고(집중 사격은 한 번으로 센다)의 상한 */
  maxBigTelegraphs: 3,
  /** 신호기에서 자료를 빼면 이 시간 동안 외계 무리 생성과 응답회 사격이 멈춘다 */
  hackSec: 8,
  /** 유인 신호기: 켜져 있는 만큼 외계 무리가 그 방향에서 온다 */
  beacon: { hp: 260, radius: 20, distMin: 650, distMax: 1050, spread: 0.45 },
  /**
   * 수석 응답자: 신호기를 켠 동안(channelSec) 제자리에서 무리를 부르고 피해를 덜 받는다. 끄면(fightSec) 직접 싸운다
   */
  chief: { channelSec: 11, fightSec: 15, crowdMul: 2.2, channelDamageMul: 0.35, attackGap: 2.6 },
  /** 정예 조 (본부): 체력 배율, 물러나지 않는다 */
  elite: { hpMul: 1.4 },
  radio: {
    arrive: '관제: 사람이다. 무장한 인원이 접근한다. 외계인이 아니다.',
    withdraw: '관제: 저들이 물러난다. 놓치면 다음 조에 섞여 돌아온다.',
    leaderDown: '관제: 조장이 쓰러졌다. 지시가 끊겼다.',
    beacons: '관제: 신호기가 외계인을 부르고 있다. 부수면 그쪽 무리가 끊긴다.',
    beaconDown: '관제: 신호기 하나가 꺼졌다. 그쪽 무리가 끊긴다.',
    beaconsClear: '관제: 신호기가 모두 꺼졌다. 이제 남은 것은 사람뿐이다.',
  },
} as const;
