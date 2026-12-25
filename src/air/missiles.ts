// 요격기 미사일 (결정 56, 04 문서 4.14.3·4.14.4): 표적 배분 → 조준 고정 → 발사.
// 소형·중형은 스스로 쏘고, 편대장의 대형은 고정된 뒤 발사 키(R)를 기다린다. 날아가는 탄은 weapons.ts 가 움직인다.
import { AIR_CONTROL, AIR_MISSILE_FLIGHT as FLIGHT, type AirMissileDef } from '../content/aircraft';
import { orderDamageMul } from './orders';
import { partPos, partTargetable } from './parts';
import type { AirState, AirTarget, Craft, Escort } from './state';
import { PERK_FX } from '../content/pilotPerks';
import { hasPerk } from './perks';
import { aimOf, angDiff, bossTargetable, damageMul, plannedDamage, reloadMul, spawnShot } from './weapons';

const esc = (e: Escort): AirTarget => ({ escort: e, boss: false, part: -1 });
const core: AirTarget = { escort: null, boss: true, part: -1 };

/** 표적의 지금 위치. 사라졌으면 null */
export function targetPoint(state: AirState, t: AirTarget): { x: number; y: number; radius: number } | null {
  if (t.escort) return t.escort.alive ? t.escort : null;
  const b = state.boss;
  if (!b || !bossTargetable(state)) return null;
  if (t.part < 0) return b;
  return partTargetable(b, t.part) ? { ...partPos(state, b, t.part), radius: b.parts[t.part].radius } : null;
}

function distTo(c: Craft, p: { x: number; y: number; radius: number }): number {
  return Math.max(0, Math.hypot(p.x - c.x, p.y - c.y) - p.radius);
}

/** 편대 안에서 이미 맡은 피해: 날아가는 탄 + 다른 기체가 고정 중인 표적 */
function assigned(state: AirState, self: Craft): Map<Escort, number> {
  const m = plannedDamage(state);
  for (const c of state.craft) {
    if (c === self || !c.alive || !c.seek || !c.missile) continue;
    for (const t of c.seek.targets) if (t.escort) m.set(t.escort, (m.get(t.escort) ?? 0) + c.missile.damage * damageMul(state, c) * orderDamageMul(state, c, 'escort'));
  }
  return m;
}

interface Candidate {
  t: AirTarget;
  /** 작을수록 먼저 */
  rank: number;
  dist: number;
  /** 이 표적에 필요한 발 수 */
  need: number;
}

/**
 * 표적 배분: 발 수만큼의 표적 목록 (같은 표적이 여러 번 나올 수 있다). 쏠 까닭이 없으면 빈 목록.
 * 수동 조준 중이면 조준 방향 50° 안의 표적을 먼저 고른다.
 */
export function assignTargets(state: AirState, c: Craft, m: AirMissileDef, auto: boolean): AirTarget[] {
  const aim = aimOf(state, c);
  const cone = (AIR_CONTROL.aimMissileDeg * Math.PI) / 180;
  const inAim = (x: number, y: number) => aim === null || angDiff(Math.atan2(y - c.y, x - c.x), aim) <= cone;
  const b = state.boss;
  const bossOpen = b !== null && bossTargetable(state) && !b.shielded && distTo(c, b) <= m.range;
  if (m.mode === 'heavy') return pickHeavy(state, c, m, auto, bossOpen, inAim);

  const dmg = m.damage * damageMul(state, c) * orderDamageMul(state, c, 'escort');
  const partDmg = m.damage * damageMul(state, c) * orderDamageMul(state, c, 'boss');
  const taken = assigned(state, c);
  const order = c === state.craft[0] ? null : state.wingOrder;
  const list: Candidate[] = [];
  for (const e of state.escorts) {
    if (!e.alive) continue;
    const dist = distTo(c, e);
    if (dist > m.range) continue;
    const rest = e.hp - (taken.get(e) ?? 0);
    if (rest <= 0) continue;
    const need = Math.max(1, Math.ceil(rest / dmg - FLIGHT.finishFrac));
    let rank: number;
    if (m.mode === 'spread') rank = order === 'focus' && bossOpen ? 6 : e.kind === 'shield' ? 3 : e.kind === 'mine' ? 4 : 1;
    // 중형: 방패정 → (부위 → 모선) → 사격정 → 나머지. 호위기 처리 명령이면 작은 비행체가 모두 부위보다 먼저다
    else rank = e.guarding ? 0 : e.kind === 'gunship' ? (order === 'escort' ? 1 : 4) : e.kind === 'shield' ? 1 : order === 'escort' ? 1.5 : 5;
    if (!inAim(e.x, e.y)) rank += 10;
    list.push({ t: esc(e), rank, dist, need });
  }
  if (bossOpen && m.mode === 'hard') {
    for (let i = 0; i < b.parts.length; i++) {
      if (!partTargetable(b, i)) continue;
      const p = partPos(state, b, i);
      // 포탑을 먼저, 그다음 출격구
      const rank = (b.parts[i].kind === 'turret' ? 2 : 2.5) + (inAim(b.x, b.y) ? 0 : 10);
      list.push({ t: { escort: null, boss: true, part: i }, rank, dist: distTo(c, { ...p, radius: 0 }), need: Math.max(1, Math.ceil(b.parts[i].hp / partDmg)) });
    }
    list.push({ t: core, rank: 3 + (inAim(b.x, b.y) ? 0 : 10), dist: 0, need: m.count });
  }
  // 같은 순위·거리면 목록 순서(생성 순)로 정해진다: 정렬이 안정적이라 결정적이다
  list.sort((p, q) => p.rank - q.rank || p.dist - q.dist);
  const out: AirTarget[] = [];
  for (const k of list) {
    for (let i = 0; i < k.need && out.length < m.count; i++) out.push(k.t);
    if (out.length >= m.count) break;
  }
  if (m.mode === 'spread' && out.length < m.count) {
    // 남는 발은 모선으로. 모선도 못 치고 표적이 적으면 아낀다 (바로 옆의 적은 예외)
    if (bossOpen) while (out.length < m.count) out.push(core);
    else if (out.length < m.count / 2 && !list.some((k) => k.dist < 200)) return [];
  }
  return out;
}

/** 대형: 보호막이 꺼진 모선, 아니면 폭발 반경에 가장 많이 들어오는 무리 */
function pickHeavy(state: AirState, c: Craft, m: AirMissileDef, auto: boolean, bossOpen: boolean, inAim: (x: number, y: number) => boolean): AirTarget[] {
  const b = state.boss;
  if (bossOpen && inAim(b!.x, b!.y)) return [core];
  const min = auto ? FLIGHT.clusterAuto : FLIGHT.clusterLead;
  let best: Escort | null = null;
  let bestN = min - 1;
  for (const e of state.escorts) {
    if (!e.alive || distTo(c, e) > m.range || !inAim(e.x, e.y)) continue;
    let n = 0;
    for (const o of state.escorts) if (o.alive && (o.x - e.x) ** 2 + (o.y - e.y) ** 2 <= m.blastRadius ** 2) n++;
    if (n > bestN) {
      bestN = n;
      best = e;
    }
  }
  if (best) return [esc(best)];
  return bossOpen ? [core] : [];
}

function sameTarget(a: AirTarget, b: AirTarget): boolean {
  return a.escort === b.escort && a.boss === b.boss && a.part === b.part;
}

/** 미사일 발사: 양옆으로 튀어나온 뒤 차례로 점화한다 */
function launch(state: AirState, c: Craft, m: AirMissileDef, targets: AirTarget[]): void {
  const mul = damageMul(state, c);
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    const side = i % 2 === 0 ? 1 : -1;
    // 기수 옆 방향에서 조금 앞쪽으로 튀어나온다
    const a = c.heading + side * (1.25 - 0.18 * Math.floor(i / 2));
    const s = spawnShot(state, c, m.id, 'missile', c.x, c.y, a, FLIGHT.ejectSpeed, m.shotRadius, m.damage * mul, m.range * 1.3, {
      target: t.escort,
      targetBoss: t.boss,
      part: t.part,
      turnRate: m.turnRate,
      blastRadius: m.blastRadius,
      bossMul: m.bossMul,
      ignite: FLIGHT.ignite + FLIGHT.igniteStep * i,
      topSpeed: m.shotSpeed,
      retarget: true,
    });
    if (s) {
      // 기체 속도를 물려받아 튀어나온다
      s.vx += c.vx;
      s.vy += c.vy;
    }
  }
  c.seek = null;
  c.fireQueued = 0;
  c.missileCooldown = m.reload * reloadMul(c) * (hasPerk(c, 'quick-reload') ? PERK_FX.missileReload : 1);
  const wing = c !== state.craft[0] ? { wing: true } : {};
  state.events.push({ type: 'missileFired', weapon: m.id, x: c.x, y: c.y, count: targets.length, ...wing });
}

/** 발사 키 (R). 고정이 끝났으면 곧바로, 고정 중이면 끝나는 순간 나간다. 쏠 수 있는 상태면 true */
export function fireMissile(state: AirState): boolean {
  const c = state.craft[0];
  if (state.phase !== 'playing' || state.outcome || !c.alive || !c.missile?.manual || c.missileCooldown > 0) return false;
  c.fireQueued = FLIGHT.fireBuffer;
  return true;
}

/** 편대 전체의 미사일 보류를 켜고 끈다 (T). 이미 날아간 미사일은 그대로 간다 */
export function toggleMissileHold(state: AirState): boolean {
  if (state.phase !== 'playing' || state.outcome) return false;
  state.missileHold = !state.missileHold;
  state.events.push({ type: 'missileHold', on: state.missileHold });
  return true;
}

export function updateMissiles(state: AirState, dt: number): void {
  for (const c of state.craft) {
    const m = c.missile;
    if (!c.alive || !m || state.outcome) continue;
    if (c.fireQueued > 0) c.fireQueued = Math.max(0, c.fireQueued - dt);
    if (c.missileCooldown > 0) {
      c.missileCooldown = Math.max(0, c.missileCooldown - dt);
      continue;
    }
    const lead = c === state.craft[0];
    const manual = m.manual && lead && !state.autoHeavy;
    // 보류 중: 스스로 쏘는 미사일은 고정도 하지 않는다. 편대장이 직접 쏘는 대형은 그대로 쓴다
    if (state.missileHold && !manual) {
      c.seek = null;
      continue;
    }
    // 고정 풀림: 표시 기준 표적이 사라지거나 사거리를 벗어나면 처음부터 다시 고정한다
    if (c.seek) {
      const p = targetPoint(state, c.seek.targets[0]);
      if (!p || distTo(c, p) > m.range * 1.08) c.seek = null;
    }
    // 직접 발사: 조준 방향이 바뀌면 새 표적으로 고정을 다시 시작한다
    if (!c.seek || (manual && state.tick % 6 === 0)) {
      const targets = assignTargets(state, c, m, !manual);
      if (targets.length === 0) {
        c.seek = null;
        continue;
      }
      if (!c.seek || !sameTarget(c.seek.targets[0], targets[0])) c.seek = { targets, left: m.lockTime, total: m.lockTime };
    }
    if (c.seek.left > 0) {
      c.seek.left = Math.max(0, c.seek.left - dt);
      if (c.seek.left > 0) continue;
      if (lead) {
        const p = targetPoint(state, c.seek.targets[0])!;
        state.events.push({ type: 'missileLocked', weapon: m.id, x: p.x, y: p.y });
      }
    }
    if (manual && c.fireQueued <= 0) continue;
    // 고정하는 동안 상황이 바뀌었으므로 발사 순간의 HP 로 다시 나눈다 (직접 발사는 고정한 표적 그대로)
    const targets = manual ? c.seek.targets : assignTargets(state, c, m, true);
    if (targets.length === 0) c.seek = null;
    else launch(state, c, m, targets);
  }
}
