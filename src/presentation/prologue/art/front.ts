// 장면 3: 무너지는 전선. 실제 작전 화면과 같은 시점·지형·대원·외계인으로 그린다 (픽셀 크기도 같다).
import { barrier, car, crater, fire, sandbags, scorch } from '../../../terrain/props';
import { alien, terrain, trooper } from './actors';
import { disc, glow, line, px, rnd, type Painter } from './kit';

const SEED = 7;
const X0 = 60;
const Y0 = -40;

const frontField: Painter = (s) => {
  terrain(s, 'downtown', SEED, X0, Y0, (ox, oy) => [
    crater(ox + 300, oy + 70, 22, 4, 0x3a3128),
    crater(ox + 372, oy + 196, 26, 9, 0x3a3128),
    scorch(ox + 250, oy + 214, 34, 3),
    scorch(ox + 214, oy + 84, 30, 5),
    ...[34, 62, 90, 164, 192, 220].map((y, i) => barrier(ox + 236 + (i % 2) * 5, oy + y, Math.PI / 2 + (i % 3 ? 0.08 : -0.12), true)),
    sandbags(ox + 196, oy + 126, 0, 26),
    sandbags(ox + 176, oy + 226, -0.2, 22),
    car(ox + 262, oy + 130, 0.4, 3, true),
    car(ox + 150, oy + 60, 1.2, 8, true),
    car(ox + 330, oy + 228, 2.6, 5, true),
    ...fire(ox + 262, oy + 126, 13, 2),
    ...fire(ox + 150, oy + 56, 11, 6),
  ]);
  // 전선 바깥은 어둡게 가라앉히고, 외계 무리 쪽에 연둣빛을 깐다
  const { g } = s;
  g.save();
  g.globalAlpha = 0.24;
  px(g, -s.m, -s.m, s.w + s.m * 2, s.h + s.m * 2, '#1a0a1c');
  g.restore();
  glow(g, 560, 135, 250, 190, '#6fbf3a', 0.16);
  glow(g, 250, 128, 150, 100, '#ff8a3a', 0.2);
};

const frontUnits: Painter = ({ g }) => {
  // 외계 무리: 오른쪽에서 물밀듯이. 뒤(위)에서 앞(아래) 순서
  const crowd: { x: number; y: number; k: 'chaser' | 'runner' | 'brute' | 'spitter'; p: number }[] = [];
  for (let i = 0; i < 92; i++) {
    const r = rnd(i, 3, 12);
    const x = 346 + rnd(i, 1, 12) ** 0.8 * 320;
    crowd.push({ x, y: 14 + rnd(i, 2, 12) * 262, k: r > 0.93 ? 'brute' : r > 0.86 ? 'spitter' : r > 0.62 ? 'runner' : 'chaser', p: rnd(i, 4, 12) });
  }
  crowd.push({ x: 290, y: 104, k: 'runner', p: 0.2 }, { x: 318, y: 166, k: 'brute', p: 0.4 }, { x: 304, y: 200, k: 'chaser', p: 0.7 }, { x: 280, y: 50, k: 'chaser', p: 0.1 });
  crowd.sort((a, b) => a.y - b.y);
  for (const c of crowd) alien(g, c.k, c.x, c.y, { dir: 4 + (c.p - 0.5) * 0.9, pose: { name: 'move', k: Math.floor(c.p * 4) / 4 } });
  alien(g, 'warden', 470, 150, { dir: 4, scale: 1.3 });

  // 쓰러진 병사들
  for (const [x, y, id] of [[262, 176, 'a'], [228, 112, 'b'], [206, 200, 'c'], [282, 232, 'd']] as const) {
    for (let i = 0; i < 5; i++) px(g, x - 5 + rnd(i, 1, x) * 10, y - 3 + rnd(i, 2, x) * 6, 2, 1, '#4a1118');
    trooper(g, `prologue-${id}`, 'rookie', x, y, { down: true, frame: 19, shade: 0.4 });
  }
  // 버티는 병사들과 물러나는 병사
  trooper(g, 'prologue-1', 'rookie', 214, 62, { facing: 'right', frame: 6, aim: 0.1 });
  trooper(g, 'prologue-2', 'support', 184, 116, { facing: 'right', frame: 14, aim: -0.05 });
  trooper(g, 'prologue-3', 'rookie', 188, 146, { facing: 'right', frame: 6, aim: 0.12 });
  trooper(g, 'prologue-4', 'rookie', 160, 214, { facing: 'right', frame: 14, aim: -0.15 });
  trooper(g, 'prologue-5', 'rookie', 118, 158, { facing: 'left', frame: 3 });
  trooper(g, 'prologue-6', 'rookie', 88, 98, { facing: 'left', frame: 4 });
  trooper(g, 'prologue-7', 'rookie', 66, 190, { facing: 'left', frame: 2 });
};

const frontFire: Painter = ({ g }) => {
  glow(g, 262, 124, 62, 44, '#ff8a3a', 0.5);
  glow(g, 150, 54, 52, 38, '#ff8a3a', 0.45);
  for (const [x, y] of [[228, 58], [198, 112], [202, 143], [174, 208]] as const) glow(g, x, y, 15, 11, '#ffdf8a', 0.75);
};

const frontShots: Painter = ({ g }) => {
  // 아군 탄 = 노랑 짧은 선, 외계 탄 = 연두 덩어리 (10 문서 3절)
  for (const [x, y, a] of [[244, 60, 0.1], [276, 63, 0.1], [226, 111, -0.05], [262, 109, -0.05], [230, 146, 0.12], [272, 151, 0.12], [204, 204, -0.15], [240, 198, -0.15]] as const) {
    line(g, x, y, x + Math.cos(a) * 11, y + Math.sin(a) * 11, '#ffe08a');
    px(g, x + Math.cos(a) * 11, y + Math.sin(a) * 11, 2, 1, '#fffbe0');
  }
  for (const [x, y] of [[360, 92], [318, 128], [300, 186], [394, 210], [344, 40]] as const) {
    glow(g, x, y, 11, 9, '#a6ff4d', 0.6);
    disc(g, x, y, 2, '#a6ff4d');
    px(g, x - 1, y, 2, 1, '#f4ffe0');
    line(g, x + 4, y, x + 10, y, '#5f9a35');
  }
};

const frontSmoke: Painter = (s) => {
  const { g } = s;
  g.globalAlpha = 0.5;
  for (let i = 0; i < 26; i++) {
    const top = i % 2 === 0;
    const x = rnd(i, 1, 44) * (s.w + 60) - 30;
    const y = top ? -20 + rnd(i, 2, 44) * 34 : 252 + rnd(i, 2, 44) * 34;
    const r = 8 + Math.floor(rnd(i, 3, 44) * 14);
    disc(g, x, y, r, '#0c0a12');
    disc(g, x - r * 0.3, y - r * 0.3, Math.round(r * 0.55), '#1b1720');
  }
  g.globalAlpha = 1;
};

export const FRONT = { 'front-field': frontField, 'front-units': frontUnits, 'front-fire': frontFire, 'front-shots': frontShots, 'front-smoke': frontSmoke };
