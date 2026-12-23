// 지구 상황판 지도 캔버스: 픽셀 점 지도(평면 도법) 위에 푸른 발광 해안선·지역 경계·옅은 경위선·주사선을 그리는
// 홀로그램 상황판이다(결정 57, docs/design/10-art-direction.md 2절). 위험한 경보 카드가 떠 있는 동안만 붉은 배색으로 바뀐다.
// 공포 4·5 지역은 빗금(주황·빨강)으로 보인다. 글자·핀·비행체 표지처럼 눌러야 하는 것은 DOM(view.ts)에 둔다.
// 3D 지구본은 만들지 않는다. 원작 지구 화면의 그림·배치는 따라 하지 않는다.
import { CELL_DEG, CELL_LAT_DEG, GRID_COLS, GRID_ROWS, MAP_LAT_TOP, landGrid, regionGrid } from './geo';
import { HOURS_PER_DAY, type CommandViewModel, type PanicLevel, type RegionView } from './model';

/** 격자 한 칸의 캔버스 픽셀 수 */
export const CELL_PX = 3;
export const MAP_W = GRID_COLS * CELL_PX;
export const MAP_H = GRID_ROWS * CELL_PX;

/** 공포 단계별 색 (범례·이름표 막대와 같다) [잠정] */
export const PANIC_COLORS: Record<PanicLevel, string> = {
  0: '#2f8a63',
  1: '#46a06a',
  2: '#9aa83f',
  3: '#d19a35',
  4: '#e0702f',
  5: '#e5414f',
};

/** 홀로그램 배색. 평소 = 푸른빛, 경보 = 붉은빛 [잠정] */
interface HoloPalette {
  ocean: string;
  grid: string;
  gridMajor: string;
  land: string;
  landHi: string;
  border: string;
  coast: string;
  glow: string;
  left: string;
  sweep: string;
}

const HOLO: HoloPalette = {
  ocean: '#040a14',
  grid: '#0c1d33',
  gridMajor: '#143052',
  land: '#123c6e',
  landHi: '#174a86',
  border: '#3d8fe0',
  coast: '#7fd0ff',
  glow: 'rgba(90, 180, 255, 0.9)',
  left: '#3a4250',
  sweep: '90, 180, 255',
};

const ALARM: HoloPalette = {
  ocean: '#10050a',
  grid: '#2a0d14',
  gridMajor: '#3d1220',
  land: '#6a1c2a',
  landHi: '#842636',
  border: '#d0485a',
  coast: '#ff8a94',
  glow: 'rgba(255, 80, 96, 0.9)',
  left: '#40343a',
  sweep: '255, 90, 104',
};

/** 공포 4·5 빗금 색 */
const PANIC_HATCH: Partial<Record<PanicLevel, string>> = { 4: '#e0702f', 5: '#ff5d6c' };
const DARK = '#030607';
/** 위성 탐지 원 (청록 = 아군, 10 3절) */
const SAT_RING = 'rgba(127, 224, 255, 0.6)';
const SAT_FILL = 'rgba(127, 224, 255, 0.06)';
/** 위성 탐지 원의 세로 비율 (지도가 남북으로 1.25배 늘어난 만큼 덜 납작하게) */
const SAT_RING_Y = 0.78;

/** 지역 표지 위치 (0~1 비율 좌표). DOM 표지 배치에 쓴다 */
export function regionAnchor(vm: CommandViewModel, regionId: string): { x: number; y: number } | null {
  const r = vm.regions.find((x) => x.id === regionId);
  return r ? { x: r.mapX, y: r.mapY } : null;
}

export class WorldMap {
  readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D | null;
  private readonly base: HTMLCanvasElement;
  private baseKey = '';
  private regionIds: string[] = [];
  private regionKeys: string[] = [];
  private cells: Int16Array = new Int16Array(0);
  /** 지역별 칸 목록 (선택 강조용) */
  private regionCells: number[][] = [];
  private alarm = false;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'geo-canvas';
    this.canvas.width = MAP_W;
    this.canvas.height = MAP_H;
    this.canvas.setAttribute('aria-label', '지구 상황판 지도');
    this.g = this.canvas.getContext('2d');
    this.base = document.createElement('canvas');
    this.base.width = MAP_W;
    this.base.height = MAP_H;
  }

  /** 화면 좌표 → 지역 ID (바다·알 수 없는 곳은 null) */
  regionAt(clientX: number, clientY: number): string | null {
    const r = this.canvas.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return null;
    const cx = Math.floor(((clientX - r.left) / r.width) * GRID_COLS);
    const cy = Math.floor(((clientY - r.top) / r.height) * GRID_ROWS);
    if (cx < 0 || cy < 0 || cx >= GRID_COLS || cy >= GRID_ROWS) return null;
    // 해안 근처를 눌러도 잡히도록 주변 1칸까지 본다
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= GRID_COLS || y >= GRID_ROWS) continue;
      const idx = this.cells[y * GRID_COLS + x];
      if (idx >= 0) return this.regionIds[idx] ?? null;
    }
    return null;
  }

  private ensureRegions(regions: readonly RegionView[]): void {
    const ids = regions.map((r) => `${r.id}@${r.mapX.toFixed(4)},${r.mapY.toFixed(4)}`);
    if (ids.join('|') === this.regionKeys.join('|') && this.cells.length > 0) return;
    this.regionKeys = ids;
    this.regionIds = regions.map((r) => r.id);
    this.cells = regionGrid(regions);
    this.regionCells = ids.map(() => []);
    this.cells.forEach((v, i) => v >= 0 && this.regionCells[v].push(i));
    this.baseKey = '';
  }

  /** 지형 바탕(바다·경위선·땅·경계·발광 해안선)은 공포·이탈·경보 상태가 바뀔 때만 다시 굽는다 */
  private ensureBase(vm: CommandViewModel, alarm: boolean): void {
    const key = `${alarm ? 'A' : 'H'}|${vm.regions.map((r) => `${r.id}:${r.panic}:${r.left ? 1 : 0}`).join(',')}`;
    if (key === this.baseKey) return;
    this.baseKey = key;
    const g = this.base.getContext('2d');
    if (!g) return;
    const pal = alarm ? ALARM : HOLO;
    const land = landGrid();
    const P = CELL_PX;
    g.shadowBlur = 0;
    g.fillStyle = pal.ocean;
    g.fillRect(0, 0, MAP_W, MAP_H);
    // 경위선: 15도마다 옅은 점선, 30도마다 조금 밝게
    for (let lon = -165; lon < 180; lon += 15) {
      const x = Math.round(((lon + 180) / CELL_DEG) * P);
      g.fillStyle = lon % 30 === 0 ? pal.gridMajor : pal.grid;
      for (let y = 0; y < MAP_H; y += 4) g.fillRect(x, y, 1, 2);
    }
    for (let lat = 75; lat > -60; lat -= 15) {
      const y = Math.round(((MAP_LAT_TOP - lat) / CELL_LAT_DEG) * P);
      g.fillStyle = lat % 30 === 0 ? pal.gridMajor : pal.grid;
      for (let x = 0; x < MAP_W; x += 4) g.fillRect(x, y, 2, 1);
    }
    const regionById = new Map(vm.regions.map((r) => [r.id, r]));
    const isLand = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < GRID_COLS && y < GRID_ROWS && land[y * GRID_COLS + x] !== null;
    const coast: number[] = [];
    // 땅: 칸마다 점 하나 (픽셀 점 지도). 지역 경계는 밝은 선, 이탈 지역은 회색, 공포 4·5 는 빗금
    for (let i = 0; i < land.length; i++) {
      if (!land[i]) continue;
      const cx = i % GRID_COLS;
      const cy = Math.floor(i / GRID_COLS);
      if (!isLand(cx - 1, cy) || !isLand(cx + 1, cy) || !isLand(cx, cy - 1) || !isLand(cx, cy + 1)) {
        coast.push(i);
        continue;
      }
      const idx = this.cells[i];
      const region = idx >= 0 ? regionById.get(this.regionIds[idx]) : undefined;
      const right = cx + 1 < GRID_COLS ? this.cells[i + 1] : idx;
      const down = cy + 1 < GRID_ROWS ? this.cells[i + GRID_COLS] : idx;
      const border = (right >= 0 && right !== idx) || (down >= 0 && down !== idx);
      let color = region?.left ? pal.left : (cx + cy) % 2 === 0 ? pal.landHi : pal.land;
      const hatch = region && !region.left ? PANIC_HATCH[region.panic] : undefined;
      if (hatch && (cx + cy) % 3 === 0) color = hatch;
      if (border) color = pal.border;
      g.fillStyle = color;
      g.fillRect(cx * P, cy * P, P - 1, P - 1);
    }
    // 발광 해안선: 번짐을 먼저 한 번 깔고, 그 위에 선명한 선
    g.fillStyle = pal.coast;
    g.shadowColor = pal.glow;
    g.shadowBlur = 6;
    for (const i of coast) g.fillRect((i % GRID_COLS) * P, Math.floor(i / GRID_COLS) * P, P - 1, P - 1);
    g.shadowBlur = 0;
    for (const i of coast) g.fillRect((i % GRID_COLS) * P, Math.floor(i / GRID_COLS) * P, P - 1, P - 1);
  }

  /**
   * 한 프레임 그리기. hour 는 캠페인 시각(밤낮 경계), t 는 실시간 초(깜빡임·궤도 애니메이션).
   */
  draw(vm: CommandViewModel, selectedRegionId: string | null, t: number, opts: { alarm?: boolean; still?: boolean } = {}): void {
    const g = this.g;
    if (!g) return;
    this.alarm = !!opts.alarm;
    this.ensureRegions(vm.regions);
    this.ensureBase(vm, this.alarm);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.base, 0, 0);
    this.drawNight(g, vm.clock.hour);
    if (!opts.still) this.drawSweep(g, t);
    this.drawSatellites(g, vm, opts.still ? 0 : t);
    this.drawSelection(g, selectedRegionId, opts.still ? 0 : t);
    this.drawContactTrails(g, vm, opts.still ? 0 : t);
  }

  /** 위에서 아래로 천천히 내려가는 감시 주사선 (움직임 줄이기면 그리지 않는다) */
  private drawSweep(g: CanvasRenderingContext2D, t: number): void {
    const rgb = (this.alarm ? ALARM : HOLO).sweep;
    const y = Math.floor((t * 38) % (MAP_H + 40)) - 20;
    for (let k = 0; k < 14; k++) {
      g.fillStyle = `rgba(${rgb}, ${(0.12 * (1 - k / 14)).toFixed(3)})`;
      g.fillRect(0, y - k * 2, MAP_W, 2);
    }
    g.fillStyle = `rgba(${rgb}, 0.35)`;
    g.fillRect(0, y, MAP_W, 1);
  }

  /** 밤 그늘: 태양 경도에서 멀수록 어둡게. 열(칸) 단위로 그려 픽셀 느낌을 유지한다 */
  private drawNight(g: CanvasRenderingContext2D, hour: number): void {
    const hourOfDay = ((hour % HOURS_PER_DAY) + HOURS_PER_DAY) % HOURS_PER_DAY;
    const sunLon = (12 - hourOfDay) * 15;
    for (let cx = 0; cx < GRID_COLS; cx++) {
      const lon = -180 + (cx + 0.5) * CELL_DEG;
      const d = Math.cos(((lon - sunLon) * Math.PI) / 180);
      if (d >= 0.05) continue;
      const a = Math.min(0.42, (0.05 - d) * 0.5);
      g.fillStyle = `rgba(2, 4, 12, ${a.toFixed(3)})`;
      g.fillRect(cx * CELL_PX, 0, CELL_PX, MAP_H);
    }
  }

  private drawSatellites(g: CanvasRenderingContext2D, vm: CommandViewModel, t: number): void {
    for (const r of vm.regions) {
      if (r.satellite === 'none' || r.left) continue;
      const a = { x: r.mapX, y: r.mapY };
      if (!a) continue;
      const x = a.x * MAP_W;
      const y = a.y * MAP_H;
      const launching = r.satellite === 'launching';
      if (launching && Math.floor(t * 2) % 2 === 0) continue;
      // 탐지 원: 점선 원 (픽셀 점으로 찍는다)
      const radius = 34;
      g.fillStyle = launching ? 'rgba(255, 209, 102, 0.75)' : SAT_RING;
      for (let i = 0; i < 40; i++) {
        if (i % 2 === 1) continue;
        const ang = (i / 40) * Math.PI * 2 + t * 0.15;
        g.fillRect(Math.round(x + Math.cos(ang) * radius) - 1, Math.round(y + Math.sin(ang) * radius * SAT_RING_Y) - 1, 3, 3);
      }
      if (launching) continue;
      // 옅은 탐지 영역
      g.fillStyle = SAT_FILL;
      g.beginPath();
      g.ellipse(x, y, radius, radius * SAT_RING_Y, 0, 0, Math.PI * 2);
      g.fill();
      // 궤도를 도는 위성 점 (외곽선 + 몸체)
      const ang = t * 0.9 + x * 0.01;
      const sx = Math.round(x + Math.cos(ang) * radius);
      const sy = Math.round(y + Math.sin(ang) * radius * SAT_RING_Y);
      g.fillStyle = DARK;
      g.fillRect(sx - 5, sy - 3, 11, 7);
      g.fillStyle = '#7fe0ff';
      g.fillRect(sx - 4, sy - 2, 3, 5);
      g.fillRect(sx + 2, sy - 2, 3, 5);
      g.fillStyle = '#f4f1e6';
      g.fillRect(sx - 1, sy - 1, 3, 3);
    }
  }

  private drawSelection(g: CanvasRenderingContext2D, selectedRegionId: string | null, t: number): void {
    if (!selectedRegionId) return;
    const idx = this.regionIds.indexOf(selectedRegionId);
    if (idx < 0) return;
    const cells = this.regionCells[idx];
    const pulse = 0.35 + 0.25 * Math.sin(t * 4);
    g.fillStyle = `rgba(255, 209, 102, ${pulse.toFixed(3)})`;
    for (const i of cells) {
      const cx = i % GRID_COLS;
      const cy = Math.floor(i / GRID_COLS);
      // 지역 가장자리 칸만 밝게 칠해 윤곽선을 만든다
      const edge =
        cx === 0 || cy === 0 || cx === GRID_COLS - 1 || cy === GRID_ROWS - 1 ||
        this.cells[i - 1] !== idx || this.cells[i + 1] !== idx || this.cells[i - GRID_COLS] !== idx || this.cells[i + GRID_COLS] !== idx;
      if (edge) g.fillRect(cx * CELL_PX - 1, cy * CELL_PX - 1, CELL_PX + 1, CELL_PX + 1);
    }
  }

  /** 비행체 진행 방향 꼬리 (표지는 DOM, 꼬리만 캔버스) */
  private drawContactTrails(g: CanvasRenderingContext2D, vm: CommandViewModel, t: number): void {
    for (const c of vm.contacts) {
      const a = regionAnchor(vm, c.regionId);
      if (!a) continue;
      const x = a.x * MAP_W + 20;
      const y = a.y * MAP_H - 16;
      // 꼬리는 진행 방향의 반대쪽으로 늘어진다
      const bx = -Math.cos(c.heading);
      const by = -Math.sin(c.heading);
      for (let i = 1; i <= 6; i++) {
        const alpha = 0.55 - i * 0.08 + 0.1 * Math.sin(t * 6 - i);
        g.fillStyle = `rgba(255, 93, 108, ${Math.max(0, alpha).toFixed(3)})`;
        g.fillRect(Math.round(x + bx * i * 5) - 1, Math.round(y + by * i * 5) - 1, 3, 3);
      }
    }
  }
}
