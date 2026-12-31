// 전장 바닥 그리기: 구획을 미리 그려 재사용하고, 그 위에 약한 빛·안개·알갱이를 얹는다.
// 렌더러는 적·탄·예고보다 먼저 이것을 부르므로 여기서 그린 것은 항상 유닛 아래에 깔린다.
// 움직임은 전달받은 시간(시뮬레이션 시간)만 따르므로 일시정지하면 함께 멈춘다. 게임 RNG 는 쓰지 않는다.
import { PIXEL } from '../../content/visuals';
import type { RunState } from '../../simulation/state';
import { visualSettings } from '../visualSettings';
import { mod, rand3 } from '../../terrain/noise';
import { PixelBuf } from '../../terrain/pixelBuf';
import { placeForMission, type PlaceId } from '../../terrain/places';
import type { Glow, Scene } from '../../terrain/scene';
import { createScene } from '../../terrain/scenes';
import { InteriorScene } from '../../terrain/interior';
import type { InteriorLayout } from '../../interior/layout';

/** 구획 한 변 (아트 픽셀). 128px = 256 월드 단위 = 64KB */
export const CHUNK = 128;
/** 캔버스 상한. 1280×720 화면에 최대 24장, 둘레 한 줄까지 48장이 필요하다 (64장 = 4MB) */
export const MAX_CHUNKS = 64;
/** 한 화면에 그리는 움직이는 빛 상한 */
const MAX_GLOWS = 16;
const WU = PIXEL.wuPerPx;
const STEP = CHUNK * WU;
const FOG = 256;
const GLOW = 48;

interface Chunk {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  cx: number;
  cy: number;
  glows: Glow[];
  used: number;
}

function makeCanvas(size: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  return ctx ? { canvas, ctx } : null;
}

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

export class TerrainGround {
  private scene: Scene | null = null;
  private place: PlaceId = 'suburb';
  private key = '';
  private interior: InteriorLayout | undefined;
  private chunks = new Map<string, Chunk>();
  private free: Chunk[] = [];
  private made = 0;
  private frame = 0;
  private failed = false;
  private readonly buf = new PixelBuf(CHUNK);
  private fog: CanvasPattern | null = null;
  private glowSprites = new Map<number, HTMLCanvasElement>();
  private paints = 0;
  private paintMs = 0;
  private paintMax = 0;

  /**
   * 바닥을 그린다. ctx 에는 카메라 변환(월드 좌표)이 걸려 있어야 한다.
   * 캔버스를 만들 수 없으면 false 를 돌려주고, 렌더러는 예전 타일 바닥으로 넘어간다.
   */
  draw(ctx: CanvasRenderingContext2D, state: RunState | null, camX: number, camY: number, viewW: number, viewH: number, time: number): boolean {
    if (this.failed) return false;
    try {
      this.select(state);
      // 땅·빛·안개를 아트 픽셀 크기의 작은 그림에 모은 뒤 화면에는 한 번만 붙인다.
      // 따로 그리면 고해상도 화면(2880×1800)에서 전체를 여러 번 덮어 프레임의 절반 가까이를 쓴다 (결정 119)
      const left = Math.floor((camX - viewW / 2 - 8) / WU);
      const top = Math.floor((camY - viewH / 2 - 8) / WU);
      const w = Math.ceil((viewW + 16) / WU) + 1;
      const h = Math.ceil((viewH + 16) / WU) + 1;
      const layer = this.layerOf(w, h);
      layer.ctx.setTransform(1 / WU, 0, 0, 1 / WU, -left, -top);
      this.drawChunks(layer.ctx, camX, camY, viewW, viewH, time);
      this.drawAir(layer.ctx, camX, camY, viewW, viewH, time);
      ctx.drawImage(layer.canvas, 0, 0, w, h, left * WU, top * WU, w * WU, h * WU);
      return true;
    } catch (e) {
      this.failed = true;
      console.warn(`[terrain] 바닥을 그리지 못해 기본 바닥으로 표시합니다: ${e instanceof Error ? e.message : String(e)}`);
      return false;
    }
  }

  private layer: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null = null;

  /** 땅을 모으는 그림. 화면 비율이나 확대가 바뀌어 모자랄 때만 키운다 */
  private layerOf(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
    if (!this.layer) {
      const made = makeCanvas(1);
      if (!made) throw new Error('바닥 그림 캔버스를 만들 수 없습니다');
      this.layer = made;
    }
    const { canvas, ctx } = this.layer;
    if (canvas.width < w) canvas.width = w;
    if (canvas.height < h) canvas.height = h;
    ctx.imageSmoothingEnabled = false; // 크기를 바꾸면 처음 값으로 돌아간다
    return this.layer;
  }

  /** 검증용 상태 */
  info() {
    return {
      place: this.place,
      chunks: this.chunks.size,
      canvases: this.made,
      bytes: this.made * CHUNK * CHUNK * 4,
      paints: this.paints,
      paintAvgMs: +(this.paintMs / Math.max(1, this.paints)).toFixed(2),
      paintMaxMs: +this.paintMax.toFixed(2),
      failed: this.failed,
    };
  }

  private select(state: RunState | null): void {
    const seed = state ? state.seed : 7;
    const place = state ? placeForMission(state.launch.mission, seed) : 'suburb';
    const interior = state?.walls?.layout;
    const ufoClass = state?.launch.mission.ufoClass;
    const key = `${interior ? `실내:${interior.cols}x${interior.rows}` : `${place}/${ufoClass ?? ''}`}:${seed}`;
    if (key === this.key && interior === this.interior) return; // 크기와 시드가 같아도 다른 맵일 수 있다 (기지 방어전)
    this.key = key;
    this.interior = interior;
    this.place = place;
    this.scene = interior ? new InteriorScene(seed, interior) : createScene(place, seed, ufoClass);
    this.free.push(...this.chunks.values());
    this.chunks.clear();
    this.fog = null;
  }

  private drawChunks(ctx: CanvasRenderingContext2D, camX: number, camY: number, viewW: number, viewH: number, time: number): void {
    this.frame++;
    // 흔들림으로 가장자리가 비지 않게 조금 넓게 잡는다
    const x0 = Math.floor((camX - viewW / 2 - 8) / STEP);
    const x1 = Math.floor((camX + viewW / 2 + 8) / STEP);
    const y0 = Math.floor((camY - viewH / 2 - 8) / STEP);
    const y1 = Math.floor((camY + viewH / 2 + 8) / STEP);
    const m = ctx.getTransform();
    let painted = 0;
    const glows: Glow[] = [];
    ctx.save();
    // 구획 경계를 화면 픽셀에 맞춰 이음매가 비치지 않게 한다
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let cy = y0; cy <= y1; cy++) {
      const ya = Math.round(m.d * cy * STEP + m.f);
      const yb = Math.round(m.d * (cy + 1) * STEP + m.f);
      for (let cx = x0; cx <= x1; cx++) {
        let c = this.chunks.get(`${cx},${cy}`);
        if (!c) {
          c = this.paint(cx, cy);
          painted++;
        }
        c.used = this.frame;
        const xa = Math.round(m.a * cx * STEP + m.e);
        ctx.drawImage(c.canvas, xa, ya, Math.round(m.a * (cx + 1) * STEP + m.e) - xa, yb - ya);
        for (const g of c.glows) glows.push(g);
      }
    }
    ctx.restore();
    // 화면 밖 한 줄은 한 프레임에 하나씩 미리 그려, 이동 중 몰아 그리지 않게 한다
    if (painted === 0) this.prefetch(x0 - 1, y0 - 1, x1 + 1, y1 + 1);
    this.drawGlows(ctx, glows, time);
  }

  private prefetch(x0: number, y0: number, x1: number, y1: number): void {
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const c = this.chunks.get(`${cx},${cy}`);
        if (c) c.used = this.frame;
        else {
          this.paint(cx, cy).used = this.frame;
          return;
        }
      }
    }
  }

  /** 캔버스를 새로 만들거나, 상한에 닿으면 가장 오래 안 쓴 구획을 다시 쓴다 */
  private take(): Chunk {
    const spare = this.free.pop();
    if (spare) return spare;
    if (this.made >= MAX_CHUNKS) {
      let oldKey = '';
      let old: Chunk | null = null;
      for (const [k, c] of this.chunks) {
        if (!old || c.used < old.used) {
          old = c;
          oldKey = k;
        }
      }
      // 이번 프레임에 쓴 구획은 뺏지 않는다 (아주 넓은 화면이면 상한을 넘겨서라도 새로 만든다)
      if (old && old.used < this.frame) {
        this.chunks.delete(oldKey);
        return old;
      }
    }
    const made = makeCanvas(CHUNK);
    if (!made) throw new Error('바닥 구획 캔버스를 만들 수 없습니다');
    this.made++;
    return { ...made, cx: 0, cy: 0, glows: [], used: 0 };
  }

  private paint(cx: number, cy: number): Chunk {
    const t0 = performance.now();
    const c = this.take();
    const b = this.buf;
    b.moveTo(cx * CHUNK, cy * CHUNK);
    this.scene!.paint(b);
    c.ctx.putImageData(new ImageData(b.data, CHUNK, CHUNK), 0, 0);
    c.cx = cx;
    c.cy = cy;
    // 빛은 중심이 든 구획만 맡는다
    c.glows = this.scene!.glows(b.x0, b.y0, b.x0 + CHUNK, b.y0 + CHUNK).filter((g) => g.x >= b.x0 && g.x < b.x0 + CHUNK && g.y >= b.y0 && g.y < b.y0 + CHUNK);
    this.chunks.set(`${cx},${cy}`, c);
    const ms = performance.now() - t0;
    this.paints++;
    this.paintMs += ms;
    this.paintMax = Math.max(this.paintMax, ms);
    return c;
  }

  // ─── 움직이는 약한 빛 ───

  private glowSprite(color: number): HTMLCanvasElement | null {
    const hit = this.glowSprites.get(color);
    if (hit) return hit;
    const made = makeCanvas(GLOW);
    if (!made) return null;
    const { ctx } = made;
    ctx.fillStyle = hex(color);
    const h = GLOW / 2;
    for (let y = 0; y < GLOW; y++) {
      for (let x = 0; x < GLOW; x++) {
        const d = Math.hypot(x + 0.5 - h, y + 0.5 - h) / h + (rand3(x, y, 0x77) - 0.5) * 0.12;
        ctx.globalAlpha = d < 0.3 ? 1 : d < 0.55 ? 0.62 : d < 0.8 ? 0.3 : d < 0.96 ? 0.12 : 0;
        ctx.fillRect(x, y, 1, 1);
      }
    }
    this.glowSprites.set(color, made.canvas);
    return made.canvas;
  }

  private drawGlows(ctx: CanvasRenderingContext2D, glows: readonly Glow[], time: number): void {
    if (glows.length === 0) return;
    ctx.save();
    const n = Math.min(MAX_GLOWS, glows.length);
    const still = visualSettings().reduceMotion; // 화면 설정 '움직임 줄이기': 깜박임·불꽃·알갱이를 멈춘다
    for (let i = 0; i < n; i++) {
      const g = glows[i];
      const s = this.glowSprite(g.color);
      if (!s) break;
      const t = time + g.phase;
      const wave = still
        ? 0.8
        : g.kind === 'fire'
          ? 0.7 + 0.18 * Math.sin(t * 9) + 0.12 * Math.sin(t * 23)
          : g.kind === 'plant'
            ? 0.6 + 0.4 * Math.sin(t * 1.3)
            : rand3(Math.floor(t * 7), 1, 5) < 0.16 ? 0.2 : 1; // 접촉이 나쁜 가로등
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.max(0, wave) * (g.kind === 'fire' ? 0.13 : 0.09);
      const r = g.r * WU;
      ctx.drawImage(s, g.x * WU - r, g.y * WU - r * 0.82, r * 2, r * 1.64);
      if (g.kind === 'fire' && !still) {
        // 낮은 불꽃 몇 조각
        ctx.globalCompositeOperation = 'source-over';
        for (let k = 0; k < 4; k++) {
          const f = mod(t * (1.5 + k * 0.23) + k * 0.31, 1);
          ctx.globalAlpha = 0.5 * (1 - f);
          ctx.fillStyle = f < 0.4 ? '#c98a4a' : '#8a4a2c';
          ctx.fillRect(Math.round(g.x + (k - 1.5) * 3 + Math.sin(t * 5 + k) * 1.2) * WU, Math.round(g.y - f * 9) * WU, WU * (f < 0.5 ? 2 : 1), WU * 2);
        }
      }
    }
    ctx.restore();
  }

  // ─── 안개와 떠다니는 알갱이 ───

  /** 이어 붙여도 경계가 없는 안개 무늬. 네 단으로 끊어 픽셀 그림 느낌을 지킨다 */
  private fogPattern(ctx: CanvasRenderingContext2D, color: number, alpha: number): CanvasPattern | null {
    const made = makeCanvas(FOG);
    if (!made) return null;
    const img = made.ctx.createImageData(FOG, FOG);
    const wrap = (x: number, y: number, cells: number, salt: number): number => {
      const s = FOG / cells;
      const xi = Math.floor(x / s);
      const yi = Math.floor(y / s);
      const sm = (t: number): number => t * t * (3 - 2 * t);
      const u = sm(x / s - xi);
      const v = sm(y / s - yi);
      const at = (i: number, j: number): number => rand3(mod(i, cells), mod(j, cells), salt);
      const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * u;
      const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * u;
      return a + (b - a) * v;
    };
    for (let y = 0; y < FOG; y++) {
      for (let x = 0; x < FOG; x++) {
        const n = wrap(x, y, 4, 1) * 0.62 + wrap(x, y, 11, 2) * 0.38 + (rand3(x, y, 3) - 0.5) * 0.05;
        const step = n < 0.46 ? 0 : n < 0.55 ? 0.34 : n < 0.64 ? 0.67 : 1;
        const o = (y * FOG + x) * 4;
        img.data[o] = color >> 16;
        img.data[o + 1] = (color >> 8) & 255;
        img.data[o + 2] = color & 255;
        img.data[o + 3] = Math.round(255 * alpha * step);
      }
    }
    made.ctx.putImageData(img, 0, 0);
    return ctx.createPattern(made.canvas, 'repeat');
  }

  private drawAir(ctx: CanvasRenderingContext2D, camX: number, camY: number, viewW: number, viewH: number, time: number): void {
    const a = this.scene!.ambience;
    this.fog ??= this.fogPattern(ctx, a.fog, a.fogAlpha);
    const left = camX - viewW / 2 - 8;
    const top = camY - viewH / 2 - 8;
    const w = viewW + 16;
    const h = viewH + 16;
    if (this.fog) {
      const span = FOG * WU;
      const ox = mod(time * a.windX * 0.6, span);
      const oy = mod(time * a.windY * 0.6, span);
      ctx.save();
      ctx.translate(ox, oy);
      ctx.scale(WU, WU);
      ctx.fillStyle = this.fog;
      ctx.fillRect((left - ox) / WU, (top - oy) / WU, w / WU, h / WU);
      ctx.restore();
    }
    if (visualSettings().reduceMotion) return;
    // 알갱이: 월드에 고정된 흐름을 화면 크기로 접어 쓴다
    ctx.fillStyle = hex(a.mote);
    for (let k = 0; k < a.motes; k++) {
      const depth = 0.6 + rand3(k, 1, 0x3d) * 0.8;
      const x = left + mod(rand3(k, 2, 0x3d) * w + time * a.windX * depth * 1.6 + Math.sin(time * 0.7 + k) * 10 - left, w);
      const y = top + mod(rand3(k, 3, 0x3d) * h + time * a.windY * depth * 1.6 - top, h);
      ctx.globalAlpha = a.moteAlpha * (0.35 + 0.65 * rand3(k, 4, 0x3d));
      ctx.fillRect(Math.round(x / WU) * WU, Math.round(y / WU) * WU, WU, WU);
    }
    ctx.globalAlpha = 1;
  }
}
