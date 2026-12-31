// 외계인 그림 저장소: 외형마다 시트 한 장을 두고, 실제로 필요해진 칸만 굽는다.
// 시작할 때 전부 굽지 않으므로 로딩이 길어지지 않는다. 한 프레임에 굽는 시간은 정해 두고(BUDGET_MS),
// 아직 굽지 못한 칸은 같은 외형에서 이미 구운 칸으로 잠깐 대신한다. 그리는 동안 픽셀을 다시 읽지 않는다.
import { frameLoad } from '../frameLoad';
import { DIRS, bakeCell, type AlienVariant } from './bake';
import { EXTRA_POSES, LOOKS } from './catalog';
import type { Pixels } from './raster';

/** 한 프레임에 새 칸을 굽는 데 쓰는 시간 상한 (ms) */
const BUDGET_MS = 2;

export interface AlienSheet {
  canvas: HTMLCanvasElement;
  /** 피격 번쩍임: 흰빛을 섞되 형태와 외곽선은 남긴다. 맞은 적이 처음 나올 때 만든다 */
  flash: HTMLCanvasElement;
  cell: number;
  cols: number;
  /** 칸마다 보통 그림(1)과 번쩍임(2)이 준비됐는지 */
  ready: Uint8Array;
}

interface Stored extends AlienSheet {
  /** 칸마다 그림이 있는 네모 [왼쪽, 위, 폭, 높이] (칸 안의 픽셀) */
  box: Uint8Array;
  ctx: CanvasRenderingContext2D;
  flashCtx: CanvasRenderingContext2D;
}

export interface Got {
  image: HTMLCanvasElement;
  cell: number;
  col: number;
  row: number;
  /** 칸 안에서 그림이 있는 네모. 투명한 여백까지 붙이면 적이 수백일 때 칠하는 넓이가 크게 는다 */
  bx: number;
  by: number;
  bw: number;
  bh: number;
}

/** 투명하지 않은 픽셀을 모두 담는 가장 작은 네모. 빈 그림이면 폭과 높이가 0 */
export function solidBox(px: Pixels, n: number): [number, number, number, number] {
  let x0 = n;
  let y0 = n;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (px[(y * n + x) * 4 + 3] === 0) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      y1 = y;
    }
  }
  return x1 < 0 ? [0, 0, 0, 0] : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('외계인 시트용 2D 컨텍스트를 만들 수 없습니다');
  return [canvas, ctx];
}

/** 피격 변형: 어두운 외곽선은 두고 몸은 흰색 쪽으로 70% 옮긴다 */
export function whitened(px: Pixels): Pixels {
  const o = px.slice();
  for (let i = 0; i < o.length; i += 4) {
    if (o[i + 3] < 255 || o[i] + o[i + 1] + o[i + 2] < 40) continue;
    for (let c = 0; c < 3; c++) o[i + c] += (255 - o[i + c]) * 0.7;
  }
  return o;
}

/** 열 번호 → 자세 */
export function poseAt(look: AlienVariant['look'], col: number): (typeof EXTRA_POSES)[number] {
  const f = LOOKS[look].frames;
  return col < f ? { name: 'move', k: col / f } : EXTRA_POSES[col - f];
}

export class AlienSheets {
  /** 변형 객체는 choose.ts 가 하나씩만 만들므로 객체로 찾는다 (문자열 해시보다 빠르다) */
  private sheets = new Map<AlienVariant, Stored>();
  private got: Got = { image: null as unknown as HTMLCanvasElement, cell: 0, col: 0, row: 0, bx: 0, by: 0, bw: 0, bh: 0 };
  private spent = 0;
  private turn = 0;
  baked = 0;

  /** 프레임 시작: 이번 프레임에 쓸 굽기 시간을 채운다 */
  begin(): void {
    // 느린 컴퓨터에서는 세 프레임에 한 번만 굽는다. 그동안은 이미 구운 칸으로 대신한다
    this.spent = frameLoad.level > 0 && ++this.turn % 3 !== 0 ? BUDGET_MS : 0;
  }

  /**
   * (외형, 열, 방향) 칸을 준비한다. 돌려주는 객체는 다음 호출 때 다시 쓰인다.
   * 시간이 남지 않았으면 같은 방향의 다른 동작, 그다음 아무 칸으로 대신한다. 처음 보는 외형은 반드시 한 칸을 굽는다.
   */
  want(v: AlienVariant, col: number, row: number, flash = false): Got {
    let s = this.sheets.get(v);
    if (!s) {
      const l = LOOKS[v.look];
      const cols = l.frames + EXTRA_POSES.length;
      const [canvas, ctx] = createCanvas(cols * l.cell, DIRS * l.cell);
      const [flashCanvas, flashCtx] = createCanvas(1, 1);
      s = { canvas, ctx, flash: flashCanvas, flashCtx, cell: l.cell, cols, ready: new Uint8Array(cols * DIRS), box: new Uint8Array(cols * DIRS * 4) };
      this.sheets.set(v, s);
    }
    const bit = flash ? 2 : 1;
    if (s.ready[row * s.cols + col] & bit) return this.give(s, flash, col, row);
    if (this.spent >= BUDGET_MS) {
      for (let c = 0; c < s.cols; c++) if (s.ready[row * s.cols + c] & bit) return this.give(s, flash, c, row);
      // 번쩍임을 아직 못 만들었으면 보통 그림으로 한 프레임 넘어간다
      if (flash && s.ready[row * s.cols + col] & 1) return this.give(s, false, col, row);
      const any = s.ready.findIndex((r) => (r & 1) > 0);
      if (any >= 0) return this.give(s, false, any % s.cols, Math.floor(any / s.cols));
    }
    const t = performance.now();
    const n = s.cell;
    const px = bakeCell(v, poseAt(v.look, col), row);
    if (flash) {
      if (s.flash.width === 1) {
        s.flash.width = s.canvas.width;
        s.flash.height = s.canvas.height;
      }
      s.flashCtx.putImageData(new ImageData(whitened(px), n, n), col * n, row * n);
    } else s.ctx.putImageData(new ImageData(px, n, n), col * n, row * n);
    s.box.set(solidBox(px, n), (row * s.cols + col) * 4);
    s.ready[row * s.cols + col] |= bit;
    this.baked += 1;
    this.spent += performance.now() - t;
    return this.give(s, flash, col, row);
  }

  private give(s: Stored, flash: boolean, col: number, row: number): Got {
    const g = this.got;
    g.image = flash ? s.flash : s.canvas;
    g.cell = s.cell;
    g.col = col;
    g.row = row;
    const at = (row * s.cols + col) * 4;
    g.bx = s.box[at];
    g.by = s.box[at + 1];
    g.bw = s.box[at + 2];
    g.bh = s.box[at + 3];
    return g;
  }

  /** 시트가 차지하는 메모리 추정 (바이트) */
  bytes(): number {
    let n = 0;
    for (const s of this.sheets.values()) n += (s.canvas.width * s.canvas.height + s.flash.width * s.flash.height) * 4;
    return n;
  }

  dispose(): void {
    for (const s of this.sheets.values()) s.canvas.width = s.canvas.height = s.flash.width = s.flash.height = 0;
    this.sheets.clear();
  }
}
