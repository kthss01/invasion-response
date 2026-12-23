// 지도 작전 핀 배치 (결정 49): 핀이 서로·지역 이름표를 가리지 않고, 지도 밖(북쪽 끝 등)으로 잘리지 않게 자리를 고른다.
// 픽셀 좌표의 결정적 탐욕 배치다(같은 입력 → 같은 배치). DOM 을 쓰지 않아 테스트할 수 있다.
// 핀은 지역 기준점 근처 후보 자리 중 겹침이 가장 적은 곳에 놓고, 기준점에서 멀어지면 화면이 연결선을 긋는다.

export interface Rect {
  /** 왼쪽 위 */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PinBox {
  id: string;
  /** 지역 기준점 (픽셀) */
  ax: number;
  ay: number;
  w: number;
  h: number;
  /**
   * 지난번에 고른 후보 자리 번호 (결정 74, 선택). 지구본이 도는 동안 매 프레임 다시 배치하므로,
   * 그 자리가 아직 비어 있으면 그대로 써서 핀이 후보 사이를 오가며 튀지 않게 한다.
   */
  prefer?: number;
}

export interface PlacedPin extends Rect {
  id: string;
  /** 기준점에서 떨어져 연결선이 필요한가 */
  leader: boolean;
  /** 고른 후보 자리 번호 (다음 배치의 prefer 로 돌려준다). −1 = 후보 밖 기본 자리 */
  slot: number;
}

/** 후보 자리: 기준점에서 핀 가운데까지 거리(px)와 방향. 위쪽을 먼저 본다 [잠정] */
const RINGS = [26, 48, 74, 104, 138];
const DIRS: readonly (readonly [number, number])[] = [
  [0, -1],
  [0.8, -0.6],
  [-0.8, -0.6],
  [1, 0],
  [-1, 0],
  [0.8, 0.6],
  [-0.8, 0.6],
  [0, 1],
];
/** 지도 가장자리 여백 */
const EDGE = 3;
/** 핀끼리 최소 간격 */
const GAP = 3;

function overlap(a: Rect, b: Rect, pad = 0): number {
  const w = Math.min(a.x + a.w + pad, b.x + b.w + pad) - Math.max(a.x - pad, b.x - pad);
  const h = Math.min(a.y + a.h + pad, b.y + b.h + pad) - Math.max(a.y - pad, b.y - pad);
  return w > 0 && h > 0 ? w * h : 0;
}

/** 상자를 지도 안으로 밀어 넣는다 (북쪽 끝 핀이 잘리지 않게) */
function clampInto(r: Rect, bw: number, bh: number): Rect {
  const x = Math.min(Math.max(EDGE, r.x), Math.max(EDGE, bw - r.w - EDGE));
  const y = Math.min(Math.max(EDGE, r.y), Math.max(EDGE, bh - r.h - EDGE));
  return { x, y, w: r.w, h: r.h };
}

/**
 * 핀 자리 고르기. pins 는 중요한 순서(스토리 → 급한 것)로 준다: 앞의 핀이 좋은 자리를 먼저 갖는다.
 * obstacles 는 지역 이름표·본부 표지처럼 가리면 안 되는 상자다.
 */
export function layoutPins(pins: readonly PinBox[], obstacles: readonly Rect[], bw: number, bh: number): PlacedPin[] {
  const placed: PlacedPin[] = [];
  const SLOTS = RINGS.length * DIRS.length;
  for (const p of pins) {
    /** 후보 자리 slot 의 상자와 겹침 점수 */
    const candidate = (slot: number): { box: Rect; score: number } => {
      const ri = Math.floor(slot / DIRS.length);
      const [dx, dy] = DIRS[slot % DIRS.length];
      const r = RINGS[ri] + Math.max(p.w, p.h) * 0.25;
      const cx = p.ax + dx * (r + p.w * 0.5 * Math.abs(dx) * 0.6);
      const cy = p.ay + dy * r * 0.85;
      const box = clampInto({ x: cx - p.w / 2, y: cy - p.h / 2, w: p.w, h: p.h }, bw, bh);
      let score = 0;
      for (const q of placed) score += overlap(box, q, GAP) * 4;
      for (const o of obstacles) score += overlap(box, o);
      // 자기 기준점을 덮지 않게 (기준점은 지역 이름표 자리)
      if (p.ax > box.x - 2 && p.ax < box.x + box.w + 2 && p.ay > box.y - 2 && p.ay < box.y + box.h + 2) score += 40;
      return { box, score };
    };
    let best: Rect | null = null;
    let bestSlot = -1;
    let bestScore = Infinity;
    // 지난 자리가 아직 비어 있으면 그대로 (지구본이 도는 동안 튀지 않게)
    if (p.prefer !== undefined && p.prefer >= 0 && p.prefer < SLOTS) {
      const c = candidate(p.prefer);
      if (c.score === 0) {
        best = c.box;
        bestSlot = p.prefer;
        bestScore = 0;
      }
    }
    for (let slot = 0; slot < SLOTS && bestScore > 0; slot++) {
      const c = candidate(slot);
      // 같은 겹침이면 가까운 자리 (거리 점수는 겹침 1px² 보다 훨씬 작다)
      const tie = slot * 0.001;
      if (c.score + tie < bestScore) {
        bestScore = c.score + tie;
        best = c.box;
        bestSlot = slot;
      }
      if (c.score === 0) break;
    }
    const b = best ?? clampInto({ x: p.ax - p.w / 2, y: p.ay - p.h - 8, w: p.w, h: p.h }, bw, bh);
    const near = Math.hypot(b.x + b.w / 2 - p.ax, b.y + b.h / 2 - p.ay);
    placed.push({ id: p.id, ...b, leader: near > Math.max(p.w, p.h) * 0.5 + 18, slot: best ? bestSlot : -1 });
  }
  return placed;
}

/** 상자 가장자리에서 기준점에 가장 가까운 점 (연결선 끝) */
export function nearestEdgePoint(r: Rect, x: number, y: number): { x: number; y: number } {
  return { x: Math.min(Math.max(x, r.x), r.x + r.w), y: Math.min(Math.max(y, r.y), r.y + r.h) };
}
