// 전장의 일반인 데이터 (결정 85): 분대 둘레에서 도망치다 일부는 쓰러지는 분위기 역할. 보상도 불이익도 없다.
// 구해야 하는 시민(objectives.ts)과는 다른 사람들이다. 이름과 수치는 모두 [잠정]이다. 규칙은 src/simulation/bystanders.ts.
import type { PlaceId } from '../terrain/places';

/** 화면 표시명 [잠정] */
export const BYSTANDER_NAME = '일반인';

/** 장소에 있을 만한 사람 수: 많음 · 보통 · 적음 · 없음 */
export type BystanderDensity = 'crowd' | 'some' | 'few' | 'none';

/**
 * 장소별 일반인 [잠정]. 사는 곳과 일하는 곳에만 나온다.
 * 챕터 1 = suburb, 2 = crash, 3 = forest, 4 = downtown, 5 = outpost, 6 = nest, 7 = source (terrain/places.ts).
 * 실내 맵(비행체 안), 기지 방어전, 비밀 작전에는 장소와 상관없이 나오지 않는다.
 */
export const BYSTANDER_PLACES: Readonly<Record<PlaceId, BystanderDensity>> = {
  downtown: 'crowd',
  suburb: 'some',
  industrial: 'few',
  research: 'few',
  farmland: 'few',
  crash: 'few', // 잔해가 떨어진 동네의 주민
  debris: 'few',
  forest: 'none',
  outpost: 'none',
  nest: 'none',
  source: 'none',
};

export const BYSTANDERS = {
  /** 시작할 때 보이는 수와 작전 중 한 번에 나타나는 수 */
  count: {
    crowd: { start: 10, wave: 5 },
    some: { start: 7, wave: 4 },
    few: { start: 4, wave: 2 },
  } as Record<Exclude<BystanderDensity, 'none'>, { start: number; wave: number }>,
  /** 동시에 있을 수 있는 수, 작전 중 나타나는 횟수, 첫 번째까지와 그 뒤의 간격(초) */
  maxAlive: 14,
  waves: 6,
  firstWave: [18, 28] as const,
  waveGap: [28, 45] as const,
  /** 작전 중 나타나는 무리는 분대에서 이 거리 범위에 있는 적의 쪽에서 쫓기며 들어온다 */
  chasedFrom: [450, 950] as const,
  /** 시작 자리: 분대 곁과 앞쪽 (분대 중심에서의 거리) */
  startNear: [150, 270] as const,
  startAhead: [300, 540] as const,
  radius: 8,
  speed: 88,
  /** 용기를 얻은 뒤의 속도. 대원이 braveRadius 안에 오면 얻고 화면 밖까지 유지한다 */
  braveSpeed: 120,
  braveRadius: 110,
  /** 적을 보고 달아나는 거리, 웅크린 사람이 못 견디고 뛰쳐나가는 거리 */
  fearRadius: 210,
  boltRadius: 80,
  /** 적이 멀어진 뒤에도 계속 뛰는 시간(초) */
  linger: 1.4,
  /** 숨을 엄폐물을 찾는 거리 */
  hideReach: 190,
  /** 숨는 사람의 비율. 가까운 엄폐물이 없으면 그 자리에 웅크린다. 나머지는 분대 쪽으로 온다 */
  hiderShare: 0.4,
  /** 달아나다 넘어질 확률(초당)과 엎어져 있는 시간(초) */
  tripPerSec: 0.15,
  tripTime: 1.2,
  /** 적에게 처음 닿으면 넘어지고, 이 시간(초) 뒤에 다시 닿으면 쓰러진다. 그 사이에 분대가 구할 틈이 있다 */
  graceTime: 0.9,
  /** 쓰러진 뒤 사라질 때까지(초) */
  lostTime: 2.6,
  /** 용기를 얻은 사람은 화면 가장자리에서 이만큼 더 나가면 대피한 것이다 */
  exitMargin: 40,
  /** 나머지는 분대에서 이만큼 멀어져야 대피한 것이다. 분대가 두고 간 사람은 그때까지 계속 쫓긴다 */
  farAway: 950,
  /**
   * 일반인을 노리는 적. 기본 군중 가운데 번호가 hunterEvery 의 배수인 적만, 가까이(seekRadius) 있고 대원보다 일반인이 가까울 때.
   * 동시에 maxHunters 와 살아 있는 적의 hunterShare 가운데 작은 쪽까지, 한 마리가 한 번만 huntTime 초 동안 쫓는다.
   */
  hunterEvery: 4,
  seekRadius: 300,
  maxHunters: 8,
  hunterShare: 0.15,
  perPerson: 2,
  huntTime: 5,
} as const;
