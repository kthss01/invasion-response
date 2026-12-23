// 요격기 큰 그림 (결정 89): 공중전 모형(air/craftArt)을 원하는 각도와 배율로 굽는다. 격납고 화면과 지휘소 발진 장면이 함께 쓴다.
// 장착한 주무장·미사일·손상이 모형 그대로 보인다. 가까이서 보는 그림에는 착륙 다리·판 이음매 같은 잔손질을 더한다.
// 순수 계산이며 DOM 을 쓰지 않는다. 좌표: +x 기수, +y 오른쪽 날개, +z 위 (모형 단위). 자체 제작 외형이다.
import { AIR_WU, Mesh, glow, matte, renderMesh, type PixelImage, type Pose } from '../air/airPixels';
export { hullKind } from '../air/craftArt';
import { craftMesh, hullKind, scorchPaint, type CraftHull, type CraftSlot } from '../air/craftArt';

export interface CraftPictureLook {
  hullType: string;
  /** 주무장 부품 ID */
  weapon: string;
  /** 미사일 칸 부품 ID (없으면 빈 걸이도 그리지 않는다) */
  missile?: string | null;
  /** 장전됐는가. 아니면 빈 걸이만 */
  missileReady?: boolean;
  modules?: readonly string[];
  slot?: CraftSlot;
  /** 0 정상, 1 그을음, 2 날개 파손 */
  damage?: number;
}

/** 보는 방향. heading: 기수가 향하는 화면 각도(0 = 오른쪽, 90 = 아래, 도). elevation: 내려보는 각도(90 = 바로 위, 0 = 옆) */
export interface CraftCamera {
  heading: number;
  elevation: number;
  /** 모형 1 단위가 차지하는 그림 픽셀 수 */
  zoom: number;
  /** 기울기·기수 들림 (도, 발진 장면용) */
  roll?: number;
  pitch?: number;
}

/** 자주 쓰는 시점 [잠정] */
export const CRAFT_CAMERAS = {
  /** 격납고 칸에 선 모습 (기수가 왼쪽 앞) */
  bay: { heading: 118, elevation: 42, zoom: 2 },
  /** 기체 창의 큰 그림 */
  large: { heading: 208, elevation: 52, zoom: 3.5 },
  /** 목록의 작은 그림 */
  small: { heading: 208, elevation: 52, zoom: 1 },
  /** 발진 장면용 옆모습 (기수가 오른쪽) */
  side: { heading: 0, elevation: 14, zoom: 2 },
} as const satisfies Record<string, CraftCamera>;

export interface CraftPicture {
  /** 테두리를 잘라 낸 그림 */
  w: number;
  h: number;
  data: Uint8ClampedArray;
  /** 모형 원점이 그림의 어디인가 (픽셀) */
  ox: number;
  oy: number;
}

/** 다리를 내린 기체가 서는 바닥 높이 (모형 단위) */
export const GEAR_Z = -11;

const D = {
  strut: matte('#2a3138', '#4d5963', '#87949e', '#c0cad1', '#f0f4f6'),
  tire: matte('#07080a', '#101317', '#1c2126', '#2f363d', '#4a535b'),
  seam: matte('#141c27', '#1e2937', '#334558', '#4b6078', '#6b8299'),
  hatch: matte('#1d2732', '#364552', '#5f7180', '#8fa1ae', '#c3d0d8'),
  warn: matte('#5c4213', '#946d22', '#d6a43c', '#ffd27a', '#fff2cc'),
  frame: matte('#0a1420', '#152436', '#2b4058', '#4b647f', '#8098b0'),
  hot: matte('#3a1c0c', '#6b3514', '#a65a22', '#d98a3a', '#ffcf7a'),
  green: glow('#7dffb0'),
  red: glow('#ff6a6a'),
  blue: glow('#7fd4ff'),
};

const both = (m: Mesh, f: (h: Mesh) => void): void => {
  const h = new Mesh();
  f(h);
  m.addMirrored(h, 'y');
};

/** 좌우 잔손질. 왼쪽 날개가 부서졌으면 오른쪽만 */
const sides = (m: Mesh, broken: boolean, f: (h: Mesh) => void): void => {
  if (broken) f(m);
  else both(m, f);
};

/** 가까이서 볼 때만 보이는 잔손질 */
function details(m: Mesh, hull: CraftHull, look: CraftPictureLook, gear: boolean): void {
  const adv = hull === 'interceptor-adv';
  const broken = (look.damage ?? 0) > 1;
  // 등에 얹은 쌍열이 떠 보이지 않게 받침을 댄다
  if (look.weapon === 'air-cannon') {
    both(m, (h) => {
      h.plate([6, 2, 8.4, 2, 8.4, 4.8, 6, 4.8], 3, 7, D.frame, 0.3);
      h.body([[17.4, 1.9, 1.7, 7.6, 3.4], [20, 1.9, 1.7, 7.6, 3.4]], D.frame, 7);
    });
  }
  if (gear) {
    // 앞다리 하나, 뒷다리 둘
    m.body([[16, 0.7, 0.7, -5.5], [17.4, 0.7, 0.7, -5.5]], D.strut, 6);
    m.plate([15.6, -0.6, 17.6, -0.6, 17.6, 0.6, 15.6, 0.6], GEAR_Z + 1.5, -1, D.strut);
    m.plate([14.6, -1.1, 18.6, -1.1, 18.6, 1.1, 14.6, 1.1], GEAR_Z, GEAR_Z + 3.4, D.tire, 0.5);
    both(m, (h) => {
      h.plate([-13, 6.6, -11, 6.6, -11, 7.8, -13, 7.8], GEAR_Z + 1.5, -0.5, D.strut);
      h.plate([-14.4, 6.2, -9.6, 6.2, -9.6, 8.6, -14.4, 8.6], GEAR_Z, GEAR_Z + 4, D.tire, 0.6);
    });
  }
  if (adv) {
    sides(m, broken, (h) => {
      // 날개 이음매와 정비 덮개
      h.plate([-4, 9, 7, 23.4, 6.2, 23.8, -5, 9.4], 1.38, 1.7, D.seam);
      h.plate([-13, 7.4, -7.4, 15, -8.4, 15.2, -14, 7.8], 1.38, 1.7, D.seam);
      h.plate([-6, 7.4, -2.4, 7.4, -1.6, 10, -5.4, 10], 1.4, 1.9, D.hatch, 0.3);
      h.plate([12.6, 5, 9.6, 12, 8.8, 12, 11.6, 5], 1.8, 2.1, D.seam);
      h.plate([-20, 2, -9, 2, -9, 2.8, -20, 2.8], 4.2, 4.6, D.seam);
      h.body([[-26.4, 2.7, 2.5, 0.8, 7], [-27.6, 2.7, 2.5, 0.8, 7]], D.hot, 9);
      h.plate([4.4, 4.8, 5, 4.8, 5, 9.2, 4.4, 9.2], -1, 2.8, D.frame);
    });
  } else {
    sides(m, broken, (h) => {
      h.plate([3.6, 9, -9.4, 23, -10.4, 23, 2.4, 9], 1.18, 1.5, D.seam);
      h.plate([-12.6, 9, -13.6, 24.6, -14.4, 24.6, -13.4, 9], 1.18, 1.5, D.seam);
      h.plate([-3, 10, -8, 10, -8, 13.4, -4.8, 13.4], 1.2, 1.7, D.hatch, 0.3);
      h.plate([-1, 5.4, -6, 5.4, -6, 7.6, -1, 7.6], 3.6, 4, D.hatch, 0.3);
      h.plate([-7.4, 4.8, -12.6, 4.8, -12.6, 5.4, -7.4, 5.4], 3.7, 4.1, D.seam);
      h.plate([-18.4, 4.4, -27, 11.6, -27.8, 11.6, -19.4, 4.4], 1.38, 1.7, D.seam);
    });
    m.body([[-25, 3.4, 3, 0.8], [-26.6, 3.4, 3, 0.8]], D.hot, 10);
  }
  // 조종석 테, 등 이음매, 기수 띠, 끝등
  const cx = adv ? 17 : 14;
  m.plate([cx + 0.5, -2.7, cx + 1.3, -2.7, cx + 1.3, 2.7, cx + 0.5, 2.7], 4.6, adv ? 6.15 : 6.4, D.frame, 0.5);
  m.plate([cx - 7.6, -2, cx - 6.8, -2, cx - 6.8, 2, cx - 7.6, 2], 4.4, 4.9, D.seam);
  m.body([[adv ? 30 : 26.4, 1.5, 1.3, 0.5], [adv ? 30.8 : 27.2, 1.4, 1.2, 0.5]], D.warn, 8);
  m.plate(adv ? [34, -0.4, 39, -0.2, 39, 0.2, 34, 0.4] : [30, -0.4, 35, -0.2, 35, 0.2, 30, 0.4], 0.2, 0.9, D.strut);
  const tip = adv ? [9.6, 27.8, 11, 27.8, 11, 28.8, 9.6, 28.8] : [-9.6, 24.8, -11, 24.8, -11, 25.8, -9.6, 25.8];
  m.plate(tip, 1, 1.9, D.green);
  if (!broken) m.plate(tip.map((v, i) => (i % 2 ? -v : v)), 1, 1.9, D.red);
}

/** 조종석 자리 (조종사 칸 표시용) */
export const PILOT_SPOT: Record<CraftHull, readonly [number, number, number]> = { interceptor: [16, 0, 5], 'interceptor-adv': [17, 0, 5] };

/** 모듈이 겉으로 보이는 자리. 기체 창의 모듈 칸 표시도 이 자리를 가리킨다 */
export const MODULE_SPOTS: Record<CraftHull, readonly (readonly [number, number, number])[]> = {
  interceptor: [[-14, 0, 6]],
  'interceptor-adv': [[-12, 0, 6], [-20, 7, 5]],
};
/** 주무장·미사일이 달린 자리 (칸 표시용) */
export const WEAPON_SPOT: Record<CraftHull, readonly [number, number, number]> = { interceptor: [2, 0, 8], 'interceptor-adv': [2, 0, 8] };
export const MISSILE_SPOT: Record<CraftHull, readonly [number, number, number]> = { interceptor: [-3, 17, 3], 'interceptor-adv': [2, 18, 3] };

function moduleMesh(id: string, at: readonly [number, number, number], m: Mesh): void {
  const [x, y, z] = at;
  const pad = (w: number, d: number, h: number, mat = D.hatch) => m.plate([x - w, y - d, x + w, y - d, x + w, y + d, x - w, y + d], z - 1.6, z + h, mat, 0.4);
  switch (id) {
    case 'mod-aim':
      pad(2, 1.6, 0.4);
      m.dome(x, y, 1.6, 1.6, z + 0.4, 1.8, D.blue, 8, 2);
      break;
    case 'mod-dodge':
      pad(2.6, 1.4, 0.4, D.frame);
      for (const k of [-1.6, 0, 1.6]) m.plate([x + k - 0.4, y - 1.8, x + k + 0.4, y - 1.8, x + k + 0.4, y + 1.8, x + k - 0.4, y + 1.8], z + 0.2, z + 1.2, D.warn);
      break;
    case 'mod-track':
      pad(1.6, 1.6, 0.2);
      m.dome(x, y, 2.8, 2.8, z + 0.6, 1.2, D.strut, 12, 2);
      m.plate([x - 0.4, y - 0.4, x + 0.4, y - 0.4, x + 0.4, y + 0.4, x - 0.4, y + 0.4], z + 1, z + 3.4, D.red);
      break;
    case 'mod-plating':
      for (const k of [-3, 0, 3]) m.plate([x + k - 1.3, y - 3, x + k + 1.3, y - 3, x + k + 1.3, y + 3, x + k - 1.3, y + 3], z - 1.4, z + 0.6, D.strut, 0.5);
      break;
    case 'mod-thruster':
      m.body([[x + 3, 1.6, 1.5, z, y], [x - 4, 2, 1.8, z, y]], D.frame, 8);
      m.body([[x - 4, 1.5, 1.4, z, y], [x - 5.4, 1.2, 1.1, z, y]], D.blue, 8);
      break;
    case 'mod-fcs':
      pad(2.6, 1.8, 0.6, D.frame);
      m.plate([x - 2, y - 1.2, x + 2, y - 1.2, x + 2, y - 0.4, x - 2, y - 0.4], z + 0.6, z + 1.2, D.green);
      m.plate([x - 2, y + 0.4, x + 1, y + 0.4, x + 1, y + 1.2, x - 2, y + 1.2], z + 0.6, z + 1.2, D.green);
      break;
    default:
      pad(2, 1.6, 0.6);
  }
}

/** 시점 행렬: 기체 자세 → 기수 방향 → 내려보는 각도 → 배율 */
export function cameraPose(cam: CraftCamera): Pose {
  const r = (d: number) => (d * Math.PI) / 180;
  const [h, e, roll, pitch] = [r(cam.heading), r(cam.elevation), r(cam.roll ?? 0), r(cam.pitch ?? 0)];
  const k = cam.zoom * AIR_WU; // renderMesh 는 AIR_WU 단위를 한 픽셀로 찍는다
  const [ch, sh, cr, sr, cp, sp] = [Math.cos(h), Math.sin(h), Math.cos(roll), Math.sin(roll), Math.cos(pitch), Math.sin(pitch)];
  // 지면 좌표 (X 오른쪽, Y 화면 앞, Z 위)
  const X = [ch * cp, -sh * cr - ch * sp * sr, -ch * sp * cr + sh * sr];
  const Y = [sh * cp, ch * cr - sh * sp * sr, -sh * sp * cr - ch * sr];
  const Z = [sp, cp * sr, cp * cr];
  const [s, c] = [Math.sin(e), Math.cos(e)];
  const row = (f: (i: number) => number) => [f(0) * k, f(1) * k, f(2) * k];
  return [...row((i) => X[i]), ...row((i) => Y[i] * s - Z[i] * c), ...row((i) => Y[i] * c + Z[i] * s)];
}

/** 모형 점 → 그림 픽셀 (원점 기준) */
export function project(cam: CraftCamera, p: readonly [number, number, number]): [number, number] {
  const m = cameraPose(cam);
  return [(m[0] * p[0] + m[1] * p[1] + m[2] * p[2]) / AIR_WU, (m[3] * p[0] + m[4] * p[1] + m[5] * p[2]) / AIR_WU];
}

function buildMesh(look: CraftPictureLook, gear: boolean): Mesh {
  const hull = hullKind(look.hullType);
  const m = craftMesh(hull, look.weapon, look.slot ?? 0, look.damage ?? 0, look.missile ?? '', look.missileReady ?? true);
  details(m, hull, look, gear);
  (look.modules ?? []).forEach((id, i) => {
    const at = MODULE_SPOTS[hull][i];
    if (at) moduleMesh(id, at, m);
  });
  return m;
}

function trim(img: PixelImage): CraftPicture {
  const n = img.size;
  let [x0, y0, x1, y1] = [n, n, -1, -1];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (img.data[(y * n + x) * 4 + 3] === 0) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return { w: 1, h: 1, data: new Uint8ClampedArray(4), ox: 0, oy: 0 };
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) data.set(img.data.subarray(((y + y0) * n + x0) * 4, ((y + y0) * n + x1 + 1) * 4), y * w * 4);
  return { w, h, data, ox: n / 2 - x0, oy: n / 2 - y0 };
}

/** 기체 그림 한 장 */
export function renderCraftPicture(look: CraftPictureLook, cam: CraftCamera, opts: { gear?: boolean } = {}): CraftPicture {
  const cell = Math.ceil((98 * cam.zoom) / 2) * 2 + 4;
  return trim(renderMesh(buildMesh(look, opts.gear ?? true), cameraPose(cam), cell, { paint: scorchPaint(look.damage ?? 0) }));
}

/** 바닥에 떨어지는 그림자 모양 (불투명한 검정). 기체 그림의 원점과 같은 원점을 쓴다 */
export function renderCraftShadow(look: CraftPictureLook, cam: CraftCamera): CraftPicture {
  const m = buildMesh(look, false);
  for (let i = 2; i < m.pos.length; i += 3) m.pos[i] = GEAR_Z;
  const cell = Math.ceil((98 * cam.zoom) / 2) * 2 + 4;
  const img = renderMesh(m, cameraPose(cam), cell, { outline: 0, castShadow: false });
  for (let i = 0; i < img.data.length; i += 4) if (img.data[i + 3]) img.data[i] = img.data[i + 1] = img.data[i + 2] = 0;
  return trim(img);
}
