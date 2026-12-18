// 공중전 픽셀 스프라이트 굽기. 자체 제작 벡터 실루엣을 저해상도로 래스터화하고 알파를 자른 뒤
// 굵은 어두운 외곽선을 둘러 "픽셀 + 살짝 카툰" 느낌으로 만든다. 방향은 16개를 미리 구워 회전 없이 그린다.
// 외계 비행체 외형은 모두 자체 디자인이며 원작 비행체를 모사하지 않는다.
import type { EscortKind } from '../../content/airWaves';
import type { UfoClass } from '../../squad/contract';

type Ctx = CanvasRenderingContext2D;

/** 아트 픽셀 하나 = 2 월드 단위 (지상 스프라이트와 같다) */
export const AIR_WU = 2;
export const AIR_DIRS = 16;
const OUTLINE: [number, number, number] = [10, 12, 18];

export interface AirSheet {
  canvas: HTMLCanvasElement;
  /** 셀 한 변 (아트 픽셀) */
  cell: number;
  cols: number;
  rows: number;
}

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, w);
  canvas.height = Math.max(1, h);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('공중전 스프라이트용 2D 컨텍스트를 만들 수 없습니다');
  return { canvas, ctx };
}

/** 알파 자르기 + 외곽선 (두께 outline 픽셀, 8방향 팽창) */
function outlinePixels(img: ImageData, outline: number, whiteFlash: boolean): void {
  const { data, width: w, height: h } = img;
  const solid = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (data[o + 3] < 110) {
      data[o + 3] = 0;
    } else {
      solid[i] = 1;
      data[o + 3] = 255;
      if (whiteFlash) data[o] = data[o + 1] = data[o + 2] = 255;
    }
  }
  let ring = solid;
  for (let pass = 0; pass < outline; pass++) {
    const next = ring.slice();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (ring[i]) continue;
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (pass === 0 && dx !== 0 && dy !== 0) continue; // 첫 겹은 4방향(모서리 계단 유지)
            const xx = x + dx;
            const yy = y + dy;
            if (xx >= 0 && yy >= 0 && xx < w && yy < h && ring[yy * w + xx]) {
              near = true;
              break;
            }
          }
        }
        if (near) {
          next[i] = 1;
          const o = i * 4;
          data[o] = OUTLINE[0];
          data[o + 1] = OUTLINE[1];
          data[o + 2] = OUTLINE[2];
          data[o + 3] = 255;
        }
      }
    }
    ring = next;
  }
}

/**
 * draw(ctx, col, row) 를 원점 중심·월드 단위로 그려 시트를 만든다.
 * rotate 면 행마다 16방향 회전을 적용한다.
 */
function bake(
  diameterWu: number,
  cols: number,
  rows: number,
  rotate: boolean,
  outline: number,
  draw: (ctx: Ctx, col: number, row: number) => void,
  whiteFlash = false,
): AirSheet {
  const cell = Math.ceil(diameterWu / AIR_WU) + outline * 2 + 2;
  const sheet = makeCanvas(cols * cell, rows * cell);
  const scratch = makeCanvas(cell, cell);
  const sc = scratch.ctx;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      sc.setTransform(1, 0, 0, 1, 0, 0);
      sc.clearRect(0, 0, cell, cell);
      sc.setTransform(1 / AIR_WU, 0, 0, 1 / AIR_WU, cell / 2, cell / 2);
      if (rotate) sc.rotate((r / AIR_DIRS) * Math.PI * 2);
      sc.save();
      draw(sc, c, r);
      sc.restore();
      const img = sc.getImageData(0, 0, cell, cell);
      outlinePixels(img, outline, whiteFlash);
      sheet.ctx.putImageData(img, c * cell, r * cell);
    }
  }
  return { canvas: sheet.canvas, cell, cols, rows };
}

function poly(ctx: Ctx, pts: number[], fill: string): void {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function mirror(ctx: Ctx, pts: number[], fill: string): void {
  poly(ctx, pts, fill);
  poly(
    ctx,
    pts.map((v, i) => (i % 2 === 1 ? -v : v)),
    fill,
  );
}

function circle(ctx: Ctx, x: number, y: number, r: number, fill: string): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

// ─── 요격기 (아군) ───

/** 기본 요격기: 짧은 삼각 날개, 밝은 회색 동체, 파란 날개 끝 (+x 방향이 기수) */
function drawInterceptor(ctx: Ctx, adv: boolean): void {
  const body = adv ? '#56606e' : '#c9d3dc';
  const wing = adv ? '#3b4552' : '#7f93a8';
  const accent = adv ? '#3ff0d2' : '#5aa8ff';
  if (adv) {
    // 상위 요격기: 앞으로 젖힌 날개 + 카나드
    mirror(ctx, [2, -3, 10, -20, 4, -21, -8, -4], wing);
    mirror(ctx, [10, -2, 14, -8, 11, -8, 6, -2], wing);
    mirror(ctx, [8, -17, 10, -20, 6, -21, 4, -17], accent);
  } else {
    mirror(ctx, [5, -3, -8, -20, -13, -20, -9, -4], wing);
    mirror(ctx, [-9, -17, -8, -20, -13, -20, -12, -17], accent);
  }
  mirror(ctx, [-12, -3, -19, -10, -21, -10, -17, -2], wing); // 꼬리 날개
  poly(ctx, [23, 0, 8, -5, -10, -5, -17, -3, -17, 3, -10, 5, 8, 5], body);
  poly(ctx, [-10, -1.5, -17, -1.5, -17, 1.5, -10, 1.5], accent); // 등 줄무늬
  ctx.beginPath();
  ctx.ellipse(9, 0, 5.5, 2.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2b4f6e';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(10, -0.6, 2.6, 1.1, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#9fe6ff';
  ctx.fill();
}

// ─── 외계 요격정 ───

const ALIEN = {
  hull: '#3b2a4f',
  hullLight: '#6a3f8f',
  rim: '#b04adf',
  glow: '#a6ff4d',
  glowCore: '#f4ffe0',
  eye: '#ff5d6c',
};

/** 돌격정: 갈고리 날이 달린 화살촉 */
function drawRusher(ctx: Ctx, f: number): void {
  const flick = f % 2 === 0 ? 1 : 0.7;
  mirror(ctx, [6, -4, -6, -14, -10, -12, -4, -3], ALIEN.hullLight);
  poly(ctx, [17, 0, 2, -7, -9, -5, -5, 0, -9, 5, 2, 7], ALIEN.rim);
  poly(ctx, [12, 0, 2, -4, -4, 0, 2, 4], ALIEN.hull);
  circle(ctx, 3, 0, 2.6 * flick + 0.6, ALIEN.glow);
}

/** 사격정: 집게 두 개와 가운데 포신이 있는 게 모양 */
function drawGunship(ctx: Ctx, f: number): void {
  const pinch = f % 2 === 0 ? 0 : 1.5;
  mirror(ctx, [4, -8, 14, -10 + pinch, 17, -6 + pinch, 10, -5, 4, -4], ALIEN.hullLight);
  poly(ctx, [16, -2, 16, 2, 2, 2, 2, -2], '#241a33');
  ctx.beginPath();
  ctx.ellipse(-1, 0, 11, 9, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#5a7a34';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-3, -2, 6, 4, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#86ad4a';
  ctx.fill();
  circle(ctx, 3, 0, 2.4, ALIEN.eye);
  mirror(ctx, [-9, -7, -15, -12, -13, -5], '#3f5a22');
}

/** 군집 드론: 지느러미 셋 달린 작은 구슬 (프레임마다 회전) */
function drawSwarm(ctx: Ctx, f: number): void {
  ctx.rotate((f / 4) * ((Math.PI * 2) / 3));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    poly(ctx, [3, -1.5, 9, -3, 8, 1, 3, 1.5], '#3e6b1d');
    ctx.restore();
  }
  circle(ctx, 0, 0, 4.6, ALIEN.glow);
  circle(ctx, 0.8, -0.8, 1.8, ALIEN.glowCore);
}

/** 방패정: 육각 판과 빛나는 중심 */
function drawShield(ctx: Ctx, f: number): void {
  const hex = (r: number, fill: string) => {
    const pts: number[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      pts.push(Math.cos(a) * r, Math.sin(a) * r);
    }
    poly(ctx, pts, fill);
  };
  hex(16, '#2c5470');
  hex(11, f % 2 === 0 ? '#7fd4ff' : '#5fb4e0');
  hex(6, '#2c5470');
  circle(ctx, 0, 0, 3.2, '#e8fbff');
  mirror(ctx, [8, -12, 14, -16, 16, -12, 11, -9], '#1d3a50');
}

/** 기뢰: 가시 공, 중심 표시등이 깜박인다 */
function drawMine(ctx: Ctx, f: number): void {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.save();
    ctx.rotate(a);
    poly(ctx, [5, -2, 11, 0, 5, 2], '#5a3a4a');
    ctx.restore();
  }
  circle(ctx, 0, 0, 7, '#40283a');
  circle(ctx, 0, 0, 3.2, f % 2 === 0 ? ALIEN.eye : '#7a2a33');
}

// ─── 메인 우주선 (보스) ───

/** 등급별 색 조합 (몸체, 가장자리, 발광) */
const BOSS_TINT: Record<UfoClass, [string, string, string]> = {
  scoutSmall: ['#3b2a4f', '#8a4fc0', '#a6ff4d'],
  scoutLarge: ['#34304f', '#6f5fd0', '#a6ff4d'],
  abductor: ['#2a3f4f', '#4fa0c0', '#7fd4ff'],
  transport: ['#4a3a2a', '#b08a4f', '#ffd166'],
  warship: ['#4f2a2f', '#c04f5f', '#ff8a5c'],
  command: ['#1f1a2f', '#d04aff', '#ff5dc8'],
  hunter: ['#2f3a2a', '#7fbf4f', '#e8ff5c'],
};

/** 가시 수 (등급이 높을수록 위협적인 실루엣) */
const BOSS_SPINES: Record<UfoClass, number> = { scoutSmall: 2, scoutLarge: 3, abductor: 3, transport: 2, warship: 4, command: 5, hunter: 3 };

/**
 * 메인 우주선: 넓은 날개를 편 가오리형 생체-기계 선체. 아래쪽(+y)을 향해 그린다.
 * frame 으로 가장자리 발광 점이 돌아간다.
 */
function drawBoss(ctx: Ctx, r: number, cls: UfoClass, frame: number, frames: number): void {
  const [hull, rim, glow] = BOSS_TINT[cls];
  const span = r * 1.25;
  // 가시 (뒤쪽 = -y)
  const spines = BOSS_SPINES[cls];
  for (let i = 0; i < spines; i++) {
    const t = spines === 1 ? 0 : (i / (spines - 1)) * 2 - 1;
    const x = t * span * 0.6;
    poly(ctx, [x - r * 0.1, -r * 0.35, x + t * r * 0.15, -r * 0.95, x + r * 0.1, -r * 0.35], rim);
  }
  // 날개
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.55);
  ctx.quadraticCurveTo(span * 0.8, -r * 0.6, span, r * 0.05);
  ctx.quadraticCurveTo(span * 0.7, r * 0.2, span * 0.55, r * 0.5);
  ctx.quadraticCurveTo(r * 0.3, r * 0.35, 0, r * 0.75);
  ctx.quadraticCurveTo(-r * 0.3, r * 0.35, -span * 0.55, r * 0.5);
  ctx.quadraticCurveTo(-span * 0.7, r * 0.2, -span, r * 0.05);
  ctx.quadraticCurveTo(-span * 0.8, -r * 0.6, 0, -r * 0.55);
  ctx.fillStyle = rim;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.42);
  ctx.quadraticCurveTo(span * 0.7, -r * 0.45, span * 0.82, r * 0.02);
  ctx.quadraticCurveTo(span * 0.55, r * 0.2, 0, r * 0.55);
  ctx.quadraticCurveTo(-span * 0.55, r * 0.2, -span * 0.82, r * 0.02);
  ctx.quadraticCurveTo(-span * 0.7, -r * 0.45, 0, -r * 0.42);
  ctx.fillStyle = hull;
  ctx.fill();
  // 등판 (밝은 면, 카툰 하이라이트)
  ctx.beginPath();
  ctx.ellipse(0, -r * 0.08, r * 0.42, r * 0.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = rim;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-r * 0.1, -r * 0.16, r * 0.22, r * 0.12, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.55;
  ctx.fill();
  ctx.globalAlpha = 1;
  // 가장자리 발광 점 (프레임마다 순서대로 켜진다)
  const lights = 8;
  for (let i = 0; i < lights; i++) {
    const t = (i / (lights - 1)) * 2 - 1;
    const on = (i + frame) % 3 === 0;
    circle(ctx, t * span * 0.72, r * 0.08 + Math.abs(t) * -r * 0.05 + (1 - Math.abs(t)) * r * 0.2, r * 0.06, on ? glow : '#1a1420');
  }
  // 아래쪽 핵 (요격기를 노려보는 눈)
  const pulse = 0.8 + 0.2 * Math.sin((frame / frames) * Math.PI * 2);
  circle(ctx, 0, r * 0.38, r * 0.17 * pulse + r * 0.04, '#1a1420');
  circle(ctx, 0, r * 0.38, r * 0.13 * pulse, glow);
  circle(ctx, 0, r * 0.38, r * 0.05, '#ffffff');
}

// ─── 배경 ───

function hash(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** 지상 타일 (밭·숲·길·강이 섞인 위에서 본 땅). 아트 픽셀 크기 그대로 반복해 그린다 */
function bakeGround(): HTMLCanvasElement {
  const size = 160;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#1c2a20';
  ctx.fillRect(0, 0, size, size);
  const fields = ['#22331f', '#2a3b25', '#33402a', '#2b3527', '#3a4430', '#253020'];
  for (let i = 0; i < 26; i++) {
    const x = Math.floor(hash(i, 1) * size);
    const y = Math.floor(hash(i, 2) * size);
    const w = 10 + Math.floor(hash(i, 3) * 30);
    const h = 8 + Math.floor(hash(i, 4) * 24);
    ctx.fillStyle = fields[i % fields.length];
    // 타일 경계에서 이어지도록 감싸 그린다
    for (const ox of [0, -size]) for (const oy of [0, -size]) ctx.fillRect(x + ox, y + oy, w, h);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (const ox of [0, -size]) for (const oy of [0, -size]) ctx.fillRect(x + ox, y + oy + h - 1, w, 1);
  }
  // 숲 점묘
  for (let i = 0; i < 140; i++) {
    const x = Math.floor(hash(i, 11) * size);
    const y = Math.floor(hash(i, 12) * size);
    ctx.fillStyle = hash(i, 13) < 0.5 ? '#16241a' : '#1f3322';
    ctx.fillRect(x, y, 2, 2);
  }
  // 강 (대각선으로 굽이친다)
  ctx.fillStyle = '#1b3644';
  for (let y = 0; y < size; y++) {
    const x = Math.floor((y * 0.6 + Math.sin((y / size) * Math.PI * 2) * 12 + size) % size);
    ctx.fillRect(x, y, 5, 1);
    ctx.fillRect((x + 5) % size, y, 1, 1);
  }
  return canvas;
}

/** 구름 (몇 개의 원을 합친 덩어리) */
function bakeCloud(seed: number): HTMLCanvasElement {
  const w = 70;
  const h = 40;
  const { canvas, ctx } = makeCanvas(w, h);
  for (let i = 0; i < 7; i++) {
    const x = 14 + hash(seed, i) * (w - 28);
    const y = 14 + hash(seed, i + 20) * (h - 26);
    const r = 7 + hash(seed, i + 40) * 9;
    circle(ctx, x, y, r, '#e9f0f4');
  }
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (d[o + 3] < 128) d[o + 3] = 0;
    else {
      d[o + 3] = 255;
      // 아래쪽 그림자
      const y = Math.floor(i / w);
      if (y > h * 0.6) {
        d[o] = 190;
        d[o + 1] = 200;
        d[o + 2] = 214;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export interface AirSpriteBank {
  interceptor: AirSheet;
  interceptorFlash: AirSheet;
  interceptorAdv: AirSheet;
  interceptorAdvFlash: AirSheet;
  escorts: Record<EscortKind, AirSheet>;
  escortsFlash: Record<EscortKind, AirSheet>;
  bosses: Partial<Record<UfoClass, { sheet: AirSheet; flash: AirSheet; radius: number }>>;
  ground: HTMLCanvasElement;
  clouds: HTMLCanvasElement[];
  buildMs: number;
}

const ESCORT_DRAW: Record<EscortKind, { d: number; frames: number; draw: (ctx: Ctx, f: number) => void }> = {
  rusher: { d: 40, frames: 2, draw: drawRusher },
  gunship: { d: 44, frames: 2, draw: drawGunship },
  swarm: { d: 22, frames: 4, draw: drawSwarm },
  shield: { d: 40, frames: 2, draw: drawShield },
  mine: { d: 28, frames: 2, draw: drawMine },
};

export const ESCORT_FRAMES: Record<EscortKind, number> = { rusher: 2, gunship: 2, swarm: 4, shield: 2, mine: 2 };
export const BOSS_FRAMES = 6;

/** 보스 시트는 등급마다 처음 쓸 때 굽는다 */
export function bossSheet(bank: AirSpriteBank, cls: UfoClass, radius: number) {
  const cached = bank.bosses[cls];
  if (cached && cached.radius === radius) return cached;
  const d = radius * 2.7;
  const draw = (ctx: Ctx, f: number) => drawBoss(ctx, radius, cls, f, BOSS_FRAMES);
  const entry = {
    sheet: bake(d, BOSS_FRAMES, 1, false, 2, draw),
    flash: bake(d, 1, 1, false, 2, (ctx) => draw(ctx, 0), true),
    radius,
  };
  bank.bosses[cls] = entry;
  return entry;
}

export function buildAirSprites(): AirSpriteBank {
  const t0 = performance.now();
  const escorts = {} as Record<EscortKind, AirSheet>;
  const escortsFlash = {} as Record<EscortKind, AirSheet>;
  for (const k of Object.keys(ESCORT_DRAW) as EscortKind[]) {
    const spec = ESCORT_DRAW[k];
    escorts[k] = bake(spec.d, spec.frames, AIR_DIRS, true, 1, (ctx, f) => spec.draw(ctx, f));
    escortsFlash[k] = bake(spec.d, 1, AIR_DIRS, true, 1, (ctx) => spec.draw(ctx, 0), true);
  }
  const bank: AirSpriteBank = {
    interceptor: bake(50, 1, AIR_DIRS, true, 1, (ctx) => drawInterceptor(ctx, false)),
    interceptorFlash: bake(50, 1, AIR_DIRS, true, 1, (ctx) => drawInterceptor(ctx, false), true),
    interceptorAdv: bake(50, 1, AIR_DIRS, true, 1, (ctx) => drawInterceptor(ctx, true)),
    interceptorAdvFlash: bake(50, 1, AIR_DIRS, true, 1, (ctx) => drawInterceptor(ctx, true), true),
    escorts,
    escortsFlash,
    bosses: {},
    ground: bakeGround(),
    clouds: [1, 2, 3, 4].map(bakeCloud),
    buildMs: 0,
  };
  bank.buildMs = performance.now() - t0;
  return bank;
}

/** 각도 → 방향 행 */
export function dirRow(angle: number): number {
  const t = angle / (Math.PI * 2);
  return ((Math.round(t * AIR_DIRS) % AIR_DIRS) + AIR_DIRS) % AIR_DIRS;
}
