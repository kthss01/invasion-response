// 장비로 무리를 다루는 효과 (결정 94, 분대 설계 12.4): 폭발 밀어내기, 섬광탄의 실명, 연막 안에서 길을 잃는 무리.
// 상태는 Enemy.fx 에 두고 남은 시간은 abilities.ts tickTimers 가 줄인다. 난수를 쓰지 않는다.
// 무거운 적은 덜 밀리고 덜 멈춘다. 보스와 고정된 개체는 밀리지 않는다.
import { distSq } from '../core/math';
import { enemyFx } from './abilities';
import { isAirborne } from './gliders';
import { interrupt } from './psi';
import type { Enemy, RunState, SmokeZone } from './state';
import { sees, shove } from './walls';

const scratch: Enemy[] = [];

/** 밀리는 정도 0~1. 0 이면 전혀 밀리지 않는다 */
export function pushWeight(state: RunState, e: Enemy): number {
  const w = state.balance.items.pushWeight;
  if (e.kind === 'boss' || e.fixed || e.suppressed || isAirborne(e)) return 0;
  if (e.breach || e.commander || e.captureHp > 0) return w.huge;
  const base = e.kind === 'brute' ? w.brute : e.rival ? w.rival : 1;
  return e.variant === 'elite' ? base * w.elite : base;
}

/** 지금 밀려나는 중인가. 이 동안 걷지도, 닿아서 해치지도 않는다 */
export function isShoved(e: Enemy): boolean {
  return (e.fx?.pushLeft ?? 0) > 0;
}

/** 스킬이나 장비에 멈춰 서 있는가. 공격 준비도 하지 못한다 */
export function isStunned(e: Enemy): boolean {
  return (e.fx?.stunLeft ?? 0) > 0;
}

/** 주재체가 흰빛 막을 두르고 있는가. 모든 피해가 듣지 않는다 (chapterThreats.ts chapterDamageMul) */
export function isWarded(e: Enemy): boolean {
  return (e.ai?.wardLeft ?? 0) > 0;
}

/** 섬광에 눈이 멀어 멈춘 적인가. 닿아도 해치지 않는다 */
export function isBlinded(e: Enemy): boolean {
  return (e.fx?.blindLeft ?? 0) > 0;
}

/** 새 스킬(18 문서)에 멈췄다 풀린 적이 다시 멈추지 않는 시간(초) */
export const STUN_REST = 1.5;

/**
 * 적을 잠깐 멈춘다: 분대 고유 스킬, 지휘 명령, 기갑·감응의 새 효과가 쓴다 (18 문서 0절).
 * 풀린 뒤 STUN_REST 초 동안은 다시 걸리지 않아, 여러 스킬로 무리를 계속 묶어 둘 수 없다. 전부터 있던 멈춤(경직탄·섬광·충격파)은 이 제한을 받지 않는다.
 * 무거운 적은 덜 멈추고, 보스와 고정된 개체와 공중의 강하체는 멈추지 않는다. harmless 면 멈춘 동안 닿아도 해치지 않는다. 멈췄으면 true
 */
export function stunEnemy(state: RunState, e: Enemy, sec: number, harmless = false): boolean {
  const weight = pushWeight(state, e);
  if (sec <= 0 || !e.alive || weight <= 0) return false;
  const fx = enemyFx(e);
  if ((fx.stunRest ?? 0) > 0) return false;
  const stop = sec * (weight < 1 ? state.balance.items.flashHeavyMul : 1);
  fx.stunLeft = Math.max(fx.stunLeft ?? 0, stop);
  fx.jamLeft = Math.max(fx.jamLeft ?? 0, stop);
  if (harmless) fx.blindLeft = Math.max(fx.blindLeft ?? 0, stop);
  fx.stunRest = stop + STUN_REST;
  interrupt(state, e);
  return true;
}

/** 연막 때문에 분대를 놓쳤는가 */
export function isLost(e: Enemy): boolean {
  return (e.fx?.lostLeft ?? 0) > 0;
}

/** 섬광 뒤, 연막 속, 억제제 구름 속의 느려짐 (다른 감속과 겹치지 않고 강한 쪽을 쓴다) */
export function controlSpeedMul(state: RunState, e: Enemy): number {
  const fx = e.fx;
  if (!fx) return 1;
  const it = state.balance.items;
  const daze = (fx.dazeLeft ?? 0) > 0 ? (e.kind === 'boss' ? it.flashBossSlow : it.flashSlow) : 1;
  const mist = (fx.mistLeft ?? 0) > 0 ? (e.kind === 'boss' ? state.balance.gear.mist.bossSlow : state.balance.gear.mist.slow) : 1; // 번식 억제제
  return Math.min(daze, mist, (fx.lostLeft ?? 0) > 0 ? it.smokeSlow : 1);
}

/**
 * 폭발로 밀어낸다. 폭심에서 바깥쪽이 기본이고, 분대 가까이에서 터지면 분대에게서도 멀어지는 쪽으로 돌린다
 * (둘러싸였을 때 앞에 던져도 적이 분대 쪽으로 날아오지 않는다).
 */
export function blastPush(state: RunState, e: Enemy, x: number, y: number, radius: number, push: number): void {
  const weight = pushWeight(state, e);
  if (weight <= 0) return;
  const d = Math.sqrt(distSq(x, y, e.x, e.y));
  // 폭심에 딱 겹친 적은 id 로 방향을 정한다
  let ux = d > 1e-6 ? (e.x - x) / d : Math.cos(e.id * 2.399963);
  let uy = d > 1e-6 ? (e.y - y) / d : Math.sin(e.id * 2.399963);
  const px = e.x - state.player.x;
  const py = e.y - state.player.y;
  const pd = Math.hypot(px, py);
  if (pd > 1e-6 && pd < state.balance.items.pushSquadRadius) {
    const vx = px / pd;
    const vy = py / pd;
    const toward = -(ux * vx + uy * vy);
    if (toward > 0) {
      // 분대 쪽으로 가는 몫을 빼고 옆으로 흘린다
      ux += vx * toward;
      uy += vy * toward;
      const n = Math.hypot(ux, uy);
      const side = e.id % 2 === 0 ? 1 : -1;
      ux = n > 0.05 ? ux / n : -vy * side;
      uy = n > 0.05 ? uy / n : vx * side;
    }
  }
  const dist = push * weight * (1 - state.balance.items.pushFalloff * Math.min(1, d / radius));
  const fx = enemyFx(e);
  fx.pushX = ux * dist;
  fx.pushY = uy * dist;
  fx.pushLeft = state.balance.items.pushSec;
}

/** 폭탄에 밀려난 적이 비틀거린다: 잠깐 느리게 걷고 겨누지 못한다. 밀리지 않는 적은 비틀거리지 않는다 */
export function dazeEnemy(state: RunState, e: Enemy): boolean {
  if (pushWeight(state, e) <= 0) return false;
  const fx = enemyFx(e);
  const sec = state.balance.items.blast.dazeSec;
  fx.dazeLeft = Math.max(fx.dazeLeft ?? 0, sec);
  fx.jamLeft = Math.max(fx.jamLeft ?? 0, sec);
  return true;
}

/** 매 틱: 밀려나는 적을 옮긴다 (처음에 빠르고 끝에 느리다). 벽을 뚫지 않는다 */
export function updatePushes(state: RunState, dt: number): void {
  for (const e of state.enemies) {
    const fx = e.fx;
    if (!e.alive || !fx || (fx.pushLeft ?? 0) <= 0) continue;
    const left = Math.max(0, fx.pushLeft! - dt);
    const rest = (left / fx.pushLeft!) ** 2;
    const mx = fx.pushX! * (1 - rest);
    const my = fx.pushY! * (1 - rest);
    fx.pushX! -= mx;
    fx.pushY! -= my;
    fx.pushLeft = left < 1e-6 ? 0 : left;
    if (!e.suppressed) shove(state, e, mx, my);
  }
}

/** 섬광탄: 반경 안의 적이 멈췄다가 한동안 느리게 걷는다. 하던 공격 준비가 끊긴다. 보스는 멈추지 않고 느려지기만 한다 */
export function flashBurst(state: RunState, x: number, y: number, radius: number, stopSec = state.balance.items.flashStop): number {
  const it = state.balance.items;
  state.hash.query(x, y, radius, scratch, state.balance.boss.radius);
  let n = 0;
  for (const e of scratch) {
    if (!e.alive || e.suppressed || e.fixed || isAirborne(e)) continue;
    const rr = radius + e.radius;
    if (distSq(x, y, e.x, e.y) > rr * rr || !sees(state, { x, y }, e)) continue;
    const boss = e.kind === 'boss';
    const stop = boss ? 0 : stopSec * (pushWeight(state, e) < 1 ? it.flashHeavyMul : 1);
    const fx = enemyFx(e);
    if (stop > 0) {
      fx.stunLeft = Math.max(fx.stunLeft ?? 0, stop);
      fx.blindLeft = Math.max(fx.blindLeft ?? 0, stop);
    }
    fx.jamLeft = Math.max(fx.jamLeft ?? 0, stop + it.flashDaze); // 느려진 동안에도 새로 조준하지 못한다
    fx.dazeLeft = Math.max(fx.dazeLeft ?? 0, stop + it.flashDaze);
    interrupt(state, e);
    if (boss) interruptBoss(e);
    n++;
  }
  state.events.push({ type: 'flashBurst', x, y, radius, targets: n });
  return n;
}

/** 보스의 돌진 예고와 준비 동작을 끊는다. 이미 시작한 돌진과 이미 떨어지는 포격은 그대로다 */
function interruptBoss(e: Enemy): void {
  if (e.brain?.mode === 'telegraph') {
    e.brain.mode = 'chase';
    e.brain.timer = 0;
  }
  if (e.ai?.charge) {
    e.ai.charge = null;
    e.ai.chargeLeft = 0;
    e.ai.timerA = 0;
  }
}

/** 연막에 속는 적인가: 보스, 응답회, 돌파체, 지휘 개체, 포획 대상, 고정 목적지가 있는 적, 감염체는 속지 않는다 */
function losable(e: Enemy): boolean {
  return e.alive && e.kind !== 'boss' && !e.rival && !e.breach && !e.commander && e.captureHp <= 0 && !e.fixed && !e.drone && !e.suppressed && e.goal === undefined && e.role !== 'infector' && !isAirborne(e);
}

const inZone = (z: SmokeZone, o: { x: number; y: number; radius?: number }): boolean => distSq(z.x, z.y, o.x, o.y) <= (z.radius + (o.radius ?? 0)) ** 2;

/**
 * 연막탄(conceal): 연막에 닿은 무리는 분대를 놓친다. 활동 대원이 모두 연막 안이면 둘레의 무리도 놓친다.
 * 놓친 무리는 연막 가장자리를 느리게 맴돈다. 능력으로 까는 연막에는 이 효과가 없다.
 */
export function updateSmokeLure(state: RunState): void {
  const it = state.balance.items;
  for (const z of state.squadFx.smokes) {
    if (!z.conceal || z.left <= 0) continue;
    let hidden = true;
    for (const s of state.squad) if (s.state === 'active' && !inZone(z, { x: s.x, y: s.y })) hidden = false;
    const reach = z.radius + it.smokeLoseRange;
    for (const e of state.enemies) {
      if (!losable(e)) continue;
      if (!inZone(z, e) && !(hidden && distSq(z.x, z.y, e.x, e.y) <= reach * reach)) continue;
      const fx = enemyFx(e);
      if (z.got !== undefined && (fx.lostLeft ?? 0) <= 0) z.got++;
      fx.lostLeft = it.smokeLostSec;
      fx.lostX = z.x;
      fx.lostY = z.y;
      if (e.ranged?.mode === 'aim') {
        e.ranged.mode = 'move';
        e.ranged.timer = 0;
      }
    }
    // 이번 틱의 뒤쪽(abilities.ts tickTimers)에서 연막이 걷힌다
    if (z.got !== undefined && z.left <= state.balance.run.fixedDt + 1e-9) state.events.push({ type: 'itemResult', index: z.owner ?? -1, itemId: 'stealth_smoke', x: z.x, y: z.y, lost: z.got });
  }
}

const goal = { x: 0, y: 0 };

/** 길을 잃은 적이 향하는 곳: 연막 가장자리를 돈다. 돌려준 값은 다음 호출 때 덮어쓴다 */
export function lostGoal(state: RunState, e: Enemy): { x: number; y: number } {
  const fx = e.fx!;
  const r = state.balance.items.smokeRadius * 0.9;
  const a = Math.atan2(e.y - fx.lostY!, e.x - fx.lostX!) + (e.id % 2 === 0 ? 0.6 : -0.6);
  goal.x = fx.lostX! + Math.cos(a) * r;
  goal.y = fx.lostY! + Math.sin(a) * r;
  return goal;
}
