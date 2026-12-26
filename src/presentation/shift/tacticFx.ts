// 지원 화기의 전장 효과 (19 문서 5.1절, 결정 100·113): 박격포, 소이탄, 유도 미사일, 무장 드론, 산포 지뢰, 지향성 폭약, 기총 소사, 최루 연막, 미끼 신호기, 저격 지원.
// shiftFx.ts 가 부른다. 폭발과 폭압 고리는 shiftFx 의 목록에서 함께 그린다.
// 색 규칙: 적의 위험 예고는 분홍빛 빨강이므로 쓰지 않는다. 아군 자리 표시는 호박색 점, 탄은 옅은 노랑, 연막은 회녹색, 장비는 국방색.
// 단색 사각형과 구운 원판만 쓴다. 그라데이션은 쓰지 않는다 (04-performance "첫 사용 끊김"). 상태는 읽기만 한다.
import { PIXEL } from '../../content/visuals';
import type { TacticBurn } from '../../simulation/shiftTactics';
import type { GameEvent, RunState } from '../../simulation/state';
import { drawDisc } from '../fx/bake';
import type { FxKit } from '../fx/kit';
import { fxRand } from '../fx/rand';
import { visualSettings } from '../visualSettings';
import { TACTIC_DIM, crowd } from './crowd';

const PX = PIXEL.wuPerPx;
const snap = (v: number): number => Math.round(v / PX) * PX;
type InView = (x: number, y: number, m: number) => boolean;
type Ctx = CanvasRenderingContext2D;

/** 연출 길이(초)와 동시 상한 [잠정] */
const SHOT_SEC = 0.22;
const FAN_SEC = 0.42;
const TRACER_SEC = 0.07;
const PUFF_SEC = 0.42;
const STRAFE_TAIL = 0.3;
const MAX_SHOTS = 12;
const MAX_FANS = 6;
const MAX_STRAFES = 8;
const MAX_TRACERS = 12;
const MAX_PUFFS = 120;
/** 미사일이 연기를 남기는 간격(초) */
const PUFF_EVERY = 0.035;

interface Shot { x: number; y: number; x2: number; y2: number; tx: number; ty: number; wide: boolean; life: number; max: number }
interface Fan { x: number; y: number; angle: number; half: number; length: number; life: number }
interface Strafe { x: number; y: number; dx: number; dy: number; length: number; width: number; delay: number; sec: number; t: number; hit: boolean }
interface Tracer { x: number; y: number; x2: number; y2: number; life: number }
interface Puff { x: number; y: number; life: number }

/** 자리마다 늘 같은 0~1 값 (그림의 흩어짐에만 쓴다) */
function noise(i: number): number {
  const v = Math.sin(i * 12.9898 + 4.1) * 43758.5453;
  return v - Math.floor(v);
}

function age<T extends { life: number }>(list: T[], dt: number): void {
  let w = 0;
  for (const it of list) if ((it.life -= dt) > 0) list[w++] = it;
  list.length = w;
}

/** 불꽃 한 줄기의 자리와 높이를 모아 두는 칸 (색마다 한 번씩 훑어 그린다) */
const FLAME_MAX = 24;
const flames = new Float32Array(24 * FLAME_MAX * 4);

export class TacticFx {
  private shots: Shot[] = [];
  private fans: Fan[] = [];
  private strafes: Strafe[] = [];
  private tracers: Tracer[] = [];
  private puffs: Puff[] = [];
  /** 드론마다 마지막으로 쏜 방향과 총구 불꽃의 남은 시간 */
  private aim: number[] = [];
  private muzzle: number[] = [];
  private puffAt = 0;

  constructor(private readonly kit: FxKit) {}

  reset(): void {
    this.shots.length = this.fans.length = this.strafes.length = this.tracers.length = this.puffs.length = 0;
    this.aim.length = this.muzzle.length = 0;
    this.puffAt = 0;
  }

  counts() {
    return { beams: this.shots.length, fans: this.fans.length, strafes: this.strafes.length, tracers: this.tracers.length, trail: this.puffs.length };
  }

  handle(ev: GameEvent): void {
    const kit = this.kit;
    switch (ev.type) {
      case 'tacticBeam': {
        const wide = ev.width >= 10;
        if (this.shots.length >= MAX_SHOTS) this.shots.shift();
        const max = wide ? SHOT_SEC * 1.5 : SHOT_SEC;
        this.shots.push({ x: ev.x, y: ev.y, x2: ev.x2, y2: ev.y2, tx: ev.tx, ty: ev.ty, wide, life: max, max });
        kit.flash(ev.tx, ev.ty, wide ? 24 : 16, 0.1, '#fff4c8');
        kit.burst(ev.tx, ev.ty, { n: wide ? 8 : 5, colors: ['#fff4c8', '#ffc36b'], speed: [90, 240], life: [0.1, 0.22], angle: Math.atan2(ev.y2 - ev.y, ev.x2 - ev.x), spread: 1.1, streak: 2 });
        break;
      }
      case 'tacticFan':
        if (this.fans.length >= MAX_FANS) this.fans.shift();
        this.fans.push({ x: ev.x, y: ev.y, angle: ev.angle, half: ev.half, length: ev.length, life: FAN_SEC });
        kit.flash(ev.x + Math.cos(ev.angle) * 22, ev.y + Math.sin(ev.angle) * 22, 22, 0.09, '#ffe9b0');
        kit.smoke(ev.x + Math.cos(ev.angle) * 26, ev.y + Math.sin(ev.angle) * 26, 16, 0.5, '#8f8a80', 0.28);
        if (!visualSettings().reduceMotion) kit.shake = Math.max(kit.shake, ev.half >= Math.PI ? 0.08 : 0.05);
        break;
      case 'tacticStrafe':
        if (this.strafes.length >= MAX_STRAFES) this.strafes.shift();
        this.strafes.push({ x: ev.x, y: ev.y, dx: ev.dirX, dy: ev.dirY, length: ev.length, width: ev.width, delay: ev.delay, sec: Math.max(0.05, ev.sec), t: 0, hit: false });
        break;
      case 'droneShot':
        this.aim[ev.drone] = Math.atan2(ev.y2 - ev.y, ev.x2 - ev.x);
        this.muzzle[ev.drone] = TRACER_SEC;
        if (this.tracers.length >= MAX_TRACERS) this.tracers.shift();
        this.tracers.push({ x: ev.x, y: ev.y, x2: ev.x2, y2: ev.y2, life: TRACER_SEC });
        break;
      case 'tacticLaunch':
        if (ev.id === 'barrage' || ev.id === 'flameRing') {
          // 쏘아 올림: 분대 자리에서 위로 솟는 줄기와 포연
          kit.burst(ev.x, ev.y - 10, { n: 4, colors: ['#fff0c0', '#c9c2b4'], speed: [260, 420], life: [0.14, 0.24], angle: -Math.PI / 2, spread: 0.3, streak: 3 });
          kit.smoke(ev.x, ev.y - 8, 12, 0.5, '#a9a59a', 0.3);
        } else if (ev.id === 'seekers') kit.smoke(ev.x, ev.y - 6, 10, 0.4, '#c8d0d6', 0.28);
        else if (ev.id === 'cryoField') for (let i = 0; i < 3; i++) kit.smoke(ev.x + (fxRand() - 0.5) * 40, ev.y + (fxRand() - 0.5) * 30, 18, 0.7, '#a7b09c', 0.3);
        else if (ev.id === 'gravityWell') kit.burst(ev.x, ev.y, { n: 6, colors: ['#8d7f66', '#5c5244'], speed: [40, 120], life: [0.25, 0.45], hop: 110, layer: 'ground' });
        break;
      default:
        break;
    }
  }

  update(dt: number): void {
    age(this.shots, dt);
    age(this.fans, dt);
    age(this.tracers, dt);
    age(this.puffs, dt);
    for (let i = 0; i < this.muzzle.length; i++) this.muzzle[i] = Math.max(0, (this.muzzle[i] ?? 0) - dt);
    let w = 0;
    for (const s of this.strafes) {
      s.t += dt;
      if (!s.hit && s.t >= s.delay) {
        s.hit = true; // 탄착이 시작되는 순간의 잔떨림
        if (!visualSettings().reduceMotion) this.kit.shake = Math.max(this.kit.shake, 0.05);
      }
      if (s.t < s.delay + s.sec + STRAFE_TAIL) this.strafes[w++] = s;
    }
    this.strafes.length = w;
  }

  /** 적 아래: 바닥에 깔리는 것 */
  drawUnder(ctx: Ctx, state: RunState, at: number, inView: InView): void {
    const { field } = state.shift!;
    const calm = visualSettings().reduceMotion;
    if (field.burns.length > 0) this.drawBurns(ctx, field.burns, at, inView, calm);
    for (const w of field.wells) if (inView(w.x, w.y, w.radius)) drawLure(ctx, w, at, calm);
    for (const m of field.mines) if (inView(m.x, m.y, 20)) drawMine(ctx, m.x, m.y, m.arm <= 0, at);
    for (const s of field.shells) if (s.src !== 'squadShell' && inView(s.x, s.y, s.radius)) drawShellMark(ctx, s, 1 - s.left / Math.max(0.01, s.total));
    for (const s of this.strafes) if (s.t < s.delay) drawLane(ctx, s, inView);
  }

  /** 적과 탄 위, 적 탄·예고와 대원 아래 */
  drawMid(ctx: Ctx, state: RunState, at: number, inView: InView): void {
    const { field } = state.shift!;
    const calm = visualSettings().reduceMotion;
    for (const k of field.clouds) if (inView(k.x, k.y, k.radius)) drawCloud(ctx, k, at, calm);
    for (const w of field.wells) if (inView(w.x, w.y, 30)) drawDecoy(ctx, w.x, w.y, w.left, at);
    for (const s of this.strafes) drawStrafe(ctx, s, inView);
    this.drawFans(ctx, inView);
    this.drawMissiles(ctx, field.missiles, at, inView);
    for (const s of field.shells) if (s.src !== 'squadShell' && inView(s.x, s.y, 420)) drawFalling(ctx, s.x, s.y, 1 - s.left / Math.max(0.01, s.total), s.src === 'fire', at);
    this.drawShots(ctx);
    this.drawTracers(ctx);
  }

  /** 무장 드론의 몸 (renderer.ts drawOrbit 자리: 적 탄과 예고 위, 대원 아래) */
  drawDrones(ctx: Ctx, state: RunState, drones: readonly { x: number; y: number }[], at: number): void {
    const { x, y } = state.player;
    drones.forEach((d, i) => {
      // 쏜 적이 없으면 도는 방향을 본다
      const a = this.aim[i] ?? Math.atan2(d.y - y, d.x - x) + Math.PI / 2;
      drawQuadcopter(ctx, d.x, d.y, at, a, (this.muzzle[i] ?? 0) > 0);
    });
  }

  /**
   * 불탄 땅: 그을린 바닥 위에 일렁이는 불꽃 줄기. 꺼질 때는 줄기가 낮아지고, 그을음은 shiftFx 가 얼룩으로 남긴다.
   * 적 아래에 그려 불 속의 적이 그대로 보인다. 줄기는 색마다 한 번씩 훑어 그린다.
   */
  private drawBurns(ctx: Ctx, burns: readonly TacticBurn[], at: number, inView: InView, calm: boolean): void {
    const thin = 1 - 0.4 * crowd();
    let n = 0;
    for (const b of burns) {
      if (!inView(b.x, b.y, b.radius)) continue;
      const out = Math.min(1, b.left / 0.8);
      const grow = Math.min(1, (b.total - b.left) / 0.25 + 0.2);
      ctx.globalAlpha = (b.trail ? 0.22 : 0.3) * out;
      drawDisc(ctx, '#3a1c10', b.x, b.y, b.radius * grow);
      ctx.globalAlpha = 0.2 * out;
      drawDisc(ctx, '#ff7a2a', b.x, b.y, b.radius * 0.8 * grow);
      const count = Math.round((b.trail ? 7 : Math.max(10, Math.min(FLAME_MAX, b.radius / 4))) * thin);
      for (let i = 0; i < count && n < flames.length; i++) {
        const a = i * 2.4 + b.x * 0.01;
        const d = b.radius * 0.9 * Math.sqrt((i + 0.5) / count) * grow;
        const f = at * (calm ? 2 : 10) + i * 1.7 + b.y * 0.05;
        flames[n++] = b.x + Math.cos(a) * d;
        flames[n++] = b.y + Math.sin(a) * d * 0.9;
        flames[n++] = (3 + noise(i + b.x) * 4 + 2.5 * Math.sin(f) + 1.5 * Math.sin(f * 2.3 + i)) * out * (b.trail ? 0.75 : 1);
        flames[n++] = calm ? 0 : Math.round(Math.sin(f * 0.7 + i)); // 끝이 좌우로 휘는 쪽
      }
      if (!calm && !b.trail && fxRand() < 0.12) this.kit.particle({ x: b.x + (fxRand() - 0.5) * b.radius, y: b.y + (fxRand() - 0.5) * b.radius * 0.8, vy: -50, life: 0.5, color: '#ffd36b', layer: 'air' });
    }
    ctx.globalAlpha = 0.9 * TACTIC_DIM;
    // 아래부터: 낮고 넓어 서로 이어지는 붉은 밑불, 주황 몸, 한쪽으로 휘는 노란 끝 (h = 아트 픽셀 높이)
    for (let pass = 0; pass < 3; pass++) {
      ctx.fillStyle = pass === 0 ? '#d9481c' : pass === 1 ? '#ff9a3a' : '#ffe9a0';
      for (let i = 0; i < n; i += 4) {
        const h = flames[i + 2];
        if (h <= 1) continue;
        const [x, y, lean] = [snap(flames[i]), snap(flames[i + 1]), flames[i + 3] * PX];
        if (pass === 0) ctx.fillRect(x - PX * 3, y - Math.round(h * 0.45) * PX, PX * 6, Math.max(1, Math.round(h * 0.45)) * PX);
        else if (pass === 1) ctx.fillRect(x - PX * 2 + lean / 2, y - Math.round(h * 0.8) * PX, PX * 3, Math.max(1, Math.round(h * 0.55)) * PX);
        else if (h > 3) ctx.fillRect(x - PX / 2 + lean, y - Math.round(h * 1.1) * PX, PX, Math.max(1, Math.round(h * 0.5)) * PX);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** 지향성 폭약: 번쩍이는 부채꼴과 그 안에서 확 퍼져 나가는 파편 줄기. 줄기는 색마다 모아 한 번에 긋는다 */
  private drawFans(ctx: Ctx, inView: InView): void {
    ctx.lineCap = 'butt';
    for (const f of this.fans) {
      if (!inView(f.x, f.y, f.length)) continue;
      const k = 1 - f.life / FAN_SEC;
      const reach = f.length * (1 - (1 - k) ** 3);
      const full = f.half >= Math.PI - 0.01;
      const [a0, a1] = full ? [0, Math.PI * 2] : [f.angle - f.half, f.angle + f.half];
      ctx.beginPath();
      if (!full) ctx.moveTo(f.x, f.y);
      ctx.arc(f.x, f.y, reach, a0, a1);
      ctx.closePath();
      ctx.fillStyle = `rgba(255, 226, 168, ${(0.22 * TACTIC_DIM * (1 - k) ** 2).toFixed(2)})`;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(f.x, f.y, reach, a0, a1);
      ctx.strokeStyle = `rgba(255, 236, 196, ${(0.7 * TACTIC_DIM * (1 - k)).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.stroke();
      const n = Math.round(Math.min(60, (f.half * 2) / 0.06) * (1 - 0.3 * crowd()));
      const fade = (TACTIC_DIM * Math.sqrt(1 - k)).toFixed(2);
      for (const [rgb, pick, width] of [['255, 250, 228', 0, 2], ['255, 196, 104', 1, 3], ['170, 176, 182', 2, 2]] as const) {
        ctx.beginPath();
        for (let i = pick; i < n; i += 3) {
          const a = a0 + ((i + noise(i + f.angle * 7)) / n) * (a1 - a0);
          const d = reach * (0.35 + 0.65 * noise(i * 3 + 1));
          const tail = Math.max(0, d - (14 + 26 * noise(i * 5 + 2)) * (1 - k));
          const [cx, cy] = [Math.cos(a), Math.sin(a)];
          ctx.moveTo(f.x + cx * tail, f.y + cy * tail);
          ctx.lineTo(f.x + cx * (d + 4), f.y + cy * (d + 4));
        }
        ctx.strokeStyle = `rgba(${rgb}, ${fade})`;
        ctx.lineWidth = width;
        ctx.stroke();
      }
    }
  }

  /** 유도 미사일: 몸과 불꽃, 뒤에 남아 흩어지는 연기 */
  private drawMissiles(ctx: Ctx, list: readonly { x: number; y: number; vx: number; vy: number }[], at: number, inView: InView): void {
    if (at < this.puffAt) this.puffAt = at; // 새 런
    if (list.length > 0 && at - this.puffAt >= PUFF_EVERY) {
      this.puffAt = at;
      for (const m of list) {
        if (!inView(m.x, m.y, 20)) continue;
        if (this.puffs.length >= MAX_PUFFS) this.puffs.shift();
        this.puffs.push({ x: m.x - m.vx * 0.02, y: m.y - m.vy * 0.02, life: PUFF_SEC });
      }
    }
    if (this.puffs.length > 0) {
      ctx.fillStyle = '#cfd6da';
      for (const p of this.puffs) {
        const k = p.life / PUFF_SEC;
        const s = PX * (k > 0.6 ? 2 : 3);
        ctx.globalAlpha = 0.5 * TACTIC_DIM * k;
        ctx.fillRect(snap(p.x) - s / 2, snap(p.y - (1 - k) * 6) - s / 2, s, s);
      }
      ctx.globalAlpha = 1;
    }
    for (const m of list) {
      if (!inView(m.x, m.y, 12)) continue;
      const sp = Math.hypot(m.vx, m.vy) || 1;
      const [dx, dy] = [m.vx / sp, m.vy / sp];
      const [cx, cy] = [snap(m.x), snap(m.y)];
      ctx.fillStyle = '#ffb84a';
      ctx.fillRect(snap(m.x - dx * 7) - PX, snap(m.y - dy * 7) - PX, PX * 2, PX * 2);
      ctx.fillStyle = '#0a0f15';
      ctx.fillRect(cx - PX * 2, cy - PX * 2, PX * 4, PX * 4);
      ctx.fillStyle = '#d9e0e4';
      ctx.fillRect(cx - PX, cy - PX, PX * 2, PX * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(snap(m.x + dx * 4) - PX / 2, snap(m.y + dy * 4) - PX / 2, PX, PX);
    }
  }

  /** 저격: 가는 탄선이 번쩍 지나가고 표적에 네 갈래 섬광. 관통 저격은 더 굵고 오래 남는다 */
  private drawShots(ctx: Ctx): void {
    if (this.shots.length === 0) return;
    ctx.lineCap = 'butt';
    for (const s of this.shots) {
      const k = 1 - s.life / s.max;
      const [vx, vy] = [s.x2 - s.x, s.y2 - s.y];
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x2, s.y2);
      ctx.strokeStyle = `rgba(255, 240, 196, ${((s.wide ? 0.5 : 0.34) * (1 - k)).toFixed(2)})`;
      ctx.lineWidth = s.wide ? 5 : 2;
      ctx.stroke();
      // 지나가는 탄: 선 위를 빠르게 달리는 밝은 토막
      const head = Math.min(1, k * 3.2);
      const tail = Math.max(0, head - (s.wide ? 0.4 : 0.25));
      if (head < 1 || k < 0.4) {
        ctx.beginPath();
        ctx.moveTo(s.x + vx * tail, s.y + vy * tail);
        ctx.lineTo(s.x + vx * head, s.y + vy * head);
        ctx.strokeStyle = `rgba(255, 255, 255, ${TACTIC_DIM})`;
        ctx.lineWidth = s.wide ? 3 : 1.5;
        ctx.stroke();
      }
      const arm = snap((s.wide ? 20 : 14) * (1 - k));
      if (arm > 0) {
        ctx.fillStyle = `rgba(255, 250, 225, ${(TACTIC_DIM * (1 - k)).toFixed(2)})`;
        ctx.fillRect(snap(s.tx) - arm, snap(s.ty) - PX / 2, arm * 2, PX);
        ctx.fillRect(snap(s.tx) - PX / 2, snap(s.ty) - arm, PX, arm * 2);
      }
    }
  }

  /** 드론의 예광탄: 한 번에 긋는다. 맞은 자리에는 흰 점 하나 */
  private drawTracers(ctx: Ctx): void {
    if (this.tracers.length === 0) return;
    ctx.beginPath();
    for (const t of this.tracers) {
      const d = Math.hypot(t.x2 - t.x, t.y2 - t.y) || 1;
      const from = Math.min(d, 30 + (1 - t.life / TRACER_SEC) * d * 0.5);
      ctx.moveTo(t.x + ((t.x2 - t.x) / d) * from, t.y + ((t.y2 - t.y) / d) * from);
      ctx.lineTo(t.x2, t.y2);
    }
    ctx.lineCap = 'butt';
    ctx.strokeStyle = `rgba(255, 228, 140, ${(0.8 * TACTIC_DIM).toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = `rgba(255, 255, 255, ${TACTIC_DIM})`;
    for (const t of this.tracers) ctx.fillRect(snap(t.x2) - PX, snap(t.y2) - PX, PX * 2, PX * 2);
  }
}

/** 쿼드콥터: 네 팔 끝에서 도는 날개, 가운데 몸, aim 쪽을 보는 총열. aim 이 null 이면 총이 없다 (보급 상자를 나르는 드론) */
export function drawQuadcopter(ctx: Ctx, x: number, y: number, at: number, aim: number | null, firing: boolean): void {
  const [cx, cy] = [snap(x), snap(y)];
  const ARMS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.fillRect(cx - PX * 6, cy + PX * 9, PX * 12, PX * 2); // 바닥의 그림자
  // 검은 테 → 밝은 회색 팔 → 날개 받침
  ctx.fillStyle = '#0a0f15';
  for (const [sx, sy] of ARMS) {
    for (let s = 2; s <= 5; s++) ctx.fillRect(cx + sx * s * PX - PX * 1.5, cy + sy * s * PX - PX * 1.5, PX * 3, PX * 3);
    ctx.fillRect(cx + sx * 6 * PX - PX * 2, cy + sy * 6 * PX - PX * 2, PX * 4, PX * 4);
  }
  ctx.fillStyle = '#9aa7b0';
  for (const [sx, sy] of ARMS) for (let s = 2; s <= 5; s++) ctx.fillRect(cx + sx * s * PX - PX / 2, cy + sy * s * PX - PX / 2, PX, PX);
  ctx.fillStyle = '#56626c';
  for (const [sx, sy] of ARMS) ctx.fillRect(cx + sx * 6 * PX - PX, cy + sy * 6 * PX - PX, PX * 2, PX * 2);
  const spin = Math.floor(at * 30) % 2 === 0;
  ctx.fillStyle = 'rgba(226, 236, 242, 0.75)';
  for (const [sx, sy] of ARMS) {
    const [rx, ry] = [cx + sx * 6 * PX, cy + sy * 6 * PX];
    if (spin) ctx.fillRect(rx - PX * 4, ry - PX / 2, PX * 8, PX);
    else ctx.fillRect(rx - PX / 2, ry - PX * 4, PX, PX * 8);
  }
  ctx.fillStyle = '#0a0f15';
  ctx.fillRect(cx - PX * 4, cy - PX * 4, PX * 8, PX * 8);
  ctx.fillStyle = '#66774f';
  ctx.fillRect(cx - PX * 3, cy - PX * 3, PX * 6, PX * 6);
  ctx.fillStyle = '#93a572';
  ctx.fillRect(cx - PX * 3, cy - PX * 3, PX * 6, PX * 2);
  ctx.fillStyle = Math.floor(at * 3) % 2 === 0 ? '#9ff0b0' : '#2c5a36'; // 깜빡이는 표시등
  ctx.fillRect(cx - PX, cy, PX * 2, PX * 2);
  if (aim === null) return;
  const [dx, dy] = [Math.cos(aim), Math.sin(aim)];
  ctx.fillStyle = '#0a0f15';
  for (let s = 2; s <= 6; s++) ctx.fillRect(snap(x + dx * s * PX * 1.7) - PX * 1.5, snap(y + dy * s * PX * 1.7) - PX * 1.5, PX * 3, PX * 3);
  ctx.fillStyle = '#c9d2d8';
  for (let s = 3; s <= 6; s++) ctx.fillRect(snap(x + dx * s * PX * 1.7) - PX / 2, snap(y + dy * s * PX * 1.7) - PX / 2, PX, PX);
  if (!firing) return;
  const [mx, my] = [snap(x + dx * PX * 13), snap(y + dy * PX * 13)];
  ctx.fillStyle = '#ffc94a';
  ctx.fillRect(mx - PX * 2, my - PX * 2, PX * 4, PX * 4);
  ctx.fillRect(snap(x + dx * PX * 16) - PX, snap(y + dy * PX * 16) - PX, PX * 2, PX * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(mx - PX, my - PX, PX * 2, PX * 2);
}

/** 떨어질 자리: 호박색 점으로 두른 테, 안으로 좁혀 드는 눈금 넷, 포탄이 내려올수록 짙어지는 그림자 */
function drawShellMark(ctx: Ctx, s: { x: number; y: number; radius: number; src: string }, k: number): void {
  ctx.globalAlpha = 0.1 + 0.2 * k;
  drawDisc(ctx, '#0a0d10', s.x, s.y, 8 + 12 * k);
  ctx.globalAlpha = 1;
  ctx.fillStyle = s.src === 'fire' ? 'rgba(255, 158, 84, 0.8)' : 'rgba(255, 204, 116, 0.8)';
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + k * 0.7;
    ctx.fillRect(snap(s.x + Math.cos(a) * s.radius) - PX, snap(s.y + Math.sin(a) * s.radius) - PX, PX * 2, PX * 2);
  }
  const d = snap(s.radius * (1 - 0.8 * k));
  const [cx, cy] = [snap(s.x), snap(s.y)];
  ctx.fillRect(cx - d - PX * 3, cy - PX / 2, PX * 3, PX);
  ctx.fillRect(cx + d, cy - PX / 2, PX * 3, PX);
  ctx.fillRect(cx - PX / 2, cy - d - PX * 3, PX, PX * 3);
  ctx.fillRect(cx - PX / 2, cy + d, PX, PX * 3);
}

/** 떨어지는 포탄(뾰족한 몸과 꼬리 날개)이나 소이탄 통(구르며 떨어지는 국방색 통) */
function drawFalling(ctx: Ctx, x: number, y: number, k: number, canister: boolean, at: number): void {
  if (k < 0.45) return;
  const f = (k - 0.45) / 0.55;
  const h = 400 * (1 - f * f);
  const [cx, cy] = [snap(x - h * 0.12), snap(y - h)];
  ctx.fillStyle = 'rgba(235, 238, 240, 0.35)';
  ctx.fillRect(cx - PX / 2, cy - PX * 14, PX, PX * 12);
  if (canister) {
    const flat = Math.floor(at * 14) % 2 === 0; // 구르는 통
    const [w, hh] = flat ? [5, 3] : [3, 5];
    ctx.fillStyle = '#12160f';
    ctx.fillRect(cx - (w + 1) * PX * 0.5 - PX / 2, cy - (hh + 1) * PX * 0.5 - PX / 2, (w + 2) * PX, (hh + 2) * PX);
    ctx.fillStyle = '#6f8048';
    ctx.fillRect(cx - w * PX * 0.5, cy - hh * PX * 0.5, w * PX, hh * PX);
    ctx.fillStyle = '#ff8a3a';
    if (flat) ctx.fillRect(cx - PX / 2, cy - hh * PX * 0.5, PX, hh * PX);
    else ctx.fillRect(cx - w * PX * 0.5, cy - PX / 2, w * PX, PX);
    return;
  }
  ctx.fillStyle = '#0d1114';
  ctx.fillRect(cx - PX * 2, cy - PX * 4, PX * 4, PX * 8);
  ctx.fillRect(cx - PX * 3, cy - PX * 4, PX * 6, PX * 2); // 꼬리 날개
  ctx.fillStyle = '#7c8a70';
  ctx.fillRect(cx - PX, cy - PX * 3, PX * 2, PX * 5);
  ctx.fillStyle = '#e9d9a0';
  ctx.fillRect(cx - PX, cy + PX * 2, PX * 2, PX);
}

/** 지뢰: 납작한 몸과 뿔 셋, 깨어 있으면 깜빡이는 불 */
function drawMine(ctx: Ctx, x: number, y: number, armed: boolean, at: number): void {
  const [cx, cy] = [snap(x), snap(y)];
  ctx.fillStyle = '#0a0f15';
  ctx.fillRect(cx - PX * 5, cy - PX * 2, PX * 10, PX * 5);
  ctx.fillRect(cx - PX * 4, cy - PX * 3, PX * 8, PX * 7);
  ctx.fillStyle = '#55633f';
  ctx.fillRect(cx - PX * 4, cy - PX * 2, PX * 8, PX * 4);
  ctx.fillStyle = '#7d8d5c';
  ctx.fillRect(cx - PX * 4, cy - PX * 2, PX * 8, PX);
  ctx.fillStyle = '#0a0f15';
  for (const dx of [-3, 0, 3]) ctx.fillRect(cx + dx * PX - PX / 2, cy - PX * 4, PX, PX * 2);
  ctx.fillStyle = armed && Math.floor(at * 4) % 2 === 0 ? '#ffd36b' : '#6a5226';
  ctx.fillRect(cx - PX, cy - PX, PX * 2, PX * 2);
}

/** 미끼의 바닥: 불러 모으는 거리를 두른 옅은 점과 밖으로 퍼지는 소리 고리 */
function drawLure(ctx: Ctx, w: { x: number; y: number; left: number; radius: number }, at: number, calm: boolean): void {
  ctx.fillStyle = 'rgba(255, 226, 150, 0.4)';
  const n = 20;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    ctx.fillRect(snap(w.x + Math.cos(a) * w.radius) - PX / 2, snap(w.y + Math.sin(a) * w.radius) - PX / 2, PX, PX);
  }
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const s = calm ? (i + 1) / 3.5 : (at * 0.9 + i / 3) % 1;
    ctx.strokeStyle = `rgba(255, 226, 150, ${(0.38 * (1 - s)).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(w.x, w.y, 10 + (w.radius - 10) * s, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** 미끼 신호기: 땅에 꽂힌 발신기. 터질 때가 가까우면 불빛이 빨리 깜빡인다 */
function drawDecoy(ctx: Ctx, x: number, y: number, left: number, at: number): void {
  const [cx, cy] = [snap(x), snap(y)];
  ctx.fillStyle = '#0a0f15';
  ctx.fillRect(cx - PX * 3, cy - PX * 8, PX * 6, PX * 9);
  ctx.fillRect(cx - PX, cy - PX * 14, PX * 2, PX * 6);
  ctx.fillRect(cx - PX, cy + PX, PX * 2, PX * 3); // 땅에 박힌 말뚝
  ctx.fillStyle = '#5d6b4c';
  ctx.fillRect(cx - PX * 2, cy - PX * 7, PX * 4, PX * 7);
  ctx.fillStyle = '#8a9a6c';
  ctx.fillRect(cx - PX * 2, cy - PX * 7, PX, PX * 7);
  ctx.fillStyle = '#c9d2d8';
  ctx.fillRect(cx - PX / 2, cy - PX * 13, PX, PX * 6);
  const on = Math.floor(at * (left < 0.6 ? 14 : 5)) % 2 === 0;
  ctx.fillStyle = on ? '#fff2b0' : '#7a5a2a';
  ctx.fillRect(cx - PX, cy - PX * 15, PX * 2, PX * 2);
  if (!on) return;
  ctx.fillStyle = 'rgba(255, 226, 150, 0.45)';
  ctx.fillRect(cx - PX * 3, cy - PX * 15, PX * 6, PX * 2);
  ctx.fillRect(cx - PX, cy - PX * 17, PX * 2, PX * 6);
}

/** 최루 연막: 뭉게뭉게 부푸는 회녹색 덩이. 옅게 겹쳐 안의 적이 비친다 */
function drawCloud(ctx: Ctx, k: { x: number; y: number; radius: number; left: number; total: number }, at: number, calm: boolean): void {
  const grow = Math.min(1, (k.total - k.left) / 0.7);
  const fade = Math.min(1, k.left / 0.9);
  const a = (0.24 - 0.07 * crowd()) * fade;
  const r = k.radius * (0.35 + 0.65 * (1 - (1 - grow) ** 2));
  const t = calm ? 0 : at;
  const q = (v: number): number => Math.round(v / 8) * 8; // 원판 종류가 늘지 않게 크기를 끊는다
  ctx.globalAlpha = a * 0.8;
  drawDisc(ctx, '#7f9274', k.x, k.y, q(r * 0.8));
  ctx.globalAlpha = a * 0.7;
  for (let i = 0; i < 7; i++) {
    const ang = (i / 7) * Math.PI * 2 + Math.sin(t * 0.4 + i) * 0.25 + k.x * 0.01;
    const d = r * 0.55;
    drawDisc(ctx, i % 2 ? '#9bab8c' : '#5f7058', k.x + Math.cos(ang) * d, k.y + Math.sin(ang) * d * 0.85, q(r * (0.42 + 0.07 * Math.sin(t * 0.9 + i * 2.1))));
  }
  ctx.globalAlpha = a * 0.6;
  for (let i = 0; i < 3; i++) {
    const ang = i * 2.1 + t * 0.15;
    drawDisc(ctx, '#b4c2a4', k.x + Math.cos(ang) * r * 0.28, k.y + Math.sin(ang) * r * 0.2 - r * 0.12, q(r * 0.3));
  }
  ctx.globalAlpha = 1;
}

/** 기총 소사가 오기 전: 띠의 가운데를 따라 놓인 옅은 점 */
function drawLane(ctx: Ctx, s: Strafe, inView: InView): void {
  ctx.fillStyle = `rgba(255, 204, 116, ${(0.25 + 0.3 * (s.t / Math.max(0.01, s.delay))).toFixed(2)})`;
  for (let d = 0; d <= s.length; d += 44) {
    const [x, y] = [s.x + s.dx * d, s.y + s.dy * d];
    if (inView(x, y, 8)) ctx.fillRect(snap(x) - PX, snap(y) - PX, PX * 2, PX * 2);
  }
}

/** 공격기 그림자의 생김새 (앞이 +x, 1 = 날개 반폭) */
const PLANE: readonly (readonly [number, number])[] = [[1.25, 0], [0.9, 0.09], [0.35, 0.12], [0.05, 1], [-0.2, 1], [-0.1, 0.12], [-0.75, 0.09], [-0.95, 0.4], [-1.1, 0.4], [-1.02, 0]];

/** 땅에 비친 비행기 그림자 (shiftFx 의 폭격기도 쓴다) */
export function drawPlaneShadow(ctx: Ctx, x: number, y: number, angle: number, wing: number, alpha: number): void {
  const [c, n] = [Math.cos(angle), Math.sin(angle)];
  ctx.beginPath();
  for (let side = 1; side >= -1; side -= 2) {
    for (let i = 0; i < PLANE.length; i++) {
      const [px, py] = PLANE[side === 1 ? i : PLANE.length - 1 - i];
      const [lx, ly] = [px * wing, py * wing * side];
      if (side === 1 && i === 0) ctx.moveTo(x + lx * c - ly * n, y + lx * n + ly * c);
      else ctx.lineTo(x + lx * c - ly * n, y + lx * n + ly * c);
    }
  }
  ctx.closePath();
  ctx.fillStyle = `rgba(6, 9, 12, ${alpha.toFixed(2)})`;
  ctx.fill();
}

/** 기총 소사: 띠를 따라 지나가는 공격기 그림자와 그 뒤에 줄지어 튀는 탄착 */
function drawStrafe(ctx: Ctx, s: Strafe, inView: InView): void {
  const speed = s.length / s.sec;
  const head = (s.t - s.delay) * speed;
  const plane = head + 190;
  const [px, py] = [s.x + s.dx * plane, s.y + s.dy * plane];
  if (inView(px, py, 140)) drawPlaneShadow(ctx, px, py, Math.atan2(s.dy, s.dx), 62, 0.3);
  if (head <= 0) return;
  const STEP = 22;
  const tail = STRAFE_TAIL * speed;
  const first = Math.max(0, Math.ceil((head - tail) / STEP));
  const last = Math.floor(Math.min(head, s.length) / STEP);
  const [nx, ny] = [-s.dy, s.dx];
  // 땅의 탄흔 → 솟는 흙먼지 → 갓 맞은 자리의 불꽃
  for (const pass of [0, 1, 2]) {
    ctx.fillStyle = pass === 0 ? 'rgba(20, 16, 12, 0.4)' : pass === 1 ? 'rgba(196, 178, 146, 0.45)' : `rgba(255, 243, 194, ${TACTIC_DIM})`;
    for (let i = first; i <= last; i++) {
      const d = i * STEP;
      const old = (head - d) / speed; // 맞은 뒤 지난 시간(초)
      const off = (i % 2 ? 1 : -1) * s.width * 0.22 + (noise(i + s.x) - 0.5) * s.width * 0.3;
      const [x, y] = [s.x + s.dx * d + nx * off, s.y + s.dy * d + ny * off];
      if (!inView(x, y, 30)) continue;
      const [cx, cy] = [snap(x), snap(y)];
      if (pass === 0) ctx.fillRect(cx - PX, cy - PX / 2, PX * 2, PX);
      else if (pass === 1) {
        const up = snap(old * 110);
        const w = old < 0.12 ? PX * 2 : PX;
        ctx.fillRect(cx - w / 2, cy - up - PX * 3, w, PX * 3);
        if (old > 0.06) ctx.fillRect(cx - w / 2 + (i % 2 ? PX * 2 : -PX * 2), cy - snap(up * 0.6) - PX, w, PX * 2);
      } else if (old < 0.06) {
        ctx.fillRect(cx - PX * 2, cy - PX, PX * 4, PX * 2);
        ctx.fillRect(cx - PX, cy - PX * 4, PX * 2, PX * 4);
      }
    }
  }
}
