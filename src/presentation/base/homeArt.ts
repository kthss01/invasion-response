// 패배·엔딩·저장 기록의 그림: 지역 상태 지도와 새벽 하늘. 모두 코드로 그린 자체 도안이다 [잠정].
// 그리기 함수는 단색 사각형만 쓰고(Pen) DOM 을 쓰지 않는다. 캔버스로 만드는 일은 artCanvas 가 한다.
import { GRID_COLS, GRID_ROWS, landGrid, regionGrid } from '../command/geo';
import type { Pen } from '../shift/scenePen';

/** 지도에 그릴 지역 하나 */
export interface WorldRegion {
  /** 0~1 */
  mapX: number;
  mapY: number;
  /** 협약을 떠났는가 */
  left: boolean;
  /** 0~5 */
  panic: number;
}

/** 새벽 하늘 크기 (도트). 화면에는 4배로 보이고, 좁은 화면에서는 양옆이 잘린다 */
export const DAWN_W = 480;
export const DAWN_H = 48;
/** 새벽 하늘의 땅 높이 (도트, 위에서부터) */
export const DAWN_GROUND = 40;

function r(p: Pen, x: number, y: number, w: number, h: number, color: string): void {
  p.fillStyle = color;
  p.fillRect(x, y, w, h);
}

/** 도트 그림 캔버스: 그린 크기 그대로 두고 화면 배율은 CSS 가 정한다 */
export function artCanvas(className: string, w: number, h: number, draw: (p: Pen) => void, alt?: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.className = className;
  c.width = w;
  c.height = h;
  if (alt) {
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', alt);
  } else c.setAttribute('aria-hidden', 'true');
  const g = c.getContext('2d');
  if (g) draw(g);
  return c;
}

/** 공포 단계별 땅 색 [윗면, 몸]: 안정(초록) → 불안(올리브) → 위기(주황) */
const STAY = [
  ['#2f6d55', '#235444'],
  ['#6f6a34', '#565126'],
  ['#96602a', '#75481f'],
] as const;

/**
 * 지역 상태 지도. 남은 지역은 공포에 따라 초록·올리브·주황이고 도시 불빛이 켜져 있다.
 * 떠난 지역은 불이 꺼진 어두운 땅에 붉은 빗금과 테두리를 두른다(색만으로 나누지 않는다).
 * step 2 면 격자를 한 칸 건너 읽어 절반 크기로 그린다(타이틀의 저장 기록).
 */
export function drawWorldState(p: Pen, regions: readonly WorldRegion[], cell: number, step = 1): void {
  const land = landGrid();
  const cells = regionGrid(regions);
  const cols = Math.ceil(GRID_COLS / step);
  const rows = Math.ceil(GRID_ROWS / step);
  r(p, 0, 0, cols * cell, rows * cell, '#071017');
  if (step === 1) {
    for (let y = 8; y < rows; y += 16) for (let x = 0; x < cols; x += 2) r(p, x * cell, y * cell, 1, 1, '#0e2230');
    for (let x = 10; x < cols; x += 20) for (let y = 0; y < rows; y += 2) r(p, x * cell, y * cell, 1, 1, '#0e2230');
  }
  const at = (x: number, y: number): number => {
    const gx = x * step;
    const gy = y * step;
    if (gx < 0 || gy < 0 || gx >= GRID_COLS || gy >= GRID_ROWS) return -1;
    const i = gy * GRID_COLS + gx;
    return land[i] ? cells[i] : -1;
  };
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const id = at(x, y);
      const region = regions[id];
      if (!region) continue;
      const top = at(x, y - 1) < 0;
      if (!region.left) {
        const tone = STAY[region.panic >= 4 ? 2 : region.panic >= 2 ? 1 : 0];
        r(p, x * cell, y * cell, cell, cell, top ? tone[0] : tone[1]);
        continue;
      }
      const edge = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)].some((n) => n !== id);
      r(p, x * cell, y * cell, cell, cell, edge ? '#b0444c' : (x + y) % 4 === 0 ? '#4a2228' : '#1a1418');
    }
  }
  // 도시: 남은 지역은 켜진 불빛, 떠난 지역은 꺼진 자리
  for (const region of regions) {
    const x = Math.floor((region.mapX * GRID_COLS) / step) * cell;
    const y = Math.floor((region.mapY * GRID_ROWS) / step) * cell;
    if (region.left) {
      r(p, x - cell, y - cell, cell * 3, cell * 3, '#0a0708');
      r(p, x, y, cell, cell, '#6a2a30');
      continue;
    }
    r(p, x - cell, y, cell * 3, cell, '#ffd166');
    r(p, x, y - cell, cell, cell * 3, '#ffd166');
    r(p, x, y, cell, cell, '#fff8dc');
  }
}

/** 새벽 하늘의 띠 [시작 줄, 색] */
const DAWN_BANDS: readonly (readonly [number, string])[] = [
  [0, '#0b1228'],
  [7, '#141a3a'],
  [13, '#262250'],
  [19, '#4a2c5e'],
  [24, '#7c3c62'],
  [28, '#b85252'],
  [32, '#e4854a'],
  [36, '#ffc06a'],
];

/** 엔딩의 새벽: 밝아 오는 하늘, 떠오르는 해, 먼 산과 도시, 기지 지붕의 안테나. 해는 가운데에 있다 */
export function drawDawn(p: Pen): void {
  const cx = DAWN_W / 2;
  DAWN_BANDS.forEach(([y, color], i) => {
    const next = DAWN_BANDS[i + 1]?.[0] ?? DAWN_GROUND;
    r(p, 0, y, DAWN_W, next - y, color);
    // 띠 사이는 한 줄을 엇갈려 찍어 잇는다
    if (i > 0) for (let x = (y % 2) * 2; x < DAWN_W; x += 4) r(p, x, y - 1, 2, 1, color);
  });
  // 스러지는 별 (위쪽에만)
  for (let i = 0; i < 46; i++) {
    const x = (i * 97 + 31) % DAWN_W;
    const y = (i * 53 + 7) % 15;
    r(p, x, y, 1, 1, i % 5 === 0 ? '#dfe7ff' : '#7f8fbe');
  }
  // 얇은 구름: 아래가 햇빛에 물든다
  for (const [x, y, w] of [[62, 22, 44], [150, 27, 30], [300, 25, 52], [384, 21, 36], [20, 30, 26], [430, 31, 30]] as const) {
    r(p, x, y, w, 1, '#5a3566');
    r(p, x + 4, y + 1, w - 10, 1, '#e58a6a');
  }
  // 해: 지평선에 반쯤 걸렸다. 앞에 선 대원들 머리 위로 올라오게 크게 그린다
  const sun = 24;
  for (let dy = -sun - 3; dy <= 0; dy++) {
    const glow = Math.round(Math.sqrt((sun + 3) ** 2 - dy * dy));
    for (let x = cx - glow + ((dy + 40) % 2); x < cx + glow; x += 2) r(p, x, DAWN_GROUND + dy, 1, 1, '#ffb866');
    if (dy < -sun) continue;
    const half = Math.round(Math.sqrt(sun * sun - dy * dy));
    r(p, cx - half, DAWN_GROUND + dy, half * 2, 1, '#ffd98a');
    if (half > 3) r(p, cx - half + 2, DAWN_GROUND + dy, half * 2 - 4, 1, '#fff3c8');
  }
  // 햇살: 해 옆으로 번지는 밝은 줄
  r(p, cx - 70, DAWN_GROUND - 2, 140, 2, '#ffe2a0');
  r(p, cx - 110, DAWN_GROUND - 1, 220, 1, '#ffd58a');
  // 먼 산
  for (let x = 0; x < DAWN_W; x++) {
    const h = Math.round(5 + 3 * Math.sin(x / 23) + 2 * Math.sin(x / 7 + 1) + Math.abs(x - cx) / 40);
    r(p, x, DAWN_GROUND - h, 1, h, '#3a2748');
  }
  // 도시 윤곽: 해 양옆으로 낮은 건물들, 창 몇 개에 불이 켜졌다
  for (let i = 0; i < 44; i++) {
    const x = 6 + i * 11 + ((i * 7) % 5);
    if (Math.abs(x - cx) < 34) continue;
    const w = 5 + ((i * 3) % 5);
    const h = 3 + ((i * 5) % 7);
    r(p, x, DAWN_GROUND - h, w, h, '#1a1426');
    r(p, x, DAWN_GROUND - h, 1, h, '#5a3348');
    if (i % 3 === 0) r(p, x + 2, DAWN_GROUND - h + 2, 1, 1, '#ffd166');
  }
  // 기지 지붕: 접시 안테나(왼쪽)와 송신탑(오른쪽)
  const dish = cx - 92;
  r(p, dish, DAWN_GROUND - 12, 1, 12, '#120e1a');
  r(p, dish - 5, DAWN_GROUND - 16, 11, 2, '#120e1a');
  r(p, dish - 3, DAWN_GROUND - 14, 7, 2, '#120e1a');
  r(p, dish + 3, DAWN_GROUND - 19, 1, 3, '#120e1a');
  r(p, dish - 5, DAWN_GROUND - 16, 11, 1, '#8a4a52');
  const mast = cx + 96;
  r(p, mast, DAWN_GROUND - 22, 1, 22, '#120e1a');
  for (let y = 4; y < 22; y += 5) r(p, mast - 2, DAWN_GROUND - y, 5, 1, '#120e1a');
  r(p, mast, DAWN_GROUND - 23, 1, 1, '#ff6668');
  // 땅: 해 쪽이 밝다
  r(p, 0, DAWN_GROUND, DAWN_W, DAWN_H - DAWN_GROUND, '#0c0a12');
  r(p, 0, DAWN_GROUND, DAWN_W, 1, '#4a2f3a');
  r(p, cx - 120, DAWN_GROUND, 240, 1, '#c98a52');
  r(p, cx - 40, DAWN_GROUND, 80, 1, '#ffe2a0');
  for (let y = 1; y < DAWN_H - DAWN_GROUND; y++) {
    const w = 60 - y * 6;
    for (let x = cx - w + (y % 2); x < cx + w; x += 2) r(p, x, DAWN_GROUND + y, 1, 1, '#4a3328');
  }
}
