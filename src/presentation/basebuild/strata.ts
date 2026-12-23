// 지층 바탕: 층마다 다른 재질(B1 점토·뿌리, B2 사암 띠, B3 화강암 균열·석영 맥, B4 현무암 기둥·광물).
// 매 프레임 그리면 비싸므로 화면 배율별로 한 번만 그려 두고(오프스크린 캔버스) 붙여 쓴다.
// 어둠 층(불 켜진 방 주변만 밝다)도 시설 배치가 바뀔 때만 다시 만든다.
import { GRID_FLOORS } from '../../content/facilities';
import { CANVAS_H, CANVAS_W, CELL_H, GAP, GRID_TOP, HU, OUTLINE, Pen, ROOMS_H, SKY_H, U, WU, cellY, hash, hash01 } from './pixel';

interface Material {
  base: string;
  dark: string;
  light: string;
  name: string;
}

/** 위에서부터: 표토(지상 방 줄 둘레), B1~B4 */
const MATERIALS: Material[] = [
  { name: '표토', base: '#2c2119', dark: '#21180f', light: '#3d2d20' },
  { name: '점토', base: '#3a2a1e', dark: '#2b1f16', light: '#4a3625' },
  { name: '사암', base: '#3a3022', dark: '#2c2419', light: '#4b3f2c' },
  { name: '화강암', base: '#312f33', dark: '#232226', light: '#46444b' },
  { name: '현무암', base: '#23262d', dark: '#17191e', light: '#353a46' },
];

/** 층 경계 y (픽셀 단위, x에 따라 물결친다). floor 층과 floor+1 층 사이 */
export function strataBoundary(floor: number, x: number): number {
  const mid = cellY(floor) + CELL_H + GAP / 2;
  return Math.round(mid + Math.sin(x / 17 + floor * 1.7) * 1.6 + Math.sin(x / 7 + floor) * 0.7);
}

/** (x, y) 의 재질 번호: 0 표토, 1~4 층 */
function layerAt(x: number, y: number): number {
  if (y < GRID_TOP - GAP + Math.round(Math.sin(x / 13) * 1.2)) return 0;
  for (let f = 1; f < GRID_FLOORS; f++) if (y < strataBoundary(f, x)) return f;
  return GRID_FLOORS;
}

/** 재질 하나를 칠한다 (세로 줄 단위로 경계를 따른다) */
function paintStrata(p: Pen): void {
  const top = SKY_H;
  // 바탕 칠: 열마다 층 경계를 따라 세로 띠를 칠한다
  for (let x = 0; x < WU; x++) {
    let y0 = top;
    for (let layer = 0; layer <= GRID_FLOORS; layer++) {
      const y1 =
        layer === 0 ? GRID_TOP - GAP + Math.round(Math.sin(x / 13) * 1.2) : layer < GRID_FLOORS ? strataBoundary(layer, x) : HU;
      p.px(x, y0, 1, y1 - y0, MATERIALS[layer].base);
      // 경계선: 위층 재질의 어두운 줄 + 아래층 밝은 줄
      if (layer < GRID_FLOORS) {
        p.px(x, y1 - 1, 1, 1, MATERIALS[layer].dark);
        p.px(x, y1, 1, 1, MATERIALS[layer + 1].light);
      }
      y0 = y1;
    }
  }
  // 깊을수록 어두워지는 그늘 (층마다 아래쪽을 살짝 어둡게)
  for (let x = 0; x < WU; x++) {
    for (let f = 1; f <= GRID_FLOORS; f++) {
      const yb = f < GRID_FLOORS ? strataBoundary(f, x) : HU;
      p.alpha(x, yb - 4, 1, 3, '#000000', 0.12);
    }
  }
  paintTopsoil(p);
  paintClay(p);
  paintSandstone(p);
  paintGranite(p);
  paintBasalt(p);
}

/** 조약돌: 왼쪽 위가 밝은 둥근 돌 */
function pebble(p: Pen, x: number, y: number, w: number, h: number, m: Material): void {
  p.px(x + 1, y, w - 2, h, OUTLINE);
  p.px(x, y + 1, w, h - 2, OUTLINE);
  p.px(x + 1, y + 1, w - 2, h - 2, m.light);
  p.px(x + 1, y + 1, Math.max(1, w - 3), 1, '#ffffff22');
  p.px(x + 2, y + h - 2, w - 3, 1, m.dark);
}

function inLayer(x: number, y: number, layer: number): boolean {
  return x >= 0 && x < WU && layerAt(x, y) === layer;
}

function paintTopsoil(p: Pen): void {
  const m = MATERIALS[0];
  for (let i = 0; i < 220; i++) {
    const x = hash(i, 1, 50) % WU;
    const y = SKY_H + (hash(i, 2, 50) % (ROOMS_H + 6));
    if (!inLayer(x, y, 0)) continue;
    p.px(x, y, 1 + (i % 2), 1, i % 3 ? m.dark : m.light);
  }
  // 풀뿌리: 지면에서 아래로 늘어진 가는 선
  for (let i = 0; i < 46; i++) {
    let x = hash(i, 3, 50) % WU;
    const len = 3 + (hash(i, 4, 50) % 6);
    for (let k = 0; k < len; k++) {
      p.px(x, SKY_H + k, 1, 1, '#4a3a22');
      if (hash(i, k, 51) % 3 === 0) x += hash(i, k, 52) % 2 ? 1 : -1;
    }
  }
}

function paintClay(p: Pen): void {
  const m = MATERIALS[1];
  const y0 = cellY(1) - GAP;
  const h = CELL_H + GAP * 2;
  // 흙 얼룩
  for (let i = 0; i < 520; i++) {
    const x = hash(i, 1, 1) % WU;
    const y = y0 + (hash(i, 2, 1) % h);
    if (!inLayer(x, y, 1)) continue;
    p.px(x, y, 1 + (hash(i, 3, 1) % 2), 1, i % 4 === 0 ? m.light : m.dark);
  }
  // 나무뿌리: 위에서 아래로 구불구불
  for (let i = 0; i < 26; i++) {
    let x = hash(i, 4, 1) % WU;
    let y = y0;
    const len = 6 + (hash(i, 5, 1) % 14);
    for (let k = 0; k < len; k++) {
      if (!inLayer(x, y, 1)) break;
      p.px(x, y, 1, 1, k < 3 ? '#5a4128' : '#4a3520');
      y++;
      const turn = hash(i, k, 7) % 4;
      if (turn === 0) x++;
      else if (turn === 1) x--;
    }
  }
  // 조약돌
  for (let i = 0; i < 44; i++) {
    const x = hash(i, 6, 1) % WU;
    const y = y0 + 2 + (hash(i, 7, 1) % (h - 6));
    if (!inLayer(x, y, 1) || !inLayer(x + 4, y + 3, 1)) continue;
    pebble(p, x, y, 3 + (i % 3), 3 + (i % 2), { ...m, light: i % 3 ? '#5a4636' : '#6b5745' });
  }
}

function paintSandstone(p: Pen): void {
  const m = MATERIALS[2];
  const y0 = cellY(2) - GAP;
  const h = CELL_H + GAP * 2;
  // 물결치는 퇴적 띠
  for (let band = 0; band < 9; band++) {
    const by = y0 + 2 + band * 4 + (band % 2);
    const col = band % 3 === 0 ? m.light : band % 3 === 1 ? m.dark : '#423625';
    for (let x = 0; x < WU; x++) {
      const y = by + Math.round(Math.sin(x / 11 + band * 0.9) * 1.2);
      if (!inLayer(x, y, 2)) continue;
      if (hash(x, band, 21) % 9 === 0) continue; // 띠가 군데군데 끊긴다
      p.px(x, y, 1, 1, col);
    }
  }
  // 모래 알갱이
  for (let i = 0; i < 380; i++) {
    const x = hash(i, 1, 2) % WU;
    const y = y0 + (hash(i, 2, 2) % h);
    if (!inLayer(x, y, 2)) continue;
    p.px(x, y, 1, 1, i % 5 === 0 ? '#5c4d36' : m.dark);
  }
  // 조개 화석 (드물게)
  for (let i = 0; i < 7; i++) {
    const x = hash(i, 3, 2) % (WU - 6);
    const y = y0 + 4 + (hash(i, 4, 2) % (h - 10));
    if (!inLayer(x, y, 2) || !inLayer(x + 5, y + 3, 2)) continue;
    p.px(x + 1, y, 3, 1, '#6b5c44');
    p.px(x, y + 1, 5, 1, '#6b5c44');
    p.px(x + 1, y + 1, 1, 1, m.dark);
    p.px(x + 3, y + 1, 1, 1, m.dark);
    p.px(x + 1, y + 2, 3, 1, '#57492f');
  }
}

function paintGranite(p: Pen): void {
  const m = MATERIALS[3];
  const y0 = cellY(3) - GAP;
  const h = CELL_H + GAP * 2;
  // 장석·운모 반점 (붉은 회색·검은 점)
  for (let i = 0; i < 560; i++) {
    const x = hash(i, 1, 3) % WU;
    const y = y0 + (hash(i, 2, 3) % h);
    if (!inLayer(x, y, 3)) continue;
    const k = i % 6;
    p.px(x, y, 1, 1, k === 0 ? '#4a3a3a' : k === 1 ? m.light : k === 2 ? '#141317' : m.dark);
  }
  // 덩어리 균열: 꺾인 검은 선
  for (let i = 0; i < 18; i++) {
    let x = hash(i, 3, 3) % WU;
    let y = y0 + (hash(i, 4, 3) % h);
    const len = 8 + (hash(i, 5, 3) % 12);
    let dx = hash(i, 6, 3) % 2 ? 1 : -1;
    for (let k = 0; k < len; k++) {
      if (!inLayer(x, y, 3)) break;
      p.px(x, y, 1, 1, '#121115');
      if (inLayer(x + 1, y, 3)) p.px(x + 1, y, 1, 1, '#38363b');
      if (hash(i, k, 8) % 3 === 0) y++;
      else x += dx;
      if (hash(i, k, 9) % 7 === 0) dx = -dx;
    }
  }
  // 석영 맥: 짧게 구불거리는 밝은 줄
  for (let i = 0; i < 9; i++) {
    let x = hash(i, 7, 3) % WU;
    let y = y0 + 3 + (hash(i, 8, 3) % (h - 8));
    const len = 5 + (hash(i, 9, 3) % 7);
    for (let k = 0; k < len; k++) {
      if (!inLayer(x, y, 3)) break;
      p.px(x, y, 1, 1, k === 0 || k === len - 1 ? '#5d5f6a' : '#8c8f9c');
      x++;
      const turn = hash(i, k, 10) % 3;
      if (turn === 0) y++;
      else if (turn === 1) y--;
    }
  }
  // 둥근 바위 덩어리
  for (let i = 0; i < 14; i++) {
    const x = hash(i, 11, 3) % WU;
    const y = y0 + 2 + (hash(i, 12, 3) % (h - 7));
    if (!inLayer(x, y, 3) || !inLayer(x + 6, y + 4, 3)) continue;
    pebble(p, x, y, 4 + (i % 4), 3 + (i % 2), m);
  }
}

function paintBasalt(p: Pen): void {
  const m = MATERIALS[4];
  const y0 = cellY(4) - GAP;
  // 주상 절리: 세로로 갈라진 기둥
  let x = 0;
  let c = 0;
  while (x < WU) {
    const w = 6 + (hash(c, 1, 4) % 5);
    for (let y = y0; y < HU; y++) {
      if (!inLayer(x, y, 4)) continue;
      const jitter = Math.round(Math.sin(y / 5 + c) * 0.6);
      p.px(x + jitter, y, 1, 1, '#0d0e12');
      if (inLayer(x + jitter + 1, y, 4)) p.px(x + jitter + 1, y, 1, 1, m.light);
    }
    // 기둥 마디 (가로 금)
    for (let k = 0; k < 3; k++) {
      const yy = y0 + 6 + ((hash(c, k, 4) % 30) | 0);
      if (inLayer(x + 2, yy, 4)) p.px(x + 2, yy, w - 3, 1, m.dark);
    }
    x += w;
    c++;
  }
  // 작은 광물 결정 무리
  for (let i = 0; i < 6; i++) {
    const cx = hash(i, 5, 4) % (WU - 4);
    const cy = y0 + 6 + (hash(i, 6, 4) % 20);
    if (!inLayer(cx, cy, 4) || !inLayer(cx + 3, cy + 3, 4)) continue;
    p.px(cx, cy + 1, 1, 3, '#5a7a96');
    p.px(cx + 1, cy, 1, 4, '#8ab0cc');
    p.px(cx + 2, cy + 2, 1, 2, '#5a7a96');
    p.px(cx + 1, cy, 1, 1, '#d8ecff');
  }
  // 광물 반짝임 (정적 부분. 반짝이는 깜빡임은 매 프레임 따로 그린다)
  for (let i = 0; i < 40; i++) {
    const gx = hash(i, 2, 4) % WU;
    const gy = y0 + 3 + (hash(i, 3, 4) % (HU - y0 - 4));
    if (!inLayer(gx, gy, 4)) continue;
    p.px(gx, gy, 1, 1, i % 3 ? '#6f8fa8' : '#a7c3d8');
  }
}

/** 매 프레임: 현무암 광물이 가끔 반짝인다 */
export function drawStrataGlints(p: Pen, t: number): void {
  const y0 = cellY(4) - GAP;
  for (let i = 0; i < 40; i++) {
    if (Math.floor(t * 1.1 + hash01(i, 9, 4) * 20) % 19 !== 0) continue;
    const gx = hash(i, 2, 4) % WU;
    const gy = y0 + 3 + (hash(i, 3, 4) % (HU - y0 - 4));
    if (!inLayer(gx, gy, 4)) continue;
    p.alpha(gx - 1, gy, 3, 1, '#d8ecff', 0.45);
    p.alpha(gx, gy - 1, 1, 3, '#d8ecff', 0.45);
    p.px(gx, gy, 1, 1, '#ffffff');
  }
}

// ─── 캐시 ───

type Layer = HTMLCanvasElement;
const strataCache = new Map<number, Layer>();
const lightCache = new Map<string, Layer>();

function makeLayer(scale: number, paint: (g: CanvasRenderingContext2D) => void): Layer | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = Math.round(CANVAS_W * scale);
  c.height = Math.round(CANVAS_H * scale);
  const g = c.getContext('2d');
  if (!g) return null;
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.imageSmoothingEnabled = false;
  paint(g);
  return c;
}

function deviceScale(g: CanvasRenderingContext2D): number {
  const m = typeof g.getTransform === 'function' ? g.getTransform() : null;
  return m && m.a > 0 ? m.a : 1;
}

/** 지층 바탕을 (0, 0)~(CANVAS_W, CANVAS_H) 에 그린다 (하늘 부분은 비워 둔다) */
export function drawStrata(g: CanvasRenderingContext2D): void {
  const scale = deviceScale(g);
  let layer = strataCache.get(scale);
  if (!layer) {
    const made = makeLayer(scale, (lg) => paintStrata(new Pen(lg)));
    if (!made) {
      paintStrata(new Pen(g));
      return;
    }
    layer = made;
    strataCache.set(scale, layer);
  }
  g.drawImage(layer, 0, 0, CANVAS_W, CANVAS_H);
}

/** 빛이 나는 자리: 중심(픽셀 단위)·반지름·세기(0~1) */
export interface LightSource {
  x: number;
  y: number;
  r: number;
  power: number;
}

/**
 * 어둠 층: 땅속 전체를 어둡게 덮고, 빛이 나는 자리 둘레만 계단식으로 밝힌다.
 * 결과는 key(불 켜진 칸 목록) 가 같으면 다시 쓴다.
 */
export function drawDarkness(g: CanvasRenderingContext2D, key: string, lights: LightSource[], top: number): void {
  const scale = deviceScale(g);
  const cacheKey = `${scale}|${top}|${key}`;
  let layer = lightCache.get(cacheKey);
  if (!layer) {
    const made = makeLayer(scale, (lg) => paintDarkness(lg, lights, top));
    if (!made) {
      paintDarkness(g, lights, top);
      return;
    }
    if (lightCache.size > 6) lightCache.clear();
    layer = made;
    lightCache.set(cacheKey, layer);
  }
  g.drawImage(layer, 0, 0, CANVAS_W, CANVAS_H);
}

function paintDarkness(g: CanvasRenderingContext2D, lights: LightSource[], top: number): void {
  g.save();
  // 깊을수록 짙은 어둠
  const grad = g.createLinearGradient(0, top * U, 0, CANVAS_H);
  grad.addColorStop(0, 'rgba(3, 5, 9, 0.24)');
  grad.addColorStop(1, 'rgba(3, 5, 9, 0.52)');
  g.fillStyle = grad;
  g.fillRect(0, top * U, CANVAS_W, CANVAS_H - top * U);
  // 빛 자리: 계단식(3단) 원으로 어둠을 걷어 낸다
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = '#000';
  for (const l of lights) {
    for (let k = 3; k >= 1; k--) {
      g.globalAlpha = l.power * (0.28 + (3 - k) * 0.2);
      g.beginPath();
      g.ellipse(l.x * U, l.y * U, (l.r * k) / 3 * U * 1.25, ((l.r * k) / 3) * U, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();
}
