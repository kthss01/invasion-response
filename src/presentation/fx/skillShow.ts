// 적이 수백 명 몰린 화면에서도 대원이 새 스킬을 쓴 순간이 한눈에 보이게 하는 그림 (19 문서 10절) [잠정].
//   표식   = 대원 곁에 뜨는 큰 그림 표식. 병과마다 윤곽이 달라 색을 못 봐도 구별된다
//   번쩍임 = 스킬이 나간 순간 대원 둘레에서 터지는 병과 색 무늬. 흰색에서 병과 색으로, 금방 사라진다
//   받침   = 무리에 묻히는 포탑과 드론 뒤에 늘 깔리는 어두운 판과 병과 색 테
// 표식과 받침은 처음 쓸 때 한 번 굽고 drawImage 로 다시 쓴다. 번쩍임은 원판(bake.ts)과 짧은 선 몇 개만 그린다.
// 빨강(위험)과 노랑(주의)은 적의 예고에 남겨 두고, 둥근 테 대신 병과마다 다른 꺾인 무늬를 쓴다.
import { CLASS_COLORS, PIXEL } from '../../content/visuals';
import { ICON_SIZE, iconPixels } from '../hud/abilityIcons';
import { drawDisc } from './bake';
import { snapPx } from './kit';

export type ShowClass = 'assault' | 'infantry' | 'rocketeer' | 'heavy' | 'sniper' | 'support' | 'engineer';
export interface Emblem {
  c: HTMLCanvasElement;
  /** 월드 단위 */
  w: number;
  h: number;
}

const PX = PIXEL.wuPerPx;
const TAU = Math.PI * 2;
const INK = '#0b1016';
const WHITE = '#f4f8ff';
const HEAL = '#6cf08a';
const HEX: Record<ShowClass, string> = { assault: '#ff8a5c', infantry: '#c8d46a', rocketeer: '#ff8fb0', heavy: '#d9c36a', sniper: '#7fe08a', support: '#7fd4ff', engineer: '#c79bff' };
/** 병과 색에 흰색을 섞은 밝은 면 (표식 윗모서리) */
const LIGHT: Record<ShowClass, string> = { assault: '#ffc4ab', infantry: '#e6eeaa', rocketeer: '#ffc9da', heavy: '#f0e2a6', sniper: '#bdf2c3', support: '#c4ecff', engineer: '#e6d0ff' };

// ─── 표식 ───

/** 표식을 짜는 격자 (아트 픽셀). 가운데 (0, 0) 에 아이콘이 놓인다 */
const GRID = 34;
const HALF = GRID / 2;
/** 아이콘 배율: 아이콘 1픽셀 = 월드 3단위 */
const ICON_SCALE = 3;

/**
 * 병과별 색 면의 윤곽. (u, v) = 가운데에서 잰 아트 픽셀 좌표, a = |u|, b = |v|.
 * 모두 아이콘이 들어가는 18×18 을 품고, 바깥으로 튀어나온 곳이 병과마다 다르다.
 */
const SHAPES: Record<ShowClass, (u: number, v: number, a: number, b: number) => boolean> = {
  // 돌격: 위로 뾰족한 쐐기, 아래는 갈매기 모양으로 파였다
  assault: (_u, v, a) => (v < -4 ? v > -13 && a < (v + 13) * 1.06 + 0.6 : a < 9 && v < 9 - Math.max(0, 3.5 - a * 0.8)),
  // 보병: 위가 반듯하고 아래가 둥글게 모이는 방패
  infantry: (_u, v, a) => v > -9 && (v < 4 ? a < 9 : v < 12 && a < 9 - (v - 4) * (v - 4) * 0.135),
  // 로켓: 둥근 머리와 아래 양옆으로 벌어진 날개
  rocketeer: (_u, v, a) => (v < -2 ? v > -11 && a < 9 * Math.sqrt(1 - ((v + 2) * (v + 2)) / 81) + 0.4 : v < 5 ? a < 9 : a < 4 ? v < 8 : v < 11 && a < 10),
  // 기관총: 양옆이 뾰족한 납작한 육각 판
  heavy: (_u, _v, a, b) => b < 9 && a + b * 0.5 < 10.3,
  // 저격: 조준 눈금 넷이 튀어나온 원
  sniper: (_u, _v, a, b) => a * a + b * b < 68 || (a < 1 && b < 11) || (b < 1 && a < 10),
  // 의무: 네 귀를 따 낸 굵은 십자
  support: (_u, _v, a, b) => a < 9 && b < 9 && !(a > 5 && b > 5),
  // 기술: 변마다 이가 둘씩 난 톱니
  engineer: (_u, _v, a, b) => (a < 8 && b < 8) || (b < 10 && a > 2 && a < 6) || (a < 10 && b > 2 && b < 6),
};

const emblems = new Map<string, Emblem>();

/** 격자의 칸마다 색 면까지의 거리가 d 이하인가 (둥글게 부풀린 윤곽) */
function grow(mask: readonly boolean[], d: number): boolean[] {
  const out = new Array<boolean>(GRID * GRID).fill(false);
  const reach = Math.ceil(d);
  const lim = (d + 0.3) * (d + 0.3);
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      if (!mask[j * GRID + i]) continue;
      for (let dj = -reach; dj <= reach; dj++) {
        for (let di = -reach; di <= reach; di++) {
          const [x, y] = [i + di, j + dj];
          if (x >= 0 && y >= 0 && x < GRID && y < GRID && di * di + dj * dj <= lim) out[y * GRID + x] = true;
        }
      }
    }
  }
  return out;
}

function bakeEmblem(icon: string | undefined, classId: ShowClass): Emblem {
  const shape = SHAPES[classId];
  const face = new Array<boolean>(GRID * GRID).fill(false);
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const [u, v] = [i + 0.5 - HALF, j + 0.5 - HALF];
      face[j * GRID + i] = shape(u, v, Math.abs(u), Math.abs(v));
    }
  }
  // 바깥부터: 얇은 흰 테 → 두꺼운 검은 테 → 병과 색 면
  const black = grow(face, 2);
  const white = grow(face, 3);
  let [x0, y0, x1, y1] = [GRID, GRID, 0, 0];
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      if (!white[j * GRID + i]) continue;
      x0 = Math.min(x0, i);
      y0 = Math.min(y0, j);
      x1 = Math.max(x1, i + 1);
      y1 = Math.max(y1, j + 1);
    }
  }
  const c = document.createElement('canvas');
  c.width = (x1 - x0) * PX;
  c.height = (y1 - y0) * PX;
  const g = c.getContext('2d')!;
  const at = (m: readonly boolean[], i: number, j: number): boolean => i >= 0 && j >= 0 && i < GRID && j < GRID && m[j * GRID + i];
  const shade = CLASS_COLORS[classId].shade;
  for (let j = y0; j < y1; j++) {
    for (let i = x0; i < x1; i++) {
      if (!at(white, i, j)) continue;
      let color = WHITE;
      if (at(face, i, j)) {
        // 만화풍 모서리: 위는 밝게, 아래 두 줄은 어둡게
        color = !at(face, i, j - 1) ? LIGHT[classId] : !at(face, i, j + 1) || !at(face, i, j + 2) ? shade : HEX[classId];
      } else if (at(black, i, j)) color = INK;
      g.fillStyle = color;
      g.fillRect((i - x0) * PX, (j - y0) * PX, PX, PX);
    }
  }
  // 아이콘: 3배. 밝은 병과 색 위에서도 읽히도록 검은 외곽선을 월드 1단위 더 두껍게 한다. 검은 테 밖으로는 나가지 않는다
  const px = icon === undefined ? null : iconPixels(icon);
  const [ox, oy] = [(HALF - x0) * PX - (ICON_SIZE * ICON_SCALE) / 2, (HALF - y0) * PX - (ICON_SIZE * ICON_SCALE) / 2];
  const inside = (cx: number, cy: number): boolean => at(black, Math.floor(cx / PX) + x0, Math.floor(cy / PX) + y0);
  const dot = (cx: number, cy: number, color: string): void => {
    if (!inside(cx, cy)) return;
    g.fillStyle = color;
    g.fillRect(cx, cy, 1, 1);
  };
  if (px) {
    for (const under of [true, false]) {
      px.forEach((row, y) =>
        row.forEach((color, x) => {
          if (!color) return;
          const m = under ? 1 : 0;
          for (let dy = -m; dy < ICON_SCALE + m; dy++) for (let dx = -m; dx < ICON_SCALE + m; dx++) dot(ox + x * ICON_SCALE + dx, oy + y * ICON_SCALE + dy, under ? INK : color === '#000000' ? INK : color);
        }),
      );
    }
  } else {
    // 아이콘을 모르면 흰 마름모 하나
    const mid = (HALF - x0) * PX;
    const midY = (HALF - y0) * PX;
    for (const [r, color] of [[14, INK], [10, WHITE]] as const) {
      for (let dy = -r; dy < r; dy++) for (let dx = -r; dx < r; dx++) if (Math.abs(dx + 0.5) + Math.abs(dy + 0.5) < r) dot(mid + dx, midY + dy, color);
    }
  }
  return { c, w: c.width, h: c.height };
}

/** 대원 곁에 뜨는 큰 그림 표식. icon 은 abilityIcons.ts 의 아이콘 ID. 한 번 구워 캐시. 꼬리가 없는 닫힌 모양이라 어느 쪽에 놓아도 된다 */
export function skillEmblem(icon: string | undefined, classId: ShowClass): Emblem {
  const key = `${classId}|${icon ?? ''}`;
  let e = emblems.get(key);
  if (!e) {
    e = bakeEmblem(icon, classId);
    emblems.set(key, e);
  }
  return e;
}

// ─── 번쩍임 ───

/** 무늬가 닿는 바깥 반지름 (월드 단위) */
const BURST_REACH = 68;
/** 흰 원판이 뒤를 완전히 가리는 구간 (k). 전체 0.55초에서 0.08초쯤 */
const BURST_SOLID = 0.14;

/** 병과마다 다른 무늬의 길을 놓는다. 채우는 무늬면 true */
function burstPath(ctx: CanvasRenderingContext2D, classId: ShowClass, x: number, y: number, r: number, k: number, spin: number): boolean {
  ctx.beginPath();
  switch (classId) {
    case 'assault': {
      // 네 방향으로 튀어 나가는 쐐기
      for (let i = 0; i < 4; i++) {
        const a = Math.PI / 4 + (i * TAU) / 4;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const [tip, base, half] = [r + 8, r - 20 + k * 8, 14 - k * 5];
        ctx.moveTo(x + c * tip, y + s * tip);
        ctx.lineTo(x + c * base - s * half, y + s * base + c * half);
        ctx.lineTo(x + c * (base + 6), y + s * (base + 6));
        ctx.lineTo(x + c * base + s * half, y + s * base - c * half);
        ctx.closePath();
      }
      return true;
    }
    case 'infantry': {
      // 네 귀의 꺾쇠
      const h = r * 0.78;
      const arm = 24 - k * 8;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        ctx.moveTo(x + sx * (h - arm), y + sy * h);
        ctx.lineTo(x + sx * h, y + sy * h);
        ctx.lineTo(x + sx * h, y + sy * (h - arm));
      }
      return false;
    }
    case 'rocketeer': {
      // 사방으로 뻗는 여덟 줄기 (길고 짧게 번갈아)
      for (let i = 0; i < 8; i++) {
        const a = TAU / 16 + (i * TAU) / 8;
        const len = (i % 2 === 0 ? 32 : 20) * (1 - k * 0.4);
        const far = i % 2 === 0 ? r + 4 : r - 6;
        ctx.moveTo(x + Math.cos(a) * (far - len), y + Math.sin(a) * (far - len));
        ctx.lineTo(x + Math.cos(a) * far, y + Math.sin(a) * far);
      }
      return false;
    }
    case 'heavy': {
      // 양옆이 뾰족한 굵은 육각 테
      for (let i = 0; i < 6; i++) {
        const a = (i * TAU) / 6;
        if (i === 0) ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        else ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      ctx.closePath();
      return false;
    }
    case 'sniper': {
      // 가는 원과 그것을 가로지르는 눈금 넷
      const ring = r * 0.74;
      ctx.arc(x, y, ring, 0, TAU);
      for (let i = 0; i < 4; i++) {
        const [c, s] = [Math.cos((i * TAU) / 4), Math.sin((i * TAU) / 4)];
        ctx.moveTo(x + c * (ring - 9), y + s * (ring - 9));
        ctx.lineTo(x + c * (r + 5), y + s * (r + 5));
      }
      return false;
    }
    case 'support': {
      // 위아래와 양옆으로 밀려 나가는 굵은 막대 넷 (큰 십자)
      const [len, half] = [30 - k * 8, 8 - k * 2];
      for (let i = 0; i < 4; i++) {
        const [c, s] = [Math.round(Math.cos((i * TAU) / 4)), Math.round(Math.sin((i * TAU) / 4))];
        const [px, py] = [x + c * (r - len / 2), y + s * (r - len / 2)];
        const [hw, hh] = c !== 0 ? [len / 2, half] : [half, len / 2];
        ctx.rect(px - hw, py - hh, hw * 2, hh * 2);
      }
      return true;
    }
    case 'engineer': {
      // 둘레를 도는 네모난 이 여덟 개
      const side = 17 - k * 5;
      for (let i = 0; i < 8; i++) {
        const a = spin + (i * TAU) / 8;
        ctx.rect(x + Math.cos(a) * (r - 4) - side / 2, y + Math.sin(a) * (r - 4) - side / 2, side, side);
      }
      return true;
    }
  }
}

/** 스킬이 나간 순간 대원 둘레의 병과 색 번쩍임. 적 무리 위, 대원 몸 아래에 그린다. k = 0~1 진행 (전체 0.55초쯤), still = 움직임 줄이기 설정 */
export function drawSkillBurst(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, classId: ShowClass, k: number, still: boolean): void {
  if (k < 0 || k >= 1) return;
  const color = HEX[classId];
  ctx.save();
  // 몸 둘레의 원판: 첫 순간만 흰색으로 뒤를 가리고, 곧 병과 색으로 옅어진다. 움직임을 줄이면 흰 섬광 없이 옅은 색만
  if (still) {
    if (k < 0.5) {
      ctx.globalAlpha = 0.5 * (1 - k / 0.5);
      drawDisc(ctx, color, x, y, radius + 22);
    }
  } else if (k < BURST_SOLID) {
    const t = k / BURST_SOLID;
    drawDisc(ctx, color, x, y, radius + 16 + t * 16);
    drawDisc(ctx, WHITE, x, y, radius + 10 + t * 16);
  } else if (k < 0.42) {
    const t = (k - BURST_SOLID) / (0.42 - BURST_SOLID);
    ctx.globalAlpha = 0.55 * (1 - t);
    drawDisc(ctx, color, x, y, radius + 30 + t * 8);
  }
  // 무늬: 빠르게 퍼졌다가 바깥에서 느려지며 사라진다
  const ease = 1 - (1 - k) * (1 - k) * (1 - k);
  const from = radius + 14;
  const r = still ? BURST_REACH - 6 : from + (Math.max(BURST_REACH, from + 30) - from) * ease;
  const fade = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
  const thin = classId === 'sniper';
  const lw = thin ? 4 : classId === 'heavy' ? 9 - k * 4 : classId === 'rocketeer' ? 9 - k * 3 : 7 - k * 3;
  const filled = burstPath(ctx, classId, x, y, r, still ? 0.5 : k, still ? 0 : k * 0.7);
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
  ctx.globalAlpha = fade;
  ctx.strokeStyle = INK;
  ctx.lineWidth = filled ? 6 : lw + 6;
  ctx.stroke();
  ctx.globalAlpha = fade;
  const paint = !still && k < BURST_SOLID + 0.06 ? WHITE : color;
  if (filled) {
    ctx.fillStyle = paint;
    ctx.fill();
    // 채운 무늬는 흰 테를 한 줄 둘러 무리의 보라와 갈라 놓는다
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 2;
    ctx.stroke();
  } else {
    ctx.strokeStyle = paint;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
  // 무늬 안쪽의 흰 심: 병과 색이 무리의 보라와 섞이지 않게 한다
  if (!filled && !thin && fade > 0.4) {
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = Math.max(1, lw - 4);
    ctx.stroke();
  }
  ctx.restore();
}

// ─── 받침 ───

type BeaconKind = 'turret' | 'heavy' | 'medic' | 'fight';
interface Plate {
  c: HTMLCanvasElement;
  /** 그림의 왼쪽 위에서 기준점까지 (월드 단위) */
  ox: number;
  oy: number;
}
interface PlateSpec {
  /** 격자 크기 (아트 픽셀)와 기준점 칸 */
  w: number;
  h: number;
  cx: number;
  cy: number;
  rim: string;
  /** 어두운 판의 윤곽. (u, v) = 기준점에서 잰 아트 픽셀 */
  shape: (u: number, v: number) => boolean;
  /** 테 가운데 다른 색을 쓰는 칸 (없으면 rim) */
  mark?: (u: number, v: number) => string | null;
}

const oval = (u: number, v: number, cy: number, rx: number, ry: number): boolean => (u * u) / (rx * rx) + ((v - cy) * (v - cy)) / (ry * ry) < 1;

const PLATES: Record<BeaconKind, PlateSpec> = {
  // 포탑: 발밑의 넓은 타원 판 + 몸 뒤로 선 아치. 기준점은 발밑
  turret: { w: 28, h: 26, cx: 14, cy: 19, rim: HEX.engineer, shape: (u, v) => oval(u, v, -1, 12.5, 5.5) || (Math.abs(u) < 8 && v < 0 && v > -9) || oval(u, v, -9, 8, 8) },
  heavy: { w: 36, h: 32, cx: 18, cy: 24, rim: HEX.engineer, shape: (u, v) => oval(u, v, -1.5, 16.5, 6.5) || (Math.abs(u) < 11 && v < 0 && v > -12) || oval(u, v, -12, 11, 9) },
  // 의무 드론: 위아래가 트인 둥근 판, 트인 곳에 회복 초록. 기준점은 드론 몸 가운데
  medic: {
    w: 30,
    h: 20,
    cx: 15,
    cy: 10,
    rim: HEX.support,
    shape: (u, v) => oval(u, v, 0, 13.5, 8.5),
    mark: (u) => (Math.abs(u) < 3 ? HEAL : null),
  },
  // 전투 드론: 양옆이 뾰족한 마름모 판
  fight: { w: 34, h: 20, cx: 17, cy: 10, rim: HEX.support, shape: (u, v) => Math.abs(u) / 15.5 + Math.abs(v) / 9 < 1 },
};

const plates = new Map<string, Plate>();

function bakePlate(kind: BeaconKind, bright: boolean): Plate {
  const s = PLATES[kind];
  const c = document.createElement('canvas');
  c.width = s.w * PX;
  c.height = s.h * PX;
  const g = c.getContext('2d')!;
  const inside = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < s.w && j < s.h && s.shape(i + 0.5 - s.cx, j + 0.5 - s.cy);
  const near = (i: number, j: number, d: number): boolean => {
    for (let dj = -d; dj <= d; dj++) for (let di = -d; di <= d; di++) if (Math.abs(di) + Math.abs(dj) <= d && !inside(i + di, j + dj)) return true;
    return false;
  };
  for (let j = 0; j < s.h; j++) {
    for (let i = 0; i < s.w; i++) {
      if (!inside(i, j)) continue;
      // 바깥부터: 검은 테 한 줄 → 병과 색 테 두 줄 → 반투명한 어두운 판
      let color = 'rgba(11, 16, 22, 0.82)';
      if (near(i, j, 1)) color = INK;
      else if (near(i, j, 3)) color = (bright ? null : s.mark?.(i + 0.5 - s.cx, j + 0.5 - s.cy)) ?? (bright ? WHITE : s.rim);
      g.fillStyle = color;
      g.fillRect(i * PX, j * PX, PX, PX);
    }
  }
  return { c, ox: s.cx * PX, oy: s.cy * PX };
}

/** 무리에 묻히는 포탑과 드론을 도드라지게 하는 받침. 몸 바로 앞에 그린다. turret·heavy 는 발밑(땅), medic·fight 는 떠 있는 드론의 몸 둘레 */
export function drawBeacon(ctx: CanvasRenderingContext2D, x: number, y: number, kind: BeaconKind, at: number, still: boolean): void {
  // 조용한 맥: 2초에 한 번 테가 잠깐 밝아진다. 움직임을 줄이면 늘 같은 그림
  const bright = !still && at % 2 < 0.16;
  const key = bright ? `${kind}+` : kind;
  let p = plates.get(key);
  if (!p) {
    p = bakePlate(kind, bright);
    plates.set(key, p);
  }
  ctx.drawImage(p.c, snapPx(x) - p.ox, snapPx(y) - p.oy);
}
