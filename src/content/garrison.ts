// 기지 방어전의 아군 방어조와 대군 (결정 83) [수치는 모두 잠정]. 지금은 테스트 모드에서만 나온다.
// 아군은 시간을 버는 사람들이다: 화력을 낮게 두어, 플레이어 분대가 간 곳에서 승부가 나게 한다.
import type { EnemyKind, SpawnSegment } from './balance';

/** guard = 경비 인력 (끝나면 흩어진다), reserve = 출격하지 않은 대원 */
export type AllyKind = 'guard' | 'reserve';

/** 함께 움직이는 한 조. arriveSec 가 0 이면 처음부터 있고, 아니면 그 시각에 온다 */
export interface GarrisonGroupDef {
  id: string;
  kind: AllyKind;
  name: string;
  size: number;
  arriveSec: number;
}

export interface AllyStats {
  hp: number;
  speed: number;
  /** 한 발 피해, 점사 발 수와 간격(초), 점사 사이(초) */
  damage: number;
  burst: number;
  burstInterval: number;
  cooldown: number;
  range: number;
  spread: number; // 흩어짐 표준편차(rad)
  magazine: number;
  reloadTime: number;
}

export const ALLY_STATS: Readonly<Record<AllyKind, AllyStats>> = {
  guard: { hp: 150, speed: 175, damage: 5, burst: 2, burstInterval: 0.1, cooldown: 1.1, range: 340, spread: 0.1, magazine: 20, reloadTime: 2.4 },
  reserve: { hp: 190, speed: 190, damage: 6, burst: 3, burstInterval: 0.09, cooldown: 1.1, range: 370, spread: 0.08, magazine: 24, reloadTime: 2 },
};

export const ALLY = {
  radius: 12,
  shotSpeed: 680,
  shotRadius: 4,
  invulnTime: 0.75,
  bleedTime: 40,
  /** 쓰러진 아군을 일으키는 데 걸리는 시간(초)과 일어났을 때의 체력 비율. 플레이어 분대는 이 거리 안에 있으면 언제나 일으킨다 */
  helpRadius: 80,
  reviveTime: 5,
  reviveHp: 0.6,
  /** 장치에서 침입 지점 쪽으로 이만큼 나가 선다. 옆 사람과의 간격 */
  postDistance: 130,
  spacing: 46,
  /** 플레이어 분대가 이만큼 가까이 오면 비켜선다 */
  yieldRadius: 38,
  /** 적이 이 거리 안의 아군만 노린다 */
  noticeRange: 420,
} as const;

/** 싸움의 틀마다 나오는 조. 침공이 깊어지면(기지: 마지막 막 앞의 숨 고르기) 지원조가 온다 */
export const GARRISON: Readonly<Record<'room' | 'base', readonly GarrisonGroupDef[]>> = {
  room: [
    { id: 'guard', kind: 'guard', name: '경비조', size: 4, arriveSec: 0 },
    { id: 'reserve', kind: 'reserve', name: '대기조', size: 4, arriveSec: 40 },
  ],
  base: [
    { id: 'guard', kind: 'guard', name: '경비조', size: 4, arriveSec: 0 },
    { id: 'reserve', kind: 'reserve', name: '대기조', size: 4, arriveSec: 0 },
    { id: 'support', kind: 'guard', name: '지원조', size: 4, arriveSec: 226 },
  ],
};

export interface HordeDef {
  /** 생성률 배율. 늘어난 몫은 모두 무리 적이다 (갑주·원거리 적의 수는 그대로) */
  rateMul: number;
  hpMul: number;
  damageMul: number;
  maxActive: number;
  crowd: readonly EnemyKind[];
  /** 물결: every 초마다 앞의 surge 초에 share 만큼을 몰아서 내보낸다 (총수는 그대로) */
  wave: { every: number; surge: number; share: number };
}

export const HORDE: HordeDef = { rateMul: 5, hpMul: 0.45, damageMul: 0.7, maxActive: 500, crowd: ['chaser', 'runner'], wave: { every: 15, surge: 4, share: 0.7 } };

/** 생성 일정을 대군으로 바꾼다: 무리 적의 비중만 올려 나머지 종류의 초당 수를 지키고, 구간을 물결로 나눈다 */
export function hordeSchedule(schedule: readonly SpawnSegment[], h: HordeDef): SpawnSegment[] {
  const { every, surge, share } = h.wave;
  return schedule.flatMap((seg) => {
    const weights = { ...seg.weights };
    const kinds = Object.keys(weights) as (keyof typeof weights)[];
    const isCrowd = (k: string): boolean => (h.crowd as readonly string[]).includes(k);
    const total = kinds.reduce((n, k) => n + (weights[k] ?? 0), 0);
    const crowd = kinds.reduce((n, k) => n + (isCrowd(k) ? (weights[k] ?? 0) : 0), 0);
    if (crowd <= 0) return [{ ...seg, weights }];
    const mul = (total * h.rateMul - (total - crowd)) / crowd;
    for (const k of kinds) if (isCrowd(k)) weights[k] = (weights[k] ?? 0) * mul;
    // 구간 길이에 맞춰 물결 수를 정해, 마지막 물결이 잘리지 않게 한다
    const n = Math.max(1, Math.round((seg.to - seg.from) / every));
    const len = (seg.to - seg.from) / n;
    const rate = seg.rate * h.rateMul;
    const out: SpawnSegment[] = [];
    // weights 는 구간마다 복사한다: 위협도 보정(launch.ts)이 구간마다 제자리에서 곱하므로 함께 쓰면 거듭 곱해진다
    for (let i = 0; i < n; i++) {
      const from = seg.from + len * i;
      out.push({ ...seg, from, to: from + surge, rate: (rate * share * len) / surge, weights: { ...weights } });
      out.push({ ...seg, from: from + surge, to: i === n - 1 ? seg.to : from + len, rate: (rate * (1 - share) * len) / (len - surge), weights: { ...weights } });
    }
    return out;
  });
}
