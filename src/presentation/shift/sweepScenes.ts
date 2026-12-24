// 광역 전술 열 가지의 카드 그림 (결정 100). 그리는 규칙은 tacticScenes.ts 와 같다: 단계가 오르면 개수나 크기가 달라진다.
// 자체 제작 도안이다.
import { ALIEN, boom, box, FRONT, line, put, ring, SCENE_H, SCENE_LOOP, SCENE_W, SOLDIER, type Pen } from './scenePen';

export type SweepSceneId = 'barrage' | 'flame' | 'arc' | 'lance' | 'mines' | 'seekers' | 'cryo' | 'well' | 'joint' | 'gear';
type Scene = (p: Pen, level: number, t: number) => void;

const [CX, CY] = [SCENE_W / 2, SCENE_H / 2];
const alien = (p: Pen, x: number, y: number, tint?: string): void => put(p, ALIEN, x - 4, y - 3, tint);
/** 흩어진 무리의 자리 */
const CROWD: readonly [number, number][] = [[14, 12], [32, 9], [52, 14], [72, 9], [92, 13], [22, 28], [42, 30], [62, 27], [84, 30], [12, 44], [34, 46], [54, 45], [74, 47], [94, 44]];

/** 포격 요청: 하늘에서 줄을 그으며 떨어진 포탄이 무리를 지운다. 3·5·8발 */
const barrage: Scene = (p, level, t) => {
  const spots = ([[30, 18], [72, 38], [54, 16], [16, 42], [90, 20], [44, 44], [10, 16], [92, 46]] as const).slice(0, [3, 5, 8][level - 1]);
  const at = (i: number): number => 0.35 + i * 0.09;
  for (const [x, y] of CROWD) if (!spots.some(([sx, sy], i) => t > at(i) + 0.12 && Math.hypot(sx - x, sy - y) < 17)) alien(p, x, y);
  spots.forEach(([x, y], i) => {
    const k = (t - at(i)) / 0.25 + 1;
    if (k > 0 && k < 1) {
      for (const [dx, dy] of [[-8, -6], [7, -6], [-8, 6], [7, 6]]) box(p, '#ffb84a', x + dx, y + dy, 2, 2);
      line(p, '#fff0c8', x + 5 * (1 - k), y - 46 * (1 - k) - 10, x + 3 * (1 - k), y - 46 * (1 - k), 2);
    }
    boom(p, x, y, 13, (t - at(i)) / 0.7);
  });
};

/** 화염 고리: 불줄기가 분대 둘레를 돈다. 단계만큼 줄기가 늘고 3단계는 더 길다 */
const flame: Scene = (p, level, t) => {
  const reach = level >= 3 ? 40 : 32;
  const turn = (t / SCENE_LOOP) * Math.PI * 2;
  const arms = Array.from({ length: level }, (_, i) => turn + (i / level) * Math.PI * 2);
  for (const [x, y] of CROWD) {
    const a = Math.atan2((y - CY) / 0.62, x - CX);
    if (Math.hypot(x - CX, (y - CY) / 0.62) > reach + 6 || !arms.some((r) => Math.cos(r - a) > 0.8)) alien(p, x, y);
    else box(p, '#6a5148', x - 2, y, 4, 2);
  }
  for (const a of arms) for (let d = 10; d < reach; d += 3) {
    const lag = a - (d / reach) * 0.35;
    const [x, y] = [CX + Math.cos(lag) * d, CY + Math.sin(lag) * d * 0.62];
    const s = 3 + (d / reach) * 5;
    box(p, '#d8602a', x - s / 2 - 1, y - s / 2 - 1, s + 2, s + 2);
    box(p, d % 2 ? '#ffb84a' : '#ffe08a', x - s / 2, y - s / 2, s * 0.8, s * 0.8);
  }
  put(p, FRONT, CX - 9, CY - 5);
  put(p, FRONT, CX + 1, CY - 3);
};

/** 연쇄 번개: 한 줄기가 적에서 적으로 옮겨 붙는다. 3단계는 두 갈래 */
const arc: Scene = (p, level, t) => {
  const chains: (readonly [number, number])[][] = level >= 3
    ? [[[28, 14], [42, 22], [56, 10], [70, 18], [84, 8], [98, 18]], [[28, 40], [42, 46], [56, 36], [70, 46], [84, 36], [98, 46]]]
    : [([[30, 20], [44, 36], [58, 20], [72, 38], [86, 20], [98, 38]] as const).slice(0, level === 1 ? 3 : 6)];
  const on = (t % 1) > 0.3 && (t % 1) < 0.62;
  const jag = Math.floor(t * 20) % 2 ? 3 : -3;
  const extra = level === 1 ? ([[72, 38], [86, 20]] as const) : [];
  for (const c of [...chains, extra]) for (const [x, y] of c) alien(p, x, y, on && c !== extra ? '#ffffff' : undefined);
  put(p, SOLDIER, 6, 23);
  if (!on) return;
  for (const c of chains) {
    let [px, py] = [16, 28];
    for (const [x, y] of c) {
      const [mx, my] = [(px + x) / 2, (py + y) / 2 + jag];
      line(p, '#3f8fb8', px, py + 1, mx, my + 1, 2);
      line(p, '#3f8fb8', mx, my + 1, x, y + 1, 2);
      line(p, '#e8fbff', px, py, mx, my);
      line(p, '#e8fbff', mx, my, x, y);
      [px, py] = [x, y];
    }
  }
};

/** 관통 광선: 한 줄로 선 적을 모두 꿰뚫는다. 2단계는 굵게, 3단계는 세 방향 */
const lance: Scene = (p, level, t) => {
  const from: [number, number] = level >= 3 ? [CX, CY] : [18, CY];
  const ends: [number, number][] = level >= 3 ? [[SCENE_W, CY - 6], [8, 0], [14, SCENE_H]] : [[SCENE_W, CY]];
  const w = level >= 2 ? 9 : 5;
  const on = t > 0.5 && t < 1.05;
  const crowd: [number, number][] = level >= 3 ? [[70, 25], [84, 24], [97, 23], [38, 18], [24, 9], [38, 38], [26, 47], [70, 46], [54, 8]] : [[36, 28], [50, 28], [64, 28], [78, 28], [92, 28], [44, 12], [72, 46], [60, level >= 2 ? 21 : 10]];
  const hit = ([x, y]: [number, number]): boolean => ends.some(([ex, ey]) => {
    const l = Math.hypot(ex - from[0], ey - from[1]);
    const [dx, dy] = [(ex - from[0]) / l, (ey - from[1]) / l];
    return (x - from[0]) * dx + (y - from[1]) * dy > 0 && Math.abs((x - from[0]) * dy - (y - from[1]) * dx) < w / 2 + 4;
  });
  for (const c of crowd) if (!hit(c) || t < 0.72 || t > 1.7) alien(p, c[0], c[1], on && hit(c) ? '#ffffff' : undefined);
  if (on) for (const [ex, ey] of ends) {
    line(p, '#2f8f86', from[0], from[1] - w / 2, ex, ey - w / 2, w);
    line(p, '#bff5e6', from[0], from[1] - w / 4, ex, ey - w / 4, Math.ceil(w / 2));
    line(p, '#ffffff', from[0], from[1], ex, ey, level >= 2 ? 2 : 1);
  } else if (t > 0.2 && t <= 0.5) ring(p, '#bff5e6', from[0], from[1], 12 * (0.55 - t) * 3 + 2, 12 * (0.55 - t) * 3 + 2, 1, 2);
  if (level >= 3) put(p, FRONT, CX - 4, CY - 5);
  else put(p, SOLDIER, 6, 22);
};

/** 지뢰 살포: 걸어간 자리에 지뢰가 남고, 따라오던 적이 밟는다 */
const mines: Scene = (p, level, t) => {
  const n = [2, 4, 4][level - 1];
  const x = 40 + (t / SCENE_LOOP) * 52;
  const step = level === 1 ? 24 : 13;
  const r = level >= 3 ? 17 : 10;
  for (let i = 0; i < n; i++) {
    const mx = 12 + i * step;
    const boomAt = 0.7 + i * 0.22;
    if (t < boomAt) {
      box(p, '#8a99a3', mx - 4, 32, 9, 3);
      box(p, '#0a0f15', mx - 4, 35, 9, 1);
      box(p, Math.floor(t * 8 + i) % 2 ? '#ffb84a' : '#7a5a2a', mx - 1, 30, 3, 2);
      alien(p, mx - 8 * (boomAt - t) - 3, 28 + ((i * 7) % 12) - 6);
    }
    boom(p, mx, 31, r, (t - boomAt) / 0.6);
  }
  put(p, SOLDIER, x, 22);
};

/** 추적 미사일: 흩어져 날아가 저마다 다른 적을 맞힌다. 3·5·9발 */
const seekers: Scene = (p, level, t) => {
  const n = [3, 5, 9][level - 1];
  const targets = [CROWD[1], CROWD[12], CROWD[4], CROWD[9], CROWD[8], CROWD[0], CROWD[3], CROWD[10], CROWD[13]].slice(0, n);
  for (const c of CROWD) if (Math.hypot(c[0] - CX, c[1] - CY) > 14 && (t < 1 || !targets.includes(c))) alien(p, c[0], c[1]);
  targets.forEach(([x, y], i) => {
    const a = (i / n) * Math.PI * 2 + 0.4;
    const pos = (k: number): [number, number] => {
      const [bx, by] = [CX + Math.cos(a) * 24, CY + Math.sin(a) * 16];
      return [(1 - k) ** 2 * CX + 2 * k * (1 - k) * bx + k * k * x, (1 - k) ** 2 * CY + 2 * k * (1 - k) * by + k * k * y];
    };
    const k = (t - 0.3) / 0.7;
    if (k > 0 && k < 1) {
      for (let j = 1; j <= 5; j++) box(p, j < 3 ? '#b8c2c8' : '#56636c', ...pos(Math.max(0, k - j * 0.05)), 1, 1);
      const [mx, my] = pos(k);
      box(p, '#ffffff', mx - 1, my - 1, 3, 2);
    }
    boom(p, x, y, 8, (t - 1) / 0.6);
  });
  put(p, FRONT, CX - 4, CY - 5);
};

/** 냉각 장막: 장막 안의 적이 느려진다. 2단계는 넓게, 3단계는 언 적이 금이 간다 */
const cryo: Scene = (p, level, t) => {
  const r = level >= 2 ? 42 : 27;
  ring(p, '#9fdcf2', CX, CY, r, r * 0.6, 2, 2);
  ring(p, '#3d6f86', CX, CY, r * 0.7, r * 0.42, 1, 4);
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + 0.2;
    // 밖에서는 빠르게, 안에서는 천천히 다가온다
    const k = (t / SCENE_LOOP + i * 0.37) % 1;
    const d = k < 0.4 ? 60 - (60 - r) * (k / 0.4) : r - (k - 0.4) * 16;
    const [x, y] = [CX + Math.cos(a) * d, CY + Math.sin(a) * d * 0.6];
    const cold = d <= r;
    alien(p, x, y, cold ? '#a9dff2' : undefined);
    if (cold && level >= 3) {
      box(p, '#ffffff', x - 1, y - 3, 1, 3);
      box(p, '#ffffff', x, y, 1, 3);
      box(p, '#ff9a3a', x + 3, y - 5, 2, 2);
    }
  }
  put(p, FRONT, CX - 4, CY - 5);
};

/** 중력 덫: 적이 한곳으로 끌려가 함께 터진다. 2단계는 넓게, 3단계는 두 곳 */
const well: Scene = (p, level, t) => {
  const wells: [number, number][] = level >= 3 ? [[28, 28], [76, 28]] : [[CX, CY]];
  const r = level === 2 ? 46 : level === 3 ? 26 : 28;
  const k = Math.max(0, Math.min(1, (t - 0.3) / 0.9));
  for (const [wx, wy] of wells) {
    for (let i = 0; i < 3; i++) {
      const s = 1 - (((t * 1.5 + i / 3) % 1) + 1) % 1;
      if (k > 0 && k < 1) ring(p, i === 0 ? '#dfe9ff' : '#4a6a9a', wx, wy, r * s, r * 0.58 * s, 1, 2);
    }
    if (k > 0 && k < 1) box(p, '#ffffff', wx - 2, wy - 1, 4, 3);
  }
  for (const [x, y] of CROWD) {
    const near = wells.find(([wx, wy]) => Math.hypot(x - wx, (y - wy) / 0.58) < r + 6);
    if (near && t > 1.25) continue;
    const pull = near ? k * k * 0.85 : 0;
    alien(p, x + ((near?.[0] ?? x) - x) * pull, y + ((near?.[1] ?? y) - y) * pull);
  }
  for (const [wx, wy] of wells) boom(p, wx, wy, 16, (t - 1.22) / 0.65);
};

/** 합동 사격: 병과마다 다른 한 발이 함께 나간다. 단계가 오르면 되풀이가 잦아진다 */
const joint: Scene = (p, level, t) => {
  const every = [2, 1, 2 / 3][level - 1];
  const k = t % every;
  const big = level >= 3 ? 3 : 0;
  for (const y of [8, 20, 34, 46]) {
    put(p, FRONT, 6, y - 4);
    for (const x of [58, 78, 96]) alien(p, x, y, k > 0.2 && k < 0.42 ? '#ffffff' : undefined);
  }
  if (k <= 0.15 || k >= 0.6) return;
  const f = (k - 0.15) / 0.45;
  boom(p, 60, 9, 8 + big, f);
  if (f < 0.6) {
    line(p, '#bff5e6', 16, 20, SCENE_W, 20, level >= 3 ? 3 : 2);
    line(p, '#e8fbff', 16, 34, 56, 31);
    line(p, '#e8fbff', 56, 31, 78, 36);
    line(p, '#e8fbff', 78, 36, 96, 32);
  }
  boom(p, 78, 46, 11 + big, f);
};

/** 장비 순환: 수류탄의 대기 고리가 빨리 찬다. 3단계는 쓴 뒤 몰아 쏜다 */
const gear: Scene = (p, level, t) => {
  const x = level >= 3 ? 34 : CX;
  const every = [2, 1, 1][level - 1];
  const k = (t % every) / every;
  box(p, '#5b6b45', x - 6, 22, 13, 15);
  box(p, '#7d9160', x - 5, 23, 5, 12);
  box(p, '#8a99a3', x - 3, 17, 7, 5);
  box(p, '#e4e9e9', x + 4, 16, 2, 8);
  p.fillStyle = '#ffb84a';
  for (let i = 0; i < 40 * k; i++) {
    const a = -Math.PI / 2 + (i / 40) * Math.PI * 2;
    p.fillRect(Math.round(x + Math.cos(a) * 21), Math.round(28 + Math.sin(a) * 21), 2, 2);
  }
  ring(p, '#22303d', x, 28, 24, 24, 1, 3);
  if (k > 0.9) box(p, '#ffffff', x - 6, 22, 13, 15);
  for (let i = 0; i < level; i++) for (let j = 0; j < 4; j++) {
    box(p, '#e4e9e9', x + 30 + i * 7 + j, 24 + j, 2, 2);
    box(p, '#e4e9e9', x + 30 + i * 7 + j, 30 - j, 2, 2);
  }
  if (level >= 3) for (let i = 0; i < 4; i++) {
    const fx = 78 + ((t * 88 + i * 9) % 24);
    box(p, '#ffffff', fx, 13 + i * 10, 7, 1);
    box(p, '#ffd27a', fx - 6, 13 + i * 10, 6, 1);
  }
};

export const SWEEP_SCENES: Record<SweepSceneId, Scene> = { barrage, flame, arc, lance, mines, seekers, cryo, well, joint, gear };
