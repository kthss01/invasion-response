// 비행체 탐지 그림: 밤하늘 위의 외계 비행체와, 크기를 견줄 요격기 한 대 [잠정]. contactScene.ts 가 처음 쓸 때 내려받는다.
// 기체는 공중전에서 보는 것과 같은 모형을 같은 배율(그림 1px = 월드 2)로 굽는다. 그래서 두 기체의 크기 비례가 실제 공중전과 같다.
// 마주친 적이 없는 급은 색과 겉면을 감추고 검은 윤곽만 보인다.
import { UFOS } from '../../content/airWaves';
import type { UfoClass } from '../../squad/contract';
import { pose, renderMesh } from '../air/airPixels';
import { CRAFT_CELL, craftMesh } from '../air/craftArt';
import { shadeOver, ship } from '../prologue/art/actors';
import { canvasOf, disc, glow, px, rnd, sky, stampPixels, stars, type Ctx, type Sheet } from '../prologue/art/kit';

/** 그림 높이 (그림 px). 화면에서는 두 배. 너비는 쓰는 곳이 정한다 (카드 316, 좁은 브리핑 166) */
export const CONTACT_H = 96;

/** 두 기체가 놓이는 선 */
const BASE_Y = 52;
/** 두 기체의 가운데 x: 넓은 그림 / 좁은 그림 */
const WIDE = { craft: 66, ufo: 180 } as const;
const NARROW = { craft: 28, ufo: 108 } as const;

function backdrop(s: Sheet, seed: number): void {
  sky(s, [
    [0, '#050816'],
    [0.5, '#0d1a34'],
    [0.8, '#1b3452'],
    [1, '#274a66'],
  ]);
  stars(s, 60, 16, seed);
  const { g } = s;
  // 발아래 구름 바다: 위가 밝고 아래가 어두운 덩어리
  for (let i = 0; i < 46; i++) {
    const x = rnd(i, 1, seed) * (s.w + 40) - 20;
    const y = 72 + rnd(i, 2, seed) * 24;
    const r = 4 + Math.floor(rnd(i, 3, seed) * 7);
    disc(g, x, y, r, '#162a44');
    disc(g, x - r * 0.3, y - r * 0.35, Math.round(r * 0.55), '#21405f');
  }
  // 구름 틈으로 보이는 먼 도시의 불빛
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(rnd(i, 4, seed) * s.w);
    if (rnd(i, 5, seed) > 0.45) px(g, x, 90 + Math.floor(rnd(i, 6, seed) * 5), 1, 1, rnd(i, 7, seed) > 0.5 ? '#ffc163' : '#b9783a');
  }
}

/** 크기 자: 기체 아래의 가로 눈금 (양 끝에 세로 꺾쇠) */
function ruler(g: Ctx, cx: number, half: number, color: string): void {
  const y = BASE_Y + 9;
  px(g, cx - half, y, half * 2, 1, color);
  px(g, cx - half, y - 2, 1, 5, color);
  px(g, cx + half - 1, y - 2, 1, 5, color);
}

/** 조준 꺾쇠: 네 귀퉁이 */
function brackets(g: Ctx, cx: number, cy: number, hw: number, hh: number, color: string): void {
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const x = cx + sx * hw;
      const y = cy + sy * hh;
      px(g, sx < 0 ? x : x - 5, y, 6, 1, color);
      px(g, x, sy < 0 ? y : y - 5, 1, 6, color);
    }
}

function interceptor(g: Ctx, x: number): number {
  // 기수는 오른쪽(비행체 쪽), 옆에서 살짝 내려다본 자세
  const img = renderMesh(craftMesh('interceptor', 'air-cannon', 0, 0), pose(0, 1.05, 0), CRAFT_CELL, { outline: 1, castShadow: false });
  const c = canvasOf(CRAFT_CELL, CRAFT_CELL);
  stampPixels(c.g, img.data, CRAFT_CELL, CRAFT_CELL / 2, CRAFT_CELL / 2);
  // 아군 기체는 푸른 윤곽으로만 (주인공은 비행체다)
  shadeOver(c.g, CRAFT_CELL, CRAFT_CELL, '#3f7fd0', 0.78);
  g.drawImage(c.canvas, x - CRAFT_CELL / 2, BASE_Y - 8 - CRAFT_CELL / 2);
  // 불빛 두 점: 꼬리의 분사와 날개 끝 등
  px(g, x - 15, BASE_Y - 8, 2, 1, '#ffd9a0');
  px(g, x - 17, BASE_Y - 8, 2, 1, '#f0762a');
  return 14;
}

/** 탐지 그림 한 장 (너비 w). known = 마주친 적이 있는 급 */
export function paintContact(g: Ctx, cls: UfoClass, known: boolean, w: number): void {
  const s: Sheet = { g, w, h: CONTACT_H, m: 0 };
  const { craft: CRAFT_X, ufo: UFO_X } = w < 200 ? NARROW : WIDE;
  const radius = Math.round(UFOS[cls].bossRadius / 2);
  backdrop(s, 11 + radius);
  const cy = BASE_Y - Math.round(radius * 0.62);
  if (known) {
    // 선체 아래로 새는 연두 빛
    glow(g, UFO_X, cy + 4, radius * 2.2, radius * 0.9, '#7cff6a', 0.22);
    ship(g, cls, UFO_X, cy, radius, 1.12, 0.08);
  } else {
    // 뒤에서 비치는 희미한 빛 위에 검은 윤곽만
    glow(g, UFO_X, cy, radius * 3, radius * 1.7, '#7f9fe8', 0.55);
    ship(g, cls, UFO_X, cy, radius, 1.12, 1);
  }
  brackets(g, UFO_X, cy, radius + 12, Math.round(radius * 0.62) + 8, known ? '#ffd166' : '#ff6668');
  ruler(g, UFO_X, radius, '#c8d4dc');
  ruler(g, CRAFT_X, interceptor(g, CRAFT_X), '#5aa8ff');
  // 요격기에서 비행체로 이어지는 점선 (접근 방향)
  for (let x = CRAFT_X + 22; x < UFO_X - radius - 16; x += 6) px(g, x, BASE_Y - 8, 3, 1, '#35557a');
}

/** 비행체가 요격기의 몇 배 크기인가 (지름 / 기체 길이, 반올림 한 자리) */
export function sizeRatio(cls: UfoClass): number {
  return Math.round((UFOS[cls].bossRadius / 28) * 10) / 10;
}
