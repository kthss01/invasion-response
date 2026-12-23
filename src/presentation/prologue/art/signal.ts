// 장면 1: 첫 신호. 밤 언덕의 전파 접시들과 하늘에 줄지어 뜬 낯선 불빛.
import { beam, glow, line, px, ridge, rnd, sky, stars, type Ctx, type Painter } from './kit';

/** 하늘의 낯선 불빛: 별과 달리 간격이 고른 쐐기꼴 */
const LIGHTS: readonly (readonly [number, number, number])[] = [
  [452, 58, 3],
  [424, 68, 2],
  [480, 68, 2],
  [398, 80, 2],
  [506, 80, 2],
  [374, 94, 1],
  [530, 94, 1],
];

const signalSky: Painter = (s) => {
  sky(s, [
    [-0.1, '#03050d'],
    [0.35, '#071225'],
    [0.62, '#0f2744'],
    [0.82, '#214a63'],
  ]);
  stars(s, 190, 42, 11);
  // 은하수: 비스듬한 띠에 별을 더 뿌린다
  for (let i = 0; i < 620; i++) {
    const k = rnd(i, 1, 21);
    const off = (rnd(i, 2, 21) + rnd(i, 3, 21) - 1) * 34;
    px(s.g, -20 + k * 420, 168 - k * 170 + off, 1, 1, rnd(i, 4, 21) > 0.8 ? '#8aa3c8' : '#26395a');
  }
};

const signalLights: Painter = ({ g }) => {
  for (const [x, y, r] of LIGHTS) {
    glow(g, x, y, r * 9, r * 9, '#8dffb0', 0.55);
    beam(g, x, y, y + 26 + r * 12, 1, r * 3, '#8dffb0', 0.22);
    px(g, x - r, y, r * 2 + 1, 1, '#d8ffe4');
    px(g, x, y - r, 1, r * 2 + 1, '#d8ffe4');
    px(g, x - 1, y - 1, 3, 3, '#ffffff');
  }
};

const signalHills: Painter = (s) => {
  const { g } = s;
  glow(g, 120, 214, 190, 34, '#4f86a0', 0.35);
  ridge(s, (x) => 196 - 14 * Math.sin(x / 71 + 0.6) - 7 * Math.sin(x / 27) - rnd(x >> 2, 1, 3) * 2, '#0b1c2c', '#1d3d52');
  ridge(s, (x) => 216 - 10 * Math.sin(x / 96 + 2.4) - 4 * Math.sin(x / 31 + 1) - rnd(x >> 1, 2, 3) * 2, '#08131f', '#14303f');
  // 먼 마을 불빛
  for (let i = 0; i < 26; i++) px(g, 20 + rnd(i, 1, 5) * 190, 208 + rnd(i, 2, 5) * 6, 1, 1, i % 4 ? '#c98f4a' : '#ffd9a0');
};

/** 접시 하나. (x, y) = 받침 바닥, r = 접시 반지름, a = 하늘을 보는 기울기(라디안) */
function dish(g: Ctx, x: number, y: number, r: number, a: number, near: boolean): void {
  const cx = x;
  const cy = y - r * 1.35;
  const shell = near ? '#2b3f4e' : '#1b2c3a';
  const [ca, sa] = [Math.cos(a), Math.sin(a)];
  // 받침 탑
  for (let i = 0; i < r * 1.4; i++) {
    const w = Math.round(r * (0.2 + 0.22 * (i / (r * 1.4))));
    px(g, x - w, cy + i, w * 2 + 1, 1, '#0b151e');
    px(g, x - w, cy + i, Math.max(1, Math.round(w * 0.5)), 1, shell);
  }
  px(g, x - r * 0.6, y - 2, r * 1.2, 3, '#0b151e');
  px(g, x - r * 0.6, y - 2, r * 1.2, 1, shell);
  // 접시: 뒷면 그릇 → 오목한 앞면
  for (let j = -Math.ceil(r); j <= r; j++) {
    for (let i = -Math.ceil(r); i <= r; i++) {
      const u = i * ca + j * sa;
      const v = -i * sa + j * ca;
      const back = v > 0 && (u / r) ** 2 + (v / (r * 0.72)) ** 2 < 1;
      const f = (u / r) ** 2 + (v / (r * 0.36)) ** 2;
      if (f < 1) {
        const rim = f > 0.84;
        const tone = rim ? (v < 0 || u < 0 ? '#d3e6ea' : '#7f9eab') : u > r * 0.25 ? '#6f8d9b' : u > -r * 0.35 ? '#4a6675' : '#2c4452';
        px(g, cx + i, cy + j, 1, 1, tone);
      } else if (back) px(g, cx + i, cy + j, 1, 1, u < -r * 0.3 ? '#4a6272' : u < r * 0.2 ? shell : '#14212c');
    }
  }
  // 수신부와 버팀대 (접시가 보는 쪽)
  const fx = cx + sa * r * 0.85;
  const fy = cy - ca * r * 0.85;
  for (const k of [-0.8, 0.05, 0.8]) line(g, cx + ca * r * k, cy + sa * r * k, fx, fy, near ? '#93adb8' : '#5b7482');
  px(g, fx - 1, fy - 1, 3, 3, '#dfeef0');
  px(g, fx, fy - 2, 1, 1, '#ff6668');
}

const signalWaves: Painter = ({ g }) => {
  // 불빛 무리에서 큰 접시로 내려오는 신호 물결
  const [ox, oy] = [452, 58];
  for (let ring = 0; ring < 7; ring++) {
    const r = 48 + ring * 26;
    for (let k = 0; k < 90; k++) {
      const a = Math.PI * (0.62 + 0.3 * (k / 90));
      if ((k + ring) % 3 === 2) continue;
      g.globalAlpha = 0.6 - ring * 0.065;
      px(g, ox + Math.cos(a) * r, oy + Math.sin(a) * r * 0.86, 2, 1, '#8dffb0');
    }
  }
  g.globalAlpha = 1;
};

const signalDishes: Painter = (s) => {
  const { g } = s;
  ridge(s, (x) => 238 - 9 * Math.sin(x / 120 + 0.4) - 3 * Math.sin(x / 40) - (rnd(x, 1, 8) > 0.7 ? 1 : 0), '#060d14', '#1b3440');
  dish(g, 470, 236, 13, 0.1, false);
  dish(g, 404, 233, 17, 0.2, false);
  dish(g, 322, 231, 24, 0.32, true);
  dish(g, 206, 232, 38, 0.46, true);
  // 관측소: 창에만 불이 켜져 있다
  px(g, 60, 208, 62, 25, '#0a1219');
  px(g, 60, 208, 62, 1, '#2f4b59');
  px(g, 56, 206, 70, 2, '#16242e');
  px(g, 104, 196, 8, 11, '#0a1219');
  for (const x of [66, 80, 94]) {
    px(g, x, 214, 9, 7, '#ffcf85');
    px(g, x, 214, 9, 2, '#fff0c8');
    px(g, x + 4, 214, 1, 7, '#7a5528');
  }
  px(g, 110, 217, 8, 16, '#ffd9a0');
  glow(g, 114, 233, 34, 9, '#ffb45a', 0.4);
  // 문밖에 나와 하늘을 올려다보는 사람
  px(g, 131, 220, 5, 8, '#04080c');
  px(g, 132, 228, 1, 6, '#04080c');
  px(g, 134, 228, 1, 6, '#04080c');
  px(g, 132, 216, 4, 4, '#04080c');
  px(g, 131, 220, 1, 8, '#c98f4a');
};

const signalFront: Painter = (s) => {
  ridge(s, (x) => 262 - 5 * Math.sin(x / 58 + 1.4) - rnd(x, 3, 4) * 5, '#020508');
  // 울타리
  for (let x = -24; x < s.w + 24; x += 26) px(s.g, x, 246 + 3 * Math.sin(x / 60), 2, 20, '#020508');
  for (let x = -s.m; x < s.w + s.m; x++) px(s.g, x, 251 + 3 * Math.sin(x / 60) + (((x % 26) + 26) % 26 > 13 ? 1 : 0), 1, 1, '#04090e');
};

export const SIGNAL = { 'signal-sky': signalSky, 'signal-lights': signalLights, 'signal-hills': signalHills, 'signal-waves': signalWaves, 'signal-dishes': signalDishes, 'signal-front': signalFront };
