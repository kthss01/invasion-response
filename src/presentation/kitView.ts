// 병과가 전장에 세우고 띄우는 것의 그림 (19 문서 2.3절, simulation/classActs.ts·turrets.ts·medicDrones.ts 의 state.acts).
// 상태를 읽기만 한다. 애니메이션은 시뮬레이션 시간이라 정지 중에는 멈춘다. 그라데이션·filter·shadowBlur 를 쓰지 않는다.
// - 바닥(drawUnder, 적 아래): 조명탄의 빛, 저지선 안쪽의 옅은 띠, 드론 그림자
// - 적 위·대원 아래(drawMid): 조명탄의 테, 저지선, 늦은 폭발의 예고, 폭약·지뢰 (무리에 덮이지 않게), 탄약 상자, 포탑, 포탄과 예광, 폭약의 부채꼴 불길
// - 대원 위(drawOver): 어깨 포탑, 드론과 치료 줄기, 머리 위에서 떨어지는 탄
// 기술병의 것은 보라, 의무병의 드론은 하늘색 몸에 초록 십자(회복)다. 빨강과 노랑은 적의 예고에 남겨 둔다.
import { PIXEL } from '../content/visuals';
import type { FlareZone, HoldLine, LateBlast } from '../simulation/classActs';
import type { MedicDrone } from '../simulation/medicDrones';
import type { GameEvent, RunState, Soldier } from '../simulation/state';
import type { AmmoCrate, Charge, Turret } from '../simulation/turrets';
import { drawDisc } from './fx/bake';
import { snapPx, type FxKit } from './fx/kit';
import { fxRange } from './fx/rand';
import { drawBeacon } from './fx/skillShow';
import { visualSettings } from './visualSettings';

const PX = PIXEL.wuPerPx;
const TAU = Math.PI * 2;
type Ctx = CanvasRenderingContext2D;
type InView = (x: number, y: number, m: number) => boolean;

const INK = '#0b1016';
const ENGINEER = '#c79bff';
const ENGINEER_RGB = '199, 155, 255';
const SUPPORT_RGB = '127, 212, 255';
const INFANTRY = '#c8d46a';
const ROCKET = '#ff8fb0';
const ROCKET_RGB = '255, 143, 176';
const SNIPER_RGB = '127, 224, 138';
const HEAL = '#6cf08a';
const WHITE = '#f4f8ff';

/** 그림의 글자 → 색 */
const PAL: Record<string, string> = {
  k: INK, d: '#3b4450', m: '#8f9bab', l: '#d5deea', w: '#ffffff',
  P: '#7a55a0', p: ENGINEER, q: '#e9d6ff',
  B: '#4f86c6', b: '#bfe6ff', g: HEAL, s: '#7fd4ff',
  o: '#ff9a3a', y: '#ffe7b0', r: ROCKET, R: '#96506a', e: '#5a6a3a', E: INFANTRY,
};

const baked = new Map<string, HTMLCanvasElement>();

/** 글자 그림을 한 번 굽는다 (아트 픽셀 1배). swap = 색을 바꿔 구운 다른 판 */
function sprite(key: string, rows: readonly string[], swap?: Record<string, string>): HTMLCanvasElement {
  let c = baked.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = rows[0].length;
  c.height = rows.length;
  const x = c.getContext('2d')!;
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '.') continue;
      x.fillStyle = swap?.[ch] ?? PAL[ch];
      x.fillRect(i, j, 1, 1);
    }
  });
  baked.set(key, c);
  return c;
}

/** 구운 그림을 (x, y) 가운데에 픽셀 격자에 맞춰 그린다 */
function put(ctx: Ctx, c: HTMLCanvasElement, x: number, y: number): void {
  ctx.drawImage(c, snapPx(x - (c.width * PX) / 2), snapPx(y - (c.height * PX) / 2), c.width * PX, c.height * PX);
}

const TRIPOD = ['.....kkk.....', '....kdmdk....', '....kdmdk....', '...kkdmdkk...', '..kdkkmkkdk..', '.kdk.kmk.kdk.', 'kmk..kmk..kmk', 'kkk..kkk..kkk'];
const LEGS_A = ['kk...........kk', 'kmk.........kmk', '.kdkkkkkkkkkdk.', '..kdmmmmmmmdk..', '.kdkkkkkkkkkdk.', 'kmk.........kmk', 'kk...........kk'];
const LEGS_B = ['.kk.........kk.', '.kmk.......kmk.', '..kdkkkkkkkdk..', '..kdmmmmmmmdk..', '..kdkkkkkkkdk..', '.kmk.......kmk.', '.kk.........kk.'];
const HEAD = ['..kkkkk..', '.kPPPPPk.', 'kPppqppPk', 'kPpqwqpPk', 'kPppqppPk', '.kPPPPPk.', '..kkkkk..'];
const HEAVY_BASE = ['..kkkkkkkkkkk..', '.kmmmmmmmmmmmk.', 'kmdddddddddddmk', 'kdddddddddddddk', 'kdkkdddddddkkdk', 'kkmmkkkkkkkmmkk', '.kkkk.....kkkk.'];
const HEAVY_HEAD = ['...kkkkk...', '..kPPPPPk..', '.kPpppppPk.', 'kPppqqqppPk', 'kPpqqwqqpPk', 'kPppqqqppPk', '.kPpppppPk.', '..kPPPPPk..', '...kkkkk...'];
const SHOULDER = ['.kkk.', 'kpqpk', 'kPpPk', '.kkk.'];
const MINE = ['.kkk.', 'kdmdk', 'kmpmk', 'kdmdk', '.kkk.'];
const CRATE = ['.kkkkkkkkk.', 'kmmmmmmmmmk', 'kdppdddppdk', 'kdddlylyddk', 'kdddlylyddk', 'kdppdddppdk', 'kkkkkkkkkkk'];
const CHARGE = ['.kkkkk.', 'kPpppPk', 'kPpwpPk', 'kdddddk', '.kkkkk.'];
// 의무 드론: 흰 몸통에 색 십자, 양쪽 수평 날개 (진급 화면의 드론과 같은 모양: stage/gadgetArt.ts)
const DRONE = ['kkkkkkk...kkkkkkk', 'kwwwwwk...kwwwwwk', '..kk.kkkkkkk.kk..', '..kmkklllllkkmk..', '..kkdklwgwlkdkk..', '...kkklggglkkk...', '.....klwgwlk.....', '.....kmmmmmk.....', '......kkkkk......'];
const DRONE_FOLD = ['..kkk.......kkk..', '..klk.......klk..', '..kk.kkkkkkk.kk..', '..kmkklllllkkmk..', '..kkdklwgwlkdkk..', '...kkklggglkkk...', '.....klwgwlk.....', '.....kmmmmmk.....', '......kkkkk......'];
const SHELL = ['.kk.', 'kEEk', 'keek', 'keek', '.kk.'];
const BOMB = ['.kkk.', 'kwwwk', 'krrrk', 'krrrk', 'kRRRk', 'kRRRk', 'kkokk', '.kyk.'];

/** 끝나기 직전 깜박임: 남은 시간이 sec 아래면 꺼졌다 켜진다 */
const blinkOff = (left: number, at: number, sec = 2): boolean => left < sec && Math.floor(at * (left < sec / 2 ? 12 : 6)) % 2 === 0;

/** (x, y)에서 angle 쪽으로 뻗는 픽셀 막대 (포신). from·to 는 아트 픽셀, thick 은 월드 단위 */
function barrel(ctx: Ctx, x: number, y: number, angle: number, from: number, to: number, thick: number, color: string): void {
  const [ca, sa] = [Math.cos(angle), Math.sin(angle)];
  for (const [pad, fill] of [[PX, INK], [0, color]] as const) {
    ctx.fillStyle = fill;
    for (let i = from; i <= to; i++) ctx.fillRect(snapPx(x + ca * i * PX - thick / 2) - pad, snapPx(y + sa * i * PX - thick / 2) - pad, thick + pad * 2, thick + pad * 2);
  }
}

/** 점선 원 */
function dots(ctx: Ctx, x: number, y: number, r: number, n: number, turn: number, squash = 1): void {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU + turn;
    ctx.fillRect(snapPx(x + Math.cos(a) * r), snapPx(y + Math.sin(a) * r * squash), PX * 2, PX);
  }
}

/** 네 귀퉁이 꺾쇠 (적의 둥근 예고와 모양이 다르다) */
function corners(ctx: Ctx, x: number, y: number, d: number, len: number, color: string): void {
  for (const [c, m] of [[INK, PX / 2], [color, 0]] as const) {
    ctx.fillStyle = c;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const cx = snapPx(x + sx * d);
        const cy = snapPx(y + sy * d * 0.8);
        ctx.fillRect((sx < 0 ? cx : cx - len + PX) - m, cy - m, len + m * 2, PX + m * 2);
        ctx.fillRect(cx - m, (sy < 0 ? cy : cy - len + PX) - m, PX + m * 2, len + m * 2);
      }
    }
  }
}

interface Tracer { x0: number; y0: number; x1: number; y1: number; life: number; max: number; rgb: string; width: number }
/** 포물선을 그리며 날아가는 포탄 (중포탑) */
interface Lob { x0: number; y0: number; x1: number; y1: number; life: number; max: number }
interface Fan { x: number; y: number; angle: number; reach: number; half: number; life: number; max: number }
interface Pop { index: number; life: number; max: number }

/** 드론이 떠 있는 높이 (월드 단위) */
const DRONE_ALT = 30;
const TRACER_SEC = 0.09;
const MAX_TRACERS = 28;

export class KitFx {
  private readonly tracers: Tracer[] = [];
  private readonly lobs: Lob[] = [];
  private readonly fans: Fan[] = [];
  /** 탄약 상자로 장전을 끝낸 대원 머리 위의 탄창 */
  private readonly pops: Pop[] = [];
  /** 어깨 포탑이 마지막으로 겨눈 각도와 그 뒤 지난 시간 (대원 index) */
  private readonly shoulders = new Map<number, { angle: number; age: number }>();
  /** 드론이 지난 프레임에 있던 자리 (급강하의 꼬리) */
  private readonly trail = new WeakMap<MedicDrone, { x: number; y: number; alt: number }>();
  /** 검증용: 그린 이벤트 수 */
  readonly stats: Record<string, number> = {};

  constructor(private readonly kit: FxKit) {}

  clear(): void {
    this.tracers.length = this.lobs.length = this.fans.length = this.pops.length = 0;
    this.shoulders.clear();
  }

  private tracer(x0: number, y0: number, x1: number, y1: number, rgb: string, width = 2): void {
    if (this.tracers.length >= MAX_TRACERS) this.tracers.shift();
    this.tracers.push({ x0, y0, x1, y1, life: TRACER_SEC, max: TRACER_SEC, rgb, width });
  }

  /** 이벤트 → 한순간의 효과 */
  note(ev: GameEvent, state: RunState | null): void {
    const { kit } = this;
    switch (ev.type) {
      case 'turretPlaced': {
        const heavy = ev.kind === 'heavy';
        // 땅에 박히는 순간: 발밑 먼지와 보라 고리
        kit.ring(ev.x, ev.y, heavy ? 54 : 34, 0.3, ENGINEER_RGB, heavy ? 6 : 4);
        kit.burst(ev.x, ev.y + 6, { n: heavy ? 12 : 7, colors: ['#8c877e', '#c9c4b8', '#6e6a62'], speed: [50, 150], life: [0.25, 0.5], size: [4, 2], layer: 'ground', important: true });
        if (heavy) kit.shake = Math.max(kit.shake, 0.06);
        break;
      }
      case 'turretGone':
        kit.burst(ev.x, ev.y - 6, { n: 9, colors: ['#8f9bab', '#3b4450', ENGINEER], speed: [60, 190], life: [0.3, 0.6], size: [4, 2], hop: 150, important: true });
        kit.smoke(ev.x, ev.y - 8, 12, 0.7, '#6a6660', 0.4);
        break;
      case 'turretFired': {
        const a = Math.atan2(ev.ty - ev.y, ev.tx - ev.x);
        if (ev.source === 'shoulder') {
          this.shoulders.set(ev.index, { angle: a, age: 0 });
          const s = state?.squad[ev.index];
          const [sx, sy] = shoulderAt(s ?? { x: ev.x, y: ev.y, radius: 14, faceX: 1 });
          this.tracer(sx + Math.cos(a) * 8, sy + Math.sin(a) * 8, ev.tx, ev.ty, ENGINEER_RGB, 1.5);
        } else if (ev.source === 'gun') {
          const [mx, my] = [ev.x + Math.cos(a) * 20, ev.y - 16 + Math.sin(a) * 20];
          this.tracer(mx, my, ev.tx, ev.ty, ENGINEER_RGB);
          if (kit.visible(ev.tx, ev.ty, 0)) kit.burst(ev.tx, ev.ty, { n: 1, colors: ['#ffffff', '#e9d6ff'], speed: [60, 140], life: [0.08, 0.16], angle: a + Math.PI, spread: 1.6, streak: 1 });
        } else if (ev.source === 'heavy') {
          const [mx, my] = [ev.x + Math.cos(a) * 26, ev.y - 20 + Math.sin(a) * 26];
          const sec = state?.balance.acts.heavyTurret.flight ?? 0.4;
          if (this.lobs.length < 8) this.lobs.push({ x0: mx, y0: my, x1: ev.tx, y1: ev.ty, life: sec, max: sec });
          kit.flash(mx, my, 14, 0.07, '#fff3d0');
          kit.smoke(mx, my, 10, 0.5, '#8c877e', 0.4, Math.cos(a) * 40, Math.sin(a) * 40 - 10);
          kit.shake = Math.max(kit.shake, 0.04);
        } else {
          // 포탑 로켓: 뒤로 뿜는 연기
          kit.smoke(ev.x - Math.cos(a) * 12, ev.y - 16 - Math.sin(a) * 12, 8, 0.45, '#8c877e', 0.4, -Math.cos(a) * 50, -Math.sin(a) * 50);
          kit.flash(ev.x + Math.cos(a) * 14, ev.y - 16 + Math.sin(a) * 14, 9, 0.06, '#ffe7b0');
        }
        break;
      }
      case 'chargePlaced':
        if (ev.kind === 'mine') kit.burst(ev.x, ev.y, { n: 2, colors: ['#8c877e'], speed: [20, 50], life: [0.2, 0.35], size: [PX * 2], layer: 'ground' });
        else kit.burst(ev.x, ev.y, { n: 5, colors: ['#8c877e', '#c9c4b8', ENGINEER], speed: [40, 110], life: [0.2, 0.4], size: [4, 2], layer: 'ground' });
        break;
      case 'claymoreBlast': {
        if (this.fans.length < 6) this.fans.push({ x: ev.x, y: ev.y, angle: ev.angle, reach: ev.reach, half: ev.half, life: 0.26, max: 0.26 });
        kit.flash(ev.x, ev.y, 20, 0.08, '#ffffff');
        // 부채꼴로 쏟아지는 쇠구슬
        kit.burst(ev.x, ev.y, { n: 22, colors: ['#ffffff', '#ffe7b0', ENGINEER], speed: [ev.reach * 3, ev.reach * 5.5], life: [0.14, 0.24], angle: ev.angle, spread: ev.half * 2, streak: 3, drag: 4, important: true });
        kit.smoke(ev.x - Math.cos(ev.angle) * 8, ev.y - Math.sin(ev.angle) * 8, 14, 0.6, '#6a6660', 0.45);
        kit.shake = Math.max(kit.shake, 0.08);
        break;
      }
      case 'cratePlaced':
        kit.ring(ev.x, ev.y, 30, 0.28, ENGINEER_RGB, 4);
        kit.burst(ev.x, ev.y + 4, { n: 5, colors: ['#8c877e', '#c9c4b8'], speed: [40, 100], life: [0.2, 0.4], size: [4, 2], layer: 'ground' });
        break;
      case 'crateUsed':
        if (this.pops.length < 8) this.pops.push({ index: ev.index, life: 0.6, max: 0.6 });
        kit.ring(ev.x, ev.y, 26, 0.22, ENGINEER_RGB, 3);
        break;
      case 'droneCare':
        kit.ring(ev.x, ev.y, 30, 0.35, '108, 240, 138', 4);
        kit.burst(ev.x, ev.y - 8, { n: 5, colors: [HEAL, '#d8ffe0'], speed: [25, 60], life: [0.35, 0.6], size: [4, 2], angle: -Math.PI / 2, spread: 1.6, drag: 1, important: true });
        break;
      case 'droneFired':
        this.tracer(ev.x, ev.y - DRONE_ALT + 6, ev.tx, ev.ty, SUPPORT_RGB, 1.5);
        if (kit.visible(ev.tx, ev.ty, 0)) kit.burst(ev.tx, ev.ty, { n: 1, colors: ['#ffffff', '#bfe6ff'], speed: [50, 120], life: [0.08, 0.16] });
        break;
      case 'droneDive':
        // 폭발 그림은 explosion 이벤트가 낸다. 여기서는 내리꽂힌 흰 심과 다시 떠오르는 고리
        kit.flash(ev.x, ev.y, 18, 0.08, '#ffffff');
        kit.ring(ev.x, ev.y, ev.radius, 0.3, SUPPORT_RGB, 6);
        kit.burst(ev.x, ev.y, { n: 10, colors: ['#ffffff', '#7fd4ff'], speed: [140, 300], life: [0.16, 0.3], streak: 2, important: true });
        kit.shake = Math.max(kit.shake, 0.05);
        break;
      case 'droneEmp': {
        // 교란 전파: 퍼지는 겹고리와 사방으로 튀는 전기 줄기
        kit.flash(ev.x, ev.y, 24, 0.09, '#eaf6ff');
        kit.ring(ev.x, ev.y, ev.radius, 0.45, '214, 240, 255', 8);
        kit.later(0.08, () => kit.ring(ev.x, ev.y, ev.radius * 0.72, 0.4, SUPPORT_RGB, 5));
        kit.later(0.16, () => kit.ring(ev.x, ev.y, ev.radius * 0.45, 0.35, '255, 255, 255', 3));
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * TAU + fxRange(-0.2, 0.2);
          const [r0, r1] = [ev.radius * 0.25, ev.radius * fxRange(0.7, 1)];
          kit.arc(ev.x + Math.cos(a) * r0, ev.y + Math.sin(a) * r0, ev.x + Math.cos(a) * r1, ev.y + Math.sin(a) * r1, 0.22, k % 2 ? '#ffffff' : '#7fd4ff');
        }
        break;
      }
      default:
        return;
    }
    this.stats[ev.type] = (this.stats[ev.type] ?? 0) + 1;
  }

  update(dt: number): void {
    for (const list of [this.tracers, this.lobs, this.fans, this.pops]) {
      let w = 0;
      for (const it of list) if ((it.life -= dt) > 0) list[w++] = it as never;
      list.length = w;
    }
    for (const v of this.shoulders.values()) v.age += dt;
  }

  // ─── 바닥 ───

  drawUnder(ctx: Ctx, state: RunState, at: number, inView: InView): void {
    const f = state.acts;
    if (!f) return;
    const calm = visualSettings().reduceMotion;
    for (const z of f.flares) if (inView(z.x, z.y, z.radius)) drawFlareLight(ctx, z, calm ? 0 : at);
    for (const l of f.lines) if (inView(l.x, l.y, l.half)) drawHoldBand(ctx, state, l, at);
    // 드론 그림자: 높이 떠 있다는 표시
    ctx.globalAlpha = 0.32;
    for (const d of f.drones) if (inView(d.x, d.y, 20)) drawDisc(ctx, '#05080c', d.x, d.y + 4, 7);
    ctx.globalAlpha = 1;
  }

  // ─── 적 위, 대원 아래 ───

  drawMid(ctx: Ctx, state: RunState): void {
    const f = state.acts;
    const at = state.time;
    const inView: InView = (x, y, m) => this.kit.visible(x, y, m);
    if (f) {
      const calm = visualSettings().reduceMotion;
      for (const z of f.flares) if (inView(z.x, z.y, z.radius)) drawFlare(ctx, z, calm ? 0 : at);
      for (const l of f.lines) if (inView(l.x, l.y, l.half)) drawHoldLine(ctx, l, at);
      for (const b of f.late) if (inView(b.x, b.y, b.spec.radius)) drawLateGround(ctx, b, at);
      for (const m of f.charges) if (inView(m.x, m.y, 30)) drawCharge(ctx, m, at);
    }
    for (const fan of this.fans) drawFan(ctx, fan);
    if (f) {
      for (const b of f.crates) if (inView(b.x, b.y, 30)) drawCrate(ctx, state, b, at);
      for (const t of f.turrets) if (inView(t.x, t.y, 40)) drawTurret(ctx, state, t, at);
    }
    ctx.lineCap = 'butt';
    for (const t of this.tracers) {
      const k = t.life / t.max;
      // 탄이 지나가는 짧은 토막: 머리가 표적에 닿으며 사라진다
      const [a, b] = [Math.max(0, 1 - k - 0.35), Math.min(1, 1 - k + 0.45)];
      const [dx, dy] = [t.x1 - t.x0, t.y1 - t.y0];
      ctx.beginPath();
      ctx.moveTo(t.x0 + dx * a, t.y0 + dy * a);
      ctx.lineTo(t.x0 + dx * b, t.y0 + dy * b);
      ctx.strokeStyle = `rgba(${t.rgb}, 0.5)`;
      ctx.lineWidth = t.width * 2.5;
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = t.width;
      ctx.stroke();
    }
    for (const l of this.lobs) {
      // 포탄: 높이 솟았다 떨어지는 굵은 알과 뒤따르는 연기 점
      const k = 1 - l.life / l.max;
      for (let j = 3; j >= 0; j--) {
        const q = Math.max(0, k - j * 0.07);
        const x = l.x0 + (l.x1 - l.x0) * q;
        const y = l.y0 + (l.y1 - l.y0) * q - Math.sin(q * Math.PI) * 70;
        if (j > 0) {
          ctx.fillStyle = `rgba(176, 170, 158, ${(0.5 - j * 0.12).toFixed(2)})`;
          ctx.fillRect(snapPx(x) - PX, snapPx(y) - PX, PX * 2, PX * 2);
        } else {
          ctx.fillStyle = INK;
          ctx.fillRect(snapPx(x) - PX * 2, snapPx(y) - PX * 2, PX * 4, PX * 4);
          ctx.fillStyle = '#e9d6ff';
          ctx.fillRect(snapPx(x) - PX, snapPx(y) - PX, PX * 2, PX * 2);
        }
      }
    }
  }

  // ─── 대원 위 ───

  drawOver(ctx: Ctx, state: RunState, at: number, inView: InView): void {
    const calm = visualSettings().reduceMotion;
    for (const s of state.squad) {
      if (s.state !== 'active' || s.mech || !s.abilities.includes('engineer_shoulder_gun') || !inView(s.x, s.y, 30)) continue;
      drawShoulder(ctx, s, this.shoulders.get(s.index));
    }
    for (const p of this.pops) {
      const s = state.squad[p.index];
      if (!s) continue;
      const k = 1 - p.life / p.max;
      drawMagazine(ctx, s.x + s.radius + 8, s.y - s.radius - 6 - k * 10, Math.min(1, p.life * 5));
    }
    const f = state.acts;
    if (!f) return;
    for (const d of f.drones) {
      const owner = state.squad[d.owner];
      if (!owner || !inView(d.x, d.y, 60)) continue;
      this.drawDrone(ctx, state, d, owner, at, calm);
    }
    for (const b of f.late) if (b.look && b.look !== 'line' && inView(b.x, b.y, 420)) drawLateSky(ctx, state, b);
  }

  private drawDrone(ctx: Ctx, state: RunState, d: MedicDrone, owner: Soldier, at: number, calm: boolean): void {
    // 급강하: 표적에 가까워질수록 땅으로 내려온다
    const fall = d.mode === 'dive' && d.dive ? Math.min(1, Math.hypot(d.dive.x - d.x, d.dive.y - d.y) / 160) : 1;
    const bob = calm || d.mode === 'dive' ? 0 : Math.round(Math.sin(at * 5 + d.slot * 2) * 1.5);
    const alt = (d.mode === 'spin' ? 22 : DRONE_ALT) * fall + bob;
    const [x, y] = [d.x, d.y - alt];
    const last = this.trail.get(d);
    this.trail.set(d, { x, y, alt });
    if (d.mode === 'spin') {
      // 과부하: 의무병 둘레의 궤도와 드론 뒤로 끌리는 밝은 호
      const a = Math.atan2(d.y - owner.y, d.x - owner.x);
      const r = Math.hypot(d.x - owner.x, d.y - owner.y);
      ctx.lineCap = 'butt';
      for (const [w, color, back] of [[5, `rgba(${SUPPORT_RGB}, 0.45)`, 1.5], [2, 'rgba(255, 255, 255, 0.9)', 0.8]] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.ellipse(owner.x, owner.y - alt, r, r, 0, a - back, a);
        ctx.stroke();
      }
    } else if (d.mode === 'dive' && last && !calm) {
      const [dx, dy] = [x - last.x, y - last.y];
      const len = Math.hypot(dx, dy);
      if (len > 0.5 && len < 80) {
        ctx.strokeStyle = `rgba(${SUPPORT_RGB}, 0.6)`;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(x - (dx / len) * 34, y - (dy / len) * 34);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    if (d.mode === 'care' && d.beamLeft > 0) {
      // 치료 줄기: 드론에서 대원에게 내려오는 초록 기둥과 타고 내려가는 십자
      const o = state.squad[d.errands[0]?.ally ?? -1] ?? { x: d.x, y: d.y };
      const k = 1 - d.beamLeft / state.balance.acts.drone.care;
      ctx.fillStyle = 'rgba(108, 240, 138, 0.28)';
      ctx.fillRect(snapPx(o.x) - PX * 4, snapPx(y), PX * 8, snapPx(o.y - y));
      ctx.fillStyle = 'rgba(216, 255, 224, 0.75)';
      ctx.fillRect(snapPx(o.x) - PX, snapPx(y), PX * 2, snapPx(o.y - y));
      const cy = y + (o.y - 8 - y) * k;
      ctx.fillStyle = INK;
      ctx.fillRect(snapPx(o.x) - PX * 4, snapPx(cy) - PX * 2, PX * 8, PX * 4);
      ctx.fillRect(snapPx(o.x) - PX * 2, snapPx(cy) - PX * 4, PX * 4, PX * 8);
      ctx.fillStyle = HEAL;
      ctx.fillRect(snapPx(o.x) - PX * 3, snapPx(cy) - PX, PX * 6, PX * 2);
      ctx.fillRect(snapPx(o.x) - PX, snapPx(cy) - PX * 3, PX * 2, PX * 6);
    }
    // 무리의 머리 사이에서 도드라지게 하는 받침. 대원 위에 떠 있을 때는 몸을 가리므로 깔지 않는다
    if (!overSquad(state, x, y)) drawBeacon(ctx, x, y, d.slot > 0 ? 'fight' : 'medic', at, calm);
    // 몸: 0번은 초록 십자(의무), 나머지는 빨간 눈(전투)
    const fold = Math.floor(at * 20 + d.slot) % 2 === 1;
    const fight = d.slot > 0;
    const hot = d.mode === 'care' && d.beamLeft > 0;
    const key = `drone${fold ? 1 : 0}${fight ? 'f' : hot ? 'h' : 'm'}`;
    put(ctx, sprite(key, fold ? DRONE_FOLD : DRONE, fight ? { g: '#ff5a5a', w: '#d5deea' } : hot ? { l: '#d8ffe0', w: '#d8ffe0' } : undefined), x, y);
    if (d.shotAge < 0.06) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(snapPx(x) - PX, snapPx(y) + PX * 4, PX * 2, PX * 2);
      ctx.fillStyle = '#7fd4ff';
      ctx.fillRect(snapPx(x) - PX * 2, snapPx(y) + PX * 6, PX * 4, PX);
    }
  }

  counts() {
    return { tracers: this.tracers.length, lobs: this.lobs.length, fans: this.fans.length, pops: this.pops.length };
  }
}

/** 드론의 받침(54×34)이 대원의 몸에 걸치는가 */
function overSquad(state: RunState, x: number, y: number): boolean {
  for (const s of state.squad) if (Math.abs(s.x - x) < 27 + s.radius && Math.abs(s.y - y) < 17 + s.radius) return true;
  return false;
}

// ─── 기술병: 포탑 ───

function drawTurret(ctx: Ctx, state: RunState, t: Turret, at: number): void {
  const heavy = t.kind === 'heavy';
  const dim = blinkOff(t.left, at);
  drawBeacon(ctx, t.x, t.y, heavy ? 'heavy' : 'turret', at, visualSettings().reduceMotion);
  if (dim) ctx.globalAlpha = 0.45;
  // 반동: 쏜 직후 포신이 뒤로 물러났다 돌아온다
  const kick = t.shotAge < 0.12 ? Math.round((1 - t.shotAge / 0.12) * (heavy ? 3 : 2)) : 0;
  const hy = t.y - (heavy ? 20 : 16);
  if (heavy) put(ctx, sprite('heavyBase', HEAVY_BASE), t.x, t.y - 4);
  else if (t.walk) put(ctx, sprite(t.walk.moving && Math.floor(at * 9) % 2 === 1 ? 'legsB' : 'legsA', t.walk.moving && Math.floor(at * 9) % 2 === 1 ? LEGS_B : LEGS_A), t.x, t.y - 2 - (t.walk.moving ? Math.floor(at * 9) % 2 : 0) * PX);
  else put(ctx, sprite('tripod', TRIPOD), t.x, t.y - 4);
  const up = Math.sin(t.angle) < 0;
  // 포신이 위(먼 쪽)를 보면 머리보다 먼저 그린다
  const gun = (): void => {
    if (heavy) {
      barrel(ctx, t.x, hy, t.angle, 3 - kick, 12 - kick, PX * 2, '#8f9bab');
      barrel(ctx, t.x, hy, t.angle, 11 - kick, 13 - kick, PX * 3, '#d5deea');
    } else {
      barrel(ctx, t.x, hy, t.angle, 3 - kick, 9 - kick, PX, '#d5deea');
      if (state.squad[t.owner]?.abilities.includes('engineer_turret_rocket')) {
        // 포탑 로켓: 머리 옆의 작은 발사관
        const [sx, sy] = [-Math.sin(t.angle) * 8, Math.cos(t.angle) * 8];
        barrel(ctx, t.x + sx, hy + sy, t.angle, -1, 4, PX * 2, t.rocketLeft < 0.4 ? '#ffffff' : ROCKET);
      }
    }
  };
  if (up) gun();
  put(ctx, sprite(heavy ? 'heavyHead' : 'head', heavy ? HEAVY_HEAD : HEAD), t.x, hy);
  if (!up) gun();
  if (t.shotAge < 0.05) {
    // 총구 불꽃
    const len = (heavy ? 15 : 11) * PX;
    const [mx, my] = [t.x + Math.cos(t.angle) * len, hy + Math.sin(t.angle) * len];
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(snapPx(mx) - PX * (heavy ? 3 : 2), snapPx(my) - PX * (heavy ? 3 : 2), PX * (heavy ? 6 : 4), PX * (heavy ? 6 : 4));
    ctx.fillStyle = '#ffe7b0';
    ctx.fillRect(snapPx(mx + Math.cos(t.angle) * 6) - PX, snapPx(my + Math.sin(t.angle) * 6) - PX, PX * 2, PX * 2);
  }
  ctx.globalAlpha = 1;
  // 남은 시간: 발밑의 짧은 보라 띠
  const w = heavy ? 30 : 24;
  const k = Math.max(0, Math.min(1, t.left / t.total));
  ctx.fillStyle = INK;
  ctx.fillRect(snapPx(t.x - w / 2) - PX, snapPx(t.y + 10) - PX, w + PX * 2, PX * 3);
  ctx.fillStyle = dim ? '#ffffff' : ENGINEER;
  ctx.fillRect(snapPx(t.x - w / 2), snapPx(t.y + 10), snapPx(w * k), PX);
}

/** 어깨 포탑이 얹힌 자리: 보는 쪽의 반대 어깨 */
function shoulderAt(s: Pick<Soldier, 'x' | 'y' | 'radius' | 'faceX'>): [number, number] {
  return [s.x + (s.faceX >= 0 ? -1 : 1) * s.radius * 0.6, s.y - s.radius - 3];
}

function drawShoulder(ctx: Ctx, s: Soldier, aim: { angle: number; age: number } | undefined): void {
  const [x, y] = shoulderAt(s);
  const a = aim && aim.age < 1.2 ? aim.angle : Math.atan2(s.faceY, s.faceX);
  const kick = aim && aim.age < 0.08 ? 1 : 0;
  barrel(ctx, x, y - PX, a, 1 - kick, 4 - kick, PX, aim && aim.age < 0.05 ? '#ffffff' : '#d5deea');
  put(ctx, sprite('shoulder', SHOULDER), x, y);
}

// ─── 기술병: 폭약, 지뢰, 상자 ───

function drawCharge(ctx: Ctx, m: Charge, at: number): void {
  const armed = m.arm <= 0;
  // 켜진 뒤로는 저마다 다른 박자로 등이 깜박인다
  const lit = armed && Math.floor(at * 3 + m.id * 0.37) % 2 === 0;
  if (m.kind === 'mine') {
    put(ctx, sprite(lit ? 'mineOn' : 'mineOff', MINE, lit ? { p: '#ffffff' } : { p: '#7a55a0' }), m.x, m.y);
    // 밟히는 자리: 켜진 지뢰 둘레의 옅은 네 점
    if (armed) {
      ctx.fillStyle = `rgba(${ENGINEER_RGB}, 0.55)`;
      for (const [dx, dy] of [[-9, 0], [9, 0], [0, -9], [0, 9]] as const) ctx.fillRect(snapPx(m.x + dx), snapPx(m.y + dy), PX, PX);
    }
    return;
  }
  const [ca, sa] = [Math.cos(m.angle), Math.sin(m.angle)];
  // 터지는 쪽을 알리는 짧은 점선 둘
  ctx.fillStyle = armed ? `rgba(${ENGINEER_RGB}, 0.7)` : `rgba(${ENGINEER_RGB}, 0.3)`;
  for (const side of [-0.75, 0.75]) for (let d = 14; d <= 44; d += 10) ctx.fillRect(snapPx(m.x + Math.cos(m.angle + side) * d), snapPx(m.y + Math.sin(m.angle + side) * d), PX, PX);
  // 몸: 터지는 쪽으로 휜 납작한 판과 두 다리
  for (const [pad, fill] of [[PX, INK], [0, '#b79ad8']] as const) {
    ctx.fillStyle = fill;
    for (let j = -3; j <= 3; j++) {
      const bow = (1 - Math.abs(j) / 3) * 2;
      ctx.fillRect(snapPx(m.x - sa * j * PX + ca * bow * PX) - PX - pad, snapPx(m.y + ca * j * PX + sa * bow * PX) - PX - pad, PX * 2 + pad * 2, PX * 2 + pad * 2);
    }
  }
  ctx.fillStyle = lit ? '#ffffff' : '#5a3a86';
  ctx.fillRect(snapPx(m.x + ca * 2 * PX) - PX, snapPx(m.y + sa * 2 * PX) - PX, PX * 2, PX * 2);
}

function drawCrate(ctx: Ctx, state: RunState, b: AmmoCrate, at: number): void {
  const c = state.balance.acts.crate;
  // 닿는 범위: 성긴 점선
  ctx.fillStyle = `rgba(${ENGINEER_RGB}, 0.4)`;
  dots(ctx, b.x, b.y, c.radius, 28, 0);
  if (blinkOff(b.left, at)) ctx.globalAlpha = 0.45;
  put(ctx, sprite('crate', CRATE), b.x, b.y - 4);
  ctx.globalAlpha = 1;
  // 남은 횟수: 상자 위의 칸
  const n = c.uses;
  const x0 = snapPx(b.x - (n * PX * 2) / 2);
  ctx.fillStyle = INK;
  ctx.fillRect(x0 - PX, snapPx(b.y - 18) - PX, n * PX * 2 + PX, PX * 3);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = i < b.uses ? '#ffe7b0' : '#3b4450';
    ctx.fillRect(x0 + i * PX * 2, snapPx(b.y - 18), PX, PX);
  }
}

/** 탄약 상자 덕분에 바로 찬 탄창 */
function drawMagazine(ctx: Ctx, x: number, y: number, alpha: number): void {
  const [cx, cy] = [snapPx(x), snapPx(y)];
  ctx.globalAlpha = alpha;
  ctx.fillStyle = INK;
  ctx.fillRect(cx - PX * 3, cy - PX * 5, PX * 6, PX * 10);
  ctx.fillStyle = ENGINEER;
  ctx.fillRect(cx - PX * 2, cy - PX * 4, PX * 4, PX * 8);
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 3; i++) ctx.fillRect(cx - PX * 2, cy - PX * 3 + i * PX * 2, PX * 4, PX);
  ctx.globalAlpha = 1;
}

/** 지향성 폭약이 터지는 부채꼴: 흰 심에서 보라 테로 식으며 앞으로 밀려 나간다 */
function drawFan(ctx: Ctx, f: Fan): void {
  const k = 1 - f.life / f.max;
  const reach = f.reach * (0.45 + 0.55 * Math.min(1, k * 2.5));
  for (const [color, len, half, alpha] of [[ENGINEER, 1, 1, 0.5], ['#ffe7b0', 0.8, 0.8, 0.7], ['#ffffff', 0.55, 0.5, 0.9]] as const) {
    ctx.globalAlpha = alpha * (1 - k);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(f.x, f.y);
    ctx.arc(f.x, f.y, reach * len, f.angle - f.half * half, f.angle + f.half * half);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ─── 보병: 저지선 ───

/** 처음 0.25초 동안 가운데에서 양 끝으로 그어진다 */
const holdHalf = (l: HoldLine): number => l.half * Math.min(1, (l.total - l.left) / 0.25);

/** 넘어오면 맞는 띠: 적 아래에 까는 옅은 면 */
function drawHoldBand(ctx: Ctx, state: RunState, l: HoldLine, at: number): void {
  if (blinkOff(l.left, at, 1)) return;
  const half = holdHalf(l);
  const depth = state.balance.acts.holdLine.depth;
  const [ax, ay, bx, by] = [l.x - l.ux * half, l.y - l.uy * half, l.x + l.ux * half, l.y + l.uy * half];
  // 넘어오면 맞는 띠: 선 안쪽(분대 쪽)의 옅은 면
  ctx.fillStyle = 'rgba(200, 212, 106, 0.14)';
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.lineTo(bx - l.nx * depth, by - l.ny * depth);
  ctx.lineTo(ax - l.nx * depth, ay - l.ny * depth);
  ctx.closePath();
  ctx.fill();
}

/** 저지선: 무리 위에 긋는 선과 말뚝 */
function drawHoldLine(ctx: Ctx, l: HoldLine, at: number): void {
  if (blinkOff(l.left, at, 1)) return;
  const half = holdHalf(l);
  const [ax, ay, bx, by] = [l.x - l.ux * half, l.y - l.uy * half, l.x + l.ux * half, l.y + l.uy * half];
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.strokeStyle = 'rgba(5, 8, 12, 0.7)';
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = l.rest > 0 ? '#ffffff' : INFANTRY;
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 6]);
  ctx.stroke();
  ctx.setLineDash([]);
  // 적 쪽을 가리키는 작은 쐐기들과 양 끝의 말뚝
  ctx.fillStyle = WHITE;
  for (let d = -half + 24; d <= half - 24; d += 48) {
    const [x, y] = [l.x + l.ux * d + l.nx * 8, l.y + l.uy * d + l.ny * 8];
    for (let j = -2; j <= 2; j++) ctx.fillRect(snapPx(x + l.ux * j * PX - l.nx * Math.abs(j) * PX), snapPx(y + l.uy * j * PX - l.ny * Math.abs(j) * PX), PX, PX);
  }
  for (const [x, y] of [[ax, ay], [bx, by]]) {
    ctx.fillStyle = INK;
    ctx.fillRect(snapPx(x) - PX * 2, snapPx(y) - PX * 6, PX * 4, PX * 8);
    ctx.fillStyle = INFANTRY;
    ctx.fillRect(snapPx(x) - PX, snapPx(y) - PX * 5, PX * 2, PX * 6);
  }
}

// ─── 저격병: 조명탄 ───

const flareFade = (z: FlareZone): number => Math.min(1, z.left / 0.8) * Math.min(1, (z.total - z.left) / 0.2);

/** 빛 원: 적 아래의 바닥이 환해진다 */
function drawFlareLight(ctx: Ctx, z: FlareZone, at: number): void {
  const fade = flareFade(z);
  const flick = Math.floor(at * 12) % 3;
  ctx.globalAlpha = (0.1 + flick * 0.012) * fade;
  drawDisc(ctx, '#f2ffe8', z.x, z.y, z.radius);
  ctx.globalAlpha = 0.14 * fade;
  drawDisc(ctx, '#ffffff', z.x, z.y, z.radius * 0.45);
  ctx.globalAlpha = 1;
}

/** 무리 위: 빛의 점선 테와 가운데에서 타는 조명탄 */
function drawFlare(ctx: Ctx, z: FlareZone, at: number): void {
  const fade = flareFade(z);
  const flick = Math.floor(at * 12) % 3;
  ctx.globalAlpha = 0.95 * fade;
  ctx.fillStyle = '#d6ffe0';
  dots(ctx, z.x, z.y, z.radius, Math.round(z.radius / 5), at * 0.15);
  // 가운데에서 타는 조명탄과 네 갈래 빛살
  const [x, y] = [snapPx(z.x), snapPx(z.y)];
  ctx.globalAlpha = fade;
  ctx.fillStyle = `rgba(${SNIPER_RGB}, 0.8)`;
  const ray = (6 + flick * 2) * PX;
  ctx.fillRect(x - ray, y - PX / 2, ray * 2, PX);
  ctx.fillRect(x - PX / 2, y - ray, PX, ray * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x - PX * 2, y - PX * 2, PX * 4, PX * 4);
  ctx.globalAlpha = 1;
}

// ─── 늦게 터지는 폭발 ───

const LATE_RGB: Record<NonNullable<LateBlast['look']>, string> = { top: ROCKET_RGB, shell: ENGINEER_RGB, line: ENGINEER_RGB, order: '255, 255, 255' };

/** 바닥의 예고: 조여드는 네 꺾쇠와 반경의 점선. 줄폭약은 심어 둔 폭약 그림이다 */
function drawLateGround(ctx: Ctx, b: LateBlast, at: number): void {
  const k = 1 - b.left / Math.max(1e-6, b.total);
  const r = b.spec.radius;
  if (!b.look) {
    // 확산탄의 작은 탄, 이중 탄두의 두 번째: 곧 터질 자리의 흰 점과 좁혀 드는 테
    ctx.fillStyle = 'rgba(255, 231, 176, 0.8)';
    dots(ctx, b.x, b.y, r * (1 - k * 0.6), 10, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(snapPx(b.x) - PX, snapPx(b.y) - PX, PX * 2, PX * 2);
    return;
  }
  const rgb = LATE_RGB[b.look];
  if (b.look === 'line') {
    const lit = Math.floor(at * (6 + k * 14)) % 2 === 0;
    put(ctx, sprite(lit ? 'chargeOn' : 'chargeOff', CHARGE, lit ? undefined : { w: '#7a55a0' }), b.x, b.y);
    ctx.fillStyle = `rgba(${rgb}, ${(0.35 + 0.4 * k).toFixed(2)})`;
    dots(ctx, b.x, b.y, r, 14, 0, 0.8);
    return;
  }
  ctx.fillStyle = `rgba(${rgb}, ${(0.4 + 0.5 * k).toFixed(2)})`;
  dots(ctx, b.x, b.y, r, Math.max(12, Math.round(r / 5)), at * 0.6, 0.8);
  corners(ctx, b.x, b.y, r * (1 - 0.45 * k), Math.max(PX * 4, r * 0.25), b.look === 'order' ? '#ffffff' : b.look === 'top' ? ROCKET : ENGINEER);
  if (b.look !== 'shell') {
    // 가운데 십자
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(snapPx(b.x) - PX * 3, snapPx(b.y) - PX / 2, PX * 6, PX);
    ctx.fillRect(snapPx(b.x) - PX / 2, snapPx(b.y) - PX * 3, PX, PX * 6);
  }
}

/** 머리 위에서 떨어지는 탄: 상공 강습탄은 곧게, 화력 요청은 비스듬히 */
function drawLateSky(ctx: Ctx, state: RunState, b: LateBlast): void {
  if (b.look === 'shell') return; // 중포탑의 포탄은 쏜 자리에서 포물선으로 날아온다 (lobs)
  const fallSec = b.look === 'top' ? state.balance.acts.topAttack.lock : 0.4;
  if (b.left > fallSec) return;
  const k = 1 - b.left / fallSec;
  const lean = b.look === 'order' ? 0.45 : 0;
  const h = (1 - k * k) * 420;
  const [x, y] = [b.x + h * lean, b.y - h];
  // 떨어지는 길의 연기와 불꼬리
  ctx.lineCap = 'butt';
  for (const [w, color, len] of [[9, 'rgba(176, 170, 158, 0.35)', 150], [4, b.look === 'top' ? `rgba(${ROCKET_RGB}, 0.8)` : 'rgba(255, 231, 176, 0.85)', 70], [1.5, '#ffffff', 40]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x + len * lean, y - len);
    ctx.lineTo(x, y);
    ctx.stroke();
  }
  put(ctx, sprite(b.look === 'top' ? 'bombTop' : 'bombOrder', BOMB, b.look === 'top' ? undefined : { r: '#d5deea', R: '#8f9bab' }), x, y);
}

/** 유탄(포물선으로 날아가는 탄)의 몸 */
export function drawShell(ctx: Ctx, x: number, y: number): void {
  put(ctx, sprite('shell', SHELL), x, y);
}

let active: KitFx | null = null;

/** 지금 그리는 전장의 설치물 효과 (CombatFx 가 프레임마다 알린다) */
export function setActiveKitFx(fx: KitFx | null): void {
  active = fx;
}

/** 적 아래. abilityFxView 가 불길과 같은 층에서 부른다 */
export function drawKitUnder(ctx: Ctx, state: RunState, at: number, inView: InView): void {
  active?.drawUnder(ctx, state, at, inView);
}

/** 대원 위. abilityFxView 가 연막과 같은 층에서 부른다 */
export function drawKitOver(ctx: Ctx, state: RunState, at: number, inView: InView): void {
  active?.drawOver(ctx, state, at, inView);
}
