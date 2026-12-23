// 지구 상황판 지구본 캔버스 (결정 74): 푸른 홀로그램 지구본을 Canvas 2D 정사영으로 직접 그린다.
// - 대륙은 geo.ts 의 자체 윤곽을 격자 점으로 찍는다(픽셀 점 지구). 해안선은 발광선, 지역 경계는 밝은 점, 공포 4·5 는 빗금.
// - 낮과 밤(태양 경도), 밤의 도시 불빛, 위성 탐지 고리, 선택 지역 윤곽, 비행체 항로, 출격 궤적, 핀 연결선을 그린다.
// - 위험한 경보 카드가 떠 있는 동안만 붉은 배색(결정 57). 글자·핀·비행체 표지처럼 눌러야 하는 것은 DOM(view.ts)에 둔다.
// 게임을 3D 로 바꾸는 것이 아니라 이 화면의 표현이다. 3D 라이브러리·외부 지도 데이터는 쓰지 않는다. 원작 지구 화면의 그림·배치는 따르지 않는다.
import { CELL_DEG, CELL_LAT_DEG, GRID_COLS, GRID_ROWS, MAP_LAT_TOP, landGrid, lonLatToGrid, regionGrid } from './geo';
import {
  destination,
  greatCirclePoint,
  mapToLonLat,
  projectVec,
  sunLon,
  toVec,
  unproject,
  viewBasis,
  type GlobeFrame,
  type GlobeView,
  type ViewBasis,
} from './globe';
import type { CommandViewModel, ContactView, PanicLevel, RegionView } from './model';
import {
  HQ_RADAR_DEG,
  contactPosition,
  drawContactBlip,
  drawDetectLine,
  drawLock,
  drawPings,
  drawRadar,
  type DetectLine,
  type LockView,
  type Ping,
  type RadarSource,
} from './globeFx';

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
  oceanHi: string;
  grid: string;
  land: string;
  landHi: string;
  landNight: string;
  border: string;
  coast: string;
  /** 'r, g, b' — 대기 발광·주사선·해안 번짐 */
  glow: string;
  left: string;
}

const HOLO: HoloPalette = {
  ocean: '#03091a',
  oceanHi: '#0b2448',
  grid: 'rgba(80, 150, 230, 0.32)',
  land: '#1a4f8f',
  landHi: '#2163ad',
  landNight: '#0f2c52',
  border: '#56a6f0',
  coast: '#8fd8ff',
  glow: '90, 180, 255',
  left: '#3a4250',
};

const ALARM: HoloPalette = {
  ocean: '#12040a',
  oceanHi: '#3a0c18',
  grid: 'rgba(230, 90, 110, 0.32)',
  land: '#7a1f30',
  landHi: '#93283b',
  landNight: '#45111d',
  border: '#e0566a',
  coast: '#ff9aa2',
  glow: '255, 90, 104',
  left: '#40343a',
};

/** 공포 4·5 빗금 색 */
const PANIC_HATCH: Partial<Record<PanicLevel, string>> = { 4: '#e0702f', 5: '#ff5d6c' };
/** 밤의 도시 불빛 (차가운 어둠 속 따뜻한 빛, 10 2절) */
const CITY = '#ffcf7a';
const DARK = '#030607';
/** 위성 탐지 고리 (청록 = 아군, 10 3절) */
const SAT_RING = 'rgba(127, 224, 255, 0.75)';
/** 위성 탐지 반경 (도) [잠정] */
const SAT_RADIUS_DEG = 9;

/** 출격 궤적 (결정 74): 기지 → 목적지 대권, progress 0~1 */
export interface FlightView {
  kind: 'transport' | 'interceptor';
  from: { lon: number; lat: number };
  to: { lon: number; lat: number };
  progress: number;
  /** 편대 기체 수 (결정 88, 기본 1) */
  count?: number;
}

/** 핀 연결선: 지역 기준점 → 핀 상자 가장자리 (화면 px) */
export interface Leader {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

export interface GlobeDrawOptions {
  alarm?: boolean;
  /** 움직임 줄이기: 주사선·깜빡임·궤도 애니메이션 없이 */
  still?: boolean;
  selectedRegionId?: string | null;
  /** 떠 있는 사건 카드에 걸린 지역들: 윤곽을 깜박여 한눈에 보이게 */
  alertRegionIds?: readonly string[];
  flight?: FlightView | null;
  leaders?: readonly Leader[];
  /** 스캔 중: 본부·위성 레이더 빔이 돈다 (결정 88) */
  scan?: boolean;
  /** 새 상황이 벌어진 자리의 신호 고리 */
  pings?: readonly Ping[];
  /** 레이더 → 비행체 탐지선 */
  detect?: DetectLine | null;
  /** 요격기가 비행체를 조준 고정하는 꺾쇠 */
  lock?: LockView | null;
}

/** 레이더 자리: 본부 + 작동 중인 위성 (표시용, 탐지 규칙은 메타가 정한다) */
export function radarSources(vm: CommandViewModel): RadarSource[] {
  const out: RadarSource[] = [];
  for (const r of vm.regions) {
    if (r.left) continue;
    if (r.id === vm.hqRegionId) out.push({ ...regionLonLat(r), radiusDeg: HQ_RADAR_DEG, kind: 'hq' });
    if (r.satellite === 'active') out.push({ ...regionLonLat(r), radiusDeg: SAT_RADIUS_DEG, kind: 'satellite' });
  }
  return out;
}

/** 비행체의 지금 자리 (지역 둘레를 맴도는 표시 위치). 지역을 모르면 null */
export function contactLonLat(vm: CommandViewModel, c: ContactView, t: number): ({ lon: number; lat: number } & { bearing: number }) | null {
  const r = vm.regions.find((x) => x.id === c.regionId);
  return r ? contactPosition(regionLonLat(r), c.heading, t) : null;
}

/** 지역 기준점 경위도 */
export function regionLonLat(r: Pick<RegionView, 'mapX' | 'mapY'>): { lon: number; lat: number } {
  return mapToLonLat(r.mapX, r.mapY);
}

/**
 * 지구본 화면 점(캔버스 px) → 지역 인덱스 (regionGrid 칸 값). 지구본 밖·바다는 -1.
 * 해안 근처를 눌러도 잡히도록 주변 1칸까지 본다.
 */
export function regionIndexAtScreen(cells: Int16Array, sx: number, sy: number, view: GlobeView, frame: GlobeFrame): number {
  const ll = unproject(sx, sy, view, frame);
  if (!ll) return -1;
  const p = lonLatToGrid(ll.lon, ll.lat);
  const cx = Math.floor(p.x);
  const cy = Math.floor(p.y);
  for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = (cx + dx + GRID_COLS) % GRID_COLS;
    const y = cy + dy;
    if (y < 0 || y >= GRID_ROWS) continue;
    const idx = cells[y * GRID_COLS + x];
    if (idx >= 0) return idx;
  }
  return -1;
}

/** 땅 칸 데이터 (한 번만 만든다): 단위 벡터, 격자 위치, 해안 여부, 불빛 자리 */
interface LandPoints {
  n: number;
  vx: Float32Array;
  vy: Float32Array;
  vz: Float32Array;
  /** 평면 격자 칸 인덱스 */
  cell: Int32Array;
  coast: Uint8Array;
  city: Uint8Array;
  parity: Uint8Array;
}

let landPoints: LandPoints | null = null;

function buildLand(): LandPoints {
  if (landPoints) return landPoints;
  const land = landGrid();
  const isLand = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < GRID_COLS && y < GRID_ROWS && land[y * GRID_COLS + x] !== null;
  const idx: number[] = [];
  for (let i = 0; i < land.length; i++) if (land[i]) idx.push(i);
  const n = idx.length;
  const out: LandPoints = {
    n,
    vx: new Float32Array(n),
    vy: new Float32Array(n),
    vz: new Float32Array(n),
    cell: new Int32Array(n),
    coast: new Uint8Array(n),
    city: new Uint8Array(n),
    parity: new Uint8Array(n),
  };
  idx.forEach((i, k) => {
    const cx = i % GRID_COLS;
    const cy = Math.floor(i / GRID_COLS);
    const [x, y, z] = toVec(-180 + (cx + 0.5) * CELL_DEG, MAP_LAT_TOP - (cy + 0.5) * CELL_LAT_DEG);
    out.vx[k] = x;
    out.vy[k] = y;
    out.vz[k] = z;
    out.cell[k] = i;
    out.coast[k] = !isLand(cx - 1, cy) || !isLand(cx + 1, cy) || !isLand(cx, cy - 1) || !isLand(cx, cy + 1) ? 1 : 0;
    // 결정적 불빛 자리 (해시). Math.random 을 쓰지 않는다
    out.city[k] = Math.abs((cx * 73856093) ^ (cy * 19349663)) % 23 === 0 ? 1 : 0;
    out.parity[k] = (cx + cy) % 2;
  });
  landPoints = out;
  return out;
}

/** 경위선 점 (30도 간격, 3도마다 점) */
let graticule: Float32Array | null = null;
function buildGraticule(): Float32Array {
  if (graticule) return graticule;
  const pts: number[] = [];
  for (let lon = -180; lon < 180; lon += 30) for (let lat = -80; lat <= 80; lat += 3) pts.push(...toVec(lon, lat));
  for (let lat = -60; lat <= 60; lat += 30) for (let lon = -180; lon < 180; lon += 3) pts.push(...toVec(lon, lat));
  graticule = new Float32Array(pts);
  return graticule;
}

/** 색 묶음: 같은 색 점을 모아 한 번에 칠한다 (프레임 시간) */
class Buckets {
  private readonly map = new Map<string, number[]>();
  push(color: string, x: number, y: number): void {
    let a = this.map.get(color);
    if (!a) this.map.set(color, (a = []));
    a.push(x, y);
  }
  flush(g: CanvasRenderingContext2D, size: number): void {
    const h = size / 2;
    for (const [color, a] of this.map) {
      if (a.length === 0) continue;
      g.fillStyle = color;
      for (let i = 0; i < a.length; i += 2) g.fillRect(a[i] - h, a[i + 1] - h, size, size);
      a.length = 0;
    }
  }
}

export class WorldMap {
  readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D | null;
  private regionIds: string[] = [];
  private regionKeys = '';
  private cells: Int16Array = new Int16Array(0);
  /** 땅 점마다 지역 인덱스·경계 여부 */
  private pointRegion: Int16Array = new Int16Array(0);
  private pointBorder: Uint8Array = new Uint8Array(0);
  /** 지역별 윤곽 점 (선택 강조) */
  private regionEdge: number[][] = [];
  /** 지역별 위성 고리 점 (단위 벡터) */
  private satRings: Float32Array[] = [];
  private readonly buckets = new Buckets();
  private readonly glow = new Buckets();

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'geo-canvas';
    this.canvas.width = 720;
    this.canvas.height = 345;
    this.canvas.setAttribute('aria-label', '지구 작전 상황판 (끌어서 돌리기, 휠로 확대)');
    this.g = this.canvas.getContext('2d');
  }

  /** 캔버스 해상도를 화면 크기(px)에 맞춘다. 바뀌었으면 true */
  resize(w: number, h: number): boolean {
    const W = Math.max(1, Math.round(w));
    const H = Math.max(1, Math.round(h));
    if (this.canvas.width === W && this.canvas.height === H) return false;
    this.canvas.width = W;
    this.canvas.height = H;
    return true;
  }

  /** 보기 → 화면 위 지구본 자리. offsetX 는 브리핑이 열렸을 때 지구본을 옆으로 비키는 몫(px) */
  frameFor(view: GlobeView, offsetX = 0): GlobeFrame {
    const W = this.canvas.width;
    const H = this.canvas.height;
    const base = Math.min(H * 0.44, W * 0.3);
    return { cx: W / 2 + offsetX, cy: H / 2 + 4, r: base * view.zoom };
  }

  /** 화면(client) 좌표 → 지역 ID. 지구본 밖·바다는 null */
  regionAt(clientX: number, clientY: number, view: GlobeView, frame: GlobeFrame): string | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const sx = ((clientX - rect.left) / rect.width) * this.canvas.width;
    const sy = ((clientY - rect.top) / rect.height) * this.canvas.height;
    const idx = regionIndexAtScreen(this.cells, sx, sy, view, frame);
    return idx >= 0 ? (this.regionIds[idx] ?? null) : null;
  }

  private ensureRegions(regions: readonly RegionView[]): void {
    const key = regions.map((r) => `${r.id}@${r.mapX.toFixed(4)},${r.mapY.toFixed(4)}`).join('|');
    if (key === this.regionKeys && this.cells.length > 0) return;
    this.regionKeys = key;
    this.regionIds = regions.map((r) => r.id);
    this.cells = regionGrid(regions);
    const L = buildLand();
    this.pointRegion = new Int16Array(L.n);
    this.pointBorder = new Uint8Array(L.n);
    this.regionEdge = regions.map(() => []);
    for (let k = 0; k < L.n; k++) {
      const i = L.cell[k];
      const idx = this.cells[i];
      this.pointRegion[k] = idx;
      const cx = i % GRID_COLS;
      const cy = Math.floor(i / GRID_COLS);
      const right = this.cells[cy * GRID_COLS + ((cx + 1) % GRID_COLS)];
      const down = cy + 1 < GRID_ROWS ? this.cells[i + GRID_COLS] : idx;
      this.pointBorder[k] = (right >= 0 && right !== idx) || (down >= 0 && down !== idx) ? 1 : 0;
      if (idx < 0) continue;
      const left = this.cells[cy * GRID_COLS + ((cx - 1 + GRID_COLS) % GRID_COLS)];
      const up = cy > 0 ? this.cells[i - GRID_COLS] : -1;
      if (left !== idx || right !== idx || up !== idx || down !== idx || L.coast[k]) this.regionEdge[idx].push(k);
    }
    this.satRings = regions.map((r) => {
      const c = regionLonLat(r);
      const pts: number[] = [];
      for (let b = 0; b < 360; b += 9) {
        const d = destination(c, b, SAT_RADIUS_DEG);
        pts.push(...toVec(d.lon, d.lat));
      }
      return new Float32Array(pts);
    });
  }

  /**
   * 한 프레임 그리기. hour 는 캠페인 시각(밤낮), t 는 실시간 초(깜빡임·궤도 애니메이션).
   */
  draw(vm: CommandViewModel, view: GlobeView, f: GlobeFrame, t: number, opts: GlobeDrawOptions = {}): void {
    const g = this.g;
    if (!g) return;
    const pal = opts.alarm ? ALARM : HOLO;
    const still = !!opts.still;
    const T = still ? 0 : t;
    this.ensureRegions(vm.regions);
    const W = this.canvas.width;
    const H = this.canvas.height;
    const b = viewBasis(view);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    g.imageSmoothingEnabled = false;

    // 대기 발광 (지구본 바깥 고리)
    const atm = g.createRadialGradient(f.cx, f.cy, f.r * 0.96, f.cx, f.cy, f.r * 1.14);
    atm.addColorStop(0, `rgba(${pal.glow}, 0.45)`);
    atm.addColorStop(1, `rgba(${pal.glow}, 0)`);
    g.fillStyle = atm;
    g.beginPath();
    g.arc(f.cx, f.cy, f.r * 1.14, 0, Math.PI * 2);
    g.fill();
    // 바다: 왼쪽 위에서 빛이 온다 (10 3절)
    const sea = g.createRadialGradient(f.cx - f.r * 0.35, f.cy - f.r * 0.4, f.r * 0.1, f.cx, f.cy, f.r);
    sea.addColorStop(0, pal.oceanHi);
    sea.addColorStop(1, pal.ocean);
    g.fillStyle = sea;
    g.beginPath();
    g.arc(f.cx, f.cy, f.r, 0, Math.PI * 2);
    g.fill();

    this.drawNightShade(g, b, f, vm.clock.hour);
    this.drawGraticule(g, b, f, pal);
    this.drawLand(g, vm, b, f, pal, vm.clock.hour);
    if (!still && !opts.scan) this.drawSweep(g, f, pal, t);
    if (opts.scan) drawRadar(g, radarSources(vm), b, f, t, still);
    // 테두리 발광선
    g.strokeStyle = `rgba(${pal.glow}, 0.8)`;
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(f.cx, f.cy, f.r, 0, Math.PI * 2);
    g.stroke();

    this.drawSatellites(g, vm, b, f, T);
    for (const id of opts.alertRegionIds ?? []) if (id !== opts.selectedRegionId) this.drawSelection(g, id, b, f, T, '255, 140, 90');
    if (opts.selectedRegionId) this.drawSelection(g, opts.selectedRegionId, b, f, T);
    this.drawContactRoutes(g, vm, b, f, T);
    if (opts.leaders) this.drawLeaders(g, opts.leaders);
    if (opts.detect) drawDetectLine(g, opts.detect, b, f);
    if (opts.pings?.length) drawPings(g, opts.pings, b, f, still);
    if (opts.flight) this.drawFlight(g, opts.flight, b, f);
    if (opts.lock) drawLock(g, opts.lock, b, f, T);
  }

  /** 밤 쪽 바다를 어둡게: 태양 방향의 반대쪽으로 짙어지는 선형 그늘 (땅 점은 점마다 따로 판정한다) */
  private drawNightShade(g: CanvasRenderingContext2D, b: ViewBasis, f: GlobeFrame, hour: number): void {
    const [sx, sy, sz] = toVec(sunLon(hour), 0);
    const s = projectVec(sx, sy, sz, b, { cx: 0, cy: 0, r: 1 });
    const q = Math.hypot(s.x, s.y);
    g.save();
    g.beginPath();
    g.arc(f.cx, f.cy, f.r, 0, Math.PI * 2);
    g.clip();
    if (q < 0.05) {
      // 태양이 정면이면 그늘 없음, 정반대면 전부 밤
      if (s.z < 0) {
        g.fillStyle = 'rgba(0, 2, 8, 0.5)';
        g.fillRect(f.cx - f.r, f.cy - f.r, f.r * 2, f.r * 2);
      }
    } else {
      const ux = s.x / q;
      const uy = s.y / q;
      // 경계선 자리 (화면 축 위): 태양이 앞쪽이면 밤이 가장자리로 밀린다
      const edge = Math.max(-0.98, Math.min(0.98, -s.z / q));
      const grad = g.createLinearGradient(f.cx + ux * f.r, f.cy + uy * f.r, f.cx - ux * f.r, f.cy - uy * f.r);
      const pos = (1 - edge) / 2;
      grad.addColorStop(0, 'rgba(0, 2, 8, 0)');
      grad.addColorStop(Math.max(0, pos - 0.06), 'rgba(0, 2, 8, 0)');
      grad.addColorStop(Math.min(1, pos + 0.06), 'rgba(0, 2, 8, 0.5)');
      grad.addColorStop(1, 'rgba(0, 2, 8, 0.55)');
      g.fillStyle = grad;
      g.fillRect(f.cx - f.r, f.cy - f.r, f.r * 2, f.r * 2);
    }
    g.restore();
  }

  private drawGraticule(g: CanvasRenderingContext2D, b: ViewBasis, f: GlobeFrame, pal: HoloPalette): void {
    const G = buildGraticule();
    g.fillStyle = pal.grid;
    const s = f.r > 260 ? 2 : 1.5;
    for (let i = 0; i < G.length; i += 3) {
      const p = projectVec(G[i], G[i + 1], G[i + 2], b, f);
      if (p.z > 0) g.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    }
  }

  private drawLand(g: CanvasRenderingContext2D, vm: CommandViewModel, b: ViewBasis, f: GlobeFrame, pal: HoloPalette, hour: number): void {
    const L = buildLand();
    const [sx, sy, sz] = toVec(sunLon(hour), 0);
    const size = Math.max(2, Math.round(f.r * 0.019));
    const byIdx: (RegionView | undefined)[] = this.regionIds.map((id) => vm.regions.find((r) => r.id === id));
    const B = this.buckets;
    const GL = this.glow;
    for (let k = 0; k < L.n; k++) {
      const vx = L.vx[k];
      const vy = L.vy[k];
      const vz = L.vz[k];
      const X = vy * b.cl - vx * b.sl;
      const A = vx * b.cl + vy * b.sl;
      const Z = b.sp * vz + b.cp * A;
      if (Z <= 0.02) continue;
      const Y = b.cp * vz - b.sp * A;
      const x = f.cx + X * f.r;
      const y = f.cy - Y * f.r;
      const night = vx * sx + vy * sy + vz * sz < -0.06;
      let color: string;
      if (L.coast[k]) {
        color = pal.coast;
        GL.push(`rgba(${pal.glow}, ${night ? 0.18 : 0.32})`, x, y);
      } else {
        const region = byIdx[this.pointRegion[k]];
        if (this.pointBorder[k]) color = pal.border;
        else if (region?.left) color = pal.left;
        else {
          const hatch = region ? PANIC_HATCH[region.panic] : undefined;
          const cell = L.cell[k];
          if (hatch && ((cell % GRID_COLS) + Math.floor(cell / GRID_COLS)) % 3 === 0) color = hatch;
          else if (night) color = L.city[k] ? CITY : pal.landNight;
          else color = L.parity[k] ? pal.landHi : pal.land;
        }
      }
      B.push(color, x, y);
    }
    GL.flush(g, size + 3);
    B.flush(g, size);
  }

  /** 지구본 위를 내려가는 감시 주사선 (움직임 줄이기면 그리지 않는다) */
  private drawSweep(g: CanvasRenderingContext2D, f: GlobeFrame, pal: HoloPalette, t: number): void {
    const span = f.r * 2 + 60;
    const y = f.cy - f.r - 30 + ((t * 46) % span);
    g.save();
    g.beginPath();
    g.arc(f.cx, f.cy, f.r, 0, Math.PI * 2);
    g.clip();
    const grad = g.createLinearGradient(0, y - 30, 0, y);
    grad.addColorStop(0, `rgba(${pal.glow}, 0)`);
    grad.addColorStop(1, `rgba(${pal.glow}, 0.16)`);
    g.fillStyle = grad;
    g.fillRect(f.cx - f.r, y - 30, f.r * 2, 30);
    g.fillStyle = `rgba(${pal.glow}, 0.45)`;
    g.fillRect(f.cx - f.r, y, f.r * 2, 1);
    g.restore();
  }

  private drawSatellites(g: CanvasRenderingContext2D, vm: CommandViewModel, b: ViewBasis, f: GlobeFrame, t: number): void {
    vm.regions.forEach((r) => {
      if (r.satellite === 'none' || r.left) return;
      const idx = this.regionIds.indexOf(r.id);
      const ring = this.satRings[idx];
      if (!ring) return;
      const launching = r.satellite === 'launching';
      if (launching && Math.floor(t * 2) % 2 === 0) return;
      g.fillStyle = launching ? 'rgba(255, 209, 102, 0.8)' : SAT_RING;
      const n = ring.length / 3;
      const spin = Math.floor(t * 4) % 2;
      for (let i = 0; i < n; i++) {
        if ((i + spin) % 2 === 1) continue;
        const p = projectVec(ring[i * 3], ring[i * 3 + 1], ring[i * 3 + 2], b, f);
        if (p.z > 0) g.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 3, 3);
      }
      if (launching) return;
      // 고리를 도는 위성 (외곽선 + 몸체 + 태양 전지판)
      const k = Math.floor((t * 0.12 + idx * 0.37) * n) % n;
      const p = projectVec(ring[k * 3], ring[k * 3 + 1], ring[k * 3 + 2], b, f);
      if (p.z <= 0) return;
      const sx = Math.round(p.x);
      const sy = Math.round(p.y);
      g.fillStyle = DARK;
      g.fillRect(sx - 5, sy - 3, 11, 7);
      g.fillStyle = '#7fe0ff';
      g.fillRect(sx - 4, sy - 2, 3, 5);
      g.fillRect(sx + 2, sy - 2, 3, 5);
      g.fillStyle = '#f4f1e6';
      g.fillRect(sx - 1, sy - 1, 3, 3);
    });
  }

  private drawSelection(g: CanvasRenderingContext2D, regionId: string, b: ViewBasis, f: GlobeFrame, t: number, rgb = '255, 209, 102'): void {
    const idx = this.regionIds.indexOf(regionId);
    if (idx < 0) return;
    const L = buildLand();
    const pulse = 0.45 + 0.25 * Math.sin(t * 4);
    g.fillStyle = `rgba(${rgb}, ${pulse.toFixed(3)})`;
    const size = Math.max(2, Math.round(f.r * 0.019)) + 1;
    for (const k of this.regionEdge[idx]) {
      const p = projectVec(L.vx[k], L.vy[k], L.vz[k], b, f);
      if (p.z > 0.02) g.fillRect(p.x - size / 2, p.y - size / 2, size, size);
    }
  }

  /** 비행체 항로: 진행 방향 앞으로 점선(움직이는 점), 뒤로 짧은 꼬리 */
  private drawContactRoutes(g: CanvasRenderingContext2D, vm: CommandViewModel, b: ViewBasis, f: GlobeFrame, t: number): void {
    for (const c of vm.contacts) {
      const pos = contactLonLat(vm, c, t);
      if (!pos) continue;
      const at = pos;
      const bearing = pos.bearing;
      const phase = (t * 1.5) % 1;
      for (let i = 0; i < 14; i++) {
        const d = destination(at, bearing, (i + phase) * 2.2);
        const [x, y, z] = toVec(d.lon, d.lat);
        const p = projectVec(x, y, z, b, f);
        if (p.z <= 0) continue;
        g.fillStyle = `rgba(255, 93, 108, ${(0.85 - i * 0.055).toFixed(3)})`;
        g.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 3, 3);
      }
      for (let i = 1; i <= 5; i++) {
        const d = destination(at, bearing + 180, i * 1.6);
        const [x, y, z] = toVec(d.lon, d.lat);
        const p = projectVec(x, y, z, b, f);
        if (p.z <= 0) continue;
        g.fillStyle = `rgba(255, 160, 170, ${(0.45 - i * 0.07).toFixed(3)})`;
        g.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 2, 2);
      }
      // 실제 자리: 지역 둘레를 맴도는 붉은 점 (결정 88)
      drawContactBlip(g, at, b, f, t);
    }
  }

  private drawLeaders(g: CanvasRenderingContext2D, leaders: readonly Leader[]): void {
    if (leaders.length === 0) return;
    g.strokeStyle = 'rgba(200, 228, 255, 0.75)';
    g.lineWidth = 1.5;
    g.setLineDash([3, 2]);
    g.beginPath();
    for (const l of leaders) {
      g.moveTo(l.ax, l.ay);
      g.lineTo(l.bx, l.by);
    }
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = '#e8f4ff';
    for (const l of leaders) g.fillRect(Math.round(l.ax) - 2, Math.round(l.ay) - 2, 4, 4);
  }

  /** 출격 궤적: 기지에서 목적지까지 대권. 지나온 길은 밝게, 남은 길은 옅게, 기체가 그 사이를 난다 */
  private drawFlight(g: CanvasRenderingContext2D, fl: FlightView, b: ViewBasis, f: GlobeFrame): void {
    const N = 48;
    const pts = Array.from({ length: N + 1 }, (_, i) => {
      const ll = greatCirclePoint(fl.from, fl.to, i / N);
      const [x, y, z] = toVec(ll.lon, ll.lat);
      // 궤적은 땅 위로 살짝 떠 있다 (가운데가 가장 높다)
      const lift = 1 + 0.06 * Math.sin((i / N) * Math.PI);
      return projectVec(x * lift, y * lift, z * lift, b, f);
    });
    const color = fl.kind === 'interceptor' ? '255, 209, 102' : '214, 250, 255';
    const head = fl.progress * N;
    // 어두운 밑줄 위에 밝은 선: 푸른 지구본 위에서도 잘 보이게
    for (const pass of [0, 1]) {
      for (let i = 0; i < N; i++) {
        const a = pts[i];
        const c = pts[i + 1];
        if (a.z <= -0.05 || c.z <= -0.05) continue;
        const flown = i < head;
        g.lineWidth = pass === 0 ? 5 : 2.5;
        g.strokeStyle = pass === 0 ? 'rgba(3, 6, 7, 0.7)' : flown ? `rgba(${color}, 1)` : `rgba(${color}, 0.55)`;
        g.setLineDash(flown ? [] : [4, 4]);
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.lineTo(c.x, c.y);
        g.stroke();
      }
    }
    g.setLineDash([]);
    // 출발·도착 표지
    for (const p of [pts[0], pts[N]]) {
      if (p.z <= 0) continue;
      g.strokeStyle = `rgba(${color}, 0.95)`;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(p.x, p.y, 7, 0, Math.PI * 2);
      g.stroke();
    }
    // 기체
    const i = Math.min(N - 1, Math.floor(head));
    const a = pts[i];
    const c = pts[i + 1];
    if (a.z <= -0.05) return;
    const k = head - i;
    const x = a.x + (c.x - a.x) * k;
    const y = a.y + (c.y - a.y) * k;
    const ang = Math.atan2(c.y - a.y, c.x - a.x);
    // 편대 (결정 88): 편대장 뒤로 좌우 비스듬히
    const n = Math.max(1, Math.min(3, fl.count ?? 1));
    for (let s = n - 1; s >= 0; s--) {
      const side = s === 0 ? 0 : s === 1 ? -1 : 1;
      const back = s === 0 ? 0 : 14;
      const ox = -Math.cos(ang) * back - Math.sin(ang) * side * 13;
      const oy = -Math.sin(ang) * back + Math.cos(ang) * side * 13;
      this.drawCraftIcon(g, fl.kind, x + ox, y + oy, ang);
    }
  }

  /** 지구본 위 기체 표식 (요격기·수송기) */
  private drawCraftIcon(g: CanvasRenderingContext2D, kind: FlightView['kind'], x: number, y: number, ang: number): void {
    const fl = { kind };
    g.save();
    g.translate(Math.round(x), Math.round(y));
    g.rotate(ang);
    g.scale(1.6, 1.6);
    g.fillStyle = DARK;
    if (fl.kind === 'interceptor') {
      // 요격기: 뾰족한 화살 + 뒤 날개
      g.fillRect(-7, -2, 14, 5);
      g.fillRect(-5, -6, 5, 13);
      g.fillStyle = '#9fd0ff';
      g.fillRect(-6, -1, 11, 3);
      g.fillRect(-4, -5, 3, 11);
      g.fillStyle = '#ffd166';
      g.fillRect(5, -1, 2, 3);
    } else {
      // 수송기: 뭉툭한 몸통 + 긴 날개
      g.fillRect(-8, -3, 16, 7);
      g.fillRect(-2, -9, 5, 19);
      g.fillStyle = '#d7e6ee';
      g.fillRect(-7, -2, 14, 5);
      g.fillRect(-1, -8, 3, 17);
      g.fillStyle = '#7fe0ff';
      g.fillRect(4, -1, 2, 3);
    }
    g.restore();
  }
}
