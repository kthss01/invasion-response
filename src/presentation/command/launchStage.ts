// 요격기 발진 장면 (결정 88): 지휘소 지도 위에 덮는 위에서 내려다본 격납고 출격구.
// 출격구 문이 열리고 → 엔진 점화 → 편대가 활주해 문 밖으로 빠져나간다. 그림만 그리고 규칙은 건드리지 않는다.
// 기체 그림은 공중전과 같은 AirArt 를 쓴다(공중전 모듈을 불러올 수 없으면 단순한 표식으로 그린다).
// 격납고의 색·바닥·문 모양은 air-combat 의 격납고 메뉴(결정 89)가 나오면 맞춘다 [잠정].
import type { AirArt, CraftLook } from '../air/airSprites';

/** 발진 장면 길이(초) [잠정] */
export const HANGAR_SEC = 1.9;

export interface StageCraft {
  look: CraftLook;
  /** 기체 이름 */
  name: string;
  /** 파일럿 호출부호 (없으면 null) */
  pilot: string | null;
}

const UP = -Math.PI / 2;
const DOOR_OPEN = [0.12, 0.7] as const;
const IGNITE = 0.62;
const ROLL_SEC = 1.05;
const FADE_FROM = 1.6;

export class LaunchStage {
  readonly root: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D | null;

  constructor(
    private readonly crafts: readonly StageCraft[],
    private readonly art: AirArt | null,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'launch-stage';
    this.root.setAttribute('aria-hidden', 'true');
    this.canvas = document.createElement('canvas');
    this.g = this.canvas.getContext('2d');
    const cap = document.createElement('div');
    cap.className = 'launch-cap';
    const head = document.createElement('b');
    head.textContent = '■ 긴급 발진 · 요격기 격납고 1번 출격구';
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
    // 문이 열릴 때·이륙할 때 살짝 흔들린다
    const shake = t > IGNITE && t < IGNITE + 0.5 ? Math.sin(t * 90) * 2 : 0;
    g.translate(0, Math.round(shake));
    const doorK = Math.min(1, Math.max(0, (t - DOOR_OPEN[0]) / (DOOR_OPEN[1] - DOOR_OPEN[0])));
    this.drawBay(g, W, H, t, doorK);
    this.drawCrafts(g, W, H, t);
    this.drawDoor(g, W, H, doorK);
    this.root.style.opacity = t < FADE_FROM ? '1' : Math.max(0, 1 - (t - FADE_FROM) / (HANGAR_SEC - FADE_FROM)).toFixed(3);
  }

  /** 격납고 바닥: 판, 활주 차선, 양옆 벽과 경고 줄무늬, 차선 유도등 */
  private drawBay(g: CanvasRenderingContext2D, W: number, H: number, t: number, doorK: number): void {
    const doorH = Math.round(H * 0.16);
    // 문 너머 하늘 (문이 열리면 보인다)
    const sky = g.createLinearGradient(0, 0, 0, doorH);
    sky.addColorStop(0, '#9fd0ff');
    sky.addColorStop(1, '#3d6f9a');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, doorH);
    // 바닥
    g.fillStyle = '#12181d';
    g.fillRect(0, doorH, W, H - doorH);
    g.fillStyle = '#182129';
    const plate = 48;
    for (let y = doorH; y < H; y += plate) for (let x = (W / 2) % plate; x < W; x += plate) g.fillRect(Math.round(x), Math.round(y), plate - 3, plate - 3);
    // 활주 차선
    const laneW = Math.min(W * 0.46, 420);
    const lx = W / 2 - laneW / 2;
    g.fillStyle = '#0d1216';
    g.fillRect(lx, doorH, laneW, H - doorH);
    g.fillStyle = '#e8c35a';
    g.fillRect(lx, doorH, 4, H - doorH);
    g.fillRect(lx + laneW - 4, doorH, 4, H - doorH);
    // 가운데 점선
    g.fillStyle = 'rgba(232, 244, 255, 0.55)';
    for (let y = doorH + 10; y < H; y += 34) g.fillRect(W / 2 - 2, y, 4, 18);
    // 유도등: 점화 뒤 문 쪽으로 달려간다
    const chase = t > IGNITE ? ((t - IGNITE) * 6) % 1 : -1;
    for (let i = 0; i < 9; i++) {
      const y = H - 24 - i * ((H - doorH - 40) / 8);
      const lit = chase >= 0 && Math.abs(i / 8 - chase) < 0.12;
      g.fillStyle = lit ? '#fff2b0' : 'rgba(255, 209, 102, 0.35)';
      g.fillRect(lx - 14, y - 3, 6, 6);
      g.fillRect(lx + laneW + 8, y - 3, 6, 6);
    }
    // 양옆 벽과 경고 줄무늬
    const wallW = Math.max(18, (W - laneW) / 2 - 90);
    for (const x0 of [0, W - wallW]) {
      g.fillStyle = '#0a0e11';
      g.fillRect(x0, doorH, wallW, H - doorH);
      for (let y = doorH; y < H; y += 16) {
        g.fillStyle = (y / 16) % 2 < 1 ? '#e8c35a' : '#1a1a12';
        g.fillRect(x0 === 0 ? wallW - 8 : x0, y, 8, 16);
      }
    }
    // 문 옆 경광등
    const beacon = 0.5 + 0.5 * Math.sin(t * 14);
    g.fillStyle = `rgba(255, 93, 108, ${(0.35 + beacon * 0.65).toFixed(3)})`;
    g.fillRect(lx - 34, doorH + 10, 14, 14);
    g.fillRect(lx + laneW + 20, doorH + 10, 14, 14);
    if (doorK > 0 && doorK < 1) {
      g.fillStyle = `rgba(255, 93, 108, ${(0.12 * beacon).toFixed(3)})`;
      g.fillRect(0, doorH, W, H - doorH);
    }
  }

  /** 출격구 문: 두 짝이 좌우로 열린다 (빗금 무늬) */
  private drawDoor(g: CanvasRenderingContext2D, W: number, H: number, doorK: number): void {
    const doorH = Math.round(H * 0.16);
    const half = W / 2;
    const open = half * doorK;
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? -open : half + open;
      g.fillStyle = '#26323b';
      g.fillRect(x0, 0, half, doorH);
      g.fillStyle = '#e8c35a';
      for (let i = -2; i < half / 18 + 2; i++) {
        const x = x0 + i * 18;
        g.beginPath();
        g.moveTo(x, doorH - 4);
        g.lineTo(x + 9, doorH - 4);
        g.lineTo(x + 17, doorH - 14);
        g.lineTo(x + 8, doorH - 14);
        g.closePath();
        g.fill();
      }
      g.fillStyle = '#0a0e11';
      g.fillRect(side < 0 ? x0 + half - 6 : x0, 0, 6, doorH);
    }
    g.fillStyle = '#0a0e11';
    g.fillRect(0, doorH - 3, W, 3);
  }

  private drawCrafts(g: CanvasRenderingContext2D, W: number, H: number, t: number): void {
    const n = this.crafts.length;
    const startY = H * 0.74;
    const dist = startY + 140;
    for (let i = n - 1; i >= 0; i--) {
      const c = this.crafts[i];
      const side = i === 0 ? 0 : i === 1 ? -1 : 1;
      const delay = i === 0 ? 0 : 0.14;
      const x = W / 2 + side * Math.min(110, W * 0.1);
      const y0 = startY + (i === 0 ? 0 : 70);
      const tt = Math.max(0, t - IGNITE - delay);
      const d = Math.min(dist + 200, dist * (tt / ROLL_SEC) ** 2);
      const y = y0 - d;
      if (y < -120) continue;
      const power: 0 | 1 | 2 = t < IGNITE ? 0 : tt < 0.25 ? 1 : 2;
      const look: CraftLook = { ...c.look, heading: UP };
      if (this.art) {
        const scale = Math.max(0.6, Math.min(1, H / 640));
        this.art.craft(g, look, x + 10, y + 18, 'shadow', scale);
        if (t >= IGNITE - 0.1) this.art.flame(g, look, power, t, x, y);
        this.art.craft(g, look, x, y, 'normal', scale);
      } else {
        this.drawFallback(g, x, y, power, t);
      }
    }
  }

  /** 공중전 그림을 못 불러왔을 때의 단순한 요격기 */
  private drawFallback(g: CanvasRenderingContext2D, x: number, y: number, power: number, t: number): void {
    g.save();
    g.translate(Math.round(x), Math.round(y));
    g.scale(3, 3);
    if (power > 0) {
      g.fillStyle = Math.floor(t * 20) % 2 ? '#ffd166' : '#ff9f43';
      g.fillRect(-2, 8, 4, 3 + power * 3);
    }
    g.fillStyle = '#05080a';
    g.fillRect(-3, -10, 6, 19);
    g.fillRect(-10, -1, 20, 6);
    g.fillStyle = '#9fd0ff';
    g.fillRect(-2, -9, 4, 17);
    g.fillRect(-9, 0, 18, 4);
    g.fillStyle = '#ffd166';
    g.fillRect(-1, -9, 2, 3);
    g.restore();
  }
}
