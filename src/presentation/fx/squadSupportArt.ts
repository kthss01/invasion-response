// 본부 지원(squadSkillFx.ts)이 쓰는 구운 그림과 공통 도구 [잠정]: 공격기, 헬기, 드론, 상자, 낙하산, 모래주머니, 지뢰, 거치대.
// 그림은 오른쪽(+x)을 보는 벡터 도안을 방향별로 작은 캔버스에 한 번 굽고(알파를 잘라 픽셀을 또렷하게), 아트 1픽셀 = 월드 2단위로 그린다.
// 그라데이션·filter·shadowBlur 를 쓰지 않는다.
import { findSquadEmblem } from '../../content/squads';
import { PIXEL } from '../../content/visuals';
import type { RunState } from '../../simulation/state';

export const PX = PIXEL.wuPerPx;
export const TAU = Math.PI * 2;
export const snap = (v: number): number => Math.round(v / PX) * PX;
export type Ctx = CanvasRenderingContext2D;
export type InView = (x: number, y: number, m: number) => boolean;

/** 분대 표식 색: '#rrggbb' 와 'r, g, b' */
export interface Tone {
  hex: string;
  rgb: string;
}
const tones = new Map<string, Tone>();
/** 분대가 없는 런(테스트)의 색 */
const PLAIN = '#d6ebff';

export function toneOf(hex: string): Tone {
  let t = tones.get(hex);
  if (!t) tones.set(hex, (t = { hex, rgb: `${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}` }));
  return t;
}

/** 이 출격의 분대 표식 색 */
export function squadTone(state: RunState | null): Tone {
  return toneOf(findSquadEmblem(state?.launch.squadPlan?.emblem)?.color ?? PLAIN);
}

export const clamp01 = (k: number): number => Math.min(1, Math.max(0, k));
export const easeOut = (k: number): number => 1 - (1 - clamp01(k)) ** 2;
/** 0~1 의 정해진 흩뜨림 (연출 난수를 쓰지 않아 정지 화면에서도 모양이 같다) */
export const noise = (n: number): number => {
  const v = Math.sin(n * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};

const emblems = new Map<string, HTMLCanvasElement>();

/** 분대 표식을 검은 테와 함께 굽는다 (11×11) */
export function emblemCanvas(id: string, color: string): HTMLCanvasElement | null {
  const def = findSquadEmblem(id);
  if (!def) return null;
  const key = `${id}|${color}`;
  let c = emblems.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 11;
  const x = c.getContext('2d')!;
  for (const [pad, fill] of [[1, '#05080c'], [0, color]] as const) {
    x.fillStyle = fill;
    def.art.forEach((row, j) => [...row].forEach((ch, i) => ch === '#' && x.fillRect(1 + i - pad, 1 + j - pad, 1 + pad * 2, 1 + pad * 2)));
  }
  emblems.set(key, c);
  return c;
}

/** 흰 테 안에 분대 색 심지가 든 고리 (우리 편 예고의 기본 모양) */
export function toneRing(ctx: Ctx, x: number, y: number, r: number, tone: Tone, a: number, white = 5, core = 2): void {
  if (a <= 0 || r <= 0) return;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  toneStroke(ctx, tone, a, white, core);
}

/** 지금 그어 둔 경로를 검은 테, 흰 테, 분대 색 심지로 긋는다 */
export function toneStroke(ctx: Ctx, tone: Tone, a: number, white: number, core: number): void {
  if (a <= 0) return;
  ctx.strokeStyle = `rgba(4, 8, 14, ${(a * 0.5).toFixed(2)})`;
  ctx.lineWidth = white + 3;
  ctx.stroke();
  ctx.strokeStyle = `rgba(255, 255, 255, ${a.toFixed(2)})`;
  ctx.lineWidth = white;
  ctx.stroke();
  ctx.strokeStyle = `rgba(${tone.rgb}, ${a.toFixed(2)})`;
  ctx.lineWidth = core;
  ctx.stroke();
}

/** 바닥 그림자 (타원) */
export function groundShadow(ctx: Ctx, x: number, y: number, rx: number, ry: number, a: number): void {
  ctx.fillStyle = `rgba(4, 8, 14, ${a.toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
  ctx.fill();
}

// ─── 구운 그림 ───────────

const INK = '#0b1014';
type Paint = (x: Ctx, tone: string) => void;
interface ArtDef {
  /** 한 변(아트 픽셀). 돌려도 잘리지 않게 넉넉히 잡는다 */
  size: number;
  dirs: number;
  paint: Paint;
}

/** 다각형: 검은 테를 먼저 긋고 칠한다 */
function poly(x: Ctx, pts: readonly number[], fill: string, line: string | null = INK): void {
  x.beginPath();
  x.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]);
  x.closePath();
  if (line) {
    x.strokeStyle = line;
    x.lineWidth = 2;
    x.lineJoin = 'round';
    x.stroke();
  }
  x.fillStyle = fill;
  x.fill();
}
/** 위아래로 맞댄 두 다각형 */
function pair(x: Ctx, pts: readonly number[], fill: string, line: string | null = INK): void {
  poly(x, pts, fill, line);
  poly(x, pts.map((v, i) => (i % 2 ? -v : v)), fill, line);
}
function box(x: Ctx, x0: number, y0: number, w: number, h: number, fill: string, line: string | null = INK): void {
  if (line) {
    x.fillStyle = line;
    x.fillRect(x0 - 1, y0 - 1, w + 2, h + 2);
  }
  x.fillStyle = fill;
  x.fillRect(x0, y0, w, h);
}
function oval(x: Ctx, cx: number, cy: number, rx: number, ry: number, fill: string, line: string | null = INK): void {
  x.beginPath();
  x.ellipse(cx, cy, rx, ry, 0, 0, TAU);
  if (line) {
    x.strokeStyle = line;
    x.lineWidth = 2;
    x.stroke();
  }
  x.fillStyle = fill;
  x.fill();
}

/** 네 날개 드론의 몸: 팔 끝이 (±arm, ±arm) */
function quad(x: Ctx, arm: number, body: number, tone: string): void {
  x.lineCap = 'round';
  for (const [w, color] of [[4, INK], [2, '#7c8892']] as const) {
    x.strokeStyle = color;
    x.lineWidth = w;
    x.beginPath();
    x.moveTo(-arm, -arm);
    x.lineTo(arm, arm);
    x.moveTo(-arm, arm);
    x.lineTo(arm, -arm);
    x.stroke();
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) oval(x, sx * arm, sy * arm, 2, 2, '#aab4bc');
  box(x, -body, -body, body * 2, body * 2, '#c9d2d9');
  x.fillStyle = '#f2f6f8';
  x.fillRect(-body, -body, body * 2, 1);
  x.fillStyle = tone;
  x.fillRect(-1, -1, 2, 2);
}

const ARTS = {
  /** 공격기: 뒤로 젖힌 날개, 날개 아래 폭탄, 날개 끝의 분대 색 */
  plane: {
    size: 76,
    dirs: 32,
    paint(x, tone) {
      pair(x, [-22, 3, -31, 12, -35, 12, -30, 3], '#56636c');
      pair(x, [10, 3, -8, 26, -16, 26, -8, 3], '#65737d');
      pair(x, [-9, 23, -14, 23, -15, 26, -8, 26], tone, null);
      pair(x, [2, 9, -6, 9, -6, 11, 2, 11], '#2a3138', null);
      pair(x, [-1, 16, -9, 16, -9, 18, -1, 18], '#2a3138', null);
      poly(x, [34, 0, 22, -4, -24, -4, -31, -2, -31, 2, -24, 4, 22, 4], '#76858f');
      x.fillStyle = '#9aa8b1';
      x.fillRect(-22, -1, 40, 1);
      oval(x, 16, 0, 6, 2.2, '#bfe6ff');
      x.fillStyle = '#2a3138';
      x.fillRect(-33, -2, 3, 4);
    },
  },
  /** 무장 헬기: 둥근 동체, 긴 꼬리, 로켓 통을 단 짧은 날개. 큰 날개는 그릴 때 돌린다 */
  heli: {
    size: 96,
    dirs: 32,
    paint(x, tone) {
      pair(x, [-40, 0, -44, 9, -39, 9, -36, 0], '#566343');
      poly(x, [-6, -3, -42, -2, -42, 2, -6, 3], '#6a7a50');
      x.fillStyle = tone;
      x.fillRect(-30, -2, 5, 4);
      pair(x, [0, 6, 0, 18, 8, 18, 9, 6], '#5d6c47');
      pair(x, [-3, 15, 11, 15, 11, 20, -3, 20], '#262d33');
      pair(x, [10, 16, 12, 16, 12, 19, 10, 19], '#d8d2c0', null);
      oval(x, 8, 0, 17, 9, '#77895a');
      x.fillStyle = '#93a672';
      x.fillRect(-4, -5, 22, 2);
      oval(x, 18, 0, 7, 5.5, '#a9dcff');
      x.fillStyle = '#e8f6ff';
      x.fillRect(19, -3, 3, 2);
      box(x, 25, -1, 6, 2, '#262d33'); // 기수의 기총
      oval(x, 4, 0, 3, 3, '#1c2228', null);
    },
  },
  /** 자폭 드론 */
  drone: {
    size: 17,
    dirs: 1,
    paint(x, tone) {
      quad(x, 5.5, 2, tone);
    },
  },
  /** 큰 드론 (실내의 폭격·기총·수송 드론): 앞에 총열 */
  bigDrone: {
    size: 30,
    dirs: 16,
    paint(x, tone) {
      box(x, 5, -1, 8, 2, '#262d33');
      quad(x, 9, 4, tone);
      x.fillStyle = '#4a545d';
      x.fillRect(-2, -2, 4, 4);
      x.fillStyle = tone;
      x.fillRect(-1, -1, 2, 2);
    },
  },
  /** 보급 상자 (닫힘) */
  crate: {
    size: 18,
    dirs: 1,
    paint(x, tone) {
      box(x, -7, -6, 14, 12, '#5d6b3f');
      x.fillStyle = '#7b8a55';
      x.fillRect(-7, -6, 14, 2);
      x.fillStyle = '#39442a';
      x.fillRect(-4, -6, 2, 12);
      x.fillRect(2, -6, 2, 12);
      x.fillStyle = tone;
      x.fillRect(-7, 2, 14, 2);
      x.fillStyle = '#f2f6f8';
      x.fillRect(-1, -3, 2, 4);
      x.fillRect(-2, -2, 4, 2);
    },
  },
  /** 열린 상자: 양옆으로 젖힌 뚜껑과 속의 탄 */
  crateOpen: {
    size: 26,
    dirs: 1,
    paint(x, tone) {
      box(x, -12, -5, 5, 10, '#6c7a49');
      box(x, 7, -5, 5, 10, '#6c7a49');
      box(x, -7, -6, 14, 12, '#5d6b3f');
      x.fillStyle = '#161b12';
      x.fillRect(-5, -4, 10, 8);
      x.fillStyle = '#f0c65a';
      for (let i = 0; i < 4; i++) x.fillRect(-4 + i * 2.5, -3, 1.5, 3);
      x.fillStyle = '#c98f3a';
      for (let i = 0; i < 4; i++) x.fillRect(-4 + i * 2.5, 1, 1.5, 2);
      x.fillStyle = tone;
      x.fillRect(-7, 5, 14, 1);
    },
  },
  /** 위에서 본 낙하산: 흰 천과 분대 색 천이 번갈아 */
  chute: {
    size: 34,
    dirs: 1,
    paint(x, tone) {
      oval(x, 0, 0, 15, 15, '#eef2f4');
      for (let i = 0; i < 8; i += 2) {
        x.beginPath();
        x.moveTo(0, 0);
        x.arc(0, 0, 14.5, (i / 8) * TAU + 0.39, ((i + 1) / 8) * TAU + 0.39);
        x.closePath();
        x.fillStyle = tone;
        x.fill();
      }
      x.strokeStyle = 'rgba(11, 16, 20, 0.45)';
      x.lineWidth = 1;
      x.beginPath();
      x.arc(0, 0, 9, 0, TAU);
      x.stroke();
      oval(x, 0, 0, 2.5, 2.5, '#1c2228', null);
    },
  },
  /** 땅에 내려앉은 낙하산 */
  chuteFlat: {
    size: 30,
    dirs: 1,
    paint(x, tone) {
      poly(x, [-12, -2, -6, -7, 3, -5, 11, -7, 13, 0, 8, 5, -2, 4, -9, 7], '#dfe5e8');
      poly(x, [-6, -7, 3, -5, -2, 4, -9, 7, -8, 0], tone, null);
      x.strokeStyle = 'rgba(11, 16, 20, 0.5)';
      x.lineWidth = 1;
      x.beginPath();
      x.moveTo(-10, 0);
      x.lineTo(11, -2);
      x.moveTo(3, -5);
      x.lineTo(1, 4);
      x.stroke();
    },
  },
  /** 모래주머니 세 덩이 (가로로 길다) */
  bag: {
    size: 24,
    dirs: 16,
    paint(x) {
      for (const cx of [-7, 0, 7]) oval(x, cx, 1.5, 4.2, 3.2, '#9c8557');
      for (const cx of [-3.5, 3.5]) oval(x, cx, -1.5, 4.2, 3.2, '#b9a274');
      x.fillStyle = '#d6c398';
      for (const cx of [-3.5, 3.5]) x.fillRect(cx - 2, -3.5, 4, 1);
    },
  },
  /** 지뢰 (등은 그릴 때 얹는다) */
  mine: {
    size: 11,
    dirs: 1,
    paint(x) {
      oval(x, 0, 0, 4, 4, '#3c444c');
      oval(x, 0, 0, 2, 2, '#22282e', null);
    },
  },
  /** 기관총 거치대: 삼각대, 분대 색 방패, 총열 */
  gun: {
    size: 30,
    dirs: 16,
    paint(x, tone) {
      x.lineCap = 'round';
      for (const [w, color] of [[3.4, INK], [1.4, '#8d99a3']] as const) {
        x.strokeStyle = color;
        x.lineWidth = w;
        x.beginPath();
        for (const [ex, ey] of [[-9, 0], [3, -7], [3, 7]]) {
          x.moveTo(-1, 0);
          x.lineTo(ex, ey);
        }
        x.stroke();
      }
      box(x, -6, 3, 5, 4, '#5d6b3f');
      box(x, -5, -2, 9, 4, '#b4bec6');
      box(x, 4, -1, 9, 2, '#2a3138');
      box(x, 2, -5, 2, 10, tone);
    },
  },
} satisfies Record<string, ArtDef>;

export type ArtId = keyof typeof ARTS;

const baked = new Map<string, HTMLCanvasElement>();

function bake(id: ArtId, dir: number, tone: string, shadow: boolean): HTMLCanvasElement {
  const key = `${id}|${dir}|${tone}|${shadow ? 1 : 0}`;
  let c = baked.get(key);
  if (c) return c;
  const def: ArtDef = ARTS[id];
  c = document.createElement('canvas');
  c.width = c.height = def.size;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.translate(def.size / 2, def.size / 2);
  x.rotate((dir / def.dirs) * TAU);
  def.paint(x, tone);
  // 번진 가장자리를 잘라 픽셀을 또렷하게. 그림자는 모양만 검게 남긴다
  const img = x.getImageData(0, 0, def.size, def.size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const on = d[i + 3] >= 120;
    d[i + 3] = on ? 255 : 0;
    if (shadow && on) [d[i], d[i + 1], d[i + 2]] = [4, 8, 14];
  }
  x.putImageData(img, 0, 0);
  baked.set(key, c);
  return c;
}

/** 구운 그림을 (x, y) 가운데에 angle 방향으로 그린다. shadow 면 검은 모양만 (알파는 부르는 쪽이 globalAlpha 로) */
export function drawArt(ctx: Ctx, id: ArtId, x: number, y: number, angle: number, tone: Tone, shadow = false): void {
  const def: ArtDef = ARTS[id];
  const dir = def.dirs === 1 ? 0 : ((Math.round((angle / TAU) * def.dirs) % def.dirs) + def.dirs) % def.dirs;
  const w = def.size * PX;
  ctx.drawImage(bake(id, dir, shadow ? '' : tone.hex, shadow), snap(x) - w / 2, snap(y) - w / 2, w, w);
}
