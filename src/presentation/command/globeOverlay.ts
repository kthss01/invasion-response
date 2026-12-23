// 지구본 위 DOM 표지 배치 (결정 74): 지역 이름표·본부·작전 핀·비행체 핀을 매 프레임 투영해 자리를 잡는다.
// - 앞면 표지만 보이고 눌린다. 뒷면 작전·비행체는 지구본 가장자리의 .geo-edge 표시로 알린다(누르면 그쪽으로 돈다).
// - 핀은 이름표·본부·지역 상세 카드를 피해 놓고(pinLayout), 지난 자리를 유지해 돌 때 튀지 않게 한다.
// 크기 읽기(offsetWidth)는 화면을 다시 그린 뒤 한 번만 하고, 프레임마다는 transform 쓰기만 한다(레이아웃 강제 없음).
import { FRONT_Z, edgePoint, projectVec, toVec, viewBasis, type GlobeFrame, type GlobeView, type Projected } from './globe';
import { regionLonLat, type Leader } from './map';
import type { CommandViewModel } from './model';
import { layoutPins, nearestEdgePoint, type PinBox, type Rect } from './pinLayout';

interface Sized {
  node: HTMLElement;
  w: number;
  h: number;
}

/** 다시 그릴 때마다 새로 만드는 배치 준비물 */
export interface OverlayCache {
  W: number;
  H: number;
  labels: (Sized & { region: string })[];
  hq: (Sized & { region: string; dy: number }) | null;
  pins: (Sized & { region: string; key: string })[];
  edges: Map<string, Sized>;
  /** 지역 상세 카드·조작 단추 (고정, 핀이 피한다) */
  fixed: Rect[];
  /** 핀마다 지난번 후보 자리 (다시 그려도 유지) */
  prefer: Map<string, number>;
}

/** 화면을 다시 그린 뒤 한 번: 표지 크기와 카드 자리를 읽는다 */
export function measureOverlay(root: HTMLElement, prefer: Map<string, number>): OverlayCache | null {
  const overlay = root.querySelector<HTMLElement>('.geo-overlay');
  if (!overlay) return null;
  const W = overlay.clientWidth;
  const H = overlay.clientHeight;
  if (W === 0 || H === 0) return null;
  const size = (n: HTMLElement): Sized => ({ node: n, w: n.offsetWidth, h: n.offsetHeight });
  const labels = Array.from(overlay.querySelectorAll<HTMLElement>('.geo-label[data-anchor]')).map((n) => ({ ...size(n), region: n.dataset.anchor! }));
  const hqNode = overlay.querySelector<HTMLElement>('.geo-hq[data-anchor]');
  const hq = hqNode ? { ...size(hqNode), region: hqNode.dataset.anchor!, dy: Number(hqNode.dataset.dy ?? 0) } : null;
  const pins = Array.from(overlay.querySelectorAll<HTMLElement>('.geo-pin[data-anchor]')).map((n) => ({
    ...size(n),
    region: n.dataset.anchor!,
    key: n.dataset.pin ? `pin:${n.dataset.pin}` : `contact:${n.dataset.contact}`,
  }));
  const edges = new Map<string, Sized>();
  overlay.querySelectorAll<HTMLElement>('.geo-edge').forEach((n) => {
    const key = n.dataset.edgePin ? `pin:${n.dataset.edgePin}` : `contact:${n.dataset.edgeContact}`;
    edges.set(key, size(n));
  });
  // 핀이 피할 고정 상자: 지역 상세 카드(왼쪽 아래), 지구본 조작 단추(오른쪽 위)
  const fixed: Rect[] = [];
  const b = overlay.getBoundingClientRect();
  const sx = b.width / W || 1;
  root.querySelectorAll<HTMLElement>('.focus-card.region-box, .globe-ctl, .scan-hud').forEach((n) => {
    const r = n.getBoundingClientRect();
    fixed.push({ x: (r.left - b.left) / sx, y: (r.top - b.top) / sx, w: r.width / sx, h: r.height / sx });
  });
  return { W, H, labels, hq, pins, edges, fixed, prefer };
}

function overlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function show(n: HTMLElement, front: boolean): void {
  if (n.classList.contains('back') === front) n.classList.toggle('back', !front);
}

/** 앞면 가장자리 근처는 흐리게 (깊이 0.12~0.4) */
function fade(z: number): string {
  return z >= 0.4 ? '' : (0.35 + ((z - FRONT_Z) / (0.4 - FRONT_Z)) * 0.65).toFixed(2);
}

/**
 * 한 프레임 배치. 앞면/뒷면 판정, 이름표·본부 자리, 핀 배치(겹침 피하기), 가장자리 표시 자리를 정하고 연결선을 돌려준다.
 */
export function layoutOverlay(
  cache: OverlayCache,
  vm: CommandViewModel,
  view: GlobeView,
  f: GlobeFrame,
  /** 핀 열쇠(contact:<id>)별 기준점: 움직이는 비행체는 지역 대신 지금 자리를 가리킨다 (결정 88) */
  anchors?: ReadonlyMap<string, { lon: number; lat: number }>,
): Leader[] {
  const b = viewBasis(view);
  const at = new Map<string, Projected>();
  for (const r of vm.regions) {
    const ll = regionLonLat(r);
    const [x, y, z] = toVec(ll.lon, ll.lat);
    at.set(r.id, projectVec(x, y, z, b, f));
  }
  const obstacles: Rect[] = [];
  // 이름표: 가운데(깊이 큰) 것부터 놓고, 가장자리에서 눌려 겹치면 위아래로 비킨다
  const front = cache.labels
    .map((l) => ({ l, p: at.get(l.region) }))
    .filter((x): x is { l: (typeof cache.labels)[number]; p: Projected } => {
      const ok = !!x.p && x.p.z > FRONT_Z;
      show(x.l.node, ok);
      return ok;
    })
    .sort((a, b) => b.p.z - a.p.z);
  const placedLabels: Rect[] = [];
  for (const { l, p } of front) {
    let best: Rect = { x: p.x - l.w / 2, y: p.y - l.h / 2, w: l.w, h: l.h };
    for (const k of [0, 1, -1, 2, -2]) {
      const r = { ...best, y: p.y - l.h / 2 + k * (l.h + 2) };
      if (!placedLabels.some((o) => overlap(o, r))) {
        best = r;
        break;
      }
    }
    placedLabels.push(best);
    l.node.style.transform = `translate(${best.x.toFixed(1)}px, ${best.y.toFixed(1)}px)`;
    l.node.style.opacity = fade(p.z);
    obstacles.push(best);
  }
  if (cache.hq) {
    const p = at.get(cache.hq.region);
    const front = !!p && p.z > FRONT_Z;
    show(cache.hq.node, front);
    if (p && front) {
      const x = p.x - cache.hq.w / 2;
      const y = p.y + cache.hq.dy - cache.hq.h / 2;
      cache.hq.node.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      obstacles.push({ x, y, w: cache.hq.w, h: cache.hq.h });
    }
  }
  obstacles.push(...cache.fixed);

  const boxes: PinBox[] = [];
  const frontPins: typeof cache.pins = [];
  const backs: { edge: Sized; angle: number }[] = [];
  for (const pin of cache.pins) {
    const own = anchors?.get(pin.key);
    const p = own ? projectVec(...toVec(own.lon, own.lat), b, f) : at.get(pin.region);
    const front = !!p && p.z > FRONT_Z;
    show(pin.node, front);
    const edge = cache.edges.get(pin.key);
    if (edge) {
      edge.node.classList.toggle('on', !front && !!p);
      if (!front && p) backs.push({ edge, angle: edgePoint(p, f, 0).angle });
    }
    if (!p || !front) continue;
    frontPins.push(pin);
    boxes.push({ id: pin.key, ax: p.x, ay: p.y, w: pin.w, h: pin.h, prefer: cache.prefer.get(pin.key) });
  }
  const placed = layoutPins(boxes, obstacles, cache.W, cache.H);
  const leaders: Leader[] = [];
  placed.forEach((q, i) => {
    const pin = frontPins[i];
    pin.node.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px)`;
    cache.prefer.set(q.id, q.slot);
    if (!q.leader) return;
    const end = nearestEdgePoint(q, boxes[i].ax, boxes[i].ay);
    leaders.push({ ax: boxes[i].ax, ay: boxes[i].ay, bx: end.x, by: end.y });
  });
  // 가장자리 표시는 앞면 이름표·본부·핀을 피한다
  placeEdges(backs, f, cache.W, cache.H, [...obstacles, ...placed]);
  return leaders;
}

/** 뒷면 표시를 지구본 테두리 바깥에 놓는다. 겹치면 테두리를 따라 조금씩 비킨다 (지도 밖이면 안쪽으로 붙인다) */
function placeEdges(backs: { edge: Sized; angle: number }[], f: GlobeFrame, W: number, H: number, avoid: readonly Rect[]): void {
  const taken: Rect[] = [];
  const blocked = (r: Rect): boolean => taken.some((o) => overlap(o, r)) || avoid.some((o) => overlap(o, r));
  const rr = f.r + 16;
  for (const { edge, angle } of backs) {
    const at = (a: number): Rect => {
      const x = Math.min(Math.max(edge.w / 2 + 2, f.cx + Math.cos(a) * rr), W - edge.w / 2 - 2);
      const y = Math.min(Math.max(edge.h / 2 + 2, f.cy + Math.sin(a) * rr), H - edge.h / 2 - 2);
      return { x: x - edge.w / 2, y: y - edge.h / 2, w: edge.w, h: edge.h };
    };
    const step = (edge.w + 4) / rr;
    let best = at(angle);
    for (let k = 1; k <= 16 && blocked(best); k++) {
      const a = angle + (k % 2 === 1 ? 1 : -1) * Math.ceil(k / 2) * step;
      best = at(a);
    }
    taken.push(best);
    edge.node.style.transform = `translate(${best.x.toFixed(1)}px, ${best.y.toFixed(1)}px)`;
    // 화살표는 실제 방향(대상 쪽)을 가리킨다
    edge.node.style.setProperty('--edge-angle', `${angle.toFixed(3)}rad`);
  }
}
