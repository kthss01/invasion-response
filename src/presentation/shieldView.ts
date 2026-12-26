// 들고 서는 방패의 그림 (simulation/shield.ts). 상태를 읽기만 한다. gearView.ts 가 부른다.
// - 든 모습: 판정과 같은 자리·폭(shieldPlate)에 두께와 높이가 있는 판. 바깥 면에는 관찰창과 가로 띠, 안쪽 면에는 손잡이.
//   위(화면 뒤)를 향하면 대원 뒤에(Under), 아래·옆을 향하면 대원 앞에(Over) 그린다. 뒤에 그린 판도 적에게 묻히지 않게 Over 에서 대원 자리만 비우고 한 번 더 그린다.
// - 방탄 방패는 군청·회색에 흰 띠, 갑주 방패는 보랏빛 갈색 껍질에 뼈색 띠와 두 뿔.
// - 내구가 줄면 금이 늘고 판 바깥에 내구 칸이 보인다. 깨진 동안에는 접은 판을 메고 발밑 점선이 차오른다.
// - 밀기: 판이 툭 나갔다 오고(bashLeft) 앞에 부채꼴이 퍼진다. 강타는 reach 까지 여는 큰 부채꼴.
// 아군 것이므로 하늘색·흰색을 쓰고 빨강과 그라데이션은 쓰지 않는다. 난수는 연출용(kit)만 쓴다.
import { PIXEL } from '../content/visuals';
import { shieldPlate, shieldUp, type ShieldGuard, type ShieldId } from '../simulation/shield';
import type { GameEvent, RunState, Soldier } from '../simulation/state';
import type { FxKit } from './fx/kit';
import { visualSettings } from './visualSettings';

const PX = PIXEL.wuPerPx;
const snap = (v: number): number => Math.round(v / PX) * PX;
type InView = (x: number, y: number, m: number) => boolean;
type Ctx = CanvasRenderingContext2D;

const INK = '#11161a';
const SKY = '#7fd4ff';

interface Look {
  face: string;
  faceLight: string;
  side: string;
  inside: string;
  rim: string;
  band: string;
  glass: string;
  glint: string;
  /** 판의 높이 */
  h: number;
  chips: readonly string[];
}

const LOOKS: Record<ShieldId, Look> = {
  riot_shield: { face: '#34558f', faceLight: '#5b7fc0', side: '#22365c', inside: '#2b3646', rim: '#aab4c2', band: '#f4f8fb', glass: '#0c1826', glint: SKY, h: 26, chips: ['#34558f', '#aab4c2', '#f4f8fb'] },
  carapace_shield: { face: '#7a4a5e', faceLight: '#a87f96', side: '#432b3a', inside: '#3a2731', rim: '#8a6a58', band: '#e8dbb6', glass: '#160d16', glint: '#c79bff', h: 28, chips: ['#6d4659', '#99708a', '#e8dbb6'] },
};

/** 대원의 몸 가운데에서 판의 발밑까지 (판은 땅에 선다). 아래를 향하면 더 내려 머리와 어깨가 판 위로 보인다 */
const feet = (dy: number): number => 6 + 5 * Math.max(0, dy);
/**
 * 그림의 판이 향한 쪽. 옆을 향한 판은 모서리만 보여 가는 막대가 되므로, 바깥 면이 조금 보이게 화면 앞쪽으로 살짝 돌려 그린다.
 * 판의 가운데와 폭은 판정 그대로다.
 */
function facing(g: ShieldGuard): [number, number] {
  const y = g.dirY + 0.3 * (1 - Math.abs(g.dirY));
  const n = Math.hypot(g.dirX, y) || 1;
  return [g.dirX / n, y / n];
}
/** 그림의 판 두께 절반 */
const THICK = 3.5;

/** 금: 면 좌표 (t -1~1, h 0~1). 내구가 줄수록 앞에서부터 더 그린다 */
const CRACKS: readonly (readonly (readonly [number, number])[])[] = [
  [[-0.62, 1], [-0.5, 0.72], [-0.6, 0.54]],
  [[0.4, 0], [0.3, 0.28], [0.46, 0.44]],
  [[0.72, 1], [0.6, 0.8], [0.74, 0.6], [0.62, 0.46]],
  [[-0.2, 0], [-0.32, 0.22], [-0.14, 0.4]],
  [[-0.5, 0.72], [-0.22, 0.62], [0.04, 0.7]],
  [[0.3, 0.28], [0.04, 0.34], [-0.14, 0.4]],
];

// ─── 표현 전용 기억: 이벤트에는 방향·종류가 없어 마지막으로 그린 모습을 적어 둔다 ───
interface Seen {
  x: number;
  y: number;
  dx: number;
  dy: number;
  itemId: ShieldId;
  up: boolean;
  /** 다시 든 시각 (펴지는 동작) */
  riseAt: number;
}
interface Wave {
  x: number;
  y: number;
  dx: number;
  dy: number;
  reach: number;
  slam: boolean;
  /** 시작 시각. -1 이면 다음에 그릴 때 정한다 */
  at: number;
}
const seen = new Map<number, Seen>();
const waves: Wave[] = [];
let lastAt = 0;

function remember(state: RunState, at: number): void {
  if (at < lastAt - 0.5) {
    seen.clear(); // 새 작전
    waves.length = 0;
  }
  lastAt = at;
  for (const s of state.squad) {
    const g = s.gear?.guard;
    if (!g) continue;
    const up = shieldUp(s) !== null;
    const old = seen.get(s.index);
    seen.set(s.index, { x: s.x, y: s.y, dx: g.dirX, dy: g.dirY, itemId: g.itemId, up, riseAt: old && !old.up && up ? at : (old?.riseAt ?? -9) });
  }
  for (const w of waves) if (w.at < 0) w.at = at;
}

// ─── 든 판 ───
interface Frame {
  /** 판의 발밑 가운데 */
  x: number;
  y: number;
  /** 판이 뻗는 쪽, 향한 쪽 */
  ux: number;
  uy: number;
  dx: number;
  dy: number;
  half: number;
  h: number;
  /** 보이는 큰 면의 발밑 가운데 */
  fx: number;
  fy: number;
  /** 바깥 면이 보이는가 */
  front: boolean;
}

function frame(state: RunState, s: Soldier, g: ShieldGuard, at: number): Frame {
  const p = shieldPlate(state, s, g);
  const L = LOOKS[g.itemId];
  // 밀치는 동작: 툭 나갔다가 끝에서 돌아온다
  const bash = g.bashLeft > 0 ? (g.bashLeft > 0.22 ? 15 : 9) * Math.min(1, g.bashLeft / 0.1) : 0;
  // 다시 들 때 펴진다
  const rise = Math.min(1, Math.max(0, (at - (seen.get(s.index)?.riseAt ?? -9)) / 0.2));
  const [dx, dy] = facing(g);
  const x = snap(p.x + g.dirX * bash);
  const y = snap(p.y + g.dirY * bash + feet(g.dirY));
  const front = dy >= 0;
  const k = front ? THICK : -THICK;
  return { x, y, ux: -dy, uy: dx, dx, dy, half: p.half * (0.35 + 0.65 * rise), h: L.h * (0.5 + 0.5 * rise), fx: x + dx * k, fy: y + dy * k, front };
}

function poly(ctx: Ctx, color: string, pts: readonly number[]): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  ctx.fill();
}

/** 바닥의 네모(가운데, 긴 쪽 절반, 두께 절반)를 h0 에서 h1 까지 세운 덩어리의 윤곽 */
function prism(ctx: Ctx, f: Frame, half: number, thick: number, h0: number, h1: number, color: string): void {
  const [ex, ey, nx, ny] = [f.ux * half, f.uy * half, f.dx * thick, f.dy * thick];
  const c = [f.x - ex - nx, f.y - ey - ny, f.x + ex - nx, f.y + ey - ny, f.x + ex + nx, f.y + ey + ny, f.x - ex + nx, f.y - ey + ny];
  poly(ctx, color, [c[0], c[1] - h0, c[2], c[3] - h0, c[4], c[5] - h0, c[6], c[7] - h0]);
  poly(ctx, color, [c[0], c[1] - h1, c[2], c[3] - h1, c[4], c[5] - h1, c[6], c[7] - h1]);
  for (let i = 0; i < 8; i += 2) {
    const j = (i + 2) % 8;
    poly(ctx, color, [c[i], c[i + 1] - h0, c[j], c[j + 1] - h0, c[j], c[j + 1] - h1, c[i], c[i + 1] - h1]);
  }
}

/** 보이는 면 위의 네모 (t -1~1, h 는 높이 비율) */
function onFace(ctx: Ctx, f: Frame, t0: number, t1: number, h0: number, h1: number, color: string): void {
  const [ax, ay, bx, by] = [f.fx + f.ux * f.half * t0, f.fy + f.uy * f.half * t0, f.fx + f.ux * f.half * t1, f.fy + f.uy * f.half * t1];
  poly(ctx, color, [ax, ay - h0 * f.h, bx, by - h0 * f.h, bx, by - h1 * f.h, ax, ay - h1 * f.h]);
}

function plate(ctx: Ctx, state: RunState, s: Soldier, g: ShieldGuard, at: number): void {
  const f = frame(state, s, g, at);
  const L = LOOKS[g.itemId];
  const max = state.balance.gear.shield.kinds[g.itemId].hp;
  const worn = 1 - g.hp / max;
  const lit = g.flash > 0;
  // 아군 것임을 알리는 하늘색 겉테: 희끄무레한 무리 속에서도 판의 윤곽이 선다. 막은 순간에는 희게 번쩍인다
  prism(ctx, f, f.half + PX * 2, THICK + PX * 2, -PX * 2, f.h + PX * 2, g.flash > 0.1 ? '#ffffff' : SKY);
  prism(ctx, f, f.half + PX, THICK + PX, -PX, f.h + PX, INK);
  prism(ctx, f, f.half, THICK, 0, f.h, L.side);
  // 윗면: 테와 띠 색 한 줄 (옆에서 봐도 어느 방패인지 보인다)
  const top = { ...f, y: f.y - f.h };
  prism(ctx, top, f.half, THICK, 0, 0, L.rim);
  prism(ctx, top, f.half - PX, THICK * 0.4, 0, 0, L.band);
  if (f.front) {
    onFace(ctx, f, -1, 1, 0, 1, L.face);
    onFace(ctx, f, -1, 1, 0.9, 1, L.faceLight);
    if (g.itemId === 'riot_shield') {
      onFace(ctx, f, -1, 1, 0, 0.1, L.rim);
      onFace(ctx, f, -1, 1, 0.34, 0.52, L.band); // 흰 띠
      onFace(ctx, f, -0.5, 0.5, 0.6, 0.88, L.rim); // 관찰창 틀
      onFace(ctx, f, -0.42, 0.42, 0.65, 0.83, L.glass);
      onFace(ctx, f, -0.34, -0.1, 0.72, 0.79, L.glint);
      for (const t of [-0.8, 0.8]) onFace(ctx, f, t - 0.05, t + 0.05, 0.16, 0.24, L.rim);
    } else {
      // 껍질 세 장을 겹쳐 댔다
      for (const [t0, t1] of [[-1, -0.38], [-0.32, 0.32], [0.38, 1]] as const) {
        onFace(ctx, f, t0, t1, 0, 0.3, L.side);
        onFace(ctx, f, t0, t1, 0.3, 0.37, L.faceLight);
        onFace(ctx, f, t0 + 0.08, t1 - 0.08, 0.42, 0.54, L.band); // 뼈색 띠 (마디)
      }
      onFace(ctx, f, -0.38, 0.38, 0.64, 0.88, L.band);
      onFace(ctx, f, -0.3, 0.3, 0.69, 0.83, L.glass);
      onFace(ctx, f, -0.22, -0.04, 0.74, 0.79, L.glint);
    }
  } else {
    // 안쪽 면: 손잡이 둘과 팔 받침
    onFace(ctx, f, -1, 1, 0, 1, L.inside);
    onFace(ctx, f, -1, 1, 0.86, 1, L.band);
    onFace(ctx, f, -1, -0.9, 0, 0.86, L.face);
    onFace(ctx, f, 0.9, 1, 0, 0.86, L.face);
    onFace(ctx, f, -0.4, 0.4, 0.5, 0.6, L.rim);
    onFace(ctx, f, -0.4, -0.3, 0.26, 0.6, L.rim);
    onFace(ctx, f, 0.3, 0.4, 0.26, 0.6, L.rim);
  }
  if (g.itemId === 'carapace_shield') {
    // 두 뿔: 윤곽만 봐도 갑주 방패
    for (const t of [-0.82, 0.82]) {
      onFace(ctx, f, t - 0.14, t + 0.14, 1, 1.2, INK);
      onFace(ctx, f, t - 0.07, t + 0.07, 1, 1.13, L.band);
    }
  }
  // 금과 이 빠진 자리
  const n = Math.min(CRACKS.length, Math.ceil(worn * CRACKS.length - 0.01));
  if (n > 0) {
    ctx.strokeStyle = f.front ? '#080b0f' : '#0d1115';
    ctx.lineWidth = PX;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      CRACKS[i].forEach(([t, h], j) => {
        const [x, y] = [f.fx + f.ux * f.half * t, f.fy + f.uy * f.half * t - h * f.h];
        if (j === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
    }
    ctx.stroke();
    if (worn > 0.6) {
      onFace(ctx, f, -0.7, -0.54, 0.86, 1.04, INK);
      onFace(ctx, f, 0.64, 0.8, 0.9, 1.04, INK);
    }
  }
  if (lit) {
    // 초당 여러 번 막으므로 켜졌다 바로 옅어진다
    ctx.globalAlpha = Math.min(1, g.flash / 0.16) * (visualSettings().reduceMotion ? 0.5 : 0.9);
    onFace(ctx, f, -1, 1, 0, 1, '#ffffff');
    prism(ctx, top, f.half, THICK, 0, 0, '#ffffff');
    ctx.globalAlpha = 1;
  }
  if (g.bashLeft > 0) shoveMarks(ctx, f, g.bashLeft);
}

/** 밀치는 순간 판 앞의 짧은 충격선 (판과 함께 나간다) */
function shoveMarks(ctx: Ctx, f: Frame, left: number): void {
  ctx.globalAlpha = Math.min(1, left / 0.12);
  ctx.fillStyle = '#ffffff';
  for (const t of [-0.7, 0, 0.7]) {
    const d = THICK + 6 + (t === 0 ? 4 : 0);
    const [x, y] = [f.x + f.ux * f.half * t + f.dx * d, f.y + f.uy * f.half * t + f.dy * d - f.h * 0.45];
    for (let k = 0; k < 3; k++) ctx.fillRect(snap(x + f.dx * k * PX * 2) - PX, snap(y + f.dy * k * PX * 2) - PX, PX * 2, PX * 2);
  }
  ctx.globalAlpha = 1;
}

/** 내구 칸: 판 바깥쪽. 가득 찼으면 그리지 않는다 */
function wearCells(ctx: Ctx, state: RunState, s: Soldier, g: ShieldGuard, at: number): void {
  const max = state.balance.gear.shield.kinds[g.itemId].hp;
  if (g.hp >= max - 0.01) return;
  const p = shieldPlate(state, s, g);
  const L = LOOKS[g.itemId];
  const n = max / 2;
  const w = PX * 3;
  const x = snap(p.x + g.dirX * 14 - (n * w) / 2);
  const y = snap(behind(g) ? p.y + feet(g.dirY) - L.h - PX * 6 : p.y + feet(g.dirY) + Math.max(0, g.dirY) * 4 + PX * 4);
  const full = Math.ceil(g.hp / 2 - 0.01);
  const low = g.hp / max <= 0.3;
  ctx.fillStyle = INK;
  ctx.fillRect(x - PX, y - PX, n * w + PX, PX * 4);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = i >= full ? '#2c3848' : low && !visualSettings().reduceMotion && Math.floor(at * 6) % 2 === 0 ? '#ffffff' : low ? '#dff3ff' : SKY;
    ctx.fillRect(x + i * w, y, w - PX, PX * 2);
  }
}

/** 깨졌거나 손이 없을 때: 접은 판을 어깨 뒤에 멘다 */
function folded(ctx: Ctx, s: Soldier, g: ShieldGuard): void {
  const L = LOOKS[g.itemId];
  const side = g.dirX > 0 ? -1 : 1;
  const [x, y] = [snap(s.x + side * 11), snap(s.y - 12)];
  ctx.fillStyle = INK;
  ctx.fillRect(x - PX * 3, y - PX * 5, PX * 6, PX * 10);
  ctx.fillStyle = L.inside;
  ctx.fillRect(x - PX * 2, y - PX * 4, PX * 4, PX * 8);
  ctx.fillStyle = L.face;
  ctx.fillRect(x - PX * 2, y - PX * 4, PX * 2, PX * 8);
  ctx.fillStyle = L.band;
  ctx.fillRect(x - PX * 2, y - PX, PX * 4, PX);
  ctx.fillStyle = INK; // 깨진 금
  ctx.fillRect(x, y - PX * 4, PX, PX * 2);
  ctx.fillRect(x - PX, y - PX * 2, PX, PX);
}

/** 다시 드는 중: 발밑 점선이 차오른다 */
function liftRing(ctx: Ctx, state: RunState, s: Soldier, g: ShieldGuard, at: number): void {
  const k = 1 - g.downLeft / state.balance.gear.shield.kinds[g.itemId].liftSec;
  const n = 22;
  const soon = g.downLeft < 1 && !visualSettings().reduceMotion && Math.floor(at * 8) % 2 === 0;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const on = i < Math.floor(n * k) + 1;
    ctx.fillStyle = on ? (soon ? '#ffffff' : SKY) : 'rgba(127, 212, 255, 0.28)';
    const d = on ? PX * 2 : PX;
    ctx.fillRect(snap(s.x + Math.cos(a) * (s.radius + 11)) - d / 2, snap(s.y + 9 + Math.sin(a) * (s.radius + 11) * 0.5) - d / 2, d, d);
  }
}

/** 밀친 자리에서 퍼지는 부채꼴. 강타는 reach 까지 길을 연다 */
function wave(ctx: Ctx, w: Wave, at: number): boolean {
  const calm = visualSettings().reduceMotion;
  const k = (at - w.at) / (w.slam ? 0.5 : 0.26);
  if (k >= 1 || k < 0) return k < 0;
  const a = Math.atan2(w.dy, w.dx);
  const th = w.slam ? 1.25 : 0.8;
  const r = w.reach * (calm ? 1 : 0.3 + 0.7 * (1 - (1 - k) ** 2));
  if (w.slam) {
    // 열린 길: 옅은 면
    ctx.globalAlpha = 0.22 * (1 - k);
    ctx.fillStyle = '#bfe6ff';
    ctx.beginPath();
    ctx.moveTo(w.x, w.y);
    ctx.arc(w.x, w.y, r, a - th, a + th);
    ctx.closePath();
    ctx.fill();
    // 바깥으로 달리는 결
    ctx.globalAlpha = 0.8 * (1 - k);
    ctx.fillStyle = '#ffffff';
    for (let i = -3; i <= 3; i++) {
      const b = a + (i / 3) * th * 0.86;
      for (let j = 0; j < 4; j++) {
        const d = r * (0.5 + (Math.abs(i) % 2) * 0.12) + j * PX * 3;
        if (d < r - PX * 3) ctx.fillRect(snap(w.x + Math.cos(b) * d) - PX, snap(w.y + Math.sin(b) * d) - PX, PX * 2, PX * 2);
      }
    }
  }
  for (let i = 0; i < (w.slam && !calm ? 3 : 1); i++) {
    const rr = r * (1 - i * 0.2);
    if (rr < 16) continue;
    const alpha = (1 - k) * (1 - i * 0.3);
    const width = w.slam ? PX * (3.5 - i) * (1 - k) + PX : PX * 2 * (1 - k) + PX;
    ctx.beginPath();
    ctx.arc(w.x, w.y, rr, a - th, a + th);
    ctx.globalAlpha = 0.6 * alpha;
    ctx.strokeStyle = '#05080c';
    ctx.lineWidth = width + 4;
    ctx.stroke();
    ctx.globalAlpha = 0.95 * alpha;
    ctx.strokeStyle = i === 0 ? '#ffffff' : SKY;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return true;
}

/** 뒤(화면 위)를 향한 판인가: 대원이 판 앞에 선다 */
const behind = (g: ShieldGuard): boolean => facing(g)[1] < -0.3;

/** 바닥 쪽 (적보다 아래): 위를 향한 판, 접어 멘 판 */
export function drawShieldsUnder(ctx: Ctx, state: RunState, at: number, inView: InView): void {
  remember(state, at);
  for (const s of state.squad) {
    const g = s.gear?.guard;
    if (!g || s.state !== 'active' || !inView(s.x, s.y, 90)) continue;
    if (!shieldUp(s)) folded(ctx, s, g);
    else if (behind(g)) plate(ctx, state, s, g, at);
  }
}

/** 대원 위: 아래·옆을 향한 판, 내구 칸, 다시 드는 점선, 밀친 부채꼴 */
export function drawShieldsOver(ctx: Ctx, state: RunState, at: number, inView: InView): void {
  for (const s of state.squad) {
    const g = s.gear?.guard;
    if (!g || s.state !== 'active' || !inView(s.x, s.y, 90)) continue;
    if (!shieldUp(s)) {
      if (g.downLeft > 0) liftRing(ctx, state, s, g, at);
      continue;
    }
    if (behind(g)) {
      // 적에게 묻히지 않게 한 번 더 그리되, 대원의 몸 자리는 비운다 (대원이 판 앞에 서 있다)
      ctx.save();
      ctx.beginPath();
      ctx.rect(s.x - 400, s.y - 400, 800, 800);
      ctx.rect(s.x - s.radius - 1, s.y - s.radius - 12, s.radius * 2 + 2, s.radius * 2 + 30);
      ctx.clip('evenodd');
      plate(ctx, state, s, g, at);
      ctx.restore();
    } else plate(ctx, state, s, g, at);
    wearCells(ctx, state, s, g, at);
  }
  let n = 0;
  for (const w of waves) if (wave(ctx, w, at)) waves[n++] = w;
  waves.length = n;
}

/** 이벤트 → 한순간의 효과. 방패 것이 아니면 false */
export function shieldFx(kit: FxKit, ev: GameEvent): boolean {
  switch (ev.type) {
    case 'shieldBlocked': {
      // 초당 여러 번 난다: 입자 서넛과 작은 섬광만
      const m = seen.get(ev.index);
      const angle = m ? Math.atan2(m.dy, m.dx) : undefined;
      kit.flash(ev.x, ev.y - 8, ev.melee ? 13 : 9, 0.08, '#ffffff');
      if (ev.melee) kit.burst(ev.x, ev.y - 8, { n: 3, colors: ['#ffffff', '#dff3ff'], speed: [220, 340], life: [0.07, 0.13], size: [2], angle, spread: 1.1, streak: 4 });
      else kit.burst(ev.x, ev.y - 8, { n: 4, colors: ['#ffffff', '#bfe6ff', '#ffe9b0'], speed: [120, 280], life: [0.12, 0.28], size: [3, 2], angle, spread: 1.7, streak: 2 });
      if (m && ev.left <= 0.3 && ev.left > 0) kit.burst(ev.x, ev.y - 6, { n: 1, colors: LOOKS[m.itemId].chips, speed: [40, 110], life: [0.3, 0.5], size: [4], hop: 120, layer: 'ground' });
      return true;
    }
    case 'shieldDown': {
      const chips = LOOKS[ev.itemId as ShieldId]?.chips ?? LOOKS.riot_shield.chips;
      kit.flash(ev.x, ev.y - 8, 30, 0.14, '#ffffff');
      kit.ring(ev.x, ev.y, 74, 0.4, '223, 243, 255', 7);
      kit.burst(ev.x, ev.y - 8, { n: 16, colors: chips, speed: [90, 320], life: [0.35, 0.75], size: [8, 6, 4, 3], hop: 190, important: true });
      kit.burst(ev.x, ev.y - 8, { n: 8, colors: ['#ffffff', '#bfe6ff'], speed: [160, 380], life: [0.12, 0.3], size: [2], streak: 3 });
      kit.later(0.07, () => kit.burst(ev.x, ev.y, { n: 6, colors: chips, speed: [30, 110], life: [0.6, 1.1], size: [5, 3], hop: 90, layer: 'ground' }));
      kit.shake = Math.max(kit.shake, 0.1);
      return true;
    }
    case 'shieldUp':
      kit.ring(ev.x, ev.y, 46, 0.32, '127, 212, 255', 5);
      kit.burst(ev.x, ev.y - 10, { n: 6, colors: ['#ffffff', SKY], speed: [60, 150], life: [0.18, 0.35], size: [3, 2], angle: -Math.PI / 2, spread: 1.6 });
      return true;
    case 'shieldShove': {
      if (waves.length < 8) waves.push({ x: ev.x, y: ev.y, dx: ev.dirX, dy: ev.dirY, reach: ev.reach, slam: ev.slam, at: -1 });
      const a = Math.atan2(ev.dirY, ev.dirX);
      const [x, y] = [ev.x + ev.dirX * 24, ev.y + ev.dirY * 24];
      if (!ev.slam) {
        kit.burst(x, y, { n: 4, colors: ['#ffffff', '#bfe6ff'], speed: [130, 240], life: [0.1, 0.22], size: [3, 2], angle: a, spread: 1.3, streak: 2 });
        return true;
      }
      kit.flash(x, y - 6, 24, 0.1, '#ffffff');
      kit.burst(x, y, { n: 14, colors: ['#ffffff', '#bfe6ff', SKY], speed: [220, 460], life: [0.18, 0.4], size: [4, 3, 2], angle: a, spread: 2.2, streak: 3, important: true });
      // 먼지: 부채꼴을 따라 밀려 나간다
      for (let i = -2; i <= 2; i++) {
        const b = a + i * 0.5;
        kit.smoke(ev.x + Math.cos(b) * ev.reach * 0.35, ev.y + Math.sin(b) * ev.reach * 0.35, 20, 0.55, '#cfd6dd', 0.3, Math.cos(b) * ev.reach * 0.9, Math.sin(b) * ev.reach * 0.9);
      }
      kit.burst(x, y, { n: 8, colors: ['#9aa3ab', '#cfd6dd'], speed: [80, 220], life: [0.3, 0.6], size: [4, 3], angle: a, spread: 2.2, hop: 110, layer: 'ground' });
      kit.shake = Math.max(kit.shake, 0.08);
      return true;
    }
    default:
      return false;
  }
}
