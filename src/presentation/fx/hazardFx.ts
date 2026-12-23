// 예고 구역(챕터 5~7 보스의 포격·정신 파동)과 거점 구조물 파괴 연출.
// 바닥 채움은 chapterThreatsView 가 그리고, 여기서는 적·폭발에 가려지지 않도록 경계선만 맨 위에 다시 그린다.
import { COLORS } from '../../content/content';
import type { Hazard, RunState } from '../../simulation/state';
import { blast } from './blastFx';
import type { FxKit } from './kit';

/** 정신 파동 색 (보라 = 정신 능력, docs/design/10-art-direction.md) */
const PSI = '201, 139, 255';

/** 구역 피해가 터지는 순간 */
export function hazardBlast(kit: FxKit, x: number, y: number, radius: number, kind: Hazard['kind']): void {
  if (kind === 'artillery') {
    blast(kit, x, y, radius);
    return;
  }
  if (!kit.visible(x, y, radius)) return;
  // 정신 파동: 불과 그을음 없이 고리만 판정 반경까지 퍼진다
  kit.ring(x, y, radius, 0.36, PSI, 9);
  kit.later(0.07, () => kit.ring(x, y, radius * 0.75, 0.32, '240, 225, 255', 4));
  kit.burst(x, y, { n: 14, colors: ['#c98bff', '#f0e1ff'], speed: [120, 300], life: [0.25, 0.5], size: [4, 2], important: true });
}

/** 구조물 파괴: 큰 폭발 뒤 옆에서 한 번 더 터진다 */
export function structureBlast(kit: FxKit, x: number, y: number): void {
  blast(kit, x, y, 95);
  kit.later(0.16, () => blast(kit, x + 26, y - 18, 55));
  kit.shake = Math.max(kit.shake, 0.16);
}

/** 예고 구역 경계선. 모든 이펙트를 그린 뒤 부른다 (강도 설정과 무관) */
export function drawHazardEdges(ctx: CanvasRenderingContext2D, state: RunState): void {
  if (state.hazards.length === 0) return;
  ctx.save();
  for (const h of state.hazards) {
    const k = 1 - Math.max(0, h.delayLeft) / Math.max(1e-6, h.delayMax);
    ctx.beginPath();
    ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
    if (h.inner > 0) {
      ctx.moveTo(h.x + h.inner, h.y);
      ctx.arc(h.x, h.y, h.inner, 0, Math.PI * 2);
    }
    // 검은 테 + 예고색: 밝은 폭발 위에서도 어두운 바닥 위에서도 보인다
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = COLORS.telegraph;
    ctx.lineWidth = 3;
    ctx.stroke();
    // 터질 때까지 남은 시간: 위에서 시계 방향으로 차오르는 흰 호
    ctx.beginPath();
    ctx.arc(h.x, h.y, Math.max(1, h.radius - 5), -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  }
  ctx.restore();
}
