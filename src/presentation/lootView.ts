// 처치 전리품 표시 (결정 27, 분대 설계 4.2): 바닥 드롭 그리기와 HUD·디브리핑이 읽는 표시 형태.
// 분대 그리기(squadView)와 같은 방식으로, 시뮬레이션(작업 A)이 런 상태를 LootDropView[] 로 바꿔 renderer.setLoot() 로 넘긴다.
// 표시 전용이며 판정과 무관하다. 애니메이션은 시뮬레이션 시간(time)을 쓴다.
import { LOOT_COLORS, LOOT_SPRITE, PIXEL, type LootKind } from '../content/visuals';
import { drawLoot } from './shapes';
import type { SpriteBank } from './sprites';

/** 바닥에 떨어진 전리품 하나 */
export interface LootDropView {
  x: number;
  y: number;
  kind: LootKind;
  /** 떨어진 뒤 지난 시간(초). 등장 튀어오름 연출에 쓴다. 없으면 연출 없음 */
  age?: number;
}

/** HUD "확보한 전리품": 대원이 주운 수(확보), 현장에 남은 수(성공 시 회수반이 수거) */
export interface LootHudView {
  secured: Partial<Record<LootKind, number>>;
  onField?: Partial<Record<LootKind, number>>;
}

const PX = PIXEL.wuPerPx;
const POP_TIME = 0.25;

function snap(v: number): number {
  return Math.round(v / PX) * PX;
}

function hash(x: number, y: number): number {
  return Math.abs(Math.floor(x * 13.7 + y * 7.1)) % 997;
}

/** 바닥 전리품: 그림자 + 색 고리(깜박) + 위아래로 살짝 뜨는 스프라이트 + 등장 튀어오름 */
export function drawLootDrops(
  ctx: CanvasRenderingContext2D,
  bank: SpriteBank | null,
  drops: readonly LootDropView[],
  time: number,
): void {
  const set = bank?.set ?? null;
  for (const d of drops) {
    const h = hash(d.x, d.y);
    const pop = d.age !== undefined && d.age < POP_TIME ? d.age / POP_TIME : 1;
    const hop = pop < 1 ? Math.sin(pop * Math.PI) * 10 : 0;
    const bob = Math.round(Math.sin(time * 3 + h) * 1.5) * PX * 0.5;
    const x = snap(d.x);
    const y = snap(d.y - bob - hop);
    // 그림자
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(x - PX * 3, snap(d.y + 5), PX * 6, PX);
    // 바닥 고리 (종류 색, 0.6초마다 깜박)
    if ((Math.floor(time * 1.6 + h * 0.01) & 1) === 0) {
      ctx.fillStyle = LOOT_COLORS[d.kind];
      ctx.globalAlpha = 0.5;
      ctx.fillRect(x - PX * 4, snap(d.y + 6), PX * 2, PX);
      ctx.fillRect(x + PX * 2, snap(d.y + 6), PX * 2, PX);
      ctx.globalAlpha = 1;
    }
    const glint = Math.floor(time * 2 + h * 0.37) % 5 === 0 ? 1 : 0;
    const g = set?.loot[d.kind];
    const scale = 0.6 + 0.4 * pop;
    if (g) {
      const size = g.cell * g.wu * scale;
      ctx.drawImage(g.canvas, glint * g.cell, 0, g.cell, g.cell, x - size / 2, y - size / 2, size, size);
    } else {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);
      drawLoot(ctx, d.kind, LOOT_SPRITE.baseRadius, glint === 1);
      ctx.restore();
    }
  }
}

/** HUD·디브리핑 아이콘: 전리품 스프라이트 첫 프레임을 2배로 (스프라이트가 없으면 색 사각형) */
export function lootIcon(bank: SpriteBank | null, kind: LootKind): HTMLCanvasElement {
  const g = bank?.set?.loot[kind];
  const size = g ? g.cell : 16;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  c.className = `loot-icon loot-${kind}`;
  c.setAttribute('aria-hidden', 'true');
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  if (g) {
    ctx.drawImage(g.canvas, 0, 0, g.cell, g.cell, 0, 0, size, size);
  } else {
    ctx.fillStyle = LOOT_COLORS[kind];
    ctx.fillRect(4, 4, 8, 8);
  }
  return c;
}
