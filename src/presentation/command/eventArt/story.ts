// 이야기 브리핑의 장면: 장이 끝난 뒤 기지에 돌아와 듣는 소식마다 하나.
import { alien } from '../../prologue/art/actors';
import { GRID_COLS, GRID_ROWS, landGrid, lonLatToGrid } from '../geo';
import { disc, glow, haze, line, person, poly, px, ridge, ring, rnd, sky, smokeColumn, stars, tower, type Ctx, type EventScene } from './kit';

/** 1장 첫 신호 이후: 상황판의 다른 대륙에 켜지는 붉은 점, 그 앞에서 떨리는 시료 */
const MAP_X = 40;
const MAP_H = 84;
const mapAt = (lon: number, lat: number): readonly [number, number] => {
  const p = lonLatToGrid(lon, lat);
  return [MAP_X + p.x, 4 + Math.floor((p.y * MAP_H) / GRID_ROWS)];
};
const SIGNALS: readonly (readonly [number, number])[] = [[-100, 40], [-58, -14], [10, 49], [22, 2], [78, 22], [134, -25], [40, 56]];
export const story1: EventScene = {
  paint(s) {
    const { g } = s;
    sky(s, [[-0.1, '#03070e'], [0.5, '#071422'], [1, '#040a12']]);
    for (let x = MAP_X; x < MAP_X + GRID_COLS; x += 20) for (let y = 4; y < 4 + MAP_H; y += 3) px(g, x, y, 1, 1, '#0f2743');
    for (let y = 10; y < MAP_H; y += 16) for (let x = MAP_X; x < MAP_X + GRID_COLS; x += 3) px(g, x, y, 1, 1, '#0f2743');
    const land = landGrid();
    const at = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < GRID_COLS && y < GRID_ROWS && land[y * GRID_COLS + x] !== null;
    // 땅은 가로로 이어진 칸을 한 번에 칠하고, 해안선만 그 위에 점으로 찍는다
    for (let y = 0; y < GRID_ROWS; y++) {
      const ty = 4 + Math.floor((y * MAP_H) / GRID_ROWS);
      for (let x = 0, run = -1; x <= GRID_COLS; x++) {
        const on = at(x, y);
        if (on && run < 0) run = x;
        if (!on && run >= 0) {
          px(g, MAP_X + run, ty, x - run, 1, ty % 2 ? '#123c6e' : '#174a86');
          run = -1;
        }
      }
    }
    for (let y = 0; y < GRID_ROWS; y++) {
      const ty = 4 + Math.floor((y * MAP_H) / GRID_ROWS);
      for (let x = 0; x < GRID_COLS; x++) if (at(x, y) && (!at(x - 1, y) || !at(x + 1, y) || !at(x, y - 1) || !at(x, y + 1))) px(g, MAP_X + x, ty, 1, 1, '#5fb0e8');
    }
    glow(g, 160, 50, 150, 50, '#2f78c8', 0.16);
    // 처음 신호가 잡힌 곳 (우리 기지 쪽)
    const [hx, hy] = mapAt(116, 40);
    px(g, hx - 2, hy - 2, 5, 5, '#040a14');
    px(g, hx - 1, hy - 1, 3, 3, '#ffb84a');
    // 시료 병: 받침과 집게, 유리, 청록 액체
    px(g, 40, 86, 40, 4, '#16222c');
    px(g, 40, 86, 40, 1, '#3a4f60');
    px(g, 76, 30, 2, 56, '#1c2a34');
    px(g, 60, 40, 17, 2, '#1c2a34');
    px(g, 46, 38, 24, 48, '#03070e');
    px(g, 48, 40, 20, 44, '#0a2a30');
    px(g, 48, 56, 20, 28, '#1fa894');
    px(g, 48, 56, 5, 28, '#3ff0d2');
    px(g, 62, 56, 6, 28, '#157868');
    px(g, 47, 39, 1, 46, '#9fc0d4');
    px(g, 68, 39, 1, 46, '#4a6478');
    px(g, 50, 42, 2, 12, '#cfe8f0');
    px(g, 45, 34, 26, 5, '#2a3844');
    px(g, 45, 34, 26, 1, '#5a7080');
    glow(g, 58, 70, 44, 40, '#3ff0d2', 0.35);
    haze(g, 0, 90, 320, 22, '#02050a', 0.35, 0.92);
  },
  frames: 8,
  live(g, f) {
    // 대륙마다 차례로 번지는 붉은 고리
    SIGNALS.forEach(([lon, lat], i) => {
      const [x, y] = mapAt(lon, lat);
      const k = (f + i * 3) % 8;
      glow(g, x, y, 12, 10, '#ff5d6c', 0.6);
      ring(g, x, y, 2 + k * 1.2, 2 + k, k < 5 ? '#ff5d6c' : '#8a2c3c', k > 4 ? 2 : 0);
      px(g, x - 1, y - 1, 2, 2, '#ffd6da');
    });
    // 시료의 물결: 대답하듯 같은 박자로 떨린다
    for (let i = 0; i < 20; i++) px(g, 48 + i, 55 + Math.round(Math.sin(i * 0.9 + f * 1.6) * 1.2), 1, 2, i < 5 ? '#d8fff4' : '#7ff8e0');
    if (f % 4 < 2) ring(g, 58, 60, 18 + (f % 4) * 3, 12 + (f % 4) * 2, '#2a8a80', 2, -1.2, 0.4);
  },
};

/** 2장 추락 지점 이후: 받침대에 올린 비행체의 속. 조종석이 있어야 할 자리가 비어 있다 */
function dome(g: Ctx, cx: number, cy: number, rx: number, ry: number, color: string): void {
  g.fillStyle = color;
  for (let y = -ry; y <= 0; y++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))));
    g.fillRect(cx - half, cy + y, half * 2, 1);
  }
}
export const story2: EventScene = {
  paint(s) {
    const { g } = s;
    sky(s, [[-0.1, '#080c14'], [0.5, '#101a26'], [0.8, '#0c141e']]);
    for (let x = 0; x < 320; x += 40) {
      px(g, x, 0, 2, 86, '#060a10');
      px(g, x + 2, 0, 1, 86, '#1a2a3a');
    }
    px(g, 0, 10, 320, 2, '#060a10');
    // 열린 문밖의 새벽과 잔해를 싣고 온 트럭
    sky({ ...s, h: 86 }, [[0.2, '#2a3050'], [0.6, '#b86a5a'], [0.9, '#ffc88a']]);
    px(g, 0, 0, 24, 112, '#0a121a');
    px(g, 94, 0, 226, 112, '#0c141e');
    px(g, 0, 0, 320, 20, '#0a121a');
    for (let x = 120; x < 320; x += 40) px(g, x, 20, 1, 66, '#1a2a3a');
    px(g, 24, 20, 70, 1, '#f0b890');
    px(g, 93, 20, 1, 66, '#e8a878');
    px(g, 40, 70, 34, 10, '#1a1418');
    px(g, 66, 62, 12, 10, '#1a1418');
    px(g, 68, 64, 6, 4, '#ffc88a');
    disc(g, 48, 82, 3, '#0a0608');
    disc(g, 70, 82, 3, '#0a0608');
    // 바닥과 새벽빛
    px(g, 0, 86, 320, 26, '#0e1620');
    px(g, 0, 86, 320, 1, '#2a3a4a');
    poly(g, [[24, 86], [94, 86], [150, 112], [10, 112]], '#3a3438');
    // 비행체의 껍질: 이음매가 없는 한 덩어리
    // 넓은 테두리 날개 위에 낮은 둥근 지붕이 얹혔다
    poly(g, [[84, 84], [100, 70], [292, 70], [308, 84]], '#07050e');
    poly(g, [[88, 83], [101, 72], [291, 72], [304, 83]], '#2c2248');
    poly(g, [[88, 83], [101, 72], [150, 72], [140, 83]], '#5a4a88');
    px(g, 101, 72, 190, 1, '#8a7ab8');
    for (let x = 110; x < 290; x += 14) px(g, x, 77, 5, 2, x % 28 ? '#7ff8e0' : '#1c1630');
    dome(g, 196, 72, 80, 54, '#07050e');
    dome(g, 196, 72, 78, 52, '#3a2f5a');
    for (let y = -52; y < -2; y++) {
      const half = Math.round(78 * Math.sqrt(1 - (y * y) / 2704));
      px(g, 196 - half, 72 + y, Math.max(2, Math.round(half * 0.24)), 1, '#7a6aa8');
      px(g, 196 + Math.round(half * 0.55), 72 + y, Math.round(half * 0.45), 1, '#231a3c');
    }
    for (let i = 0; i < 40; i++) {
      const a = Math.PI * (1.05 + 0.4 * (i / 40));
      px(g, 196 + Math.cos(a) * 77, 72 + Math.sin(a) * 51, 1, 1, '#c8bce8');
    }
    // 잘라 연 속: 갈빗대 같은 뼈대가 가운데의 빈자리를 감싼다
    dome(g, 200, 80, 60, 46, '#0a0714');
    px(g, 140, 72, 120, 9, '#0a0714');
    for (const [rx, ry, c] of [[55, 42, '#2a1e48'], [44, 33, '#3a2c64'], [32, 24, '#2a1e48']] as const) ring(g, 200, 80, rx, ry, c, 0, Math.PI, Math.PI * 2);
    for (const k of [-0.75, -0.4, 0, 0.4, 0.75]) line(g, 200 + k * 14, 52, 200 + k * 58, 80 - Math.sqrt(1 - k * k) * 42, '#3a2c64');
    for (const k of [-0.6, 0.55]) {
      line(g, 200 + k * 56, 78, 200 + k * 20, 56, '#2f9a9a');
      px(g, 200 + k * 38, 67, 2, 2, '#7ff8e0');
    }
    // 빈자리: 앉을 곳도 잡을 것도 없다
    ring(g, 200, 74, 13, 5, '#4a3a78', 2);
    px(g, 142, 80, 116, 2, '#1c1630');
    // 받침대
    for (const x of [124, 196, 270]) {
      px(g, x - 2, 86, 4, 8, '#3a4654');
      px(g, x - 7, 93, 14, 2, '#3a4654');
      px(g, x - 2, 86, 1, 8, '#7a8a98');
    }
    // 사다리 위에서 손전등을 비추는 기술자, 옆에서 적는 기술자
    line(g, 118, 96, 128, 56, '#5a6068');
    line(g, 128, 96, 134, 56, '#5a6068');
    for (let y = 62; y < 96; y += 7) px(g, 121 + (96 - y) * 0.22, y, 9, 1, '#5a6068');
    person(g, 130, 62, 22, { body: '#c9783a', head: '#d8b89a', hat: 'cap', rim: '#ffe0b0', side: -1 });
    line(g, 136, 48, 146, 50, '#c9783a', 2);
    px(g, 146, 49, 5, 3, '#2a3038');
    poly(g, [[151, 50], [214, 60], [214, 80], [151, 52]], 'rgba(255, 240, 200, 0.14)');
    poly(g, [[151, 50], [206, 66], [206, 78], [151, 52]], 'rgba(255, 240, 200, 0.14)');
    person(g, 288, 96, 24, { body: '#2a3a4a', head: '#d8b89a', rim: '#7ff8e0', side: -1 });
    px(g, 276, 80, 8, 6, '#0a1218');
    px(g, 277, 81, 6, 4, '#3ff0d2');
    haze(g, 0, 92, 320, 20, '#05080c', 0.3, 0.92);
  },
  frames: 8,
  live(g, f) {
    // 빈자리에서 고리만 천천히 돈다
    const a = (f / 8) * Math.PI * 2;
    px(g, 200 + Math.cos(a) * 13, 74 + Math.sin(a) * 5, 2, 2, '#e0d4ff');
    px(g, 200 + Math.cos(a + Math.PI) * 13, 74 + Math.sin(a + Math.PI) * 5, 2, 2, '#a88bff');
    glow(g, 200, 74, 14 + (f % 4), 8, '#a88bff', 0.4);
    if (f === 5) px(g, 277, 81, 6, 4, '#9ffff0');
  },
};

/** 3장 사냥 이후: 유리 너머에서 이쪽을 보는 지휘 개체, 벽에서 제각각 가는 시계들 */
const CLOCKS: readonly (readonly [number, number, number])[] = [[240, 26, 0.6], [264, 40, 3.9], [286, 24, 2.2]];
export const story3: EventScene = {
  paint(s) {
    const { g } = s;
    sky(s, [[-0.1, '#060a12'], [0.5, '#0c1622'], [0.8, '#08101a']]);
    for (let x = 4; x < 320; x += 28) {
      px(g, x, 0, 1, 88, '#050810');
      px(g, x + 1, 0, 1, 88, '#14202e');
    }
    px(g, 0, 88, 320, 24, '#070b12');
    px(g, 0, 88, 320, 1, '#1e2e40');
    for (let x = 96; x < 228; x += 12) poly(g, [[x, 92], [x + 6, 92], [x + 2, 98], [x - 4, 98]], '#4a4018');
    // 수용실: 안쪽 빛, 개체, 유리, 틀
    px(g, 118, 8, 84, 80, '#04060c');
    px(g, 122, 12, 76, 72, '#1a1038');
    haze(g, 122, 12, 76, 40, '#0c0820', 0.8, 0.1);
    glow(g, 160, 66, 70, 40, '#a88bff', 0.5);
    px(g, 126, 80, 68, 4, '#2c2058');
    alien(g, 'controller', 160, 81, { dir: 2, scale: 2.3, pose: { name: 'move', k: 0 } });
    // 유리에 비친 방의 불빛
    haze(g, 126, 12, 7, 68, '#c8d8f0', 0.3, 0.1);
    haze(g, 136, 12, 2, 68, '#c8d8f0', 0.25, 0.05);
    px(g, 184, 12, 1, 72, '#3a2c68');
    px(g, 114, 4, 92, 8, '#141e2a');
    px(g, 114, 4, 92, 1, '#4a6072');
    px(g, 114, 84, 92, 6, '#141e2a');
    px(g, 114, 84, 92, 1, '#4a6072');
    px(g, 118, 12, 4, 72, '#0e1620');
    px(g, 198, 12, 4, 72, '#0e1620');
    px(g, 118, 12, 1, 72, '#3a4f60');
    for (let x = 124; x < 200; x += 12) px(g, x, 7, 6, 2, '#a88bff');
    // 유리 앞의 연구원: 기록판을 든 채 뒤돌아본다
    poly(g, [[66, 94], [68, 62], [73, 57], [85, 57], [90, 62], [92, 94]], '#aab6ba');
    poly(g, [[66, 94], [68, 62], [73, 57], [76, 57], [74, 94]], '#dfe8e8');
    poly(g, [[84, 94], [85, 60], [90, 62], [92, 94]], '#8a74c0');
    px(g, 74, 45, 10, 12, '#d8b89a');
    px(g, 74, 44, 10, 4, '#2a2420');
    px(g, 82, 47, 2, 8, '#2a2420');
    px(g, 75, 50, 2, 1, '#141014');
    px(g, 60, 70, 10, 13, '#3a3028');
    px(g, 61, 72, 8, 9, '#e8e4d8');
    line(g, 68, 64, 64, 72, '#aab6ba', 2);
    // 감시 화면
    px(g, 222, 62, 74, 22, '#05080e');
    px(g, 224, 64, 70, 18, '#0a0a1c');
    px(g, 222, 62, 74, 1, '#3a4f60');
    px(g, 232, 84, 54, 6, '#101822');
    // 시계 틀
    for (const [x, y] of CLOCKS) {
      disc(g, x, y, 10, '#05080e');
      disc(g, x, y, 9, '#c8d0d0');
      disc(g, x, y, 7, '#e8eeea');
      for (let i = 0; i < 12; i++) px(g, x + Math.cos((i / 12) * Math.PI * 2) * 7, y + Math.sin((i / 12) * Math.PI * 2) * 7, 1, 1, '#3a4654');
    }
    haze(g, 0, 92, 320, 20, '#04060a', 0.3, 0.92);
  },
  frames: 8,
  live(g, f) {
    // 시계마다 제각각이다: 하나는 같은 눈금에서 떨고, 하나는 거꾸로 돌고, 하나는 한참 만에 한 칸 간다
    CLOCKS.forEach(([x, y, a0], i) => {
      const a = a0 + [f % 2 ? 0.1 : 0, -(f / 8) * Math.PI * 2, f < 4 ? 0 : 0.5][i];
      line(g, x, y, x + Math.cos(a0 * 0.7 + i) * 4, y + Math.sin(a0 * 0.7 + i) * 4, '#141a22', 2);
      line(g, x, y, x + Math.cos(a) * 6, y + Math.sin(a) * 6, i === 1 ? '#ff6668' : '#141a22');
    });
    // 감시 화면의 뇌파: 연구원의 것(초록)이 개체의 것(보라)을 닮아 간다
    for (let x = 0; x < 68; x++) {
      const t = x * 0.5 + f * 0.8;
      px(g, 225 + x, 68 + Math.round(Math.sin(t) * 2.4 + Math.sin(t * 2.7) * 1.2), 1, 1, '#a88bff');
      px(g, 225 + x, 77 + Math.round(Math.sin(t - 0.9) * 2.4 + Math.sin(x * 1.9) * (1 - x / 68) * 1.6), 1, 1, '#6cf08a');
    }
    if (f % 8 < 6) glow(g, 160, 40, 20, 12, '#e0d4ff', 0.35);
  },
};

/** 4장 공포의 밤 이후: 날이 밝은 폐허의 벽에 이름을 적는 사람들 */
export const story4: EventScene = {
  paint(s) {
    const { g } = s;
    sky(s, [[-0.1, '#2c3350'], [0.3, '#75607a'], [0.55, '#e09a78'], [0.72, '#ffe0a8']]);
    disc(g, 252, 72, 12, '#fff6d8');
    glow(g, 252, 68, 90, 36, '#ffe0a8', 0.5);
    // 무너진 도시의 윤곽과 아직 오르는 연기
    ridge(s, (x) => 62 - Math.floor(rnd(Math.floor(x / 14), 1, 5) * 26) * (rnd(Math.floor(x / 14), 2, 5) > 0.3 ? 1 : 0.2) - (rnd(x >> 1, 3, 5) > 0.8 ? 3 : 0), '#4a3a4a', '#8a6a68');
    smokeColumn(g, 36, 44, 44, 26, 3, '#3a3040', '#5a4a58', 5);
    smokeColumn(g, 300, 50, 40, 18, 4, '#4a3a48', '#6a5460', 4);
    ridge(s, (x) => 74 - Math.floor(rnd(Math.floor(x / 22), 4, 6) * 18) - (rnd(x >> 1, 5, 6) > 0.7 ? 2 : 0), '#2a2030', '#5a4448');
    px(g, 0, 86, 320, 26, '#1c161c');
    for (let i = 0; i < 60; i++) px(g, rnd(i, 1, 9) * 320, 84 + rnd(i, 2, 9) * 10, 2 + rnd(i, 3, 9) * 5, 1 + rnd(i, 4, 9) * 2, i % 3 ? '#2a2028' : '#4a3a3c');
    // 남은 벽: 깨진 윗선, 오른쪽에서 드는 아침 빛
    poly(g, [[56, 88], [56, 40], [70, 34], [84, 40], [102, 30], [128, 32], [150, 26], [176, 30], [190, 38], [192, 88]], '#1a141c');
    poly(g, [[58, 88], [58, 42], [70, 36], [84, 42], [102, 32], [128, 34], [150, 28], [176, 32], [188, 39], [190, 88]], '#5a4a50');
    px(g, 188, 39, 2, 49, '#c89a80');
    for (let i = 0; i < 30; i++) px(g, 60 + rnd(i, 1, 2) * 124, 44 + rnd(i, 2, 2) * 40, 4 + rnd(i, 3, 2) * 6, 1, '#4a3c44');
    // 명단: 종이마다 빽빽한 이름. 마지막 장은 아직 다 차지 않았다
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 5; c++) {
        const x = 64 + c * 24 + (r % 2) * 2;
        const y = 44 + r * 14;
        px(g, x, y, 20, 12, '#f0e8d4');
        px(g, x, y, 20, 1, '#ffffff');
        const full = r < 2 || c < 3 ? 5 : c === 3 ? 2 : 0;
        for (let j = 0; j < full; j++) px(g, x + 2, y + 2 + j * 2, 8 + ((c * 5 + j * 7 + r * 3) % 9), 1, '#4a4450');
      }
    }
    // 벽 밑의 촛불과 꽃
    for (const x of [70, 96, 150]) px(g, x, 84, 2, 4, '#e8e0cc');
    px(g, 118, 85, 6, 3, '#c84a5a');
    px(g, 120, 83, 2, 2, '#e88a98');
    // 이름을 적는 사람, 아래 칸에 무릎 꿇고 적는 사람
    person(g, 166, 90, 27, { body: '#2a3448', head: '#c8a080', rim: '#ffe0a8', side: 1 });
    line(g, 162, 72, 156, 76, '#2a3448', 2);
    px(g, 154, 76, 2, 2, '#1a141c');
    px(g, 112, 78, 9, 10, '#4a2c34');
    px(g, 112, 88, 16, 3, '#4a2c34');
    px(g, 113, 71, 7, 7, '#c8a080');
    px(g, 113, 70, 7, 3, '#2a2028');
    px(g, 120, 71, 1, 16, '#ffe0a8');
    line(g, 110, 80, 104, 76, '#4a2c34', 2);
    // 차례를 기다리는 사람들: 아이의 손을 잡은 어른, 지팡이를 짚은 노인
    person(g, 208, 92, 26, { body: '#342c3c', head: '#c8a080', rim: '#ffe0a8', side: 1, hat: 'hood' });
    person(g, 220, 92, 14, { body: '#5a3a3a', head: '#d8b090', rim: '#ffe0a8', side: 1 });
    px(g, 213, 80, 5, 1, '#342c3c');
    person(g, 238, 92, 23, { body: '#2a2a34', head: '#b0a8a0', rim: '#ffe0a8', side: 1, hat: 'cap' });
    line(g, 245, 78, 248, 92, '#1a141c');
    // 돌무더기 속에서 아직 말을 주고받는 통신 장치
    poly(g, [[258, 92], [264, 80], [276, 76], [290, 82], [298, 92]], '#2a2028');
    poly(g, [[264, 80], [276, 76], [280, 80], [268, 84]], '#5a4448');
    poly(g, [[270, 84], [274, 70], [282, 70], [286, 84]], '#14101c');
    poly(g, [[272, 84], [275, 72], [278, 72], [277, 84]], '#4a3a78');
    haze(g, 0, 92, 320, 20, '#0c080c', 0.3, 0.9);
  },
  frames: 6,
  live(g, f) {
    for (const [x, k] of [[70, 0], [96, 2], [150, 4]] as const) {
      px(g, x, 81 + ((f + k) % 3 === 0 ? 1 : 0), 2, 3, '#ffb84a');
      px(g, x, 82, 1, 1, '#fff6d8');
      glow(g, x + 1, 82, 7, 6, '#ffb84a', 0.5);
    }
    // 장치의 불빛과 위로 번지는 신호
    px(g, 276, 74, 4, 3, f % 3 === 0 ? '#e0d4ff' : '#a88bff');
    glow(g, 278, 75, 9, 8, '#a88bff', 0.6);
    const r = 4 + f * 2.5;
    ring(g, 278, 72, r, r * 0.8, f < 4 ? '#a88bff' : '#6a54b0', 2, Math.PI * 1.15, Math.PI * 1.85);
  },
};

/** 5장 역추적 이후: 무너진 거점 아래, 더 깊은 곳에서 뛰는 심장 */
const HEART: readonly [number, number] = [160, 76];
export const story5: EventScene = {
  paint(s) {
    const { g } = s;
    sky({ ...s, h: 30 }, [[-0.2, '#04060e'], [0.6, '#0c1830'], [1, '#1c3048']]);
    stars(s, 20, 34, 3);
    ridge({ ...s, h: 30 }, (x) => 22 - 3 * Math.sin(x / 37) - 2 * Math.sin(x / 13 + 1), '#0a1420', '#16283a');
    // 땅속: 깊을수록 어둡다. 층마다 결이 다르다
    const tones = ['#3a2a24', '#2e2220', '#241b1e', '#1b141a', '#130e15', '#0c0910'];
    for (let y = 28; y < 112; y += 2) {
      for (let x = 0; x < 320; x += 2) {
        const d = (y - 28 + 7 * Math.sin(x / 47) + 3 * Math.sin(x / 15 + 1)) / 13;
        px(g, x, y, 2, 2, tones[Math.max(0, Math.min(tones.length - 1, Math.floor(d + rnd(x, y, 1) * 0.5)))]);
      }
    }
    for (let i = 0; i < 80; i++) {
      const w = 4 + rnd(i, 3, 9) * 12;
      const y = 34 + rnd(i, 2, 9) * 70;
      px(g, rnd(i, 1, 9) * 320, y, w, 2, i % 3 ? '#0a070c' : '#4a3830');
      if (i % 3 === 0) px(g, rnd(i, 1, 9) * 320, y, w * 0.6, 1, '#6a5040');
    }
    px(g, 0, 28, 320, 3, '#1a2a20');
    px(g, 0, 28, 320, 1, '#3a5a44');
    // 무너진 거점: 부러진 첨탑과 연기, 둘러선 분대
    poly(g, [[138, 29], [142, 14], [150, 6], [154, 16], [160, 4], [168, 12], [172, 8], [178, 20], [182, 29]], '#0a0714');
    poly(g, [[141, 29], [144, 15], [150, 9], [153, 18], [160, 7], [166, 14], [171, 11], [176, 21], [179, 29]], '#2c2050');
    poly(g, [[141, 29], [144, 15], [150, 9], [150, 29]], '#5a4a90');
    px(g, 156, 20, 3, 9, '#0a0714');
    smokeColumn(g, 164, 8, 16, 16, 6, '#1c2034', '#2c3048', 3);
    for (const [x, c] of [[104, '#ffb84a'], [116, '#5aa8ff'], [126, '#5aa8ff'], [198, '#5aa8ff'], [210, '#5aa8ff'], [222, '#5aa8ff']] as const) person(g, x, 29, 8, { body: '#0a1018', rim: c, side: x < 160 ? 1 : -1 });
    // 죽은 굴: 우리가 부순 "입". 회색으로 식었다
    const dead = '#4a444e';
    const tunnels = [[160, 29, 160, 44], [160, 44, 128, 52], [160, 44, 194, 50], [128, 52, 108, 46], [194, 50, 216, 56], [128, 52, 120, 60]] as const;
    for (const [x0, y0, x1, y1] of tunnels) line(g, x0 - 2, y0 - 1, x1 - 2, y1 - 1, '#0a070c', 6);
    for (const [x0, y0, x1, y1] of tunnels) line(g, x0 - 1, y0, x1 - 1, y1, dead, 3);
    for (const [x0, y0, x1, y1] of [[108, 46, 88, 52], [88, 52, 78, 48], [216, 56, 236, 52], [236, 52, 246, 58], [194, 50, 202, 62], [120, 60, 110, 68], [142, 49, 138, 40], [178, 47, 184, 38]] as const) {
      line(g, x0 - 1, y0 - 1, x1 - 1, y1 - 1, '#0a070c', 4);
      line(g, x0, y0, x1, y1, '#3a343e', 2);
    }
    disc(g, 160, 44, 8, '#0a070c');
    disc(g, 160, 44, 6, dead);
    disc(g, 159, 43, 3, '#2a262e');
    px(g, 155, 40, 4, 1, '#7a7480');
    // 끊긴 자리: 굴은 여기서 멈추고, 그 아래는 아무도 몰랐다
    for (let x = 148; x < 174; x += 5) px(g, x, 53 + (x % 2), 3, 1, '#7a7480');
    // 심장이 든 빈 굴
    const [hx, hy] = HEART;
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2;
      disc(g, hx + Math.cos(a) * 40, hy + Math.sin(a) * 15, 5 + Math.round(rnd(i, 1, 7) * 4), '#0a050c');
    }
    disc(g, hx, hy, 15, '#0a050c');
    px(g, hx - 40, hy - 15, 80, 30, '#0a050c');
    // 심장에서 뻗은 살아 있는 핏줄
    for (const [dx, dy, bend] of [[-120, -12, 10], [-100, 18, -8], [114, -8, -10], [104, 20, 8], [-50, -26, 4], [58, -24, -4]] as const) {
      for (let i = 0; i <= 50; i++) {
        const t = i / 50;
        const x = hx + dx * t;
        const y = hy + dy * t + Math.sin(t * Math.PI) * bend;
        px(g, x, y, t < 0.6 ? 2 : 1, t < 0.35 ? 2 : 1, t < 0.35 ? '#e04a9a' : t < 0.7 ? '#a82c7a' : '#5a1c50');
      }
    }
    glow(g, hx, hy, 70, 34, '#ff5d9c', 0.4);
    haze(g, 0, 94, 320, 18, '#050308', 0.3, 0.9);
  },
  frames: 8,
  live(g, f) {
    const [hx, hy] = HEART;
    const beat = f === 0 || f === 2 ? 1 : 0;
    // 심장: 두 방과 밝은 속
    disc(g, hx - 6, hy - 2, 11 + beat, '#3a0c30');
    disc(g, hx + 7, hy + 1, 10 + beat, '#3a0c30');
    disc(g, hx - 6, hy - 2, 9 + beat, '#a82c7a');
    disc(g, hx + 7, hy + 1, 8 + beat, '#8a2468');
    disc(g, hx - 8, hy - 5, 4 + beat, '#ff5d9c');
    disc(g, hx - 9, hy - 6, 1 + beat, '#ffd0e4');
    px(g, hx - 1, hy - 10, 2, 20, '#3a0c30');
    glow(g, hx, hy, 30 + beat * 6, 22 + beat * 4, '#ff5d9c', 0.5);
    // 올라오는 신호: 죽은 굴을 지나 땅 위까지
    for (let k = 0; k < 3; k++) {
      const r = 20 + ((f + k * 2.67) % 8) * 8;
      ring(g, hx, hy, r, r * 0.8, r < 44 ? '#ff8ab8' : '#c85a9a', r > 62 ? 3 : r > 40 ? 2 : 0, Math.PI * 1.22, Math.PI * 1.78);
    }
    // 핏줄을 따라 흐르는 빛
    for (const [dx, dy, bend] of [[-120, -12, 10], [114, -8, -10], [-100, 18, -8], [104, 20, 8]] as const) {
      const t = ((f * 0.11 + Math.abs(dx) * 0.01) % 1) * 0.9 + 0.08;
      px(g, hx + dx * t - 1, hy + dy * t + Math.sin(t * Math.PI) * bend, 3, 2, '#ffd0e4');
    }
  },
};

/** 6장 둥지 이후: 거리로 나온 사람들과, 구름 사이에서 이쪽을 똑바로 내려다보는 신호 */
const EYE: readonly [number, number] = [160, 32];
export const story6: EventScene = {
  paint(s) {
    const { g } = s;
    sky(s, [[-0.1, '#05030f'], [0.4, '#150c34'], [0.75, '#2a1a52']]);
    stars(s, 60, 30, 17);
    const [ex, ey] = EYE;
    glow(g, ex, ey, 130, 50, '#a88bff', 0.3);
    // 구름이 고리 모양으로 벌어졌다
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const r = 1 + rnd(i, 1, 8) * 0.25;
      const x = ex + Math.cos(a) * 96 * r;
      const y = ey + Math.sin(a) * 27 * r;
      const size = 6 + Math.round(rnd(i, 2, 8) * 7);
      disc(g, x, y, size, '#1c1240');
      disc(g, x - Math.cos(a) * 4, y - Math.sin(a) * 3, Math.round(size * 0.6), '#34245e');
    }
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      disc(g, ex + Math.cos(a) * 78, ey + Math.sin(a) * 20, 2, '#5a468a');
    }
    // 멈춰 선 군집이 지붕 위에 그대로 서 있다
    alien(g, 'chaser', 46, 50, { dir: 1, scale: 0.9, shade: 0.85, shadeColor: '#0a0618' });
    alien(g, 'chaser', 276, 56, { dir: 3, scale: 0.8, shade: 0.85, shadeColor: '#0a0618' });
    // 길 양쪽의 건물과 먼 거리
    const lit = ['#ffcf85', '#ffb45a', '#fff0c8'];
    tower(g, -4, 50, 62, 62, '#090616', lit, 0.14, 3, '#2a1c4a');
    tower(g, 58, 62, 26, 50, '#0c081c', lit, 0.2, 4, '#2a1c4a');
    tower(g, 262, 56, 62, 56, '#090616', lit, 0.14, 5, '#2a1c4a');
    tower(g, 236, 66, 26, 46, '#0c081c', lit, 0.2, 6, '#2a1c4a');
    for (let i = 0; i < 9; i++) tower(g, 84 + i * 17, 62 - Math.round(rnd(i, 1, 4) * 8), 16, 30, '#110b26', lit, 0.25, 10 + i);
    px(g, 84, 76, 152, 36, '#0e0920');
    px(g, 84, 76, 152, 1, '#2a1c4a');
    // 내려오는 빛
    poly(g, [[ex - 8, ey + 6], [ex + 8, ey + 6], [ex + 56, 96], [ex - 56, 96]], 'rgba(200, 180, 255, 0.07)');
    poly(g, [[ex - 4, ey + 6], [ex + 4, ey + 6], [ex + 30, 96], [ex - 30, 96]], 'rgba(200, 180, 255, 0.07)');
    // 거리의 사람들: 멀리는 점, 가까이는 고개를 든 뒷모습
    glow(g, ex, 86, 70, 12, '#c8b4ff', 0.3);
    const crowd = Array.from({ length: 40 }, (_, i) => ({ x: 88 + rnd(i, 1, 12) * 144, d: rnd(i, 2, 12), up: rnd(i, 3, 12) > 0.85 }));
    crowd.sort((a, b) => a.d - b.d);
    for (const c of crowd) person(g, c.x, 79 + c.d * 10, 6 + c.d * 7, { body: '#06040e', rim: '#b8a4ec', side: c.x < 160 ? 1 : -1, arm: c.up ? 'up' : undefined });
    person(g, 126, 99, 26, { body: '#040309', rim: '#d8c8ff', side: 1 });
    person(g, 140, 99, 15, { body: '#040309', rim: '#d8c8ff', side: 1 });
    px(g, 132, 86, 5, 1, '#040309');
    person(g, 196, 100, 28, { body: '#040309', rim: '#d8c8ff', side: -1, arm: 'up' });
    haze(g, 0, 96, 320, 16, '#030208', 0.3, 0.9);
  },
  frames: 8,
  live(g, f) {
    const [ex, ey] = EYE;
    // 눈동자처럼 조여드는 고리
    for (let k = 0; k < 3; k++) {
      const r = Math.round(62 - ((f + k * 2.67) % 8) * 7);
      ring(g, ex, ey, r, r * 0.27, r > 40 ? '#6a54b0' : r > 22 ? '#a88bff' : '#e0d4ff', r > 40 ? 2 : 0);
    }
    ring(g, ex, ey, 66, 18, '#8a74c8');
    glow(g, ex, ey, 26, 12, '#e0d4ff', 0.8);
    disc(g, ex, ey, 4, '#ffffff');
    px(g, ex - 9, ey, 19, 1, '#ffffff');
    px(g, ex, ey - 6 - (f % 2), 1, 13 + (f % 2) * 2, '#ffffff');
  },
};
