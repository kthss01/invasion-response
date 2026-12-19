// 수송기 픽셀 스프라이트 (분대 설계 12.1, 자체 디자인). 원작 수송기 외형을 모사하지 않는다:
// 둥근 통짜 동체 + 커다란 둥근 조종석 유리 + 양옆 덕트 팬 두 개 + 짧은 꼬리 날개의 "땅딸막한 수직 이착륙기".
// 위에서 내려다본 모습(기수 = 위쪽). 낮은 해상도 픽셀 판에 기하 마스크로 칠한 뒤 굵은 외곽선을 둘러
// 살짝 카툰 느낌을 낸다(결정 24). 팬 날개는 프레임마다 각도를 달리해 4장을 굽는다.

/** 스프라이트 판 크기 (픽셀). 월드에서는 PX_WORLD 배로 그린다 */
export const SHIP_W = 64;
export const SHIP_H = 60;
/** 픽셀 하나의 월드 크기 */
export const PX_WORLD = 2;
/** 팬 회전 프레임 수 */
export const FAN_FRAMES = 4;

const OUTLINE = '#141a1f';
const BODY = '#6b7d64';
const BODY_LIGHT = '#8fa486';
const BODY_DARK = '#46553f';
const WING = '#55654f';
const STRIPE = '#f2902a';
const STRIPE_DARK = '#c76a12';
const GLASS = '#5ec8f2';
const GLASS_LIGHT = '#d6f5ff';
const FAN_RIM = '#3a4248';
const FAN_PIT = '#1a1f24';
const BLADE = '#b9c3c9';
const MARK = '#e9edf0';
const LIGHT_RED = '#ff4d4d';
const LIGHT_GREEN = '#5cff7a';

const CX = SHIP_W / 2;
/** 덕트 팬 중심과 반경 (픽셀) */
export const FAN_L = { x: 10, y: 27, r: 9 };
export const FAN_R = { x: SHIP_W - 10, y: 27, r: 9 };
/** 뒤쪽 램프가 붙는 자리 (동체 꼬리 아래, 픽셀) */
export const RAMP = { x: CX - 7, y: 49, w: 14 };

function inEllipse(x: number, y: number, cx: number, cy: number, rx: number, ry: number): boolean {
  const dx = (x - cx) / rx;
  const dy = (y - cy) / ry;
  return dx * dx + dy * dy <= 1;
}

function inCircle(x: number, y: number, c: { x: number; y: number }, r: number): boolean {
  return (x - c.x) ** 2 + (y - c.y) ** 2 <= r * r;
}

/** (x, y) 픽셀 중심의 색. 비어 있으면 null. frame = 팬 날개 각도 프레임 */
function shade(x: number, y: number, frame: number): string | null {
  const px = x + 0.5;
  const py = y + 0.5;
  // 팬 (동체보다 위에 그린다: 날개 끝에 달린 포드)
  for (const fan of [FAN_L, FAN_R]) {
    if (!inCircle(px, py, fan, fan.r)) continue;
    const dx = px - fan.x;
    const dy = py - fan.y;
    const d = Math.hypot(dx, dy);
    if (d > fan.r - 2) return d > fan.r - 1 && dx + dy < 0 ? BODY_LIGHT : FAN_RIM; // 테두리 (왼쪽 위가 밝다)
    if (d < 1.6) return MARK; // 허브
    // 날개 3장: 각도가 날개 방향 ±0.28 rad 안이면 날개
    const a = Math.atan2(dy, dx) + (frame * Math.PI * 2) / (3 * FAN_FRAMES);
    const k = ((a % ((Math.PI * 2) / 3)) + (Math.PI * 2) / 3) % ((Math.PI * 2) / 3);
    if (k < 0.34) return BLADE;
    return FAN_PIT;
  }
  // 조종석 유리 (기수 쪽 큰 둥근 창)
  if (inEllipse(px, py, CX, 13, 7.5, 6.5)) {
    if (inEllipse(px, py, CX - 2.5, 10.5, 2.6, 2) || (px < CX - 4 && py < 13 && py > 11)) return GLASS_LIGHT;
    return GLASS;
  }
  // 동체: 위아래로 긴 둥근 통
  if (inEllipse(px, py, CX, 27, 12.5, 23)) {
    if (py > 36 && py < 39.5) return px < CX ? STRIPE : STRIPE_DARK; // 꼬리 쪽 주황 띠
    if (Math.abs(px - CX) < 1.2 && py > 21 && py < 34) return BODY_DARK; // 등줄기
    // 셰이딩: 왼쪽 위 밝고 오른쪽 아래 어둡다
    const lx = (px - CX) / 12.5;
    const ly = (py - 27) / 23;
    const t = lx * 0.7 + ly * 0.3;
    if (t < -0.45) return BODY_LIGHT;
    if (t > 0.5) return BODY_DARK;
    return BODY;
  }
  // 짧은 날개 (동체와 팬을 잇는다)
  if (py >= 23 && py <= 31 && px > FAN_L.x && px < FAN_R.x) {
    if (py >= 30) return BODY_DARK;
    // 날개 끝 주황 띠
    if (px < FAN_L.x + FAN_L.r + 3 || px > FAN_R.x - FAN_R.r - 3) return STRIPE;
    return WING;
  }
  // 꼬리 수평 날개와 수직 꼬리
  if (py >= 47 && py <= 50.5 && Math.abs(px - CX) <= 11) return Math.abs(px - CX) > 8 ? STRIPE : WING;
  if (py >= 44 && py <= 54 && Math.abs(px - CX) <= 1.6) return BODY_DARK;
  return null;
}

/** 위치 등 (외곽선 뒤에 덧칠): 왼쪽 날개 끝 빨강, 오른쪽 초록 */
const NAV_LIGHTS: [number, number, string][] = [
  [1, 27, LIGHT_RED],
  [SHIP_W - 2, 27, LIGHT_GREEN],
];

/** 픽셀 판 하나를 굽는다 (외곽선 1픽셀, 바깥은 투명) */
function bakeFrame(frame: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = SHIP_W;
  c.height = SHIP_H;
  const x = c.getContext('2d')!;
  const grid: (string | null)[] = new Array(SHIP_W * SHIP_H).fill(null);
  for (let py = 0; py < SHIP_H; py++) for (let px = 0; px < SHIP_W; px++) grid[py * SHIP_W + px] = shade(px, py, frame);
  // 굵은 외곽선: 빈 칸 중 위아래좌우에 칠한 칸이 있으면 외곽선
  for (let py = 0; py < SHIP_H; py++) {
    for (let px = 0; px < SHIP_W; px++) {
      const col = grid[py * SHIP_W + px];
      if (col) {
        x.fillStyle = col;
        x.fillRect(px, py, 1, 1);
        continue;
      }
      const near =
        (px > 0 && grid[py * SHIP_W + px - 1]) ||
        (px < SHIP_W - 1 && grid[py * SHIP_W + px + 1]) ||
        (py > 0 && grid[(py - 1) * SHIP_W + px]) ||
        (py < SHIP_H - 1 && grid[(py + 1) * SHIP_W + px]);
      if (near) {
        x.fillStyle = OUTLINE;
        x.fillRect(px, py, 1, 1);
      }
    }
  }
  for (const [lx, ly, col] of NAV_LIGHTS) {
    x.fillStyle = col;
    x.fillRect(lx, ly, 1, 1);
  }
  return c;
}

/** 그림자 판: 같은 실루엣을 반투명 검정으로 */
function bakeShadow(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const x = c.getContext('2d')!;
  x.drawImage(src, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = 'rgba(0, 0, 0, 1)';
  x.fillRect(0, 0, c.width, c.height);
  return c;
}

export interface ShipSheet {
  frames: HTMLCanvasElement[];
  shadow: HTMLCanvasElement;
}

let sheet: ShipSheet | null = null;

/** 스프라이트를 처음 쓸 때 한 번 굽는다 (DOM 이 없는 환경에서는 null) */
export function shipSheet(): ShipSheet | null {
  if (sheet) return sheet;
  if (typeof document === 'undefined') return null;
  const frames = Array.from({ length: FAN_FRAMES }, (_, i) => bakeFrame(i));
  sheet = { frames, shadow: bakeShadow(frames[0]) };
  return sheet;
}

export const SHIP_COLORS = { OUTLINE, BODY, BODY_DARK, BODY_LIGHT, STRIPE, MARK };
