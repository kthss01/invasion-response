// 장면 4: 숨겨진 본부. 숲속 작은 건물 아래로 개미굴처럼 뻗은 지하 기지. 방 그림은 기지 화면과 같은 것을 쓴다.
import { CELL_H, CELL_W, GAP, Pen, U } from '../../basebuild/pixel';
import { drawFacilityRoom, elevatorCar, emptyCave, liftShaft } from '../../basebuild/rooms';
import { drawGroundRoom, groundRoomSize } from '../../basebuild/surface';
import { disc, glow, px, ridge, rnd, sky, stars, type Painter } from './kit';

/** 지면 높이, 방 줄이 시작하는 높이, 가운데 갱도의 왼쪽 */
const GROUND = 82;
const ROOMS = 116;
const SHAFT = 298;
const STEP_X = CELL_W + GAP;
const STEP_Y = CELL_H + GAP;
const T = 3.4;

const baseEarth: Painter = (s) => {
  const { g } = s;
  // 깊어질수록 어두운 흙과 바위 층
  const tones = ['#2a2018', '#231b17', '#1c1716', '#161417', '#101117'];
  for (let y = GROUND; y < s.h + s.m; y += 2) {
    for (let x = -s.m; x < s.w + s.m; x += 2) {
      const wob = 7 * Math.sin(x / 53) + 4 * Math.sin(x / 19 + 1);
      const d = (y - GROUND + wob) / 46;
      const i = Math.max(0, Math.min(tones.length - 1, Math.floor(d + rnd(x, y, 1) * 0.35)));
      px(g, x, y, 2, 2, tones[i]);
    }
  }
  for (let i = 0; i < 210; i++) {
    const x = rnd(i, 1, 9) * (s.w + 60) - 30;
    const y = GROUND + 10 + rnd(i, 2, 9) * 200;
    const w = 3 + rnd(i, 3, 9) * 9;
    px(g, x, y, w, 2 + rnd(i, 4, 9) * 3, i % 3 ? '#0d0c10' : '#332a24');
    px(g, x, y, w * 0.6, 1, i % 3 ? '#1b181b' : '#473a30');
  }
};

const baseSurface: Painter = (s) => {
  const { g } = s;
  sky({ ...s, h: GROUND }, [
    [-0.4, '#04070f'],
    [0.5, '#0a1626'],
    [1, '#1b3447'],
  ]);
  // 하늘 판이 지면 아래까지 칠한 부분은 흙 층을 다시 보이게 지운다
  g.clearRect(-s.m, GROUND + 4, s.w + s.m * 2, s.h + s.m);
  stars(s, GROUND - 26, 30, 77);
  disc(g, 508, 20, 9, '#e8e2c8');
  disc(g, 511, 18, 8, '#0a1626');
  glow(g, 506, 20, 30, 24, '#e8e2c8', 0.18);
  const land = { ...s, h: GROUND + 6, m: 0 };
  const cut = (top: (x: number) => number, fill: string, rim?: string): void => {
    g.save();
    g.beginPath();
    g.rect(-s.m, -s.m, s.w + s.m * 2, GROUND + 6 + s.m);
    g.clip();
    ridge({ ...land, w: s.w + s.m, m: s.m }, top, fill, rim);
    g.restore();
  };
  cut((x) => 62 - 9 * Math.sin(x / 82) - 5 * Math.sin(x / 33 + 2), '#0f2230', '#1a3444');
  // 침엽수 숲: 뒤 줄은 푸르게, 앞 줄은 어둡게
  for (const [n, base, tall, c, seed] of [[88, GROUND - 1, 25, '#0c1d26', 1], [66, GROUND + 3, 32, '#081218', 2]] as const) {
    for (let i = 0; i < n; i++) {
      const x = Math.round((i / n) * (s.w + 80) - 40 + rnd(i, 1, seed) * 8);
      if (Math.abs(x - (SHAFT + 22)) < 44) continue;
      const h = Math.round(tall * (0.6 + rnd(i, 2, seed) * 0.6));
      for (let k = 0; k < h; k++) {
        const half = Math.floor((k % 6) * 0.45 + k * 0.16);
        px(g, x - half, base - h + k, half * 2 + 1, 1, c);
        if (k % 6 > 3) px(g, x - half, base - h + k, 1, 1, '#1c3a44');
      }
    }
  }
  px(g, -s.m, GROUND, s.w + s.m * 2, 5, '#16201a');
  px(g, -s.m, GROUND, s.w + s.m * 2, 1, '#2c4034');
  // 위장 건물: 낡은 관리소처럼 보인다
  const bx = SHAFT - 3;
  px(g, bx - 1, GROUND - 19, 53, 20, '#06080b');
  px(g, bx, GROUND - 18, 51, 18, '#33424a');
  px(g, bx - 3, GROUND - 21, 57, 3, '#1d272d');
  px(g, bx - 3, GROUND - 21, 57, 1, '#55676f');
  px(g, bx + 18, GROUND - 12, 15, 12, '#11181d');
  px(g, bx + 19, GROUND - 11, 13, 11, '#ffd9a0');
  px(g, bx + 25, GROUND - 11, 1, 11, '#7a5528');
  px(g, bx + 5, GROUND - 12, 7, 5, '#ffcf85');
  px(g, bx + 39, GROUND - 12, 7, 5, '#1b262d');
  px(g, bx + 44, GROUND - 40, 1, 20, '#6d7c84');
  px(g, bx + 41, GROUND - 36, 7, 1, '#55646c');
  px(g, bx + 44, GROUND - 41, 1, 1, '#ff6668');
  glow(g, bx + 25, GROUND + 1, 44, 6, '#ffb45a', 0.5);
};

const baseRooms: Painter = ({ g }) => {
  g.save();
  // 기지 그림은 한 칸이 U 캔버스 픽셀이다. 이 판에서는 한 칸 = 1픽셀로 줄여 다른 그림과 픽셀 크기를 맞춘다
  g.scale(1 / U, 1 / U);
  const at = (x: number, y: number): Pen => new Pen(g, x, y);
  const act = { research: true, engineering: true, captives: 0 };
  const outline = (x: number, y: number, w: number, h: number): void => at(x, y).px(-2, -2, w + 4, h + 4, '#0a0808');
  // 갱도
  for (let f = -1; f < 4; f++) {
    outline(SHAFT, ROOMS + f * STEP_Y, CELL_W, STEP_Y);
    liftShaft(at(SHAFT, ROOMS + f * STEP_Y), f + 1, true, T);
    at(SHAFT, ROOMS + f * STEP_Y).px(1, CELL_H, CELL_W - 2, GAP, '#151d22');
  }
  elevatorCar(at(SHAFT + 15, ROOMS + STEP_Y + 6), T);
  // 첫째 줄: 지휘실·격납고 | 병영·연구·정비
  const row = (ids: readonly Parameters<typeof drawGroundRoom>[1][], x0: number): void => {
    let x = x0;
    for (const id of ids) {
      const { w, h } = groundRoomSize(id);
      outline(x, ROOMS, w, h);
      drawGroundRoom(at(x, ROOMS), id, T);
      x += w + GAP;
    }
  };
  const left = groundRoomSize('command').w + groundRoomSize('hangar').w + GAP * 2;
  row(['command', 'hangar'], SHAFT - left);
  row(['barracks', 'lab', 'engineering'], SHAFT + STEP_X);
  // 아래 줄: 막 문을 연 시설과 아직 파 들어가는 굴
  const rooms: readonly (readonly [number, number, Parameters<typeof drawFacilityRoom>[1] | 'cave'])[] = [
    [-1, 1, 'uplink'], [-2, 1, 'power'], [-3, 1, 'cave'], [1, 1, 'lab'], [2, 1, 'workshop'],
    [-1, 2, 'power'], [1, 2, 'officer-school'], [2, 2, 'cave'], [1, 3, 'cave'],
  ];
  for (const [c, f, id] of rooms) {
    const [x, y] = [SHAFT + c * STEP_X, ROOMS + f * STEP_Y];
    outline(x, y, CELL_W, CELL_H);
    if (id === 'cave') emptyCave(at(x, y), T, c * 7 + f + 40, false);
    else drawFacilityRoom(at(x, y), id, { t: T, seed: c * 5 + f + 30, activity: act, thermal: false });
  }
  g.restore();
};

const baseLight: Painter = ({ g }) => {
  glow(g, SHAFT + 22, ROOMS + 40, 210, 92, '#ffb45a', 0.16);
  glow(g, SHAFT - 100, ROOMS + 14, 50, 26, '#5aa8ff', 0.16);
  glow(g, SHAFT + 26, GROUND - 6, 46, 20, '#ffc878', 0.16);
};

export const BASE = { 'base-earth': baseEarth, 'base-surface': baseSurface, 'base-rooms': baseRooms, 'base-light': baseLight };
