// 작전 정의가 이름으로 고르는 실내 맵 (chapters.ts ChapterDef.interior). 배치·크기는 모두 [잠정]이다.
// 기지 방어전처럼 상황마다 다른 맵은 여기 넣지 않고 RunLaunch.interior 로 직접 넘긴다.
import { Rng } from '../core/rng';
import type { UfoClass } from '../squad/contract';
import { landingMap } from './landingMaps';
import { UFO_NAMES } from './ufos';
import { InteriorBuilder, YARD, type InteriorLayout } from '../interior/layout';

/** landing:등급 = 불시착한 비행체 (마당과 선체를 함께 둔 맵, content/landingMaps.ts) */
export type InteriorId = 'ship' | `landing:${UfoClass}`;

/** 맵 시드 소금: 전투·목표 난수와 다른 난수열 */
const SALT = 0x51ab37c5;

/**
 * 내려앉은 외계 비행체 (docs/design/11-missions-and-maps.md 3.1).
 * 착륙장 → 선체 틈 → 입구 → 위아래 두 방과 가운데 통로 → 갈림방 → 격문 → 조종실.
 * 두 방과 통로가 고리로 이어져 막다른 길 없이 돌 수 있다. 시드에 따라 위아래가 뒤집히고 기계 자리가 달라진다.
 */
function ship(seed: number): InteriorLayout {
  const rng = new Rng((seed ^ SALT) >>> 0);
  const COLS = 86;
  const ROWS = 54;
  const b = new InteriorBuilder(COLS, ROWS);
  const flip = rng.next() < 0.5;
  /** 위아래 뒤집기: 높이 h 인 것의 위쪽 줄 */
  const fy = (cy: number, h = 1): number => (flip ? ROWS - cy - h : cy);
  const room = (id: string, cx: number, cy: number, w: number, h: number, ch?: typeof YARD) => b.room(id, cx, fy(cy, h), w, h, ch);
  const hall = (cx: number, cy: number, w: number, h: number) => b.hall(cx, fy(cy, h), w, h);
  const block = (cx: number, cy: number, w: number, h: number) => b.block(cx, fy(cy, h), w, h);
  const cover = (cx: number, cy: number, w: number, h: number, kind: 'barrier' | 'sandbag' = 'barrier') => b.cover(cx, fy(cy, h), w, h, kind);
  const spawn = (id: string, cx: number, cy: number, weight = 1) => b.spawn(id, cx, fy(cy), { weight });

  room('yard', 1, 17, 20, 20, YARD);
  hall(21, 24, 2, 6); // 선체의 찢어진 틈
  room('entry', 23, 19, 14, 16);
  hall(27, 16, 6, 3);
  room('engine', 22, 2, 24, 14);
  hall(27, 35, 6, 3);
  room('lab', 22, 38, 24, 14);
  hall(37, 24, 10, 6); // 가운데 통로
  room('junction', 47, 19, 12, 16);
  hall(46, 6, 10, 6);
  hall(50, 12, 6, 7);
  hall(46, 42, 10, 6);
  hall(50, 35, 6, 7);
  b.door({ id: 'bulkhead', cx: 59, cy: fy(24, 6), w: 2, h: 6, open: false }); // 잠긴 격문
  room('bridge', 61, 16, 24, 22);

  // 임무 자리: 제어반은 방 안쪽 깊은 곳, 지휘 개체는 조종실 안쪽
  b.room('engine-console', 41, fy(11), 1, 1);
  b.room('lab-console', 41, fy(49), 1, 1);
  b.room('command-seat', 79, fy(26), 1, 1);

  // 기계와 기둥: 방마다 정해진 후보 자리 가운데서 고른다. 벽·문에서 4칸 넘게 띄워 길이 막히지 않는다
  const spots = (cy: number): [number, number][] => rng.shuffle([[27, cy], [33, cy + 2], [39, cy]]) as [number, number][];
  for (const [x, y] of spots(6).slice(0, 2)) block(x, y, 3, 2);
  for (const [x, y] of spots(43).slice(0, 2)) block(x, y, 2, 3);
  for (const [x, y] of [[67, 21], [67, 31], [77, 21], [77, 31]]) block(x, y, 2, 2);

  // 적 탄만 막는 낮은 엄폐물
  cover(17, 21, 1, 3, 'sandbag');
  cover(17, 30, 1, 3, 'sandbag');
  cover(29, 22, 3, 1);
  cover(29, 31, 3, 1);
  cover(52, 26, 1, 2);
  cover(64, 24, 1, 2);
  cover(64, 28, 1, 2);
  cover(72, 26, 1, 2);

  // 환기구와 해치
  for (const [id, cx, cy] of [['engine', 23, 3], ['lab', 23, 39]] as const) {
    spawn(`${id}-a`, cx, cy);
    spawn(`${id}-b`, cx + 21, cy);
    spawn(`${id}-c`, cx, cy + 11);
    spawn(`${id}-d`, cx + 21, cy + 11);
  }
  spawn('entry-a', 24, 20);
  spawn('entry-b', 35, 33);
  spawn('junction-a', 48, 20, 1.5);
  spawn('junction-b', 57, 20, 1.5);
  spawn('junction-c', 48, 33, 1.5);
  spawn('junction-d', 57, 33, 1.5);
  spawn('bridge-a', 62, 17);
  spawn('bridge-b', 83, 17);
  spawn('bridge-c', 62, 36);
  spawn('bridge-d', 83, 36);
  spawn('yard-a', 2, 18, 0.6);
  spawn('yard-b', 2, 35, 0.6);
  spawn('yard-c', 19, 18, 0.6);
  spawn('yard-d', 19, 35, 0.6);
  return b.build('ship', 14, 26, { cx: 6, cy: 26 });
}

const landings = Object.fromEntries((Object.keys(UFO_NAMES) as UfoClass[]).map((u) => [`landing:${u}`, (seed: number) => landingMap(u, seed)])) as Record<`landing:${UfoClass}`, (seed: number) => InteriorLayout>;

export const INTERIORS: Record<InteriorId, (seed: number) => InteriorLayout> = { ship, ...landings };
