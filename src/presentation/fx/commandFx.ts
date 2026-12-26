// 지휘 명령과 지휘 승계의 전장 효과 (18 문서 4절) [잠정]. shift/shiftFx.ts 가 부른다.
// 명령의 뜻은 흰 겹갈매기(계급장 모양)다: 장교가 손을 들면 갈매기가 대원에게 날아가 붙고, 걸려 있는 동안 발밑에 남는다.
// 지휘 대행은 한 줄짜리 갈매기다. 상태와 이벤트를 읽기만 하고, 그라데이션·filter·shadowBlur 를 쓰지 않는다.
import { COMMAND, findCommandOrder, type CommandOrderId } from '../../content/commandOrders';
import { CLASS_COLORS, PIXEL } from '../../content/visuals';
import type { CommandRun } from '../../simulation/commandOrder';
import type { GameEvent, RunState, Soldier } from '../../simulation/state';
import { visualSettings } from '../visualSettings';
import { drawLabel } from './bake';
import type { Callouts } from './callout';
import type { FxKit } from './kit';

const PX = PIXEL.wuPerPx;
const TAU = Math.PI * 2;
const snap = (v: number): number => Math.round(v / PX) * PX;
type Ctx = CanvasRenderingContext2D;

/** 연출 길이(초) [잠정] */
const CALL_SEC = 0.9;
const FLY_SEC = 0.3;
const LAND_SEC = 0.22;
const POP_SEC = 0.8;
const MAG_SEC = 0.9;
const MOVE_SEC = 0.35;
const BLOCK_SEC = 0.25;
const SHATTER_SEC = 0.7;
const WHITE = '#ffffff';
const GREY = '#9aa3ae';
const PSI = '#a88bff';

const chevs = new Map<string, HTMLCanvasElement>();

/** 겹갈매기를 검은 테와 함께 굽는다. down 이면 아래를 가리킨다(표적 위) */
function chevCanvas(rows: number, half: number, color: string, down: boolean): HTMLCanvasElement {
  const key = `${rows}|${half}|${color}|${down ? 1 : 0}`;
  let c = chevs.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = half * 2 + 3;
  c.height = (rows - 1) * 3 + half + 4;
  const x = c.getContext('2d')!;
  for (const [pad, fill] of [[1, '#05080c'], [0, color]] as const) {
    x.fillStyle = fill;
    for (let j = 0; j < rows; j++) for (let i = -half; i <= half; i++) x.fillRect(1 + half + i - pad, 1 + j * 3 + (down ? half - Math.abs(i) : Math.abs(i)) - pad, 1 + pad * 2, 2 + pad * 2);
  }
  chevs.set(key, c);
  return c;
}

/** 갈매기를 (x, y) 가운데에 그린다. rows = 줄 수(지휘 대행은 1), half = 반폭(아트 픽셀) */
export function drawChevrons(ctx: Ctx, x: number, y: number, rows: number, half: number, color: string = WHITE, down = false, unit: number = PX): void {
  const c = chevCanvas(rows, half, color, down);
  ctx.drawImage(c, snap(x - (c.width * unit) / 2), snap(y - (c.height * unit) / 2), c.width * unit, c.height * unit);
}

/** 부서진 갈매기: 두 쪽이 gap 만큼 벌어진다 */
function drawBroken(ctx: Ctx, x: number, y: number, rows: number, half: number, color: string, gap: number, drop = 0): void {
  const c = chevCanvas(rows, half, color, false);
  const [w, h] = [c.width * PX, c.height * PX];
  const mid = Math.floor(c.width / 2);
  ctx.drawImage(c, 0, 0, mid, c.height, snap(x - w / 2 - gap), snap(y - h / 2 + drop), mid * PX, h);
  ctx.drawImage(c, mid, 0, c.width - mid, c.height, snap(x - w / 2 + gap) + mid * PX, snap(y - h / 2 - drop * 0.5), (c.width - mid) * PX, h);
}

const easeOut = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 2;
const headOf = (s: Soldier): number => s.y - s.radius - (s.mech && !s.mech.lost ? 30 : 16);
const feetOf = (s: Soldier): number => s.y + s.radius * 0.7;

interface Fly { x: number; y: number; to: number; delay: number; /** 날아가는 시간. life 는 여기에 붙은 뒤의 LAND_SEC 를 더한 남은 시간이다 */ fly: number; life: number; rows: number }
interface Pop { x: number; y: number; life: number; kind: 'held' | 'none' }
interface Block { x: number; y: number; fx: number; fy: number; life: number }

export class CommandFx {
  /** 명령을 내린 순간: 손을 든 장교와 머리 위의 큰 갈매기 */
  private call: { index: number; life: number } | null = null;
  private flies: Fly[] = [];
  private pops: Pop[] = [];
  private blocks: Block[] = [];
  private mags = 0;
  private moved: { x: number; y: number; life: number } | null = null;
  /** 지휘관이 쓰러진 자리와 갈매기가 부서지는 남은 시간 */
  private vacancy: { index: number; shatter: number; rows: number } | null = null;
  private leader = -1;
  private state: RunState | null = null;

  constructor(
    private readonly kit: FxKit,
    private readonly callouts: Callouts,
  ) {}

  reset(): void {
    this.call = this.moved = this.vacancy = this.state = null;
    this.flies.length = this.pops.length = this.blocks.length = 0;
    this.mags = 0;
    this.leader = -1;
  }

  /** 검증용: 지금 떠 있는 연출 수 */
  counts() {
    return { orderCall: this.call ? 1 : 0, orderFlies: this.flies.length, orderPops: this.pops.length, orderBlocks: this.blocks.length, vacancy: this.vacancy ? 1 : 0 };
  }

  handle(ev: GameEvent): void {
    const kit = this.kit;
    const calm = visualSettings().reduceMotion;
    const squad = this.state?.squad ?? [];
    switch (ev.type) {
      case 'commandOrder': {
        this.call = { index: ev.index, life: CALL_SEC };
        this.flies.length = 0;
        let n = 0;
        for (const s of squad) if (s.state === 'active' && s.index !== ev.index) this.flies.push({ x: ev.x, y: ev.y - 34, to: s.index, delay: 0.14 + 0.05 * n++, fly: FLY_SEC, life: FLY_SEC + LAND_SEC, rows: 2 });
        kit.ring(ev.x, ev.y, 80, 0.45, '255, 255, 255', 6);
        if (ev.id === 'order_fire') this.mags = MAG_SEC;
        const def = findCommandOrder(ev.id);
        if (def) this.callouts.push({ key: ev.id, rank: 3, text: def.name, color: WHITE, index: ev.index });
        break;
      }
      case 'commandHandover': {
        const rows = this.state?.command?.acting ? 1 : 2;
        const from = squad[ev.from];
        this.vacancy = null;
        if (ev.to < 0) {
          this.pops.push({ x: ev.x, y: ev.y, life: POP_SEC, kind: 'none' });
          break;
        }
        this.flies.push({ x: from?.x ?? ev.x, y: from ? headOf(from) : ev.y - 30, to: ev.to, delay: 0, fly: 0.45, life: 0.45 + LAND_SEC, rows });
        kit.ring(ev.x, ev.y, 60, 0.45, '255, 255, 255', 5);
        this.callouts.push({ key: `handover_${ev.to}_${ev.back ? 1 : 0}`, rank: 3, text: ev.back ? '분대장 복귀' : '지휘 대행', color: WHITE, index: ev.to });
        break;
      }
      case 'orderMoved':
        this.moved = { x: ev.x, y: ev.y, life: MOVE_SEC };
        kit.ring(ev.tx, ev.ty, 46, 0.3, '255, 255, 255', 4);
        break;
      case 'orderHeld':
        this.pops.push({ x: ev.x, y: ev.y, life: POP_SEC, kind: 'held' });
        kit.ring(ev.x, ev.y, 54, 0.35, '255, 255, 255', 7);
        if (!calm) kit.burst(ev.x, ev.y, { n: 10, colors: [WHITE, '#cfe0ee'], speed: [120, 300], life: [0.2, 0.4], streak: 1 });
        break;
      case 'orderBlocked': {
        this.blocks.push({ x: ev.x, y: ev.y, fx: ev.fromX, fy: ev.fromY, life: BLOCK_SEC });
        if (calm) break;
        const a = Math.atan2(ev.fromY - ev.y, ev.fromX - ev.x);
        // 강철 방패에 부딪히는 주황 불꽃 (기갑의 색)
        kit.burst(ev.x + Math.cos(a) * 30, ev.y + Math.sin(a) * 30, { n: 9, colors: [WHITE, '#ffb84a', '#c9d2da'], speed: [140, 340], life: [0.15, 0.35], angle: a, spread: 2.2, streak: 1 });
        kit.shake = Math.max(kit.shake, 0.05);
        break;
      }
      default:
        break;
    }
  }

  update(dt: number): void {
    if (this.call && (this.call.life -= dt) <= 0) this.call = null;
    if (this.moved && (this.moved.life -= dt) <= 0) this.moved = null;
    if (this.vacancy) this.vacancy.shatter = Math.max(0, this.vacancy.shatter - dt);
    this.mags = Math.max(0, this.mags - dt);
    for (const f of this.flies) if (f.delay > 0) f.delay -= dt; else f.life -= dt;
    this.flies = this.flies.filter((f) => f.life > 0);
    for (const list of [this.pops, this.blocks]) for (const it of list) it.life -= dt;
    this.pops = this.pops.filter((p) => p.life > 0);
    this.blocks = this.blocks.filter((b) => b.life > 0);
  }

  /** 지휘관이 쓰러지는 순간은 이벤트가 없어 상태에서 찾는다 */
  private watch(state: RunState, c: CommandRun): void {
    if (c.index < 0 && c.handover > 0 && !this.vacancy && this.leader >= 0) {
      const m = state.squad[this.leader];
      this.vacancy = { index: this.leader, shatter: SHATTER_SEC, rows: c.acting ? 1 : 2 };
      if (!visualSettings().reduceMotion) this.kit.burst(m.x, m.y - m.radius - 16, { n: 10, colors: [WHITE, GREY], speed: [80, 220], life: [0.3, 0.6], size: [PX * 2, PX], hop: 180 });
    }
    if (c.index >= 0 || (c.handover <= 0 && this.vacancy && this.vacancy.shatter <= 0)) this.vacancy = null;
    this.leader = c.index;
  }

  /** 적과 탄 위, 대원 아래: 발밑 갈매기와 남은 시간, 명령마다 다른 바닥 그림 */
  drawMid(ctx: Ctx, state: RunState, at: number): void {
    this.state = state;
    const c = state.command;
    if (!c) return;
    this.watch(state, c);
    ctx.lineCap = 'butt';
    const lead = c.index >= 0 ? state.squad[c.index] : undefined;
    if (c.order) {
      const k = c.total > 0 ? c.left / c.total : 0;
      ORDER_GROUND[c.order](ctx, state, c, at);
      // 남은 시간: 발밑을 도는 흰 호. 갈매기는 명령을 받았다는 표시다
      ctx.beginPath();
      for (const s of state.squad) {
        if (s.state !== 'active') continue;
        const rx = s.radius + 12;
        ctx.moveTo(s.x, feetOf(s) - rx * 0.5);
        ctx.ellipse(s.x, feetOf(s), rx, rx * 0.5, 0, -Math.PI / 2, -Math.PI / 2 + TAU * k);
      }
      ctx.strokeStyle = 'rgba(4, 8, 14, 0.6)';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 3;
      ctx.stroke();
      // 탄창·체력 띠가 발 아래에 있어, 갈매기는 발 왼쪽에 둔다
      ctx.globalAlpha = 0.75;
      for (const s of state.squad) if (s.state === 'active' && s !== lead) drawChevrons(ctx, s.x - s.radius - 16, feetOf(s), 2, 2);
      ctx.globalAlpha = 1;
    }
    // 지금 지휘하는 대원: 발 앞의 흰 갈매기 (분대장 두 줄, 지휘 대행 한 줄)
    if (lead?.state === 'active') drawChevrons(ctx, lead.x - lead.radius - 18, feetOf(lead), c.acting ? 1 : 2, 3);
  }

  /** 대원 위: 손짓, 날아가는 갈매기, 표적 표시, 버틴 순간, 지휘 공백 */
  drawTop(ctx: Ctx, state: RunState, at: number): void {
    const c = state.command;
    if (!c) return;
    const calm = visualSettings().reduceMotion;
    if (c.order === 'order_focus' && c.target?.alive) drawTargetMark(ctx, c.target, at, this.moved);
    if (c.order === 'order_cover') this.drawBlocks(ctx);
    if (c.order === 'order_link') drawLink(ctx, state, at);
    if (this.mags > 0) for (const s of state.squad) if (s.state === 'active') drawMagazine(ctx, s.x + s.radius + 8, headOf(s) + 12, MAG_SEC - this.mags);
    const call = this.call;
    const who = call ? state.squad[call.index] : undefined;
    if (call && who?.state === 'active') {
      const t = CALL_SEC - call.life;
      if (!who.mech || who.mech.lost) drawRaisedArm(ctx, who);
      ctx.globalAlpha = Math.min(1, call.life / 0.25);
      drawChevrons(ctx, who.x, headOf(who) - 10 - (calm ? 6 : easeOut(t / 0.25) * 6), 2, 5, WHITE, false, t < 0.1 && !calm ? PX * 2 : PX);
      ctx.globalAlpha = 1;
    }
    for (const f of this.flies) {
      const s = state.squad[f.to];
      if (!s || f.delay > 0) continue;
      const [tx, ty] = [s.x + s.radius * 0.6, s.y - s.radius * 0.6];
      if (f.life > LAND_SEC) {
        const k = calm ? 1 : easeOut(1 - (f.life - LAND_SEC) / f.fly);
        const [x, y] = [f.x + (tx - f.x) * k, f.y + (ty - f.y) * k - Math.sin(k * Math.PI) * 18];
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(f.x + (tx - f.x) * k * 0.6, f.y + (ty - f.y) * k * 0.6 - Math.sin(k * 0.6 * Math.PI) * 18);
        ctx.lineTo(x, y);
        ctx.stroke();
        drawChevrons(ctx, x, y, f.rows, 3);
      } else {
        // 어깨에 붙는 순간: 작은 흰 고리
        const k = 1 - f.life / LAND_SEC;
        ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - k).toFixed(2)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(tx, ty, 6 + 14 * k, 0, TAU);
        ctx.stroke();
        drawChevrons(ctx, tx, ty, f.rows, 3);
      }
    }
    for (const p of this.pops) {
      const k = 1 - p.life / POP_SEC;
      ctx.globalAlpha = Math.min(1, p.life * 4);
      if (p.kind === 'held') drawLabel(ctx, '버텼다!', p.x, p.y - 44 - (calm ? 0 : easeOut(k * 3) * 8), 15, WHITE);
      else if (p.kind === 'none') drawBroken(ctx, p.x, p.y - 30, 2, 4, GREY, 6 + 10 * k, 12 * k);
      ctx.globalAlpha = 1;
    }
    const v = this.vacancy;
    const fallen = v ? state.squad[v.index] : undefined;
    if (v && fallen && c.index < 0) {
      const [vx, vy] = [fallen.x, fallen.y - fallen.radius - 40];
      // 지휘 공백: 부서진 갈매기가 쓰러진 자리 위에 떠 있고, 이어받기까지 남은 초가 칸으로 준다
      const k = 1 - v.shatter / SHATTER_SEC;
      const blink = calm || Math.floor(at * 5) % 2 === 0;
      ctx.globalAlpha = v.shatter > 0 ? 1 : blink ? 0.9 : 0.45;
      drawBroken(ctx, vx, vy, v.rows, 6, v.shatter > 0.45 ? WHITE : GREY, 3 + 6 * easeOut(k), 4 * easeOut(k));
      ctx.globalAlpha = 1;
      const n = Math.ceil(c.handover);
      for (let i = 0; i < COMMAND.succession.delaySec; i++) {
        ctx.fillStyle = '#05080c';
        ctx.fillRect(snap(vx) - PX * 7 + i * PX * 5 - PX, snap(vy) + PX * 10 - PX, PX * 5, PX * 4);
        ctx.fillStyle = i < n ? WHITE : '#3a444c';
        ctx.fillRect(snap(vx) - PX * 7 + i * PX * 5, snap(vy) + PX * 10, PX * 3, PX * 2);
      }
    }
  }

  /** 내 뒤로: 대신 받아 낸 순간, 지켜 준 대원에게서 기갑병으로 꺾이는 흰 줄 */
  private drawBlocks(ctx: Ctx): void {
    if (this.blocks.length === 0) return;
    ctx.beginPath();
    for (const b of this.blocks) {
      ctx.moveTo(b.fx, b.fy);
      ctx.lineTo(b.x, b.y);
    }
    const a = Math.min(1, this.blocks[this.blocks.length - 1].life / BLOCK_SEC);
    ctx.strokeStyle = `rgba(4, 8, 14, ${(0.5 * a).toFixed(2)})`;
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = `rgba(255, 255, 255, ${a.toFixed(2)})`;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

// ─── 명령마다 다른 바닥 그림 ───────────

type GroundDraw = (ctx: Ctx, state: RunState, c: CommandRun, at: number) => void;

/** 돌격 앞으로: 가는 쪽으로 밀고 나가는 큰 흰 갈매기 세 줄과 대원 뒤로 끌리는 줄. 서 있으면 밀어내는 고리가 퍼진다 */
const drawCharge: GroundDraw = (ctx, state, _c, at) => {
  const { x, y } = state.player;
  const calm = visualSettings().reduceMotion;
  const m = Math.hypot(state.moveX, state.moveY);
  const [dx, dy] = m > 0.1 ? [state.moveX / m, state.moveY / m] : [0, 0];
  for (let pass = 0; pass < 2; pass++) {
    for (const ph of [0, 1 / 3, 2 / 3]) {
      const k = calm ? 0.2 + ph * 0.8 : (at * 1.3 + ph) % 1;
      ctx.beginPath();
      if (m > 0.1) {
        const d = 56 + 130 * k;
        const half = 50 + 26 * k;
        const [hx, hy] = [x + dx * d, y + dy * d];
        ctx.moveTo(hx - dx * half * 0.7 - dy * half, hy - dy * half * 0.7 + dx * half);
        ctx.lineTo(hx, hy);
        ctx.lineTo(hx - dx * half * 0.7 + dy * half, hy - dy * half * 0.7 - dx * half);
      } else ctx.arc(x, y, 60 + 110 * k, 0, TAU);
      ctx.strokeStyle = pass === 0 ? `rgba(4, 8, 14, ${(0.55 * (1 - k)).toFixed(2)})` : `rgba(255, 255, 255, ${Math.min(1, 1.5 * (1 - k)).toFixed(2)})`;
      ctx.lineWidth = (pass === 0 ? 11 : 7) - 3 * k;
      ctx.stroke();
    }
  }
  if (calm || m <= 0.1) return;
  ctx.beginPath();
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    for (const o of [-7, 0, 7]) {
      const d = 16 + ((at * 120 + s.index * 9 + o * 2) % 20);
      const [bx, by] = [s.x - dx * d - dy * o, s.y - dy * d + dx * o];
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - dx * 14, by - dy * 14);
    }
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 2;
  ctx.stroke();
};

/** 전탄 발사: 아군 탄 뒤로 굵고 짧은 흰 예광 */
const drawFire: GroundDraw = (ctx, state) => {
  ctx.beginPath();
  let any = false;
  for (const p of state.projectiles) {
    if (!p.alive || p.kind === 'rocket' || p.kind === 'grenade') continue;
    const sp = Math.hypot(p.vx, p.vy) || 1;
    any = true;
    ctx.moveTo(p.x - (p.vx / sp) * 30, p.y - (p.vy / sp) * 30);
    ctx.lineTo(p.x, p.y);
  }
  if (!any) return;
  ctx.strokeStyle = 'rgba(4, 8, 14, 0.4)';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.lineWidth = 4;
  ctx.stroke();
};

/** 표적 지시: 대원마다 표적으로 모이는 흰 사선 */
const drawFocus: GroundDraw = (ctx, state, c, at) => {
  const t = c.target;
  if (!t?.alive) return;
  ctx.beginPath();
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    const [dx, dy] = [t.x - s.x, t.y - s.y];
    const len = Math.hypot(dx, dy) || 1;
    for (let d = 20 + ((at * 200 + s.index * 13) % 40); d < len - t.radius - 6; d += 40) {
      ctx.moveTo(s.x + (dx / len) * d, s.y + (dy / len) * d);
      ctx.lineTo(s.x + (dx / len) * (d + 16), s.y + (dy / len) * (d + 16));
    }
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();
};

/** 버텨라: 발밑의 굳은 방패 테. 두껍고 끊김 없는 흰 테에 못 넷 */
const drawHold: GroundDraw = (ctx, state) => {
  ctx.beginPath();
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    const rx = s.radius + 7;
    ctx.moveTo(s.x + rx, feetOf(s));
    ctx.ellipse(s.x, feetOf(s), rx, rx * 0.5, 0, 0, TAU);
  }
  ctx.strokeStyle = 'rgba(4, 8, 14, 0.7)';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 4;
  ctx.stroke();
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    const rx = s.radius + 7;
    for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const [x, y] = [snap(s.x + ox * rx), snap(feetOf(s) + oy * rx * 0.5)];
      ctx.fillStyle = '#05080c';
      ctx.fillRect(x - PX * 2, y - PX * 2, PX * 4, PX * 4);
      ctx.fillStyle = WHITE;
      ctx.fillRect(x - PX, y - PX, PX * 2, PX * 2);
    }
  }
};

/** 내 뒤로: 기갑병 둘레를 도는 방패 판(남은 횟수만큼)과 지켜 주는 범위 */
const drawCover: GroundDraw = (ctx, state, c, at) => {
  const m = state.squad[c.index];
  if (!m || m.state !== 'active') return;
  const reach = COMMAND.cover.reach;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * TAU + (visualSettings().reduceMotion ? 0 : at * 0.2);
    ctx.fillRect(snap(m.x + Math.cos(a) * reach) - PX, snap(m.y + Math.sin(a) * reach) - PX, PX * 2, PX * 2);
  }
  const max = COMMAND.cover.blocks[c.senior ? 1 : 0];
  const r = m.radius + 30;
  const turn = visualSettings().reduceMotion ? 0 : at * 0.7;
  const span = (TAU / max) * 0.72;
  for (let pass = 0; pass < 3; pass++) {
    ctx.beginPath();
    for (let i = 0; i < c.blocks && i < max; i++) {
      const a = turn + (i / max) * TAU;
      ctx.moveTo(m.x + Math.cos(a) * r, m.y + Math.sin(a) * r);
      ctx.arc(m.x, m.y, r, a, a + span);
    }
    ctx.strokeStyle = pass === 0 ? 'rgba(4, 8, 14, 0.75)' : pass === 1 ? '#e8eef4' : '#ffb84a';
    ctx.lineWidth = pass === 0 ? 11 : pass === 1 ? 7 : 2;
    ctx.stroke();
  }
};

/** 정신 연결: 대원들의 머리를 잇는 보라 실과 마디의 마름모. 몸에 가려지지 않게 대원 위에 그린다 */
function drawLink(ctx: Ctx, state: RunState, at: number): void {
  const on = state.squad.filter((s) => s.state === 'active');
  if (on.length < 2) return;
  const sway = visualSettings().reduceMotion ? 0 : 1;
  ctx.beginPath();
  for (let i = 0; i < on.length; i++) {
    const [a, b] = [on[i], on[(i + 1) % on.length]];
    if (on.length === 2 && i === 1) break;
    const mx = (a.x + b.x) / 2;
    const o = Math.sin(at * 5 + i * 1.7) * 7 * sway;
    ctx.moveTo(a.x, headOf(a) + 4);
    ctx.quadraticCurveTo(mx - (b.y - a.y) * 0.08 + o, (headOf(a) + headOf(b)) / 2 - 6 + (b.x - a.x) * 0.08 + o, b.x, headOf(b) + 4);
  }
  ctx.strokeStyle = 'rgba(24, 10, 52, 0.75)';
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.strokeStyle = PSI;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // 마디: 대원마다 보라 마름모
  for (const s of on) {
    const [x, y] = [snap(s.x), snap(headOf(s) + 4)];
    ctx.fillStyle = '#180a34';
    ctx.fillRect(x - PX * 3, y - PX, PX * 6, PX * 2);
    ctx.fillRect(x - PX, y - PX * 3, PX * 2, PX * 6);
    ctx.fillRect(x - PX * 2, y - PX * 2, PX * 4, PX * 4);
    ctx.fillStyle = PSI;
    ctx.fillRect(x - PX * 2, y - PX, PX * 4, PX * 2);
    ctx.fillRect(x - PX, y - PX * 2, PX * 2, PX * 4);
    ctx.fillStyle = WHITE;
    ctx.fillRect(x - PX, y - PX, PX * 2, PX * 2);
  }
}

/**
 * 엄호 전진: 대원이 둘씩 번갈아 움직이고 지켜본다. 움직이는 쪽은 발 뒤로 끌리는 흰 줄 셋과 앞의 갈매기,
 * 지켜보는 쪽은 보는 쪽으로 펼친 흰 호. 0.6초마다 역할이 바뀐다
 */
const drawAdvance: GroundDraw = (ctx, state, _c, at) => {
  const calm = visualSettings().reduceMotion;
  const turn = calm ? 0 : Math.floor(at / 0.6);
  const m = Math.hypot(state.moveX, state.moveY);
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath();
    for (const s of state.squad) {
      if (s.state !== 'active') continue;
      const f = Math.hypot(s.faceX, s.faceY) || 1;
      const [fx, fy] = [s.faceX / f, s.faceY / f];
      const y = feetOf(s);
      if ((s.index + turn) % 2 === 0) {
        // 지켜보는 쪽: 보는 쪽으로 펼친 호
        const a = Math.atan2(fy, fx);
        const r = s.radius + 24;
        ctx.moveTo(s.x + Math.cos(a - 0.9) * r, y + Math.sin(a - 0.9) * r * 0.6);
        ctx.ellipse(s.x, y, r, r * 0.6, 0, a - 0.9, a + 0.9);
      } else {
        // 움직이는 쪽: 가는 쪽(서 있으면 보는 쪽)의 반대로 끌리는 줄 셋
        const [dx, dy] = m > 0.1 ? [state.moveX / m, state.moveY / m] : [fx, fy];
        const k = calm ? 0.5 : (at / 0.6) % 1;
        for (const o of [-8, 0, 8]) {
          const d = s.radius + 8 + k * 10 + Math.abs(o) * 0.4;
          ctx.moveTo(s.x - dx * d - dy * o, y - dy * d + dx * o);
          ctx.lineTo(s.x - dx * (d + 26) - dy * o, y - dy * (d + 26) + dx * o);
        }
      }
    }
    ctx.strokeStyle = pass === 0 ? 'rgba(4, 8, 14, 0.6)' : 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = pass === 0 ? 7 : 3;
    ctx.stroke();
  }
  // 움직이는 쪽 앞의 갈매기: 가는 곳을 가리킨다
  if (m <= 0.1) return;
  const [dx, dy] = [state.moveX / m, state.moveY / m];
  for (const s of state.squad) {
    if (s.state !== 'active' || (s.index + turn) % 2 === 0) continue;
    const [hx, hy] = [s.x + dx * (s.radius + 20), feetOf(s) + dy * (s.radius + 20) * 0.7];
    ctx.beginPath();
    ctx.moveTo(hx - dx * 8 - dy * 9, hy - dy * 8 + dx * 9);
    ctx.lineTo(hx, hy);
    ctx.lineTo(hx - dx * 8 + dy * 9, hy - dy * 8 - dx * 9);
    ctx.strokeStyle = 'rgba(4, 8, 14, 0.6)';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
};

/**
 * 화력 요청: 장교에게서 떨어질 자리마다 뻗는 흰 사선과, 자리 위에서 내리찍는 큰 갈매기.
 * 떨어질 자리의 꺾쇠와 내리꽂히는 탄은 kitView 가 그린다 (state.acts.late 의 look 'order')
 */
const drawBarrage: GroundDraw = (ctx, state, c, at) => {
  const m = state.squad[c.index];
  const spots = state.acts?.late.filter((b) => b.look === 'order') ?? [];
  if (spots.length === 0) return;
  const calm = visualSettings().reduceMotion;
  if (m?.state === 'active') {
    ctx.beginPath();
    for (const b of spots) {
      const [dx, dy] = [b.x - m.x, b.y - m.y];
      const len = Math.hypot(dx, dy) || 1;
      for (let d = 30 + (calm ? 0 : (at * 260) % 36); d < len - b.spec.radius; d += 36) {
        ctx.moveTo(m.x + (dx / len) * d, m.y + (dy / len) * d);
        ctx.lineTo(m.x + (dx / len) * (d + 14), m.y + (dy / len) * (d + 14));
      }
    }
    ctx.strokeStyle = 'rgba(4, 8, 14, 0.5)';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  spots.forEach((b, i) => {
    // 곧 떨어질 자리일수록 갈매기가 낮게 내려온다
    const k = 1 - b.left / Math.max(1e-6, b.total);
    drawChevrons(ctx, b.x, b.y - 30 - (1 - k) * 26 + (calm ? 0 : Math.round(Math.sin(at * 9 + i) * 1.5) * PX), 2, 5, WHITE, true);
  });
};

/**
 * 진지 구축: 방벽 셋을 잇는 흰 점선 울타리와 모서리의 못, 방벽마다 안쪽의 갈매기.
 * 방벽은 gearView 가 그린다 (state.squadFx.plates 의 look 'wall')
 */
const drawFortify: GroundDraw = (ctx, state, _c, at) => {
  const walls = (state.squadFx.plates ?? []).filter((p) => p.look === 'wall' && !p.carry && p.length === undefined);
  if (walls.length < 2) return;
  const calm = visualSettings().reduceMotion;
  const half = state.balance.gear.plate.length / 2;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
  const ends = walls.flatMap((p) => [{ x: p.x - p.ux * half, y: p.y - p.uy * half }, { x: p.x + p.ux * half, y: p.y + p.uy * half }]);
  // 이웃한 방벽의 끝과 끝을 잇는다: 끝점마다 가장 가까운 다른 방벽의 끝으로
  for (let i = 0; i < ends.length; i++) {
    let best = -1;
    let bd = Infinity;
    for (let j = 0; j < ends.length; j++) {
      if (j >> 1 === i >> 1) continue;
      const d = Math.hypot(ends[j].x - ends[i].x, ends[j].y - ends[i].y);
      if (d < bd) [best, bd] = [j, d];
    }
    if (best < i) continue; // 같은 틈을 두 번 긋지 않는다
    const [a, b] = [ends[i], ends[best]];
    for (let d = (calm ? 0 : (at * 20) % 10); d < bd; d += 10) ctx.fillRect(snap(a.x + ((b.x - a.x) / bd) * d) - PX, snap(a.y + ((b.y - a.y) / bd) * d) - PX / 2, PX * 2, PX);
  }
  for (const e of ends) {
    ctx.fillStyle = '#05080c';
    ctx.fillRect(snap(e.x) - PX * 2, snap(e.y) - PX * 2, PX * 4, PX * 4);
    ctx.fillStyle = WHITE;
    ctx.fillRect(snap(e.x) - PX, snap(e.y) - PX, PX * 2, PX * 2);
  }
  ctx.globalAlpha = 0.85;
  const { x, y } = state.player;
  for (const p of walls) {
    const d = Math.hypot(x - p.x, y - p.y) || 1;
    drawChevrons(ctx, p.x + ((x - p.x) / d) * 18, p.y + ((y - p.y) / d) * 18 + 4, 2, 3);
  }
  ctx.globalAlpha = 1;
};

const ORDER_GROUND: Record<CommandOrderId, GroundDraw> = { order_charge: drawCharge, order_fire: drawFire, order_focus: drawFocus, order_hold: drawHold, order_cover: drawCover, order_link: () => {}, order_advance: drawAdvance, order_barrage: drawBarrage, order_fortify: drawFortify };

// ─── 대원 위의 표시 ───────────

/** 표적 지시: 표적 위에서 아래를 가리키는 큰 조준 갈매기와 네 모서리 */
function drawTargetMark(ctx: Ctx, t: { x: number; y: number; radius: number }, at: number, moved: { x: number; y: number; life: number } | null): void {
  const calm = visualSettings().reduceMotion;
  if (moved) {
    // 옮겨 가는 순간: 앞 표적 자리에서 새 표적으로 흰 줄
    ctx.beginPath();
    ctx.moveTo(moved.x, moved.y);
    ctx.lineTo(t.x, t.y);
    ctx.strokeStyle = `rgba(255, 255, 255, ${(moved.life / MOVE_SEC).toFixed(2)})`;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  const d = t.radius + 8 + (moved ? (moved.life / MOVE_SEC) * 16 : 0);
  ctx.beginPath();
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.moveTo(t.x + sx * d, t.y + sy * (d - 8));
    ctx.lineTo(t.x + sx * d, t.y + sy * d);
    ctx.lineTo(t.x + sx * (d - 8), t.y + sy * d);
  }
  ctx.strokeStyle = 'rgba(4, 8, 14, 0.7)';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 3;
  ctx.stroke();
  drawChevrons(ctx, t.x, t.y - t.radius - 26 + (calm ? 0 : Math.round(Math.sin(at * 7) * 2) * PX), 2, 5, WHITE, true);
}

/** 손을 든 장교: 어깨에서 위로 뻗은 팔 */
function drawRaisedArm(ctx: Ctx, s: Soldier): void {
  const side = s.faceX >= 0 ? -1 : 1;
  const [x, y] = [snap(s.x + side * (s.radius * 0.55)), snap(s.y - s.radius * 0.5)];
  ctx.fillStyle = '#05080c';
  ctx.fillRect(x - PX * 2, y - PX * 9, PX * 4, PX * 9);
  ctx.fillStyle = CLASS_COLORS[s.classId].main;
  ctx.fillRect(x - PX, y - PX * 6, PX * 2, PX * 6);
  ctx.fillStyle = '#f0cfa8';
  ctx.fillRect(x - PX, y - PX * 8, PX * 2, PX * 2);
}

/** 전탄 발사: 아래에서 위로 차오르는 탄창 */
function drawMagazine(ctx: Ctx, x: number, y: number, t: number): void {
  const [cx, cy] = [snap(x), snap(y)];
  const rows = Math.min(5, Math.floor((t / 0.3) * 5) + 1);
  ctx.globalAlpha = Math.min(1, (MAG_SEC - t) * 4);
  ctx.fillStyle = '#05080c';
  ctx.fillRect(cx - PX * 3, cy - PX * 7, PX * 6, PX * 13);
  ctx.fillStyle = '#3a444c';
  ctx.fillRect(cx - PX * 2, cy - PX * 6, PX * 4, PX * 11);
  ctx.fillStyle = WHITE;
  for (let i = 0; i < rows; i++) ctx.fillRect(cx - PX * 2, cy + PX * 3 - i * PX * 2, PX * 4, PX);
  ctx.globalAlpha = 1;
}
