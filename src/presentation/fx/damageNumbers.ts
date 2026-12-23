// 피해 숫자: 같은 적에게 들어간 피해를 짧은 시간 안에서 합치고, 분대 바깥쪽으로 흩어 놓고, 동시 표시 수를 제한한다.
// 작은 피해는 작고 흐리게, 큰 피해와 치명타만 크게 그린다.
import { drawLabel, drawNumber, numberWidth, type NumberFont } from './bake';

/** 같은 적의 피해를 한 숫자로 합치는 시간 (초) [잠정] */
export const MERGE_WINDOW = 0.45;
const LIFE = 0.55;
const CRIT_LIFE = 0.9;
/** 이 값 이상이면 강조 [잠정] (저격 한 발·로켓이 넘는 값) */
export const BIG_DAMAGE = 45;

export interface DamageNumber {
  /** 적 id (모르면 -1: 가까운 숫자와 합친다) */
  id: number;
  x: number;
  y: number;
  amount: number;
  crit: boolean;
  age: number;
  life: number;
  /** 방금 합쳐져 한 칸 튀어 오르는 시간 */
  pop: number;
}

export type NumberStyle = 'small' | 'big' | 'crit';

export function numberStyle(n: Pick<DamageNumber, 'amount' | 'crit'>): NumberStyle {
  return n.crit ? 'crit' : n.amount >= BIG_DAMAGE ? 'big' : 'small';
}

/** 노랑은 선택·행동의 색이라 쓰지 않는다 (10-art-direction 3절): 큰 피해는 흰색, 치명타는 주황 */
const STYLE: Record<NumberStyle, { font: NumberFont; color: string; alpha: number }> = {
  small: { font: 'small', color: '#c3cad3', alpha: 0.8 },
  big: { font: 'large', color: '#ffffff', alpha: 1 },
  crit: { font: 'large', color: '#ff9a4a', alpha: 1 },
};

export class DamageNumbers {
  readonly items: DamageNumber[] = [];

  /** (cx, cy) = 분대 중심. 숫자는 그 반대쪽으로 밀려나 대원을 가리지 않는다 */
  add(id: number, x: number, y: number, amount: number, crit: boolean, cx: number, cy: number, limit: number): void {
    const same = this.items.find((n) => (id >= 0 && n.id === id) || (id < 0 && Math.hypot(n.x - x, n.y - y) < 26));
    if (same && same.age < MERGE_WINDOW) {
      same.amount += amount;
      same.crit ||= crit;
      same.life = Math.max(same.life, same.crit ? CRIT_LIFE : LIFE);
      same.pop = 0.08;
      return;
    }
    // 같은 적의 지난 숫자는 새 숫자에 자리를 내주고 곧 사라진다
    if (same) same.life = Math.min(same.life, 0.08);
    if (this.items.length >= limit) {
      let weak = 0;
      const score = (n: DamageNumber): number => (n.crit ? 1e6 : 0) + n.amount;
      for (let i = 1; i < this.items.length; i++) if (score(this.items[i]) < score(this.items[weak])) weak = i;
      if ((crit ? 1e6 : 0) + amount <= score(this.items[weak])) return;
      this.items.splice(weak, 1);
    }
    const at = this.place(x, y, cx, cy, amount, crit ? 14 : 0);
    this.items.push({ id, x: at.x, y: at.y, amount, crit, age: 0, life: crit ? CRIT_LIFE : LIFE, pop: 0.08 });
  }

  private place(x: number, y: number, cx: number, cy: number, amount: number, gap: number): { x: number; y: number } {
    const out = Math.atan2(y - cy, x - cx);
    const w = numberWidth(amount, amount >= BIG_DAMAGE ? 'large' : 'small') + 6;
    let px = x;
    let py = y - 14;
    for (const [turn, dist] of [
      [0, 18],
      [0.7, 20],
      [-0.7, 20],
      [1.4, 24],
      [-1.4, 24],
      [0, 36],
      [0.5, 40],
      [-0.5, 40],
    ]) {
      px = x + Math.cos(out + turn) * (dist + gap);
      py = y + Math.sin(out + turn) * (dist + gap) * 0.8 - 6;
      if (!this.items.some((n) => Math.abs(n.x - px) < w && Math.abs(n.y - py) < 15)) break;
    }
    return { x: px, y: py };
  }

  update(dt: number): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const n = this.items[i];
      n.age += dt;
      n.life -= dt;
      n.pop = Math.max(0, n.pop - dt);
      n.y -= 14 * dt;
      if (n.life <= 0) this.items.splice(i, 1);
    }
  }

  clear(): void {
    this.items.length = 0;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    // 큰 숫자가 위에 오도록 작은 것부터 그린다
    for (let pass = 0; pass < 2; pass++) {
      for (const n of this.items) {
        const style = numberStyle(n);
        if ((style === 'small') !== (pass === 0)) continue;
        const s = STYLE[style];
        ctx.globalAlpha = s.alpha * Math.min(1, n.life * 5);
        const y = n.pop > 0 && style !== 'small' ? n.y - 4 : n.y;
        drawNumber(ctx, n.amount, n.x, y, s.font, s.color);
        if (style === 'crit') drawLabel(ctx, '치명!', n.x, y - 18, 14, '#ffd8b0');
      }
    }
    ctx.globalAlpha = 1;
  }
}
