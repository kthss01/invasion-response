// 수송기 연출 (분대 설계 12.1): 작전 시작 이륙, 하강·착륙(먼지·램프), 탑승, 이륙·상승, 착륙 지점 연막 신호와 카운트다운.
// 표현 전용: 시뮬레이션 상태(state.dropship)와 시뮬레이션 시간만 읽는다. 결정성과 무관하다.
import { dropshipEta, dropshipWaitLeft } from '../../simulation/dropship';
import type { GameEvent, RunState } from '../../simulation/state';
import { FAN_FRAMES, PX_WORLD, RAMP, SHIP_COLORS, SHIP_H, SHIP_W, shipSheet } from './dropshipSprite';

/** 착륙 직전 하강 연출 시간(초). 이 시간 전에는 화면에 수송기가 없다 */
const DESCENT = 2.5;
/** 하강 시작 고도와 북쪽에서 날아오는 거리 (월드) */
const DESCENT_ALT = 380;
const DESCENT_RUN = 260;
/** 램프가 다 내려오는 시간(초) */
const RAMP_TIME = 0.6;
/** 작전 시작 연출: 분대를 내려 주고 떠나는 시간(초)과 위치 (분대 출발점 북쪽) */
const INTRO_TIME = 3.4;
const INTRO_OFFSET_Y = -64;
/** 상승 고도 (이 높이에서 사라진다) */
const CLIMB_ALT = 440;

const SMOKE = [110, 240, 140] as const;
const FONT = "'Pretendard', 'Malgun Gothic', system-ui, sans-serif";

export interface ShipPose {
  x: number;
  y: number;
  /** 고도 (월드, 0 = 지면) */
  alt: number;
  /** 램프 내림 정도 0~1 */
  ramp: number;
  /** 먼지 세기 0~1 */
  dust: number;
}

const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);
const easeIn = (t: number): number => t * t;
const clamp01 = (t: number): number => Math.max(0, Math.min(1, t));

/** 지금 그릴 수송기 자세. 화면에 없으면 null (순수 함수: 상태와 시뮬레이션 시간만 본다) */
export function shipPose(state: RunState): ShipPose | null {
  if (state.objective.kind === 'defend') return null; // 기지 방어전에는 수송기 연출이 없다
  const ship = state.dropship;
  const hz = Math.round(1 / state.balance.run.fixedDt);
  if (!ship) {
    // 작전 시작: 분대를 내려 준 수송기가 램프를 올리고 떠난다
    const t = state.time;
    if (t >= INTRO_TIME) return null;
    const lift = clamp01((t - RAMP_TIME) / (INTRO_TIME - RAMP_TIME));
    return {
      x: 0,
      y: INTRO_OFFSET_Y - lift * 90,
      alt: easeIn(lift) * CLIMB_ALT,
      ramp: 1 - clamp01(t / RAMP_TIME),
      dust: t < RAMP_TIME + 0.8 ? 1 - lift : 0,
    };
  }
  const base = { x: ship.x, y: ship.y - 8 };
  switch (ship.phase) {
    case 'inbound': {
      const left = (ship.arriveTick - state.tick) / hz;
      if (left > DESCENT) return null;
      const k = clamp01(left / DESCENT); // 1 → 0
      return { x: base.x, y: base.y - k * DESCENT_RUN, alt: easeOut(k) * DESCENT_ALT, ramp: 0, dust: clamp01(1 - k * 1.6) };
    }
    case 'landed': {
      const t = (state.tick - ship.arriveTick) / hz;
      return { ...base, alt: 0, ramp: clamp01(t / RAMP_TIME), dust: clamp01(1 - t / 1.2) };
    }
    case 'departing': {
      const t = (state.tick - ship.departTick) / hz;
      const lift = clamp01((t - 0.5) / Math.max(0.1, state.balance.dropship.takeoff - 0.5));
      return { x: base.x, y: base.y - lift * 120, alt: easeIn(lift) * CLIMB_ALT, ramp: 1 - clamp01(t / 0.5), dust: t < 1.6 ? 1 - lift : 0 };
    }
    default:
      return null;
  }
}

function frac(v: number): number {
  return v - Math.floor(v);
}

/** 떠오르는 짧은 글자 (탑승·이륙) */
interface FloatText {
  x: number;
  y: number;
  text: string;
  born: number;
  color: string;
}

export class DropshipView {
  private texts: FloatText[] = [];

  reset(): void {
    this.texts.length = 0;
  }

  /** 시뮬레이션 이벤트 → 떠오르는 글자 (at = 시뮬레이션 시간) */
  handleEvents(events: readonly GameEvent[], at: number): void {
    for (const ev of events) {
      if (ev.type === 'soldierBoarded') this.texts.push({ x: ev.x, y: ev.y - 18, text: ev.carried >= 0 ? '탑승 (부상자)' : '탑승', born: at, color: '#9dffb4' });
      else if (ev.type === 'dropshipTakeoff') this.texts.push({ x: ev.x, y: ev.y - 70, text: '이륙!', born: at, color: '#ffd166' });
      else if (ev.type === 'soldierLeftBehind') this.texts.push({ x: ev.x, y: ev.y - 18, text: ev.downed ? '남겨짐' : '실종', born: at, color: '#ff8a8a' });
    }
    if (this.texts.length > 16) this.texts.splice(0, this.texts.length - 16);
  }

  /** 바닥 층: 연막 신호, 먼지, 그림자 */
  drawUnder(ctx: CanvasRenderingContext2D, state: RunState, at: number): void {
    const ship = state.dropship;
    if (ship && (ship.phase === 'inbound' || ship.phase === 'landed')) this.drawSmoke(ctx, ship.x + ship.radius * 0.62, ship.y + ship.radius * 0.38, at);
    const pose = shipPose(state);
    if (!pose) return;
    if (pose.dust > 0) this.drawDust(ctx, pose, at);
    const sh = shipSheet();
    if (!sh) return;
    // 그림자: 지면에 붙고, 높을수록 옅고 작다
    const k = pose.alt / CLIMB_ALT;
    const w = SHIP_W * PX_WORLD * (1 - k * 0.35);
    const h = SHIP_H * PX_WORLD * (1 - k * 0.35);
    ctx.save();
    ctx.globalAlpha = 0.35 * (1 - k * 0.7);
    ctx.drawImage(sh.shadow, pose.x - w / 2 + 10, pose.y - h / 2 + 12, w, h);
    ctx.restore();
  }

  /** 위 층: 수송기 본체·램프, 카운트다운 표지, 떠오르는 글자 */
  drawOver(ctx: CanvasRenderingContext2D, state: RunState, at: number): void {
    const pose = shipPose(state);
    if (pose) this.drawShip(ctx, pose, at);
    this.drawCountdown(ctx, state);
    this.drawTexts(ctx, at);
  }

  private drawShip(ctx: CanvasRenderingContext2D, p: ShipPose, at: number): void {
    const sh = shipSheet();
    if (!sh) return;
    const scale = PX_WORLD * (1 + p.alt / 900);
    const w = SHIP_W * scale;
    const h = SHIP_H * scale;
    const left = p.x - w / 2;
    const top = p.y - p.alt * 0.55 - h / 2;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (p.ramp > 0) {
      // 램프: 꼬리 아래로 내려오는 발판 (줄무늬 미끄럼 방지판)
      const rx = left + RAMP.x * scale;
      const ry = top + RAMP.y * scale;
      const rw = RAMP.w * scale;
      const rh = 16 * scale * p.ramp;
      ctx.fillStyle = SHIP_COLORS.OUTLINE;
      ctx.fillRect(rx - scale, ry, rw + scale * 2, rh + scale);
      ctx.fillStyle = '#5a6168';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.fillStyle = '#787f86';
      for (let yy = ry + scale * 2; yy < ry + rh - scale; yy += scale * 3) ctx.fillRect(rx + scale, yy, rw - scale * 2, scale);
      ctx.fillStyle = SHIP_COLORS.STRIPE;
      ctx.fillRect(rx, ry + rh - scale * 2, rw, scale);
    }
    // 팬은 착륙 중 천천히, 비행 중 빠르게 돈다
    const speed = p.alt > 0 || p.dust > 0 ? 24 : 9;
    const frame = Math.floor(at * speed) % FAN_FRAMES;
    ctx.drawImage(sh.frames[frame], left, top, w, h);
    // 위치 등 깜빡임 (꼬리 흰 등)
    if (frac(at * 1.5) < 0.18) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(left + (SHIP_W / 2 - 1) * scale, top + 53 * scale, scale * 2, scale * 2);
    }
    ctx.restore();
  }

  /** 착륙 지점 연막 신호: 초록 연기가 피어오르며 바람에 흐른다 */
  private drawSmoke(ctx: CanvasRenderingContext2D, x: number, y: number, at: number): void {
    ctx.save();
    // 연막통
    ctx.fillStyle = SHIP_COLORS.OUTLINE;
    ctx.fillRect(Math.round(x) - 4, Math.round(y) - 6, 8, 10);
    ctx.fillStyle = '#4fbf6c';
    ctx.fillRect(Math.round(x) - 2, Math.round(y) - 4, 4, 6);
    const n = 12;
    for (let i = 0; i < n; i++) {
      const ph = frac(at * 0.45 + i / n);
      const wob = Math.sin(i * 1.7 + at * 1.3) * 6;
      const px = x + wob + ph * 34;
      const py = y - 6 - ph * 86;
      const r = 5 + ph * 15;
      ctx.fillStyle = `rgba(${SMOKE[0]}, ${SMOKE[1]}, ${SMOKE[2]}, ${(0.5 * (1 - ph)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** 하강·이륙 먼지: 착륙 지점 둘레로 퍼지는 흙먼지 고리 */
  private drawDust(ctx: CanvasRenderingContext2D, p: ShipPose, at: number): void {
    ctx.save();
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.sin(i * 3.1) * 0.3;
      const ph = frac(at * 1.4 + i * 0.37);
      const d = 40 + ph * 70;
      const r = 8 + ph * 12;
      ctx.fillStyle = `rgba(196, 180, 150, ${(0.42 * p.dust * (1 - ph)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x + Math.cos(a) * d, p.y + 8 + Math.sin(a) * d * 0.7, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** 착륙 지점 위 카운트다운 표지 */
  private drawCountdown(ctx: CanvasRenderingContext2D, state: RunState): void {
    const ship = state.dropship;
    if (!ship || (ship.phase !== 'inbound' && ship.phase !== 'landed')) return;
    const text =
      ship.phase === 'inbound' ? `수송기 ${Math.ceil(dropshipEta(state))}초` : `탑승! 이륙까지 ${Math.ceil(dropshipWaitLeft(state))}초`;
    const x = ship.x;
    const y = ship.y - ship.radius - 34;
    ctx.save();
    ctx.font = `bold 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tw = ctx.measureText(text).width;
    ctx.fillStyle = SHIP_COLORS.OUTLINE;
    ctx.fillRect(Math.round(x - tw / 2 - 8), Math.round(y - 12), Math.round(tw + 16), 24);
    ctx.fillStyle = ship.phase === 'landed' ? '#2f7a45' : '#3d4a39';
    ctx.fillRect(Math.round(x - tw / 2 - 6), Math.round(y - 10), Math.round(tw + 12), 20);
    ctx.fillStyle = ship.phase === 'landed' ? '#d9ffe3' : '#f6e7b8';
    ctx.fillText(text, x, y + 1);
    ctx.restore();
  }

  private drawTexts(ctx: CanvasRenderingContext2D, at: number): void {
    if (this.texts.length === 0) return;
    this.texts = this.texts.filter((t) => at - t.born < 1.2 && at >= t.born);
    ctx.save();
    ctx.font = `bold 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of this.texts) {
      const k = (at - t.born) / 1.2;
      ctx.globalAlpha = 1 - k * k;
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.8)';
      ctx.strokeText(t.text, t.x, t.y - k * 26);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y - k * 26);
    }
    ctx.restore();
  }
}
