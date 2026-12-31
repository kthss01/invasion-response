// 지원 화기 열한 가지의 카드 그림 (결정 100·113, 19 문서 5.1절). 그리는 규칙은 tacticScenes.ts 와 같다: 단계가 오르면 개수나 크기가 설명과 같이 달라진다.
// 자체 제작 도안이다. 단색 사각형만 쓴다.
import type { SupportId } from '../../content/survivorShift';
import { ALIEN, blob, boom, box, BRUTE, DRONE, FRONT, line, PLANE, put, ring, SCENE_H, SCENE_LOOP, SCENE_W, SOLDIER, type Pen } from './scenePen';

export type Scene = (p: Pen, level: number, t: number) => void;

const [CX, CY] = [SCENE_W / 2, SCENE_H / 2];
const alien = (p: Pen, x: number, y: number, tint?: string): void => put(p, ALIEN, x - 4, y - 3, tint);
const clamp = (v: number): number => Math.max(0, Math.min(1, v));
/** 흩어진 무리의 자리 */
const CROWD: readonly [number, number][] = [[14, 12], [32, 9], [52, 14], [72, 9], [92, 13], [22, 28], [42, 30], [62, 27], [84, 30], [12, 44], [34, 46], [54, 45], [74, 47], [94, 44]];

/** 박격포 사격: 하늘에서 줄을 그으며 떨어진 포탄이 무리를 지운다. 3·5·8발 */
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

/** 유도 미사일: 흩어져 날아가 저마다 다른 적을 맞힌다. 3·5·9발 */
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

/** 무장 드론: 단계만큼의 드론이 분대를 돌며 가장 가까운 적에게 기총을 쏜다 */
const escortDrone: Scene = (p, level, t) => {
  const at = (a: number, k = 1): [number, number] => [CX + Math.cos(a) * 30 * k, CY + Math.sin(a) * 16 * k];
  ring(p, '#2c4a66', CX, CY, 30, 16, 1, 3);
  put(p, FRONT, CX - 9, CY - 5);
  put(p, FRONT, CX + 1, CY - 3);
  // 드론 간격만큼만 돌면 되풀이가 끊기지 않는다. 드론이 하나면 한 바퀴
  const turn = (t / SCENE_LOOP) * (Math.PI * 2);
  const drones = Array.from({ length: level }, (_, i) => (i / level) * Math.PI * 2 + turn);
  const foes = [0.3, 1.15, 1.95, 2.75, 3.5, 4.3, 5.1, 5.9];
  const aim = drones.map((d) => foes.reduce((b, a) => (Math.cos(d - a) > Math.cos(d - b) ? a : b)));
  const flick = Math.floor(t * 12) % 2 === 0;
  for (const a of foes) {
    const hit = aim.includes(a);
    const [x, y] = at(a, 1.45);
    alien(p, x, y, hit && flick ? '#ffffff' : undefined);
    if (hit) for (const [dx, dy] of [[-6, -4], [5, -3], [-5, 4]]) box(p, flick ? '#ffe08a' : '#ff9a3a', x + dx, y + dy, 2, 1);
  }
  drones.forEach((d, i) => {
    const [x, y] = at(d);
    const [fx, fy] = at(aim[i], 1.45);
    // 끊어 쏘는 예광탄
    for (let n = 0; n < 4; n++) {
      const f = (t * 5 + n / 4) % 1;
      box(p, '#ffd27a', x + (fx - x) * f, y + (fy - y) * f, 2, 1);
    }
    put(p, DRONE, x - 4, y - 3);
    if (flick) box(p, '#ffffff', x + Math.sign(fx - x) * 4 - 1, y + Math.sign(fy - y) * 2 - 1, 2, 2);
  });
};

/** 산포 지뢰: 걸어간 자리에 지뢰가 남고, 따라오던 적이 밟는다. 2단계는 더 촘촘히 더 많이, 3단계는 폭발이 넓다 */
const mineTrail: Scene = (p, level, t) => {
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

/** 소이탄: 떨어진 자리가 몇 초 동안 불타는 바닥이 된다. 1·2·3곳이고 3단계는 더 오래 탄다 */
const flameRing: Scene = (p, level, t) => {
  const spots = ([[[52, 28]], [[30, 22], [74, 34]], [[20, 20], [54, 36], [86, 20]]] as const)[level - 1];
  const [rx, ry] = [15, 9];
  const end = level >= 3 ? 1.9 : 1.5;
  const at = (i: number): number => 0.3 + i * 0.1;
  for (const [x, y] of CROWD) {
    const i = spots.findIndex(([sx, sy]) => ((x - sx) / (rx + 3)) ** 2 + ((y - sy) / (ry + 3)) ** 2 < 1);
    if (i < 0 || t <= at(i)) alien(p, x, y);
    else if (t < at(i) + 0.35) alien(p, x, y, '#ff9a3a');
    else box(p, '#6a5148', x - 2, y, 4, 2);
  }
  const f = Math.floor(t * 8);
  spots.forEach(([x, y], i) => {
    const k = (t - at(i)) / 0.25 + 1;
    if (k > 0 && k < 1) {
      // 날아오는 소이탄
      box(p, '#8a99a3', x + 8 * (1 - k) - 1, y - 40 * (1 - k) - 3, 2, 4);
      box(p, '#ffb84a', x + 8 * (1 - k) - 1, y - 40 * (1 - k) - 5, 2, 2);
    }
    if (t > at(i) && t < end) {
      blob(p, '#d8602a', x, y, rx, ry, 1);
      blob(p, '#ffb84a', x, y, rx - 2, ry - 1, 2, f);
      blob(p, '#ffe08a', x, y, rx - 6, ry - 4, 3, f * 2);
      for (let n = 0; n < 5; n++) {
        const h = 3 + ((n * 3 + f) % 4);
        box(p, n % 2 ? '#ffb84a' : '#ff9a3a', x - rx + 3 + n * ((rx * 2 - 7) / 4), y - ry - h + 4, 2, h);
      }
    } else if (t >= end) blob(p, '#4a3a34', x, y, rx, ry, 2);
  });
};

/** 지향성 폭약: 적이 많은 쪽으로 파편을 부채꼴로 퍼붓는다. 2단계는 부채꼴이 넓고, 3단계는 앞뒤 두 방향 */
const lanceBeam: Scene = (p, level, t) => {
  const half = [0.42, 0.66, 0.66][level - 1];
  const dirs = level >= 3 ? [0, Math.PI] : [0];
  const [ox, oy] = level >= 3 ? [CX, CY] : [22, CY];
  const len = level >= 3 ? 46 : 74;
  const k = (t - 0.5) / 0.4;
  const off = (x: number, y: number, d: number): number => Math.abs(Math.atan2(Math.sin(Math.atan2(y - oy, x - ox) - d), Math.cos(Math.atan2(y - oy, x - ox) - d)));
  const foes: readonly (readonly [number, number])[] = level >= 3
    ? [[70, 28], [84, 21], [84, 35], [72, 15], [34, 28], [20, 21], [20, 35], [32, 41], [52, 6], [52, 50]]
    : [[44, 28], [60, 22], [60, 34], [78, 28], [92, 20], [92, 36], [64, 2], [64, 54], [36, 6], [36, 50]];
  for (const [x, y] of foes) {
    const dist = Math.hypot(x - ox, y - oy);
    const hit = dist < len + 4 && dirs.some((d) => off(x, y, d) < half + 0.08);
    const since = t - 0.5 - (dist / len) * 0.4;
    if (!hit || since < 0) alien(p, x, y);
    else if (since < 0.3) alien(p, x + ((x - ox) / dist) * 5, y + ((y - oy) / dist) * 5, '#ffffff'); // 밀려난다
  }
  for (const d of dirs) {
    // 터지기 전: 부채꼴의 두 변을 점선으로 보인다
    if (t < 0.5) for (const s of [-1, 1]) for (let r = 6; r < len; r += 4) box(p, '#7a5a2a', ox + Math.cos(d + s * half) * r, oy + Math.sin(d + s * half) * r, 1, 1);
    if (k > 0 && k < 1.5) {
      const n = Math.round((half * 2) / 0.11) + 1;
      for (let i = 0; i < n; i++) {
        if (k > 1 && (i + Math.floor(t * 20)) % 2) continue;
        const a = d - half + (i * half * 2) / (n - 1);
        const r = len * Math.min(1, k) * (0.72 + (0.28 * ((i * 7) % 4)) / 3);
        box(p, '#7a5a2a', ox + Math.cos(a) * (r - 9), oy + Math.sin(a) * (r - 9), 1, 1);
        box(p, '#ff9a3a', ox + Math.cos(a) * (r - 4), oy + Math.sin(a) * (r - 4), 2, 1);
        box(p, '#ffe08a', ox + Math.cos(a) * r, oy + Math.sin(a) * r, 2, 2);
      }
    }
    // 폭약 몸통
    const bx = ox + Math.cos(d) * (level >= 3 ? 8 : 0);
    box(p, '#5b6b45', bx - 1, oy - 4, 3, 9);
    box(p, '#7d9160', bx - 1 + (d === 0 ? 2 : 0), oy - 3, 1, 7);
    if (k > 0 && k < 0.25) box(p, '#ffffff', bx - 2 + Math.cos(d) * 3, oy - 5, 5, 11);
  }
  if (level >= 3) put(p, FRONT, CX - 4, CY - 5);
  else put(p, SOLDIER, 4, 22);
};

/** 기총 소사: 공격기가 지나가며 긴 띠를 훑는다. 2단계는 띠가 굵고, 3단계는 두 줄을 나란히 훑는다 */
const arcBolt: Scene = (p, level, t) => {
  const rows = level >= 3 ? [17, 39] : [28];
  const w = level >= 2 ? 11 : 5;
  const flying = t > 0.35 && t < 1.15;
  const nose = t <= 0.35 ? -99 : flying ? -16 + ((t - 0.35) / 0.8) * (SCENE_W + 34) : 999;
  const foes: [number, number][] = [];
  for (const x of [16, 34, 52, 70, 88]) foes.push([x, 28]);
  for (const x of [25, 43, 61, 79]) foes.push([x, 22], [x, 34]);
  for (const x of [20, 56, 90]) foes.push([x, 11], [x, 45]);
  for (const [x, y] of foes) {
    const struck = rows.some((r) => Math.abs(y - r) < w / 2 + 2);
    if (!struck || nose < x) alien(p, x, y);
    else if (nose < x + 14) alien(p, x, y, '#ffffff');
  }
  for (const r of rows) {
    if (t <= 0.35) {
      // 훑을 띠의 예고
      for (let x = Math.floor(t * 20) % 6; x < SCENE_W; x += 6) {
        box(p, '#7a5a2a', x, r - w / 2 - 1, 3, 1);
        box(p, '#7a5a2a', x, r + w / 2 + 1, 3, 1);
      }
      continue;
    }
    for (let x = 1; x < Math.min(SCENE_W, nose - 8); x += 3) {
      const y = r + ((x * 7) % w) - (w - 1) / 2;
      if (nose - x < 30) box(p, (x + Math.floor(t * 16)) % 2 ? '#ffe08a' : '#ff9a3a', x, y - 1, 2, 2);
      else box(p, '#4a3a34', x, y, 2, 1);
    }
    if (flying) put(p, PLANE, nose - 12, r - 4);
  }
};

/** 최루 연막: 구름 속의 적이 느려지고 더 다친다. 1·2·3곳이고 3단계는 더 짙다 */
const cryoField: Scene = (p, level, t) => {
  const spots = ([[[60, 28]], [[44, 16], [70, 40]], [[36, 14], [60, 40], [84, 16]]] as const)[level - 1];
  const [rx, ry] = [15, 10];
  const inside = (x: number, y: number): boolean => spots.some(([sx, sy]) => ((x - sx) / rx) ** 2 + ((y - sy) / ry) ** 2 < 1);
  const f = Math.floor(t * 4);
  for (const [x, y] of spots) {
    blob(p, '#4b5a52', x, y, rx, ry, 1);
    blob(p, '#9fb3a0', x, y, rx - 1, ry - 1, level >= 3 ? 2 : 3, f);
    blob(p, '#c9d6c2', x - 6 + (f % 2), y - 3, 6, 4, 2, f);
    blob(p, '#c9d6c2', x + 6 - (f % 2), y + 2, 7, 4, 2, f + 1);
    box(p, '#56636c', x - 1, y - 1, 3, 3);
  }
  [8, 16, 24, 32, 40, 48].forEach((y, i) => {
    // 오른쪽에서 걸어온다. 구름 안에서는 느려지고, 오래 머물면 쓰러진다
    const steps = Math.floor(((t / SCENE_LOOP + i * 0.31) % 1) * 60);
    let [x, choked] = [108, 0];
    for (let s = 0; s < steps && choked < 26; s++) {
      const slow = inside(x, y);
      x -= slow ? 0.6 : 2.2;
      if (slow) choked++;
    }
    if (choked >= 26 || x < -4) return;
    alien(p, x, y, choked > 0 ? '#b8d0a8' : undefined);
    if (choked > 0 && (f + i) % 2) box(p, '#ff9a3a', x + 2, y - 6, 2, 2);
  });
};

/** 충격 수류탄: 고리가 퍼지며 적을 밀어낸다. 2단계는 넓게, 3단계는 잠깐 멈춘다 */
const shockwave: Scene = (p, level, t) => {
  const reach = level >= 2 ? 44 : 30;
  const k = clamp((t - 0.4) / 0.55);
  const back = t > 1.55 ? (t - 1.55) / 0.45 : 0;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    const d = 17 + ((level >= 2 ? 38 : 27) - 17) * Math.max(0, k * 1.2 - 0.2) * (1 - back);
    const x = CX + Math.cos(a) * d;
    const y = CY + Math.sin(a) * d * 0.58;
    alien(p, x, y);
    if (level >= 3 && k > 0.7 && back === 0) {
      const s = Math.floor(t * 8 + i) % 2;
      box(p, '#ffffff', x - 4 + s, y - 6, 2, 1);
      box(p, '#8fe3d0', x + 1 + s, y - 7, 2, 1);
    }
  }
  put(p, FRONT, CX - 4, CY - 5);
  if (k > 0 && k < 1) {
    ring(p, '#ffffff', CX, CY, 6 + (reach - 6) * k, (6 + (reach - 6) * k) * 0.58, 2);
    ring(p, '#aeb6bd', CX, CY, 2 + (reach - 6) * k, (2 + (reach - 6) * k) * 0.58, 1);
  }
};

/** 미끼 신호기: 불빛과 소리로 적을 한곳에 불러 모은 뒤 터진다. 2단계는 더 멀리서, 3단계는 두 곳 */
const gravityWell: Scene = (p, level, t) => {
  const wells: [number, number][] = level >= 3 ? [[27, 28], [77, 28]] : [[CX, CY]];
  const r = [22, 34, 27][level - 1];
  const k = clamp((t - 0.3) / 0.9);
  const live = t < 1.22;
  for (const [wx, wy] of wells) {
    ring(p, '#2c4a66', wx, wy, r, r * 0.58, 1, 4);
    if (!live) continue;
    // 퍼져 나가는 신호
    if (k > 0) for (let i = 0; i < 2; i++) {
      const s = (t * 1.5 + i / 2) % 1;
      ring(p, i ? '#7a5a2a' : '#ffd166', wx, wy, r * s, r * 0.58 * s, 1, 3);
    }
  }
  for (const [x, y] of CROWD) {
    const near = wells.find(([wx, wy]) => Math.hypot(x - wx, (y - wy) / 0.58) < r + 6);
    if (near && t > 1.25) continue;
    const pull = near ? k * k * 0.8 : 0;
    alien(p, x + ((near?.[0] ?? x) - x) * pull, y + ((near?.[1] ?? y) - y) * pull);
  }
  for (const [wx, wy] of wells) {
    if (live) {
      box(p, '#56636c', wx - 3, wy + 2, 7, 2);
      box(p, '#8a99a3', wx - 1, wy - 5, 3, 7);
      box(p, Math.floor(t * 10) % 2 ? '#ffffff' : '#ffd166', wx - 2, wy - 8, 5, 3);
    }
    boom(p, wx, wy, 16, (t - 1.22) / 0.65);
  }
};

/** 저격 지원: 화면 밖 저격반이 가장 튼튼한 적을 한 발로 끊는다. 한 번에 1·2·3기 */
const jointFire: Scene = (p, level, t) => {
  const bigs = [[44, 16], [72, 38], [90, 14]] as const;
  for (const [x, y] of [[26, 8], [62, 8], [30, 36], [50, 46], [92, 46], [68, 20], [98, 30]]) alien(p, x, y);
  put(p, FRONT, 6, 22);
  bigs.forEach(([x, y], i) => {
    const k = t - 0.6 - i * 0.12;
    if (i >= level || k < 0) put(p, BRUTE, x - 6, y - 5);
    else if (k < 0.12) put(p, BRUTE, x - 6, y - 5, '#ffffff');
    if (i >= level) return;
    if (t > 0.15 && k < 0 && Math.floor(t * 8) % 2) {
      // 조준 꺾쇠
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        box(p, '#ffd166', x + sx * 9 - (sx > 0 ? 3 : 0), y + sy * 8, 4, 1);
        box(p, '#ffd166', x + sx * 9, y + sy * 8 - (sy > 0 ? 3 : 0), 1, 4);
      }
    }
    if (k >= 0 && k < 0.3) line(p, k < 0.1 ? '#ffffff' : '#7a5a2a', -2, SCENE_H - 1, x, y, k < 0.1 ? 2 : 1);
    boom(p, x, y, 8, k / 0.5);
  });
};

export const SUPPORT_SCENES: Record<SupportId, Scene> = { barrage, seekers, escortDrone, mineTrail, flameRing, lanceBeam, arcBolt, cryoField, shockwave, gravityWell, jointFire };
