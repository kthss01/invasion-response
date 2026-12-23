// 격납고 장면 캔버스 (결정 89): 배경과 칸을 한 번 구워 두고, 용접 불꽃만 초당 8번 위에 덧그린다.
// 굽는 데 시간이 걸리므로 처음에는 배경 → 칸 순서로 나눠 그린다. 같은 상태는 다시 굽지 않는다.
import type { Plate } from '../art/paint';
import { CRAFT_CAMERAS, renderCraftPicture, type CraftPicture, type CraftPictureLook } from './craftView';
import { HANGAR_H, bayCenters, drawHangarBay, renderHangarBackground, type HangarBayView } from './hangarArt';

const FX_MS = 125;
const SCENES_KEPT = 4;
const CRAFTS_KEPT = 60;

function put(canvas: HTMLCanvasElement, p: Pick<CraftPicture, 'w' | 'h' | 'data'>): void {
  if (canvas.width !== p.w) canvas.width = p.w;
  if (canvas.height !== p.h) canvas.height = p.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const img = ctx.createImageData(p.w, p.h);
  img.data.set(p.data);
  ctx.putImageData(img, 0, 0);
}

function sizeTo(canvas: HTMLCanvasElement, w: number, h: number, scale: number): void {
  canvas.style.width = `${w * scale}px`;
  canvas.style.height = `${h * scale}px`;
}

/** 구운 판을 캔버스로 (그림 1px = 화면 scale px) */
export function plateCanvas(p: Pick<CraftPicture, 'w' | 'h' | 'data'>, scale: number, className: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.className = className;
  put(c, p);
  sizeTo(c, p.w, p.h, scale);
  return c;
}

const crafts = new Map<string, CraftPicture>();

/** 기체 그림. 같은 겉모습은 한 번만 굽는다 */
export function craftPicture(look: CraftPictureLook, cam: keyof typeof CRAFT_CAMERAS): CraftPicture {
  const key = JSON.stringify([cam, look.hullType, look.weapon, look.missile ?? null, look.missileReady ?? true, look.modules ?? [], look.slot ?? 0, look.damage ?? 0]);
  let hit = crafts.get(key);
  if (!hit) {
    hit = renderCraftPicture(look, CRAFT_CAMERAS[cam]);
    if (crafts.size >= CRAFTS_KEPT) crafts.clear();
    crafts.set(key, hit);
  }
  return hit;
}

/** 기체 그림 캔버스 */
export function craftCanvas(look: CraftPictureLook, cam: keyof typeof CRAFT_CAMERAS, scale: number, className: string): HTMLCanvasElement {
  const c = plateCanvas(craftPicture(look, cam), scale, className);
  c.setAttribute('aria-hidden', 'true');
  return c;
}

const scenes = new Map<string, Plate>();

function hash(a: number, b: number): number {
  const h = Math.imul((a * 374761393 + b * 668265263) | 0, 1274126177);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export class HangarStage {
  readonly root: HTMLDivElement;
  private readonly base: HTMLCanvasElement;
  private readonly fx: HTMLCanvasElement;
  private bays: readonly HangarBayView[] = [];
  private w = 0;
  private key = '';
  private job = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private tick = 0;

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'hg-stage';
    this.root.setAttribute('aria-hidden', 'true');
    this.base = document.createElement('canvas');
    this.base.className = 'hg-canvas';
    this.fx = document.createElement('canvas');
    this.fx.className = 'hg-canvas hg-fx';
    this.root.append(this.base, this.fx);
  }

  /** 다 그렸는가 (검증용) */
  get ready(): boolean {
    return this.key !== '' && scenes.has(this.key);
  }

  draw(w: number, scale: number, bays: readonly HangarBayView[]): void {
    this.bays = bays;
    for (const c of [this.base, this.fx]) sizeTo(c, w, HANGAR_H, scale);
    this.animate();
    const key = JSON.stringify([w, bays]);
    if (key === this.key) return;
    const first = this.key === '' || this.w !== w;
    this.key = key;
    this.w = w;
    this.fx.width = w;
    this.fx.height = HANGAR_H;
    const job = ++this.job;
    const kept = scenes.get(key);
    if (kept) return put(this.base, kept);
    const p = renderHangarBackground(w, bays);
    if (first) put(this.base, p);
    let i = 0;
    const next = (): void => {
      if (job !== this.job) return;
      if (i < bays.length) {
        drawHangarBay(p, i, bays.length, bays[i]);
        i += 1;
        // 처음에는 칸이 하나씩 나타나고, 바뀐 뒤에는 다 구운 다음 한 번에 바꾼다
        if (first || i === bays.length) put(this.base, p);
        setTimeout(next, 0);
        return;
      }
      if (scenes.size >= SCENES_KEPT) scenes.clear();
      scenes.set(key, p);
    };
    setTimeout(next, 0);
  }

  /** 불꽃 시작. 화면에서 떨어지면 스스로 멈춘다 */
  private animate(): void {
    if (this.timer !== null || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.timer = setInterval(() => {
      if (!this.root.isConnected) {
        clearInterval(this.timer!);
        this.timer = null;
        return;
      }
      this.tick += 1;
      this.sparks();
    }, FX_MS);
  }

  private sparks(): void {
    const ctx = this.fx.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, this.fx.width, this.fx.height);
    const centers = bayCenters(this.w, this.bays.length);
    this.bays.forEach((b, i) => {
      if (b.state !== 'repairing' && b.state !== 'order') return;
      // 1.5초 일하고 1초 쉰다
      const t = (this.tick + i * 7) % 20;
      if (t >= 12) return;
      const x = centers[i] + (b.state === 'repairing' ? 34 : -16);
      const y = b.state === 'repairing' ? 103 : 131;
      ctx.fillStyle = t % 2 ? '#ffffff' : '#bfe4ff';
      ctx.fillRect(x - 1, y - 1, 3, 3);
      for (let k = 0; k < 7; k++) {
        const age = (t + k * 3) % 6;
        const side = hash(k, i) * 2 - 1;
        ctx.fillStyle = age < 2 ? '#fff3b0' : age < 4 ? '#ffb347' : '#c8642c';
        ctx.fillRect(Math.round(x + side * age * 3), Math.round(y - age * 1.5 + age * age * 0.9), 1, 1);
      }
    });
  }
}
