// 타이틀 배경: 어두운 상황판(픽셀 점 지도) 위로 본부에서 도는 레이더 빔, 빔이 지나갈 때 밝아지는 외계 신호.
// 지휘소 지도와 같은 자체 지도 데이터(command/geo.ts)를 어둡게 쓴다. 원작 타이틀의 지구본 연출은 쓰지 않는다.
// 결정적: 신호 위치·주기는 고정값이다(Math.random 미사용).
import { GRID_COLS, GRID_ROWS, landGrid, lonLatToGrid } from '../command/geo';

const CELL = 3;
/** 16:9 저해상도 캔버스 (CSS 로 화면을 덮고 pixelated 로 키운다) */
export const BACKDROP_W = 640;
export const BACKDROP_H = 360;
const OX = Math.round((BACKDROP_W - GRID_COLS * CELL) / 2);
const OY = Math.round((BACKDROP_H - GRID_ROWS * CELL) / 2) + 20;

type LonLat = readonly [lon: number, lat: number];

/** 레이더 중심 (본부, 동아시아 경위도) */
const HQ: LonLat = [116, 42];
/** 외계 신호가 뜨는 곳 (중동·동유럽·남미 동부·북미 서부·남아프리카·오세아니아) */
const BLIPS: readonly LonLat[] = [
  [48, 27],
  [38, 53],
  [-45, -12],
  [-114, 46],
  [25, -18],
  [134, -24],
];

function at([lon, lat]: LonLat): { x: number; y: number } {
  const p = lonLatToGrid(lon, lat);
  return { x: OX + p.x * CELL, y: OY + p.y * CELL };
}

export class TitleBackdrop {
  readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D | null;
  private readonly base: HTMLCanvasElement;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'title-backdrop';
    this.canvas.width = BACKDROP_W;
    this.canvas.height = BACKDROP_H;
    this.canvas.setAttribute('aria-hidden', 'true');
    this.g = this.canvas.getContext('2d');
    this.base = document.createElement('canvas');
    this.base.width = BACKDROP_W;
    this.base.height = BACKDROP_H;
    this.bake();
  }

  private bake(): void {
    const g = this.base.getContext('2d');
    if (!g) return;
    g.fillStyle = '#05090c';
    g.fillRect(0, 0, BACKDROP_W, BACKDROP_H);
    // 화면 전체 좌표 격자 (군사 상황판)
    g.fillStyle = '#0c1a20';
    for (let x = 0; x < BACKDROP_W; x += 32) g.fillRect(x, 0, 1, BACKDROP_H);
    for (let y = 0; y < BACKDROP_H; y += 32) g.fillRect(0, y, BACKDROP_W, 1);
    const land = landGrid();
    g.fillStyle = '#020405';
    land.forEach((l, i) => {
      if (!l) return;
      g.fillRect(OX + (i % GRID_COLS) * CELL - 2, OY + Math.floor(i / GRID_COLS) * CELL - 2, CELL + 4, CELL + 4);
    });
    g.fillStyle = '#1d3b33';
    land.forEach((l, i) => {
      if (!l) return;
      g.fillRect(OX + (i % GRID_COLS) * CELL, OY + Math.floor(i / GRID_COLS) * CELL, CELL - 1, CELL - 1);
    });
  }

  /** t: 실시간 초. still 이면 움직임 없이 한 장면만 그린다(움직임 줄이기) */
  draw(t: number, still = false): void {
    const g = this.g;
    if (!g) return;
    const time = still ? 1.2 : t;
    g.imageSmoothingEnabled = false;
    g.drawImage(this.base, 0, 0);
    const c = at(HQ);
    const sweep = (time * 0.9) % (Math.PI * 2);
    // 동심원 거리 고리
    g.strokeStyle = 'rgba(108, 240, 138, 0.16)';
    g.lineWidth = 1;
    for (let r = 60; r <= 420; r += 60) {
      g.beginPath();
      g.arc(c.x, c.y, r, 0, Math.PI * 2);
      g.stroke();
    }
    // 레이더 빔: 꼬리가 옅어지는 부채꼴
    for (let i = 0; i < 18; i++) {
      const a0 = sweep - (i + 1) * 0.05;
      g.fillStyle = `rgba(108, 240, 138, ${(0.16 * (1 - i / 18)).toFixed(3)})`;
      g.beginPath();
      g.moveTo(c.x, c.y);
      g.arc(c.x, c.y, 480, a0, a0 + 0.05);
      g.closePath();
      g.fill();
    }
    // 외계 신호: 빔이 지나간 직후 가장 밝고 서서히 사라진다
    BLIPS.forEach((ll, i) => {
      const p = at(ll);
      const ang = Math.atan2(p.y - c.y, p.x - c.x);
      const since = (((sweep - ang) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const glow = Math.max(0, 1 - since / 3.5);
      const pulse = 0.25 + glow * 0.75;
      const wob = still ? 0 : Math.round(Math.sin(time * 1.3 + i) * 2);
      g.fillStyle = '#020405';
      g.fillRect(p.x - 4 + wob, p.y - 4, 9, 9);
      g.fillStyle = `rgba(255, 93, 108, ${pulse.toFixed(3)})`;
      g.fillRect(p.x - 3 + wob, p.y - 3, 7, 7);
      g.fillStyle = `rgba(255, 220, 220, ${(glow * 0.9).toFixed(3)})`;
      g.fillRect(p.x - 1 + wob, p.y - 1, 3, 3);
    });
    // 본부 표지
    g.fillStyle = '#020405';
    g.fillRect(c.x - 5, c.y - 5, 11, 11);
    g.fillStyle = '#ffb547';
    g.fillRect(c.x - 3, c.y - 3, 7, 7);
  }
}
