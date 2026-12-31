// 들고 서는 방패 (방탄 방패·갑주 방패, 19 문서 6절). 수치는 balance.ts 의 gear.shield, 이 방패를 든 대원에게만 Soldier.gear.guard 가 있다.
// - 든 대원은 대형의 자기 자리 대신 위협이 오는 쪽 앞에 선다. 대열 밖으로 뛰쳐나가지 않는다.
// - 앞에서 오는 적 탄은 방패의 폭 안이면 사라진다. 뒤에 선 대원도 가려진다.
// - 앞에서 붙은 적의 공격을 막고, 앞에 무리가 붙으면 저절로 조금 밀어낸다. 버튼으로는 크게 민다(강타).
// - 막을 때마다 방패가 닳고, 다 닳으면 깨진다. 잠시 뒤 다시 든다. 보스의 돌진과 돌파체는 한 번에 깬다.
// - 값: 방패를 들고 있는 동안 연사가 느리다(한 손으로 쏜다). 깨진 동안에는 두 손으로 쏜다.
// 난수를 쓰지 않는다.
import { distSq } from '../core/math';
import type { Balance } from '../content/balance';
import { pushWeight, stunEnemy } from './crowdControl';
import { enemyFx } from './abilities';
import type { Enemy, EnemyShot, RunState, Soldier } from './state';
import { sees } from './walls';

export type ShieldId = keyof Balance['gear']['shield']['kinds'];

export interface ShieldGuard {
  itemId: ShieldId;
  /** 남은 내구. 0 이면 깨졌다 */
  hp: number;
  /** 깨진 뒤 다시 들 때까지(초). 0 이면 들고 있다 */
  downLeft: number;
  /** 마지막으로 막은 뒤 지난 시간(초) */
  calm: number;
  /** 방패가 향한 쪽 (단위 벡터) */
  dirX: number;
  dirY: number;
  /** 다음에 저절로 밀 수 있을 때까지(초) */
  shoveLeft: number;
  /** 표시용: 막은 순간의 번쩍임, 밀치는 동작의 남은 시간(초) */
  flash: number;
  bashLeft: number;
}

export type ShieldEvent =
  /** 방패가 막았다. melee = 붙은 적의 공격, 아니면 탄. left = 남은 내구 비율 */
  | { type: 'shieldBlocked'; index: number; x: number; y: number; melee: boolean; left: number }
  | { type: 'shieldDown'; index: number; x: number; y: number; itemId: string }
  | { type: 'shieldUp'; index: number; x: number; y: number; itemId: string }
  /** 앞의 무리를 밀었다. slam = 버튼으로 크게 민 것 */
  | { type: 'shieldShove'; index: number; x: number; y: number; dirX: number; dirY: number; reach: number; slam: boolean; pushed: number };

export function createGuard(b: Balance, items: readonly string[]): ShieldGuard | undefined {
  const c = b.gear.shield;
  const itemId = (Object.keys(c.kinds) as ShieldId[]).filter((id) => items.includes(id)).at(-1);
  if (!itemId) return undefined;
  return { itemId, hp: c.kinds[itemId].hp, downLeft: 0, calm: 99, dirX: 1, dirY: 0, shoveLeft: 0, flash: 0, bashLeft: 0 };
}

/** 지금 방패를 들고 있는가. 부상자를 업으면 손이 없다 */
export function shieldUp(s: Soldier): ShieldGuard | null {
  const g = s.gear?.guard;
  return g && g.downLeft <= 0 && s.state === 'active' && s.carrying < 0 ? g : null;
}

/** 방패를 든 동안의 발사 간격 배율 (weapons.ts) */
export function shieldCooldownMul(state: RunState, s: Soldier): number {
  return shieldUp(s) ? state.balance.gear.shield.fireMul : 1;
}

/** 방패를 든 대원의 자리: 분대 중심에서 방패가 향한 쪽 앞. 둘 이상이면 옆으로 벌린다. 들고 있지 않으면 null (대형 자리) */
export function shieldSlot(state: RunState, s: Soldier): { x: number; y: number } | null {
  const g = shieldUp(s);
  if (!g) return null;
  const c = state.balance.gear.shield;
  return { x: state.player.x + g.dirX * c.front, y: state.player.y + g.dirY * c.front };
}

/** 방패 판의 가운데와 절반 길이 (그림과 판정이 함께 쓴다) */
export function shieldPlate(state: RunState, s: Soldier, g: ShieldGuard): { x: number; y: number; half: number } {
  const c = state.balance.gear.shield;
  return { x: s.x + g.dirX * c.ahead, y: s.y + g.dirY * c.ahead, half: c.kinds[g.itemId].width / 2 };
}

/** 위협이 오는 쪽. 가까운 무리, 겨누는 사수, 날아오는 탄을 무게로 더한다. 아무것도 없으면 null */
function threatDir(state: RunState): { x: number; y: number } | null {
  const c = state.balance.gear.shield;
  const p = state.player;
  let x = 0;
  let y = 0;
  const add = (tx: number, ty: number, w: number): void => {
    const d = Math.hypot(tx - p.x, ty - p.y);
    if (d < 1e-6) return;
    x += ((tx - p.x) / d) * w;
    y += ((ty - p.y) / d) * w;
  };
  // 해시 순서와 무관하게 더하도록 id 순으로 본다 (부동소수 합의 순서가 결과를 바꾸지 않게)
  for (const e of state.hash.query(p.x, p.y, c.look, [], state.balance.boss.radius).sort((a, b) => a.id - b.id)) {
    if (!e.alive || e.suppressed) continue;
    const d = Math.sqrt(distSq(p.x, p.y, e.x, e.y));
    const w = (1 - Math.min(1, d / c.look)) ** 2;
    add(e.x, e.y, w * (e.kind === 'boss' ? c.weigh.boss : e.ranged ? c.weigh.ranged : 1));
  }
  for (const b of state.enemyShots) if (b.alive && distSq(p.x, p.y, b.x, b.y) <= c.look * c.look) add(b.x, b.y, c.weigh.shot);
  const n = Math.hypot(x, y);
  return n > 0.05 ? { x: x / n, y: y / n } : null;
}

/** 방패를 돌린다. 한 번에 turn 라디안/초 까지만 돌아 무리를 오가며 떨리지 않는다 */
function turn(g: ShieldGuard, to: { x: number; y: number }, max: number): void {
  const a = Math.atan2(g.dirY, g.dirX);
  let d = Math.atan2(to.y, to.x) - a;
  if (d > Math.PI) d -= Math.PI * 2;
  else if (d < -Math.PI) d += Math.PI * 2;
  const n = a + Math.max(-max, Math.min(max, d));
  g.dirX = Math.cos(n);
  g.dirY = Math.sin(n);
}

function wear(state: RunState, s: Soldier, g: ShieldGuard, cost: number, melee: boolean, x: number, y: number): void {
  const c = state.balance.gear.shield;
  g.hp = Math.max(0, g.hp - cost);
  g.calm = 0;
  g.flash = 0.16;
  state.events.push({ type: 'shieldBlocked', index: s.index, x, y, melee, left: g.hp / c.kinds[g.itemId].hp });
  if (g.hp > 0) return;
  g.downLeft = c.kinds[g.itemId].liftSec;
  state.events.push({ type: 'shieldDown', index: s.index, x, y, itemId: g.itemId });
}

/** 이 자리에 온 적 탄을 방패가 막는가 (탄이 조금씩 나아갈 때마다 부른다). 뒤에서 날아온 탄은 막지 못한다 */
export function shieldStopsShot(state: RunState, shot: EnemyShot): boolean {
  const c = state.balance.gear.shield;
  for (const s of state.squad) {
    const g = s.gear?.guard && shieldUp(s);
    if (!g || shot.vx * g.dirX + shot.vy * g.dirY > 0) continue;
    const p = shieldPlate(state, s, g);
    const dx = shot.x - p.x;
    const dy = shot.y - p.y;
    if (Math.abs(dx * g.dirX + dy * g.dirY) > c.thick + shot.radius || Math.abs(dy * g.dirX - dx * g.dirY) > p.half + shot.radius) continue;
    wear(state, s, g, shot.heavy ? c.cost.heavy : c.cost.shot, false, shot.x, shot.y);
    return true;
  }
  return false;
}

/** 붙은 적의 공격을 방패가 막는가 (enemies.ts applyContactDamage). 앞에서 온 것만 막고, 큰 공격은 막으며 깨진다 */
export function shieldTakesHit(state: RunState, s: Soldier, by: Enemy, heavy: boolean): boolean {
  const g = s.gear?.guard && shieldUp(s);
  if (!g) return false;
  const c = state.balance.gear.shield;
  const d = Math.hypot(by.x - s.x, by.y - s.y);
  if (d > 1e-6 && ((by.x - s.x) * g.dirX + (by.y - s.y) * g.dirY) / d < c.frontCos) return false;
  const smash = heavy || by.kind === 'boss' || by.breach !== undefined;
  s.invuln = Math.max(s.invuln, c.guardSec);
  wear(state, s, g, smash ? g.hp : c.cost.melee, true, s.x + g.dirX * c.ahead, s.y + g.dirY * c.ahead);
  return true;
}

/** 방패 앞의 적을 민다. 보스와 고정된 개체는 밀리지 않는다. 민 수를 돌려준다 */
function shoveFront(state: RunState, s: Soldier, g: ShieldGuard, o: { reach: number; cos: number; push: number; stunSec: number }, slam: boolean): number {
  let n = 0;
  for (const e of state.hash.query(s.x, s.y, o.reach, [], state.balance.boss.radius)) {
    const w = pushWeight(state, e);
    if (!e.alive || w <= 0) continue;
    const dx = e.x - s.x;
    const dy = e.y - s.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d > o.reach + e.radius || (dx * g.dirX + dy * g.dirY) / d < o.cos || !sees(state, s, e)) continue;
    // 바깥쪽과 방패가 향한 쪽의 사이로 민다: 앞이 부채꼴로 열린다
    const ux = dx / d + g.dirX;
    const uy = dy / d + g.dirY;
    const un = Math.hypot(ux, uy) || 1;
    const fx = enemyFx(e);
    fx.pushX = (ux / un) * o.push * w;
    fx.pushY = (uy / un) * o.push * w;
    fx.pushLeft = state.balance.items.pushSec;
    if (o.stunSec > 0) stunEnemy(state, e, o.stunSec, true);
    n++;
  }
  g.bashLeft = slam ? 0.35 : 0.22;
  state.events.push({ type: 'shieldShove', index: s.index, x: s.x, y: s.y, dirX: g.dirX, dirY: g.dirY, reach: o.reach, slam, pushed: n });
  return n;
}

/** 버튼: 방패로 크게 민다 (강타). 민 수 */
export function shieldSlam(state: RunState, s: Soldier): number {
  const c = state.balance.gear.shield;
  const g = s.gear!.guard!;
  g.shoveLeft = c.shove.every;
  return shoveFront(state, s, g, { ...c.slam, push: c.slam.push * c.kinds[g.itemId].pushMul }, true);
}

/** 방패 앞 reach 안의 적 수 (버튼이 빛날 때와 저절로 밀 때) */
export function countFront(state: RunState, s: Soldier, g: ShieldGuard, reach: number, cos: number): number {
  let n = 0;
  for (const e of state.hash.query(s.x, s.y, reach, [], state.balance.boss.radius)) {
    if (!e.alive || e.suppressed || pushWeight(state, e) <= 0) continue;
    const dx = e.x - s.x;
    const dy = e.y - s.y;
    const d = Math.hypot(dx, dy) || 1;
    if (d <= reach + e.radius && (dx * g.dirX + dy * g.dirY) / d >= cos) n++;
  }
  return n;
}

/** 매 틱 (items.ts updateItems, 분대 이동 앞): 방향, 회복, 다시 들기, 저절로 밀기 */
export function updateShields(state: RunState, dt: number): void {
  const c = state.balance.gear.shield;
  const holders = state.squad.filter((s) => s.gear?.guard && s.state === 'active');
  if (holders.length === 0) return;
  const p = state.player;
  const to = threatDir(state) ?? (state.moveX !== 0 || state.moveY !== 0 ? { x: p.faceX, y: p.faceY } : null);
  const up = holders.filter((s) => shieldUp(s));
  for (const s of holders) {
    const g = s.gear!.guard!;
    g.flash = Math.max(0, g.flash - dt);
    g.bashLeft = Math.max(0, g.bashLeft - dt);
    g.shoveLeft = Math.max(0, g.shoveLeft - dt);
    g.calm += dt;
    if (to) {
      // 둘 이상이면 위협 쪽을 가운데 두고 나눠 선다
      const i = up.indexOf(s);
      const a = Math.atan2(to.y, to.x) + (i < 0 ? 0 : (i - (up.length - 1) / 2) * c.spread);
      turn(g, { x: Math.cos(a), y: Math.sin(a) }, c.turn * dt);
    }
    if (g.downLeft > 0) {
      g.downLeft = g.downLeft - dt < 1e-6 ? 0 : g.downLeft - dt;
      if (g.downLeft > 0) continue;
      g.hp = c.kinds[g.itemId].hp;
      state.events.push({ type: 'shieldUp', index: s.index, x: s.x, y: s.y, itemId: g.itemId });
    }
    if (g.calm >= c.regen.calmSec) g.hp = Math.min(c.kinds[g.itemId].hp, g.hp + c.regen.perSec * dt);
    if (!shieldUp(s) || g.shoveLeft > 0 || state.tick % 6 !== s.index % 6) continue;
    if (countFront(state, s, g, c.shove.reach, c.shove.cos) < c.shove.count) continue;
    g.shoveLeft = c.shove.every;
    shoveFront(state, s, g, { ...c.shove, push: c.shove.push * c.kinds[g.itemId].pushMul, stunSec: 0 }, false);
  }
}
