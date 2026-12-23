// 모선 부위(포탑·출격구)의 위치와 상태 조회 (결정 56, 04 문서 4.14.5). 렌더러도 같은 함수를 쓴다.
import type { AirState, Boss } from './state';

const TAU = Math.PI * 2;

/** 출격구 위치 (선체 둘레) */
export function hangarPos(b: Boss, i: number): { x: number; y: number; angle: number } {
  const angle = Math.PI / 2 + (i / Math.max(1, b.hangars)) * TAU;
  return { x: b.x + Math.cos(angle) * b.radius * 0.78, y: b.y + Math.sin(angle) * b.radius * 0.62, angle };
}

/** 포탑 위치 (출격구 사이) */
export function turretPos(b: Boss, i: number, count: number): { x: number; y: number } {
  const angle = -Math.PI / 2 + ((i + 0.5) / Math.max(1, count)) * TAU;
  return { x: b.x + Math.cos(angle) * b.radius * 0.6, y: b.y + Math.sin(angle) * b.radius * 0.45 };
}

/** 부위 번호(boss.parts 의 순서) → 위치 */
export function partPos(state: AirState, b: Boss, index: number): { x: number; y: number } {
  const p = b.parts[index];
  return p.kind === 'turret' ? turretPos(b, p.index, state.ufo.turrets.count) : hangarPos(b, p.index);
}

/** 살아 있는 출격구 번호 목록 */
export function liveHangars(b: Boss): number[] {
  return b.parts.filter((p) => p.kind === 'hangar' && p.alive).map((p) => p.index);
}

export function turretAlive(b: Boss, i: number): boolean {
  return b.parts.some((p) => p.kind === 'turret' && p.index === i && p.alive);
}

/** 부술 수 있는 부위인가. 마지막 출격구 하나는 끝까지 남는다 */
export function partTargetable(b: Boss, index: number): boolean {
  const p = b.parts[index];
  if (!p || !p.alive) return false;
  return p.kind === 'turret' || liveHangars(b).length > 1;
}

/** 착탄점에서 가장 가까운 부술 수 있는 부위 (선체 반지름의 0.6배 안). 없으면 -1 */
export function nearestPart(state: AirState, b: Boss, x: number, y: number): number {
  let best = -1;
  let bestD = b.radius * 0.6;
  for (let i = 0; i < b.parts.length; i++) {
    if (!b.parts[i].alive) continue;
    const pos = partPos(state, b, i);
    const d = Math.hypot(pos.x - x, pos.y - y);
    if (d < bestD && partTargetable(b, i)) {
      bestD = d;
      best = i;
    }
  }
  return best;
}
