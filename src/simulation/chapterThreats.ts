// 챕터 4~7 위협 (작업 04, 적 설계 03 3.2·4.1) [잠정]: 연결체 연결, 예고 구역 피해, 챕터 보스 행동, 2부 연속 작전.
// 새 적은 기존 외형 종류(kind)를 빌리고 role(03 의 안정 ID)로 행동·보고를 구분한다. 렌더러는 kind 로 그리므로 그대로 동작한다.
// 난수는 전투 RNG(state.rng)를 쓴다. 이 기능이 없는 챕터 1~3 은 난수를 더 굴리지 않아 기존 결정성이 유지된다.
import type { BossProfileId } from '../content/chapters';
import { distSq } from '../core/math';
import { damageEnemy } from './combat';
import { countNormalAlive, createEnemy, enemyTarget, makeElite, spawnPoint } from './enemies';
import { hordeBatch, weakenCrowd } from './horde';
import { damageSoldier } from './squad';
import type { Enemy, EnemyRole, Hazard, RunState } from './state';
import { controlSpeedMul } from './crowdControl';
import { inMist } from './gear';
import { pathDirection, shove } from './walls';
import { isHeavyHazard } from './healthCells';
import { blastCivilians } from './civilians';

/** 연결을 받으면 즉사 대신 피해만 입는 대형 개체 (갑주 돌격체·보스·구조물) */
function isLarge(e: Enemy): boolean {
  return e.kind === 'boss' || e.kind === 'brute' || e.fixed === true;
}

function ticks(state: RunState, sec: number): number {
  return Math.round(sec / state.balance.run.fixedDt);
}

function byId(state: RunState, id: number): Enemy | undefined {
  for (const e of state.enemies) if (e.id === id) return e;
  return undefined;
}

// ── 연결체 ─────────────────────────────────────────────

/**
 * 연결체 한 쌍을 (x, y) 둘레에 만든다. 첫째가 원천이다. prefer 가 있으면 연결 대상을 그 적으로 고정한다(둥지 통제체 호위).
 * 일반 적 상한을 넘으면 만들지 않는다
 */
export function spawnLinkerPair(state: RunState, x: number, y: number, prefer = -1): boolean {
  if (countNormalAlive(state) + 2 > state.balance.spawn.maxActive) return false;
  const L = state.balance.linker;
  const base = state.balance.enemies.chaser;
  const make = (dx: number) => {
    const e = createEnemy(state, 'chaser', x + dx, y);
    e.role = 'linker';
    e.hp = e.maxHp = Math.max(1, Math.round(base.hp * L.hpMul));
    e.speed = L.speed;
    e.contactDamage = Math.round(base.contactDamage * L.contactMul);
    e.radius = L.radius;
    e.xp = L.xp;
    return e;
  };
  const a = make(-L.radius * 1.5);
  const b = make(L.radius * 1.5);
  a.link = { partnerId: b.id, targetId: -1, delayLeft: L.linkDelay, source: true, prefer };
  b.link = { partnerId: a.id, targetId: -1, delayLeft: 0, source: false, prefer: -1 };
  return true;
}

/** 연결 대상 고르기: 지정 대상 → 반경 안 연결 없는 대형 개체(가까운 순) → 짝 */
function pickLinkTarget(state: RunState, src: Enemy): Enemy | undefined {
  const link = src.link!;
  if (link.prefer >= 0) {
    const p = byId(state, link.prefer);
    if (p?.alive) return p;
  }
  const r = state.balance.linker.linkRange;
  let best: Enemy | undefined;
  let bestD = r * r;
  for (const e of state.enemies) {
    if (!e.alive || e === src || !isLarge(e) || (e.linkCount ?? 0) > 0 || e.suppressed) continue;
    const d = distSq(src.x, src.y, e.x, e.y);
    if (d <= bestD) {
      best = e;
      bestD = d;
    }
  }
  if (best) return best;
  const partner = byId(state, link.partnerId);
  return partner?.alive ? partner : undefined;
}

/** 선분 (ax, ay)-(bx, by) 가 원과 만나는가 (연막이 연결선을 끊는다) */
function segmentHitsCircle(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, r: number): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / len2)) : 0;
  return distSq(ax + dx * t, ay + dy * t, cx, cy) <= r * r;
}

function breakLink(state: RunState, src: Enemy, target: Enemy | undefined, cause: 'source' | 'smoke' | 'target'): void {
  const link = src.link;
  if (!link || link.targetId < 0) return;
  const id = link.targetId;
  link.targetId = -1;
  link.delayLeft = state.balance.linker.linkDelay;
  if (target) target.linkCount = Math.max(0, (target.linkCount ?? 1) - 1);
  state.events.push({ type: 'linkBroken', sourceId: src.id, targetId: id, cause });
}

/** 연결 진행: 대기 → 연결, 받는 쪽 회복, 연막·대상 사망으로 끊김 */
function updateLinks(state: RunState, dt: number): void {
  const L = state.balance.linker;
  const smokes = state.squadFx.smokes;
  for (const src of state.enemies) {
    const link = src.link;
    if (!src.alive || !link || !link.source) continue;
    if (link.targetId < 0) {
      link.delayLeft -= dt;
      if (link.delayLeft > 0) continue;
      const t = pickLinkTarget(state, src);
      if (!t) {
        link.delayLeft = L.linkDelay;
        continue;
      }
      link.targetId = t.id;
      t.linkCount = (t.linkCount ?? 0) + 1;
      state.events.push({ type: 'linkFormed', sourceId: src.id, targetId: t.id });
      continue;
    }
    const t = byId(state, link.targetId);
    if (!t || !t.alive) {
      breakLink(state, src, undefined, 'target');
      continue;
    }
    let cut = false;
    for (const z of smokes) {
      if (z.left > 0 && segmentHitsCircle(src.x, src.y, t.x, t.y, z.x, z.y, z.radius)) {
        cut = true;
        break;
      }
    }
    if (cut) {
      breakLink(state, src, t, 'smoke');
      continue;
    }
    if (t.hp < t.maxHp) t.hp = Math.min(t.maxHp, t.hp + L.regen * dt);
  }
}

/** 이동 배율: 연결받는 중이면 빨라진다 */
export function linkSpeedMul(state: RunState, e: Enemy): number {
  return (e.linkCount ?? 0) > 0 ? state.balance.linker.speedMul : 1;
}

/**
 * 받는 피해 배율 (combat.damageEnemy): 연결받는 중(둥지 통제체·근원체 3단계는 보스 배율), 주재체 흰빛 막이면 0.
 * 해당 없는 적은 1 (계산 비용 거의 없음)
 */
export function chapterDamageMul(state: RunState, e: Enemy): number {
  if (e.ai && e.ai.wardLeft > 0) return 0;
  if ((e.linkCount ?? 0) <= 0) return 1;
  if (e.role === 'nest_controller' || e.role === 'origin') return state.balance.chapterBosses.nest_controller.linkedDamageMul;
  return state.balance.linker.damageTakenMul;
}

/** 챕터 적이 죽은 직후 (combat.damageEnemy): 원천 연결체 → 받는 쪽 즉사·피해, 주재체 → 2부 예고, 구조물 → 목표 진행 */
export function onChapterEnemyKilled(state: RunState, e: Enemy, owner: number): void {
  if (e.link?.source && e.link.targetId >= 0) {
    const t = byId(state, e.link.targetId);
    breakLink(state, e, t, 'source');
    if (t?.alive) {
      if (isLarge(t)) damageEnemy(state, t, Math.round(t.maxHp * state.balance.linker.largeBreakFrac), owner);
      else damageEnemy(state, t, Math.ceil(t.hp + (t.elite?.shield ?? 0)) + 1, owner);
    }
  }
  if (e.role === 'overseer') {
    state.chapterRun.stageTick = state.tick + ticks(state, state.balance.chapterBosses.origin.stageDelay);
    state.events.push({ type: 'stageCleared', stage: 1 });
  }
  const obj = state.objective;
  if (e.role === 'outpost_spire' && obj.kind === 'destroy') {
    obj.destroyed += 1;
    state.events.push({ type: 'structureDestroyed', x: e.x, y: e.y, remaining: obj.structures.length - obj.destroyed });
  }
}

// ── 예고 구역 피해 ─────────────────────────────────────

export function armHazard(state: RunState, h: Omit<Hazard, 'delayMax'>): void {
  state.hazards.push({ ...h, delayMax: h.delayLeft });
  state.events.push({ type: 'hazardArmed', x: h.x, y: h.y, radius: h.radius, kind: h.kind });
}

function updateHazards(state: RunState, dt: number): void {
  if (state.hazards.length === 0) return;
  for (const h of state.hazards) {
    h.delayLeft -= dt;
    if (h.delayLeft > 0) continue;
    for (const s of state.squad) {
      if (s.state !== 'active') continue;
      const d = distSq(s.x, s.y, h.x, h.y);
      if (d <= h.radius * h.radius && d >= h.inner * h.inner) damageSoldier(state, s, h.damage, false, isHeavyHazard(h), h.kind === 'pulse' ? 'pulse' : undefined);
    }
    blastCivilians(state, h); // 따라오는 시민
    state.events.push({ type: 'hazardBlast', x: h.x, y: h.y, radius: h.radius, kind: h.kind });
  }
  state.hazards = state.hazards.filter((h) => h.delayLeft > 0);
}

// ── 챕터 보스 ─────────────────────────────────────────

/** 챕터 보스 생성. HP·접촉은 위협도 보정이 걸린 기본 보스 대비 배율이다 */
export function spawnChapterBoss(state: RunState, profile: BossProfileId | 'origin', x: number, y: number): Enemy {
  const base = state.balance.boss;
  const cfg = state.balance.chapterBosses[profile];
  const hp = Math.round(base.hp * cfg.hpMul);
  const boss: Enemy = {
    id: state.nextId++,
    kind: 'boss',
    x,
    y,
    radius: cfg.radius,
    hp,
    maxHp: hp,
    speed: 'speed' in cfg ? cfg.speed : 0,
    contactDamage: Math.round(base.contactDamage * cfg.contactMul),
    xp: 0,
    alive: true,
    hitFlash: 0,
    orbitReady: 0,
    brain: null,
    ranged: null,
    elite: null,
    captureHp: 0,
    suppressed: false,
    role: profile,
    fixed: profile === 'brood_mother',
    ai: { timerA: 0, timerB: 0, timerC: 0, wardLeft: 0, phase: 0, charge: null, chargeLeft: 0 },
  };
  state.enemies.push(boss);
  state.boss = boss;
  state.bossSpawned = true;
  state.events.push({ type: 'bossSpawned' });
  return boss;
}

function chase(state: RunState, boss: Enemy, dt: number): void {
  if (boss.fixed || boss.speed <= 0) return;
  const p = enemyTarget(state, boss);
  const dx = p.x - boss.x;
  const dy = p.y - boss.y;
  const d = Math.hypot(dx, dy);
  if (d <= 1e-6) return;
  const step = Math.min(boss.speed * linkSpeedMul(state, boss) * controlSpeedMul(state, boss) * dt, d);
  const way = pathDirection(state, boss, p);
  shove(state, boss, (way ? way.x : dx / d) * step, (way ? way.y : dy / d) * step);
}

function action(state: RunState, boss: Enemy, a: Extract<import('./state').GameEvent, { type: 'bossAction' }>['action']): void {
  state.events.push({ type: 'bossAction', role: boss.role as EnemyRole, action: a, x: boss.x, y: boss.y });
}

/** 포격: 활동 대원 자리(index 순, 최대 count) 둘레에 예고 원 */
function volley(state: RunState, boss: Enemy): void {
  const w = state.balance.chapterBosses.walker;
  let n = 0;
  for (const s of state.squad) {
    if (s.state !== 'active' || n >= w.volleyCount) continue;
    n++;
    const a = state.rng.range(0, Math.PI * 2);
    const r = state.rng.range(0, w.scatter);
    armHazard(state, {
      x: s.x + Math.cos(a) * r,
      y: s.y + Math.sin(a) * r,
      radius: w.blastRadius,
      inner: 0,
      delayLeft: w.telegraph,
      damage: Math.round(w.blastDamage * state.balance.spawn.threatDamageMul),
      kind: 'artillery',
    });
  }
  if (n > 0) action(state, boss, 'volley');
}

/** 연결체 호위: 보스 둘레에 pairs 쌍, 원천은 보스에게 연결한다 */
function callLinkers(state: RunState, boss: Enemy, pairs: number): void {
  let made = 0;
  for (let i = 0; i < pairs; i++) {
    const a = (state.tick * 0.618 + (i * Math.PI * 2) / pairs) % (Math.PI * 2);
    const r = boss.radius + 40;
    if (spawnLinkerPair(state, boss.x + Math.cos(a) * r, boss.y + Math.sin(a) * r, boss.id)) made++;
  }
  if (made > 0) action(state, boss, 'link');
}

function updateChapterBoss(state: RunState, boss: Enemy, dt: number): void {
  const ai = boss.ai!;
  const B = state.balance.chapterBosses;
  ai.timerA += dt;
  ai.timerB += dt;
  ai.timerC += dt;
  if (ai.wardLeft > 0) ai.wardLeft = Math.max(0, ai.wardLeft - dt);
  if (ai.chargeLeft) ai.chargeLeft = Math.max(0, ai.chargeLeft - dt);
  chase(state, boss, dt);
  switch (boss.role) {
    case 'brood_mother': {
      const c = B.brood_mother;
      if (inMist(state, boss)) ai.timerA -= dt; // 번식 억제제 구름 안에서는 번식이 멈춘다
      if (ai.timerA < c.spawnInterval) break;
      ai.timerA = 0;
      const room = Math.max(0, state.balance.spawn.maxActive - countNormalAlive(state));
      const n = Math.min(c.spawnCount, room);
      for (let i = 0; i < n; i++) {
        const a = (state.tick * 0.618 + (i * Math.PI * 2) / c.spawnCount) % (Math.PI * 2);
        const r = boss.radius + state.balance.enemies.runner.radius + 8;
        const e = createEnemy(state, 'runner', boss.x + Math.cos(a) * r, boss.y + Math.sin(a) * r);
        e.role = 'infector';
      }
      if (n > 0) action(state, boss, 'brood');
      break;
    }
    case 'walker':
      if (ai.timerA >= B.walker.volleyInterval) {
        ai.timerA = 0;
        volley(state, boss);
      }
      break;
    case 'nest_controller': {
      const c = B.nest_controller;
      if (ai.timerA >= c.linkInterval) {
        ai.timerA = 0;
        callLinkers(state, boss, c.linkPairs);
      }
      if (ai.timerB >= c.pulseInterval) {
        ai.timerB = 0;
        armHazard(state, { x: boss.x, y: boss.y, radius: c.pulseRadius, inner: 0, delayLeft: c.pulseTelegraph, damage: Math.round(c.pulseDamage * state.balance.spawn.threatDamageMul), kind: 'pulse' });
        action(state, boss, 'pulse');
      }
      break;
    }
    case 'overseer': {
      const c = B.overseer;
      if (ai.charge !== 'ward' && ai.timerA >= c.wardInterval - c.wardCharge) {
        ai.charge = 'ward';
        ai.chargeLeft = c.wardCharge;
        action(state, boss, 'wardCharge');
      }
      if (ai.timerA >= c.wardInterval) {
        ai.timerA = 0;
        ai.charge = null;
        ai.wardLeft = c.wardTime;
        action(state, boss, 'ward');
      }
      if (ai.timerB >= c.summonInterval) {
        ai.timerB = 0;
        const room = Math.max(0, state.balance.spawn.maxActive - countNormalAlive(state));
        const n = Math.min(c.summonCount, room);
        for (let i = 0; i < n; i++) {
          const a = (state.tick * 0.618 + (i * Math.PI * 2) / c.summonCount) % (Math.PI * 2);
          const r = boss.radius + 30;
          makeElite(state, createEnemy(state, 'chaser', boss.x + Math.cos(a) * r, boss.y + Math.sin(a) * r));
        }
        if (n > 0) action(state, boss, 'summon');
      }
      break;
    }
    case 'origin': {
      const c = B.origin;
      const frac = boss.hp / boss.maxHp;
      const phase = c.phases.filter((p) => frac < p).length;
      if (phase > ai.phase) {
        ai.phase = phase;
        action(state, boss, 'phase');
        state.events.push({ type: 'bossPhase', role: 'origin', phase, x: boss.x, y: boss.y });
      }
      const ring = c.ringInterval * (ai.phase >= 2 ? 0.7 : 1);
      if (ai.charge !== 'ring' && ai.timerA >= ring - c.ringCharge) {
        ai.charge = 'ring';
        ai.chargeLeft = c.ringCharge;
        action(state, boss, 'ringCharge');
      }
      if (ai.timerA >= ring) {
        ai.timerA = 0;
        ai.charge = null;
        const off = (state.tick * 0.37) % (Math.PI * 2);
        const dmg = Math.round(c.shotDamage * state.balance.spawn.threatDamageMul);
        for (let i = 0; i < c.ringShots; i++) {
          if (state.enemyShots.length >= state.balance.enemyShots.maxActive) {
            state.stats.enemyShotsSkipped += 1;
            continue;
          }
          const a = off + (i * Math.PI * 2) / c.ringShots;
          state.enemyShots.push({
            x: boss.x + Math.cos(a) * boss.radius,
            y: boss.y + Math.sin(a) * boss.radius,
            vx: Math.cos(a) * c.shotSpeed,
            vy: Math.sin(a) * c.shotSpeed,
            radius: c.shotRadius,
            damage: dmg,
            travelLeft: c.shotRange,
            alive: true,
            source: 'boss',
          });
        }
        action(state, boss, 'ring');
      }
      if (ai.phase >= 1 && ai.timerB >= B.walker.volleyInterval) {
        ai.timerB = 0;
        volley(state, boss);
      }
      if (ai.phase >= 2 && ai.timerC >= B.nest_controller.linkInterval) {
        ai.timerC = 0;
        callLinkers(state, boss, B.nest_controller.linkPairs);
      }
      break;
    }
  }
}

/** 챕터 보스가 있으면 그 행동을 진행하고 true (없으면 boss.ts 의 돌진형이 맡는다) */
export function updateChapterBossIfAny(state: RunState, dt: number): boolean {
  const boss = state.boss;
  if (!boss || !boss.ai) return false;
  if (boss.alive) updateChapterBoss(state, boss, dt);
  return true;
}

/**
 * 챕터 보스 등장: 시각(또는 파괴 목표의 구조물이 하나 남았을 때 그 곁), 2부 근원체.
 * 돌진형(profile 없음) 보스는 boss.ts 가 만든다. 처리했으면 true
 */
export function updateChapterBossSpawn(state: RunState): boolean {
  const run = state.chapterRun;
  if (run.stageTick >= 0 && state.tick >= run.stageTick) {
    run.stageTick = -1;
    const pt = spawnPoint(state);
    spawnChapterBoss(state, 'origin', pt.x, pt.y);
    return true;
  }
  const cb = state.chapter.boss;
  if (!cb.enabled || !cb.profile) return false;
  if (state.bossSpawned) return true;
  const atTime = state.tick >= ticks(state, state.balance.run.bossTime);
  const obj = state.objective;
  if (cb.trigger === 'lastStructure' && obj.kind === 'destroy' && obj.structures.length > 0) {
    const left = obj.structures.filter((e) => e.alive);
    if (left.length <= 1 || atTime) {
      // 마지막 구조물 너머(분대 반대쪽)에 내려선다 — 구조물을 돌던 분대와 겹치지 않게 (level-design 측정 제안)
      const p = state.player;
      const near = left[0];
      const dx = near ? near.x - p.x : 1;
      const dy = near ? near.y - p.y : 0;
      const d = Math.hypot(dx, dy) || 1;
      const off = (near?.radius ?? 0) + 120;
      spawnChapterBoss(state, cb.profile, (near?.x ?? p.x) + (dx / d) * off, (near?.y ?? p.y) + (dy / d) * off);
    }
    return true;
  }
  if (atTime) {
    const pt = spawnPoint(state);
    spawnChapterBoss(state, cb.profile, pt.x, pt.y);
  }
  return true;
}

/** 매 틱: 챕터 연결체 생성 일정, 연결, 구역 피해 */
export function updateChapterThreats(state: RunState, dt: number): void {
  const lk = state.chapter.linkers;
  if (lk) {
    const run = state.chapterRun;
    if (run.linkerTick < 0) run.linkerTick = ticks(state, lk.from);
    if (state.tick >= run.linkerTick && !state.sandbox?.spawnPaused) {
      run.linkerTick = state.tick + Math.max(1, ticks(state, lk.interval));
      for (let i = 0; i < lk.pairs; i++) {
        const pt = spawnPoint(state);
        spawnLinkerPair(state, pt.x, pt.y);
      }
    }
  }
  updateLinks(state, dt);
  updateHazards(state, dt);
}

/** 구조물이 적을 내보낸다 (파괴 목표, 03 4.1) */
export function updateStructureSpawns(state: RunState, structures: readonly Enemy[], kind: import('../content/balance').EnemyKind): void {
  const c = state.balance.structure;
  if (state.tick % Math.max(1, ticks(state, c.spawnInterval)) !== 0) return;
  for (const s of structures) {
    if (!s.alive) continue;
    const room = Math.max(0, state.balance.spawn.maxActive - countNormalAlive(state));
    const batch = hordeBatch(state, kind, c.spawnCount);
    const n = Math.min(batch, room);
    for (let i = 0; i < n; i++) {
      const a = (state.tick * 0.618 + s.id + (i * Math.PI * 2) / batch) % (Math.PI * 2);
      const r = s.radius + 24;
      weakenCrowd(state, createEnemy(state, kind, s.x + Math.cos(a) * r, s.y + Math.sin(a) * r));
    }
  }
}
