// 화면 가장자리 화살표의 자리 정하기 (결정 66). 좌표는 모두 CSS 픽셀이며 DOM·캔버스를 모르는 순수 함수다.
// 규칙: 목표가 눈에 보이면 화살표를 두지 않는다. "보인다"는 화면 안이고, HUD 뒤가 아니고, 야간 시야 안이라는 뜻이다.
// 화살표는 분대에서 목표로 가는 선 위에 놓고, HUD 나 먼저 놓은 화살표와 겹치면 그 선을 따라 분대 쪽으로 당긴다.
import type { MapMarker } from './markers';
import { nearestTarget } from './markers';

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** 전장이 그려지는 화면 영역. (cx, cy) = 분대 중심의 화면 자리, scale = 월드 단위당 픽셀 */
export interface GuideView {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
  scale: number;
  /** 야간 시야 반경(월드). 없으면 다 보인다 */
  visibility?: number;
}

export type GuideSize = 'main' | 'mid' | 'small';

export interface PlacedGuide {
  marker: MapMarker;
  size: GuideSize;
  /** 비슷한 방향에 겹친 같은 종류의 수 (자신 포함) */
  count: number;
  x: number;
  y: number;
  angle: number;
  /** 분대 중심에서 목표까지 월드 거리 (벽에 가렸으면 길의 길이) */
  distance: number;
}

/** 화살표 묶음이 차지하는 상자 (중심 기준 가로·세로). 글자까지 들어가는 크기 */
export const GUIDE_BOX: Record<GuideSize, { w: number; h: number }> = {
  main: { w: 116, h: 80 },
  mid: { w: 100, h: 66 },
  small: { w: 38, h: 38 },
};
const EDGE = 8; // 화면 끝과의 간격
const STEP = 4; // 선을 따라 당기는 간격
const MIN_DIST = 76; // 분대를 가리지 않는 가장 가까운 자리
const MERGE_ANGLE = 0.22; // 이보다 가까운 방향의 같은 종류는 하나로 묶는다 (약 13도)
const TARGET_GAP = 26; // 화면 안에서 가려진 목표를 가리킬 때 목표와의 간격
/** 어둠이 짙어지는 지점: 시야 반경의 이 비율 밖은 보이지 않는 것으로 친다 (chapterThreatsView drawNight) */
const NIGHT_CLEAR = 0.85;

function overlaps(a: Rect, b: Rect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function boxAt(x: number, y: number, size: GuideSize): Rect {
  const { w, h } = GUIDE_BOX[size];
  return { left: x - w / 2, right: x + w / 2, top: y - h / 2, bottom: y + h / 2 };
}

/**
 * 실내 맵: 목표가 벽에 가렸을 때 가는 길에서 지금 보이는 가장 먼 지점과 길의 길이. 곧장 갈 수 있으면 null.
 * 화살표는 벽 너머가 아니라 이 지점을 가리킨다 (interiorView.ts routeAhead)
 */
export type RouteOf = (m: MapMarker) => { x: number; y: number; length: number } | null;

/** 목표가 지금 화면에서 눈에 보이는가 */
export function markerVisible(m: { x: number; y: number }, px: number, py: number, view: GuideView, hud: readonly Rect[]): boolean {
  const dx = m.x - px;
  const dy = m.y - py;
  if (view.visibility !== undefined && Math.hypot(dx, dy) > view.visibility * NIGHT_CLEAR) return false;
  const pad = 14;
  if (Math.abs(dx) * view.scale > view.halfW - pad || Math.abs(dy) * view.scale > view.halfH - pad) return false;
  const x = view.cx + dx * view.scale;
  const y = view.cy + dy * view.scale;
  return !hud.some((r) => x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad);
}

function angleGap(a: number, b: number): number {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return Math.min(d, Math.PI * 2 - d);
}

/**
 * 화살표 자리. 순서: 지금 갈 곳(큰 것) → 쓰러진 대원·보스(중간) → 나머지 목표(작은 것, 가까운 순).
 * 큰 것과 중간 것은 자리가 없어도 HUD 만 피해서 놓고, 작은 것은 자리가 없으면 뺀다(미니맵에는 있다)
 */
export function placeGuides(markers: readonly MapMarker[], px: number, py: number, view: GuideView, hud: readonly Rect[], routeOf?: RouteOf): PlacedGuide[] {
  const main = nearestTarget(markers, px, py);
  const list: { marker: MapMarker; size: GuideSize; angle: number; distance: number; reach: number; count: number }[] = [];
  for (const m of markers) {
    if (m.guide === 'none') continue;
    const turn = routeOf?.(m) ?? null;
    if (!turn && markerVisible(m, px, py, view, hud)) continue;
    const to = turn ?? m;
    const reach = Math.hypot(to.x - px, to.y - py);
    const size: GuideSize = m === main ? 'main' : m.kind === 'downed' || m.kind === 'boss' || m.kind === 'gel' ? 'mid' : 'small';
    list.push({ marker: m, size, angle: Math.atan2(to.y - py, to.x - px), distance: turn?.length ?? reach, reach, count: 1 });
  }
  const order: Record<GuideSize, number> = { main: 0, mid: 1, small: 2 };
  list.sort((a, b) => order[a.size] - order[b.size] || a.distance - b.distance);
  const groups: typeof list = [];
  for (const g of list) {
    const same = groups.find((k) => k.marker.kind === g.marker.kind && angleGap(k.angle, g.angle) < MERGE_ANGLE);
    if (same) same.count += 1;
    else groups.push(g);
  }

  const placed: PlacedGuide[] = [];
  const taken: Rect[] = [];
  for (const g of groups) {
    const { w, h } = GUIDE_BOX[g.size];
    const cos = Math.cos(g.angle);
    const sin = Math.sin(g.angle);
    const edge = Math.min((view.halfW - w / 2 - EDGE) / Math.max(1e-6, Math.abs(cos)), (view.halfH - h / 2 - EDGE) / Math.max(1e-6, Math.abs(sin)));
    // 화면 안에서 가려진 목표는 지나쳐 가리키지 않는다
    const start = Math.max(MIN_DIST, Math.min(edge, g.reach * view.scale - TARGET_GAP));
    const find = (blocked: readonly Rect[]): number | null => {
      for (let t = start; t >= MIN_DIST; t -= STEP) {
        const b = boxAt(view.cx + cos * t, view.cy + sin * t, g.size);
        if (!blocked.some((r) => overlaps(b, r))) return t;
      }
      return null;
    };
    const t = find([...hud, ...taken]) ?? (g.size === 'small' ? null : (find(hud) ?? MIN_DIST));
    if (t === null) continue;
    const x = view.cx + cos * t;
    const y = view.cy + sin * t;
    taken.push(boxAt(x, y, g.size));
    placed.push({ marker: g.marker, size: g.size, count: g.count, x, y, angle: g.angle, distance: g.distance });
  }
  return placed;
}
