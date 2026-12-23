// 요격기 발진 장면 (결정 88): 지휘소 지도 위에 덮는 격납고 안 장면.
// 격납고 화면(결정 89, air-combat 의 hangarArt·craftView)과 같은 그림을 쓴다. 비스듬히 내려다본 격납고에서
// 출격하는 기체마다 칸의 발진문이 말려 올라가고 → 엔진이 점화되고 → 기체가 문 안으로 달려 나간다.
// 그림만 그리고 규칙은 건드리지 않는다. 시간은 sound 의 scramble(0.8초 점화)에 맞췄다 [잠정].
import type * as HangarArtModule from '../hangar/hangarArt';
import type * as CraftViewModule from '../hangar/craftView';
import type { CraftPicture, CraftPictureLook } from '../hangar/craftView';

/** 발진 장면 길이(초) [잠정] */
export const HANGAR_SEC = 1.9;

export interface StageCraft {
  look: CraftPictureLook;
  /** 기체 이름 */
  name: string;
  /** 파일럿 호출부호 (없으면 null) */
  pilot: string | null;
}

/** 격납고 그림 모듈 (발진할 때 불러온다) */
export interface HangarArtKit {
  art: typeof HangarArtModule;
  view: typeof CraftViewModule;
}

const DOOR_OPEN = [0.1, 0.7] as const;
/** 점화: scramble 소리의 굉음(0.8초)에 맞춘다 */
const IGNITE = 0.8;
/** 점화 뒤 문에 닿기까지 */
const ROLL_SEC = 0.65;
/** 2·3번기가 늦게 출발하는 몫 */
const WING_DELAY = 0.1;
const FADE_FROM = 1.6;
/** 발진하는 기체를 뒤에서 보는 시점: 기수가 화면 위(벽의 문 쪽) */
const LAUNCH_CAM = { heading: 270, elevation: 42, zoom: 2 };
/** 기체가 서는 바닥 높이(그림 px) */
const FLOOR_Y = 150;

function toCanvas(p: Pick<CraftPicture, 'w' | 'h' | 'data'>): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, p.w);
  c.height = Math.max(1, p.h);
  const ctx = c.getContext('2d');
  if (ctx && p.w > 0 && p.h > 0) {
    const img = ctx.createImageData(p.w, p.h);
    img.data.set(p.data);
    ctx.putImageData(img, 0, 0);
  }
  return c;
}

interface BakedCraft {
  body: HTMLCanvasElement;
  shadow: HTMLCanvasElement;
  ox: number;
  oy: number;
  sox: number;
  soy: number;
}

interface Baked {
  w: number;
  open: HTMLCanvasElement;
  closed: HTMLCanvasElement;
  crafts: BakedCraft[];
  centers: number[];
  /** 칸마다 나가는 기체 (편대장이 가운데 칸) */
  order: number[];
}

export class LaunchStage {
  readonly root: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D | null;
  private baked: Baked | null = null;
  /** 굽는 데 걸린 시간(ms, 검증·기록용) */
  bakeMs = 0;

  constructor(
    private readonly crafts: readonly StageCraft[],
    private readonly kit: HangarArtKit | null,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'launch-stage';
    this.root.setAttribute('aria-hidden', 'true');
    this.canvas = document.createElement('canvas');
    this.g = this.canvas.getContext('2d');
    const cap = document.createElement('div');
    cap.className = 'launch-cap';
    const head = document.createElement('b');
    head.textContent = '■ 긴급 발진 · 요격기 격납고';
    cap.append(head);
    crafts.forEach((c, i) => {
      const line = document.createElement('span');
      line.textContent = `${i === 0 ? '편대장' : `${i + 1}번기`} · ${c.name}${c.pilot ? ` · ${c.pilot}` : ''}`;
      cap.append(line);
    });
    const skip = document.createElement('small');
    skip.className = 'launch-skip';
    skip.textContent = '아무 키나 누르면 건너뜀';
    this.root.append(this.canvas, cap, skip);
  }

  /**
   * 장면을 미리 굽는다 (문 닫힌 격납고·열린 격납고·기체 그림). 지도 폭에 맞춰 그림 폭을 정한다.
   * 격납고 그림 모듈이 없으면 굽지 않고 어두운 바탕과 글만 보인다.
   */
  prepare(viewW: number): void {
    const kit = this.kit;
    if (!kit || this.crafts.length === 0) return;
    const t0 = performance.now();
    const { art, view } = kit;
    const w = Math.max(art.HANGAR_MIN_W, Math.round(viewW / 2));
    const bays = (door: number): HangarArtModule.HangarBayView[] => this.crafts.map((c) => ({ state: 'ready', look: c.look, door }));
    const open = toCanvas(art.renderHangarBackground(w, bays(1)));
    const closed = toCanvas(art.renderHangarBackground(w, bays(0)));
    const crafts = this.crafts.map((c) => {
      const body = view.renderCraftPicture(c.look, LAUNCH_CAM);
      const shadow = view.renderCraftShadow(c.look, LAUNCH_CAM);
      return { body: toCanvas(body), shadow: toCanvas(shadow), ox: body.ox, oy: body.oy, sox: shadow.ox, soy: shadow.oy };
    });
    const n = this.crafts.length;
    const order = n === 3 ? [1, 0, 2] : this.crafts.map((_, i) => i);
    this.baked = { w, open, closed, crafts, centers: art.bayCenters(w, n), order };
    this.bakeMs = performance.now() - t0;
  }

  /** t 초 시점의 장면 (0 ~ HANGAR_SEC) */
  draw(t: number): void {
    const g = this.g;
    const W = this.root.clientWidth;
    const H = this.root.clientHeight;
    if (!g || W === 0 || H === 0) return;
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#07090d';
    g.fillRect(0, 0, W, H);
    if (this.baked && this.kit) this.drawHangar(g, this.baked, this.kit, W, H, t);
    this.root.style.opacity = t < FADE_FROM ? '1' : Math.max(0, 1 - (t - FADE_FROM) / (HANGAR_SEC - FADE_FROM)).toFixed(3);
  }

  private drawHangar(g: CanvasRenderingContext2D, b: Baked, kit: HangarArtKit, W: number, H: number, t: number): void {
    const { HANGAR_H, HANGAR_WALL, DOOR_W, DOOR_H } = kit.art;
    const doorTop = HANGAR_WALL - DOOR_H;
    // 그림을 지도 폭에 맞추고 세로 가운데에 놓는다. 점화 직후 살짝 흔들린다
    const s = W / b.w;
    const shake = t > IGNITE && t < IGNITE + 0.45 ? Math.round(Math.sin(t * 90) * 2) : 0;
    const top = Math.round((H - HANGAR_H * s) / 2) + shake;
    g.setTransform(s, 0, 0, s, 0, top);
    g.drawImage(b.open, 0, 0);
    // 발진문: 닫힌 그림의 문짝 아래쪽을 위로 말아 올린다 (격납고 그림의 문과 같은 방식)
    const doorK = Math.min(1, Math.max(0, (t - DOOR_OPEN[0]) / (DOOR_OPEN[1] - DOOR_OPEN[0])));
    const shut = Math.round(DOOR_H * (1 - doorK));
    for (const cx of b.centers) {
      const x = cx - DOOR_W / 2;
      if (shut > 0) g.drawImage(b.closed, x, doorTop + DOOR_H - shut, DOOR_W, shut, x, doorTop, DOOR_W, shut);
    }
    // 경광등: 문 위 양옆이 붉게 번쩍인다
    const beacon = 0.5 + 0.5 * Math.sin(t * 16);
    g.fillStyle = `rgba(255, 102, 104, ${(0.25 + beacon * 0.6).toFixed(3)})`;
    for (const cx of b.centers) {
      g.fillRect(cx - DOOR_W / 2 - 10, doorTop - 8, 4, 4);
      g.fillRect(cx + DOOR_W / 2 + 6, doorTop - 8, 4, 4);
    }
    // 기체: 바닥에서 문 안쪽으로 달려가며 작아진다. 벽에 닿는 부분은 가린다(문 구멍과 바닥만 보인다)
    b.order.forEach((ci, bay) => {
      const c = b.crafts[ci];
      const cx = b.centers[bay];
      if (!c || cx === undefined) return;
      const tt = Math.max(0, t - IGNITE - WING_DELAY * ci);
      const k = (tt / ROLL_SEC) ** 2;
      if (k >= 1.2) return;
      const y = FLOOR_Y - (FLOOR_Y - (doorTop + DOOR_H - 6)) * Math.min(1.2, k);
      const scale = 1 - 0.55 * Math.min(1, k);
      g.save();
      g.beginPath();
      g.rect(0, HANGAR_WALL, b.w, HANGAR_H - HANGAR_WALL);
      g.rect(cx - DOOR_W / 2, doorTop, DOOR_W, DOOR_H);
      g.clip();
      // 그림자는 바닥에서만 (달려가면 옅어진다)
      g.globalAlpha = Math.max(0, 0.55 * (1 - k));
      g.drawImage(c.shadow, Math.round(cx - c.sox * scale + 4), Math.round(FLOOR_Y + 2 - c.soy * scale), c.shadow.width * scale, c.shadow.height * scale);
      g.globalAlpha = 1;
      // 엔진 불꽃 (점화 전에는 작게 예열)
      const power = t < IGNITE ? Math.max(0, (t - 0.3) / 0.5) * 0.35 : 1;
      if (power > 0) {
        const flick = Math.floor(t * 24) % 2;
        const fw = Math.max(2, Math.round(8 * scale));
        const fh = Math.round((6 + 14 * power + flick * 3) * scale);
        const fy = Math.round(y + (c.body.height - c.oy) * scale * 0.6);
        g.fillStyle = 'rgba(255, 159, 67, 0.85)';
        g.fillRect(Math.round(cx - fw / 2), fy, fw, fh);
        g.fillStyle = '#fff3d6';
        g.fillRect(Math.round(cx - fw / 4), fy, Math.max(1, Math.round(fw / 2)), Math.round(fh * 0.55));
      }
      g.drawImage(c.body, Math.round(cx - c.ox * scale), Math.round(y - c.oy * scale), c.body.width * scale, c.body.height * scale);
      g.restore();
    });
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
}
