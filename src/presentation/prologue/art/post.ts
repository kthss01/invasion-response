// 장면 5: 지휘관. 푸른 상황판 앞에 등을 보이고 선 사람. 얼굴과 성별은 드러내지 않는다 (플레이어 자신이다).
import { GRID_COLS, GRID_ROWS, landGrid, lonLatToGrid } from '../../command/geo';
import { glow, line, poly, px, rnd, sky, type Ctx, type Painter } from './kit';

/** 상황판 자리 (이 장면은 320×135) */
const MX = 40;
const MY = 6;
const MAP_ROWS = Math.min(GRID_ROWS, 104);

const postRoom: Painter = (s) => {
  const { g } = s;
  sky(s, [
    [-0.1, '#05080e'],
    [0.6, '#0a1522'],
    [1.1, '#060a10'],
  ]);
  // 벽 판과 천장 들보
  for (let x = -s.m; x < s.w + s.m; x += 20) {
    px(g, x, -s.m, 1, s.h + s.m, '#04070b');
    px(g, x + 1, -s.m, 1, s.h + s.m, '#101d2b');
  }
  px(g, -s.m, -s.m, s.w + s.m * 2, s.m + 1, '#04070b');
  for (const x of [18, 292]) {
    px(g, x, 1, 12, 1, '#ffd9a0');
    glow(g, x + 6, 2, 24, 26, '#ffc878', 0.3);
  }
  // 상황판 틀
  px(g, MX - 4, MY - 4, GRID_COLS + 8, MAP_ROWS + 8, '#03060a');
  px(g, MX - 3, MY - 3, GRID_COLS + 6, MAP_ROWS + 6, '#1a3148');
  px(g, MX - 2, MY - 2, GRID_COLS + 4, MAP_ROWS + 4, '#040a14');
  glow(g, 160, 120, 190, 34, '#2f78c8', 0.3);
};

const postMap: Painter = ({ g }) => {
  const land = landGrid();
  const isLand = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < GRID_COLS && y < GRID_ROWS && land[y * GRID_COLS + x] !== null;
  for (let x = 0; x < GRID_COLS; x += 20) for (let y = 0; y < MAP_ROWS; y += 3) px(g, MX + x, MY + y, 1, 1, '#0f2743');
  for (let y = 4; y < MAP_ROWS; y += 20) for (let x = 0; x < GRID_COLS; x += 3) px(g, MX + x, MY + y, 1, 1, '#0f2743');
  for (let y = 0; y < MAP_ROWS; y++) {
    for (let x = 0; x < GRID_COLS; x++) {
      if (!isLand(x, y)) continue;
      const coast = !isLand(x - 1, y) || !isLand(x + 1, y) || !isLand(x, y - 1) || !isLand(x, y + 1);
      px(g, MX + x, MY + y, 1, 1, coast ? '#7fd0ff' : y % 2 ? '#123c6e' : '#174a86');
    }
  }
  // 협약 지역을 잇는 회선
  const hq = lonLatToGrid(116, 42);
  for (const [lon, lat] of [[-100, 42], [-52, -12], [8, 48], [24, 4], [134, -24], [78, 22]] as const) {
    const p = lonLatToGrid(lon, lat);
    const n = 46;
    for (let i = 0; i <= n; i++) {
      if (i % 3 === 2) continue;
      const k = i / n;
      px(g, MX + hq.x + (p.x - hq.x) * k, MY + hq.y + (p.y - hq.y) * k - Math.sin(k * Math.PI) * 12, 1, 1, '#3d8fe0');
    }
    px(g, MX + p.x - 1, MY + p.y - 1, 3, 3, '#bfe6ff');
  }
  px(g, MX + hq.x - 2, MY + hq.y - 2, 5, 5, '#040a14');
  px(g, MX + hq.x - 1, MY + hq.y - 1, 3, 3, '#ffb84a');
};

const postBlips: Painter = ({ g }) => {
  for (const [lon, lat, r] of [[-118, 38, 4], [-74, 41, 5], [-46, -23, 4], [2, 50, 5], [38, 56, 4], [31, 28, 3], [28, -26, 3], [77, 28, 4], [128, 36, 5], [151, -33, 3]] as const) {
    const p = lonLatToGrid(lon, lat);
    const [x, y] = [MX + p.x, MY + p.y];
    glow(g, x, y, r * 2.4, r * 2.4, '#ff5d6c', 0.6);
    for (let i = 0; i < 20; i++) px(g, x + Math.cos((i / 20) * Math.PI * 2) * r, y + Math.sin((i / 20) * Math.PI * 2) * r, 1, 1, '#ff5d6c');
    px(g, x - 1, y - 1, 2, 2, '#ffd6da');
  }
};

/** 단말기 앞에 앉은 요원의 뒷모습 */
function operator(g: Ctx, x: number, y: number, seed: number, right: boolean): void {
  const lit = '#4f9fe0';
  px(g, x - 13, y - 13, 26, 9, '#071019');
  for (let i = 0; i < 5; i++) px(g, x - 11 + i * 5, y - 11 + (i % 2) * 2, 2 + rnd(i, seed, 1) * 2, 1, i % 3 ? '#5aa8ff' : '#6cf08a');
  px(g, x - 18, y - 4, 36, 14, '#05090e');
  px(g, x - 18, y - 4, 36, 1, '#1f3a55');
  // 등받이, 어깨, 머리, 헤드셋
  px(g, x - 6, y - 3, 12, 15, '#0a121b');
  poly(g, [[x - 8, y + 6], [x - 6, y - 5], [x + 6, y - 5], [x + 8, y + 6]], '#0d1826');
  px(g, x - 4, y - 13, 8, 8, '#0b131d');
  px(g, x - 5, y - 11, 1, 4, '#22384e');
  px(g, x + 4, y - 11, 1, 4, '#22384e');
  px(g, x - 4, y - 14, 8, 1, '#22384e');
  px(g, right ? x - 4 : x + 3, y - 12, 1, 6, lit);
  px(g, right ? x - 7 : x + 6, y - 5, 1, 6, lit);
}

const postCrew: Painter = (s) => {
  const { g } = s;
  px(g, -s.m, 126, s.w + s.m * 2, s.m + 12, '#05080d');
  px(g, -s.m, 126, s.w + s.m * 2, 1, '#16293c');
  operator(g, 34, 118, 1, false);
  operator(g, 80, 121, 2, false);
  operator(g, 240, 121, 3, true);
  operator(g, 286, 118, 4, true);
};

const postCommander: Painter = (s) => {
  const { g } = s;
  const cx = 160;
  const body = '#0a0f18';
  const mid = '#121b29';
  const rim = '#6fc0ff';
  // 뒤쪽 상황판의 해안선과 윤곽이 섞이지 않게 어두운 테를 먼저 두른다
  const halo = '#02060c';
  poly(g, [[cx - 29, 152], [cx - 27, 100], [cx - 25, 77], [cx - 13, 69], [cx + 13, 69], [cx + 25, 77], [cx + 27, 100], [cx + 29, 152]], halo);
  poly(g, [[cx - 12, 72], [cx - 13, 57], [cx - 17, 48], [cx - 8, 41], [cx + 8, 41], [cx + 17, 48], [cx + 13, 57], [cx + 12, 72]], halo);
  // 긴 외투: 어깨가 넓고 아래로 곧게 떨어진다. 뒷짐을 졌다
  poly(g, [[cx - 25, 152], [cx - 23, 100], [cx - 21, 80], [cx - 12, 73], [cx + 12, 73], [cx + 21, 80], [cx + 23, 100], [cx + 25, 152]], body);
  poly(g, [[cx - 14, 152], [cx - 12, 78], [cx + 12, 78], [cx + 14, 152]], mid);
  px(g, cx, 96, 1, 56, body);
  // 팔과 뒷짐 진 손
  poly(g, [[cx - 22, 84], [cx - 17, 84], [cx - 7, 107], [cx - 11, 112], [cx - 23, 103]], '#0e1623');
  poly(g, [[cx + 22, 84], [cx + 17, 84], [cx + 7, 107], [cx + 11, 112], [cx + 23, 103]], '#0e1623');
  px(g, cx - 7, 105, 14, 6, '#05080d');
  px(g, cx - 6, 106, 12, 1, '#2b3d52');
  // 허리띠와 견장
  px(g, cx - 20, 98, 9, 2, '#05080d');
  px(g, cx + 11, 98, 9, 2, '#05080d');
  for (const d of [-1, 1]) {
    px(g, cx + d * 16 - 4, 77, 8, 2, '#c98a34');
    px(g, cx + d * 16 - 4, 77, 8, 1, '#ffcd7a');
  }
  // 목과 머리, 정모
  px(g, cx - 5, 67, 10, 8, '#0e1623');
  px(g, cx - 7, 71, 14, 3, body);
  px(g, cx - 8, 54, 16, 13, '#0c121c');
  px(g, cx - 9, 57, 1, 5, '#0c121c');
  px(g, cx + 8, 57, 1, 5, '#0c121c');
  poly(g, [[cx - 9, 57], [cx - 13, 49], [cx - 7, 45], [cx + 7, 45], [cx + 13, 49], [cx + 9, 57]], '#101a28');
  px(g, cx - 9, 55, 18, 2, '#05080d');
  // 상황판 빛이 만든 푸른 테두리
  line(g, cx - 13, 49, cx - 7, 45, rim);
  line(g, cx - 7, 45, cx + 7, 45, '#a9dcff');
  line(g, cx + 7, 45, cx + 13, 49, rim);
  px(g, cx - 9, 58, 1, 8, rim);
  px(g, cx + 8, 58, 1, 8, rim);
  line(g, cx - 21, 80, cx - 12, 73, rim);
  line(g, cx + 12, 73, cx + 21, 80, rim);
  line(g, cx - 21, 80, cx - 23, 100, '#3d7fb8');
  line(g, cx + 21, 80, cx + 23, 100, '#3d7fb8');
  line(g, cx - 23, 100, cx - 25, 152, '#24507a');
  line(g, cx + 23, 100, cx + 25, 152, '#24507a');
};

export const POST = { 'post-room': postRoom, 'post-map': postMap, 'post-blips': postBlips, 'post-crew': postCrew, 'post-commander': postCommander };
