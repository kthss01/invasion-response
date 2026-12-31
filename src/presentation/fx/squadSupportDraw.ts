// 본부 지원 여섯 가지의 전장 그림 [잠정] (19 문서 4절). squadSkillFx.ts 가 층마다 부른다. 상태(state.squadSkill)를 읽기만 한다.
// 수치는 옮겨 적지 않고 SQUAD_SKILL 과 상태에서 읽는다. 우리 편 예고는 분대 표식 색 + 흰색이다 (적의 위험 예고는 빨강).
import { SQUAD_SKILL } from '../../content/squadSpecialties';
import type { SquadSkillRun, SupportBomb, SupportCrate, SupportDrone, SupportHeli, SupportPass, SupportPost } from '../../simulation/squadSkill';
import type { RunState } from '../../simulation/state';
import { drawDisc, drawLabel } from './bake';
import type { FxKit } from './kit';
import { clamp01, drawArt, easeOut, groundShadow, noise, PX, snap, TAU, toneRing, toneStroke, type Ctx, type InView, type Tone } from './squadSupportArt';

/** 한 프레임의 그리기 재료 */
export interface Scene {
  ctx: Ctx;
  state: RunState;
  run: SquadSkillRun;
  tone: Tone;
  /** 연출 시계(초) */
  at: number;
  /** 움직임 줄이기 */
  calm: boolean;
  indoor: boolean;
  inView: InView;
  kit: FxKit;
  /** 이번 프레임에 0.1초 박자가 넘어갔다 (연기처럼 가끔 내는 것) */
  beat: boolean;
}

export const DUST = '#c9b68c';
export const DUST_DARK = '#8a7652';

/** 네 귀퉁이 꺾쇠 (표적 표시) */
function bracket(ctx: Ctx, x: number, y: number, d: number, arm: number): void {
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.moveTo(x + sx * d, y + sy * (d - arm));
    ctx.lineTo(x + sx * d, y + sy * d);
    ctx.lineTo(x + sx * (d - arm), y + sy * d);
  }
}

/** 작은 드론의 도는 날개 네 개: 두 모양이 번갈아 보인다 */
function miniRotors(ctx: Ctx, x: number, y: number, arm: number, flip: boolean, a = 0.7): void {
  ctx.fillStyle = `rgba(236, 243, 248, ${a})`;
  const [cx, cy] = [snap(x), snap(y)];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const [rx, ry] = [cx + sx * arm, cy + sy * arm];
      if (flip) ctx.fillRect(rx - PX * 2, ry - PX / 2, PX * 4, PX);
      else ctx.fillRect(rx - PX / 2, ry - PX * 2, PX, PX * 4);
    }
  }
}

/** 큰 날개: 옅은 원판과 도는 날 */
function rotor(ctx: Ctx, x: number, y: number, r: number, spin: number, a: number): void {
  ctx.globalAlpha = 0.13 * a;
  drawDisc(ctx, '#e6edf2', x, y, r);
  ctx.globalAlpha = a;
  ctx.beginPath();
  for (let i = 0; i < 2; i++) {
    const [dx, dy] = [Math.cos(spin + (i * Math.PI) / 2) * r, Math.sin(spin + (i * Math.PI) / 2) * r];
    ctx.moveTo(x - dx, y - dy);
    ctx.lineTo(x + dx, y + dy);
  }
  ctx.strokeStyle = 'rgba(14, 20, 26, 0.82)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(226, 233, 239, 0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

// ─── 공중 폭격 ───────────

/** 띠 위에서 기체가 있는 자리: 띠 가운데에서 잰 거리 */
function passDist(p: SupportPass): number {
  const c = SQUAD_SKILL.storm;
  return -p.length / 2 + ((p.t - c.warn) / c.pass) * p.length;
}
const stripHalf = (): number => SQUAD_SKILL.storm.radius * 0.6;

export function stormUnder(s: Scene): void {
  const { ctx, run, tone } = s;
  const c = SQUAD_SKILL.storm;
  const w = stripHalf();
  for (const p of run.passes) {
    if (p.t >= c.warn + c.pass) continue;
    const half = p.length / 2;
    const [nx, ny] = [-p.dirY, p.dirX];
    ctx.beginPath();
    ctx.moveTo(p.x - p.dirX * half + nx * w, p.y - p.dirY * half + ny * w);
    ctx.lineTo(p.x + p.dirX * half + nx * w, p.y + p.dirY * half + ny * w);
    ctx.lineTo(p.x + p.dirX * half - nx * w, p.y + p.dirY * half - ny * w);
    ctx.lineTo(p.x - p.dirX * half - nx * w, p.y - p.dirY * half - ny * w);
    ctx.closePath();
    ctx.fillStyle = `rgba(${tone.rgb}, 0.13)`;
    ctx.fill();
  }
  // 불탄 자리: 그을음 위에 옅은 불빛
  for (const b of run.burns) {
    if (!s.inView(b.x, b.y, b.radius)) continue;
    const a = Math.min(1, b.left / 0.8);
    ctx.globalAlpha = 0.45 * a;
    drawDisc(ctx, '#17120e', b.x, b.y, b.radius * 0.9);
    ctx.globalAlpha = 0.2 * a;
    drawDisc(ctx, '#e8651a', b.x, b.y, b.radius * 0.6);
  }
  ctx.globalAlpha = 1;
}

export function stormMid(s: Scene): void {
  const { ctx, run, tone, at, calm } = s;
  const c = SQUAD_SKILL.storm;
  const w = stripHalf();
  for (const p of run.passes) {
    const d = passDist(p);
    const half = p.length / 2;
    const [nx, ny] = [-p.dirY, p.dirX];
    if (p.t < c.warn + c.pass) {
      // 띠의 두 가장자리
      ctx.beginPath();
      for (const sg of [1, -1]) {
        ctx.moveTo(p.x - p.dirX * half + nx * w * sg, p.y - p.dirY * half + ny * w * sg);
        ctx.lineTo(p.x + p.dirX * half + nx * w * sg, p.y + p.dirY * half + ny * w * sg);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();
      // 띠를 따라 흐르는 갈매기 무늬: 기체가 아직 지나지 않은 쪽만
      const gap = 76;
      ctx.beginPath();
      for (let q = -half + (calm ? gap / 2 : (at * 560) % gap); q < half; q += gap) {
        if (q < d + 30) continue;
        const [cx, cy] = [p.x + p.dirX * q, p.y + p.dirY * q];
        ctx.moveTo(cx - p.dirX * 12 + nx * 16, cy - p.dirY * 12 + ny * 16);
        ctx.lineTo(cx + p.dirX * 6, cy + p.dirY * 6);
        ctx.lineTo(cx - p.dirX * 12 - nx * 16, cy - p.dirY * 12 - ny * 16);
      }
      toneStroke(ctx, tone, 0.95, 4, 2);
    }
    // 기체의 그림자: 띠 바로 위를 지난다
    const [px, py] = [p.x + p.dirX * d, p.y + p.dirY * d];
    if (s.inView(px, py, 200)) {
      ctx.globalAlpha = 0.34;
      drawArt(ctx, s.indoor ? 'bigDrone' : 'plane', px, py, Math.atan2(p.dirY, p.dirX), tone, true);
      ctx.globalAlpha = 1;
    }
  }
  // 떨어질 자리의 눈금과 떨어지는 폭탄
  for (const b of run.bombs) {
    if (b.src !== 'bomb' || !s.inView(b.x, b.y, 120)) continue;
    const [cx, cy] = [snap(b.x), snap(b.y)];
    if (b.left > 0.22) {
      ctx.fillStyle = '#05080c';
      ctx.fillRect(cx - PX * 3, cy - PX * 3, PX * 6, PX * 6);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - PX * 2, cy - PX * 2, PX * 4, PX * 4);
      ctx.fillStyle = tone.hex;
      ctx.fillRect(cx - PX, cy - PX, PX * 2, PX * 2);
      continue;
    }
    const f = 1 - b.left / 0.22;
    groundShadow(ctx, b.x, b.y, 5 + 12 * f, 3 + 6 * f, 0.4);
    const top = snap(b.y - (1 - f) * 110);
    ctx.fillStyle = '#05080c';
    ctx.fillRect(cx - PX * 2, top - PX * 6, PX * 4, PX * 7);
    ctx.fillStyle = '#7c8892';
    ctx.fillRect(cx - PX, top - PX * 5, PX * 2, PX * 5);
    ctx.fillStyle = tone.hex;
    ctx.fillRect(cx - PX, top - PX * 6, PX * 2, PX);
  }
  drawFlames(s);
}

/** 불타는 띠: 자리마다 혀 모양 불꽃 몇 가닥(아래는 넓고 붉게, 위는 좁고 노랗게). 색마다 한 번에 칠한다 */
function drawFlames(s: Scene): void {
  const { ctx, run, at, calm } = s;
  if (run.burns.length === 0) return;
  const phase = calm ? 0 : Math.floor(at * 9);
  const n = 5;
  // [색, 폭(아트 픽셀), 높이의 어디부터 어디까지]
  for (const [color, w, f0, f1] of [['#a8300c', 8, 0, 0.3], ['#e8651a', 6, 0.15, 0.7], ['#ffab2e', 4, 0.3, 0.9], ['#ffe27a', 2, 0.25, 0.6], ['#e8651a', 2, 0.7, 1]] as const) {
    ctx.fillStyle = color;
    for (const b of run.burns) {
      if (!s.inView(b.x, b.y, b.radius)) continue;
      const seed = b.x * 0.37 + b.y * 0.11;
      const live = Math.ceil(n * Math.min(1, b.left / 0.7));
      for (let j = 0; j < live; j++) {
        const a = noise(seed + j) * TAU;
        const d = b.radius * 0.7 * Math.sqrt(noise(seed + j + 5));
        const h = 16 + 22 * noise(seed + j * 3 + phase * 7);
        const lean = calm ? 0 : (noise(seed + j + phase * 3) - 0.5) * 6 * f1;
        ctx.fillRect(snap(b.x + Math.cos(a) * d + lean) - (w * PX) / 2, snap(b.y + Math.sin(a) * d * 0.8 - h * f1), w * PX, snap(h * (f1 - f0)));
      }
    }
  }
  // 가끔 검은 연기가 오른다
  if (s.beat && !calm) {
    const b = run.burns[Math.floor(at * 10) % run.burns.length];
    s.kit.smoke(b.x, b.y - 10, 16, 0.9, '#221d19', 0.3, 8, -34);
  }
}

export function stormTop(s: Scene): void {
  const { ctx, run, tone } = s;
  for (const p of run.passes) {
    const d = passDist(p);
    // 기체는 그림자보다 왼쪽 위에 떠 있다
    const [lift, side] = s.indoor ? [-14, -6] : [-64, -30];
    const [px, py] = [p.x + p.dirX * d + side, p.y + p.dirY * d + lift];
    if (!s.inView(px, py, 420)) continue;
    const a = Math.atan2(p.dirY, p.dirX);
    if (s.indoor) {
      drawArt(ctx, 'bigDrone', px, py, a, tone);
      miniRotors(ctx, px, py, 18, Math.floor(s.at * 30) % 2 === 0 || s.calm);
      continue;
    }
    // 날개 끝에서 뒤로 끌리는 흰 줄
    const [nx, ny] = [-p.dirY, p.dirX];
    ctx.beginPath();
    for (const sg of [1, -1]) {
      const [wx, wy] = [px - p.dirX * 20 + nx * 48 * sg, py - p.dirY * 20 + ny * 48 * sg];
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx - p.dirX * 300, wy - p.dirY * 300);
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 3;
    ctx.stroke();
    // 대원을 덮는 순간에는 반투명하게
    if (s.state.squad.some((m) => m.state === 'active' && Math.abs(m.x - px) < 70 && Math.abs(m.y - py) < 60)) ctx.globalAlpha = 0.45;
    drawArt(ctx, 'plane', px, py, a, tone);
    ctx.globalAlpha = 1;
  }
}

// ─── 포병 사격 ───────────

export function batteryMid(s: Scene): void {
  const { ctx, run, tone } = s;
  for (const b of run.bombs) {
    if (b.src !== 'shell' || !s.inView(b.x, b.y, b.radius + 40)) continue;
    drawReticle(ctx, b, tone);
    const fall = 0.42;
    if (b.left > fall) continue;
    // 마지막 순간: 그림자가 커지고 포탄이 내려온다
    const f = 1 - b.left / fall;
    groundShadow(ctx, b.x, b.y, 7 + 20 * f, 4 + 10 * f, 0.25 + 0.25 * f);
    const top = snap(b.y - (1 - f) * 380);
    const cx = snap(b.x);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.fillRect(cx - PX, top - 70, PX * 2, 56);
    ctx.fillStyle = '#05080c';
    ctx.fillRect(cx - PX * 3, top - PX * 8, PX * 6, PX * 10);
    ctx.fillStyle = '#6f7a55';
    ctx.fillRect(cx - PX * 2, top - PX * 7, PX * 4, PX * 6);
    ctx.fillStyle = '#c9a03f';
    ctx.fillRect(cx - PX * 2, top - PX * 3, PX * 4, PX);
    ctx.fillStyle = '#d9dee2';
    ctx.fillRect(cx - PX, top - PX, PX * 2, PX * 2);
    if (!s.indoor) continue;
    // 실내: 뚫린 천장의 조각과 먼지가 함께 떨어진다
    const seed = b.x * 0.13 + b.y * 0.29;
    for (let i = 0; i < 5; i++) {
      const [ox, lag] = [(noise(seed + i) - 0.5) * 60, noise(seed + i + 9) * 90];
      const y = snap(b.y - (1 - f) * 300 - lag * (1 - f) + (noise(seed + i + 4) - 0.5) * 24);
      ctx.fillStyle = '#05080c';
      ctx.fillRect(snap(b.x + ox) - PX * 2, y - PX * 2, PX * 4, PX * 4);
      ctx.fillStyle = i % 2 ? '#8f98a0' : '#b9c0c6';
      ctx.fillRect(snap(b.x + ox) - PX, y - PX, PX * 2, PX * 2);
    }
    ctx.fillStyle = 'rgba(200, 204, 208, 0.35)';
    for (let i = 0; i < 4; i++) ctx.fillRect(snap(b.x + (noise(seed + i + 20) - 0.5) * 50), snap(b.y - 40 - noise(seed + i + 30) * 200 * (1 - f)), PX, PX * 6);
  }
}

/** 떨어질 자리의 과녁: 분대 색 고리, 네 눈금, 좁혀 드는 흰 고리 */
function drawReticle(ctx: Ctx, b: SupportBomb, tone: Tone): void {
  const r = b.radius * 0.42;
  toneRing(ctx, b.x, b.y, r, tone, 0.9, 4, 2);
  ctx.fillStyle = '#ffffff';
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ctx.fillRect(snap(b.x + dx * (r + 7)) - PX * (dx ? 2 : 1), snap(b.y + dy * (r + 7)) - PX * (dy ? 2 : 1), PX * (dx ? 4 : 2), PX * (dy ? 4 : 2));
  ctx.beginPath();
  ctx.arc(b.x, b.y, Math.max(2, r * clamp01(b.left / b.total)), 0, TAU);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

// ─── 드론 떼 ───────────

export function drillMid(s: Scene): void {
  const { ctx, run, tone, at, state } = s;
  if (run.drones.length === 0) return;
  const c = SQUAD_SKILL.drill;
  const p = state.player;
  // 모이는 동안: 분대 둘레의 도는 점선 고리
  if (run.drones.some((d) => d.rally > 0)) {
    ctx.fillStyle = `rgba(${tone.rgb}, 0.85)`;
    const turn = s.calm ? 0 : at * 1.6;
    for (let i = 0; i < 28; i++) ctx.fillRect(snap(p.x + Math.cos((i / 28) * TAU + turn) * c.ring) - PX, snap(p.y + Math.sin((i / 28) * TAU + turn) * c.ring) - PX, PX * 2, PX * 2);
  }
  // 그림자
  ctx.globalAlpha = 0.3;
  for (const d of run.drones) if (s.inView(d.x, d.y, 40)) drawArt(ctx, 'drone', d.x + 5, d.y + 14, 0, tone, true);
  ctx.globalAlpha = 1;
  // 파고드는 드론: 표적까지의 선과 표적 표시 (같은 표적은 한 번만)
  const seen = new Set<number>();
  ctx.beginPath();
  for (const d of run.drones) {
    const t = diving(d);
    if (!t) continue;
    ctx.moveTo(d.x, d.y);
    ctx.lineTo(t.x, t.y);
  }
  ctx.strokeStyle = `rgba(${tone.rgb}, 0.6)`;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  for (const d of run.drones) {
    const t = diving(d);
    if (!t || seen.has(t.id) || !s.inView(t.x, t.y, 60)) continue;
    seen.add(t.id);
    bracket(ctx, t.x, t.y, t.radius + 7, 7);
  }
  toneStroke(ctx, tone, 1, 3, 1.5);
}

const diving = (d: SupportDrone): SupportDrone['target'] => (d.rally <= 0 && d.target?.alive ? d.target : null);

export function drillTop(s: Scene): void {
  const { ctx, run, tone, at, calm } = s;
  const tick = Math.floor(at * 30);
  for (const d of run.drones) {
    if (!s.inView(d.x, d.y, 40)) continue;
    const dive = d.rally <= 0;
    if (dive && !calm) {
      // 파고들 때 뒤로 끌리는 줄
      const v = Math.hypot(d.vx, d.vy) || 1;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - (d.vx / v) * 34, d.y - (d.vy / v) * 34);
      ctx.strokeStyle = `rgba(${tone.rgb}, 0.8)`;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    drawArt(ctx, 'drone', d.x, d.y, 0, tone);
    miniRotors(ctx, d.x, d.y, 11, calm || (tick + d.slot) % 2 === 0, 0.45);
    // 표시등: 분대 색으로 깜박이고, 파고들 때는 흰색으로 켜 둔다 (빨강은 쓰지 않는다)
    const lit = dive || (!calm && (Math.floor(at * 6) + d.slot) % 3 === 0);
    ctx.fillStyle = lit ? '#ffffff' : tone.hex;
    ctx.fillRect(snap(d.x) - PX, snap(d.y) - PX, PX * 2, PX * 2);
  }
}

// ─── 무장 헬기 엄호 ───────────

/** 헬기 그림자가 몸에서 떨어진 거리 */
const HELI_SHADOW = [34, 52] as const;
const HELI_ROTOR = 78;

export function heliMid(s: Scene, h: SupportHeli, face: number): void {
  const { ctx, tone, at, calm } = s;
  if (s.indoor) {
    ctx.globalAlpha = 0.3;
    drawArt(ctx, 'bigDrone', h.x + 6, h.y + 14, face, tone, true);
    ctx.globalAlpha = 1;
    return;
  }
  const [sx, sy] = [h.x + HELI_SHADOW[0], h.y + HELI_SHADOW[1]];
  ctx.globalAlpha = 0.1;
  drawDisc(ctx, '#04080e', sx, sy, HELI_ROTOR);
  ctx.globalAlpha = 0.3;
  drawArt(ctx, 'heli', sx, sy, face, tone, true);
  ctx.globalAlpha = 1;
  // 날개 바람에 쓸리는 먼지: 그림자 둘레를 도는 짧은 호
  const turn = calm ? 0 : at * 5;
  ctx.beginPath();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + turn + noise(i) * 0.5;
    const r = HELI_ROTOR * (0.75 + 0.35 * noise(i + 3)) + (calm ? 0 : ((at * 60 + i * 17) % 26));
    ctx.moveTo(sx + Math.cos(a) * r, sy + Math.sin(a) * r * 0.8);
    ctx.arc(sx, sy, r, a, a + 0.32);
  }
  ctx.strokeStyle = 'rgba(214, 198, 158, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  if (s.beat && !calm) {
    const a = noise(Math.floor(at * 10)) * TAU;
    s.kit.smoke(sx + Math.cos(a) * 50, sy + Math.sin(a) * 40, 12, 0.55, DUST, 0.2, Math.cos(a) * 90, Math.sin(a) * 70);
  }
}

export function heliTop(s: Scene, h: SupportHeli, face: number): void {
  const { ctx, tone, at, calm, state } = s;
  if (s.indoor) {
    drawArt(ctx, 'bigDrone', h.x, h.y, face, tone);
    miniRotors(ctx, h.x, h.y, 18, calm || Math.floor(at * 30) % 2 === 0);
    return;
  }
  // 대원을 덮으면 반투명하게
  const over = state.squad.some((m) => m.state === 'active' && Math.abs(m.x - h.x) < 74 && Math.abs(m.y - h.y) < 74);
  const a = over ? 0.42 : 1;
  ctx.globalAlpha = a;
  drawArt(ctx, 'heli', h.x, h.y, face, tone);
  // 꼬리 날개
  const [tx, ty] = [h.x - Math.cos(face) * 84 - Math.sin(face) * 12, h.y - Math.sin(face) * 84 + Math.cos(face) * 12];
  const ta = calm ? 0.5 : at * 47;
  ctx.beginPath();
  ctx.moveTo(tx - Math.cos(ta) * 11, ty - Math.sin(ta) * 11);
  ctx.lineTo(tx + Math.cos(ta) * 11, ty + Math.sin(ta) * 11);
  ctx.strokeStyle = 'rgba(14, 20, 26, 0.8)';
  ctx.lineWidth = 3;
  ctx.stroke();
  rotor(ctx, h.x + Math.cos(face) * 8, h.y + Math.sin(face) * 8, HELI_ROTOR, calm ? 0.6 : at * 31, a);
  ctx.globalAlpha = 1;
}

// ─── 보급 투하 ───────────

/** 낙하 높이: 처음에는 화면 위쪽에서 */
const dropHeight = (b: SupportCrate): number => 330 * (b.left / b.total);

export function frostUnder(s: Scene): void {
  const { ctx, run, tone } = s;
  if (s.indoor) return;
  for (const b of run.crates) {
    if (b.left > 0 || !s.inView(b.x, b.y, 60)) continue;
    ctx.globalAlpha = 0.9 * Math.min(1, b.rest / 1.2);
    drawArt(ctx, 'chuteFlat', b.x + 26, b.y + 12, 0, tone);
  }
  ctx.globalAlpha = 1;
}

export function frostMid(s: Scene): void {
  const { ctx, run, tone, at, calm, state } = s;
  for (const b of run.crates) {
    if (!s.inView(b.x, b.y, 60)) continue;
    if (b.left > 0) {
      // 착지 표시와 커지는 그림자
      const k = 1 - b.left / b.total;
      groundShadow(ctx, b.x, b.y, 6 + 14 * k, 4 + 8 * k, 0.18 + 0.3 * k);
      toneRing(ctx, b.x, b.y, 22, tone, 0.9, 3, 1.5);
      ctx.beginPath();
      bracket(ctx, b.x, b.y, 30 - 8 * k, 8);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.globalAlpha = Math.min(1, b.rest / 0.8);
      drawArt(ctx, 'crateOpen', b.x, b.y, 0, tone);
      ctx.globalAlpha = 1;
    }
  }
  if (run.supplyLeft <= 0) return;
  // 장전 없이 쏘는 동안: 발밑의 남은 시간 테와 탄약 표시
  const frac = clamp01(run.supplyLeft / SQUAD_SKILL.frost.sec[run.rank - 1]);
  const dim = frac < 0.2 && !calm && Math.floor(at * 8) % 2 === 0;
  for (const m of state.squad) {
    if (m.state !== 'active') continue;
    const [fx, fy, r] = [m.x, m.y + m.radius * 0.55, m.radius + 7];
    ctx.beginPath();
    ctx.ellipse(fx, fy, r, r * 0.6, 0, 0, TAU);
    ctx.strokeStyle = 'rgba(4, 8, 14, 0.5)';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(fx, fy, r, r * 0.6, 0, -Math.PI / 2, -Math.PI / 2 + TAU * frac);
    ctx.strokeStyle = dim ? '#ffffff' : tone.hex;
    ctx.lineWidth = 3;
    ctx.stroke();
    // 탄 세 알
    const [bx, by] = [snap(fx + r + 3), snap(fy - 2)];
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = '#05080c';
      ctx.fillRect(bx + i * PX * 2 - PX / 2, by - PX * 3 - PX / 2, PX * 2, PX * 4);
      ctx.fillStyle = '#f0c65a';
      ctx.fillRect(bx + i * PX * 2, by - PX * 3, PX, PX * 2);
      ctx.fillStyle = '#c98f3a';
      ctx.fillRect(bx + i * PX * 2, by - PX, PX, PX);
    }
  }
}

/** landed: 상자가 땅에 닿은 뒤 지난 시간(초). 실내에서 수송 드론이 떠나는 데 쓴다 */
export function frostTop(s: Scene, landed: (b: SupportCrate) => number): void {
  const { ctx, run, tone, at, calm } = s;
  const flip = calm || Math.floor(at * 30) % 2 === 0;
  run.crates.forEach((b, i) => {
    if (b.left <= 0) {
      const age = landed(b);
      if (!s.indoor || age > 0.7) return;
      // 실내: 내려놓은 수송 드론이 떠난다
      ctx.globalAlpha = 1 - age / 0.7;
      const [dx, dy] = [b.x + age * 420, b.y - 16 - age * 260];
      drawArt(ctx, 'bigDrone', dx, dy, -0.5, tone);
      miniRotors(ctx, dx, dy, 18, flip);
      ctx.globalAlpha = 1;
      return;
    }
    const h = dropHeight(b);
    if (!s.inView(b.x, b.y - h, 120)) return;
    const sway = calm ? 0 : Math.sin(at * 4.2 + i * 1.7) * 7;
    const [cx, cy] = [b.x + sway * 0.4, b.y - h];
    if (s.indoor) {
      drawArt(ctx, 'crate', cx, cy, 0, tone);
      drawArt(ctx, 'bigDrone', cx, cy - 16, -Math.PI / 2, tone);
      miniRotors(ctx, cx, cy - 16, 18, flip);
      return;
    }
    // 낙하산: 줄, 상자, 그 위의 천
    const [px, py] = [b.x - sway, cy - 40];
    ctx.beginPath();
    for (const [ox, oy] of [[-24, 6], [24, 6], [-12, 16], [12, 16]]) {
      ctx.moveTo(px + ox, py + oy);
      ctx.lineTo(cx + Math.sign(ox) * 10, cy - 8);
    }
    ctx.strokeStyle = 'rgba(240, 244, 246, 0.85)';
    ctx.lineWidth = 1;
    ctx.stroke();
    drawArt(ctx, 'crate', cx, cy, 0, tone);
    drawArt(ctx, 'chute', px, py, 0, tone);
  });
}

// ─── 방어 진지 ───────────

/** 사라지기 직전 2초의 깜박임 */
function postAlpha(s: Scene, post: SupportPost): number {
  if (post.build > 0 || post.left >= 2) return 1;
  return s.calm ? 0.6 : Math.floor(s.at * 8) % 2 ? 0.35 : 1;
}
/** 짓는 동안 i 번째(전체 n) 자재가 놓인 정도 0~1. 차례로 떨어져 놓인다 */
function placed(post: SupportPost, i: number, n: number, from = 0, span = 1): number {
  if (post.build <= 0) return 1;
  const k = 1 - post.build / SQUAD_SKILL.sapper.build;
  return clamp01(((k - from) / span - (i / Math.max(1, n)) * 0.7) / 0.3);
}

export function postUnder(s: Scene, post: SupportPost): void {
  const { ctx, tone } = s;
  const a = postAlpha(s, post);
  post.bags.forEach((b, i) => {
    const k = placed(post, i, post.bags.length);
    if (k <= 0 || !s.inView(b.x, b.y, 40)) return;
    ctx.globalAlpha = a * k;
    drawArt(ctx, 'bag', b.x, b.y - (1 - k) * 46, Math.atan2(b.y - post.y, b.x - post.x) + Math.PI / 2, tone);
  });
  post.mines.forEach((m, i) => {
    const k = placed(post, i, post.mines.length, 0.2, 0.8);
    if (k <= 0 || !s.inView(m.x, m.y, 20)) return;
    ctx.globalAlpha = a * k;
    drawArt(ctx, 'mine', m.x, m.y - (1 - k) * 30, 0, tone);
  });
  ctx.globalAlpha = 1;
}

export function postMid(s: Scene, post: SupportPost): void {
  const { ctx, tone, at, calm } = s;
  const c = SQUAD_SKILL.sapper;
  const a = postAlpha(s, post);
  if (post.build > 0) {
    // 짓는 동안: 진지의 둘레가 퍼져 나가고, 놓일 자리에 점이 찍힌다
    const k = 1 - post.build / c.build;
    toneRing(ctx, post.x, post.y, c.ring * easeOut(k), tone, 0.9 * (1 - k * 0.5), 3, 1.5);
    ctx.fillStyle = '#ffffff';
    for (const b of post.bags) ctx.fillRect(snap(b.x) - PX, snap(b.y) - PX, PX * 2, PX * 2);
  }
  // 지뢰의 등: 고리를 따라 차례로 켜진다
  const step = Math.floor(at * 8);
  post.mines.forEach((m, i) => {
    if (placed(post, i, post.mines.length, 0.2, 0.8) < 1 || !s.inView(m.x, m.y, 20)) return;
    const lit = !calm && (step + m.slot) % 4 === 0;
    const [cx, cy] = [snap(m.x), snap(m.y)];
    if (lit) {
      ctx.fillStyle = `rgba(${tone.rgb}, ${(0.45 * a).toFixed(2)})`;
      ctx.fillRect(cx - PX * 3, cy - PX, PX * 6, PX * 2);
      ctx.fillRect(cx - PX, cy - PX * 3, PX * 2, PX * 6);
    }
    ctx.globalAlpha = a;
    ctx.fillStyle = lit ? '#ffffff' : tone.hex;
    ctx.fillRect(cx - PX, cy - PX, PX * 2, PX * 2);
  });
  // 기관총 거치대: 표적을 따라 돌고, 쏘는 동안 총구가 번쩍인다
  post.guns.forEach((g, i) => {
    const k = placed(post, i, post.guns.length, 0.5, 0.5);
    if (k <= 0 || !s.inView(g.x, g.y, 50)) return;
    ctx.globalAlpha = a * k;
    groundShadow(ctx, g.x + 3, g.y + 8, 20, 9, 0.3);
    drawArt(ctx, 'gun', g.x, g.y - (1 - k) * 40, g.aim, tone);
    if (post.build > 0 || !g.firing || (!calm && (Math.floor(at * 24) + i) % 2)) return;
    const [mx, my] = [g.x + Math.cos(g.aim) * 30, g.y + Math.sin(g.aim) * 30];
    drawDisc(ctx, '#ffb84a', mx, my, 8);
    drawDisc(ctx, '#fff3c4', mx, my, 4);
  });
  ctx.globalAlpha = 1;
}

/** 보급이 도착했다는 짧은 글 */
export function supplyLabel(ctx: Ctx, x: number, y: number, k: number, tone: Tone): void {
  ctx.globalAlpha = clamp01((1 - k) * 3);
  drawLabel(ctx, '탄약 보급', x, y - 34 - easeOut(k * 2) * 14, 14, tone.hex);
  ctx.globalAlpha = 1;
}
