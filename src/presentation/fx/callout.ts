// 능력 이름표 (18 문서 0절 2) [잠정]: 스킬이 나간 순간 쓴 대원의 머리 위에 짧게 뜨는 이름과 아이콘.
// 한꺼번에 이름표 둘, 아이콘 셋까지만 띄워 전장을 가리지 않는다. 상태를 읽기만 한다.
//   등급 3 (분대 스킬·지휘 명령): 분대 가운데 위의 큰 띠. 양 끝에 색 쐐기
//   등급 2 (큰 능력): 쓴 대원의 머리 위, 장전 말풍선보다 한 칸 위의 작은 띠. 왼쪽에 병과 색 띠
//   등급 1 (작은 능력): 쓴 대원의 왼쪽 어깨 옆 둥근 아이콘 (오른쪽 어깨는 탄 경고 자리다)
// 띠와 글자는 한 번 구워 두고 그린다. 서로 겹치면 낮은 등급이 위로 비킨다.
import type { RunState } from '../../simulation/state';
import { abilityIconCanvas, ICON_SIZE } from '../hud/abilityIcons';
import { visualSettings } from '../visualSettings';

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
  total: number;
}

/** 동시 상한과 간격(초) [잠정]. bigSec = 분대 스킬·지휘 명령이 떠 있는 시간 */
export const CALLOUT = { plates: 2, icons: 3, keyGap: 6, ownerGap: 1.5, plateSec: 1.4, bigSec: 2.2, iconSec: 1 } as const;

function tick<K>(map: Map<K, number>, dt: number): void {
  for (const [k, v] of map) if (v <= dt) map.delete(k); else map.set(k, v - dt);
}

/** 놓을 것: 바라는 가운데 자리(ax, ay)와 크기. 등급이 높을수록 자리를 먼저 잡는다 */
export interface CalloutBox {
  rank: number;
  ax: number;
  ay: number;
  w: number;
  h: number;
}

const GAP = 3;

/**
 * 겹치지 않는 자리 (순수 함수): 높은 등급부터 바란 자리에 놓고, 겹치는 것은 위로 비킨다. 받은 순서대로 돌려준다.
 * top 을 주면 그 줄(화면 위쪽 HUD 의 아랫변) 위로는 올라가지 않는다: 바란 자리가 넘으면 줄 바로 아래로 내리고, 비킬 때 넘으면 아래로 비킨다
 */
export function placeCallouts(boxes: readonly CalloutBox[], top = -Infinity): { x: number; y: number }[] {
  const order = boxes.map((_, i) => i).sort((a, b) => boxes[b].rank - boxes[a].rank || a - b);
  const out: { x: number; y: number }[] = boxes.map((b) => ({ x: b.ax, y: Math.max(b.ay, top + b.h / 2) }));
  const done: number[] = [];
  for (const i of order) {
    const b = boxes[i];
    const p = out[i];
    let down = false;
    for (let guard = 0; guard < done.length * 2 + 1; guard++) {
      const hit = done.find((j) => Math.abs(out[j].x - p.x) < (boxes[j].w + b.w) / 2 + GAP && Math.abs(out[j].y - p.y) < (boxes[j].h + b.h) / 2 + GAP);
      if (hit === undefined) break;
      const step = (boxes[hit].h + b.h) / 2 + GAP;
      if (!down && out[hit].y - step - b.h / 2 < top) down = true;
      p.y = out[hit].y + (down ? step : -step);
    }
    done.push(i);
  }
  return out;
}

// ─── 구운 그림 ───

const RES = 2;
const FONT = "'Cascadia Mono', 'D2Coding', Consolas, monospace";
const BG = 'rgba(9, 13, 20, 0.88)';
const INK = '#05080c';
const TEXT = '#f4f8ff';

interface Baked {
  c: HTMLCanvasElement;
  w: number;
  h: number;
}

const baked = new Map<string, Baked>();
const icons = new Map<string, HTMLCanvasElement | null>();

function iconOf(id: string | undefined): HTMLCanvasElement | null {
  if (!id) return null;
  let c = icons.get(id);
  if (c === undefined) icons.set(id, (c = abilityIconCanvas(id)));
  return c;
}

function canvas(w: number, h: number): { c: HTMLCanvasElement; x: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * RES);
  c.height = Math.ceil(h * RES);
  const x = c.getContext('2d')!;
  x.scale(RES, RES);
  x.imageSmoothingEnabled = false;
  return { c, x };
}

/** 모서리를 한 칸씩 깎은 네모 */
function chip(x: CanvasRenderingContext2D, left: number, top: number, w: number, h: number, cut: number): void {
  x.beginPath();
  x.moveTo(left + cut, top);
  x.lineTo(left + w - cut, top);
  x.lineTo(left + w, top + cut);
  x.lineTo(left + w, top + h - cut);
  x.lineTo(left + w - cut, top + h);
  x.lineTo(left + cut, top + h);
  x.lineTo(left, top + h - cut);
  x.lineTo(left, top + cut);
  x.closePath();
  x.fill();
}

/** 이름표 띠. big = 분대 스킬·지휘 명령 */
function bakePlate(text: string, color: string, icon: HTMLCanvasElement | null, big: boolean): Baked {
  const size = big ? 20 : 15;
  const h = big ? 38 : 28;
  const ic = ICON_SIZE * 2;
  const font = `900 ${size}px ${FONT}`;
  const probe = canvas(4, 4).x;
  probe.font = font;
  const tw = Math.ceil(probe.measureText(text).width);
  const band = big ? 14 : 5;
  const pad = big ? 10 : 6;
  const w = band + pad + (icon ? ic + pad : 0) + tw + pad + (big ? band : 3);
  const { c, x } = canvas(w + 2, h + 2);
  x.translate(1, 1);
  x.fillStyle = INK;
  chip(x, -1, -1, w + 2, h + 2, 3);
  x.fillStyle = BG;
  chip(x, 0, 0, w, h, 2);
  x.fillStyle = color;
  if (big) {
    // 양 끝의 색 쐐기와 위아래 색 줄
    for (const side of [0, 1]) {
      const bx = side ? w - band : 0;
      x.beginPath();
      if (side) {
        x.moveTo(bx + 6, 2);
        x.lineTo(w - 2, 2);
        x.lineTo(w - 2, h - 2);
        x.lineTo(bx + 6, h - 2);
        x.lineTo(bx, h / 2);
      } else {
        x.moveTo(2, 2);
        x.lineTo(band - 6, 2);
        x.lineTo(band, h / 2);
        x.lineTo(band - 6, h - 2);
        x.lineTo(2, h - 2);
      }
      x.closePath();
      x.fill();
    }
    x.fillRect(band - 4, 0, w - band * 2 + 8, 2);
    x.fillRect(band - 4, h - 2, w - band * 2 + 8, 2);
  } else {
    x.fillRect(0, 2, band, h - 4);
    x.fillRect(band, h - 2, w - band - 2, 2);
  }
  let tx = band + pad;
  if (icon) {
    x.drawImage(icon, tx, (h - ic) / 2, ic, ic);
    tx += ic + pad;
  }
  x.font = font;
  x.textBaseline = 'middle';
  x.lineJoin = 'round';
  x.lineWidth = 3;
  x.strokeStyle = INK;
  x.strokeText(text, tx, h / 2 + 1);
  x.fillStyle = TEXT;
  x.fillText(text, tx, h / 2 + 1);
  return { c, w: w + 2, h: h + 2 };
}

/** 작은 능력: 병과 색 테를 두른 둥근 아이콘 */
function bakeIcon(color: string, icon: HTMLCanvasElement | null): Baked {
  const ic = ICON_SIZE * 2;
  const d = ic + 8;
  const { c, x } = canvas(d, d);
  x.fillStyle = INK;
  chip(x, 0, 0, d, d, 6);
  x.fillStyle = color;
  chip(x, 1, 1, d - 2, d - 2, 6);
  x.fillStyle = BG;
  chip(x, 3, 3, d - 6, d - 6, 5);
  if (icon) x.drawImage(icon, 4, 4, ic, ic);
  else {
    x.fillStyle = color;
    x.fillRect(d / 2 - 4, d / 2 - 4, 8, 8);
  }
  return { c, w: d, h: d };
}

function bakedOf(it: Callout): Baked {
  const plate = it.rank > 1 && !!it.text;
  const key = `${plate ? it.text : ''}|${it.color}|${it.icon ?? ''}|${plate ? it.rank : 1}`;
  let b = baked.get(key);
  if (!b) baked.set(key, (b = plate ? bakePlate(it.text!, it.color, iconOf(it.icon), it.rank === 3) : bakeIcon(it.color, iconOf(it.icon))));
  return b;
}

export class Callouts {
  readonly items: Shown[] = [];
  private keys = new Map<string, number>();
  private owners = new Map<number, number>();
  /** 화면 위쪽 HUD(분대 카드·시계·목표 띠)의 아랫변, 화면 가운데에서 잰 월드 거리(음수). 렌더러가 넣는다. 이름표는 이 줄 위로 올라가지 않는다 */
  topOffset = -Infinity;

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
    const total = c.rank === 3 ? CALLOUT.bigSec : plate ? CALLOUT.plateSec : CALLOUT.iconSec;
    this.items.push({ ...c, left: total, total });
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
    if (this.items.length === 0) return;
    const still = visualSettings().reduceMotion;
    const imgs = this.items.map(bakedOf);
    const boxes = this.items.map((it, i): CalloutBox => {
      const s = it.index === undefined ? undefined : state.squad[it.index];
      const b = imgs[i];
      if (!s) return { rank: it.rank, ax: state.player.x, ay: state.player.y - (it.rank === 3 ? 124 : 96), w: b.w, h: b.h };
      const head = s.mech ? 40 : s.radius;
      // 아이콘은 왼쪽 어깨 옆, 이름표는 장전 말풍선 한 칸 위
      if (it.rank === 1 || !it.text) return { rank: 1, ax: s.x - head - 16, ay: s.y - head - 12, w: b.w, h: b.h };
      return { rank: it.rank, ax: s.x, ay: s.y - head - (it.rank === 3 ? 62 : 52), w: b.w, h: b.h };
    });
    const at = placeCallouts(boxes, state.player.y + this.topOffset + 4);
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    this.items.forEach((it, i) => {
      const b = imgs[i];
      const age = it.total - it.left;
      // 아래에서 살짝 올라오며 나타나고, 끝에서 옅어진다
      const rise = still ? 0 : (1 - Math.min(1, age * 7)) * 8;
      ctx.globalAlpha = Math.min(1, age * 9 + 0.2, it.left * 4);
      ctx.drawImage(b.c, Math.round(at[i].x - b.w / 2), Math.round(at[i].y + rise - b.h / 2), b.w, b.h);
    });
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = smooth;
  }
}
