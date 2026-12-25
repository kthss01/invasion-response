// 통제체 (docs/design/03-enemies.md 3.6.4·5.3 6번, 챕터 6) [잠정].
// 땅에서는 잿빛 사수 사격을 빌려 거리를 두고 쏜다. interval 초마다 의지가 가장 낮은 활동 대원을 노려 aimTime 동안 자홍 선으로 예고하고,
// 끝나면 의지 판정(03 2.6: 성공 확률 = clamp(의지 − 세기 + 50, 5, 95)%, 시드 난수)에 따라 failTime / resistTime 초 동안 교란한다.
// 교란된 대원은 조준이 0 으로 취급되고 기동이 moveMul 배다. 예고 중 통제체가 최대 HP × cancelDamage 이상 피해를 받거나,
// 대상이 연막 안이거나 활동 중이 아니게 되면 예고가 취소된다.
// oneAtATime 이면 분대에 한 번에 한 기만 교란한다: 교란된 대원이 있거나, 다른 통제체가 예고 중이거나, 마지막 교란이 풀린 지
// squadRest 초가 안 됐으면 기다린다(여러 기가 번갈아 걸어 분대가 오래 느려지지 않게). 거는 순간 대원 상태에 바로 남으므로 같은 틱의 다른 통제체도 막힌다.
// enemies.ts 는 이 파일의 함수만 부르고, 대원 쪽 효과는 mindAimZero·mindMoveMul 로 읽는다.
import { distSq } from '../core/math';
import { orderGuardsMind } from './commandOrder';
import { activeCommand } from './squad';
import { isStunned } from './crowdControl';
import { countNormalAlive, createRangedEnemy, spawnPoint } from './enemies';
import { gearMindMul } from './gear';
import { mindTimeMul, onMindStruck } from './genes';
import { isPsiHeld } from './psi';
import { resistChance } from './psiWill';
import type { Enemy, RunState, Soldier } from './state';

/** 통제체를 만든다 (사수 사격을 빌리고 몸·수치를 덮어쓴다) */
export function createController(state: RunState, x: number, y: number): Enemy {
  const c = state.balance.controller;
  const e = createRangedEnemy(state, 'spitter', x, y);
  e.role = 'controller';
  e.hp = e.maxHp = c.hp;
  e.speed = c.speed;
  e.contactDamage = c.contactDamage;
  e.xp = c.xp;
  e.radius = c.radius;
  // 첫 교란을 id 로 엇갈린다
  e.mind = { phase: 'idle', timer: c.interval * (0.5 + (e.id % 5) * 0.1), target: -1, hpAtAim: e.hp };
  return e;
}

/** 교란 중인 대원은 조준이 0 으로 취급된다 */
export function mindAimZero(s: Soldier): boolean {
  return (s.mindLeft ?? 0) > 0;
}

/** 교란 중인 대원의 기동 배율 */
export function mindMoveMul(state: RunState, s: Soldier): number {
  return (s.mindLeft ?? 0) > 0 ? state.balance.controller.moveMul : 1;
}

/** 대원이 연막 안인가 (돌파체 고정 해제에도 쓴다) */
export function inSmoke(state: RunState, s: Soldier): boolean {
  for (const z of state.squadFx.smokes) if (z.left > 0 && distSq(z.x, z.y, s.x, s.y) <= z.radius * z.radius) return true;
  return false;
}

/** 의지가 가장 낮은 활동 대원 (03 1.4 lowestWill, 같으면 index 가 작은 대원). 연막 안 대원과 range 밖 대원은 뺀다 */
function lowestWill(state: RunState, e: Enemy): number {
  const rangeSq = state.balance.controller.range ** 2;
  let best = -1;
  for (let i = 0; i < state.squad.length; i++) {
    const s = state.squad[i];
    if (s.state !== 'active' || inSmoke(state, s) || distSq(s.x, s.y, e.x, e.y) > rangeSq) continue;
    if (best < 0 || s.will < state.squad[best].will) best = i;
  }
  return best;
}

/** 한 번에 한 기: 교란이 걸려 있는 대원이 있거나, 분대 쉼 중이거나, 다른 통제체가 예고 중인가 */
function busy(state: RunState, self: Enemy): boolean {
  if ((state.mindRestLeft ?? 0) > 0) return true;
  if (state.squad.some((s) => (s.mindLeft ?? 0) > 0)) return true;
  return state.enemies.some((o) => o !== self && o.alive && o.mind?.phase === 'aim');
}

/** 매 틱 이동 전에 부른다: 통제체 보충, 교란 예고·판정, 대원 교란 시간 */
export function updateControllers(state: RunState, dt: number): void {
  const c = state.balance.controller;
  if ((state.mindRestLeft ?? 0) > 0) state.mindRestLeft = Math.max(0, state.mindRestLeft! - dt);
  for (const s of state.squad) {
    if ((s.mindLeft ?? 0) <= 0) continue;
    s.mindLeft = Math.max(0, s.mindLeft! - dt);
    if (s.mindLeft === 0) state.mindRestLeft = c.squadRest; // 교란이 풀린 순간부터 분대 쉼
  }
  const plan = state.chapter.controllers;
  if (plan && !state.sandbox?.spawnPaused && state.time >= plan.from) {
    const every = Math.max(1, Math.round(plan.interval / state.balance.run.fixedDt));
    const since = state.tick - Math.round(plan.from / state.balance.run.fixedDt);
    if (since % every === 0) {
      for (let i = 0; i < plan.count && countNormalAlive(state) < state.balance.spawn.maxActive; i++) {
        const pt = spawnPoint(state);
        createController(state, pt.x, pt.y);
        state.spawnBudget -= plan.replaces; // 기존 적을 대신한다: 다음 일반 생성 몇 기를 건너뛴다 (전체 난이도 유지)
      }
    }
  }
  for (const e of state.enemies) {
    const m = e.mind;
    if (!e.alive || !m || isPsiHeld(e) || (m.phase === 'idle' && isStunned(e))) continue; // 멈춘 동안에는 새 교란을 시작하지 않는다. 예고 중이던 교란은 멈출 때 끊긴다 (psi.ts interrupt)
    m.timer -= dt;
    if (m.phase === 'idle') {
      if (m.timer > 0) continue;
      if (c.oneAtATime && busy(state, e)) {
        m.timer = 0.5; // 다른 교란이 끝나기를 기다린다
        continue;
      }
      const t = lowestWill(state, e);
      if (t < 0) {
        m.timer = 0.5; // 노릴 대원이 없으면 조금 뒤 다시 본다
        continue;
      }
      m.phase = 'aim';
      m.timer = c.aimTime;
      m.target = t;
      m.hpAtAim = e.hp;
      state.events.push({ type: 'mindAim', id: e.id, x: e.x, y: e.y, target: t });
      continue;
    }
    // 예고 중: 취소 판정
    const s = state.squad[m.target];
    let reason: 'damage' | 'smoke' | 'target' | null = null;
    if (!s || s.state !== 'active') reason = 'target';
    else if (m.hpAtAim - e.hp >= e.maxHp * c.cancelDamage) reason = 'damage';
    else if (inSmoke(state, s)) reason = 'smoke';
    if (reason) {
      m.phase = 'idle';
      m.timer = c.interval;
      m.target = -1;
      state.events.push({ type: 'mindCancelled', id: e.id, reason });
      continue;
    }
    if (m.timer > 0) continue;
    // 의지 판정 (03 2.6, 시드 난수)
    const will = s!.will + (activeCommand(state)?.will ?? 0);
    const steady = (s!.steadyLeft ?? 0) > 0 || orderGuardsMind(state); // 감응병의 용기의 파동, 감응 장교의 정신 연결: 교란되지 않는다
    const resisted = state.rng.next() < resistChance(will, c.strength) || steady;
    const duration = steady ? 0 : (resisted ? c.resistTime : c.failTime) * mindTimeMul(s!) * gearMindMul(state, s!);
    s!.mindLeft = Math.max(s!.mindLeft ?? 0, duration);
    state.events.push({ type: 'mindStruck', id: e.id, target: m.target, duration, resisted });
    m.phase = 'idle';
    m.timer = c.interval;
    m.target = -1;
    if (duration > 0) onMindStruck(state, s!, e); // 신경 반격 (09 5절)
  }
}
