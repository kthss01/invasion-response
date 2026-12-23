// 지구 상황판의 평면 도법(경위도 직교) 지도 데이터. 실제 대륙 윤곽을 아주 거칠게 줄인 자체 그림이다.
// 원작의 지구본 연출·지도 그림은 쓰지 않는다(04 문서 7.1: "지도는 평면 도법").
// 이 파일은 DOM 을 쓰지 않는다. 격자 계산(landGrid)은 테스트할 수 있다.

/** 지도 범위: 경도 -180~180, 위도 MAP_LAT_TOP~MAP_LAT_BOTTOM (남극은 생략) */
export const MAP_LAT_TOP = 80;
export const MAP_LAT_BOTTOM = -58;
/** 격자 한 칸 = 경도 1.5도 */
export const CELL_DEG = 1.5;
/**
 * 격자 한 칸 = 위도 1.2도. 칸은 정사각형으로 그리므로 남북이 1.25배 늘어난다(결정 49 [잠정]):
 * 가로로 아주 긴 지도를 화면 높이까지 크게 쓰고, 중위도 지역 이름표가 덜 겹치게 한다.
 */
export const CELL_LAT_DEG = 1.2;
export const GRID_COLS = Math.round(360 / CELL_DEG);
export const GRID_ROWS = Math.round((MAP_LAT_TOP - MAP_LAT_BOTTOM) / CELL_LAT_DEG);

/** 땅덩이 구분. 지역 배정은 같은 땅덩이 안에서만 한다(바다 건너 엉뚱한 지역으로 칠해지지 않게) */
export type LandId = 'na' | 'sa' | 'eurasia' | 'africa' | 'oceania';

interface LandShape {
  land: LandId;
  /** [경도, 위도] 꼭짓점 */
  pts: readonly (readonly [number, number])[];
}

// 꼭짓점은 손으로 고른 근사값이다. 정확도보다 한눈에 읽히는 실루엣을 우선한다.
const SHAPES: readonly LandShape[] = [
  {
    land: 'na',
    pts: [
      [-168, 66], [-156, 71], [-140, 70], [-120, 72], [-95, 73], [-82, 70], [-78, 62], [-65, 60], [-56, 52], [-60, 46],
      [-70, 43], [-76, 36], [-81, 31], [-80, 25], [-84, 30], [-90, 29], [-97, 27], [-97, 21], [-91, 18], [-87, 21],
      [-88, 15], [-83, 10], [-78, 8], [-82, 8], [-86, 12], [-92, 14], [-105, 19], [-110, 24], [-114, 31], [-118, 33],
      [-124, 40], [-125, 48], [-131, 54], [-140, 59], [-150, 60], [-158, 57], [-165, 60],
    ],
  },
  { land: 'na', pts: [[-58, 80], [-22, 82], [-18, 72], [-30, 68], [-43, 60], [-52, 64], [-56, 72]] },
  {
    land: 'sa',
    pts: [
      [-79, 9], [-72, 12], [-62, 11], [-52, 5], [-50, 0], [-40, -3], [-35, -6], [-38, -13], [-40, -22], [-48, -26],
      [-53, -33], [-58, -38], [-63, -41], [-66, -46], [-68, -52], [-72, -54], [-75, -50], [-73, -40], [-71, -30],
      [-70, -18], [-76, -14], [-81, -5], [-80, 1],
    ],
  },
  {
    land: 'eurasia',
    pts: [
      [-10, 36], [-9, 43], [-2, 44], [-1, 48], [4, 52], [8, 54], [8, 57], [5, 61], [12, 66], [18, 70], [28, 71], [40, 67],
      [55, 69], [70, 73], [90, 76], [110, 77], [140, 73], [165, 70], [180, 68], [180, 64], [172, 62], [162, 58], [156, 51],
      [160, 61], [150, 60], [142, 53], [138, 46], [132, 43], [127, 40], [126, 35], [121, 31], [122, 25], [117, 23],
      [108, 21], [106, 17], [109, 12], [105, 9], [101, 13], [100, 7], [103, 2], [98, 8], [97, 16], [92, 22], [87, 21],
      [80, 15], [77, 8], [73, 17], [72, 21], [67, 24], [61, 25], [57, 26], [56, 22], [59, 22], [57, 18], [52, 16],
      [44, 12], [39, 20], [35, 28], [34, 31], [35, 36], [30, 36], [27, 38], [26, 41], [23, 38], [22, 37], [19, 41],
      [15, 38], [16, 41], [12, 44], [9, 44], [4, 43], [3, 41], [0, 39], [-2, 37], [-6, 36],
    ],
  },
  { land: 'eurasia', pts: [[-6, 50], [2, 51], [0, 55], [-3, 59], [-6, 58], [-5, 54], [-3, 53]] },
  { land: 'eurasia', pts: [[-24, 64], [-14, 66], [-14, 64], [-20, 63]] },
  { land: 'eurasia', pts: [[130, 31], [136, 34], [141, 36], [142, 40], [145, 44], [141, 45], [140, 41], [136, 36], [131, 34]] },
  {
    land: 'africa',
    pts: [
      [-17, 21], [-13, 28], [-10, 31], [-6, 35], [10, 37], [11, 33], [20, 31], [25, 32], [32, 31], [34, 28], [38, 20],
      [43, 12], [51, 12], [48, 5], [41, -2], [40, -10], [40, -15], [35, -24], [32, -29], [27, -34], [20, -35], [17, -29],
      [13, -20], [12, -13], [13, -5], [9, -1], [9, 4], [4, 6], [-5, 5], [-8, 4], [-13, 8], [-17, 14],
    ],
  },
  { land: 'africa', pts: [[44, -16], [50, -14], [50, -18], [47, -25], [44, -22]] },
  {
    land: 'oceania',
    pts: [
      [114, -22], [122, -17], [129, -14], [131, -11], [137, -12], [136, -15], [141, -11], [143, -14], [146, -19],
      [153, -25], [153, -31], [150, -37], [146, -39], [141, -38], [138, -35], [131, -31], [124, -33], [116, -35], [115, -30],
    ],
  },
  { land: 'oceania', pts: [[95, 5], [104, -2], [106, -6], [114, -8], [122, -9], [118, -5], [118, 2], [110, 2], [104, 1], [98, 3]] },
  { land: 'oceania', pts: [[131, -1], [141, -3], [150, -6], [147, -10], [141, -9], [137, -5]] },
  { land: 'oceania', pts: [[172, -35], [178, -38], [175, -41], [170, -45], [167, -46], [172, -41]] },
];

/**
 * 경위도 → 지도 정규화 좌표(0~1). 7.7 RegionView.mapX·mapY 는 이 투영을 따른다:
 * mapX = (경도 + 180) / 360, mapY = (MAP_LAT_TOP − 위도) / (MAP_LAT_TOP − MAP_LAT_BOTTOM).
 * 지역 위치 데이터(content)를 만들 때 이 함수로 바꾸면 된다.
 */
export function lonLatToMap(lon: number, lat: number): { mapX: number; mapY: number } {
  return { mapX: (lon + 180) / 360, mapY: (MAP_LAT_TOP - lat) / (MAP_LAT_TOP - MAP_LAT_BOTTOM) };
}

/** 경위도 → 격자 좌표 (소수) */
export function lonLatToGrid(lon: number, lat: number): { x: number; y: number } {
  return { x: (lon + 180) / CELL_DEG, y: (MAP_LAT_TOP - lat) / CELL_LAT_DEG };
}

function inside(lon: number, lat: number, pts: LandShape['pts']): boolean {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

let landCache: (LandId | null)[] | null = null;

/** 격자 칸마다 땅덩이 (바다는 null). 칸 중심점으로 판정하고 한 번만 계산한다 */
export function landGrid(): readonly (LandId | null)[] {
  if (landCache) return landCache;
  const grid: (LandId | null)[] = new Array(GRID_COLS * GRID_ROWS).fill(null);
  for (let y = 0; y < GRID_ROWS; y++) {
    const lat = MAP_LAT_TOP - (y + 0.5) * CELL_LAT_DEG;
    for (let x = 0; x < GRID_COLS; x++) {
      const lon = -180 + (x + 0.5) * CELL_DEG;
      for (const s of SHAPES) {
        if (inside(lon, lat, s.pts)) {
          grid[y * GRID_COLS + x] = s.land;
          break;
        }
      }
    }
  }
  landCache = grid;
  return grid;
}

/** 정규화 좌표 → 격자 칸 인덱스 (범위 밖은 가장자리로) */
export function cellOf(mapX: number, mapY: number): number {
  const x = Math.min(GRID_COLS - 1, Math.max(0, Math.floor(mapX * GRID_COLS)));
  const y = Math.min(GRID_ROWS - 1, Math.max(0, Math.floor(mapY * GRID_ROWS)));
  return y * GRID_COLS + x;
}

/** 지역 위치가 놓인 땅덩이. 바다 위면 반경 4칸 안의 가장 가까운 땅 (없으면 null) */
export function landOf(mapX: number, mapY: number): LandId | null {
  const land = landGrid();
  const c = cellOf(mapX, mapY);
  if (land[c]) return land[c];
  const cx = c % GRID_COLS;
  const cy = Math.floor(c / GRID_COLS);
  for (let r = 1; r <= 4; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= GRID_COLS || y >= GRID_ROWS) continue;
        const l = land[y * GRID_COLS + x];
        if (l) return l;
      }
  return null;
}

/**
 * 땅 칸마다 가장 가까운 지역 인덱스 (같은 땅덩이의 지역만 후보, 없으면 -1). 입력 순서의 인덱스를 돌려준다.
 * 같은 땅덩이에 지역이 없으면 가장 가까운 지역으로 칠한다(섬 등).
 */
export function regionGrid(regions: readonly { mapX: number; mapY: number }[]): Int16Array {
  const land = landGrid();
  const out = new Int16Array(GRID_COLS * GRID_ROWS).fill(-1);
  const geos = regions.map((r) => ({ x: r.mapX * GRID_COLS, y: r.mapY * GRID_ROWS, land: landOf(r.mapX, r.mapY) }));
  for (let i = 0; i < land.length; i++) {
    const l = land[i];
    if (!l) continue;
    const x = (i % GRID_COLS) + 0.5;
    const y = Math.floor(i / GRID_COLS) + 0.5;
    let best = -1;
    let bestD = Infinity;
    let any = -1;
    let anyD = Infinity;
    geos.forEach((g, gi) => {
      const d = (g.x - x) ** 2 + (g.y - y) ** 2;
      if (d < anyD) {
        anyD = d;
        any = gi;
      }
      if (g.land === l && d < bestD) {
        bestD = d;
        best = gi;
      }
    });
    out[i] = best >= 0 ? best : any;
  }
  return out;
}
