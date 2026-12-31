// 비행체가 떨어진 자리 (19 문서 12절, 결정 120): 방향, 선체 중심과 크기를 장소 시드와 등급만으로 정한다.
// 바닥 그림(wilds.ts), 엄폐물(cover.ts), 몸을 막는 판정(simulation/wreckBlock.ts), 목표 배치(objectives.ts)가 같은 값을 쓴다.
// 순수 계산이며 게임 난수를 쓰지 않는다. 수치는 모두 [잠정].
import type { MissionOffer, UfoClass } from '../squad/contract';
import { rand3 } from './noise';
import { placeForMission, sceneSeed } from './places';

/** 부서진 선체가 땅에서 차지하는 타원의 반지름 (월드 단위). a = 미끄러진 방향, b = 옆 */
export const HULL_SIZE: Readonly<Record<UfoClass, { a: number; b: number }>> = {
  scoutSmall: { a: 180, b: 130 },
  scoutLarge: { a: 230, b: 170 },
  hunter: { a: 230, b: 150 },
  abductor: { a: 270, b: 240 },
  transport: { a: 360, b: 230 },
  warship: { a: 410, b: 280 },
  command: { a: 440, b: 330 },
};

/** 스토리 챕터 2처럼 등급이 적히지 않은 추락지의 비행체 */
export const DEFAULT_WRECK: UfoClass = 'scoutSmall';

/** 분대가 시작하는 곳에서 선체 가장자리까지 */
const HULL_GAP = 230;

export interface WreckSite {
  kind: 'crash' | 'debris';
  ufoClass: UfoClass;
  /** 미끄러지거나 날아온 방향 (라디안) */
  heading: number;
  /** 선체 중심 (월드 단위). 잔해 지대에는 선체가 없어 출발점이다 */
  x: number;
  y: number;
  /** 선체 타원의 반지름. 잔해 지대는 0 */
  a: number;
  b: number;
}

/** 추락 현장: 파인 자국이 출발점을 지나고, 그 끝에 선체가 있다. 화면이 옆으로 넓어 자국도 옆으로 눕는다 */
export function crashSite(seed: number, ufoClass: UfoClass = DEFAULT_WRECK): WreckSite {
  const heading = (rand3(1, 2, seed) - 0.5) * 0.8 + (rand3(3, 4, seed) < 0.5 ? 0 : Math.PI);
  const { a, b } = HULL_SIZE[ufoClass];
  return { kind: 'crash', ufoClass, heading, x: Math.cos(heading) * (HULL_GAP + a), y: Math.sin(heading) * (HULL_GAP + a), a, b };
}

/** 잔해 지대: 조각이 떨어진 띠가 출발점을 지난다 */
export function debrisField(seed: number, ufoClass: UfoClass = DEFAULT_WRECK): WreckSite {
  return { kind: 'debris', ufoClass, heading: (rand3(5, 6, seed) - 0.5) * 1.3 + (rand3(7, 8, seed) < 0.5 ? 0 : Math.PI), x: 0, y: 0, a: 0, b: 0 };
}

/** 이 작전의 추락 자리. 비행체가 떨어진 야외가 아니면 null */
export function wreckSite(m: Pick<MissionOffer, 'story' | 'chapterId' | 'origin' | 'region' | 'ufoClass'>, runSeed: number): WreckSite | null {
  const place = placeForMission(m, runSeed);
  if (place !== 'crash' && place !== 'debris') return null;
  return (place === 'crash' ? crashSite : debrisField)(sceneSeed(place, runSeed), m.ufoClass);
}

/** 자리 좌표(s = 진행 방향, d = 오른쪽 옆) → 월드 */
export function along(w: WreckSite, s: number, d: number): { x: number; y: number } {
  const c = Math.cos(w.heading);
  const n = Math.sin(w.heading);
  return { x: w.x + c * s - n * d, y: w.y + n * s + c * d };
}

/** 점이 선체 타원에 gap 만큼도 떨어져 있지 않으면 중심에서 바깥으로 밀어낸다 */
export function outsideHull(w: WreckSite, p: { x: number; y: number }, gap: number): void {
  if (w.a === 0) return;
  const c = Math.cos(w.heading);
  const n = Math.sin(w.heading);
  const u = ((p.x - w.x) * c + (p.y - w.y) * n) / (w.a + gap);
  const v = ((p.y - w.y) * c - (p.x - w.x) * n) / (w.b + gap);
  const q = Math.hypot(u, v);
  if (q >= 1) return;
  const k = q < 1e-3 ? 0 : 1 / q;
  const o = k ? along(w, u * k * (w.a + gap), v * k * (w.b + gap)) : along(w, 0, w.b + gap);
  p.x = o.x;
  p.y = o.y;
}
