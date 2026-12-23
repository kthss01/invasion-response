// 장치 그림 저장소: (장치, 단계, 장면)마다 한 번만 굽는 작은 캔버스. 방 바닥도 여기서 한 번만 칠한다.
import { PIXEL } from '../../content/visuals';
import type { Draw } from '../aliens/body';
import { Rig, rasterize } from '../aliens/raster';
import { archive, beacon, hideout, pillar, receiver, relay } from './devices';

interface Still {
  draw: Draw;
  cell: number;
  /** 바닥이 셀 가운데에서 내려온 정도와 그림자 반지름 (px) */
  ground: number;
  shadow: readonly [number, number];
  frames: number;
}
export const STILLS = {
  /** 부술 수 없거나 꺼진 신호기. 켜진 것은 적으로 그려진다 (aliens/catalog.ts 의 rival_beacon) */
  beacon: { draw: beacon, cell: 62, ground: 7, shadow: [10, 5], frames: 6 },
  relay: { draw: relay, cell: 46, ground: 8, shadow: [14, 6], frames: 4 },
  hideout: { draw: hideout, cell: 44, ground: 9, shadow: [14, 6], frames: 4 },
  archive: { draw: archive, cell: 44, ground: 12, shadow: [10, 4], frames: 4 },
  receiver: { draw: receiver, cell: 72, ground: 20, shadow: [20, 6], frames: 4 },
  pillar: { draw: pillar, cell: 36, ground: 10, shadow: [6, 3], frames: 1 },
} satisfies Record<string, Still>;
export type StillId = keyof typeof STILLS;

export function bakeStill(id: StillId, stage: number, frame: number): Uint8ClampedArray<ArrayBuffer> {
  const s: Still = STILLS[id];
  const g = new Rig();
  s.draw(g, { name: 'move', k: frame / s.frames }, stage ? { stage } : {});
  return rasterize(g, 0, { cell: s.cell, ground: s.ground, shadow: s.shadow, outline: '#07070c', outlinePx: 1 });
}

const P = PIXEL.wuPerPx;
const cache = new Map<string, HTMLCanvasElement | null>();

function paint(key: string, w: number, h: number, fill: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement | null {
  let c = cache.get(key);
  if (c === undefined) {
    c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (ctx) fill(ctx);
    else c = null;
    cache.set(key, c);
  }
  return c;
}

/** 장치를 (x, y) 바닥 자리에 그린다. rate = 초당 반복 수 */
export function drawStill(ctx: CanvasRenderingContext2D, id: StillId, x: number, y: number, stage = 0, time = 0, rate = 0): void {
  const s: Still = STILLS[id];
  const frame = rate > 0 ? Math.floor(time * rate * s.frames) % s.frames : 0;
  const c = paint(`${id}#${stage}@${frame}`, s.cell, s.cell, (g) => g.putImageData(new ImageData(bakeStill(id, stage, frame), s.cell, s.cell), 0, 0));
  if (!c) return;
  const size = s.cell * P;
  ctx.drawImage(c, Math.round(x / P) * P - size / 2, Math.round(y / P - s.ground) * P - size / 2, size, size);
}

export type RoomState = 'locked' | 'open' | 'done';
export type RoomKind = 'archive' | 'receiver';

/** 방 바닥: 어두운 판, 구리 테, 가운데 문양. half = 방 반쪽 길이(월드 단위) */
export function drawRoomFloor(ctx: CanvasRenderingContext2D, kind: RoomKind, state: RoomState, x: number, y: number, half: number): void {
  const n = Math.round((half * 2) / P);
  const c = paint(`floor:${kind}:${state}`, n, n, (g) => roomFloor(g, n, kind, state));
  if (c) ctx.drawImage(c, Math.round((x - half) / P) * P, Math.round((y - half) / P) * P, n * P, n * P);
}

function roomFloor(g: CanvasRenderingContext2D, n: number, kind: RoomKind, state: RoomState): void {
  const lit = state !== 'locked';
  const tile = 23;
  for (let j = 0; j * tile < n; j++) {
    for (let i = 0; i * tile < n; i++) {
      const v = (i * 7 + j * 13 + ((i * j) % 5) * 3) % 4;
      g.fillStyle = (lit ? ['#262b38', '#292e3c', '#242936', '#2b3040'] : ['#1a1d26', '#1c1f29', '#181b23', '#1d212b'])[v];
      g.fillRect(i * tile, j * tile, tile, tile);
      g.fillStyle = lit ? '#1a1e28' : '#13151c';
      g.fillRect(i * tile, j * tile, tile, 1);
      g.fillRect(i * tile, j * tile, 1, tile);
      if (v === 3) {
        // 긁힌 자국
        g.fillRect(i * tile + 5, j * tile + 9, 6, 1);
        g.fillRect(i * tile + 9, j * tile + 10, 5, 1);
      }
    }
  }
  const copper = lit ? '#94592e' : '#4d3524';
  const dots = (r: number, step: number, skip: (k: number) => boolean): void => {
    const m = Math.round((Math.PI * 2 * r) / step);
    for (let i = 0; i < m; i++) {
      const b = (i / m) * Math.PI * 2;
      if (!skip(b)) g.fillRect(Math.round(n / 2 + Math.cos(b) * r), Math.round(n / 2 + Math.sin(b) * r), 2, 2);
    }
  };
  g.fillStyle = copper;
  for (const m of [6, 9]) {
    g.fillRect(m, m, n - m * 2, 1);
    g.fillRect(m, n - m - 1, n - m * 2, 1);
    g.fillRect(m, m, 1, n - m * 2);
    g.fillRect(n - m - 1, m, 1, n - m * 2);
  }
  if (kind === 'receiver') {
    // 접시를 향해 퍼지는 고리와 전선
    g.fillStyle = lit ? '#5e402f' : '#372a24';
    for (const r of [26, 44, 62, 80]) dots(r, 2, (b) => Math.abs(Math.sin(b * 2)) < 0.12);
    g.fillStyle = lit ? '#11141c' : '#0d0f14';
    for (const dx of [-14, 0, 14]) g.fillRect(n / 2 + dx, 22, 3, n / 2 - 48);
  } else {
    // 등진 괄호 문양과 선반으로 가는 전선
    g.fillStyle = lit ? '#5e402f' : '#372a24';
    for (let i = -16; i <= 16; i++) {
      const o = Math.round(6 + (i * i) / 22);
      g.fillRect(n / 2 - o - 4, n / 2 + i * 2, 4, 2);
      g.fillRect(n / 2 + o, n / 2 + i * 2, 4, 2);
    }
    g.fillStyle = lit ? '#11141c' : '#0d0f14';
    g.fillRect(24, 26, n - 48, 3);
    for (let i = 0; i < 6; i++) g.fillRect(30 + i * 34, 18, 3, 9);
  }
}

/** 그림을 모두 버린다 (렌더러 정리용) */
export function disposeStills(): void {
  for (const c of cache.values()) if (c) c.width = c.height = 0;
  cache.clear();
}
