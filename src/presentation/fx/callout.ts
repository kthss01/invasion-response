// 능력 이름표 (18 문서 0절 2) [잠정]: 스킬이 나간 순간 쓴 대원의 머리 위에 짧게 뜨는 이름과 아이콘.
// 한꺼번에 이름표 둘, 아이콘 셋까지만 띄워 전장을 가리지 않는다. 상태를 읽기만 한다.
import type { RunState } from '../../simulation/state';
import { abilityIconCanvas, ICON_SIZE } from '../hud/abilityIcons';
import { visualSettings } from '../visualSettings';
import { drawLabel } from './bake';

export interface Callout {
  /** 같은 열쇠는 keyGap 초 안에 다시 뜨지 않는다. 예: 'assault_counter', 'squad_battery', 'order_charge' */
  key: string;
  /** 3 = 분대 스킬·지휘 명령(늘 먼저), 2 = 큰 능력의 이름표, 1 = 작은 능력의 아이콘 */
  rank: 1 | 2 | 3;
  /** 이름표 글 (rank 2·3) */
  text?: string;
  /** abilityIcons 의 아이콘 ID */
  icon?: string;
  color: string;
  /** 쓴 대원. 없으면 분대 가운데 위에 뜬다 */
  index?: number;
}

interface Shown extends Callout {
  left: number;
}

/** 동시 상한과 간격(초) [잠정] */
export const CALLOUT = { plates: 2, icons: 3, keyGap: 6, ownerGap: 1.5, plateSec: 1.4, iconSec: 0.9 } as const;

const icons = new Map<string, HTMLCanvasElement | null>();

function iconOf(id: string): HTMLCanvasElement | null {
  let c = icons.get(id);
  if (c === undefined) icons.set(id, (c = abilityIconCanvas(id)));
  return c;
}

function tick<K>(map: Map<K, number>, dt: number): void {
  for (const [k, v] of map) if (v <= dt) map.delete(k); else map.set(k, v - dt);
}

export class Callouts {
  readonly items: Shown[] = [];
  private keys = new Map<string, number>();
  private owners = new Map<number, number>();

  clear(): void {
    this.items.length = 0;
    this.keys.clear();
    this.owners.clear();
  }

  /** 띄운다. 방금 떴거나 자리가 없으면 false (그림과 소리는 부르는 쪽이 따로 낸다) */
  push(c: Callout): boolean {
    if (this.keys.has(c.key)) return false;
    if (c.rank < 3 && c.index !== undefined && this.owners.has(c.index)) return false;
    const plate = c.rank > 1;
    const same = this.items.filter((it) => it.rank > 1 === plate);
    if (same.length >= (plate ? CALLOUT.plates : CALLOUT.icons)) {
      // 꽉 찼으면 더 낮은 것 가운데 가장 오래된 것만 밀어낸다
      const low = same.filter((it) => it.rank < c.rank).sort((a, b) => a.left - b.left)[0];
      if (!low) return false;
      this.items.splice(this.items.indexOf(low), 1);
    }
    this.items.push({ ...c, left: plate ? CALLOUT.plateSec : CALLOUT.iconSec });
    this.keys.set(c.key, CALLOUT.keyGap);
    if (c.index !== undefined) this.owners.set(c.index, CALLOUT.ownerGap);
    return true;
  }

  /** 일시정지 중에는 부르지 않는다 */
  update(dt: number): void {
    tick(this.keys, dt);
    tick(this.owners, dt);
    for (const it of this.items) it.left -= dt;
    for (let i = this.items.length - 1; i >= 0; i--) if (this.items[i].left <= 0) this.items.splice(i, 1);
  }

  draw(ctx: CanvasRenderingContext2D, state: RunState): void {
    let center = 0;
    for (const it of this.items) {
      const s = it.index === undefined ? undefined : state.squad[it.index];
      const x = s ? s.x : state.player.x;
      const y = s ? s.y - s.radius - 46 : state.player.y - 96 - 28 * center++;
      const total = it.rank > 1 ? CALLOUT.plateSec : CALLOUT.iconSec;
      const rise = visualSettings().reduceMotion ? 0 : Math.min(1, (total - it.left) * 6) * 8;
      const icon = it.icon ? iconOf(it.icon) : null;
      const size = ICON_SIZE * 2;
      ctx.globalAlpha = Math.min(1, it.left * 4);
      if (it.rank === 1 || !it.text) {
        if (icon) ctx.drawImage(icon, Math.round(x - size / 2), Math.round(y - rise - size / 2), size, size);
      } else {
        const w = it.text.length * 15;
        if (icon) ctx.drawImage(icon, Math.round(x - w / 2 - size - 2), Math.round(y - rise - size / 2), size, size);
        drawLabel(ctx, it.text, x, y - rise, 15, it.color);
      }
      ctx.globalAlpha = 1;
    }
  }
}
