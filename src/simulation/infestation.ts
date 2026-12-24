// 번식체·숙주 (docs/design/03-enemies.md 3.6.4 D, 개정 3·결정 58, 챕터 4) [잠정].
// 번식체는 시민을 먼저 노리고, 붙잡은 시민은 숙주가 된다. 숙주는 정해진 시간 뒤 터져 번식 유충을 낸다 — 놔두면 늘어난다.
// 쓰러진 대원은 감염되지 않는다(03 결정 항목 3 제안 A). enemies.ts 는 이 파일의 함수만 부른다. 난수를 쓰지 않는다.
import { distSq } from '../core/math';
import { countNormalAlive, createEnemy, enemyTarget } from './enemies';
import { inMist } from './gear';
import type { Civilian } from './objectives';
import type { Enemy, RunState } from './state';

const CIVILIAN_RADIUS = 10; // objectives.ts 와 같은 값

/** 감염할 수 있는 시민 (구조 작전에서 살아 있고 아직 수송기에 타지 않음) */
function livingCivilians(state: RunState): Civilian[] {
  const o = state.objective;
  return o.kind === 'rescue' ? o.civilians.filter((c) => c.state === 'waiting' || c.state === 'following') : [];
}

/** 번식체가 노리는 곳: 반경 seekRadius 안의 가장 가까운 시민, 없으면 가장 가까운 활동 중 대원 */
export function infectorTarget(state: RunState, e: Enemy): { x: number; y: number } {
  if (!state.balance.infestation.enabled) return enemyTarget(state, e);
  const r = state.balance.infestation.seekRadius;
  let best: Civilian | null = null;
  let bestSq = r * r;
  for (const c of livingCivilians(state)) {
    const d = distSq(c.x, c.y, e.x, e.y);
    if (d < bestSq) {
      bestSq = d;
      best = c;
    }
  }
  return best ?? enemyTarget(state, e);
}

/** 숙주를 만든다 (시민 자리에). 일반 적 상한과 별개다 — 시민 한 명이 숙주 하나가 된다 */
export function createHost(state: RunState, x: number, y: number): Enemy {
  const h = state.balance.infestation.host;
  const e = createEnemy(state, 'chaser', x, y);
  e.role = 'host';
  e.hp = e.maxHp = h.hp;
  e.speed = h.speed;
  e.contactDamage = h.contactDamage;
  e.radius = h.radius;
  e.hatchLeft = h.hatchTime;
  return e;
}

/** 매 틱 이동 전에 부른다: 번식체가 닿은 시민을 숙주로 바꾸고, 숙주 부화 시간을 줄여 터뜨린다 */
/** 시민을 붙잡은 뒤 멈춘 번식체인가 (enemies.ts 가 이동을 건너뛴다) */
export function isGrabbing(e: Enemy): boolean {
  return (e.grabLeft ?? 0) > 0;
}

export function updateInfestation(state: RunState, dt: number): void {
  const cfg = state.balance.infestation;
  let civilians: Civilian[] | null = null;
  // 배열 끝에 새 적(숙주·유충)이 붙으므로 시작할 때의 길이까지만 본다
  const n = state.enemies.length;
  for (let i = 0; i < n; i++) {
    const e = state.enemies[i];
    if (!e.alive) continue;
    if (e.role === 'infector' && cfg.enabled) {
      if ((e.grabLeft ?? 0) > 0) {
        e.grabLeft = Math.max(0, e.grabLeft! - dt); // 붙잡은 뒤 멈춤: 움직이지도 감염시키지도 않는다
        continue;
      }
      civilians ??= livingCivilians(state);
      for (const c of civilians) {
        if (c.state === 'dead' || inMist(state, c)) continue; // 번식 억제제 구름 안의 시민은 감염되지 않는다
        const rr = e.radius + CIVILIAN_RADIUS + cfg.infectReach;
        if (distSq(c.x, c.y, e.x, e.y) >= rr * rr) continue;
        c.state = 'dead';
        c.hp = 0;
        const host = createHost(state, c.x, c.y);
        e.grabLeft = cfg.grabTime; // 뭉친 시민을 잇달아 감염시키지 않게 잠깐 멈춘다 (level-design 측정)
        const o = state.objective;
        const alive = o.kind === 'rescue' ? o.civilians.filter((x) => x.state !== 'dead').length : 0;
        state.events.push({ type: 'civilianInfected', id: host.id, x: c.x, y: c.y });
        state.events.push({ type: 'civilianLost', x: c.x, y: c.y, alive });
        break; // 한 틱에 한 명
      }
    } else if (e.role === 'host' && e.hatchLeft !== undefined) {
      if (inMist(state, e)) continue; // 구름 안에서는 부화가 멈춘다
      e.hatchLeft -= dt;
      if (e.hatchLeft > 0) continue;
      hatch(state, e);
    }
  }
}

/** 숙주가 터진다: 숙주는 사라지고(처치로 세지 않는다) 둘레에 유충이 나온다. 일반 적 상한은 지킨다 */
function hatch(state: RunState, host: Enemy): void {
  const h = state.balance.infestation.host;
  host.alive = false;
  host.hatchLeft = 0;
  const room = Math.max(0, state.balance.spawn.maxActive - countNormalAlive(state));
  const k = Math.min(h.larvae, room);
  const r = host.radius + state.balance.enemies[h.larvaKind].radius;
  for (let i = 0; i < k; i++) {
    const a = (host.id * 2.399963 + (i * Math.PI * 2) / h.larvae) % (Math.PI * 2);
    createEnemy(state, h.larvaKind, host.x + Math.cos(a) * r, host.y + Math.sin(a) * r);
  }
  state.events.push({ type: 'hostHatched', id: host.id, x: host.x, y: host.y, larvae: k });
}
