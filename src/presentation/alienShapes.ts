// 선발대(잿빛) 계통 + 선봉 돌파체 실루엣 (03 적 설계 개정 2, 3.5 지시서 A1~A4·B1, 결정 32).
// 자체 제작 벡터 도형이며 원작 그림을 참고·복제하지 않는다. 원작과 다르게 그릴 구분점:
// - 눈 없음: 크고 검은 눈 대신 넓적한 투구형 머리 + 가로 자홍 감각 띠 1줄, 등의 자홍 결정
// - 손에 쥔 총 없음: 사수의 무기는 팔에 붙은 생체 관
// - 중장갑은 인간형 거구가 아니라 둥근 등껍질을 진 반곤충형, 보스는 망치 다리 갑충형
// 좌표: 원점 중심, +x 가 진행 방향(앞), +y 가 오른쪽. r = 기준 반지름. 색은 visuals.ts ALIEN_PALETTES 와 같다.
import { CARTOON } from '../content/visuals';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const TAU = Math.PI * 2;
/** 카툰 느낌(결정 24): 머리·발광점 과장 */
const HEAD = CARTOON.headScale;
const GLOW = CARTOON.eyeScale;

// 선발대 공용 색
const GREY = '#a7a3b8';
const GREY_SHADE = '#6f6a85';
const GREY_DEEP = '#45405a';
const PSI = '#e070ff';
const PSI_CORE = '#ffd6ff';

function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
}

function circle(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}

/** 계통 스킨 그림 함수 (2차: 'chaser@infested' 등). 비어 있으면 sprites.ts 가 굽지 않고 선발대로 폴백한다 */
export const SKIN_DRAW: Partial<Record<string, (ctx: Ctx, r: number, phase: number, body: string) => void>> = {};

/** 프레임 번호 (phase 0~1 → 0..n-1) */
function frameOf(phase: number, n: number): number {
  return Math.round(phase * n) % n;
}

/** 뒤가 좁은 물방울 몸 (길이 ≈ 1.1r·s, 폭 ≈ 0.8r·s). 그늘을 먼저 깔고 밝은 면을 위로 겹친다 */
function teardrop(ctx: Ctx, r: number, s: number, body: string): void {
  const path = (k: number, dx: number, dy: number): void => {
    const q = r * s * k;
    ctx.beginPath();
    ctx.moveTo(dx - q * 0.85, dy);
    ctx.bezierCurveTo(dx - q * 0.5, dy - q * 0.5, dx + q * 0.25, dy - q * 0.46, dx + q * 0.3, dy);
    ctx.bezierCurveTo(dx + q * 0.25, dy + q * 0.46, dx - q * 0.5, dy + q * 0.5, dx - q * 0.85, dy);
  };
  // 몸은 그늘색 위주 + 좁은 밝은 등줄 → 밝은 투구형 머리가 몸보다 먼저 읽힌다(카툰 머리 강조)
  ctx.fillStyle = GREY_DEEP;
  path(1, 0, 0);
  ctx.fill();
  ctx.fillStyle = GREY_SHADE;
  path(0.84, -r * s * 0.02, -r * s * 0.04);
  ctx.fill();
  ctx.fillStyle = body;
  ellipse(ctx, -r * s * 0.3, -r * s * 0.12, r * s * 0.32, r * s * 0.12);
  ctx.fill();
}

/** 넓적한 투구형 머리 (앞 가장자리가 볼록한 반달) + 앞 가장자리 자홍 감각 띠 */
function helmet(ctx: Ctx, r: number, s: number, body: string, bright: boolean, x0 = 0.2): void {
  const hw = r * s * 0.65 * HEAD; // 폭 1.3r
  const bx = r * s * x0;
  const fx = bx + r * s * 0.62 * HEAD; // 길이 ≈ 0.6r
  const shape = (inset: number): void => {
    ctx.beginPath();
    ctx.moveTo(bx + inset, -hw + inset);
    ctx.bezierCurveTo(bx + (fx - bx) * 0.6, -hw * 1.02, fx - inset, -hw * 0.6, fx - inset, 0);
    ctx.bezierCurveTo(fx - inset, hw * 0.6, bx + (fx - bx) * 0.6, hw * 1.02, bx + inset, hw - inset);
    ctx.quadraticCurveTo(bx + (fx - bx) * 0.3, 0, bx + inset, -hw + inset);
  };
  ctx.fillStyle = GREY_DEEP;
  shape(0);
  ctx.fill();
  ctx.fillStyle = body;
  shape(r * s * 0.1);
  ctx.fill();
  // 정수리 그늘 (오른쪽 아래) — 둥근 투구 입체감
  ctx.fillStyle = GREY_SHADE;
  ellipse(ctx, bx + (fx - bx) * 0.42, hw * 0.45, (fx - bx) * 0.34, hw * 0.28);
  ctx.fill();
  // 감각 띠 (가로 0.9r): 앞 가장자리를 따라 굽은 띠. 밝은 프레임에는 흰빛 중심선
  const band = r * s * 0.45;
  ctx.lineCap = 'round';
  ctx.strokeStyle = PSI;
  ctx.lineWidth = r * s * 0.2 * GLOW;
  ctx.beginPath();
  ctx.moveTo(fx - r * s * 0.3, -band);
  ctx.quadraticCurveTo(fx - r * s * 0.02, 0, fx - r * s * 0.3, band);
  ctx.stroke();
  if (bright) {
    ctx.strokeStyle = PSI_CORE;
    ctx.lineWidth = r * s * 0.08 * GLOW;
    ctx.beginPath();
    ctx.moveTo(fx - r * s * 0.26, -band * 0.6);
    ctx.quadraticCurveTo(fx - r * s * 0.08, 0, fx - r * s * 0.26, band * 0.6);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

/** 등의 자홍 결정 (지름 0.3r × 발광 배율) */
function backCrystal(ctx: Ctx, x: number, r: number, s: number): void {
  ctx.fillStyle = PSI;
  circle(ctx, x, 0, r * s * 0.15 * GLOW);
  ctx.fill();
  ctx.fillStyle = PSI_CORE;
  circle(ctx, x - r * s * 0.03, -r * s * 0.04, r * s * 0.06 * GLOW);
  ctx.fill();
}

/** 가는 팔 + 두 갈래 갈퀴 (side: -1 왼쪽, +1 오른쪽) */
function clawArm(ctx: Ctx, r: number, side: number, reach: number): void {
  const sx = r * 0.05;
  const sy = side * r * 0.42;
  const tx = r * (0.78 + reach);
  const ty = side * r * 0.84;
  ctx.strokeStyle = GREY_DEEP;
  ctx.lineCap = 'round';
  ctx.lineWidth = r * 0.14;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.quadraticCurveTo(r * 0.3, side * r * 0.9, tx, ty);
  ctx.stroke();
  // 갈퀴 두 갈래 (작게)
  ctx.lineWidth = r * 0.1;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(tx + r * 0.2, ty - side * r * 0.02);
  ctx.moveTo(tx, ty);
  ctx.lineTo(tx + r * 0.12, ty + side * r * 0.14);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

/**
 * A1 잿빛 척후체 (chaser): 물방울 몸 + 넓적한 투구형 머리 + 자홍 감각 띠 + 등 결정 + 갈퀴 팔 둘.
 * 프레임: 0·2 팔이 좌우 엇갈려 앞뒤로(±0.15r), 1·3 중립. 감각 띠는 0·2 에서 밝다.
 */
export function drawGreyScout(ctx: Ctx, r: number, phase: number, body: string): void {
  const f = frameOf(phase, 4);
  const sw = f === 0 ? 0.15 : f === 2 ? -0.15 : 0;
  clawArm(ctx, r, -1, sw);
  clawArm(ctx, r, 1, -sw);
  teardrop(ctx, r, 1, body);
  backCrystal(ctx, -r * 0.38, r, 1);
  helmet(ctx, r, 1, body, f % 2 === 0);
}

/**
 * A2 추진 척후체 (runner): 0.85배 척후체 몸(다리는 접혀 안 보임) + 등 뒤 V자 추진기 둘 + 주황 불꽃.
 * 그림자 타원과 위아래 흔들림은 렌더러가 그린다(ALIEN_SPRITES.runner.hover). 프레임: 불꽃 짧음/김 교대.
 */
export function drawThrusterScout(ctx: Ctx, r: number, phase: number, body: string): void {
  const f = frameOf(phase, 4);
  const s = 0.85;
  const flame = f % 2 === 0 ? 0.3 : 0.55;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(-r * 0.55, side * r * 0.22);
    ctx.rotate(Math.PI + side * -0.42);
    // 원통 추진기 (0.35r × 0.6r), 끝 불꽃
    ctx.fillStyle = GREY_DEEP;
    ctx.fillRect(0, -r * 0.2, r * 0.62, r * 0.4);
    ctx.fillStyle = GREY_SHADE;
    ctx.fillRect(r * 0.08, -r * 0.13, r * 0.42, r * 0.2);
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.moveTo(r * 0.6, -r * 0.18);
    ctx.lineTo(r * (0.62 + flame * 1.3), 0);
    ctx.lineTo(r * 0.6, r * 0.18);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff0c2';
    ctx.beginPath();
    ctx.moveTo(r * 0.6, -r * 0.08);
    ctx.lineTo(r * (0.62 + flame * 0.75), 0);
    ctx.lineTo(r * 0.6, r * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  teardrop(ctx, r, s, body);
  // 접힌 팔 (몸에 붙음)
  ctx.fillStyle = GREY_SHADE;
  for (const side of [-1, 1]) {
    ellipse(ctx, r * 0.25, side * r * 0.5, r * 0.22, r * 0.12);
    ctx.fill();
  }
  helmet(ctx, r, s, body, true, 0.25);
}

/**
 * A3 갑주 돌격체 (brute): 판 3장이 겹친 둥근 등껍질이 몸 대부분을 덮고, 앞쪽에 파묻힌 투구형 머리,
 * 등껍질 양옆에서 굵은 앞팔 + 둥근 주먹. 프레임: 등껍질 좌우 기울기(±4°)와 앞팔 교대, 2 프레임째 판 경계 자홍 맥동.
 */
export function drawArmoredBrute(ctx: Ctx, r: number, phase: number, body: string): void {
  const f = frameOf(phase, 4);
  const tilt = f === 0 ? 0.07 : f === 2 ? -0.07 : 0;
  const sw = f === 0 ? 0.12 : f === 2 ? -0.12 : 0;
  // 앞팔 (등껍질 아래에서 나온다)
  for (const side of [-1, 1]) {
    const reach = side < 0 ? sw : -sw;
    const tx = r * (0.98 + reach);
    const ty = side * r * 0.62;
    ctx.strokeStyle = GREY_SHADE;
    ctx.lineCap = 'round';
    ctx.lineWidth = r * 0.26;
    ctx.beginPath();
    ctx.moveTo(r * 0.1, side * r * 0.7);
    ctx.quadraticCurveTo(r * 0.55, side * r * 0.86, tx, ty);
    ctx.stroke();
    ctx.lineCap = 'butt';
    ctx.fillStyle = GREY_DEEP;
    circle(ctx, tx, ty, r * 0.27);
    ctx.fill();
    ctx.fillStyle = GREY;
    circle(ctx, tx - r * 0.04, ty - side * r * 0.04, r * 0.19);
    ctx.fill();
  }
  // 파묻힌 머리 (등껍질보다 먼저 그려 뒤쪽이 가려진다)
  helmet(ctx, r, 0.62, GREY, f !== 2, 0.95);
  ctx.save();
  ctx.rotate(tilt);
  // 등껍질: 짙은 그늘 테 → 그늘 → 밝은 판
  ctx.fillStyle = '#261d30';
  ellipse(ctx, -r * 0.08, 0, r * 0.98, r * 0.92);
  ctx.fill();
  ctx.fillStyle = '#3a2e48';
  ellipse(ctx, -r * 0.1, r * 0.03, r * 0.9, r * 0.84);
  ctx.fill();
  ctx.fillStyle = body;
  ellipse(ctx, -r * 0.14, -r * 0.06, r * 0.78, r * 0.72);
  ctx.fill();
  // 판 경계 곡선 2줄 (앞으로 볼록)
  ctx.strokeStyle = f === 2 ? PSI : '#261d30';
  ctx.lineWidth = r * 0.1;
  ctx.beginPath();
  for (const x of [r * 0.22, -r * 0.38]) {
    ctx.moveTo(x - r * 0.14, -r * 0.8);
    ctx.quadraticCurveTo(x + r * 0.3, 0, x - r * 0.14, r * 0.8);
  }
  ctx.stroke();
  // 등 가운데 작은 결정
  ctx.fillStyle = PSI;
  circle(ctx, -r * 0.62, 0, r * 0.09 * GLOW);
  ctx.fill();
  ctx.restore();
}

/**
 * A4 잿빛 사수 (spitter): 척후체 몸, 오른팔 대신 앞으로 뻗은 굽은 생체 관(뿌리 굵고 끝 가늚) + 끝의 연두 발광 구.
 * 평시 관 끝 맥동 2단. alert(조준 예고 0.6초) = 관 끝이 커지고 흰빛으로 찬다.
 */
export function drawGreyGunner(ctx: Ctx, r: number, phase: number, body: string, alert = false): void {
  const f = frameOf(phase, 4);
  clawArm(ctx, r, -1, f === 1 ? 0.08 : 0);
  teardrop(ctx, r, 1, body);
  backCrystal(ctx, -r * 0.38, r, 1);
  // 생체 관: 오른쪽 어깨 → 앞
  const tx = r * 1.3;
  const ty = r * 0.26;
  ctx.strokeStyle = '#3d4250';
  ctx.lineCap = 'round';
  ctx.lineWidth = r * 0.34;
  ctx.beginPath();
  ctx.moveTo(r * 0.05, r * 0.52);
  ctx.quadraticCurveTo(r * 0.5, r * 0.62, r * 0.8, r * 0.38);
  ctx.stroke();
  ctx.lineWidth = r * 0.2;
  ctx.beginPath();
  ctx.moveTo(r * 0.78, r * 0.4);
  ctx.quadraticCurveTo(r * 1.05, r * 0.24, tx, ty);
  ctx.stroke();
  ctx.lineCap = 'butt';
  helmet(ctx, r, 1, body, true, 0.12);
  // 관 끝 발광 구
  const glow = alert ? 0.3 : f % 2 === 0 ? 0.17 : 0.21;
  ctx.fillStyle = '#a6ff4d';
  circle(ctx, tx, ty, r * glow * GLOW);
  ctx.fill();
  ctx.fillStyle = '#f4ffe0';
  circle(ctx, tx, ty, r * glow * GLOW * (alert ? 0.75 : 0.45));
  ctx.fill();
}

/**
 * B1 선봉 돌파체 (챕터 1 보스, 코드 boss): 넓은 3겹 등껍질 + 앞 양옆의 거대한 망치형 앞다리 2개 + 뒤 꼬리 갑판.
 * 머리는 등껍질 앞 홈에 묻히고 가로 눈띠 하나. 8 프레임 걸음(앞다리 교대 + 등껍질 출렁임).
 * alert(돌진 예고) = 앞다리를 모으고 등 균열 3줄이 흰빛.
 */
export function drawVanguardBreaker(ctx: Ctx, r: number, phase: number, body: string, alert = false): void {
  const swing = alert ? 0 : Math.sin(phase * TAU) * 0.16;
  const sway = alert ? 0 : Math.sin(phase * TAU * 2) * 0.035;
  // 꼬리 갑판
  ctx.fillStyle = '#5c1230';
  ctx.beginPath();
  ctx.moveTo(-r * 0.85, -r * 0.32);
  ctx.lineTo(-r * 1.32, -r * 0.2);
  ctx.quadraticCurveTo(-r * 1.42, 0, -r * 1.32, r * 0.2);
  ctx.lineTo(-r * 0.85, r * 0.32);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#3a0a1c';
  ctx.fillRect(-r * 1.25, -r * 0.03, r * 0.35, r * 0.06);
  // 망치형 앞다리
  for (const side of [-1, 1]) {
    const reach = alert ? -0.05 : side < 0 ? swing : -swing;
    const hy = side * r * (alert ? 0.5 : 0.78);
    const hx = r * (1.2 + reach);
    // 다리 관절 (어깨 → 팔꿈치 → 망치)
    ctx.strokeStyle = '#3a0a1c';
    ctx.lineCap = 'round';
    ctx.lineWidth = r * 0.3;
    ctx.beginPath();
    ctx.moveTo(r * 0.3, side * r * 0.62);
    ctx.lineTo(r * 0.62, side * r * 1.0);
    ctx.lineTo(hx - r * 0.12, hy);
    ctx.stroke();
    ctx.strokeStyle = '#8a1638';
    ctx.lineWidth = r * 0.13;
    ctx.beginPath();
    ctx.moveTo(r * 0.36, side * r * 0.66);
    ctx.lineTo(r * 0.62, side * r * 0.98);
    ctx.lineTo(hx - r * 0.14, hy);
    ctx.stroke();
    ctx.lineCap = 'butt';
    // 망치 머리: 진행 방향에 수직으로 긴 덩어리(0.6r), 앞면은 평평하게
    ctx.save();
    ctx.translate(hx, hy);
    ctx.fillStyle = '#3a0a1c';
    ctx.beginPath();
    ctx.roundRect(-r * 0.2, -r * 0.34, r * 0.36, r * 0.68, r * 0.1);
    ctx.fill();
    ctx.fillStyle = '#5c1230';
    ctx.beginPath();
    ctx.roundRect(-r * 0.15, -r * 0.29, r * 0.26, r * 0.58, r * 0.07);
    ctx.fill();
    ctx.fillStyle = '#a3214f';
    ctx.fillRect(-r * 0.1, -r * 0.22, r * 0.09, r * 0.44);
    ctx.restore();
  }
  ctx.save();
  ctx.rotate(sway);
  // 3겹 등껍질 (뒤 → 앞)
  // 3겹 판: 뒤 판(어두움) → 가운데 판 → 앞 판(밝음). 겹친 경계가 앞으로 볼록한 갑충 등
  ctx.fillStyle = '#3a0a1c';
  ellipse(ctx, -r * 0.18, 0, r * 0.92, r * 0.78);
  ctx.fill();
  ctx.fillStyle = '#5c1230';
  ellipse(ctx, -r * 0.5, 0, r * 0.52, r * 0.62);
  ctx.fill();
  ctx.fillStyle = '#8a1638';
  ellipse(ctx, -r * 0.2, 0, r * 0.56, r * 0.72);
  ctx.fill();
  ctx.fillStyle = '#a3214f';
  ellipse(ctx, r * 0.12, 0, r * 0.48, r * 0.7);
  ctx.fill();
  ctx.fillStyle = body;
  ellipse(ctx, r * 0.18, -r * 0.1, r * 0.3, r * 0.42);
  ctx.fill();
  // 등 균열 3줄 (뒤 판, 평시 어둡게 · 예고 시 흰빛): 뒤로 갈수록 벌어지는 짧은 사선
  ctx.strokeStyle = alert ? '#fff0c2' : '#3a0a1c';
  ctx.lineWidth = r * (alert ? 0.09 : 0.06);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const y of [-1, 0, 1]) {
    ctx.moveTo(-r * 0.28, r * y * 0.16);
    ctx.lineTo(-r * 0.5, r * y * 0.3);
    ctx.lineTo(-r * 0.78, r * y * 0.36 + r * 0.05);
  }
  ctx.stroke();
  ctx.lineCap = 'butt';
  // 앞 홈에 묻힌 머리 + 가로 눈띠
  ctx.fillStyle = '#3a0a1c';
  ellipse(ctx, r * 0.76, 0, r * 0.22, r * 0.36 * HEAD);
  ctx.fill();
  ctx.fillStyle = '#fff0c2';
  ctx.fillRect(r * 0.82, -r * 0.27 * HEAD, r * 0.09 * GLOW, r * 0.54 * HEAD);
  ctx.restore();
}

// ─── 계통 스킨 2차 (03 3.4 안 A, 3.5 E4·F4) ─────────────────────────────
// 같은 군중 ID(chaser·runner·brute)·행동을 챕터 4 감염 / 챕터 5 기계 외형으로 그린다.
// 감염: 지네형 마디 몸(집게발 직립 곤충 금지), 상아색 + 붉은 관절. 카툰 수위(상처·피 표현 없음).
// 기계: 각 없는 판재 겹침 + 주황 단안. 원반·촉수 금지.

const IVORY = '#d9cfae';
const IVORY_SHADE = '#a89c7a';
const IVORY_DEEP = '#6e6450';
const JOINT = '#b8323c';
const JOINT_GLOW = '#ff8a8a';

/**
 * 지네형 마디 몸 (E1 축소판). segs 마디가 앞(머리)에서 뒤로 작아지고, 마디마다 짧은 다리 한 쌍,
 * 마디 사이 붉은 관절(발광점). 프레임마다 마디가 S자로 물결친다. hooks 면 머리에 앞으로 굽은 갈고리 2개.
 */
function centipede(ctx: Ctx, r: number, phase: number, segs: number, hooks: boolean, body: string): void {
  const len = r * 2.0;
  const step = len / (segs + 0.6);
  const pts: { x: number; y: number; s: number }[] = [];
  for (let i = 0; i < segs; i++) {
    const x = len / 2 - step * 0.8 - i * step;
    const y = Math.sin(phase * TAU - i * 1.15) * r * 0.2;
    const s = r * (0.44 - (i * 0.16) / Math.max(1, segs - 1));
    pts.push({ x, y, s });
  }
  // 다리 (몸 아래에 먼저)
  ctx.strokeStyle = IVORY_DEEP;
  ctx.lineCap = 'round';
  ctx.lineWidth = r * 0.1;
  ctx.beginPath();
  for (let i = 0; i < segs; i++) {
    const p = pts[i];
    const kick = Math.sin(phase * TAU * 2 + i * 1.7) * r * 0.12;
    for (const side of [-1, 1]) {
      ctx.moveTo(p.x, p.y + side * p.s * 0.6);
      ctx.lineTo(p.x + kick * side, p.y + side * (p.s + r * 0.28));
    }
  }
  ctx.stroke();
  // 마디 (뒤 → 앞으로 겹쳐 그린다)
  for (let i = segs - 1; i >= 0; i--) {
    const p = pts[i];
    ctx.fillStyle = IVORY_DEEP;
    circle(ctx, p.x, p.y, p.s);
    ctx.fill();
    ctx.fillStyle = IVORY_SHADE;
    circle(ctx, p.x - p.s * 0.06, p.y + p.s * 0.08, p.s * 0.86);
    ctx.fill();
    ctx.fillStyle = body;
    ellipse(ctx, p.x + p.s * 0.08, p.y - p.s * 0.16, p.s * 0.62, p.s * 0.5);
    ctx.fill();
    // 뒤 마디와의 관절 (붉은 발광)
    if (i < segs - 1) {
      const q = pts[i + 1];
      ctx.fillStyle = JOINT;
      circle(ctx, (p.x + q.x) / 2, (p.y + q.y) / 2, r * 0.1 * GLOW);
      ctx.fill();
    }
  }
  // 머리: 붉은 감각점 둘 + (선택) 갈고리
  const h = pts[0];
  if (hooks) {
    ctx.strokeStyle = IVORY_DEEP;
    ctx.lineWidth = r * 0.12;
    ctx.beginPath();
    for (const side of [-1, 1]) {
      ctx.moveTo(h.x + h.s * 0.6, h.y + side * h.s * 0.5);
      ctx.quadraticCurveTo(h.x + h.s * 1.6, h.y + side * h.s * 0.9, h.x + h.s * 1.7, h.y + side * h.s * 0.15);
    }
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.fillStyle = JOINT_GLOW;
  for (const side of [-1, 1]) {
    circle(ctx, h.x + h.s * 0.55, h.y + side * h.s * 0.32, r * 0.07 * GLOW);
    ctx.fill();
  }
}

/** E4 번식 유충 (chaser@infested): 3마디 손바닥만 한 유충, 갈고리 없음 */
export function drawBroodLarva(ctx: Ctx, r: number, phase: number, body: string): void {
  centipede(ctx, r, phase, 3, false, body);
}

/** E4 새끼 번식체 (runner@infested): 4마디 작은 지네형 + 갈고리 */
export function drawBroodling(ctx: Ctx, r: number, phase: number, body: string): void {
  centipede(ctx, r, phase, 4, true, body);
}

/**
 * E4 굳은 숙주 (brute@infested): 위에서 본 민간인(어깨 + 머리)의 등 전체를 상아색 혹이 덮어 굳은 덩어리.
 * 부화하지 않으므로 깜빡임 없음. 프레임: 비틀거리는 걸음(몸 기울기 교대).
 */
export function drawHardenedHost(ctx: Ctx, r: number, phase: number, body: string): void {
  const f = frameOf(phase, 4);
  const lean = f === 0 ? 0.08 : f === 2 ? -0.08 : 0;
  ctx.save();
  ctx.rotate(lean);
  // 팔 (늘어진 소매)
  ctx.fillStyle = '#4a423b';
  for (const side of [-1, 1]) {
    ellipse(ctx, r * 0.2, side * r * 0.82, r * 0.34, r * 0.16);
    ctx.fill();
  }
  // 어깨 (옷)
  ctx.fillStyle = '#4a423b';
  ellipse(ctx, 0, 0, r * 0.62, r * 0.9);
  ctx.fill();
  ctx.fillStyle = '#6b5f55';
  ellipse(ctx, r * 0.04, -r * 0.05, r * 0.54, r * 0.8);
  ctx.fill();
  // 머리 (감염된 회녹 피부)
  ctx.fillStyle = '#5e6b52';
  circle(ctx, r * 0.55, 0, r * 0.3 * HEAD);
  ctx.fill();
  ctx.fillStyle = body;
  circle(ctx, r * 0.58, -r * 0.04, r * 0.24 * HEAD);
  ctx.fill();
  // 등을 덮은 굳은 혹 (뒤 → 앞)
  const lumps: [number, number, number][] = [
    [-0.42, -0.42, 0.3],
    [-0.42, 0.4, 0.3],
    [-0.55, 0, 0.32],
    [-0.12, -0.5, 0.26],
    [-0.12, 0.48, 0.26],
    [-0.16, 0, 0.34],
    [0.18, -0.26, 0.22],
    [0.18, 0.26, 0.22],
  ];
  for (const [x, y, s] of lumps) {
    ctx.fillStyle = IVORY_DEEP;
    circle(ctx, r * x, r * y, r * s);
    ctx.fill();
    ctx.fillStyle = IVORY_SHADE;
    circle(ctx, r * (x - 0.02), r * (y + 0.02), r * s * 0.84);
    ctx.fill();
    ctx.fillStyle = IVORY;
    circle(ctx, r * (x + 0.04), r * (y - 0.05), r * s * 0.5);
    ctx.fill();
  }
  // 혹 사이 붉은 틈 (발광점)
  ctx.fillStyle = JOINT;
  for (const [x, y] of [
    [-0.3, -0.2],
    [-0.3, 0.2],
    [0.02, 0],
  ] as const) {
    circle(ctx, r * x, r * y, r * 0.07 * GLOW);
    ctx.fill();
  }
  ctx.restore();
}

const STEEL_SHADE = '#646c76';
const STEEL_DEEP = '#3b4048';
const LENS = '#ff9a3c';
const LENS_CORE = '#ffe0b0';

/** 주황 단안 렌즈 (open 이 아니면 가는 틈) */
function lens(ctx: Ctx, x: number, y: number, rr: number, open: boolean): void {
  ctx.fillStyle = STEEL_DEEP;
  circle(ctx, x, y, rr * 1.35);
  ctx.fill();
  if (!open) {
    ctx.fillStyle = LENS;
    ctx.fillRect(x - rr * 0.25, y - rr, rr * 0.5, rr * 2);
    return;
  }
  ctx.fillStyle = LENS;
  circle(ctx, x, y, rr);
  ctx.fill();
  ctx.fillStyle = LENS_CORE;
  circle(ctx, x + rr * 0.25, y - rr * 0.25, rr * 0.42);
  ctx.fill();
}

/**
 * F4 정찰 드론 (chaser@machine): 앞이 뾰족한 삼각형 판(1.4r), 가운데 주황 단안. 2프레임 단안 깜빡.
 * 바닥 그림자는 렌더러(hover).
 */
export function drawScoutDrone(ctx: Ctx, r: number, phase: number, body: string): void {
  const f = frameOf(phase, 2);
  const tri = (k: number, dx: number, dy: number): void => {
    ctx.beginPath();
    ctx.moveTo(dx + r * 0.85 * k, dy);
    ctx.quadraticCurveTo(dx - r * 0.1 * k, dy - r * 0.32 * k, dx - r * 0.55 * k, dy - r * 0.72 * k);
    ctx.quadraticCurveTo(dx - r * 0.4 * k, dy, dx - r * 0.55 * k, dy + r * 0.72 * k);
    ctx.quadraticCurveTo(dx - r * 0.1 * k, dy + r * 0.32 * k, dx + r * 0.85 * k, dy);
  };
  ctx.fillStyle = STEEL_DEEP;
  tri(1, 0, 0);
  ctx.fill();
  ctx.fillStyle = STEEL_SHADE;
  tri(0.86, -r * 0.02, r * 0.02);
  ctx.fill();
  ctx.fillStyle = body;
  tri(0.66, r * 0.02, -r * 0.08);
  ctx.fill();
  // 판 겹침 선
  ctx.strokeStyle = STEEL_DEEP;
  ctx.lineWidth = r * 0.08;
  ctx.beginPath();
  ctx.moveTo(-r * 0.32, -r * 0.42);
  ctx.lineTo(-r * 0.32, r * 0.42);
  ctx.stroke();
  lens(ctx, r * 0.08, 0, r * 0.15 * GLOW, f === 0);
}

/**
 * F4 돌격 드론 (runner@machine): 길쭉한 다트형(길이 1.8r), 양옆 짧은 칼날 날개, 뒤쪽 주황 분사(짧음/김 교대).
 */
export function drawAssaultDrone(ctx: Ctx, r: number, phase: number, body: string): void {
  const f = frameOf(phase, 4);
  const flame = f % 2 === 0 ? 0.35 : 0.65;
  // 분사
  ctx.fillStyle = LENS;
  ctx.beginPath();
  ctx.moveTo(-r * 0.8, -r * 0.18);
  ctx.lineTo(-r * (0.85 + flame), 0);
  ctx.lineTo(-r * 0.8, r * 0.18);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = LENS_CORE;
  ctx.beginPath();
  ctx.moveTo(-r * 0.8, -r * 0.08);
  ctx.lineTo(-r * (0.82 + flame * 0.55), 0);
  ctx.lineTo(-r * 0.8, r * 0.08);
  ctx.closePath();
  ctx.fill();
  // 칼날 날개
  for (const side of [-1, 1]) {
    ctx.fillStyle = STEEL_DEEP;
    ctx.beginPath();
    ctx.moveTo(r * 0.15, side * r * 0.2);
    ctx.lineTo(-r * 0.55, side * r * 0.85);
    ctx.lineTo(-r * 0.4, side * r * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = STEEL_SHADE;
    ctx.beginPath();
    ctx.moveTo(r * 0.05, side * r * 0.22);
    ctx.lineTo(-r * 0.45, side * r * 0.68);
    ctx.lineTo(-r * 0.35, side * r * 0.24);
    ctx.closePath();
    ctx.fill();
  }
  // 다트 몸
  ctx.fillStyle = STEEL_DEEP;
  ctx.beginPath();
  ctx.moveTo(r * 1.0, 0);
  ctx.quadraticCurveTo(r * 0.3, -r * 0.34, -r * 0.82, -r * 0.24);
  ctx.lineTo(-r * 0.82, r * 0.24);
  ctx.quadraticCurveTo(r * 0.3, r * 0.34, r * 1.0, 0);
  ctx.fill();
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(r * 0.85, -r * 0.02);
  ctx.quadraticCurveTo(r * 0.25, -r * 0.24, -r * 0.7, -r * 0.16);
  ctx.lineTo(-r * 0.7, r * 0.02);
  ctx.closePath();
  ctx.fill();
  lens(ctx, r * 0.42, 0, r * 0.12 * GLOW, true);
}

/**
 * F4 소형 보행기 (brute@machine): 낮고 넓은 타원 동체 + 양옆으로 굽어 나간 게걸음 다리 4개(대각 교대),
 * 포탑 없이 앞쪽 집게 2개, 앞 주황 단안.
 */
export function drawMiniWalker(ctx: Ctx, r: number, phase: number, body: string): void {
  const f = frameOf(phase, 4);
  const a = f === 0 ? 1 : f === 2 ? -1 : 0;
  // 다리 4개 (무릎이 바깥으로 꺾인 게걸음), 대각 교대. 앞다리는 앞으로, 뒷다리는 뒤로 벌어진다
  ctx.lineCap = 'round';
  const legs: [number, number, number, number, number, number, number][] = [
    // hipX, hipY, kneeX, kneeY, footX, footY, 위상
    [0.15, 0.4, 0.38, 0.92, 0.66, 1.16, 1],
    [-0.18, 0.4, -0.42, 0.92, -0.7, 1.12, -1],
  ];
  for (const side of [-1, 1]) {
    for (const [hx, hy, kx, ky, fx, fy, k] of legs) {
      const sw = a * k * side * r * 0.12;
      ctx.strokeStyle = STEEL_DEEP;
      ctx.lineWidth = r * 0.13;
      ctx.beginPath();
      ctx.moveTo(r * hx, side * r * hy);
      ctx.lineTo(r * kx + sw * 0.5, side * r * ky);
      ctx.lineTo(r * fx + sw, side * r * fy);
      ctx.stroke();
      ctx.fillStyle = STEEL_SHADE;
      circle(ctx, r * kx + sw * 0.5, side * r * ky, r * 0.09);
      ctx.fill();
    }
  }
  // 앞 집게 2개
  for (const side of [-1, 1]) {
    const tx = r * (0.86 + (a * side > 0 ? 0.06 : 0));
    const ty = side * r * 0.3;
    ctx.strokeStyle = STEEL_DEEP;
    ctx.lineWidth = r * 0.11;
    ctx.beginPath();
    ctx.moveTo(r * 0.38, side * r * 0.24);
    ctx.lineTo(tx, ty);
    ctx.lineTo(tx + r * 0.2, ty - side * r * 0.12);
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx + r * 0.18, ty + side * r * 0.06);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  // 동체: 판재 겹침 (낮고 넓은 타원)
  ctx.fillStyle = STEEL_DEEP;
  ellipse(ctx, 0, 0, r * 0.5, r * 0.62);
  ctx.fill();
  ctx.fillStyle = STEEL_SHADE;
  ellipse(ctx, -r * 0.02, r * 0.02, r * 0.44, r * 0.56);
  ctx.fill();
  ctx.fillStyle = body;
  ellipse(ctx, r * 0.02, -r * 0.07, r * 0.32, r * 0.42);
  ctx.fill();
  ctx.strokeStyle = STEEL_DEEP;
  ctx.lineWidth = r * 0.06;
  ctx.beginPath();
  ctx.moveTo(-r * 0.18, -r * 0.48);
  ctx.quadraticCurveTo(-r * 0.04, 0, -r * 0.18, r * 0.48);
  ctx.stroke();
  lens(ctx, r * 0.34, 0, r * 0.12 * GLOW, true);
}

/**
 * H 혼성 둥지 문양 (챕터 6~7): 짙은 자주 혈관 무늬 2줄. 계통 스프라이트 위에 알파 0.6 으로 덧그린다.
 * 몸 중심부에만 걸치도록 짧게 그린다(모든 계통 실루엣 안쪽).
 */
export function drawNestVeins(ctx: Ctx, r: number): void {
  ctx.strokeStyle = '#5a2f6e';
  ctx.lineWidth = r * 0.12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(r * 0.25, -r * 0.08);
  ctx.quadraticCurveTo(-r * 0.05, -r * 0.32, -r * 0.42, -r * 0.18);
  ctx.moveTo(r * 0.15, r * 0.12);
  ctx.quadraticCurveTo(-r * 0.12, r * 0.34, -r * 0.4, r * 0.24);
  ctx.moveTo(-r * 0.05, -r * 0.27);
  ctx.lineTo(-r * 0.12, -r * 0.4);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

SKIN_DRAW['chaser@infested'] = drawBroodLarva;
SKIN_DRAW['runner@infested'] = drawBroodling;
SKIN_DRAW['brute@infested'] = drawHardenedHost;
SKIN_DRAW['chaser@machine'] = drawScoutDrone;
SKIN_DRAW['runner@machine'] = drawAssaultDrone;
SKIN_DRAW['brute@machine'] = drawMiniWalker;
