// 아군 공격: 대원별 병과 주무기(소총·산탄총·기관총·저격총) + 병과 보조 행동(로켓·회복),
// 분대 장치(방어 드론 orbit, 충격파 pulse — 분대 중심 기준), 아군 탄 이동·충돌(관통·폭발).
// 조준 흩어짐은 조준 능력치로 정해지고 aimRng 로 굴린다(설계 3.1절).
import { distSq } from '../core/math';
import { RELOAD_MODS } from '../content/classes';
import { damageEnemy, scaledDamage } from './combat';
import { activeCommand } from './squad';
import type { Enemy, RunState, Soldier } from './state';

const scratch: Enemy[] = [];

/** (x, y)에서 사거리 안 가장 가까운 살아 있는 적(보스 포함). 제압된 포획 대상은 제외 */
export function findNearestEnemyFrom(state: RunState, x: number, y: number, range: number): Enemy | null {
  state.hash.query(x, y, range, scratch, state.balance.boss.radius);
  let best: Enemy | null = null;
  let bestSq = range * range;
  for (const e of scratch) {
    if (!e.alive || e.suppressed) continue;
    const d = distSq(x, y, e.x, e.y);
    // 거리 동률이면 ID 가 작은 적 (해시 순서와 무관하게 결정적)
    if (d < bestSq || (d === bestSq && (best === null || e.id < best.id))) {
      bestSq = d;
      best = e;
    }
  }
  return best;
}

/** 분대 중심 기준 가장 가까운 적 */
export function findNearestEnemy(state: RunState, range: number): Enemy | null {
  return findNearestEnemyFrom(state, state.player.x, state.player.y, range);
}

/** 저격병 사거리 (무기 단계와 무관, 능력 반영) */
export function weaponRange(state: RunState, s: Soldier): number {
  return state.balance.squadWeapons[s.weapon].range * s.mods.rangeMul;
}

function within(s: Soldier, e: Enemy, range: number): boolean {
  return distSq(s.x, s.y, e.x, e.y) < range * range;
}

/**
 * 저격병 우선 표적 (사용자 결정 2026-12-18 "지휘 개체 우선 조준"을 저격병 규칙으로 이어 감, 설계 3절).
 * 사거리 안에서: 제압 전 지휘 개체 → 보스 → 가장 가까운 원거리 개체 순. 없으면 null(가장 가까운 적을 쏜다).
 */
export function sniperPriorityTarget(state: RunState, s: Soldier): Enemy | null {
  const range = weaponRange(state, s);
  const o = state.objective;
  if (o.kind === 'capture' && o.target && o.target.alive && !o.target.suppressed && within(s, o.target, range)) return o.target;
  const boss = state.boss;
  if (boss && boss.alive && within(s, boss, range)) return boss;
  state.hash.query(s.x, s.y, range, scratch, state.balance.boss.radius);
  let best: Enemy | null = null;
  let bestSq = range * range;
  for (const e of scratch) {
    if (!e.alive || !e.ranged) continue;
    const d = distSq(s.x, s.y, e.x, e.y);
    if (d < bestSq || (d === bestSq && best !== null && e.id < best.id)) {
      bestSq = d;
      best = e;
    }
  }
  return best;
}

/**
 * 지휘 개체가 지금 저격병의 우선 표적인가 (표시층의 조준 표식용).
 * 활동 중이고 업고 있지 않은 저격병 중 하나라도 사거리 안에 제압 전 지휘 개체가 있으면 그 개체를 돌려준다.
 */
export function capturePriorityTarget(state: RunState): Enemy | null {
  const o = state.objective;
  if (o.kind !== 'capture') return null;
  const t = o.target;
  if (!t || !t.alive || t.suppressed) return null;
  for (const s of state.squad) {
    if (s.state === 'active' && s.carrying < 0 && s.classId === 'sniper' && within(s, t, weaponRange(state, s))) return t;
  }
  return null;
}

/** 표준 정규분포 표본 (Box-Muller, aimRng) */
function gaussian(state: RunState): number {
  const u1 = Math.max(1e-12, state.aimRng.next());
  const u2 = state.aimRng.next();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** 조준에 따른 흩어짐 표준편차(rad): 기본 흩어짐 × (1 − 조준/100) × 능력 배율 */
export function aimSpread(state: RunState, s: Soldier): number {
  const w = state.balance.squadWeapons[s.weapon];
  const heatMul = 1 + (w.heatSpreadMul - 1) * s.heat;
  // 조준: 대원 조준 + 지휘 보너스(분대장이 활동 중일 때, 분대 설계 3.2)
  const aim = Math.min(100, s.aim + (activeCommand(state)?.aim ?? 0));
  return w.spread * (1 - aim / 100) * s.mods.spreadMul * heatMul;
}

/** 한 발(산탄이면 한 번에 나가는 알 전부)을 쏜다. 점사·연사 간격은 호출하는 쪽이 정한다. */
function fireAt(state: RunState, s: Soldier, target: Enemy): void {
  const b = state.balance;
  const w = b.squadWeapons[s.weapon];
  const tier = b.weaponTiers[s.tier];
  const m = s.mods;
  const fpLevel = Math.max(1, state.weaponLevels.projectile);
  const firepower = b.squad.firepower[Math.min(fpLevel, b.squad.firepower.length) - 1];
  const damage = scaledDamage(state, w.damage * tier.damageMul * firepower * m.damageMul);
  const range = w.range * m.rangeMul;
  const speed = w.speed * tier.speedMul;
  const base = Math.atan2(target.y - s.y, target.x - s.x);
  const pellets = Math.max(1, w.pellets + m.pellets);
  const cone = pellets > 1 ? w.cone * m.coneMul : 0;
  const sigma = aimSpread(state, s);
  const shots = 1 + m.shots;
  for (let k = 0; k < shots; k++) {
    for (let i = 0; i < pellets; i++) {
      const fan = pellets > 1 ? -cone / 2 + (cone * i) / (pellets - 1) : 0;
      const a = base + fan + gaussian(state) * sigma;
      state.projectiles.push({
        x: s.x,
        y: s.y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        radius: w.radius,
        damage,
        travelLeft: range + target.radius,
        alive: true,
        kind: s.weapon,
        tier: s.tier,
        owner: s.index,
        pierceLeft: w.pierce + m.pierce,
        hitIds: [],
        explode: null,
        eliteMul: m.eliteDamageMul,
        counted: false,
      });
      s.shotsFired += 1;
    }
  }
  s.firedTick = state.tick;
  const len = Math.hypot(target.x - s.x, target.y - s.y) || 1;
  s.faceX = (target.x - s.x) / len;
  s.faceY = (target.y - s.y) / len;
  state.events.push({ type: 'soldierFired', index: s.index, x: s.x, y: s.y, dirX: s.faceX, dirY: s.faceY, kind: s.weapon });
}

/** 보스 말고 반경 안에 있는 가장 가까운 적 (근접 위협) */
function nearestCrowdWithin(state: RunState, s: Soldier, radius: number): Enemy | null {
  state.hash.query(s.x, s.y, radius, scratch, state.balance.boss.radius);
  let best: Enemy | null = null;
  let bestSq = Infinity;
  for (const e of scratch) {
    if (!e.alive || e.kind === 'boss') continue;
    const rr = radius + e.radius;
    const d = distSq(s.x, s.y, e.x, e.y);
    if (d > rr * rr) continue;
    if (d < bestSq || (d === bestSq && best !== null && e.id < best.id)) {
      bestSq = d;
      best = e;
    }
  }
  return best;
}

/** 보스 우선 조준으로 지금 이 대원이 겨눌 보스 (없으면 null). squad.bossPriority 주석 참고 */
function bossPriorityTarget(state: RunState, s: Soldier, range: number): Enemy | null {
  const q = state.balance.squad;
  const boss = state.boss;
  if (!q.bossPriority || !boss || !boss.alive || !within(s, boss, range)) return null;
  if (s.classId === 'heavy') return boss; // 중화기병은 항상
  return nearestCrowdWithin(state, s, q.bossCloseThreatRadius) ? null : boss; // 근접 위협이 있으면 그쪽 먼저
}

/**
 * 표적: 저격병은 우선 표적(포획 대상·보스·원거리), 다른 병과는 보스 우선 조준(bossPriorityTarget), 그 밖은 가장 가까운 적.
 * 보스 우선은 런 안 카드가 없어진 뒤(결정 26) 보스전이 군중에 막혀 끝나지 않던 문제를 푼 [잠정] 규칙이다(작업 일지 6.4·6.5).
 */
function pickTarget(state: RunState, s: Soldier): Enemy | null {
  const range = state.balance.squadWeapons[s.weapon].range * s.mods.rangeMul;
  const t = s.classId === 'sniper' ? sniperPriorityTarget(state, s) : bossPriorityTarget(state, s, range);
  return t ?? findNearestEnemyFrom(state, s.x, s.y, range);
}

function startReload(state: RunState, s: Soldier): void {
  const w = state.balance.squadWeapons[s.weapon];
  s.reloading = true;
  s.burstLeft = 0;
  s.reloadLeft = w.reloadTime * reloadMul(state, s);
  s.reloadTime = s.reloadLeft;
  const total = w.reloadPerRound ? s.reloadLeft * (s.magazine - s.ammo) : s.reloadLeft;
  state.events.push({ type: 'soldierReload', index: s.index, x: s.x, y: s.y, kind: s.weapon, duration: total });
}

/** 장전 시간 배율: 대원 능력·장비 × 탄약 분배(반경 안 다른 활동 지원병이 있으면) */
function reloadMul(state: RunState, s: Soldier): number {
  let mul = s.mods.reloadMul;
  const r = state.balance.squad.ammoShareRadius;
  for (const o of state.squad) {
    if (o === s || o.state !== 'active' || o.mods.ammoShare <= 0) continue;
    if (distSq(o.x, o.y, s.x, s.y) <= r * r) {
      mul *= RELOAD_MODS.ammoShareReloadMul;
      break;
    }
  }
  return mul;
}

/** 장전 진행. 끝나면 탄창을 채운다(한 발씩이면 한 발). 기관총은 장전하면 가열도 식는다. */
function updateReload(state: RunState, s: Soldier, dt: number): void {
  const w = state.balance.squadWeapons[s.weapon];
  s.reloadLeft -= dt;
  if (s.reloadLeft > 0) return;
  if (w.reloadPerRound) {
    s.ammo = Math.min(s.magazine, s.ammo + 1);
    if (s.ammo < s.magazine) {
      s.reloadTime = w.reloadTime * reloadMul(state, s);
      s.reloadLeft += s.reloadTime;
      return;
    }
  } else s.ammo = s.magazine;
  s.reloading = false;
  s.reloadLeft = 0;
  if (w.heatTime > 0) s.heat = 0;
}

/** 다른 활동 대원이 장전 중인가 (엄호 규칙) */
function someoneElseReloading(state: RunState, s: Soldier): boolean {
  for (const o of state.squad) if (o !== s && o.state === 'active' && o.reloading) return true;
  return false;
}

/** 한 발 쏘고 탄을 쓴다 */
function shoot(state: RunState, s: Soldier, t: Enemy): void {
  fireAt(state, s, t);
  s.ammo -= 1;
}

/**
 * 대원별 주무기 (설계 3.4 사격, 3.5 장전). 업고 있는 대원과 쓰러진 대원은 쏘지 않는다(점사·장전도 끊긴다).
 * - 점사: 방아쇠마다 burst 발을 burstInterval 간격으로. 과열: 쏘는 동안 heat 가 오르고 쉬면 두 배 빠르게 식는다.
 * - 장전: 탄창이 비면 자동 장전. 표적이 없고 탄이 절반 아래면 미리 장전(전술 장전). 교전 중에도 30% 아래면
 *   일찍 장전하지만, 다른 대원이 장전 중이면 미루고 마지막 탄까지 쏜다(엄호 규칙). 한 발씩 장전하는 무기는
 *   장전 도중 표적이 있으면 들어간 만큼 바로 쏜다. 장전 중에도 조준 방향은 표적을 따라간다.
 */
function updateSoldierWeapons(state: RunState, dt: number): void {
  const b = state.balance;
  const q = b.squad;
  for (const s of state.squad) {
    const w = b.squadWeapons[s.weapon];
    if (s.state !== 'active' || s.carrying >= 0) {
      s.burstLeft = 0;
      if (w.heatTime > 0) s.heat = Math.max(0, s.heat - (dt * 2) / w.heatTime);
      continue; // 장전도 멈춘다 (손이 비어 있지 않다)
    }
    s.fireTimer -= dt;
    let firedNow = false;
    if (s.reloading) {
      const t = pickTarget(state, s);
      if (t) face(s, t);
      // 한 발씩 장전: 표적이 있고 들어간 탄이 있으면 장전을 멈추고 쏜다
      if (w.reloadPerRound && t && s.ammo > 0 && s.fireTimer <= 0) {
        s.reloading = false;
        s.reloadLeft = 0;
      } else {
        updateReload(state, s, dt);
        if (s.fireTimer < 0) s.fireTimer = 0;
        if (w.heatTime > 0) s.heat = Math.max(0, s.heat - (dt * 2) / w.heatTime);
        continue;
      }
    }
    // 점사 이어 쏘기 (표적이 사라지거나 탄이 떨어지면 남은 발은 버린다)
    if (s.burstLeft > 0) {
      s.burstTimer -= dt;
      if (s.burstTimer <= 0) {
        const t = s.ammo > 0 ? pickTarget(state, s) : null;
        if (t) {
          shoot(state, s, t);
          firedNow = true;
          s.burstLeft -= 1;
          s.burstTimer += w.burstInterval;
        } else s.burstLeft = 0;
      }
    }
    const target = s.burstLeft === 0 ? pickTarget(state, s) : null;
    if (s.burstLeft === 0) {
      const ratio = s.ammo / s.magazine;
      if (s.ammo <= 0) startReload(state, s);
      else if (!target && ratio < q.tacticalReloadBelow) startReload(state, s);
      else if (target && ratio < q.coverReloadBelow && s.fireTimer <= 0 && !someoneElseReloading(state, s)) startReload(state, s);
    }
    if (!s.reloading && s.fireTimer <= 0 && s.burstLeft === 0) {
      if (!target) s.fireTimer = 0; // 적이 들어오면 즉시 발사
      else {
        shoot(state, s, target);
        firedNow = true;
        s.burstLeft = Math.min(w.burst, s.ammo + 1) - 1;
        s.burstTimer = w.burstInterval;
        s.fireTimer += w.cooldown * b.weaponTiers[s.tier].cooldownMul * s.mods.cooldownMul;
        if (s.fireTimer < 0) s.fireTimer = 0;
      }
    }
    if (s.fireTimer < 0) s.fireTimer = 0;
    if (w.heatTime > 0) {
      // 연사 중(발사 간격 안에 다시 쏜 상태)이면 달아오르고, 쉬면 식는다
      const firing = firedNow || state.tick - s.firedTick <= Math.ceil(w.cooldown / dt) + 1;
      s.heat = firing ? Math.min(1, s.heat + dt / w.heatTime) : Math.max(0, s.heat - (dt * 2) / w.heatTime);
    }
  }
}

function face(s: Soldier, t: Enemy): void {
  const len = Math.hypot(t.x - s.x, t.y - s.y) || 1;
  s.faceX = (t.x - s.x) / len;
  s.faceY = (t.y - s.y) / len;
}

/** 수류탄: 장착 대원이 사거리 안 밀집 지점(minCluster 이상)에 자동 투척. 판단은 주기적으로만 한다(성능). */
function updateGrenades(state: RunState, dt: number): void {
  const g = state.balance.grenade;
  for (const s of state.squad) {
    if (s.state !== 'active' || s.carrying >= 0 || (s.itemUses.grenade ?? 0) <= 0) continue;
    s.grenadeTimer -= dt;
    if (s.grenadeTimer > 0) continue;
    s.grenadeTimer = g.checkInterval;
    const near = state.hash.query(s.x, s.y, g.range, [], state.balance.boss.radius);
    let best: Enemy | null = null;
    let bestCount = g.minCluster - 1;
    const minSq = g.minDistance * g.minDistance;
    const rangeSq = g.range * g.range;
    // 후보는 앞쪽 일부만 본다 (적 250 마리에서도 판단 비용이 일정하도록)
    const limit = Math.min(near.length, 24);
    for (let i = 0; i < limit; i++) {
      const c = near[i];
      if (!c.alive) continue;
      const dc = distSq(s.x, s.y, c.x, c.y);
      if (dc < minSq || dc > rangeSq) continue;
      let n = 0;
      for (const o of near) if (o.alive && distSq(c.x, c.y, o.x, o.y) <= g.radius * g.radius) n++;
      if (n > bestCount) {
        bestCount = n;
        best = c;
      }
    }
    if (!best) continue;
    const d = Math.sqrt(distSq(s.x, s.y, best.x, best.y));
    state.projectiles.push({
      x: s.x,
      y: s.y,
      vx: ((best.x - s.x) / d) * g.speed,
      vy: ((best.y - s.y) / d) * g.speed,
      radius: 5,
      damage: 0,
      travelLeft: d, // 던진 지점에 떨어져 터진다 (적을 지나쳐 날아가지 않는다)
      alive: true,
      kind: 'grenade',
      tier: s.tier,
      owner: s.index,
      pierceLeft: 0,
      hitIds: [],
      explode: { radius: g.radius, damage: scaledDamage(state, g.damage) },
      eliteMul: 1,
      counted: false,
    });
    s.itemUses.grenade -= 1;
    s.grenadeTimer = g.cooldown;
  }
}

/** 병과 보조 행동: 중화기병 로켓(가까운 적 중 최소 거리 밖), 지원병 회복(반경 안 활동 대원) */
function updateClassKits(state: RunState, dt: number): void {
  const k = state.balance.classKits;
  for (const s of state.squad) {
    if (s.state !== 'active' || s.carrying >= 0) continue;
    if (s.classId !== 'heavy' && s.classId !== 'support') continue;
    s.kitTimer -= dt;
    if (s.kitTimer > 0) continue;
    if (s.classId === 'heavy') {
      const r = k.rocket;
      // 로켓도 보스 우선 (squad.bossPriority, 최소 거리 밖일 때)
      const boss = bossPriorityTarget(state, s, r.range);
      const target = (boss && distSq(s.x, s.y, boss.x, boss.y) >= r.minDistance * r.minDistance ? boss : null) ?? findNearestEnemyFrom(state, s.x, s.y, r.range);
      if (!target || distSq(s.x, s.y, target.x, target.y) < r.minDistance * r.minDistance) {
        s.kitTimer = 0.25; // 쏠 곳이 없으면 잠시 뒤 다시 본다
        continue;
      }
      const n = 1 + s.mods.rockets;
      const base = Math.atan2(target.y - s.y, target.x - s.x);
      for (let i = 0; i < n; i++) {
        const a = base + (i - (n - 1) / 2) * 0.18;
        const d = Math.sqrt(distSq(s.x, s.y, target.x, target.y));
        state.projectiles.push({
          x: s.x,
          y: s.y,
          vx: Math.cos(a) * r.speed,
          vy: Math.sin(a) * r.speed,
          radius: 6,
          damage: 0,
          travelLeft: d, // 겨냥한 지점에서 터진다 (먼저 닿으면 그 자리에서)
          alive: true,
          kind: 'rocket',
          tier: s.tier,
          owner: s.index,
          pierceLeft: 0,
          hitIds: [],
          explode: { radius: r.radius * s.mods.rocketRadiusMul, damage: scaledDamage(state, r.damage * state.balance.weaponTiers[s.tier].damageMul) },
          eliteMul: 1,
          counted: false,
        });
      }
      s.kitTimer = r.interval;
    } else {
      const h = k.heal;
      const amount = h.amount * s.mods.healMul;
      for (const o of state.squad) {
        if (o.state !== 'active' || distSq(s.x, s.y, o.x, o.y) > h.radius * h.radius) continue;
        o.hp = Math.min(o.maxHp, o.hp + amount);
      }
      state.events.push({ type: 'squadHeal', index: s.index, x: s.x, y: s.y, radius: h.radius });
      s.kitTimer = h.interval * s.mods.healIntervalMul;
    }
  }
}

function isEliteLike(e: Enemy): boolean {
  return e.kind === 'boss' || e.elite !== null;
}

/** 돌파 사격: 사수와 적이 squad.closeFireRadius 안이면 closeDamageMul */
function closeMul(state: RunState, owner: number, e: Enemy): number {
  const s = state.squad[owner];
  if (!s || s.mods.closeDamageMul === 1) return 1;
  const r = state.balance.squad.closeFireRadius;
  return distSq(s.x, s.y, e.x, e.y) <= r * r ? s.mods.closeDamageMul : 1;
}

function explode(state: RunState, x: number, y: number, radius: number, damage: number, owner: number): void {
  state.events.push({ type: 'explosion', x, y, radius });
  const targets = state.hash.query(x, y, radius, [], state.balance.boss.radius);
  for (const e of targets) {
    if (!e.alive) continue;
    const rr = radius + e.radius;
    if (distSq(x, y, e.x, e.y) < rr * rr) damageEnemy(state, e, damage, owner, true);
  }
}

/** 아군 탄 이동과 충돌. 관통 탄은 정해진 수만큼 더 지나가고, 폭발 탄은 처음 닿거나 이동이 끝나면 터진다. */
function updateProjectiles(state: RunState, dt: number): void {
  const maxR = state.balance.boss.radius;
  for (const pr of state.projectiles) {
    if (!pr.alive) continue;
    // 빠른 탄이 적을 건너뛰지 않도록 이동을 나누어 검사한다.
    const speed = Math.hypot(pr.vx, pr.vy);
    const dist = Math.min(speed * dt, pr.travelLeft);
    const steps = Math.max(1, Math.ceil(dist / 8));
    const sx = (pr.vx / speed) * (dist / steps);
    const sy = (pr.vy / speed) * (dist / steps);
    for (let i = 0; i < steps && pr.alive; i++) {
      pr.x += sx;
      pr.y += sy;
      if (pr.kind === 'grenade') continue; // 수류탄은 날아가는 동안 적에게 막히지 않고 떨어진 지점에서 터진다
      state.hash.query(pr.x, pr.y, pr.radius, scratch, maxR);
      let hit: Enemy | null = null;
      let hitSq = Infinity;
      for (const e of scratch) {
        if (!e.alive || e.suppressed) continue; // 제압된 대상은 탄을 막지 않는다
        if (pr.hitIds.length > 0 && pr.hitIds.includes(e.id)) continue;
        const rr = pr.radius + e.radius;
        const d = distSq(pr.x, pr.y, e.x, e.y);
        if (d < rr * rr && (d < hitSq || (d === hitSq && hit !== null && e.id < hit.id))) {
          hit = e;
          hitSq = d;
        }
      }
      if (!hit) continue;
      if (!pr.counted && pr.owner >= 0 && pr.kind !== 'rocket') {
        pr.counted = true;
        const shooter = state.squad[pr.owner];
        if (shooter) shooter.shotsHit += 1;
      }
      if (pr.explode) {
        explode(state, pr.x, pr.y, pr.explode.radius, pr.explode.damage, pr.owner);
        pr.alive = false;
        break;
      }
      damageEnemy(state, hit, Math.round(pr.damage * (isEliteLike(hit) ? pr.eliteMul : 1) * closeMul(state, pr.owner, hit)), pr.owner);
      if (pr.pierceLeft > 0) {
        pr.pierceLeft -= 1;
        pr.hitIds.push(hit.id);
      } else {
        pr.alive = false;
      }
    }
    pr.travelLeft -= dist;
    if (pr.alive && pr.travelLeft <= 1e-6) {
      if (pr.explode) explode(state, pr.x, pr.y, pr.explode.radius, pr.explode.damage, pr.owner);
      pr.alive = false;
    }
  }
}

/** 회전 칼날의 현재 위치 목록 */
export function orbitBladePositions(state: RunState): { x: number; y: number }[] {
  const level = state.weaponLevels.orbit;
  if (level <= 0) return [];
  const cfg = state.balance.weapons.orbit;
  const count = cfg.blades[level - 1];
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const a = state.orbitAngle + (i * Math.PI * 2) / count;
    out.push({
      x: state.player.x + Math.cos(a) * cfg.orbitRadius,
      y: state.player.y + Math.sin(a) * cfg.orbitRadius,
    });
  }
  return out;
}

function updateOrbit(state: RunState, dt: number): void {
  const level = state.weaponLevels.orbit;
  if (level <= 0) return;
  const cfg = state.balance.weapons.orbit;
  state.orbitAngle = (state.orbitAngle + cfg.angularSpeed * dt) % (Math.PI * 2);
  const damage = scaledDamage(state, cfg.damage[level - 1]);
  const maxR = state.balance.boss.radius;
  for (const b of orbitBladePositions(state)) {
    state.hash.query(b.x, b.y, cfg.bladeRadius, scratch, maxR);
    for (const e of scratch) {
      if (!e.alive || e.orbitReady > 0) continue;
      const rr = cfg.bladeRadius + e.radius;
      if (distSq(b.x, b.y, e.x, e.y) < rr * rr) {
        // 적별 최소 재피격 간격: 여러 칼날이 같은 적을 연속으로 때리지 않는다.
        e.orbitReady = cfg.rehitInterval;
        damageEnemy(state, e, damage);
      }
    }
  }
}

function updatePulse(state: RunState, dt: number): void {
  const level = state.weaponLevels.pulse;
  if (level <= 0) return;
  const cfg = state.balance.weapons.pulse;
  state.weaponTimers.pulse -= dt;
  if (state.weaponTimers.pulse > 0) return;
  state.weaponTimers.pulse += cfg.cooldown;
  if (state.weaponTimers.pulse < 0) state.weaponTimers.pulse = 0;
  const radius = cfg.radius[level - 1];
  const damage = scaledDamage(state, cfg.damage[level - 1]);
  const p = state.player;
  state.events.push({ type: 'pulse', x: p.x, y: p.y, radius });
  // 발동 1회당 적별 1회. 목록을 먼저 확정한 뒤 피해를 준다.
  const targets = state.hash.query(p.x, p.y, radius, [], state.balance.boss.radius);
  for (const e of targets) {
    if (!e.alive) continue;
    const rr = radius + e.radius;
    if (distSq(p.x, p.y, e.x, e.y) < rr * rr) damageEnemy(state, e, damage);
  }
}

export function updateWeapons(state: RunState, dt: number): void {
  updateSoldierWeapons(state, dt);
  updateClassKits(state, dt);
  updateGrenades(state, dt);
  updateProjectiles(state, dt);
  updateOrbit(state, dt);
  updatePulse(state, dt);
}
