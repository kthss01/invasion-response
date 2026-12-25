// 분대 능력 효과 표시 (07 능력, 시뮬레이션 state.squadFx·Enemy.fx). 읽기 전용이며 판정과 무관하다.
// 애니메이션은 시뮬레이션 시간(at)을 써서 일시정지 중에는 멈춘다. 좌표는 픽셀 격자(PIXEL.wuPerPx)에 맞춘다.
// - drawFieldFxUnder: 불길 바닥(그을음·불꽃 혀). 적·대원보다 아래
// - drawEnemyStatusFx: 적 상태(감속 고리·부식 방울·표적 꺾쇠). 적 위
// - drawFieldFxOver: 연막 구름, 보호 장막 거품, 전투 처치 가속 잔상. 대원 위
import { ABILITY_FX, PIXEL } from '../content/visuals';
import type { Enemy, RunState } from '../simulation/state';
import type { SoldierDrawState } from './squadView';
import { drawDisc } from './fx/bake';
import { drawClassFxOver } from './fx/classFx';

const PX = PIXEL.wuPerPx;
/** 표적 지정: 흰 꺾쇠와 저격병 색 겹갈매기 */
const MARK_COLOR = '#f4f8ff';
const MARK_TIP = '#7fe08a';
const MARK_INK = '#0b1016';
/** 분대 이동 가속의 잔상 (의무병 색) */
const CARE_COLOR = '#bfe6ff';
const snap = (v: number): number => Math.round(v / PX) * PX;

/** 0~1 해시 (정수 시드) */
function rand(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** 끝나기 직전 깜박임: 남은 시간이 fadeSec 아래면 4Hz 로 꺼졌다 켜진다 */
function blinkOff(left: number, at: number): boolean {
  return left < ABILITY_FX.fadeSec && Math.floor(at * 8) % 2 === 0;
}

/** 픽셀 원판 (채움) */
function pixelDisc(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  const step = PX;
  for (let y = -r; y <= r; y += step) {
    const w = Math.sqrt(Math.max(0, r * r - y * y));
    ctx.fillRect(snap(cx - w), snap(cy + y), snap(w * 2) || PX, step);
  }
}

// ─── 불길 (바닥) ─────────────────────────────────────────

export function drawFieldFxUnder(ctx: CanvasRenderingContext2D, state: RunState, at: number, inView: (x: number, y: number, m: number) => boolean): void {
  const f = ABILITY_FX.fire;
  for (let i = 0; i < state.squadFx.fires.length; i++) {
    const z = state.squadFx.fires[i];
    if (!inView(z.x, z.y, z.radius)) continue;
    const fade = Math.min(1, z.left / ABILITY_FX.fadeSec);
    // 그을음 바닥
    drawDisc(ctx, f.scorch, z.x, z.y, z.radius);
    // 바닥에 번지는 불빛
    ctx.globalAlpha = (0.13 + 0.04 * Math.sin(at * 9 + i)) * fade;
    drawDisc(ctx, f.mid, z.x, z.y, z.radius * 0.85);
    ctx.globalAlpha = 1;
    // 가장자리 불씨 고리 (주기마다 피해가 들어가는 순간 밝아진다)
    const pulse = z.tickLeft < 0.12 ? 1 : 0.55;
    ctx.globalAlpha = pulse * fade;
    ctx.fillStyle = f.edge;
    const n = Math.max(12, Math.round(z.radius / 4));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + at * 0.6;
      ctx.fillRect(snap(z.x + Math.cos(a) * z.radius), snap(z.y + Math.sin(a) * z.radius), PX * 2, PX);
    }
    // 불꽃 혀: 위로 흔들리며 타오르는 세모 기둥
    for (let k = 0; k < f.tongues; k++) {
      const seed = i * 31 + k * 7;
      const ang = rand(seed) * Math.PI * 2;
      const dist = Math.sqrt(rand(seed + 1)) * z.radius * 0.85;
      const x = z.x + Math.cos(ang) * dist;
      const y = z.y + Math.sin(ang) * dist;
      const flick = Math.floor(at * 10 + seed) % 3;
      const h = (14 + rand(seed + 2) * 14) * (0.7 + flick * 0.15);
      ctx.globalAlpha = 0.9 * fade;
      ctx.fillStyle = f.edge;
      ctx.fillRect(snap(x - PX * 2), snap(y - h * 0.45), PX * 4, snap(h * 0.45));
      ctx.fillStyle = f.mid;
      ctx.fillRect(snap(x - PX * 1.5), snap(y - h * 0.8), PX * 3, snap(h * 0.6));
      ctx.fillStyle = f.core;
      ctx.fillRect(snap(x - PX / 2), snap(y - h), PX * 2, snap(h * 0.5));
    }
    ctx.globalAlpha = 1;
  }
}

// ─── 적 상태 ─────────────────────────────────────────────

function enemyFx(ctx: CanvasRenderingContext2D, e: Enemy, at: number): void {
  const fx = e.fx;
  if (!fx) return;
  const r = e.radius;
  if (fx.slowLeft > 0 && !blinkOff(fx.slowLeft, at)) {
    // 감속: 발밑 파란 고리 (끊긴 사슬처럼 8조각)
    ctx.fillStyle = ABILITY_FX.slow.color;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      ctx.fillRect(snap(e.x + Math.cos(a) * (r + 3) - PX), snap(e.y + Math.sin(a) * (r + 3) * 0.6 + r * 0.6), PX * 2, PX);
    }
  }
  if (fx.corrodeLeft > 0 && !blinkOff(fx.corrodeLeft, at)) {
    // 부식: 몸에서 녹색 방울이 떨어진다 (3개, 시간에 따라 아래로)
    for (let k = 0; k < 3; k++) {
      const phase = (at * 1.4 + k / 3 + e.id * 0.13) % 1;
      const x = e.x + (k - 1) * r * 0.6;
      const y = e.y - r * 0.4 + phase * r * 1.4;
      ctx.globalAlpha = 1 - phase * 0.6;
      ctx.fillStyle = '#000000';
      ctx.fillRect(snap(x - PX * 1.5), snap(y - PX / 2), PX * 3, PX * 4);
      ctx.fillStyle = ABILITY_FX.corrode.dark;
      ctx.fillRect(snap(x - PX), snap(y), PX * 2, PX * 3);
      ctx.fillStyle = ABILITY_FX.corrode.color;
      ctx.fillRect(snap(x - PX), snap(y), PX, PX * 2);
    }
    // 몸 둘레 녹색 거품 (깜박)
    if (Math.floor(at * 5 + e.id) % 2 === 0) {
      ctx.fillStyle = ABILITY_FX.corrode.color;
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + e.id;
        ctx.fillRect(snap(e.x + Math.cos(a) * (r + 1)), snap(e.y + Math.sin(a) * (r + 1)), PX, PX);
      }
    }
    ctx.globalAlpha = 1;
  }
  if (fx.markLeft > 0 && !blinkOff(fx.markLeft, at)) {
    // 표적 지정: 몸을 감싸는 흰 꺾쇠 네 개가 천천히 조여들었다 풀리고, 머리 위에서 저격병 색 겹갈매기가 내리찍는다.
    // 빨강은 적의 위험 예고에 남겨 두려고 아군 표식은 흰색과 병과 색으로 그린다
    const d = r + 6 + Math.round(Math.sin(at * 6) * 1.5) * PX * 0.5;
    const len = PX * 3;
    const cx0 = snap(e.x);
    const bob = Math.floor(at * 4) % 2;
    for (const [color, m] of [
      [MARK_INK, PX / 2],
      [MARK_COLOR, 0],
    ] as const) {
      ctx.fillStyle = color;
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ] as const) {
        const cx = snap(e.x + sx * d);
        const cy = snap(e.y + sy * d);
        ctx.fillRect((sx < 0 ? cx : cx - len + PX) - m, cy - m, len + m * 2, PX + m * 2);
        ctx.fillRect(cx - m, (sy < 0 ? cy : cy - len + PX) - m, PX + m * 2, len + m * 2);
      }
    }
    for (const [color, m] of [
      [MARK_INK, PX / 2],
      [MARK_TIP, 0],
    ] as const) {
      ctx.fillStyle = color;
      for (let k = 0; k < 2; k++) {
        const ty = snap(e.y - r - 20) + (k * 3 + bob) * PX;
        for (let i = -2; i <= 2; i++) ctx.fillRect(cx0 + i * PX - PX / 2 - m, ty + (2 - Math.abs(i)) * PX - m, PX + m * 2, PX + m * 2);
      }
    }
  }
}

export function drawEnemyStatusFx(ctx: CanvasRenderingContext2D, state: RunState, at: number, inView: (x: number, y: number, m: number) => boolean): void {
  for (const e of state.enemies) {
    if (!e.fx || !e.alive) continue;
    if (!inView(e.x, e.y, e.radius + 20)) continue;
    enemyFx(ctx, e, at);
  }
  const b = state.boss;
  if (b && b.alive && b.fx && !state.enemies.includes(b)) enemyFx(ctx, b, at);
}

// ─── 연막·보호 장막·가속 (대원 위) ─────────────────────────

export function drawFieldFxOver(
  ctx: CanvasRenderingContext2D,
  state: RunState,
  squad: readonly SoldierDrawState[] | null,
  at: number,
  inView: (x: number, y: number, m: number) => boolean,
): void {
  const fx = state.squadFx;
  for (let i = 0; i < fx.smokes.length; i++) {
    const z = fx.smokes[i];
    if (!inView(z.x, z.y, z.radius)) continue;
    const sm = z.conceal ? ABILITY_FX.concealSmoke : ABILITY_FX.smoke; // 은폐 연막탄은 푸른 잿빛으로 구분한다
    const fade = Math.min(1, z.left / ABILITY_FX.fadeSec);
    // 뭉게구름은 테두리에 두껍게, 가운데는 옅은 안개로: 안에 선 대원과 그 발밑 표시가 비쳐 보여야 한다.
    // 예전에는 가운데에 큰 덩어리와 둘레 덩어리가 대여섯 겹 쌓여 분대가 통째로 가려졌다. 짙은 연막(감소율 큼)은 더 진하다
    const dense = z.reduction >= 0.5 ? 1.25 : 1;
    const base = sm.alpha * fade * dense;
    ctx.globalAlpha = base * 0.2;
    drawDisc(ctx, sm.mid, z.x, z.y, z.radius * 0.8);
    for (let k = 1; k < sm.puffs; k++) {
      const seed = i * 17 + k * 5;
      const a = ((k + rand(seed) * 0.5) / (sm.puffs - 1)) * Math.PI * 2 + at * 0.12;
      const d = z.radius * (0.68 + rand(seed + 3) * 0.14);
      const pr = z.radius * (0.32 + rand(seed + 4) * 0.1) * (1 + Math.sin(at * 0.8 + k) * 0.06);
      const x = z.x + Math.cos(a) * d;
      const y = z.y + Math.sin(a) * d * 0.9;
      ctx.globalAlpha = base * 0.5;
      drawDisc(ctx, sm.dark, x, y + PX * 2, pr);
      drawDisc(ctx, k % 3 === 0 ? sm.light : sm.mid, x, y, pr * 0.85);
    }
    // 막아 주는 범위의 끝: 구름 위에 밝은 점선 (바닥의 점선은 무리와 구름에 묻힌다)
    ctx.globalAlpha = 0.8 * fade;
    ctx.fillStyle = sm.light;
    const n = Math.round(z.radius / 7);
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 - at * 0.12;
      ctx.fillRect(snap(z.x + Math.cos(a) * z.radius), snap(z.y + Math.sin(a) * z.radius), PX * 2, PX);
    }
    ctx.globalAlpha = 1;
  }
  drawClassFxOver(ctx, state, at); // 병과 능력: 보호막의 막, 날아가는 십자, 빛기둥, 겹화살 (fx/classFx.ts)
  if (!squad) return;
  // 이중 방호·전투 처치 가속: 움직이는 대원 뒤 하늘빛 잔상 세 줄 (노랑은 주의·목표에 남겨 둔다)
  if (fx.careLeft > 0 && !blinkOff(fx.careLeft, at)) {
    ctx.fillStyle = CARE_COLOR;
    for (const s of squad) {
      if (s.life !== 'active' || !s.moving) continue;
      const fl = Math.hypot(s.faceX, s.faceY) || 1;
      const bx = -s.faceX / fl;
      const by = -s.faceY / fl;
      for (let k = 0; k < 3; k++) {
        const off = (k - 1) * 5;
        const x = s.x + bx * (s.radius + 4) - by * off;
        const y = s.y + by * (s.radius + 4) + bx * off;
        ctx.globalAlpha = 0.7 - k * 0.15;
        ctx.fillRect(snap(x + bx * 6), snap(y + by * 6), PX * 2, PX);
        ctx.fillRect(snap(x), snap(y), PX, PX);
      }
    }
    ctx.globalAlpha = 1;
  }
  // 보호 장막: 활동 중인 대원마다 하늘색 육각 거품, 끝날 때 깜박임
  if (fx.shelterLeft > 0 && !blinkOff(fx.shelterLeft, at)) {
    const rgb = ABILITY_FX.shelter.rgb;
    for (const s of squad) {
      if (s.life !== 'active') continue;
      const R = ABILITY_FX.shelter.ring + Math.round(Math.sin(at * 4 + s.x * 0.01) * 1);
      ctx.fillStyle = `rgba(${rgb}, 0.12)`;
      pixelDisc(ctx, s.x, s.y, R);
      ctx.fillStyle = `rgba(${rgb}, 0.85)`;
      for (let k = 0; k < 6; k++) {
        const a0 = (k / 6) * Math.PI * 2 + Math.PI / 6;
        const a1 = ((k + 1) / 6) * Math.PI * 2 + Math.PI / 6;
        for (let t = 0; t <= 1; t += 0.2) {
          const x = s.x + Math.cos(a0) * R * (1 - t) + Math.cos(a1) * R * t;
          const y = s.y + Math.sin(a0) * R * (1 - t) + Math.sin(a1) * R * t;
          ctx.fillRect(snap(x), snap(y), PX, PX);
        }
      }
      // 위쪽 반짝임
      const glint = Math.floor(at * 3) % 6;
      const ga = (glint / 6) * Math.PI * 2 + Math.PI / 6;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(snap(s.x + Math.cos(ga) * R), snap(s.y + Math.sin(ga) * R), PX, PX);
    }
  }
}
