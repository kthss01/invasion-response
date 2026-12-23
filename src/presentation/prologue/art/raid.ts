// 장면 2: 침공. 불타는 도시 위의 거대한 비행체, 빛줄기를 타고 내려와 거리로 걸어 나오는 외계인.
import { alien, ship } from './actors';
import { beam, disc, flames, glow, px, rnd, sky, smokeColumn, stars, type Ctx, type Painter } from './kit';

const raidSky: Painter = (s) => {
  sky(s, [
    [-0.1, '#0a0614'],
    [0.3, '#1c0f2a'],
    [0.55, '#4a1c34'],
    [0.8, '#a2452f'],
  ]);
  stars(s, 60, 14, 5);
  // 불빛에 물든 연기 구름 띠
  for (let i = 0; i < 90; i++) {
    const x = rnd(i, 1, 2) * (s.w + 60) - 30;
    const y = 108 + rnd(i, 2, 2) * 62;
    const r = 4 + Math.floor(rnd(i, 3, 2) * 11);
    disc(s.g, x, y, r, y > 145 ? '#5e2530' : '#33172c');
    disc(s.g, x - r * 0.2, y + r * 0.45, Math.round(r * 0.6), y > 145 ? '#8a3a30' : '#4d2032');
  }
};

/** 건물 하나. lit = 불 켜진 창 비율 */
function tower(g: Ctx, x: number, base: number, w: number, h: number, seed: number, o: { wall: string; side: string; lit: number; win: string; broken?: boolean }): void {
  for (let i = 0; i < w; i++) {
    const cut = o.broken ? Math.round(rnd((x + i) >> 2, 9, seed) * h * 0.28 * Math.abs(Math.sin(i / 5 + seed))) : 0;
    px(g, x + i, base - h + cut, 1, h - cut, i > w * 0.72 ? o.side : o.wall);
  }
  for (let wy = base - h + 6; wy < base - 5; wy += 6) {
    for (let wx = x + 3; wx < x + w - 3; wx += 5) {
      if (rnd(wx, wy, seed) < o.lit) px(g, wx, wy, 2, 3, o.win);
      else px(g, wx, wy, 2, 3, '#00000050');
    }
  }
  if (!o.broken && rnd(x, 4, seed) > 0.6) px(g, x + w / 2, base - h - 9, 1, 9, o.wall);
}

const raidFar: Painter = (s) => {
  for (let x = -s.m, i = 0; x < s.w + s.m; i++) {
    const w = 14 + Math.floor(rnd(i, 1, 31) * 20);
    const mid = 1 - Math.abs((x + w / 2 - 320) / 360);
    tower(s.g, x, 214, w, 34 + rnd(i, 2, 31) * 34 + mid * 34, 31, { wall: '#3a1a30', side: '#4c2235', lit: 0.1, win: '#e59a52' });
    x += w - 1;
  }
};

const raidShip: Painter = ({ g }) => {
  glow(g, 320, 74, 250, 60, '#7cff6a', 0.28);
  ship(g, 'command', 320, 56, 100, 1.12, 0.12);
};

const raidBeams: Painter = ({ g }) => {
  beam(g, 320, 92, 226, 34, 92, '#a6ff4d', 0.55);
  // 양 날개 아래의 투하등에서 비스듬히 내려간다
  for (const d of [-1, 1]) {
    beam(g, 320 + d * 128, 60, 222, 7, 38, '#a6ff4d', 0.42, d * 26);
    glow(g, 320 + d * 128, 60, 12, 8, '#d8ffa0', 0.8);
  }
};

const raidCity: Painter = (s) => {
  const { g } = s;
  smokeColumn(g, 118, 176, 120, 58, 3, '#1a0d18', '#3a1a22', 9);
  smokeColumn(g, 520, 180, 130, 46, 8, '#1a0d18', '#3a1a22', 10);
  const row: readonly (readonly [number, number, number, boolean])[] = [
    [-32, 44, 118, false], [14, 34, 92, true], [50, 40, 134, false], [92, 38, 78, true], [132, 32, 104, false], [166, 40, 60, true],
    [430, 38, 66, true], [470, 34, 108, false], [506, 42, 84, true], [550, 38, 140, false], [590, 40, 96, true], [632, 44, 124, false],
  ];
  row.forEach(([x, w, h, broken], i) => tower(g, x, 246, w, h, 40 + i, { wall: '#140b1c', side: '#1f1024', lit: broken ? 0.03 : 0.2, win: i % 3 ? '#ffc163' : '#ffdc9a', broken }));
  for (const [x, y, w, h, k] of [[100, 170, 22, 26, 1], [176, 190, 26, 30, 2], [442, 184, 24, 28, 3], [514, 164, 24, 24, 4], [30, 158, 14, 16, 5], [604, 154, 18, 18, 6]] as const) {
    glow(g, x + w / 2, y - 4, w * 2, h * 1.4, '#ff7a2a', 0.5);
    // 불이 무너진 벽 틈에 떠 보이지 않게 아래를 벽으로 받친다
    px(g, x - 2, y - 1, w + 4, 34, '#140b1c');
    flames(g, x, y, w, h, k);
  }
  // 넓은 거리: 가운데로 모이는 원근, 불빛이 비친 젖은 길
  for (let y = 208; y < s.h + s.m; y++) {
    const k = (y - 208) / 62;
    const half = 104 + k * 250;
    px(g, 320 - half, y, half * 2, 1, y % 3 ? '#1b1220' : '#21162a');
    px(g, 320 - 30 - k * 60, y, 60 + k * 120, 1, y % 2 ? '#2f3a26' : '#26301f');
    if (y % 2) px(g, 320 - half, y, 26, 1, '#4d2420');
    if (y % 2) px(g, 320 + half - 26, y, 26, 1, '#4d2420');
  }
};

const raidAliens: Painter = ({ g }) => {
  const back = { shade: 0.42, shadeColor: '#101a10' };
  // 멀리 빛줄기 아래로 내려서는 무리
  for (const [x, y, k] of [[282, 214, 0.55], [304, 211, 0.5], [340, 212, 0.52], [362, 215, 0.55], [322, 218, 0.62]] as const) alien(g, 'chaser', x, y, { scale: k * 1.3, ...back });
  alien(g, 'brute', 262, 230, { scale: 1.25, dir: 2.3, ...back });
  alien(g, 'runner', 384, 229, { scale: 1.5, dir: 1.6, ...back });
  alien(g, 'chaser', 410, 240, { scale: 1.7, dir: 1.7, pose: { name: 'move', k: 0.6 }, shade: 0.3 });
  alien(g, 'chaser', 226, 243, { scale: 1.8, dir: 2.4, shade: 0.3 });
  // 앞장선 둘: 갑주를 두른 큰 것과 마른 척후
  alien(g, 'brute', 330, 249, { scale: 2.5, dir: 2, pose: { name: 'move', k: 0.5 }, shade: 0.16 });
  alien(g, 'spitter', 446, 254, { scale: 2.3, dir: 1.8, shade: 0.18 });
  alien(g, 'chaser', 192, 256, { scale: 2.6, dir: 2.3, pose: { name: 'move', k: 0.75 }, shade: 0.18 });
};

const raidFront: Painter = (s) => {
  const { g } = s;
  // 무너진 벽과 뒤집힌 차의 검은 윤곽이 양옆을 막는다
  for (let x = -s.m; x < 96; x++) {
    const y = 176 + (x + 30) * 0.72 + rnd(x >> 3, 1, 6) * 18 + rnd(x, 2, 6) * 2;
    px(g, x, y, 1, s.h + s.m - y, '#07040b');
    px(g, x, y, 1, 1, '#7a3524');
  }
  for (let x = 560; x < s.w + s.m; x++) {
    const y = 262 - (x - 560) * 0.74 + rnd(x >> 3, 3, 6) * 16 + rnd(x, 4, 6) * 2;
    px(g, x, y, 1, s.h + s.m - y, '#07040b');
    px(g, x, y, 1, 1, '#7a3524');
  }
  for (const [x, y, h] of [[20, 196, 34], [44, 214, 26], [606, 206, 32], [632, 190, 30]] as const) {
    px(g, x, y - h, 2, h, '#07040b');
    px(g, x - 5, y - h, 8, 1, '#07040b');
  }
};

export const RAID = { 'raid-sky': raidSky, 'raid-far': raidFar, 'raid-ship': raidShip, 'raid-beams': raidBeams, 'raid-city': raidCity, 'raid-aliens': raidAliens, 'raid-front': raidFront };
