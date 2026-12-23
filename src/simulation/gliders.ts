// 강하체 (docs/design/03-enemies.md 3.6.4·5.3, 챕터 4) [잠정].
// 땅에서는 잿빛 사수처럼 거리를 두고 쏘다가, interval 초마다 날아올라(riseTime, 피격 불가) 분대 진행 방향의 반대쪽에
// 내려앉는다(landTime 동안 착지 원 예고, 공중이라 군중 밀어내기·피격 무시). 착지하면 원 안에 작은 피해를 주고 stallTime 동안 멈춘다 — 반격 창.
// enemies.ts 는 이 파일의 함수만 부른다. 상승·공중·멈춤 동안에는 여기서만 움직인다. 난수를 쓰지 않는다.
import { armHazard } from './chapterThreats';
import { countNormalAlive, createRangedEnemy, spawnPoint } from './enemies';
import type { Enemy, RunState } from './state';

/** 공중(상승·비행) 중인가: 공간 해시에서 빠져 맞지 않고, 밀리지 않고, 닿아도 피해가 없다 */
export function isAirborne(e: Enemy): boolean {
  return e.glide !== undefined && (e.glide.phase === 'rise' || e.glide.phase === 'air');
}

/** 땅에서 평소처럼(사수 행동) 움직이는가. 강하체가 아니면 언제나 참 */
export function glidesOnGround(e: Enemy): boolean {
  return e.glide === undefined || e.glide.phase === 'ground';
}

/** 강하체를 만든다 (사수 사격을 빌리고 몸·수치를 덮어쓴다) */
export function createGlider(state: RunState, x: number, y: number): Enemy {
  const c = state.balance.glider;
  const e = createRangedEnemy(state, 'spitter', x, y);
  e.role = 'glider';
  e.hp = e.maxHp = c.hp;
  e.speed = c.speed;
  e.contactDamage = c.contactDamage;
  e.xp = c.xp;
  e.radius = c.radius;
  // 첫 강하를 id 로 엇갈린다(같은 박자로 뛰지 않게)
  e.glide = { phase: 'ground', timer: c.interval * (0.6 + (e.id % 5) * 0.1), tx: x, ty: y };
  return e;
}

/** 착지 지점: 분대가 움직이면 진행 방향의 반대쪽, 서 있으면 강하체 반대편. 분대 중심에서 거리는 id 로 정한다 */
function landingPoint(state: RunState, e: Enemy): { x: number; y: number } {
  const c = state.balance.glider;
  const p = state.player;
  let dx = -state.moveX;
  let dy = -state.moveY;
  let d = Math.hypot(dx, dy);
  if (d < 1e-6) {
    dx = p.x - e.x;
    dy = p.y - e.y;
    d = Math.hypot(dx, dy);
  }
  if (d < 1e-6) {
    dx = 1;
    dy = 0;
  }
  const span = c.landMax - c.landMin;
  const dist = c.landMin + ((e.id * 37) % 11) / 10 * span;
  // 같은 자리에 겹쳐 내리지 않게 id 로 ±25° 비튼다
  const tilt = (((e.id * 7) % 5) - 2) * (Math.PI / 14.4);
  const a = Math.atan2(dy, dx) + tilt;
  return { x: p.x + Math.cos(a) * dist, y: p.y + Math.sin(a) * dist };
}

/** 매 틱 이동 전에 부른다: 강하체 보충과 강하 단계 진행 */
export function updateGliders(state: RunState, dt: number): void {
  const plan = state.chapter.gliders;
  const c = state.balance.glider;
  if (plan && !state.sandbox?.spawnPaused && state.time >= plan.from) {
    const every = Math.max(1, Math.round(plan.interval / state.balance.run.fixedDt));
    const since = state.tick - Math.round(plan.from / state.balance.run.fixedDt);
    if (since % every === 0) {
      for (let i = 0; i < plan.count && countNormalAlive(state) < state.balance.spawn.maxActive; i++) {
        const pt = spawnPoint(state);
        createGlider(state, pt.x, pt.y);
      }
    }
  }
  for (const e of state.enemies) {
    const g = e.glide;
    if (!e.alive || !g) continue;
    g.timer -= dt;
    if (g.phase === 'ground') {
      if (g.timer > 0 || (e.fx?.jamLeft ?? 0) > 0) continue; // 기관총 탄막에 눌리면 날아오르지 못한다
      if (Math.hypot(state.player.x - e.x, state.player.y - e.y) > c.jumpRange) {
        g.timer = 0.5; // 너무 멀면 조금 뒤 다시 본다 (그동안 걸어서 다가온다)
        continue;
      }
      g.phase = 'rise';
      g.timer = c.riseTime;
      if (e.ranged) {
        e.ranged.mode = 'move'; // 조준 예고를 끊는다
        e.ranged.timer = 0;
      }
      state.events.push({ type: 'gliderRise', id: e.id, x: e.x, y: e.y });
    } else if (g.phase === 'rise') {
      if (g.timer > 0) continue;
      const pt = landingPoint(state, e);
      g.tx = pt.x;
      g.ty = pt.y;
      g.phase = 'air';
      g.timer = c.landTime;
      armHazard(state, { x: pt.x, y: pt.y, radius: c.landRadius, inner: 0, delayLeft: c.landTime, damage: Math.round(c.landDamage * state.balance.spawn.threatDamageMul), kind: 'landing' });
    } else if (g.phase === 'air') {
      // 남은 시간에 맞춰 곧장 날아간다 (예고 원이 터질 때 닿는다)
      const k = g.timer <= 0 ? 1 : Math.min(1, dt / (g.timer + dt));
      e.x += (g.tx - e.x) * k;
      e.y += (g.ty - e.y) * k;
      if (g.timer > 0) continue;
      e.x = g.tx;
      e.y = g.ty;
      g.phase = 'stall';
      g.timer = c.stallTime;
      if (e.ranged) e.ranged.timer = Math.min(e.ranged.timer, 0); // 멈춘 동안 쏘지 않는다 (ranged.ts 도 건너뛴다)
      state.events.push({ type: 'gliderLanded', id: e.id, x: e.x, y: e.y });
    } else if (g.timer <= 0) {
      g.phase = 'ground';
      g.timer = c.interval;
    }
  }
}
