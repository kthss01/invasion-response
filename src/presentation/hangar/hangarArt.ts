// 격납고 그림 (결정 89): 비스듬히 내려다본 격납고 안. 벽의 발진문, 천장 등, 바닥 표시, 칸마다 선 기체와 정비 장비를 그린다.
// 격납고 화면(hangarScene)과 지휘소의 발진 장면이 함께 쓴다. 순수 계산이며 DOM 을 쓰지 않는다. 자체 제작 그림이다.
// 그림 1px 은 화면에서 정수 배(2 또는 3)로 키운다. 크기·색·자리는 모두 [잠정].
import { Plate, blueprint } from '../art/paint';
import { CRAFT_CAMERAS, renderCraftPicture, renderCraftShadow, project, GEAR_Z, type CraftPicture, type CraftPictureLook } from './craftView';

/** 그림 높이와 벽·바닥 경계 (그림 px) */
export const HANGAR_H = 200;
export const HANGAR_WALL = 84;
/** 이보다 좁게 그리지 않는다 */
export const HANGAR_MIN_W = 560;
/** 발진문 크기 */
export const DOOR_W = 92;
export const DOOR_H = 58;
const DOOR_TOP = HANGAR_WALL - DOOR_H;
/** 기체 원점이 서는 바닥 높이 */
const STAND_Y = 146;

export type HangarBayState = 'ready' | 'repairing' | 'rearming' | 'order' | 'empty';

export interface HangarBayView {
  state: HangarBayState;
  look?: CraftPictureLook;
  /** 제작 진행 0~1 (order) */
  progress?: number;
  /** 발진문이 열린 정도 0~1 (발진 장면용) */
  door?: number;
}

const C = {
  ink: '#07090d',
  wall0: '#121923',
  wall1: '#18222d',
  wall2: '#1f2b38',
  wall3: '#2a3948',
  seam: '#0d131b',
  steel0: '#2b3640',
  steel1: '#3d4b57',
  steel2: '#566673',
  steel3: '#7c8d99',
  floor0: '#20272e',
  floor1: '#272f37',
  floor2: '#2f3841',
  floor3: '#3a444d',
  floor4: '#47525b',
  line: '#d6a43c',
  lineDim: '#8f7433',
  white: '#aeb9bf',
  lamp: '#ffd9a0',
  lampHi: '#fff3d6',
  red: '#ff6668',
  green: '#6cf08a',
  amber: '#ffd166',
  blue: '#5aa8ff',
  orange: '#c8642c',
  orangeHi: '#e88a46',
  orangeLo: '#7e3b18',
  sky0: '#0d1a33',
  sky1: '#16294a',
  sky2: '#274470',
} as const;

const STATE_LIGHT: Record<HangarBayState, string> = { ready: C.green, repairing: C.red, rearming: C.amber, order: C.blue, empty: '#3a4650' };

function rnd(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 칸 가운데 x 좌표. 넓은 화면에서는 가운데로 모은다 */
export function bayCenters(w: number, n: number): number[] {
  const pitch = Math.min(178, (w - 8) / Math.max(1, n));
  return Array.from({ length: n }, (_, i) => Math.round(w / 2 + (i - (n - 1) / 2) * pitch));
}

/** 칸 폭 (그림 px). 화면이 누르는 자리를 만들 때 쓴다 */
export function bayPitch(w: number, n: number): number {
  return Math.min(178, (w - 8) / Math.max(1, n));
}

/** 비스듬히 본 상자: 윗면은 밝게, 앞면은 어둡게. (x, y) 는 앞면 아래 왼쪽 */
function crate(p: Plate, x: number, y: number, w: number, d: number, h: number, top: string, front: string, edge: string = C.ink): void {
  p.rect(x - 1, y - h - d - 1, w + 2, h + d + 2, edge);
  p.rect(x, y - h - d, w, d, top);
  p.rect(x, y - h, w, h, front);
  p.rect(x, y - h, w, 1, top);
  p.rect(x + 1, y, w + 2, 2, C.ink, 0.4);
}

const DIGITS: Record<string, string> = { '1': '010110010010111', '2': '110001010100111', '3': '110001010001110', '4': '101101111001001', '5': '111100110001110', '6': '011100111101111' };
function digit(p: Plate, ch: string, x: number, y: number, k: number, color: string, ky = k, a = 1): void {
  const bits = DIGITS[ch];
  if (!bits) return;
  for (let i = 0; i < 15; i++) if (bits[i] === '1') p.rect(x + (i % 3) * k, y + Math.floor(i / 3) * ky, k, ky, color, a);
}

/** 정비공 (높이 13px 안팎). face -1 왼쪽, 1 오른쪽 */
export function mechanic(p: Plate, x: number, y: number, face: -1 | 1, suit: 0 | 1 | 2 = 0, arms: 'down' | 'work' = 'down'): void {
  const [a, b] = [['#c8642c', '#8a4219'], ['#4d6a86', '#324860'], ['#6b7a45', '#48532c']][suit];
  p.rect(x - 3, y, 7, 2, C.ink, 0.45);
  p.rect(x - 3, y - 14, 6, 15, C.ink);
  p.rect(x - 2, y - 4, 1, 4, b);
  p.rect(x + 1, y - 4, 1, 4, b);
  p.rect(x - 2, y - 9, 4, 5, a);
  p.rect(face > 0 ? x - 2 : x + 1, y - 9, 1, 5, b);
  p.rect(x - 1, y - 12, 2, 3, '#d9a67e');
  p.rect(x - 2, y - 13, 4, 2, suit === 0 ? '#ffd166' : '#dfe6ea');
  if (arms === 'work') {
    p.rect(face > 0 ? x + 2 : x - 5, y - 9, 3, 3, C.ink);
    p.rect(face > 0 ? x + 2 : x - 4, y - 8, 2, 1, a);
    p.rect(face > 0 ? x + 4 : x - 5, y - 8, 1, 1, '#d9a67e');
  }
}

/** 발진문. open 0~1 만큼 위로 말려 올라가고 밤하늘과 유도등이 보인다 */
function launchDoor(p: Plate, cx: number, n: number, state: HangarBayState, open: number): void {
  const x = cx - DOOR_W / 2;
  // 문틀
  p.rect(x - 6, DOOR_TOP - 10, DOOR_W + 12, DOOR_H + 10, C.ink);
  p.rect(x - 5, DOOR_TOP - 9, DOOR_W + 10, 8, C.steel1);
  p.rect(x - 5, DOOR_TOP - 9, DOOR_W + 10, 1, C.steel3);
  p.rect(x - 5, DOOR_TOP - 1, 4, DOOR_H + 1, C.steel1);
  p.rect(x - 5, DOOR_TOP - 1, 1, DOOR_H + 1, C.steel3);
  p.rect(x + DOOR_W + 1, DOOR_TOP - 1, 4, DOOR_H + 1, C.steel0);
  for (let y = DOOR_TOP + 4; y < HANGAR_WALL - 4; y += 12) {
    p.rect(x - 4, y, 2, 1, C.ink);
    p.rect(x + DOOR_W + 2, y, 2, 1, C.ink);
  }
  // 문 안쪽: 밤하늘과 발진로
  if (open > 0) {
    for (let y = 0; y < DOOR_H; y++) p.rect(x, DOOR_TOP + y, DOOR_W, 1, y < 16 ? C.sky0 : y < 30 ? C.sky1 : y < 40 ? C.sky2 : C.floor0);
    for (let i = 0; i < 16; i++) p.set(x + 3 + rnd(i, n) * (DOOR_W - 6), DOOR_TOP + 2 + rnd(n, i + 9) * 28, '#cfe0ff', 0.4 + rnd(i, 3) * 0.6);
    for (let i = 0; i < 5; i++) {
      const s = 6 + i * 8;
      p.rect(cx - s, DOOR_TOP + 41 + i * 4, 2, 1, C.amber);
      p.rect(cx + s - 1, DOOR_TOP + 41 + i * 4, 2, 1, C.amber);
    }
  }
  // 문짝
  const shut = Math.round(DOOR_H * (1 - Math.max(0, Math.min(1, open))));
  for (let y = 0; y < shut; y++) {
    const v = (y + DOOR_H - shut) % 8;
    p.rect(x, DOOR_TOP + y, DOOR_W, 1, v === 0 ? C.steel1 : v === 7 ? C.seam : v < 4 ? C.wall3 : C.wall2);
  }
  if (shut > 16) {
    // 문짝에 칠한 번호와 아래쪽 경고 띠
    digit(p, String(n), cx - 9, DOOR_TOP + shut - 44, 6, '#8fa0ac', 6, 0.55);
    for (let i = 0; i < DOOR_W; i++) for (let j = 0; j < 5; j++) p.set(x + i, DOOR_TOP + shut - 6 + j, (i + j) % 10 < 5 ? C.line : '#1a1c1e');
  }
  p.rect(x, DOOR_TOP + shut, DOOR_W, 1, C.ink);
  // 상태등과 번호판
  p.rect(cx - 9, DOOR_TOP - 8, 18, 7, C.ink);
  digit(p, String(n), cx - 6, DOOR_TOP - 7, 1, C.white);
  p.rect(cx, DOOR_TOP - 6, 7, 3, STATE_LIGHT[state]);
  p.rect(cx, DOOR_TOP - 6, 7, 1, '#ffffff', state === 'empty' ? 0 : 0.35);
}

/** 벽의 잔 장비 (문 사이 기둥) */
function wallPillar(p: Plate, x: number, k: number): void {
  p.rect(x - 7, 14, 14, HANGAR_WALL - 14, C.ink);
  p.rect(x - 6, 14, 12, HANGAR_WALL - 14, C.steel0);
  p.rect(x - 6, 14, 2, HANGAR_WALL - 14, C.steel2);
  p.rect(x + 4, 14, 2, HANGAR_WALL - 14, C.wall0);
  for (let y = 22; y < HANGAR_WALL - 6; y += 14) p.rect(x - 2, y, 4, 1, C.ink);
  if (k % 3 === 0) {
    // 소화전함
    p.rect(x - 5, 52, 10, 14, C.ink);
    p.rect(x - 4, 53, 8, 12, '#a8222d');
    p.rect(x - 4, 53, 8, 1, '#f0666d');
    p.rect(x - 1, 57, 3, 4, '#ffd9d9');
  } else if (k % 3 === 1) {
    // 제어반
    p.rect(x - 5, 48, 10, 18, C.ink);
    p.rect(x - 4, 49, 8, 16, '#24323f');
    p.rect(x - 3, 51, 6, 4, '#2a7f92');
    p.rect(x - 3, 52, 4, 1, '#9fe8ff');
    p.rect(x - 3, 58, 1, 1, C.green);
    p.rect(x - 1, 58, 1, 1, C.amber);
    p.rect(x + 1, 58, 1, 1, C.red);
  } else {
    // 감긴 호스
    p.disc(x, 56, 5, 5, C.ink);
    p.disc(x, 56, 4, 4, '#b06a2c');
    p.disc(x, 56, 2, 2, C.steel0);
    p.rect(x + 3, 58, 1, 16, '#b06a2c');
  }
}

/** 천장 등과 바닥에 떨어지는 빛 */
function lampLight(p: Plate, cx: number, on: number): void {
  p.rect(cx - 17, 12, 34, 5, C.ink);
  p.rect(cx - 16, 12, 32, 3, C.steel1);
  p.rect(cx - 15, 15, 30, 1, on > 0.5 ? C.lampHi : '#5a5648');
  p.rect(cx - 10, 6, 1, 6, C.ink);
  p.rect(cx + 9, 6, 1, 6, C.ink);
  if (on <= 0) return;
  // 벽에 걸리는 빛기둥: 두 단으로 끊는다
  for (let y = 16; y < HANGAR_WALL; y++) {
    const half = 16 + (y - 16) * 0.62;
    p.rect(cx - half, y, half * 2, 1, C.lamp, 0.045 * on);
    if (half > 24) p.rect(cx - half * 0.55, y, half * 1.1, 1, C.lamp, 0.04 * on);
  }
}

/** 빈 배경: 벽, 문, 천장, 바닥, 칸 표시. bays 가 문 상태와 등을 정한다 */
export function renderHangarBackground(w: number, bays: readonly HangarBayView[]): Plate {
  const p = new Plate(w, HANGAR_H);
  const centers = bayCenters(w, bays.length);
  const pitch = bayPitch(w, bays.length);
  // ── 벽 ──
  p.rect(0, 0, w, HANGAR_WALL, C.wall1);
  for (let x = 0; x < w; x += 24) {
    p.rect(x, 0, 1, HANGAR_WALL, C.seam);
    p.rect(x + 1, 0, 1, HANGAR_WALL, C.wall2);
  }
  p.rect(0, 46, w, 1, C.seam);
  p.rect(0, 47, w, 1, C.wall2);
  // 벽을 따라가는 배관
  for (const [y, c, hi] of [[20, C.steel0, C.steel2], [24, '#5a3420', '#9a5a34']] as const) {
    p.rect(0, y - 1, w, 4, C.ink);
    p.rect(0, y, w, 2, c);
    p.rect(0, y, w, 1, hi);
  }
  // 바닥 가까운 벽은 어둡다
  p.rect(0, HANGAR_WALL - 8, w, 8, C.wall0);
  p.rect(0, HANGAR_WALL - 1, w, 1, C.ink);
  // ── 천장 트러스 ──
  p.rect(0, 0, w, 11, C.wall0);
  p.rect(0, 0, w, 2, C.steel0);
  p.rect(0, 9, w, 2, C.steel0);
  p.rect(0, 9, w, 1, C.steel1);
  for (let x = 0; x < w; x++) {
    const k = x % 20;
    const y = k < 10 ? 2 + Math.round(k * 0.7) : 9 - Math.round((k - 10) * 0.7);
    p.set(x, y, C.steel1);
    p.set(x, y + 1, C.ink);
  }
  // ── 바닥 ──
  const tones = [C.floor0, C.floor1, C.floor2, C.floor3, C.floor4].map((c) => parseInt(c.slice(1), 16));
  for (let x = 0; x < w; x++) {
    // 등 아래만 밝다. 가장 가까운 등 하나만 본다
    let near = 0;
    centers.forEach((cx, i) => {
      if (Math.abs(x - cx) < Math.abs(x - centers[near])) near = i;
    });
    const on = bays[near].state === 'empty' ? 0.25 : 1;
    const dx = ((x - centers[near]) / 74) ** 2;
    for (let y = HANGAR_WALL; y < HANGAR_H; y++) {
      // 밝기 단계를 끊고 경계는 점으로 흩뜨린다
      const lit = Math.max(0, on * (1.25 - Math.sqrt(dx + ((y - STAND_Y) / 48) ** 2)));
      const v = lit * 2.6 + (((x + y) & 1) - 0.5) * 0.5 + (rnd(x >> 1, y >> 1) - 0.5) * 0.35;
      const c = tones[v > 2.2 ? 4 : v > 1.5 ? 3 : v > 0.75 ? 2 : v > 0.1 ? 1 : 0];
      const o = (y * w + x) * 4;
      p.data[o] = c >> 16;
      p.data[o + 1] = (c >> 8) & 255;
      p.data[o + 2] = c & 255;
      p.data[o + 3] = 255;
    }
  }
  for (let y = HANGAR_WALL + 16; y < HANGAR_H; y += 20) p.rect(0, y, w, 1, C.ink, 0.35);
  for (let x = 14; x < w; x += 40) p.rect(x, HANGAR_WALL, 1, HANGAR_H - HANGAR_WALL, C.ink, 0.25);
  p.rect(0, HANGAR_WALL, w, 3, C.ink, 0.5);
  // 기름 얼룩
  for (let i = 0; i < w / 40; i++) p.disc(rnd(i, 1) * w, HANGAR_WALL + 14 + rnd(i, 2) * 96, 3 + rnd(i, 3) * 6, 1 + rnd(i, 4) * 2, C.ink, 0.22);

  // ── 칸 ──
  bays.forEach((b, i) => {
    const cx = centers[i];
    const n = i + 1;
    launchDoor(p, cx, n, b.state, b.door ?? 0);
    lampLight(p, cx, b.state === 'empty' ? 0.15 : 1);
    // 발진 유도선과 칸 테두리
    const half = Math.round(Math.min(78, pitch / 2 - 5));
    for (let y = HANGAR_WALL + 4; y < HANGAR_H - 6; y += 10) p.rect(cx - 1, y, 2, 6, C.white, 0.5);
    const line = b.state === 'empty' ? C.lineDim : C.line;
    for (const s of [-1, 1]) {
      const x = s < 0 ? cx - half : cx + half - 2;
      p.rect(x, HANGAR_WALL + 6, 2, HANGAR_H - HANGAR_WALL - 14, line, 0.85);
      for (const y of [HANGAR_WALL + 6, HANGAR_H - 10]) p.rect(s < 0 ? x : x - 10, y, 12, 2, line, 0.85);
    }
    // 앞쪽 바닥 번호: 비스듬히 보이므로 세로를 줄인다
    digit(p, String(n), cx - half + 6, HANGAR_H - 26, 4, line, 3, 0.9);
  });
  // ── 기둥 ──
  const gaps = [centers[0] - pitch / 2, ...centers.map((c) => c + pitch / 2)];
  gaps.forEach((x, i) => {
    if (x > 6 && x < w - 6) wallPillar(p, Math.round(x), i);
  });
  // 칸 밖의 넓은 화면: 관제실 창과 쌓아 둔 짐
  const side = centers[0] - pitch / 2;
  if (side > 50) {
    for (const s of [0, 1]) {
      const x = Math.round(s ? w - side / 2 : side / 2);
      const hw = Math.min(34, Math.round(side / 2 - 14));
      p.rect(x - hw - 2, 32, hw * 2 + 4, 24, C.ink);
      p.rect(x - hw, 34, hw * 2, 20, '#5e4a26');
      p.rect(x - hw, 34, hw * 2, 9, '#b98e48');
      for (let k = -hw; k < hw; k += 11) p.rect(x + k, 34, 1, 20, C.ink);
      p.rect(x - 8, 42, 5, 12, C.ink);
      p.rect(x - 7, 40, 3, 3, C.ink);
      p.rect(x + 9, 44, 5, 10, C.ink);
      p.rect(x + 10, 42, 3, 3, C.ink);
    }
  }
  return p;
}

/** 기체를 가리지 않는 앞뒤 소품. front 는 기체 앞에, 아니면 뒤에 그린다 */
function bayProps(p: Plate, cx: number, half: number, b: HangarBayView, front: boolean): void {
  const L = cx - half;
  const R = cx + half;
  if (!front) {
    if (b.state === 'ready') {
      crate(p, R - 22, 104, 15, 5, 8, C.steel2, C.steel1); // 공구 수레
      p.rect(R - 20, 97, 11, 1, C.red);
      p.rect(R - 20, 100, 11, 1, C.ink);
    }
    if (b.state === 'repairing') {
      // 노란 정비대와 사다리
      crate(p, R - 34, 122, 26, 9, 22, '#e0b04a', '#8f6a22');
      for (let y = 104; y < 121; y += 5) p.rect(R - 32, y, 22, 1, C.ink, 0.6);
      p.rect(R - 34, 84, 1, 8, '#ffd27a');
      p.rect(R - 9, 84, 1, 8, '#ffd27a');
      p.rect(R - 34, 84, 26, 1, '#ffd27a');
      mechanic(p, R - 20, 97, -1, 0, 'work');
    }
    if (b.state === 'rearming') {
      crate(p, L + 8, 104, 18, 6, 7, '#6b7a45', '#48532c'); // 탄약 상자
      p.rect(L + 11, 99, 5, 3, C.amber);
      mechanic(p, L + 36, 106, 1, 2, 'down');
    }
    if (b.state === 'order') {
      // 문 모양 기중기
      for (const x of [L + 6, R - 10]) {
        p.rect(x - 1, 60, 6, 70, C.ink);
        p.rect(x, 60, 4, 69, C.orange);
        p.rect(x, 60, 1, 69, C.orangeHi);
        p.rect(x - 2, 127, 8, 3, C.steel1);
      }
      p.rect(L + 3, 56, half * 2 - 6, 9, C.ink);
      p.rect(L + 4, 57, half * 2 - 8, 7, C.orange);
      p.rect(L + 4, 57, half * 2 - 8, 2, C.orangeHi);
      for (let x = L + 10; x < R - 10; x += 9) p.rect(x, 60, 5, 3, C.orangeLo);
      p.rect(cx + 14, 64, 1, 34, C.steel3);
      p.rect(cx + 10, 64, 9, 5, C.steel1);
      p.rect(cx + 12, 98, 5, 3, C.amber);
    }
    if (b.state === 'empty') {
      crate(p, R - 30, 112, 20, 8, 12, '#5a5240', '#3c3629'); // 덮개 씌운 상자
      crate(p, R - 24, 97, 12, 5, 7, '#6b6250', '#484133');
    }
    return;
  }
  if (b.state === 'ready') {
    // 고임목과 전원선
    p.rect(cx - 27, 181, 7, 3, C.line);
    p.rect(cx - 27, 183, 7, 1, C.lineDim);
  }
  if (b.state === 'repairing') {
    crate(p, L + 28, 188, 16, 6, 8, C.orangeHi, C.orange);
    p.rect(L + 30, 182, 5, 2, C.ink);
    // 떼어 낸 외판
    p.rect(L + 50, 183, 15, 5, C.ink);
    p.rect(L + 51, 183, 13, 4, '#87a0b8');
    p.rect(L + 51, 183, 13, 1, '#bcd0df');
    mechanic(p, cx + 30, 184, -1, 1, 'work');
  }
  if (b.state === 'rearming') {
    // 미사일 수레
    crate(p, R - 46, 186, 34, 7, 4, C.steel2, C.steel0);
    for (const [k, y] of [[0, 172], [4, 177]] as const) {
      p.rect(R - 46 + k, y - 1, 30, 6, C.ink);
      p.rect(R - 45 + k, y, 22, 4, '#e6edf0');
      p.rect(R - 45 + k, y + 3, 22, 1, '#98a4ad');
      p.rect(R - 23 + k, y, 4, 4, '#c23842');
      p.rect(R - 19 + k, y + 1, 2, 2, '#ff5d6c');
    }
    p.rect(R - 43, 186, 4, 3, C.ink);
    p.rect(R - 20, 186, 4, 3, C.ink);
    mechanic(p, R - 52, 188, 1, 0, 'work');
  }
  if (b.state === 'order') {
    crate(p, L + 30, 189, 20, 7, 9, '#8a6a3c', '#5e4524'); // 부품 상자
    crate(p, L + 44, 179, 14, 6, 8, '#9a7848', '#6b502b');
    mechanic(p, R - 24, 182, -1, 1, 'work');
  }
  if (b.state === 'empty') {
    for (const x of [cx - 16, cx + 14]) {
      p.rect(x - 3, 168, 7, 2, C.ink);
      p.rect(x - 1, 161, 3, 7, C.orange);
      p.rect(x - 1, 164, 3, 1, '#f2f4f4');
    }
  }
}

function blitCraft(p: Plate, src: CraftPicture, x: number, y: number, a = 1): void {
  for (let j = 0; j < src.h; j++) {
    for (let i = 0; i < src.w; i++) {
      const o = (j * src.w + i) * 4;
      if (!src.data[o + 3]) continue;
      const px = x - src.ox + i;
      const py = y - src.oy + j;
      if (px < 0 || py < 0 || px >= p.w || py >= p.h) continue;
      const t = (Math.round(py) * p.w + Math.round(px)) * 4;
      for (let k = 0; k < 3; k++) p.data[t + k] = src.data[o + k] * a + p.data[t + k] * (1 - a);
      p.data[t + 3] = 255;
    }
  }
}

/** 만드는 중인 기체: 뒤에서부터 진행한 만큼만 실물이고 나머지는 도면 선이다 */
function underConstruction(src: CraftPicture, progress: number): CraftPicture {
  const plate = new Plate(src.w, src.h);
  plate.data.set(src.data);
  const plan = blueprint(plate);
  const cut = src.h * (0.12 + 0.88 * Math.max(0, Math.min(1, progress)));
  const data = new Uint8ClampedArray(src.data.length);
  for (let y = 0; y < src.h; y++) {
    const real = y < cut;
    for (let x = 0; x < src.w; x++) {
      const o = (y * src.w + x) * 4;
      if (!src.data[o + 3]) continue;
      if (Math.abs(y - cut) < 1) data.set([255, 179, 71, 255], o);
      else if (real) data.set(src.data.subarray(o, o + 4), o);
      else if (plan.data[o + 3] > 200 || (x + y) % 2 === 0) data.set([plan.data[o] * 0.8, plan.data[o + 1] * 0.85, plan.data[o + 2], 255], o);
    }
  }
  return { ...src, data };
}

const pictures = new Map<string, { body: CraftPicture; shadow: CraftPicture }>();
/** 같은 겉모습은 한 번만 굽는다 */
function bayCraft(look: CraftPictureLook): { body: CraftPicture; shadow: CraftPicture } {
  const key = JSON.stringify([look.hullType, look.weapon, look.missile ?? null, look.missileReady ?? true, look.modules ?? [], look.slot ?? 0, look.damage ?? 0]);
  let hit = pictures.get(key);
  if (!hit) {
    hit = { body: renderCraftPicture(look, CRAFT_CAMERAS.bay), shadow: renderCraftShadow(look, CRAFT_CAMERAS.bay) };
    if (pictures.size > 40) pictures.clear();
    pictures.set(key, hit);
  }
  return hit;
}

/** 다리가 바닥에 닿을 때 기체 원점의 화면 높이 */
const LIFT = project(CRAFT_CAMERAS.bay, [0, 0, GEAR_Z])[1];

/** 칸 하나의 기체와 소품을 배경 위에 그린다 */
export function drawHangarBay(p: Plate, index: number, count: number, b: HangarBayView): void {
  const cx = bayCenters(p.w, count)[index];
  const half = Math.round(Math.min(78, bayPitch(p.w, count) / 2 - 5));
  bayProps(p, cx, half, b, false);
  if (b.look && b.state !== 'empty') {
    const pic = bayCraft(b.look);
    blitCraft(p, pic.shadow, cx + 5, STAND_Y - LIFT + 2, b.state === 'order' ? 0.25 : 0.5);
    blitCraft(p, b.state === 'order' ? underConstruction(pic.body, b.progress ?? 0) : pic.body, cx, STAND_Y - LIFT);
  }
  bayProps(p, cx, half, b, true);
}

/** 격납고 한 장 (배경 + 모든 칸) */
export function renderHangar(w: number, bays: readonly HangarBayView[]): Plate {
  const p = renderHangarBackground(w, bays);
  bays.forEach((b, i) => drawHangarBay(p, i, bays.length, b));
  return p;
}
