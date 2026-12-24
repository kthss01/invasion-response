// 수송기 연출 (분대 설계 12.1): 작전 시작 이륙, 접근·엄호 사격(결정 99, coverFireView.ts), 하강·착륙(먼지·램프), 탑승, 이륙·상승, 착륙 지점 연막 신호와 카운트다운.
// 표현 전용: 시뮬레이션 상태(state.dropship)와 시뮬레이션 시간만 읽는다. 결정성과 무관하다.
import { COVER_FIRE } from '../../content/coverFire';
import { dropshipEta, dropshipWaitLeft } from '../../simulation/dropship';
import type { GameEvent, RunState } from '../../simulation/state';
import { visualSettings } from '../visualSettings';
import { CoverFireView } from './coverFireView';
import { FAN_FRAMES, PX_WORLD, RAMP, SHIP_COLORS, SHIP_H, SHIP_W, shipSheet } from './dropshipSprite';

/** 착륙 직전 하강 연출 시간(초). 그 전에는 엄호 사격을 하며 착륙 지점 위쪽에 떠 있는다 */
const DESCENT = 2.5;
/** 떠 있는 고도와 착륙 지점에서 떨어진 거리 (월드): 분대가 오는 쪽의 반대편 위. 분대가 착륙 지점에 있어도 화면 안에 보이고, 구역과 카운트다운을 가리지 않는다 */
const DESCENT_ALT = 230;
const DESCENT_RUN = 60;
const HOVER_SIDE = 215;
/** 화면 밖에서 날아 들어오는 시간(초)과 거리, 떠 있는 동안 좌우로 흔들리는 폭 */
const ENTER_TIME = 1.4;
const ENTER_RUN = 760;
const HOVER_SWAY = 12;
/** 기관포 자리: 동체 양옆 (스프라이트 픽셀, 가운데 기준) */
const GUN_X = 11;
const GUN_Y = -8;
const GUN_LEN = 9;
/** 떠 있는 수송기가 분대를 가릴 때의 불투명도 */
const OVER_SQUAD_ALPHA = 0.4;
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

/** 지금 그릴 수송기 자세. 화면에 없으면 null (순수 함수: 상태와 시뮬레이션 시간만 본다). calm = 움직임 줄이기: 떠 있는 동안 흔들지 않는다 */
export function shipPose(state: RunState, calm = false): ShipPose | null {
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
      if (left > COVER_FIRE.lead) return null;
      const side = ship.cover?.side ?? 1;
      if (left > DESCENT) {
        // 엄호 사격: 북쪽에서 날아 들어와 떠 있는다. 하강이 시작될 때 흔들림이 0 이 되어 이어진다
        const enter = clamp01((left - (COVER_FIRE.lead - ENTER_TIME)) / ENTER_TIME);
        const sway = calm ? 0 : Math.sin((left - DESCENT) * 1.1) * HOVER_SWAY;
        return { x: base.x + side * HOVER_SIDE + sway, y: base.y - DESCENT_RUN - easeIn(enter) * ENTER_RUN, alt: DESCENT_ALT, ramp: 0, dust: 0 };
      }
      const k = clamp01(left / DESCENT); // 1 → 0
      return { x: base.x + side * k * HOVER_SIDE, y: base.y - k * DESCENT_RUN, alt: easeOut(k) * DESCENT_ALT, ramp: 0, dust: clamp01(1 - k * 1.6) };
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

/** 그림 배율과 본체 가운데의 화면상 월드 좌표 */
function shipFrame(p: ShipPose): { scale: number; cy: number } {
  return { scale: PX_WORLD * (1 + p.alt / 900), cy: p.y - p.alt * 0.55 };
}

/** 기관포 자리 (gun 0 왼쪽·1 오른쪽) */
export function gunMount(p: ShipPose, gun: 0 | 1): { x: number; y: number } {
  const { scale, cy } = shipFrame(p);
  return { x: p.x + (gun === 0 ? -GUN_X : GUN_X) * scale, y: cy + GUN_Y * scale };
}

/** 총구: 기관포 자리에서 겨누는 쪽으로 총열 길이만큼 */
function muzzleAt(p: ShipPose, gun: 0 | 1, tx: number, ty: number): { x: number; y: number } {
  const m = gunMount(p, gun);
  const len = GUN_LEN * shipFrame(p).scale;
  const d = Math.hypot(tx - m.x, ty - m.y) || 1;
  return { x: m.x + ((tx - m.x) / d) * len, y: m.y + ((ty - m.y) / d) * len };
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
  /** 엄호 사격 (결정 99) */
  readonly cover = new CoverFireView();

  reset(): void {
    this.cover.reset();
    this.texts.length = 0;
  }

  /** 시뮬레이션 이벤트 → 떠오르는 글자와 엄호 사격 (at = 시뮬레이션 시간) */
  handleEvents(events: readonly GameEvent[], state: RunState, at: number): void {
    let pose: ShipPose | null | undefined;
    for (const ev of events) {
      if (ev.type === 'coverShot') {
        if (pose === undefined) pose = shipPose(state, visualSettings().reduceMotion);
        if (pose) this.cover.note(ev, muzzleAt(pose, ev.gun, ev.x, ev.y), pose, at);
      } else if (ev.type === 'soldierBoarded') this.texts.push({ x: ev.x, y: ev.y - 18, text: ev.carried >= 0 ? '탑승 (부상자)' : '탑승', born: at, color: '#9dffb4' });
      else if (ev.type === 'dropshipTakeoff') this.texts.push({ x: ev.x, y: ev.y - 70, text: '이륙!', born: at, color: '#ffd166' });
      else if (ev.type === 'soldierLeftBehind') this.texts.push({ x: ev.x, y: ev.y - 18, text: ev.downed ? '남겨짐' : '실종', born: at, color: '#ff8a8a' });
    }
    if (this.texts.length > 16) this.texts.splice(0, this.texts.length - 16);
  }

  /** 바닥 층: 연막 신호, 먼지, 그림자 */
  drawUnder(ctx: CanvasRenderingContext2D, state: RunState, at: number): void {
    const ship = state.dropship;
    if (ship && (ship.phase === 'inbound' || ship.phase === 'landed')) this.drawSmoke(ctx, ship.x + ship.radius * 0.62, ship.y + ship.radius * 0.38, at);
    this.cover.prune(at);
    this.cover.drawUnder(ctx, at);
    const pose = shipPose(state, visualSettings().reduceMotion);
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
    const pose = shipPose(state, visualSettings().reduceMotion);
    this.drawZoneEdge(ctx, state);
    if (pose) {
      ctx.save();
      if (pose.alt > 0 && state.dropship?.phase === 'inbound' && this.coversSquad(state, pose)) ctx.globalAlpha = OVER_SQUAD_ALPHA;
      this.drawGuns(ctx, pose);
      this.drawShip(ctx, pose, at);
      ctx.restore();
    }
    this.cover.drawOver(ctx, at);
    this.drawCountdown(ctx, state);
    this.drawTexts(ctx, at);
  }

  /** 떠 있는 수송기 그림이 분대를 가리는가 */
  private coversSquad(state: RunState, p: ShipPose): boolean {
    const { scale, cy } = shipFrame(p);
    const hw = (SHIP_W * scale) / 2 + 12;
    const hh = (SHIP_H * scale) / 2 + 12;
    return state.squad.some((s) => (s.state === 'active' || s.state === 'downed') && Math.abs(s.x - p.x) < hw && Math.abs(s.y - cy) < hh);
  }

  /** 탑승 구역 테두리를 적 위에도 옅게 그린다: 무리에 덮여도 갈 곳이 보인다 */
  private drawZoneEdge(ctx: CanvasRenderingContext2D, state: RunState): void {
    const ship = state.dropship;
    if (!ship?.cover || (ship.phase !== 'inbound' && ship.phase !== 'landed')) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(110, 240, 140, 0.6)';
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.arc(ship.x, ship.y, ship.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  /** 기관포 총열: 마지막으로 쏜 쪽을 겨눈다 */
  private drawGuns(ctx: CanvasRenderingContext2D, p: ShipPose): void {
    const { scale } = shipFrame(p);
    for (const gun of [0, 1] as const) {
      const aim = this.cover.aim(gun);
      if (!aim) continue;
      const a = gunMount(p, gun);
      const b = muzzleAt(p, gun, aim.x, aim.y);
      for (const [color, w] of [[SHIP_COLORS.OUTLINE, 5], ['#7d868d', 2.5]] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = w * scale * 0.6;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
  }

  private drawShip(ctx: CanvasRenderingContext2D, p: ShipPose, at: number): void {
    const sh = shipSheet();
    if (!sh) return;
    const { scale, cy } = shipFrame(p);
    const w = SHIP_W * scale;
    const h = SHIP_H * scale;
    const left = p.x - w / 2;
    const top = cy - h / 2;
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
