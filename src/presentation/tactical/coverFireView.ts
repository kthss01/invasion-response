// 수송기 엄호 사격 그림 (결정 99): 총구 화염, 예광탄, 땅에 튀는 먼지, 떨어지는 탄피.
// 표현 전용이고 coverShot 이벤트와 시뮬레이션 시간만 읽는다. 먼지와 떨어진 탄피는 적과 대원 아래에 깔아 분대를 가리지 않는다.
// 움직임 줄이기: 날아가는 줄 대신 옅은 선을 잠깐 긋고, 탄피와 번쩍임을 뺀다. 이펙트 강도가 낮으면 먼지와 탄피가 준다.
import { fxScale, visualSettings } from '../visualSettings';

/** 그리는 시간(초)과 상한 [잠정] */
const TRACER_LIFE = 0.16;
/** 한 발을 예광탄 몇 줄로 그리는가, 줄 사이의 시차(초)와 착탄점이 벌어지는 폭: 쏟아붓는 느낌을 낸다. 피해는 한 발 그대로다 */
const TRACERS = 3;
const TRACER_GAP = 0.022;
const TRACER_FAN = 18;
const FLASH_LIFE = 0.05;
const DUST_LIFE = 0.42;
const CASING_FALL = 0.55;
const CASING_REST = 1.6;
export const COVER_VIEW_MAX = { shots: 16, casings: 36 } as const;

interface Shot {
  gun: 0 | 1;
  /** 쏜 순간의 총구 자리와 착탄점 */
  mx: number;
  my: number;
  x: number;
  y: number;
  born: number;
  seed: number;
}

interface Casing {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  born: number;
  seed: number;
}

/** 번호로 정하는 0~1 (난수 없이 모양만 흩는다) */
function spread(seed: number, k: number): number {
  const v = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

export class CoverFireView {
  private shots: Shot[] = [];
  private casings: Casing[] = [];
  private count = 0;

  reset(): void {
    this.shots.length = 0;
    this.casings.length = 0;
    this.count = 0;
  }

  /** 검증용: 지금 그리는 수 */
  counts(): { shots: number; casings: number } {
    return { shots: this.shots.length, casings: this.casings.length };
  }

  /** 한 발. muzzle = 총구의 화면상 월드 좌표, ground = 수송기 바로 아래 땅 (탄피가 떨어지는 곳) */
  note(ev: { gun: 0 | 1; x: number; y: number }, muzzle: { x: number; y: number }, ground: { x: number; y: number }, at: number): void {
    const seed = ++this.count;
    this.shots.push({ gun: ev.gun, mx: muzzle.x, my: muzzle.y, x: ev.x, y: ev.y, born: at, seed });
    if (this.shots.length > COVER_VIEW_MAX.shots) this.shots.shift();
    if (visualSettings().reduceMotion || (fxScale() < 1 && seed % 2 === 0)) return;
    const side = ev.gun === 0 ? -1 : 1;
    this.casings.push({ x0: muzzle.x, y0: muzzle.y, x1: ground.x + side * (34 + spread(seed, 1) * 44), y1: ground.y + spread(seed, 2) * 60 - 10, born: at, seed });
    if (this.casings.length > COVER_VIEW_MAX.casings) this.casings.shift();
  }

  /** 지난 것을 지운다. 시간이 되감기면(새 런) 모두 지운다 */
  prune(at: number): void {
    if (this.shots.length) this.shots = this.shots.filter((s) => at >= s.born && at - s.born < DUST_LIFE);
    if (this.casings.length) this.casings = this.casings.filter((c) => at >= c.born && at - c.born < CASING_FALL + CASING_REST);
  }

  /** 지금 포가 겨누는 쪽 (총열 그림용). 쏘고 있지 않으면 null */
  aim(gun: 0 | 1): { x: number; y: number } | null {
    for (let i = this.shots.length - 1; i >= 0; i--) if (this.shots[i].gun === gun) return this.shots[i];
    return null;
  }

  /** 바닥 층: 착탄 먼지와 땅에 떨어진 탄피 */
  drawUnder(ctx: CanvasRenderingContext2D, at: number): void {
    if (this.shots.length === 0 && this.casings.length === 0) return;
    ctx.save();
    const puffs = Math.max(2, Math.round(4 * fxScale()));
    for (const s of this.shots) {
      const k = (at - s.born) / DUST_LIFE;
      if (k < 0 || k >= 1) continue;
      ctx.fillStyle = `rgba(204, 186, 150, ${(0.5 * (1 - k)).toFixed(3)})`;
      ctx.beginPath();
      for (let i = 0; i < puffs; i++) {
        const a = (i / puffs + spread(s.seed, i)) * Math.PI * 2;
        const d = 5 + k * (16 + spread(s.seed, i + 9) * 14);
        const x = s.x + Math.cos(a) * d;
        const y = s.y + Math.sin(a) * d * 0.6 - k * 12;
        const r = 4 + k * 7;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.fillStyle = `rgba(28, 24, 20, ${(0.45 * (1 - k)).toFixed(3)})`; // 패인 자국
      ctx.fillRect(Math.round(s.x) - 4, Math.round(s.y) - 2, 8, 4);
    }
    for (const c of this.casings) {
      const t = at - c.born - CASING_FALL;
      if (t < 0) continue;
      ctx.globalAlpha = Math.max(0, 1 - t / CASING_REST);
      ctx.fillStyle = '#c99a3c';
      ctx.fillRect(Math.round(c.x1), Math.round(c.y1), c.seed % 2 ? 6 : 2, c.seed % 2 ? 2 : 6);
    }
    ctx.restore();
  }

  /** 위 층: 떨어지는 탄피, 예광탄, 착탄 불꽃, 총구 화염 */
  drawOver(ctx: CanvasRenderingContext2D, at: number): void {
    if (this.shots.length === 0 && this.casings.length === 0) return;
    const calm = visualSettings().reduceMotion;
    ctx.save();
    ctx.fillStyle = '#e8bd5a';
    for (const c of this.casings) {
      const k = (at - c.born) / CASING_FALL;
      if (k < 0 || k >= 1) continue;
      const x = c.x0 + (c.x1 - c.x0) * k;
      const y = c.y0 + (c.y1 - c.y0) * k * k;
      const flat = Math.floor(k * 10 + c.seed) % 2 === 0;
      ctx.fillRect(Math.round(x), Math.round(y), flat ? 6 : 2, flat ? 2 : 6);
    }
    ctx.lineCap = 'round';
    for (const s of this.shots) {
      if (at - s.born >= TRACER_LIFE + TRACERS * TRACER_GAP) continue;
      for (let i = 0; i < (calm ? 1 : TRACERS); i++) this.drawTracer(ctx, s, i, at - s.born - i * TRACER_GAP, calm);
    }
    if (!calm) for (const s of this.shots) {
      const age = at - s.born;
      if (age < 0 || age >= FLASH_LIFE) continue;
      this.drawFlash(ctx, s);
    }
    ctx.restore();
  }

  /** 예광탄 한 줄과 착탄 불꽃. 첫 줄이 실제 착탄점이고 나머지는 둘레에 흩어진다 */
  private drawTracer(ctx: CanvasRenderingContext2D, s: Shot, i: number, age: number, calm: boolean): void {
    if (age < 0 || age >= TRACER_LIFE) return;
    const k = age / TRACER_LIFE;
    // 줄 토막이 총구에서 착탄점으로 날아간다. 움직임 줄이기면 옅은 선만 긋는다
    const from = calm ? 0 : Math.max(0, k * 1.5 - 0.5);
    const to = calm ? 1 : Math.min(1, k * 1.5 + 0.25);
    const x = s.x + (i ? (spread(s.seed, i + 20) - 0.5) * 2 * TRACER_FAN : 0);
    const y = s.y + (i ? (spread(s.seed, i + 30) - 0.5) * 2 * TRACER_FAN : 0);
    const dx = x - s.mx;
    const dy = y - s.my;
    ctx.beginPath();
    ctx.moveTo(s.mx + dx * from, s.my + dy * from);
    ctx.lineTo(s.mx + dx * to, s.my + dy * to);
    ctx.strokeStyle = `rgba(255, 150, 50, ${calm ? 0.2 * (1 - k) : 0.45})`;
    ctx.lineWidth = calm ? 3 : 6;
    ctx.stroke();
    if (!calm) {
      ctx.strokeStyle = 'rgba(255, 244, 200, 0.95)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (to >= 1) {
      // 착탄 불꽃: 짧은 십자
      ctx.fillStyle = `rgba(255, 214, 120, ${(calm ? 0.35 : 0.9) * (1 - k)})`;
      ctx.fillRect(Math.round(x) - 6, Math.round(y) - 2, 12, 4);
      ctx.fillRect(Math.round(x) - 2, Math.round(y) - 6, 4, 12);
    }
  }

  /** 총구 화염: 쏘는 쪽으로 긴 불꽃과 흰 심 */
  private drawFlash(ctx: CanvasRenderingContext2D, s: Shot): void {
    const len = 22 + spread(s.seed, 5) * 14;
    ctx.save();
    ctx.translate(s.mx, s.my);
    ctx.rotate(Math.atan2(s.y - s.my, s.x - s.mx));
    for (const [color, l, w] of [['rgba(255, 138, 40, 0.8)', len, 9], ['rgba(255, 236, 170, 0.95)', len * 0.6, 5]] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-3, 0);
      ctx.lineTo(l * 0.35, -w);
      ctx.lineTo(l, 0);
      ctx.lineTo(l * 0.35, w);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}
