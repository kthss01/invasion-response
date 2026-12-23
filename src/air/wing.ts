// 편대 동료 조종 (결정 56, 04 문서 4.15): 대형 유지, 명령별 위치, 회피. 발사는 weapons.ts·missiles.ts 가 함께 처리한다.
// 동료는 AIR_WING.react 초마다만 판단을 바꾼다. 화력은 편대장의 60%라 플레이어의 움직임이 승패를 가른다.
import { AIR_WING, WING_ORDER_FX, type WingOrder } from '../content/aircraft';
import { dropFlare, rollCraft } from './craft';
import { updateLeadIdle } from './orders';
import type { AirState, Craft, Escort } from './state';
import { avoidance } from './steer';

/** 편대 명령 변경. 동료가 없으면 무시한다 */
export function setWingOrder(state: AirState, order: WingOrder): boolean {
  if (state.phase !== 'playing' || state.outcome || state.wingOrder === order) return false;
  if (!state.craft.some((c, i) => i > 0 && c.alive)) return false;
  state.wingOrder = order;
  // 새 명령에는 곧바로 반응한다
  for (const c of state.craft) c.think = Math.min(c.think, 0.05);
  state.events.push({ type: 'wingOrder', order });
  return true;
}

/** 호위기 처리: 편대장 둘레(hunt 거리)에서 이 동료와 가장 가까운 작은 비행체 */
function nearestThreat(state: AirState, c: Craft, lead: Craft): Escort | null {
  let best: Escort | null = null;
  const hunt = WING_ORDER_FX[state.wingOrder].hunt;
  let bestD = hunt * 1.25;
  for (const e of state.escorts) {
    if (!e.alive || e.kind === 'mine' || e.guarding) continue;
    if (Math.hypot(e.x - lead.x, e.y - lead.y) > hunt) continue;
    const d = Math.hypot(e.x - c.x, e.y - c.y);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}

/** 이 동료가 있으려는 자리 */
function station(state: AirState, c: Craft, side: number): { x: number; y: number } {
  const lead = state.craft[0];
  const order = state.wingOrder;
  const [wide, back] = AIR_WING.formation[order];
  const f = state.formAngle;
  const fx = Math.cos(f);
  const fy = Math.sin(f);
  // 대형 자리: 편대장 뒤쪽(-전방) + 옆
  let x = lead.x - fx * back - fy * wide * side;
  let y = lead.y - fy * back + fx * wide * side;
  const b = state.boss;
  if (order === 'focus' && b && b.alive && b.dyingLeft < 0) {
    // 모선을 사이에 두고 편대장과 벌려 선다 (사거리 안쪽)
    const hold = Math.min(c.weapon.range * 0.65, 290) + b.radius * 0.5;
    const a = Math.atan2(lead.y - b.y, lead.x - b.x) + side * 0.75;
    x = b.x + Math.cos(a) * hold;
    y = b.y + Math.sin(a) * hold;
  } else if (order === 'guard' && b && b.alive && b.dyingLeft < 0) {
    // 편대장과 모선 사이에 비스듬히 서서 탄막과 미사일을 먼저 받는다
    const a = Math.atan2(b.y - lead.y, b.x - lead.x) + side * AIR_WING.screen.angle;
    x = lead.x + Math.cos(a) * AIR_WING.screen.dist;
    y = lead.y + Math.sin(a) * AIR_WING.screen.dist;
  } else if (order === 'escort') {
    const e = nearestThreat(state, c, lead);
    if (e) {
      // 대형을 떠나 사격 위치까지 나간다
      const hold = Math.min(c.weapon.range * 0.6, 240);
      const a = Math.atan2(c.y - e.y, c.x - e.x);
      x = e.x + Math.cos(a) * hold;
      y = e.y + Math.sin(a) * hold;
    }
  }
  // 편대장에게서 너무 멀어지지 않는다
  const leash = AIR_WING.leash[order];
  const d = Math.hypot(x - lead.x, y - lead.y);
  if (d > leash) {
    x = lead.x + ((x - lead.x) / d) * leash;
    y = lead.y + ((y - lead.y) / d) * leash;
  }
  return { x, y };
}

function decide(state: AirState, c: Craft, side: number): void {
  const to = station(state, c, side);
  const dx = to.x - c.x;
  const dy = to.y - c.y;
  const d = Math.hypot(dx, dy);
  const av = avoidance(state, c);
  // 자리에 가까울수록 살살 움직인다 (떨림 방지)
  const pull = d < 14 ? 0 : Math.min(1, d / 110) * (d > 260 ? 1.6 : 1.1);
  const dodge = WING_ORDER_FX[state.wingOrder].dodge; // 모선 집중은 피격을 무릅쓰고 밀어붙인다
  let x = av.x * dodge + (d > 0 ? (dx / d) * pull : 0);
  let y = av.y * dodge + (d > 0 ? (dy / d) * pull : 0);
  // 서로 겹치지 않게 벌린다
  for (const o of state.craft) {
    if (o === c || !o.alive) continue;
    const ox = c.x - o.x;
    const oy = c.y - o.y;
    const od = Math.hypot(ox, oy);
    if (od < 46 && od > 1e-3) {
      x += (ox / od) * 1.2;
      y += (oy / od) * 1.2;
    }
  }
  const len = Math.hypot(x, y);
  const k = len > 1 ? 1 / len : 1;
  c.moveX = x * k;
  c.moveY = y * k;
  c.wantBoost = d > 340 && c.boost > 0.3;
  if ((av.threat >= 2 || av.missile < 95) && c.rollCharges > 0 && c.dashLeft <= 0) rollCraft(state, c, c.moveX, c.moveY);
  // 모여서 방어: 편대장을 쫓는 미사일이 가까우면 자기 유인탄으로 대신 속인다
  if (state.wingOrder === 'guard') dropFlare(state, c, true, state.craft[0]);
}

export function updateWing(state: AirState, dt: number): void {
  updateLeadIdle(state, dt);
  const lead = state.craft[0];
  // 대형 방향은 편대장 기수를 천천히 따라간다 (편대장이 휙휙 돌아도 동료가 끌려다니지 않게)
  const diff = Math.atan2(Math.sin(lead.heading - state.formAngle), Math.cos(lead.heading - state.formAngle));
  state.formAngle += Math.max(-1.6 * dt, Math.min(1.6 * dt, diff));
  // 살아 있는 동료끼리 자리 순서로 왼쪽·오른쪽을 나눈다
  const wings = state.craft.filter((c, i) => i > 0 && c.alive).sort((a, b) => a.slot - b.slot);
  wings.forEach((c, i) => {
    c.think -= dt;
    if (c.think > 0) return;
    c.think += AIR_WING.react;
    decide(state, c, i === 0 ? -1 : 1);
  });
}
