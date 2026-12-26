// 추락 현장의 부서진 선체 (19 문서 12절, 결정 120): 야외에서 몸을 막는 단 하나의 큰 덩어리.
// 선체는 타원 하나다. 오목한 곳이 없어 길 찾기 없이도 가장자리를 따라 미끄러져 돌아가고 끼지 않는다.
// 적 탄은 엄폐물(cover.ts)이 막고, 아군 탄은 낮은 엄폐물 규칙 그대로 지나간다. 선체가 없는 작전은 바로 돌아간다.
import type { RunState } from './state';

/** 가장자리에 얼마나 정면으로 부딪혔을 때 옆으로 비켜 가게 하는가 */
const HEAD_ON = 0.25;

/**
 * 선체에 겹친 원을 가장자리로 빼고, (tx, ty) 쪽으로 slide 만큼 미끄러뜨린다. 막혔으면 true.
 * side 는 똑바로 마주쳤을 때 도는 방향 (적은 id 홀짝으로 갈려 양쪽으로 돌아온다)
 */
export function blockByWreck(state: RunState, o: { x: number; y: number }, r: number, tx: number, ty: number, slide: number, side = 0): boolean {
  const w = state.wreck;
  if (!w || w.a === 0) return false;
  const c = Math.cos(w.heading);
  const n = Math.sin(w.heading);
  const dx = o.x - w.x;
  const dy = o.y - w.y;
  const A = w.a + r;
  const B = w.b + r;
  if (dx * dx + dy * dy >= Math.max(A, B) ** 2) return false;
  let u = dx * c + dy * n;
  let v = dy * c - dx * n;
  const q = (u / A) ** 2 + (v / B) ** 2;
  if (q >= 1) return false;
  if (q < 1e-6) u = -A;
  else {
    const k = 1 / Math.sqrt(q);
    u *= k;
    v *= k;
  }
  if (slide > 0) {
    const gx = tx - w.x;
    const gy = ty - w.y;
    const du = gx * c + gy * n - u;
    const dv = gy * c - gx * n - v;
    const d = Math.hypot(du, dv);
    // 가장자리의 바깥 방향과 접선
    const nl = Math.hypot(u / (A * A), v / (B * B));
    const nu = u / (A * A) / nl;
    const nv = v / (B * B) / nl;
    if (d > 1e-6 && (du * nu + dv * nv) / d < -HEAD_ON) {
      const t = (dv * nu - du * nv) / d;
      const dir = Math.abs(t) < 0.02 ? (side & 1 ? 1 : -1) : Math.sign(t);
      const go = dir * slide * (1 - Math.abs(t));
      u -= nv * go;
      v += nu * go;
      const k = 1 / Math.hypot(u / A, v / B);
      u *= k;
      v *= k;
    }
  }
  o.x = w.x + u * c - v * n;
  o.y = w.y + u * n + v * c;
  return true;
}
