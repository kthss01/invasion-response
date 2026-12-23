// 임무 물체에 붙는 작은 픽셀 그림 (순수 계산, DOM 없음): 할 일을 모양으로 알리는 표지, 본체 보호막, 전조등 빛.
import type { Pixels } from '../aliens/raster';

/** 표지 모양: 끄거나 부술 것 = 조준 꺾쇠, 지킬 것 = 방패, 치울 것 = 양옆으로 벌리는 화살표, 차량이 멈춤 = 느낌표 세모 */
const ICONS = {
  target: ['##.....##', '#.......#', '....#....', '...###...', '..#####..', '...###...', '....#....', '#.......#', '##.....##'],
  guard: ['#########', '#########', '####.####', '###...###', '####.####', '.#######.', '.#######.', '..#####..', '....#....'],
  halt: ['....#....', '...###...', '...#.#...', '..##.##..', '..##.##..', '.###.###.', '.#######.', '####.####', '#########'],
  clear: ['...#.#...', '..##.##..', '.##...##.', '###...###', '##.....##', '###...###', '.##...##.', '..##.##..', '...#.#...'],
} as const;
export type IconId = keyof typeof ICONS;
/** 색의 뜻: 노랑 = 작전 목표, 파랑 = 아군, 빨강 = 위험 (08 화면 디자인 공용 규칙) */
const ICON_COLOR: Record<IconId, number> = { target: 0xffd166, guard: 0x7cc0ff, halt: 0xff6b4a, clear: 0xffd166 };
/** 테두리 한 칸을 더한 한 변 (px) */
export const ICON_CELL = 11;

export interface Mark {
  size: number;
  px: Pixels;
}

function put(px: Pixels, o: number, c: number, a: number): void {
  px[o * 4] = c >> 16;
  px[o * 4 + 1] = (c >> 8) & 255;
  px[o * 4 + 2] = c & 255;
  px[o * 4 + 3] = a;
}

export function bakeIcon(id: IconId): Mark {
  const n = ICON_CELL;
  const px: Pixels = new Uint8ClampedArray(n * n * 4);
  const on = (x: number, y: number): boolean => ICONS[id][y - 1]?.[x - 1] === '#';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (on(x, y)) put(px, y * n + x, ICON_COLOR[id], 255);
      else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) put(px, y * n + x, 0x07070c, 255);
    }
  }
  return { size: n, px };
}

/** 본체 보호막: 밝은 테두리의 둥근 막. 안쪽은 옅어서 안의 본체가 비친다 */
export function bakeShield(rx: number, ry: number, phase: number): Mark {
  const n = Math.ceil(Math.max(rx, ry) * 2) + 4;
  const px: Pixels = new Uint8ClampedArray(n * n * 4);
  const c = n / 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5 - c) / rx;
      const v = (y + 0.5 - c) / ry;
      const d = Math.hypot(u, v);
      if (d > 1) continue;
      const o = y * n + x;
      if (d > 1 - 1.4 / rx) {
        put(px, o, 0x7fd4ff, 230);
        continue;
      }
      // 안쪽: 가장자리로 갈수록 짙은 막, 왼쪽 위 반사광, 아래에서 위로 훑는 띠
      const shine = d > 0.8 && d < 0.88 && u < -0.1 && v < -0.2;
      const sweep = (y + 24 - phase * 6) % 24 < 2;
      const dot = (x + y) % 2 === 0;
      put(px, o, shine ? 0xe8f8ff : 0x7fd4ff, shine ? 190 : d > 0.86 ? (dot ? 120 : 60) : d > 0.7 ? (dot ? 60 : 30) : sweep ? 60 : 22);
    }
  }
  return { size: n, px };
}

/** 차량 앞 바닥의 전조등 빛: 세 단으로 끊긴 따뜻한 부채꼴. quarter = 0 오른쪽, 1 아래, 2 왼쪽, 3 위 */
export function bakeBeam(quarter: number): Mark {
  const n = 96;
  const px: Pixels = new Uint8ClampedArray(n * n * 4);
  const side = quarter % 2 === 0;
  const len = side ? 44 : 34;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = x + 0.5 - n / 2;
      const dy = y + 0.5 - n / 2;
      const u = quarter === 0 ? dx : quarter === 2 ? -dx : quarter === 1 ? dy : -dy;
      const v = Math.abs(side ? dy : dx);
      const half = (side ? 3 : 5) + u * 0.32;
      if (u < 2 || u > len || v > half) continue;
      const f = (1 - u / len) * (1 - (v / half) ** 2 * 0.7) + (((x * 7 + y * 13) % 5) / 5 - 0.4) * 0.08;
      const step = f > 0.62 ? 3 : f > 0.34 ? 2 : f > 0.1 ? 1 : 0;
      if (step) put(px, y * n + x, 0xffd9a0, step * 17);
    }
  }
  return { size: n, px };
}
