// 공생 겔 통 (강화 병사 09 3절) [잠정]: 정해진 시각에 나타나고, 곁에 잠깐 머물면 확보되고, 시간이 다 되면 스스로 부서진다.
// 확보분은 전리품(loot.secured)에 더하므로 회수 규칙이 같다: 철수하면 확보분만, 전멸하면 잃는다. 부서진 통과 확보하지 못한 통은 남지 않는다.
// 자리는 전용 난수로 정해 적 생성·조준·전리품 난수열을 건드리지 않는다. RunLaunch.gelCans 가 없으면 상태도 만들지 않는다.
import { GEL_CANS, GEL_HOLD_RADIUS, type GelCanDef } from '../content/gel';
import { Rng } from '../core/rng';
import { createHoldPoint, tickHold, type HoldPoint } from './holdPoint';
import { nearestActiveSoldier } from './squad';
import type { RunState } from './state';

export interface GelCan extends HoldPoint {
  amount: number;
  /** 부서지기까지 남은 틱 */
  left: number;
  /** done = 확보, broken = 시간이 다 되어 부서짐 */
  broken: boolean;
}

export interface GelRun {
  rng: Rng;
  /** 다음에 나타날 통 (GEL_CANS 순서) */
  next: number;
  cans: GelCan[];
  /** 앞선 통의 방향. 다음 통은 다른 쪽에 놓는다 */
  angle: number;
}

const GEL_SEED_SALT = 0x3c6ef372;

export function createGelRun(seed: number): GelRun {
  const rng = new Rng((seed ^ GEL_SEED_SALT) >>> 0);
  return { rng, next: 0, cans: [], angle: rng.range(0, Math.PI * 2) };
}

/** 확보도 파손도 되지 않은 통인가 */
export function gelWaiting(c: GelCan): boolean {
  return !c.done && !c.broken;
}

/** 건물·담과 겹치지 않는 자리. 여덟 번 안에 못 찾으면 마지막 자리를 쓴다 */
function pickSpot(state: RunState, g: GelRun, d: GelCanDef): { x: number; y: number } {
  const p = state.player;
  let spot = { x: p.x, y: p.y };
  for (let i = 0; i < 8; i++) {
    const a = g.angle + g.rng.range(-0.6, 0.6);
    const r = g.rng.range(d.distMin, d.distMax);
    spot = { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r };
    const m = 40;
    const solids = state.cover?.scene.obstacles(spot.x - m, spot.y - m, spot.x + m, spot.y + m) ?? [];
    if (!solids.some((s) => s.kind === 'building' || s.kind === 'wall')) break;
  }
  g.angle += (Math.PI * 2) / 3 + g.rng.range(0, (Math.PI * 2) / 3);
  return spot;
}

export function updateGel(state: RunState): void {
  const g = state.gel;
  if (!g) return;
  const dt = state.balance.run.fixedDt;
  const ticks = (sec: number): number => Math.round(sec / dt);
  const cans = Math.min(state.launch.gelCans ?? 0, GEL_CANS.length);
  // 후송 지점이 열린 뒤에는 새 통을 내지 않는다 (떠날 때 붙잡지 않게)
  while (g.next < cans && !state.extraction && state.tick >= ticks(GEL_CANS[g.next].at)) {
    const d = GEL_CANS[g.next];
    g.next += 1;
    const { x, y } = pickSpot(state, g, d);
    g.cans.push({ ...createHoldPoint(x, y, ticks(d.hold)), amount: d.amount, left: ticks(d.life), broken: false });
    state.events.push({ type: 'gelAppeared', x, y, amount: d.amount });
    const text = g.next === 1 ? '본부: 공생 겔 통이 근처에 있다. 곧 부서지니 원하면 서둘러라.' : '본부: 겔 통이 하나 더 잡혔다. 멀지만 양이 많다.';
    state.radio.log.push({ tick: state.tick, text });
    state.events.push({ type: 'radio', text });
  }
  for (const c of g.cans) {
    if (!gelWaiting(c)) continue;
    if (tickHold(state, c, GEL_HOLD_RADIUS)) {
      const index = nearestActiveSoldier(state, c.x, c.y)?.index ?? 0;
      state.loot.secured.gel = (state.loot.secured.gel ?? 0) + c.amount;
      state.events.push({ type: 'lootPicked', item: 'gel', amount: c.amount, x: c.x, y: c.y, index }, { type: 'gelSecured', x: c.x, y: c.y, amount: c.amount });
      continue;
    }
    c.left -= 1;
    if (c.left > 0) continue;
    c.broken = true;
    state.events.push({ type: 'gelBroken', x: c.x, y: c.y });
  }
}
