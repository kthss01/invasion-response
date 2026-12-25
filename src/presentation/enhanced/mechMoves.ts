// 기갑병의 움직임 효과 (18 문서 5절) [잠정]: 막아서기(육각 방패·어깨 등·내려치기의 금과 먼지 띠), 돌진 주먹(분사 불꽃·잔상·바닥 자국),
// 유탄의 포물선, 기뢰의 파편 부채꼴, 충격파의 튀는 전기, 기관포의 예광탄과 탄피, 지휘 명령 "내 뒤로"의 방패 벽.
// 색은 강철색과 주황 불꽃이다. 위험 예고의 빨강·노랑과 감응의 보라는 쓰지 않는다.
// 상태와 이벤트를 읽기만 한다. 그라데이션·그림자 번짐 없이 단색 사각형, 구운 원판, 획만 쓴다.
import { PIXEL } from '../../content/visuals';
import type { GameEvent, RunState, Soldier } from '../../simulation/state';
import { drawDisc } from '../fx/bake';
import type { FxKit } from '../fx/kit';
import { visualSettings } from '../visualSettings';
import { MECH_CELL, MECH_JETS, mechCol, mechLampSpot, mechPoint, mechSpot, type MechLook } from './mechBody';
import { drawMechCell } from './mechSheets';
import { MECH_WALK_RATE, SLAM_WINDUP, mechStanceOf } from './mechView';
import { mechFieldOf, mechOf } from './sources';

const PX = PIXEL.wuPerPx;
const snap = (v: number): number => Math.round(v / PX) * PX;
type Ctx = CanvasRenderingContext2D;
type InView = (x: number, y: number, m: number) => boolean;

export const MECH_INK = { dark: '#07070c', steel: '#c4ced7', steelDim: '#5d6974', white: '#f4f8fb', hot: '#ff9a3a', hotCore: '#ffe9b8', ember: '#a8431f', lamp: '#5aa8ff', lampCore: '#e2f2ff', volt: '#7fc4ff' } as const;
/** 발밑 자리: 셀 가운데에서 발까지 (월드 단위) */
const FEET = 26;

const rnd = (n: number): number => {
  const v = Math.sin(n * 91.7 + 13.1) * 43758.5453;
  return v - Math.floor(v);
};

interface Timed {
  t0: number;
}
/** 처음 그릴 때 시각을 잡는다 (이벤트는 그리기보다 먼저 온다) */
function age(it: Timed, time: number): number {
  if (it.t0 < 0) it.t0 = time;
  return time - it.t0;
}
function keep<T extends Timed>(list: T[], time: number, life: number): void {
  let w = 0;
  for (const it of list) if (it.t0 < 0 || (time >= it.t0 && time - it.t0 < life)) list[w++] = it;
  list.length = w;
}

interface Block extends Timed { x: number; y: number; dx: number; dy: number }
/** 금: 꺾인 줄기마다 [x, y, x, y, …] */
interface Cracks extends Timed { x: number; y: number; lines: number[][]; delay: number }
interface Slam extends Timed { x: number; y: number; angle: number; radius: number; half: number; hit: boolean }
interface Trail extends Timed { x0: number; y0: number; x1: number; y1: number; width: number }
interface Shell extends Timed { x0: number; y0: number; tx: number; ty: number; life: number }
interface Cone extends Timed { x: number; y: number; angle: number; length: number; half: number }
interface Chain extends Timed { arcs: readonly number[][]; sec: number }
interface Link extends Timed { x: number; y: number; fx: number; fy: number }
interface Tracer extends Timed { x: number; y: number; dx: number; dy: number; tier: string }
interface Scorch { x: number; y: number; r: number; seen: number }
interface Cross extends Timed { index: number }

const LIFE = { block: 0.26, cracks: 2.6, slam: 0.6, trail: 4, shell: 1, cone: 0.3, link: 0.34, tracer: 0.22, cross: 0.9 } as const;
const TRACER_COLOR: Readonly<Record<string, string>> = { conventional: '#ffb45a', laser: '#ff6a5a', pulse: '#7fe0ff' };

/** 부채꼴 안으로 뻗는 금. half = π 면 사방 */
function crackLines(x: number, y: number, angle: number, half: number, radius: number, n: number): number[][] {
  const seed = x * 0.37 + y * 0.61;
  const lines: number[][] = [];
  for (let i = 0; i < n; i++) {
    let a = angle + ((i + 0.5) / n - 0.5) * 2 * half * 0.92 + (rnd(seed + i) - 0.5) * 0.2;
    const len = radius * (0.55 + rnd(seed + i * 3.1) * 0.45);
    const steps = 4;
    const line = [x + Math.cos(a) * 14, y + Math.sin(a) * 14];
    let [px, py] = line;
    for (let j = 0; j < steps; j++) {
      a += (rnd(seed + i * 7 + j) - 0.5) * 0.55;
      px += (Math.cos(a) * len) / steps;
      py += (Math.sin(a) * len) / steps;
      line.push(px, py);
      if (j === 1 && i % 3 === 0) {
        // 곁가지
        const b = a + (rnd(seed + i * 11) > 0.5 ? 0.8 : -0.8);
        lines.push([px, py, px + Math.cos(b) * len * 0.18, py + Math.sin(b) * len * 0.18]);
      }
    }
    lines.push(line);
  }
  return lines;
}

/** 육각 방패 한 장: (dx, dy) 쪽을 보고 서 있다. w·h = 반폭·반높이 */
function hexPlate(ctx: Ctx, x: number, y: number, dx: number, dy: number, w: number, h: number): void {
  // 판의 가로축은 땅 위에서 (dx, dy) 에 수직이다. 옆에서 보면 얇아지지만 사라지지 않게 조금 틀어 둔다
  const wx = -dy * w + dx * w * 0.22;
  const wy = dx * w * 0.5 + dy * w * 0.1;
  ctx.beginPath();
  ctx.moveTo(x - wx, y - wy);
  ctx.lineTo(x - wx * 0.5, y - wy * 0.5 - h);
  ctx.lineTo(x + wx * 0.5, y + wy * 0.5 - h);
  ctx.lineTo(x + wx, y + wy);
  ctx.lineTo(x + wx * 0.5, y + wy * 0.5 + h);
  ctx.lineTo(x - wx * 0.5, y - wy * 0.5 + h);
  ctx.closePath();
}

function strokeTwice(ctx: Ctx, color: string, width: number): void {
  ctx.strokeStyle = MECH_INK.dark;
  ctx.lineWidth = width + PX * 2;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

export class MechMoves {
  private blocks: Block[] = [];
  private cracks: Cracks[] = [];
  private slams: Slam[] = [];
  private trails: Trail[] = [];
  private shells: Shell[] = [];
  private cones: Cone[] = [];
  private chains: Chain[] = [];
  private links: Link[] = [];
  private tracers: Tracer[] = [];
  private scorches = new Map<string, Scorch>();
  private crosses: Cross[] = [];
  /** 안개마다 이미 십자를 띄운 회복 수 */
  private mended = new WeakMap<object, number>();
  /** 등이 막 켜진 시각 (대원 index → 시각). 켜지는 순간 번쩍인다 */
  private lit = new Map<number, number>();
  private steps = new Map<number, number>();
  private shots = new Map<number, number>();
  private now = 0;

  constructor(private readonly kit: FxKit) {}

  clear(): void {
    this.blocks.length = this.cracks.length = this.slams.length = this.trails.length = this.shells.length = this.cones.length = this.chains.length = this.links.length = this.tracers.length = 0;
    this.scorches.clear();
    this.crosses.length = 0;
    this.lit.clear();
    this.steps.clear();
    this.shots.clear();
  }

  /** 기갑병의 이벤트면 true */
  note(ev: GameEvent, state: RunState | null): boolean {
    const { kit } = this;
    switch (ev.type) {
      case 'mechBlock': {
        if (this.blocks.length >= 6) this.blocks.shift();
        this.blocks.push({ x: ev.x, y: ev.y, dx: ev.dirX, dy: ev.dirY, t0: -1 });
        this.lit.set(ev.index, this.now);
        const a = Math.atan2(ev.dirY, ev.dirX);
        kit.burst(ev.x + ev.dirX * 30, ev.y - 12 + ev.dirY * 18, { n: 5, colors: [MECH_INK.hotCore, MECH_INK.hot, MECH_INK.white], speed: [90, 240], life: [0.12, 0.28], size: [4, 2], angle: a, spread: 2.2, streak: 1 });
        return true;
      }
      case 'mechSlam':
        this.slams.push({ x: ev.x, y: ev.y, angle: Math.atan2(ev.dirY, ev.dirX), radius: ev.radius, half: ev.half, hit: false, t0: -1 });
        return true;
      case 'mechPunch': {
        if (this.trails.length >= 4) this.trails.shift();
        this.trails.push({ x0: ev.x0, y0: ev.y0, x1: ev.x, y1: ev.y, width: ev.width, t0: -1 });
        if (this.cracks.length >= 6) this.cracks.shift();
        this.cracks.push({ x: ev.x + ev.dirX * 22, y: ev.y + FEET * 0.6 + ev.dirY * 12, lines: crackLines(ev.x + ev.dirX * 22, ev.y + FEET * 0.6 + ev.dirY * 12, 0, Math.PI, ev.radius * 0.42, 7), delay: 0, t0: -1 });
        // 달려온 길에 남는 먼지
        const len = Math.hypot(ev.x - ev.x0, ev.y - ev.y0);
        for (let d = 20; d < len; d += 34) kit.smoke(ev.x0 + ev.dirX * d, ev.y0 + ev.dirY * d + FEET * 0.7, 12, 0.6, '#a9a294', 0.34, -ev.dirX * 20, -10);
        kit.decal(ev.x + ev.dirX * 22, ev.y + FEET * 0.6 + ev.dirY * 12, 34, '#100d0b', 0.5, 6);
        return true;
      }
      case 'mechGrenade': {
        const s = state?.squad[ev.index];
        const [sx, sy] = mechPoint('shoulder', (s && mechStanceOf(s.id)?.dir) ?? 0);
        const x0 = ev.x + sx * PX;
        const y0 = ev.y + sy * PX;
        if (this.shells.length < 9) this.shells.push({ x0, y0, tx: ev.tx, ty: ev.ty, life: Math.max(0.12, Math.hypot(ev.tx - ev.x, ev.ty - ev.y) / (state?.balance.mech.grenade.speed ?? 420)), t0: -1 });
        kit.flash(x0, y0, 9, 0.07, MECH_INK.hotCore);
        const back = Math.atan2(ev.y - ev.ty, ev.x - ev.tx);
        for (let i = 0; i < 3; i++) kit.smoke(x0 + Math.cos(back) * (4 + i * 5), y0 + Math.sin(back) * (4 + i * 5) - i * 2, 6 + i * 2, 0.45 + i * 0.1, '#9a968c', 0.42, Math.cos(back) * 26, Math.sin(back) * 26 - 12);
        return true;
      }
      case 'mechMineLaid':
        kit.burst(ev.x, ev.y, { n: 5, colors: ['#8c877e', '#5b626a', MECH_INK.steel], speed: [40, 110], life: [0.2, 0.4], size: [4, 2], hop: 70 });
        return true;
      case 'mechShock':
        this.chains.push({ arcs: ev.arcs, sec: ev.sec, t0: -1 });
        return true;
      case 'explosion': {
        const c = ev.cone;
        if (!c) return false;
        const a = Math.atan2(c.dirY, c.dirX);
        if (this.cones.length < 8) this.cones.push({ x: ev.x, y: ev.y, angle: a, length: c.length, half: c.half, t0: -1 });
        // 바깥쪽으로 길게 뿜는 파편
        kit.burst(ev.x, ev.y, { n: 18, colors: [MECH_INK.hotCore, MECH_INK.hot, MECH_INK.steel, '#6b665e'], speed: [420, 760], life: [0.14, 0.26], size: [4, 2, 2], angle: a, spread: c.half * 2, streak: 3, drag: 1.2, important: true });
        kit.burst(ev.x, ev.y, { n: 6, colors: ['#8c877e', '#3a3a40'], speed: [120, 260], life: [0.35, 0.6], size: [4], angle: a, spread: c.half * 2.4, hop: 120, layer: 'ground' });
        return false; // 둥근 폭발 그림은 공용 이펙트가 그대로 그린다
      }
      case 'orderBlocked':
        if (this.links.length >= 5) this.links.shift();
        this.links.push({ x: ev.x, y: ev.y, fx: ev.fromX, fy: ev.fromY, t0: -1 });
        return false;
      case 'soldierFired': {
        const s = state?.squad[ev.index];
        const m = s && mechOf(s);
        if (!s || !m || m.lost) return false;
        const n = (this.shots.get(ev.index) ?? 0) + 1;
        this.shots.set(ev.index, n);
        const [mx, my] = mechPoint('muzzle', mechStanceOf(s.id)?.dir ?? 0);
        const x = ev.x + mx * PX;
        const y = ev.y + my * PX;
        const a = Math.atan2(ev.dirY, ev.dirX);
        // 큰 탄피: 총 옆으로 튀어 바닥에 구른다
        if (n % 2 === 0) kit.burst(x - ev.dirX * 14, y - ev.dirY * 14, { n: 1, colors: ['#e0b458', '#b9862e'], speed: [60, 120], life: [0.5, 0.8], size: [4], angle: a + (ev.dirX >= 0 ? -1.7 : 1.7), spread: 0.6, hop: 130, layer: 'ground' });
        if (n % 3 === 0 && this.tracers.length < 10) this.tracers.push({ x, y, dx: ev.dirX, dy: ev.dirY, tier: s.tier, t0: -1 });
        return false;
      }
      default:
        return false;
    }
  }

  /** 바닥: 발밑 강철 고리, 금, 달린 자국, 식어 가는 불탄 자리, 방패 벽의 뒤쪽 */
  drawGround(ctx: Ctx, state: RunState, time: number, inView: InView, lookOf: (index: number) => MechLook | null): void {
    if (time < this.now) this.clear(); // 새 런: 시간이 되감겼다
    this.now = time;
    keep(this.cracks, time, LIFE.cracks);
    keep(this.trails, time, LIFE.trail);
    for (const t of this.trails) if (inView(t.x1, t.y1, 220)) this.drawTrail(ctx, t, time);
    for (const c of this.cracks) if (inView(c.x, c.y, 180)) drawCracks(ctx, c, age(c, time) - c.delay);
    this.drawScorch(ctx, state, time, inView);
    for (const s of state.squad) {
      const m = mechOf(s);
      if (!m || m.lost || s.state !== 'active' || !inView(s.x, s.y, 80)) continue;
      footRing(ctx, s, m.charge ?? 0, m.chargeMax ?? 0, time - (this.lit.get(s.index) ?? -9), time);
      if (m.dash && m.dash.x0 !== undefined && m.dash.y0 !== undefined) {
        // 달리는 중의 잔상: 떠난 자리에서 지금 자리까지 셋
        const look = lookOf(s.index);
        const dir = mechStanceOf(s.id)?.dir ?? 0;
        if (look) for (let i = 0; i < 3; i++) {
          const k = (i + 0.5) / 3.6;
          ctx.globalAlpha = 0.14 + i * 0.1;
          drawMechCell(ctx, look, 'normal', mechCol('punch', 0), dir, snap(m.dash.x0 + (s.x - m.dash.x0) * k), snap(m.dash.y0 + (s.y - m.dash.y0) * k), MECH_CELL * PX, time);
        }
        ctx.globalAlpha = 1;
      }
    }
    this.coverWall(ctx, state, time, false);
  }

  /** 대원 위: 어깨 등, 방패, 내려치기의 먼지 띠, 분사 불꽃, 유탄, 파편, 전기, 예광탄 */
  drawOver(ctx: Ctx, state: RunState, time: number, inView: InView): void {
    const { kit } = this;
    const calm = visualSettings().reduceMotion;
    const walking = state.moveX !== 0 || state.moveY !== 0;
    for (const s of state.squad) {
      const m = mechOf(s);
      if (!m || m.lost || s.state !== 'active' || !inView(s.x, s.y, 120)) continue;
      const stance = mechStanceOf(s.id);
      if (stance?.plain) this.lamps(ctx, s, m.suit, m.charge ?? 0, m.chargeMax ?? 0, stance.dir, stance.dy, time);
      if (m.dash && stance) jets(ctx, s, m.dash.dirX, m.dash.dirY, stance.dir, time);
      // 걸음마다 발밑에서 먼지가 인다
      if (walking && !m.dash && !calm) {
        const step = Math.floor(time * MECH_WALK_RATE * 2);
        if (this.steps.get(s.index) !== step) {
          this.steps.set(s.index, step);
          const side = step % 2 ? 1 : -1;
          for (const e of [-1, 1]) kit.smoke(s.x + side * 9 + e * 7, s.y + FEET, 7, 0.42, '#a9a294', 0.4, e * 26, -8);
        }
      }
    }
    this.coverWall(ctx, state, time, true);

    keep(this.slams, time, LIFE.slam);
    for (const sl of this.slams) {
      const t = age(sl, time) - SLAM_WINDUP;
      if (t < 0) continue;
      if (!sl.hit) {
        sl.hit = true;
        this.slamHit(sl);
      }
      if (inView(sl.x, sl.y, sl.radius)) dustBand(ctx, sl, t / (LIFE.slam - SLAM_WINDUP));
    }

    keep(this.blocks, time, LIFE.block);
    for (const b of this.blocks) {
      const k = age(b, time) / LIFE.block;
      const grow = 0.82 + 0.3 * Math.min(1, k * 3);
      const x = b.x + b.dx * 32;
      const y = b.y - 12 + b.dy * 19;
      ctx.globalAlpha = 1 - k * k;
      hexPlate(ctx, x, y, b.dx, b.dy, 20 * grow, 25 * grow);
      if (k < 0.35) {
        ctx.fillStyle = MECH_INK.white;
        ctx.fill();
      }
      strokeTwice(ctx, k < 0.35 ? MECH_INK.hotCore : MECH_INK.steel, PX * 1.5);
      hexPlate(ctx, x, y, b.dx, b.dy, 11 * grow, 14 * grow);
      ctx.strokeStyle = MECH_INK.steel;
      ctx.lineWidth = PX;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    keep(this.shells, time, LIFE.shell);
    for (const sh of this.shells) {
      const k = age(sh, time) / sh.life;
      if (k < 1) lobbed(ctx, sh, k);
    }

    keep(this.cones, time, LIFE.cone);
    for (const c of this.cones) coneBlast(ctx, c, age(c, time) / LIFE.cone);

    for (const ch of this.chains) chain(ctx, ch, age(ch, time), time);
    let w = 0;
    for (const ch of this.chains) if (ch.t0 < 0 || time - ch.t0 < Math.max(0.4, ch.sec)) this.chains[w++] = ch;
    this.chains.length = w;

    // 수리 안개가 대원을 회복한 순간: 머리 위로 떠오르는 청록 십자
    for (const z of mechFieldOf(state)?.mists ?? []) {
      const n = z.healed?.length ?? 0;
      const seen = this.mended.get(z) ?? 0;
      for (let i = seen; i < n; i++) {
        const s = state.squad[z.healed![i]];
        if (!s || this.crosses.length >= 8) continue;
        this.crosses.push({ index: s.index, t0: -1 });
        kit.burst(s.x, s.y - 6, { n: 8, colors: ['#7fd9e8', '#eafcff'], speed: [40, 110], life: [0.3, 0.55], size: [4, 2], angle: -Math.PI / 2, spread: 2.2 });
      }
      if (n !== seen) this.mended.set(z, n);
    }
    keep(this.crosses, time, LIFE.cross);
    for (const c of this.crosses) {
      const s = state.squad[c.index];
      if (!s) continue;
      const k = age(c, time) / LIFE.cross;
      const big = k < 0.15 ? 4 : 3;
      const x = snap(s.x);
      const y = snap(s.y - (mechOf(s) && !mechOf(s)!.lost ? 70 : s.radius + 22) - k * 16);
      ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      for (const [pad, color] of [[PX, MECH_INK.dark], [0, '#7fd9e8']] as const) {
        ctx.fillStyle = color;
        ctx.fillRect(x - big * PX - pad, y - PX - pad, big * 2 * PX + pad * 2, PX * 2 + pad * 2);
        ctx.fillRect(x - PX - pad, y - big * PX - pad, PX * 2 + pad * 2, big * 2 * PX + pad * 2);
      }
      ctx.fillStyle = '#eafcff';
      ctx.fillRect(x - PX, y - PX, PX * 2, PX * 2);
    }
    ctx.globalAlpha = 1;

    keep(this.links, time, LIFE.link);
    for (const l of this.links) {
      const k = age(l, time) / LIFE.link;
      // 지켜 준 대원에서 기갑병으로: 곧은 강철빛 선과 달려가는 육각
      ctx.globalAlpha = 1 - k;
      ctx.beginPath();
      ctx.moveTo(l.fx, l.fy - 8);
      ctx.lineTo(l.x, l.y - 14);
      strokeTwice(ctx, MECH_INK.white, PX * 1.5);
      const t = Math.min(1, k * 2.2);
      hexPlate(ctx, l.fx + (l.x - l.fx) * t, l.fy - 8 + (l.y - 6 - l.fy) * t, 0, 1, 7, 8);
      ctx.fillStyle = MECH_INK.steel;
      ctx.fill();
      strokeTwice(ctx, MECH_INK.white, PX);
      hexPlate(ctx, l.fx, l.fy - 8, 0, 1, 15 + k * 8, 17 + k * 9);
      strokeTwice(ctx, MECH_INK.steel, PX);
    }
    ctx.globalAlpha = 1;

    keep(this.tracers, time, LIFE.tracer);
    for (const t of this.tracers) {
      const d = age(t, time) * 1500;
      const head = Math.min(300, d + 30);
      const tail = Math.max(0, head - 64);
      if (head <= tail) continue;
      // 예광탄: 굵은 단색 두 겹 (그라데이션 없이)
      ctx.lineCap = 'butt';
      for (const [color, width] of [[TRACER_COLOR[t.tier] ?? TRACER_COLOR.conventional, PX * 2.5], ['#ffffff', PX]] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(t.x + t.dx * tail, t.y + t.dy * tail);
        ctx.lineTo(t.x + t.dx * head, t.y + t.dy * head);
        ctx.stroke();
      }
    }
  }

  /** 내리친 순간 한 번: 흔들림, 섬광, 부채꼴로 튀는 돌 부스러기, 땅의 금 */
  private slamHit(sl: Slam): void {
    const { kit } = this;
    const x = sl.x + Math.cos(sl.angle) * 26;
    const y = sl.y + FEET * 0.7 + Math.sin(sl.angle) * 16;
    kit.shake = Math.max(kit.shake, 0.24);
    kit.flash(x, y, 26, 0.09, MECH_INK.hotCore);
    kit.burst(x, y, { n: 22, colors: ['#8c877e', '#c9c4b8', '#5b5650', MECH_INK.hot], speed: [160, 420], life: [0.3, 0.6], size: [6, 4, 2], angle: sl.angle, spread: sl.half * 2, hop: 150, important: true });
    kit.burst(x, y, { n: 10, colors: [MECH_INK.hotCore, MECH_INK.hot], speed: [260, 520], life: [0.12, 0.24], size: [4, 2], angle: sl.angle, spread: sl.half * 2, streak: 2 });
    if (this.cracks.length >= 6) this.cracks.shift();
    this.cracks.push({ x, y, lines: crackLines(x, y, sl.angle, sl.half, sl.radius * 0.8, 6), delay: 0, t0: -1 });
    kit.decal(x, y, 30, '#100d0b', 0.5, 6);
  }

  /** 막아서기의 어깨 등: 모은 힘만큼 켜지고, 다 차면 주황으로 달아올라 깜박인다 */
  private lamps(ctx: Ctx, s: Soldier, stage: 1 | 2 | 3, charge: number, max: number, dir: number, dy: number, time: number): void {
    if (max <= 0) return;
    const full = charge >= max;
    const pop = time - (this.lit.get(s.index) ?? -9);
    const blink = full && Math.floor(time * 7) % 2 === 0;
    for (let i = 0; i < max; i++) {
      const [ax, ay] = mechSpot(mechLampSpot(i, stage), dir);
      const x = snap(s.x + ax * PX);
      const y = snap(s.y + ay * PX) + dy;
      const on = i < charge;
      ctx.fillStyle = MECH_INK.dark;
      ctx.fillRect(x - PX * 2.5, y - PX * 2.5, PX * 5, PX * 5);
      ctx.fillStyle = !on ? '#2b323a' : full ? (blink ? MECH_INK.hotCore : MECH_INK.hot) : MECH_INK.lamp;
      ctx.fillRect(x - PX * 1.5, y - PX * 1.5, PX * 3, PX * 3);
      if (on) {
        ctx.fillStyle = full ? MECH_INK.hotCore : MECH_INK.lampCore;
        ctx.fillRect(x - PX * 1.5, y - PX * 1.5, PX * 2, PX);
      }
      // 막 켜진 등: 짧게 번쩍인다
      if (on && i === charge - 1 && pop >= 0 && pop < 0.16) {
        ctx.fillStyle = MECH_INK.white;
        ctx.fillRect(x - PX * 4.5, y - PX * 1.5, PX * 9, PX * 3);
        ctx.fillRect(x - PX * 1.5, y - PX * 4.5, PX * 3, PX * 9);
      }
      // 가득 찼다: 등 위로 열기가 오른다
      if (full && !visualSettings().reduceMotion) {
        const k = (time * 1.8 + i * 0.37) % 1;
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = MECH_INK.hot;
        ctx.fillRect(x - PX / 2 + (i % 2 ? PX : -PX), y - PX * 3 - snap(k * 10), PX, PX);
        ctx.globalAlpha = 1;
      }
    }
  }

  /** 돌진 주먹이 지나간 자리: 두 줄의 패인 자국. 처음에는 달아올라 있다가 식는다 */
  private drawTrail(ctx: Ctx, t: Trail, time: number): void {
    const a = age(t, time);
    const len = Math.hypot(t.x1 - t.x0, t.y1 - t.y0);
    if (len < 8) return;
    const dx = (t.x1 - t.x0) / len;
    const dy = (t.y1 - t.y0) / len;
    const fade = a > LIFE.trail - 1.2 ? (LIFE.trail - a) / 1.2 : 1;
    const hot = Math.max(0, 1 - a / 0.7);
    for (const side of [-1, 1]) {
      const ox = -dy * side * t.width * 0.3;
      const oy = dx * side * t.width * 0.3 + FEET * 0.8;
      for (let d = 6; d < len; d += 10) {
        const jig = (rnd(d + side * 5) - 0.5) * 4;
        const x = snap(t.x0 + dx * d + ox + jig);
        const y = snap(t.y0 + dy * d + oy);
        ctx.globalAlpha = fade * 0.8;
        ctx.fillStyle = '#0c0a09';
        ctx.fillRect(x - PX * 3, y - PX * 2, PX * 6, PX * 3);
        if (hot > 0) {
          ctx.globalAlpha = hot;
          ctx.fillStyle = hot > 0.5 ? MECH_INK.hot : MECH_INK.ember;
          ctx.fillRect(x - PX * 2, y - PX, PX * 3, PX);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  /**
   * 화염 방사가 남긴 불탄 자리(squadFx.fires 가운데 기갑병의 것): 불이 타는 동안은 공용 불길이 그리고,
   * 꺼진 뒤에는 그을음과 식어 가는 불씨를 몇 초 남긴다.
   */
  private drawScorch(ctx: Ctx, state: RunState, time: number, inView: InView): void {
    for (const f of state.squadFx?.fires ?? []) {
      const owner = state.squad[f.owner];
      if (!owner || !mechOf(owner)) continue;
      const key = `${Math.round(f.x)}|${Math.round(f.y)}`;
      const hit = this.scorches.get(key);
      if (hit) hit.seen = time;
      else if (this.scorches.size < 12) this.scorches.set(key, { x: f.x, y: f.y, r: f.radius, seen: time });
    }
    for (const [key, sc] of this.scorches) {
      const cold = time - sc.seen; // 불이 꺼지고 지난 시간
      if (cold > 5) {
        this.scorches.delete(key);
        continue;
      }
      if (!inView(sc.x, sc.y, sc.r)) continue;
      // 그을음: 꺼진 뒤 천천히 옅어진다
      ctx.globalAlpha = 0.5 * (cold > 3 ? (5 - cold) / 2 : 1);
      drawDisc(ctx, '#0e0b0a', sc.x, sc.y, sc.r * 0.92);
      // 불씨: 노랑 → 주황 → 검붉음으로 식으며 하나씩 꺼진다
      const n = 12;
      for (let i = 0; i < n; i++) {
        const dieAt = 0.4 + (i / n) * 3.4;
        if (cold > dieAt) continue;
        const heat = cold <= 0 ? 1 : 1 - cold / dieAt;
        const a = rnd(sc.x + i * 3.3) * Math.PI * 2;
        const d = Math.sqrt(rnd(sc.y + i * 1.7)) * sc.r * 0.8;
        const flick = cold <= 0 && Math.floor(time * 9 + i) % 3 === 0;
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = flick ? MECH_INK.hotCore : heat > 0.6 ? MECH_INK.hot : heat > 0.25 ? MECH_INK.ember : '#4a1a12';
        ctx.fillRect(snap(sc.x + Math.cos(a) * d), snap(sc.y + Math.sin(a) * d * 0.9), PX * (i % 3 === 0 ? 2 : 1), PX);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** 지휘 명령 "내 뒤로": 기갑 장교 둘레에 남은 횟수만큼 방패가 선다. front = 몸 앞쪽에 오는 반 */
  private coverWall(ctx: Ctx, state: RunState, time: number, front: boolean): void {
    const c = state.command;
    if (!c || c.order !== 'order_cover' || c.left <= 0 || c.blocks <= 0) return;
    const m = state.squad[c.index];
    if (!m || m.state !== 'active' || !mechOf(m)) return;
    const n = Math.min(8, c.blocks);
    const turn = visualSettings().reduceMotion ? 0 : time * 0.5;
    const ending = c.left < 1 && Math.floor(time * 8) % 2 === 0;
    ctx.globalAlpha = ending ? 0.4 : 0.9;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * Math.PI * 2;
      const [dx, dy] = [Math.cos(a), Math.sin(a)];
      if (dy > 0 !== front) continue;
      const x = m.x + dx * 50;
      const y = m.y - 2 + dy * 27;
      hexPlate(ctx, x, y, dx, dy, 13, 16);
      ctx.fillStyle = 'rgba(196, 206, 215, 0.32)';
      ctx.fill();
      strokeTwice(ctx, MECH_INK.white, PX);
    }
    ctx.globalAlpha = 1;
  }
}

/**
 * 발밑 고리: 넓고 각진 강철색 팔각. 고리의 물림쇠가 막아서기의 힘만큼 켜지고(어깨 등과 같은 수),
 * 다 차면 고리째 주황으로 달아오른다. pop = 마지막으로 막은 뒤 지난 시간(막 켜진 물림쇠가 번쩍인다)
 */
function footRing(ctx: Ctx, s: Soldier, charge: number, max: number, pop: number, time: number): void {
  const full = max > 0 && charge >= max;
  const [rx, ry] = [38, 17];
  const y = s.y + FEET - 2;
  ctx.beginPath();
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI / 8 + (i / 8) * Math.PI * 2;
    const px = s.x + Math.cos(a) * rx;
    const py = y + Math.sin(a) * ry;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  strokeTwice(ctx, full ? (Math.floor(time * 7) % 2 ? MECH_INK.hot : MECH_INK.hotCore) : MECH_INK.steel, PX * 1.5);
  // 강철 물림쇠: 둥근 병과 고리와 모양부터 다르다. 왼쪽부터 시계 방향으로 하나씩 켜진다
  const n = Math.max(4, max);
  for (let i = 0; i < n; i++) {
    const a = Math.PI + (i / n) * Math.PI * 2;
    const px = snap(s.x + Math.cos(a) * rx);
    const py = snap(y + Math.sin(a) * ry);
    const on = i < charge;
    const flash = on && i === charge - 1 && pop >= 0 && pop < 0.16;
    ctx.fillStyle = MECH_INK.dark;
    ctx.fillRect(px - PX * 4, py - PX * 2, PX * 8, PX * 4);
    ctx.fillStyle = flash ? MECH_INK.white : full ? MECH_INK.hot : on ? MECH_INK.lamp : MECH_INK.steelDim;
    ctx.fillRect(px - PX * 3, py - PX, PX * 6, PX * 2);
    if (on && !flash) {
      ctx.fillStyle = full ? MECH_INK.hotCore : MECH_INK.lampCore;
      ctx.fillRect(px - PX * 3, py - PX, PX * 3, PX);
    }
  }
}

/**
 * 금: 뻗어 나가는 0.1초 동안 길어지고, 뿌리는 굵고 끝은 가늘다. 달아오른 빛은 0.9초 안에 식고,
 * 그 뒤로는 검은 틈만 남아 옅어진다 (오래 빛나면 적과 예고를 가린다).
 */
function drawCracks(ctx: Ctx, c: Cracks, t: number): void {
  if (t < 0) return;
  const reach = Math.min(1, t / 0.1);
  const fade = t > LIFE.cracks - 1.2 ? Math.max(0, (LIFE.cracks - t) / 1.2) : 1;
  const glow = t < 0.12 ? MECH_INK.hotCore : t < 0.4 ? MECH_INK.hot : t < 0.9 ? MECH_INK.ember : null;
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
  // 뿌리(첫 마디)와 그 뒤를 굵기를 달리해 두 번 그린다
  for (const root of [true, false]) {
    ctx.beginPath();
    for (const line of c.lines) {
      const n = Math.max(1, Math.round((line.length / 2 - 1) * reach));
      if (root) {
        if (line.length <= 4) continue; // 곁가지는 가늘게만
        ctx.moveTo(line[0], line[1]);
        ctx.lineTo(line[2], line[3]);
      } else {
        ctx.moveTo(line[0], line[1]);
        for (let i = 1; i <= n; i++) ctx.lineTo(line[i * 2], line[i * 2 + 1]);
      }
    }
    ctx.globalAlpha = fade * (glow ? 1 : 0.75);
    ctx.strokeStyle = '#050405';
    ctx.lineWidth = PX * (root ? 4 : 2) + (glow ? PX : 0);
    ctx.stroke();
    if (!glow) continue;
    ctx.strokeStyle = glow;
    ctx.lineWidth = PX * (root ? 2 : 1);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** 내려치기의 먼지 띠: 부채꼴 호를 따라 바깥으로 달려 나가는 흙먼지와 그 앞의 밝은 충격선 */
function dustBand(ctx: Ctx, sl: Slam, k: number): void {
  if (k >= 1) return;
  const out = 1 - (1 - k) * (1 - k);
  const r = sl.radius * (0.22 + 0.78 * out);
  const n = Math.max(5, Math.round((sl.half * 2 * r) / 24));
  for (let i = 0; i <= n; i++) {
    const a = sl.angle - sl.half + (i / n) * sl.half * 2;
    const d = r * (0.9 + rnd(i * 3.7 + sl.x) * 0.14);
    ctx.globalAlpha = 0.5 * (1 - k);
    drawDisc(ctx, i % 2 ? '#b0a898' : '#8c857a', sl.x + Math.cos(a) * d, sl.y + FEET * 0.6 + Math.sin(a) * d - k * 8, 9 + out * 9);
  }
  ctx.globalAlpha = (1 - k) * 0.95;
  ctx.strokeStyle = k < 0.3 ? MECH_INK.hotCore : MECH_INK.steel;
  ctx.lineWidth = PX * (1 + 3 * (1 - k));
  ctx.beginPath();
  ctx.arc(sl.x, sl.y + FEET * 0.6, r + 8, sl.angle - sl.half, sl.angle + sl.half);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** 돌진 중 등 분사구의 불꽃: 달리는 반대쪽으로 길게 */
function jets(ctx: Ctx, s: Soldier, dx: number, dy: number, dir: number, time: number): void {
  for (const [j, spot] of MECH_JETS.entries()) {
    const [ax, ay] = mechSpot(spot, dir);
    const x = s.x + ax * PX;
    const y = s.y + ay * PX;
    const len = 5 + (Math.floor(time * 40 + j) % 2);
    for (let i = len; i >= 0; i--) {
      const k = i / len;
      drawDisc(ctx, k < 0.25 ? '#fff6d0' : k < 0.55 ? '#ffd45a' : k < 0.8 ? MECH_INK.hot : '#d8552a', x - dx * i * 8, y - dy * i * 8 * 0.8 + k * 3, 8 * (1 - k * 0.7));
    }
  }
}

/** 어깨에서 쏜 유탄: 포물선으로 솟았다 떨어지는 탄과 연기 꼬리, 바닥의 그림자 */
function lobbed(ctx: Ctx, sh: Shell, k: number): void {
  const dist = Math.hypot(sh.tx - sh.x0, sh.ty - sh.y0);
  const peak = Math.min(96, 34 + dist * 0.22);
  const at = (q: number): [number, number, number] => [sh.x0 + (sh.tx - sh.x0) * q, sh.y0 + (sh.ty + 6 - sh.y0) * q, Math.sin(Math.PI * q) * peak];
  const [gx, gy, h] = at(k);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(snap(gx) - PX * 2, snap(gy + 4) - PX, PX * 4, PX * 2);
  // 꼬리: 탄 바로 뒤는 달아오른 주황, 멀수록 회색 연기로 넓어진다.
  // 띄엄띄엄한 점은 무리 위에서 보이지 않았다: 포물선을 따라 이어진 세 토막으로 긋고 어두운 받침을 깐다
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  for (const [from, to, w, color, alpha] of [[0.24, 0, 8, MECH_INK.dark, 0.5], [0.46, 0.2, 6, '#b9b5ab', 0.5], [0.22, 0.08, 4, MECH_INK.hot, 0.95], [0.1, 0, 3, MECH_INK.hotCore, 1]] as const) {
    if (k - to <= 0) continue;
    ctx.beginPath();
    for (let i = 0; i <= 6; i++) {
      const [tx, ty, th] = at(Math.max(0, k - from + ((from - to) * i) / 6));
      if (i === 0) ctx.moveTo(tx, ty - th);
      else ctx.lineTo(tx, ty - th);
    }
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const x = snap(gx);
  const y = snap(gy - h);
  // 높이 뜬 동안은 탄이 한 칸 커 보인다 (화면 쪽으로 솟는다)
  const r = h > peak * 0.55 ? 3 : 2;
  ctx.fillStyle = MECH_INK.dark;
  ctx.fillRect(x - PX * (r + 1), y - PX * (r + 1), PX * (r * 2 + 2), PX * (r * 2 + 2));
  ctx.fillStyle = '#4b5560';
  ctx.fillRect(x - PX * r, y - PX * r, PX * r * 2, PX * r * 2);
  ctx.fillStyle = MECH_INK.steel;
  ctx.fillRect(x - PX * r, y - PX * r, PX * r, PX);
  ctx.fillStyle = Math.floor(k * 14) % 2 ? MECH_INK.hot : MECH_INK.hotCore;
  ctx.fillRect(x - PX, y - PX, PX * 2, PX * 2);
}

/** 기뢰가 터진 순간의 파편 부채꼴: 바깥으로 뻗는 곧은 줄기들 */
function coneBlast(ctx: Ctx, c: Cone, k: number): void {
  const n = 9;
  ctx.globalAlpha = 1 - k;
  for (const [color, width] of [[MECH_INK.dark, PX * 3], [k < 0.4 ? MECH_INK.hotCore : MECH_INK.hot, PX]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = c.angle + ((i + 0.5) / n - 0.5) * 2 * c.half;
      const far = c.length * (0.7 + rnd(i * 5.3 + c.x) * 0.3);
      const from = far * Math.min(0.85, k * 0.9);
      const to = far * Math.min(1, 0.35 + k * 1.6);
      ctx.moveTo(c.x + Math.cos(a) * from, c.y + Math.sin(a) * from);
      ctx.lineTo(c.x + Math.cos(a) * to, c.y + Math.sin(a) * to);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** 충격파의 튀는 전기: 줄기마다 마디를 차례로 건너뛰고, 맞은 자리에는 멈춘 동안 잔 전기가 튄다 */
function chain(ctx: Ctx, ch: Chain, t: number, time: number): void {
  const live = t < 0.4;
  for (const [n, arc] of ch.arcs.entries()) {
    const hops = arc.length / 2 - 1;
    if (live) {
      const shown = Math.min(hops, Math.floor(t / 0.035) + 1);
      for (const [color, width] of [[MECH_INK.dark, PX * 3], [MECH_INK.volt, PX * 1.5], ['#ffffff', PX * 0.5]] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.globalAlpha = t > 0.25 ? (0.4 - t) / 0.15 : 1;
        ctx.beginPath();
        ctx.moveTo(arc[0], arc[1] - 16);
        for (let i = 1; i <= shown; i++) {
          const [x0, y0, x1, y1] = [arc[i * 2 - 2], arc[i * 2 - 1] - (i === 1 ? 16 : 6), arc[i * 2], arc[i * 2 + 1] - 6];
          // 마디 사이를 두 번 꺾는다 (프레임마다 모양이 바뀐다)
          const seed = Math.floor(time * 30) + n * 7 + i * 3;
          const [nx, ny] = [-(y1 - y0), x1 - x0];
          const j1 = (rnd(seed) - 0.5) * 0.36;
          const j2 = (rnd(seed + 1) - 0.5) * 0.36;
          ctx.lineTo(x0 + (x1 - x0) * 0.33 + nx * j1, y0 + (y1 - y0) * 0.33 + ny * j1);
          ctx.lineTo(x0 + (x1 - x0) * 0.66 + nx * j2, y0 + (y1 - y0) * 0.66 + ny * j2);
          ctx.lineTo(x1, y1);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    // 맞은 자리의 잔 전기
    const left = ch.sec - t;
    if (left <= 0) continue;
    for (let i = 1; i <= hops; i++) {
      if (t < i * 0.035) continue;
      const f = Math.floor(time * 12 + i * 5 + n);
      if (f % 3 === 0) continue;
      const x = snap(arc[i * 2]);
      const y = snap(arc[i * 2 + 1] - 14);
      ctx.fillStyle = f % 2 ? MECH_INK.volt : '#ffffff';
      const o = (f % 4) - 2;
      ctx.fillRect(x + o * PX * 2, y, PX * 3, PX);
      ctx.fillRect(x + o * PX * 2 + PX, y - PX, PX, PX * 3);
      ctx.fillRect(x - o * PX, y - PX * 4, PX * 2, PX);
    }
  }
}
