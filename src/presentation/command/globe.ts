// 지휘소 지구본 (결정 74): 정사영(orthographic) 투영과 선택 판정의 순수 계산. DOM·캔버스를 쓰지 않아 테스트할 수 있다.
// 지구본은 Canvas 2D 로 직접 그리는 화면 표현일 뿐, 게임 규칙·저장은 그대로다. 지도 데이터는 geo.ts 의 자체 윤곽을 쓴다.
// 좌표: 경도 lon(동경 +), 위도 lat(북위 +) 는 도(°). 화면 x 는 오른쪽 +, y 는 아래 +.
import { MAP_LAT_BOTTOM, MAP_LAT_TOP } from './geo';

const RAD = Math.PI / 180;

/** 지구본을 보는 방향: 화면 가운데에 오는 경위도와 확대 배율 */
export interface GlobeView {
  lon: number;
  lat: number;
  /** 1 = 기본 크기 */
  zoom: number;
}

/** 화면에 지구본을 놓는 자리: 가운데 (cx, cy) 와 반지름 r (px) */
export interface GlobeFrame {
  cx: number;
  cy: number;
  r: number;
}

export interface Projected {
  x: number;
  y: number;
  /** 보는 쪽으로의 깊이 −1~1. 0 보다 크면 앞면 */
  z: number;
}

/** 위도는 이 범위 안에서만 기울인다 (극을 정면으로 보면 대륙이 안 읽힌다) [잠정] */
export const VIEW_LAT_MIN = -50;
export const VIEW_LAT_MAX = 65;
export const ZOOM_MIN = 0.85;
export const ZOOM_MAX = 2.4;

/** 앞면으로 치는 깊이 하한: 가장자리에 너무 붙은 표지는 뒷면처럼 다룬다 */
export const FRONT_Z = 0.12;

export function clampView(v: GlobeView): GlobeView {
  return {
    lon: wrapLon(v.lon),
    lat: Math.min(VIEW_LAT_MAX, Math.max(VIEW_LAT_MIN, v.lat)),
    zoom: Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, v.zoom)),
  };
}

/** 경도를 −180~180 으로 */
export function wrapLon(lon: number): number {
  const w = (((lon + 180) % 360) + 360) % 360 - 180;
  return w === -180 ? 180 : w;
}

/** 평면 지도 정규화 좌표(geo.lonLatToMap) → 경위도. RegionView.mapX·mapY 를 지구본에 놓을 때 쓴다 */
export function mapToLonLat(mapX: number, mapY: number): { lon: number; lat: number } {
  return { lon: mapX * 360 - 180, lat: MAP_LAT_TOP - mapY * (MAP_LAT_TOP - MAP_LAT_BOTTOM) };
}

/** 경위도 → 단위 벡터 (x: 경도 0, y: 동경 90, z: 북극) */
export function toVec(lon: number, lat: number): [number, number, number] {
  const c = Math.cos(lat * RAD);
  return [c * Math.cos(lon * RAD), c * Math.sin(lon * RAD), Math.sin(lat * RAD)];
}

/** 보는 방향의 회전 계수 (프레임마다 한 번 계산해 점마다 쓴다) */
export interface ViewBasis {
  sl: number;
  cl: number;
  sp: number;
  cp: number;
}

export function viewBasis(v: GlobeView): ViewBasis {
  return { sl: Math.sin(v.lon * RAD), cl: Math.cos(v.lon * RAD), sp: Math.sin(v.lat * RAD), cp: Math.cos(v.lat * RAD) };
}

/** 단위 벡터 → 화면 (정사영). 뒷면(z ≤ 0)도 좌표는 준다 */
export function projectVec(vx: number, vy: number, vz: number, b: ViewBasis, f: GlobeFrame): Projected {
  const X = vy * b.cl - vx * b.sl;
  const A = vx * b.cl + vy * b.sl;
  const Y = b.cp * vz - b.sp * A;
  const Z = b.sp * vz + b.cp * A;
  return { x: f.cx + X * f.r, y: f.cy - Y * f.r, z: Z };
}

export function project(lon: number, lat: number, v: GlobeView, f: GlobeFrame): Projected {
  const [x, y, z] = toVec(lon, lat);
  return projectVec(x, y, z, viewBasis(v), f);
}

/** 화면 좌표 → 경위도. 지구본 밖이면 null (선택 판정) */
export function unproject(sx: number, sy: number, v: GlobeView, f: GlobeFrame): { lon: number; lat: number } | null {
  const x = (sx - f.cx) / f.r;
  const y = (f.cy - sy) / f.r;
  const rho = Math.hypot(x, y);
  if (rho > 1) return null;
  if (rho < 1e-9) return { lon: wrapLon(v.lon), lat: v.lat };
  const c = Math.asin(rho);
  const sc = Math.sin(c);
  const cc = Math.cos(c);
  const p0 = v.lat * RAD;
  const lat = Math.asin(cc * Math.sin(p0) + (y * sc * Math.cos(p0)) / rho) / RAD;
  const lon = v.lon + Math.atan2(x * sc, rho * Math.cos(p0) * cc - y * Math.sin(p0) * sc) / RAD;
  return { lon: wrapLon(lon), lat };
}

/**
 * 뒷면 표지의 가장자리 표시 자리: 지구본 가운데에서 그 점 쪽으로 반지름 + margin 만큼.
 * 정반대편(방향이 없을 때)은 위쪽. angle 은 화살표 방향(라디안, 화면 기준).
 */
export function edgePoint(p: Projected, f: GlobeFrame, margin: number): { x: number; y: number; angle: number } {
  let dx = p.x - f.cx;
  let dy = p.y - f.cy;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) {
    dx = 0;
    dy = -1;
  } else {
    dx /= d;
    dy /= d;
  }
  return { x: f.cx + dx * (f.r + margin), y: f.cy + dy * (f.r + margin), angle: Math.atan2(dy, dx) };
}

/** 두 점 사이 각거리 (도) */
export function angularDistance(a: { lon: number; lat: number }, b: { lon: number; lat: number }): number {
  const [ax, ay, az] = toVec(a.lon, a.lat);
  const [bx, by, bz] = toVec(b.lon, b.lat);
  return Math.acos(Math.min(1, Math.max(-1, ax * bx + ay * by + az * bz))) / RAD;
}

/** 대권 위의 점 (t = 0 → a, 1 → b). 항로·출격 궤적 */
export function greatCirclePoint(a: { lon: number; lat: number }, b: { lon: number; lat: number }, t: number): { lon: number; lat: number } {
  const va = toVec(a.lon, a.lat);
  const vb = toVec(b.lon, b.lat);
  const dot = Math.min(1, Math.max(-1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]));
  const w = Math.acos(dot);
  let p: number[];
  if (w < 1e-6) p = va;
  else {
    const s = Math.sin(w);
    const k0 = Math.sin((1 - t) * w) / s;
    const k1 = Math.sin(t * w) / s;
    p = [va[0] * k0 + vb[0] * k1, va[1] * k0 + vb[1] * k1, va[2] * k0 + vb[2] * k1];
  }
  return { lon: wrapLon(Math.atan2(p[1], p[0]) / RAD), lat: Math.asin(Math.max(-1, Math.min(1, p[2]))) / RAD };
}

/** 한 점에서 방위각(도, 북 0·동 90)으로 dist 도 간 곳 (비행체 진행 방향) */
export function destination(from: { lon: number; lat: number }, bearingDeg: number, distDeg: number): { lon: number; lat: number } {
  const p1 = from.lat * RAD;
  const l1 = from.lon * RAD;
  const br = bearingDeg * RAD;
  const d = distDeg * RAD;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(br));
  const l2 = l1 + Math.atan2(Math.sin(br) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return { lon: wrapLon(l2 / RAD), lat: p2 / RAD };
}

/** 평면 지도의 화면 방향(라디안, x 오른쪽=동, y 아래=남) → 방위각(도) */
export function headingToBearing(heading: number): number {
  return (Math.atan2(Math.cos(heading), -Math.sin(heading)) / RAD + 360) % 360;
}

/** 두 보기 사이 보간 (경도는 가까운 쪽으로 돈다) */
export function lerpView(a: GlobeView, b: GlobeView, t: number): GlobeView {
  const dl = wrapLon(b.lon - a.lon);
  return { lon: wrapLon(a.lon + dl * t), lat: a.lat + (b.lat - a.lat) * t, zoom: a.zoom + (b.zoom - a.zoom) * t };
}

/** 부드러운 시작·끝 (0~1) */
export function ease(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 4 * c * c * c : 1 - (-2 * c + 2) ** 3 / 2;
}

/** 캠페인 시각 → 태양 바로 아래 경도 (정오 = 경도 0, 1시간에 15도). 계절은 무시한다 */
export function sunLon(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  return wrapLon((12 - h) * 15);
}

/** 밤 정도 0~1 (태양 고도로 판정, 해 질 녘 띠는 부드럽게) */
export function nightness(lon: number, lat: number, hour: number): number {
  const [x, y, z] = toVec(lon, lat);
  const [sx, sy, sz] = toVec(sunLon(hour), 0);
  const d = x * sx + y * sy + z * sz;
  return Math.min(1, Math.max(0, (0.08 - d) / 0.3));
}

/** 끌기(px) → 새 보기. 끌린 쪽으로 땅이 따라온다. 확대하면 같은 거리에 덜 돈다 */
export function dragView(v: GlobeView, dx: number, dy: number, radius: number): GlobeView {
  const k = 57.3 / Math.max(40, radius);
  return clampView({ lon: v.lon - dx * k, lat: v.lat + dy * k, zoom: v.zoom });
}

/**
 * 여러 지점을 한 화면에 담는 보기 (결정 74, 여러 지역이 걸린 사건).
 * 가운데 = 단위 벡터 평균의 방향. 배율 = 가장 먼 지점이 지구본 반지름의 fill 비율 안에 들도록, maxZoom 이하.
 * 90도 넘게 떨어진 지점은 한 면에 담을 수 없어 뒷면에 남는다(가장자리 표시로 알린다).
 */
export function fitView(points: readonly { lon: number; lat: number }[], maxZoom: number, fill = 0.85): GlobeView {
  if (points.length === 0) return clampView({ lon: 0, lat: 20, zoom: 1 });
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const p of points) {
    const [x, y, z] = toVec(p.lon, p.lat);
    sx += x;
    sy += y;
    sz += z;
  }
  const n = Math.hypot(sx, sy, sz);
  // 정반대 지점끼리면 평균이 0 이 된다: 첫 지점을 가운데로
  const center =
    n < 1e-6
      ? { lon: points[0].lon, lat: points[0].lat }
      : { lon: (Math.atan2(sy, sx) * 180) / Math.PI, lat: (Math.asin(Math.max(-1, Math.min(1, sz / n))) * 180) / Math.PI };
  const far = Math.max(...points.map((p) => angularDistance(center, p)));
  const s = Math.sin((Math.min(far, 90) * Math.PI) / 180);
  const zoom = s < 1e-6 ? maxZoom : Math.min(maxZoom, fill / s);
  return clampView({ ...center, zoom });
}
