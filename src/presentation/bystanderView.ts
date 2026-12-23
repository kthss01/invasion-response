// 전장의 일반인 그림 (결정 85) [잠정]. 상태를 읽기만 한다. 규칙은 src/simulation/bystanders.ts.
// - 달림(두 팔을 휘젓는다)·웅크림(머리를 감싼다)·넘어짐(엎드린다)이 실루엣으로 구별된다. 모두 어른이다.
// - 구해야 하는 시민과 헷갈리지 않게 고리·이름표·체력 띠를 붙이지 않는다.
// - 쓰러진 사람은 엎드린 채 흐려지며 사라진다. 피와 상처는 그리지 않는다.
// 그림은 아트 픽셀(2wu) 격자에 코드로 그린 자체 도안이고, 사람마다 한 번만 구워 다시 쓴다.
import { BYSTANDERS } from '../content/bystanders';
import { PIXEL } from '../content/visuals';
import type { Bystander } from '../simulation/bystanders';
import type { RunState } from '../simulation/state';
import { SKIN_TONES } from './portrait/soldierLook';

const CELL = 20;
/** 열 = 자세, 행 = 방향(아래·위·옆). 왼쪽은 옆을 뒤집어 그린다 */
export const BYSTANDER_COLS = { run: 0, cower: 4, trip: 6, rise: 7 } as const;
const COLS = 8;
const ROWS = 3;
type Facing = 0 | 1 | 2;

const OUTLINE = '#14151a';
const SHOE = '#3b332c';
const TOPS = ['#c99a3f', '#a8573f', '#5b8f86', '#d8cdb0', '#8a7aa8', '#6f8a4e', '#b7848c', '#7d868f'];
const BOTTOMS = ['#46506b', '#5c5148', '#3f4448', '#77694f'];
const HAIRS = ['#2a221d', '#5a3b24', '#8a6a3c', '#8d8f92', '#1d1e24'];
/** 서로 다른 사람 수 (그림을 구워 두는 상한) */
export const BYSTANDER_LOOKS = 40;

interface Outfit {
  skin: string;
  hair: string;
  top: string;
  bottom: string;
  /** 어깨까지 오는 머리, 긴 겉옷 */
  longHair: boolean;
  coat: boolean;
}

function outfitOf(look: number): Outfit {
  const n = look % BYSTANDER_LOOKS;
  return {
    skin: SKIN_TONES[n % SKIN_TONES.length][0],
    hair: HAIRS[(n * 3 + 1) % HAIRS.length],
    top: TOPS[n % TOPS.length],
    bottom: BOTTOMS[(n * 5 + (n >> 3)) % BOTTOMS.length],
    longHair: n % 3 === 1,
    coat: n % 5 === 2,
  };
}

function shade(hex: string, k: number): string {
  const v = parseInt(hex.slice(1), 16);
  const f = (s: number): string => Math.round(((v >> s) & 255) * k).toString(16).padStart(2, '0');
  return `#${f(16)}${f(8)}${f(0)}`;
}

/** 한 칸을 색 배열로 그린다 (DOM 없음, null = 빈칸). col = BYSTANDER_COLS 열 번호 */
export function bystanderPixels(look: number, col: number, facing: Facing): (string | null)[] {
  const px = new Array<string | null>(CELL * CELL).fill(null);
  const o = outfitOf(look);
  const dark = shade(o.top, 0.72);
  const rect = (x: number, y: number, w: number, h: number, c: string): void => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < CELL && j < CELL) px[j * CELL + i] = c;
  };
  if (col >= BYSTANDER_COLS.trip) prone(rect, o, dark, col === BYSTANDER_COLS.rise);
  else if (col >= BYSTANDER_COLS.cower) crouch(rect, o, dark, facing, col - BYSTANDER_COLS.cower);
  else running(rect, o, dark, facing, col);
  // 어두운 외곽선 (적 무리 속에서도 사람이 떨어져 보이게)
  const out = px.slice();
  for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
    if (px[y * CELL + x]) continue;
    const side = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < CELL && j < CELL && px[j * CELL + i] !== null;
    if (side(x - 1, y) || side(x + 1, y) || side(x, y - 1) || side(x, y + 1)) out[y * CELL + x] = OUTLINE;
  }
  return out;
}

type Rect = (x: number, y: number, w: number, h: number, c: string) => void;

function drawHead(rect: Rect, o: Outfit, x: number, y: number, facing: Facing): void {
  rect(x, y, 5, 5, o.skin);
  rect(x, y, 5, 2, o.hair);
  if (facing === 1) rect(x, y, 5, o.longHair ? 6 : 4, o.hair);
  else if (facing === 2) {
    rect(x, y, 2, o.longHair ? 6 : 3, o.hair);
    rect(x + 4, y + 3, 1, 1, OUTLINE);
  } else {
    if (o.longHair) {
      rect(x, y, 1, 6, o.hair);
      rect(x + 4, y, 1, 6, o.hair);
    }
    rect(x + 1, y + 3, 1, 1, OUTLINE);
    rect(x + 3, y + 3, 1, 1, OUTLINE);
  }
}

/** 달림: 네 박자. 다리가 엇갈리고 두 팔을 번갈아 높이 든다 */
function running(rect: Rect, o: Outfit, dark: string, facing: Facing, frame: number): void {
  const bob = frame % 2;
  const y = 1 + bob;
  const lead = frame < 2 ? 1 : -1;
  if (facing === 2) {
    // 옆: 몸이 앞으로 기울고 다리를 크게 벌린다
    const spread = bob ? 1 : 3;
    rect(9 - spread, y + 11, 2, 5, lead > 0 ? o.bottom : shade(o.bottom, 0.75));
    rect(9 + spread, y + 11, 2, 5, lead > 0 ? shade(o.bottom, 0.75) : o.bottom);
    rect(9 - spread - 1, y + 15, 3, 1, SHOE);
    rect(9 + spread, y + 15, 3, 1, SHOE);
    rect(7, y + 5, 6, 7, o.top);
    rect(7, y + 5, 2, 7, dark);
    if (o.coat) rect(6, y + 10, 6, 3, dark);
    rect(12, lead > 0 ? y + 4 : y + 7, 4, 2, o.top);
    rect(15, lead > 0 ? y + 3 : y + 7, 2, 2, o.skin);
    rect(4, lead > 0 ? y + 8 : y + 5, 3, 2, dark);
    drawHead(rect, o, 9, y, facing);
    return;
  }
  rect(7, y + 11, 2, lead > 0 ? 6 : 4, o.bottom);
  rect(11, y + 11, 2, lead > 0 ? 4 : 6, o.bottom);
  rect(7, y + (lead > 0 ? 16 : 14), 2, 1, SHOE);
  rect(11, y + (lead > 0 ? 14 : 16), 2, 1, SHOE);
  rect(7, y + 5, 6, 7, o.top);
  rect(11, y + 5, 2, 7, dark);
  if (o.coat) rect(6, y + 10, 8, 3, dark);
  // 팔: 한쪽은 머리 위로, 한쪽은 옆으로
  const up = lead > 0 ? 5 : 13;
  const down = lead > 0 ? 13 : 5;
  rect(up, y + 1, 2, 6, o.top);
  rect(up, y - 1, 2, 2, o.skin);
  rect(down, y + 6, 2, 4, dark);
  rect(down, y + 10, 2, 1, o.skin);
  drawHead(rect, o, 7, y, facing);
  if (facing === 0) rect(9, y + 4, 1, 1, shade(o.skin, 0.55)); // 벌린 입
}

/** 웅크림: 몸을 낮추고 두 손으로 머리를 감싼다. frame 1 은 살짝 떤다 */
function crouch(rect: Rect, o: Outfit, dark: string, facing: Facing, frame: number): void {
  const x = 5 + frame;
  rect(x + 1, 14, 3, 3, o.bottom);
  rect(x + 6, 14, 3, 3, o.bottom);
  rect(x + 1, 16, 3, 1, SHOE);
  rect(x + 6, 16, 3, 1, SHOE);
  rect(x, 10, 10, 5, o.top);
  rect(x + 7, 10, 3, 5, dark);
  drawHead(rect, o, x + 2 + (facing === 2 ? 1 : 0), 7, facing);
  rect(x, 8, 2, 4, o.top);
  rect(x + 8, 8, 2, 4, dark);
  rect(x + 1, 6, 3, 2, o.skin);
  rect(x + 6, 6, 3, 2, o.skin);
}

/** 넘어짐: 엎드려 두 팔을 앞으로 뻗었다. rise 는 한쪽 팔로 몸을 일으키는 중 */
function prone(rect: Rect, o: Outfit, dark: string, rise: boolean): void {
  const y = rise ? 9 : 12;
  rect(1, 13, 6, 2, o.bottom);
  rect(2, 15, 5, 2, shade(o.bottom, 0.75));
  rect(0, 13, 1, 2, SHOE);
  rect(1, 15, 1, 2, SHOE);
  rect(6, y, 7, 5, o.top);
  rect(6, y + 3, 7, 2, dark);
  if (rise) rect(11, 13, 2, 4, o.top);
  else rect(14, 16, 4, 1, o.top);
  if (rise) rect(11, 16, 3, 1, o.skin);
  else rect(17, 11, 2, 1, o.skin);
  if (!rise) rect(18, 16, 1, 1, o.skin);
  rect(12, y - 1, 5, 5, o.skin);
  rect(12, y - 1, 5, 2, o.hair);
  rect(12, y - 1, 2, o.longHair ? 5 : 3, o.hair);
}

const sheets = new Map<number, HTMLCanvasElement>();

function sheetOf(look: number): HTMLCanvasElement {
  const key = look % BYSTANDER_LOOKS;
  let cv = sheets.get(key);
  if (cv) return cv;
  cv = document.createElement('canvas');
  cv.width = CELL * COLS;
  cv.height = CELL * ROWS;
  const c = cv.getContext('2d')!;
  for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) {
    bystanderPixels(key, k, r as Facing).forEach((color, i) => {
      if (!color) return;
      c.fillStyle = color;
      c.fillRect(k * CELL + (i % CELL), r * CELL + Math.floor(i / CELL), 1, 1);
    });
  }
  sheets.set(key, cv);
  return cv;
}

function columnOf(p: Bystander): number {
  if (p.mode === 'cower') return BYSTANDER_COLS.cower + (Math.floor(p.modeTime * 5) % 2);
  if (p.mode === 'lost') return BYSTANDER_COLS.trip;
  if (p.mode === 'trip') return p.modeTime > BYSTANDERS.tripTime * 0.65 ? BYSTANDER_COLS.rise : BYSTANDER_COLS.trip;
  return BYSTANDER_COLS.run + (Math.floor(p.modeTime * 9 + p.id) % 4);
}

/** 적보다 아래, 바닥 표시보다 위에 그린다 (renderer.ts). 켜지 않은 런에서는 아무것도 하지 않는다 */
export function drawBystanders(ctx: CanvasRenderingContext2D, state: RunState, inView: (x: number, y: number, m: number) => boolean): void {
  const people = state.bystanders?.people;
  if (!people) return;
  const size = CELL * PIXEL.wuPerPx;
  for (const p of people) {
    if (!inView(p.x, p.y, size)) continue;
    const flat = p.mode === 'trip' || p.mode === 'lost';
    const row = flat ? 2 : Math.abs(p.dirX) > Math.abs(p.dirY) * 0.8 ? 2 : p.dirY < 0 ? 1 : 0;
    // 쓰러진 사람은 잠깐 뒤 흐려지며 사라진다
    const alpha = p.mode === 'lost' ? Math.max(0, Math.min(1, (BYSTANDERS.lostTime - p.modeTime) / 1.4)) : 1;
    ctx.globalAlpha = 0.28 * alpha;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 13, flat ? 17 : 11, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.save();
    ctx.translate(p.x, p.y);
    if (row === 2 && p.dirX < 0) ctx.scale(-1, 1);
    ctx.drawImage(sheetOf(p.look), columnOf(p) * CELL, row * CELL, CELL, CELL, -size / 2, -size / 2, size, size);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}
