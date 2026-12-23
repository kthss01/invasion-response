// 장면 6: 첫 출격. 수송기 불빛을 등지고 어둠 속 외계 무리를 향해 걸어가는 신병 분대. 작전 화면을 세 배 가까이서 본 크기다.
import { alien, trooper } from './actors';
import { beam, disc, glow, px, ridge, rnd, sky, stars, type Painter } from './kit';

const dawnSky: Painter = (s) => {
  sky(s, [
    [-0.1, '#050710'],
    [0.25, '#0c1428'],
    [0.44, '#2a2446'],
    [0.56, '#5b3450'],
  ]);
  stars(s, 40, 30, 9);
  for (let i = 0; i < 34; i++) {
    const r = 2 + Math.floor(rnd(i, 3, 6) * 5);
    disc(s.g, rnd(i, 1, 6) * 350 - 15, 40 + rnd(i, 2, 6) * 20, r, i % 2 ? '#241f3e' : '#33284a');
  }
};

const dawnCity: Painter = (s) => {
  const { g } = s;
  glow(g, 176, 70, 130, 30, '#ff8a4a', 0.4);
  for (let x = -s.m, i = 0; x < s.w + s.m; i++) {
    const w = 6 + Math.floor(rnd(i, 1, 3) * 12);
    const h = 8 + rnd(i, 2, 3) * 13 + 17 * Math.max(0, 1 - Math.abs(x - 176) / 110);
    px(g, x, 75 - h, w, h, i % 2 ? '#15132a' : '#1b1732');
    for (let k = 0; k < 7; k++) if (rnd(i, k, 8) > 0.72) px(g, x + 1 + rnd(k, i, 1) * (w - 3), 77 - h + rnd(k, i, 2) * (h - 5), 1, 1, '#ffc163');
    x += w;
  }
};

const dawnGround: Painter = (s) => {
  const { g } = s;
  // 도시로 뻗은 길과 양옆 들판. 멀수록 어둡다
  for (let y = 74; y < s.h + s.m; y++) {
    const k = (y - 74) / 61;
    px(g, -s.m, y, s.w + s.m * 2, 1, k < 0.12 ? '#0b0c18' : y % 2 ? '#10141c' : '#121721');
    const half = 9 + k * 96;
    px(g, 168 - half - k * 8, y, half * 2, 1, k < 0.12 ? '#11121f' : y % 3 ? '#1c212b' : '#1f2530');
    px(g, 168 - half - k * 8, y, 1 + k * 2, 1, '#343c48');
    px(g, 168 + half - k * 8, y, 1 + k * 2, 1, '#343c48');
    if (Math.floor(1.6 / (k + 0.09)) % 2 === 0) px(g, 168 - k * 8 - 1 - k * 2, y, 2 + k * 4, 1, '#5b563c');
  }
  // 들판의 풀과 꺾인 표지, 버려진 차
  for (let i = 0; i < 240; i++) {
    const y = 80 + rnd(i, 1, 2) * 64;
    const k = (y - 74) / 61;
    const side = i % 2 ? -1 : 1;
    const x = 168 + side * (14 + k * 100 + rnd(i, 2, 2) * 170);
    px(g, x, y, 1, 1 + k * 3, i % 5 ? '#1a2620' : '#2b3b2c');
  }
  px(g, 246, 80, 18, 5, '#0a0b12');
  px(g, 250, 77, 10, 3, '#0a0b12');
  px(g, 246, 80, 18, 1, '#2f3444');
  for (const x of [58, 98, 124, 220, 262, 306]) {
    const far = 1 - Math.min(1, Math.abs(x - 168) / 140);
    const h = Math.round(34 - far * 22);
    px(g, x, 84 - h, 1, h, '#090a13');
    px(g, x + (x < 168 ? 0 : -5), 84 - h, 6, 1, '#090a13');
  }
};

const dawnSwarm: Painter = ({ g }) => {
  // 길 끝 어둠 속의 무리: 몸은 거의 윤곽뿐이고 감각 띠만 빛난다
  const list: { x: number; y: number; look: 'chaser' | 'runner' | 'brute' }[] = [];
  for (let i = 0; i < 34; i++) {
    const y = 77 + rnd(i, 2, 15) * 11;
    list.push({ x: 166 + (rnd(i, 1, 15) - 0.5) * (120 + (y - 77) * 9), y, look: i % 9 === 4 ? 'brute' : i % 3 === 1 ? 'runner' : 'chaser' });
  }
  list.sort((a, b) => a.y - b.y);
  for (const a of list) alien(g, a.look, a.x, a.y, { scale: 0.42 + (a.y - 77) * 0.03, shade: 0.55, shadeColor: '#0c0a18' });
  for (const a of list) {
    const up = (a.look === 'brute' ? 13 : 9) * (0.42 + (a.y - 77) * 0.03);
    px(g, a.x - 1, a.y - up, 1, 1, '#ff9adf');
    px(g, a.x + 1, a.y - up, 1, 1, '#ff9adf');
  }
  glow(g, 166, 80, 88, 14, '#c05ae0', 0.32);
};

const dawnLight: Painter = ({ g }) => {
  // 수송기 탐조등: 분대 뒤에서 길 앞쪽으로 뻗는다
  beam(g, 104, -10, 128, 6, 88, '#ffe2ae', 0.3, 44);
  beam(g, 214, -10, 128, 6, 88, '#ffe2ae', 0.3, -28);
  glow(g, 164, 118, 104, 20, '#ffd9a0', 0.42);
};

const dawnSquad: Painter = ({ g }) => {
  // 신병 넷의 뒷모습. 탐조등을 등져 그림자가 길 앞쪽으로 눕는다
  const men = [
    [118, 115, 2], [146, 107, 4], [182, 110, 3], [214, 118, 5],
  ] as const;
  g.globalAlpha = 0.45;
  for (const [x, y] of men) for (let i = 0; i < 16; i++) px(g, x - 4 + i * 0.12, y - i, 8 - i * 0.25, 1, '#05060a');
  g.globalAlpha = 1;
  men.forEach(([x, y, frame], i) => {
    trooper(g, `prologue-squad-${i}`, 'rookie', x, y, { facing: 'up', frame });
    // 등에 비스듬히 멘 총: 개머리판은 왼쪽 허리, 총열은 오른쪽 어깨 위
    for (let k = 0; k < 13; k++) {
      const gx = x - 5 + k * 0.85;
      px(g, gx, y - 5 - k, k < 5 ? 3 : 2, 1, '#14181d');
      if (k > 1) px(g, gx, y - 5 - k, 1, 1, k < 5 ? '#4a4034' : '#7b8791');
    }
  });
};

const dawnShip: Painter = (s) => {
  const { g } = s;
  // 머리 위를 스치는 수송기 배와 착륙등
  ridge({ ...s, h: 0 }, () => -s.m, '#05070c');
  for (let x = 40; x < 280; x++) {
    const e = Math.min(1, (x - 40) / 46, (280 - x) / 46);
    const y = Math.round(3 + e * 7);
    px(g, x, -s.m, 1, s.m + y, x % 24 < 2 ? '#0d131b' : '#090d14');
    px(g, x, y, 1, 1, '#33414f');
  }
  for (const x of [104, 214]) {
    px(g, x - 7, 8, 14, 4, '#1c2630');
    px(g, x - 5, 10, 10, 2, '#fff0c8');
    glow(g, x, 11, 20, 12, '#ffe2ae', 0.7);
  }
  px(g, 158, 9, 3, 2, '#ff6668');
  for (const x of [58, 262]) px(g, x, 6, 2, 2, '#6cf08a');
};

export const SORTIE = { 'dawn-sky': dawnSky, 'dawn-city': dawnCity, 'dawn-ground': dawnGround, 'dawn-swarm': dawnSwarm, 'dawn-light': dawnLight, 'dawn-squad': dawnSquad, 'dawn-ship': dawnShip };
