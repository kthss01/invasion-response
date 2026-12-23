// 벽에 붙는 임무 그림 (순수 계산, DOM 없음): 실내 맵의 문, 기지 방어전의 침입 지점.
// 벽과 같은 시점으로 찍는다 (terrain/interior.ts): 밝은 윗면과 그 아래 어두운 앞면. 단위는 아트 픽셀.
import { hash3, rand3, vnoise } from '../../terrain/noise';
import type { Pixels } from '../aliens/raster';

/** 네모난 그림 한 장 */
export interface Plate {
  w: number;
  h: number;
  px: Pixels;
}

const INK = 0x07070c;

class Painter implements Plate {
  readonly px: Pixels;
  constructor(readonly w: number, readonly h: number) {
    this.px = new Uint8ClampedArray(w * h * 4);
  }
  put(x: number, y: number, c: number, a = 255): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const o = (y * this.w + x) * 4;
    this.px[o] = c >> 16;
    this.px[o + 1] = (c >> 8) & 255;
    this.px[o + 2] = c & 255;
    this.px[o + 3] = a;
  }
}

// ─── 문 ───

export type DoorSkin = 'ship' | 'base';
/** 여는 동작의 장 수. 0 = 닫힘, DOOR_STEPS = 다 열림(문짝 없음) */
export const DOOR_STEPS = 7;
/** 벽 앞면과 같은 높이 (terrain/interior.ts FACE) */
const FACE = 9;
/** 벽 끝의 문틀 두께 */
export const JAMB = 3;

export interface DoorSpec {
  skin: DoorSkin;
  /** 그림 크기 (px) */
  w: number;
  h: number;
  /** 잠긴 격문: 이음매를 가로지르는 죔쇠 */
  locked: boolean;
  /** 0 닫힘 ~ DOOR_STEPS 열림, 'broken' 부서짐 */
  step: number | 'broken';
  /** 죔쇠 불빛 (0, 1) */
  blink: number;
}

interface DoorStyle {
  top: readonly [number, number, number];
  edge: number;
  face: readonly [number, number];
  jamb: number;
  lamp: number;
}
const DOOR_STYLES: Record<DoorSkin, DoorStyle> = {
  ship: { top: [0x3a3355, 0x4b426c, 0x5f5587], edge: 0x9a8ec4, face: [0x241f36, 0x2f2946], jamb: 0x8b90b4, lamp: 0xb9b2e6 },
  base: { top: [0x515a5f, 0x626c71, 0x747f84], edge: 0xa9b4b8, face: [0x2b3134, 0x363d41], jamb: 0x9aa4a8, lamp: 0xd8e2e6 },
};
const LOCK = [0xb8641e, 0xffb45a] as const;
const HAZARD = [0xd6a62a, 0x17191c] as const;

/** 이음매의 어긋남: 비행체는 맞물린 이빨, 기지는 곧은 선 */
const tooth = (skin: DoorSkin, c: number): number => (skin === 'ship' ? Math.abs(((c + 5) % 10) - 5) * 2 - 5 : 0);

export function bakeDoor(spec: DoorSpec): Plate {
  const { skin, w, h, locked, step, blink } = spec;
  const st = DOOR_STYLES[skin];
  const p = new Painter(w, h);
  const tall = h >= w;
  const L = tall ? h : w;
  const T = tall ? w : h;
  const mid = L / 2;
  const broken = step === 'broken';
  /** 두 짝이 벽 속으로 물러난 거리 */
  const slide = broken ? 0 : step <= 1 ? 0 : Math.round(((step - 1) / (DOOR_STEPS - 1)) * (mid + 6));
  /** (a, c) = (문을 따라, 문을 가로질러). 왼쪽·위쪽 짝이면 -1, 다른 짝이면 1, 문짝이 없으면 0 */
  const leaf = (a: number, c: number): -1 | 0 | 1 => {
    if (c < 1 || c >= T - 1 || a < 0 || a >= L) return 0;
    if (broken) {
      // 벽에 물린 채 찢긴 밑동만 남는다
      const stub = 5 + rand3(c >> 2, 1, 0x71) * 11;
      if (a < stub) return -1;
      return a >= L - 5 - rand3(c >> 2, 2, 0x71) * 11 ? 1 : 0;
    }
    const seam = mid + tooth(skin, c);
    if (a < seam - slide) return -1;
    return a >= seam + slide ? 1 : 0;
  };
  const at = (x: number, y: number): -1 | 0 | 1 => (tall ? leaf(y, x) : leaf(x, y));

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = tall ? y : x;
      const c = tall ? x : y;
      const side = at(x, y);
      if (side === 0) {
        // 바닥 레일: 열린 자리에도 문이 있던 줄이 남는다
        if ((c === (T >> 1) - 3 || c === (T >> 1) + 2) && a >= JAMB && a < L - JAMB) p.put(x, y, 0x0c0d14, 150);
        else if (c === (T >> 1) - 2 && a >= JAMB && a < L - JAMB && a % 6 < 3) p.put(x, y, st.top[1], 110);
        if ((at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1)) !== 0) p.put(x, y, INK);
        continue;
      }
      // 문짝은 미끄러져도 무늬가 함께 간다
      const own = a - side * -slide;
      // 앞면: 아래쪽이 비어 있으면 높이가 보인다. 벽에 닿은 끝은 이어진 것으로 본다
      const below = y + FACE >= h ? !tall : at(x, y + FACE) === 0;
      if (below) {
        const lip = y + FACE - 1 < h && at(x, y + FACE - 1) !== 0;
        p.put(x, y, lip ? st.edge : x % 8 === 0 ? st.face[0] : st.face[1]);
        continue;
      }
      const near = Math.abs(own - (mid + tooth(skin, c)));
      let color: number;
      if (near < 1.5) color = side < 0 ? INK : st.edge;
      else if (c === 1) color = st.edge;
      else if (c >= T - 3) color = st.top[0];
      else if (skin === 'ship') {
        // 겹친 껍질 판: 이빨은 이음매 곁에만 있고, 그 뒤로는 넓은 판이 활처럼 휘어 겹친다. 가운데로 등뼈가 지난다
        const far = Math.abs(own - mid);
        const bow = ((c - T / 2) / (T / 2)) ** 2 * 5;
        const k = Math.floor(far + bow) % 17;
        const spine = Math.abs(c - (T - 1) / 2);
        if (near < 4) color = st.top[2];
        else if (far < 9) color = st.top[0];
        else if (k === 0) color = INK;
        else if (spine < 3) color = spine < 1 ? st.edge : st.top[2];
        else color = k === 1 ? st.edge : k < 6 ? st.top[2] : k < 12 ? st.top[1] : st.top[0];
      } else {
        const k = Math.floor(near);
        if (k >= 2 && k < 8) color = HAZARD[((a + c) >> 2) & 1]; // 이음매 옆 경고 줄무늬
        else if (k === 8 || k % 18 === 17) color = st.top[0];
        else if (k % 18 === 4 && (c === 4 || c === T - 5)) color = st.edge; // 리벳
        else color = st.top[hash3(k >> 2, c >> 2, 0x33) % 7 === 0 ? 1 : 2];
      }
      p.put(x, y, color);
    }
  }

  const put = (a: number, c: number, color: number): void => (tall ? p.put(c, a, color) : p.put(a, c, color));
  // 죔쇠: 잠겼으면 이음매를 가로질러 물고 있고, 풀리면(1) 문짝 쪽으로 물러난다
  if (locked && !broken && step <= 1) {
    const open = step === 1;
    for (const f of [0.22, 0.5, 0.78]) {
      const c0 = Math.round(T * f);
      const long = f === 0.5 ? 13 : 9;
      for (let i = -long; i <= long; i++) {
        for (let k = -3; k <= 3; k++) {
          if (open && Math.abs(i) < long - 4) continue;
          const rim = Math.abs(i) === long || Math.abs(k) === 3;
          const lit = Math.abs(k) <= 1 && Math.abs(i) < long - 2;
          put(Math.round(mid) + i, c0 + k, rim ? INK : lit && !open ? LOCK[blink] : st.edge);
        }
      }
    }
  }
  if (broken) {
    // 떨어진 문짝 조각: 납작하고 어둡다. 엄폐물로 보이지 않게 작게 둔다
    for (let i = 0; i < 9; i++) {
      const a0 = Math.round(L * (0.14 + 0.08 * i + rand3(i, 3, 0x72) * 0.05));
      const c0 = 3 + Math.floor(rand3(i, 4, 0x72) * (T - 10));
      const len = 3 + (hash3(i, 5, 0x72) % 4);
      for (let k = 0; k < len; k++) for (let j = 0; j < 3; j++) put(a0 + k + (j >> 1), c0 + j, j === 0 ? st.top[1] : j === 1 ? st.top[0] : INK);
    }
  }
  // 문틀: 벽 끝에 박힌 기둥과 등. 닫혀 잠겼으면 호박색, 지나갈 수 있으면 흰빛
  for (let a = 0; a < JAMB; a++) {
    for (let c = 0; c < T; c++) {
      const lamp = a === 1 && Math.abs(c - T / 2) < 3;
      const shut = locked && !broken && step === 0;
      const color = lamp ? (broken ? INK : shut ? LOCK[blink] : st.lamp) : a === JAMB - 1 ? INK : c % 9 === 0 ? st.top[0] : st.jamb;
      put(a, c, color);
      put(L - 1 - a, c, color);
    }
  }
  return p;
}

// ─── 침입 지점 ───

export type BreachLook = 'warn0' | 'warn1' | 'warn2' | 'open' | 'done';
export const BREACH_CELL = 128;
/** 침입 지점 중심에서 벽 안쪽 면까지 (px). 배치가 벽에서 한 칸(40) 안쪽이다 */
const WALL_AT = -20;
const HALF = 47;
const DIRT = [0x1d1712, 0x2b221a, 0x3d3126, 0x55463a] as const;
const RUBBLE = [0x23272a, 0x3a4043, 0x555d61, 0x79848a] as const;
const FIRE = [0x8e2c18, 0xff6b4a, 0xffc48a] as const;

/** 벽을 따라 찢긴 가장자리. i 로 바깥·안쪽 선을 가른다 */
const ragged = (v: number, i: number): number => vnoise(v / 7, i * 9.7, 0x5e) - 0.5;

/**
 * quarter = 방 안쪽 방향 (0 오른쪽, 1 아래, 2 왼쪽, 3 위). phase 0~3 은 불빛과 화살표의 깜빡임.
 * 예고: 벽의 금이 자라고 바닥에 들이닥칠 방향의 화살표. 뚫림: 벽을 뜯은 검은 굴과 흙. 끝남: 돌로 메워진 굴.
 */
export function bakeBreach(look: BreachLook, quarter: number, phase: number): Plate {
  const n = BREACH_CELL;
  const p = new Painter(n, n);
  const [dx, dy] = ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[quarter];
  const put = (u: number, v: number, color: number, a = 255): void => p.put(Math.round(n / 2 - 0.5 + u * dx - v * dy), Math.round(n / 2 - 0.5 + u * dy + v * dx), color, a);
  const each = (fn: (u: number, v: number) => void): void => {
    for (let u = -44; u < 60; u++) for (let v = -HALF - 2; v <= HALF + 2; v++) fn(u, v);
  };
  const warn = look === 'warn0' ? 1 : look === 'warn1' ? 2 : look === 'warn2' ? 3 : 0;

  if (warn > 0) {
    // 들이닥칠 자리: 네 귀퉁이와 안쪽을 가리키는 화살표. 차례로 밝아진다
    for (const s of [-1, 1]) {
      for (let i = 0; i < 14; i++) for (let k = 0; k < 2; k++) {
        put(WALL_AT + 2 + i, s * (HALF - k), FIRE[1], 220);
        put(55 - i, s * (HALF - k), FIRE[1], 220);
        put(55 - k, s * (HALF - i), FIRE[1], 220);
      }
    }
    for (let j = 0; j < 3; j++) {
      const on = phase % 4 === j;
      // 가운데는 남은 시간 글자 자리라 양옆에 둔다
      for (const s of [-1, 1]) for (let v = -7; v <= 7; v++) for (let k = 0; k < 4; k++) put(6 + j * 14 + 7 - Math.abs(v) + k, s * 34 + v, on ? FIRE[2] : FIRE[1], on ? 235 : 110);
    }
    // 금: 벽 가운데에서 갈라져 나온다
    const reach = 14 + warn * 11;
    for (let i = 0; i < 4 + warn * 2; i++) {
      let u = WALL_AT - 7;
      let v = (rand3(i, 0, 0x91) - 0.5) * 10 * warn;
      let turn = (i / (4 + warn * 2)) * Math.PI * 2;
      for (let k = 0; k < reach; k++) {
        turn += (rand3(i, k, 0x92) - 0.5) * 1.3;
        u += Math.cos(turn) * 0.55;
        v += Math.sin(turn) * 1.25;
        if (u < WALL_AT - 18 || u > WALL_AT + 6 || Math.abs(v) > HALF - 4) break;
        put(u, v, INK);
        put(u, v + 1, warn === 3 || (warn === 2 && k < reach / 2) ? FIRE[phase % 2 ? 1 : 0] : INK);
        put(u - 1, v, RUBBLE[3], 150);
      }
    }
    for (let i = 0; i < warn * 7; i++) put(WALL_AT + 2 + rand3(i, 5, 0x93) * 9, (rand3(i, 6, 0x93) - 0.5) * 76, RUBBLE[1 + (i % 2)]); // 떨어진 부스러기
    return p;
  }

  const open = look === 'open';
  const taper = (v: number): number => Math.sqrt(Math.max(0, 1 - (v / HALF) ** 2));
  const outer = (v: number): number => WALL_AT - 15 * taper(v) + ragged(v, 1) * 5;
  const inner = (v: number): number => WALL_AT + 16 * taper(v) + ragged(v, 2) * 9;
  const inside = (u: number, v: number): boolean => Math.abs(v) < HALF - 2 && u > outer(v) && u < inner(v);
  each((u, v) => {
    if (!inside(u, v)) {
      // 흩어진 흙: 바깥으로 갈수록 성기다
      const far = u - inner(v);
      if (far >= 0 && far < 16 && Math.abs(v) < HALF - 3 && rand3(u, v, 0x95) > 0.45 + far * 0.035) put(u, v, DIRT[(hash3(u, v, 0x96) % 2) + 1], 200);
      return;
    }
    const edge = Math.min(u - outer(v), inner(v) - u, (HALF - 2 - Math.abs(v)) * 0.8);
    if (edge < 1.2) put(u, v, INK);
    else if (edge < 3.4) put(u, v, u < WALL_AT ? RUBBLE[3] : DIRT[3]);
    else if (edge < 6 + ragged(u + v, 3) * 3) put(u, v, u < WALL_AT ? RUBBLE[1] : DIRT[2]);
    else if (open) {
      // 굴 속: 깊어질수록 검고, 안쪽 벽에 붉은 기운이 돈다
      const glow = edge < 9 && vnoise(u / 4, (v + phase * 2) / 5, 0x97) > 0.62;
      put(u, v, glow ? FIRE[phase % 2 ? 1 : 0] : edge < 11 ? DIRT[0] : 0x050507);
    } else {
      // 무너져 메워진 굴: 돌덩이
      const s = 8;
      let d1 = 99;
      let d2 = 99;
      let t = 0;
      let lit = 0;
      for (let r = Math.floor(u / s) - 1; r <= Math.floor(u / s) + 1; r++) {
        for (let q = Math.floor(v / s) - 1; q <= Math.floor(v / s) + 1; q++) {
          const du = u - (r + rand3(r, q, 0x98)) * s;
          const dv = v - (q + rand3(r, q, 0x9a)) * s;
          const d = Math.hypot(du, dv);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            t = hash3(r, q, 0x9b) % 3;
            // 화면 왼쪽 위를 보는 면이 밝다
            lit = du * dx - dv * dy + (du * dy + dv * dx);
          } else if (d < d2) d2 = d;
        }
      }
      put(u, v, d2 - d1 < 1.1 ? INK : RUBBLE[lit < -2 ? Math.min(3, t + 1) : lit > 3 ? Math.max(0, t - 1) : t]);
    }
  });
  // 튀어나온 벽 조각: 납작하고 어두워 엄폐물(낮은 물체)로 보이지 않는다
  for (let i = 0; i < 11; i++) {
    const u0 = WALL_AT + 14 + rand3(i, 1, 0x99) * 26;
    const v0 = (rand3(i, 2, 0x99) - 0.5) * 82;
    const s = 2 + (hash3(i, 3, 0x99) % 4);
    for (let a = -1; a <= s; a++) for (let b = -1; b <= s + 1; b++) put(u0 + a, v0 + b, a < 0 || b < 0 || a === s || b === s + 1 ? INK : (a + b) % 5 === 0 ? RUBBLE[0] : RUBBLE[1 + (i % 2)]);
  }
  return p;
}
