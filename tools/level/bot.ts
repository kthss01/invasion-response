// 레벨 디자인 측정용 봇 (결정 53). tools/balance.sim.ts 의 봇과 같은 판단을 하되 환경 변수 대신 성향(BotStyle)을 받는다.
// - standard: 기존 봇과 같은 수치. 매 틱 판단하므로 회피가 사람보다 빠르다.
// - still: 가만히 서 있는 하한. 목표를 이뤄 수송기가 올 때까지 움직이지 않고 소형 장비도 쓰지 않는다. 서 있기만 해도 이기는지 본다 (결정 100).
// - novice: 처음 하는 사람에 가까운 하한. 0.4초마다만 판단을 바꾸고, 적이 더 가까이 와야 피하고, 소형 장비를 쓰지 않는다.
// - timid: 무리를 뚫고 들어가지 못하는 사람 (결정 98 측정용 가정). 0.6초마다 판단하고, 무리가 가까이 붙으면 보스나 확보할 대상을 버리고 무리에서 달아난다.
import { activeRelay } from '../../src/simulation/covert/defend';
import { coreExposed } from '../../src/simulation/defuse';
import { distSq } from '../../src/core/math';
import { queueCommand } from '../../src/simulation/commands';
import { broodTarget } from '../../src/simulation/gear';
import { densestEnemy, itemBlockReason, itemSlots, medkitPatient } from '../../src/simulation/items';
import { setMoveInput } from '../../src/simulation/simulation';
import type { CovertObjectiveState } from '../../src/simulation/covert';
import { urgentDevice } from '../../src/simulation/defend';
import { dropshipEta } from '../../src/simulation/dropship';
import { squadSpeed } from '../../src/simulation/squad';
import type { RunState } from '../../src/simulation/state';
import type { WallsState } from '../../src/simulation/walls';
import { PathField } from '../../src/interior/field';

export type BotStyleId = 'standard' | 'novice' | 'timid' | 'still';

interface BotStyle {
  reactTicks: number; // 이동 판단을 바꾸는 간격
  avoid: number; // 적을 피하기 시작하는 거리
  useItems: boolean;
  /** radius 안의 적이 count 이상이면 목표를 버리고 달아난다 (수송기가 온 뒤와 쓰러진 대원을 구할 때는 빼고) */
  flee?: { count: number; radius: number };
}

export const BOT_STYLES: Record<BotStyleId, BotStyle> = {
  standard: { reactTicks: 1, avoid: 100, useItems: true },
  novice: { reactTicks: 24, avoid: 70, useItems: false },
  still: { reactTicks: 24, avoid: 70, useItems: false },
  timid: { reactTicks: 36, avoid: 70, useItems: false, flee: { count: 4, radius: 170 } },
};

const AVOID_WEIGHT = 60;
const BOSS_RING = 260; // 보스와 유지하는 거리
const LZ_ORBIT = 160; // 수송기 비행 중 착륙 구역 둘레 선회 반경
const LZ_NEAR = 220; // 착륙 뒤 이 거리 안이면 회피 없이 한가운데로
const EXTRACT_AVOID = 0.25;
/** 수송기로 갈 때 피하는 힘의 상한 (목표로 가는 힘이 1). 적 수만큼 더해지는 힘에 밀려 수백 마리 앞에서 수송기를 등지고 달아나지 않게 한다 */
const EXTRACT_PUSH_MAX = 0.8;
const LZ_FAR = 450; // 착륙 전에도 이보다 멀어지면 상한을 걸어 되돌아온다
const ELITE_RING = 80; // 포획 대상 선회 거리
const LEADER_RING = 200; // 비행체의 지휘 개체와 두는 거리
const HOLD_AVOID = 0.1; // 확보 중 회피 배율
const STRUCTURE_RING = 200; // 구조물을 쏘며 도는 거리
const HOLD_ORBIT = 0.55; // 머무는 구역 안에서 도는 반경 (구역 반경에 대한 비율)
const BOSS_CLEAR = 110; // 목표로 가는 동안 보스 몸과 두는 거리
const HAZARD_MARGIN = 40;
const HAZARD_PUSH = 0.05;
const LOOT_REACH = 400;
const ITEM_CLUSTER = 6;
const DEVICE_ORBIT = 120; // 기지 방어전: 장치 둘레를 도는 반경
const INDOOR_AVOID = 0.5; // 좁아서 덜 피한다

const routes = new WeakMap<WallsState, PathField>();
const step = { x: 0, y: 0 };

/** 실내 이동 판단을 쓰는가. 기지 방어전은 따로 맞춘 판단(moveBot 의 defend)을 쓴다 */
const usesInsideMove = (s: RunState): boolean => s.walls !== null && s.objective.kind !== 'defend';

/** 실내 맵에서 목표가 벽에 가려 있으면 그리로 가는 길 방향, 곧장 갈 수 있거나 벽이 없으면 null */
function routeTo(s: RunState, x: number, y: number): { x: number; y: number } | null {
  if (!s.walls || !usesInsideMove(s) || s.walls.grid.clearWide(s.player.x, s.player.y, x, y, 14)) return null;
  let field = routes.get(s.walls);
  if (!field) routes.set(s.walls, (field = new PathField(s.walls.grid)));
  field.update(x, y);
  return field.direction(s.player.x, s.player.y, step) ? step : null;
}

const DIRS = Array.from({ length: 16 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 8), y: Math.sin((i * Math.PI) / 8) }));
const LOOK = 110; // 한 번에 내다보는 거리
/**
 * 실내 맵의 이동: 막히지 않은 16방향 가운데, 가고 싶은 쪽이면서 적과 먼 쪽을 고른다.
 * 열린 전장의 회피 벡터를 그대로 쓰면 벽 구석으로 물러나 갇힌다
 */
function moveInside(s: RunState, wantX: number, wantY: number, avoid: number, weight: number): void {
  const p = s.player;
  const grid = s.walls!.grid;
  const near = s.enemies.filter((e) => e.alive && !e.suppressed && distSq(e.x, e.y, p.x, p.y) < 360 * 360);
  let best = { x: 0, y: 0 };
  let top = -Infinity;
  for (const d of DIRS) {
    let reach = LOOK;
    while (reach > 20 && !grid.clearWide(p.x, p.y, p.x + d.x * reach, p.y + d.y * reach, 14)) reach -= 30;
    if (reach <= 20) continue;
    const x = p.x + d.x * reach;
    const y = p.y + d.y * reach;
    let danger = 0;
    for (const e of near) danger += (e.elite ? 3 : 1) * Math.max(0, 1 - (Math.hypot(e.x - x, e.y - y) - e.radius) / (avoid * (e.elite ? 2 : 1.4)));
    for (const sh of s.enemyShots) danger += Math.max(0, 1 - Math.hypot(sh.x - x, sh.y - y) / avoid);
    const score = d.x * wantX + d.y * wantY - danger * weight + (reach / LOOK) * 0.3;
    if (score > top) {
      top = score;
      best = d;
    }
  }
  move(s, best.x, best.y);
}

function move(s: RunState, x: number, y: number): void {
  const l = Math.hypot(x, y);
  setMoveInput(s, l > 0 ? x / l : 0, l > 0 ? y / l : 0);
}

/** 적·적 탄 회피 벡터 (가까울수록 강하게) */
function avoidVector(s: RunState, avoid: number): { x: number; y: number } {
  let ax = 0;
  let ay = 0;
  const push = (x: number, y: number, r: number, w: number): void => {
    const dx = s.player.x - x;
    const dy = s.player.y - y;
    const d2 = dx * dx + dy * dy;
    const rr = avoid + r;
    if (d2 < rr * rr && d2 > 0) {
      ax += (dx / d2) * w;
      ay += (dy / d2) * w;
    }
  };
  for (const e of s.enemies) if (e.alive && !e.suppressed && e.kind !== 'boss') push(e.x, e.y, e.radius, 1);
  for (const sh of s.enemyShots) push(sh.x, sh.y, sh.radius, 1.5);
  // 예고된 구역 피해(포격·정신 파동): 안에 있으면 중심에서 멀어진다
  for (const h of s.hazards) {
    const dx = s.player.x - h.x;
    const dy = s.player.y - h.y;
    const d = Math.hypot(dx, dy);
    if (d < h.radius + HAZARD_MARGIN && d > 0) {
      ax += (dx / d) * HAZARD_PUSH;
      ay += (dy / d) * HAZARD_PUSH;
    }
  }
  return { x: ax, y: ay };
}

/** 목표가 없을 때: 가까운 적을 피하고, 보스가 있으면 거리를 두고 돌고, 안전하면 전리품을 줍는다 */
function freeBot(s: RunState, style: BotStyle): void {
  if (usesInsideMove(s)) return moveInside(s, 0, 0, style.avoid, 1);
  const av = avoidVector(s, style.avoid);
  if (av.x !== 0 || av.y !== 0) return move(s, av.x, av.y);
  const boss = s.boss && s.boss.alive ? s.boss : null;
  if (boss) {
    const dx = s.player.x - boss.x;
    const dy = s.player.y - boss.y;
    const d = Math.hypot(dx, dy) || 1;
    const radial = (BOSS_RING - d) / BOSS_RING;
    return move(s, (dx / d) * radial * 3 - dy / d, (dy / d) * radial * 3 + dx / d);
  }
  let best: { x: number; y: number } | null = null;
  let bd = LOOT_REACH * LOOT_REACH;
  for (const g of [...s.loot.drops, ...(s.shift?.shards ?? [])]) {
    if (!g.alive) continue;
    const d = distSq(g.x, g.y, s.player.x, s.player.y);
    if (d < bd) {
      bd = d;
      best = g;
    }
  }
  move(s, best ? best.x - s.player.x : 0, best ? best.y - s.player.y : 0);
}

/** 비밀 작전: 요원 → 가까운 신호기 → 장치 곁 → 본부의 방 순서로 간다. 구역은 요원까지 들어오게 안쪽을 돈다 */
function covertGoal(s: RunState, o: CovertObjectiveState): { x: number; y: number; stopAt: number; orbit?: number } | null {
  const p = s.player;
  const near = <T extends { x: number; y: number }>(list: readonly T[]): T | null => list.reduce<T | null>((a, b) => (!a || distSq(b.x, b.y, p.x, p.y) < distSq(a.x, a.y, p.x, p.y) ? b : a), null);
  if (o.mode === 'extract') {
    if (o.hideout) return { x: o.hideout.x, y: o.hideout.y, stopAt: 0 };
    const q = near(o.points.filter((k) => !k.done));
    return q ? { x: q.x, y: q.y, stopAt: 0, orbit: 30 } : null;
  }
  if (o.mode === 'defend') {
    const r = activeRelay(o);
    return r ? { x: r.x, y: r.y, stopAt: 0, orbit: 50 } : null;
  }
  if (o.stage === 0) {
    const b = near((s.rival?.beacons ?? []).filter((k) => k.on));
    return b ? { x: b.x, y: b.y, stopAt: 0, orbit: STRUCTURE_RING } : null;
  }
  if (o.stage === 1) return { x: o.room.x, y: o.room.y, stopAt: 0 };
  if (o.stage === 3) return { x: o.hall.x, y: o.hall.y, stopAt: 0 };
  // 싸울 때는 가까운 응답회에 붙는다 (물러나는 사람은 쫓지 않는다)
  const e = near(s.enemies.filter((k) => k.alive && k.rival && !k.rival.fleeing));
  return e ? { x: e.x, y: e.y, stopAt: 0, orbit: 200 } : null;
}

/** 필요한 만큼 모은 뒤 남은 조각 (잔해 지대): 수송기가 닿기 전에 주워 돌아올 수 있는 것 가운데 가장 가까운 것. 피해 다니는 몫으로 3할을 남긴다 */
function sparePiece(s: RunState, lz: { x: number; y: number }): { x: number; y: number; stopAt: number } | null {
  const o = s.objective;
  if (o.kind !== 'recover' || o.collected < o.need) return null;
  const reach = dropshipEta(s) * squadSpeed(s) * 0.7;
  let best: { x: number; y: number } | null = null;
  let bd = Infinity;
  for (const d of o.debris) {
    const go = Math.hypot(d.x - s.player.x, d.y - s.player.y);
    if (d.collected || go >= bd || go + Math.hypot(d.x - lz.x, d.y - lz.y) > reach) continue;
    bd = go;
    best = d;
  }
  return best && { x: best.x, y: best.y, stopAt: 0 };
}

/** 맵의 물건 (19 문서 5.2절): 이 거리 안이면 목표보다 먼저 들른다. 응급 키트는 다쳤을 때만, 부술 물건은 아주 가까울 때만 */
const SUPPLY_REACH = 480;
const PROP_REACH = 260;
function supplyGoal(s: RunState): { x: number; y: number; stopAt: number } | null {
  const run = s.shift?.supply;
  if (!run) return null;
  const p = s.player;
  const hurt = s.squad.some((m) => m.state === 'active' && m.hp < m.maxHp);
  const spots = [
    ...run.drops.map((d) => ({ x: d.x, y: d.y, reach: SUPPLY_REACH })),
    ...run.items.filter((i) => i.kind !== 'medkit' || hurt).map((i) => ({ x: i.x, y: i.y, reach: SUPPLY_REACH })),
    ...run.props.map((q) => ({ x: q.x, y: q.y, reach: PROP_REACH })),
  ];
  let best: { x: number; y: number } | null = null;
  let bd = Infinity;
  for (const q of spots) {
    const d = distSq(q.x, q.y, p.x, p.y);
    if (d <= q.reach * q.reach && d < bd) [best, bd] = [q, d];
  }
  return best && { x: best.x, y: best.y, stopAt: 0 };
}

function moveBot(s: RunState, style: BotStyle): void {
  const p = s.player;
  const o = s.objective;
  let goal: { x: number; y: number; stopAt: number; orbit?: number } | null = null;
  let avoidWeight = AVOID_WEIGHT;
  let pushMax = Infinity;
  const freeHands = s.squad.some((m) => m.state === 'active' && m.carrying < 0);
  const downed = freeHands ? s.squad.find((m) => m.state === 'downed') : undefined;
  // 보스가 남은 채 시간 초과 수송기가 오는 중이면 착륙 전까지 보스전을 잇는다
  const holdBoss = o.kind === 'survive' && s.dropship?.phase === 'inbound' && !s.bossDefeated;
  if (style.flee && !downed && !s.extraction && !usesInsideMove(s)) {
    const { count, radius } = style.flee;
    let n = 0;
    for (const e of s.enemies) if (e.alive && !e.suppressed && e.kind !== 'boss' && distSq(e.x, e.y, p.x, p.y) <= radius * radius) n++;
    if (n >= count) {
      const away = avoidVector(s, radius);
      return move(s, away.x, away.y);
    }
  }
  if (downed) {
    goal = { x: downed.x, y: downed.y, stopAt: 0 };
    avoidWeight *= 0.3;
  } else if (s.extraction && !holdBoss) {
    const landed = !s.dropship || s.dropship.phase !== 'inbound';
    goal = { x: s.extraction.x, y: s.extraction.y, stopAt: 0, ...(landed ? {} : { orbit: LZ_ORBIT }) };
    const away = Math.hypot(p.x - s.extraction.x, p.y - s.extraction.y);
    if (landed || away > LZ_FAR) pushMax = EXTRACT_PUSH_MAX;
    if (landed) avoidWeight *= away <= LZ_NEAR ? 0 : EXTRACT_AVOID;
    const spare = sparePiece(s, s.extraction);
    if (spare) {
      goal = spare;
      pushMax = Infinity; // 돌아갈 시간이 남았으니 평소처럼 피해 다닌다
    }
  } else if (o.kind === 'recover') {
    let bd = Infinity;
    for (const d of o.debris) {
      const dd = distSq(d.x, d.y, p.x, p.y);
      if (!d.collected && dd < bd) {
        bd = dd;
        goal = { x: d.x, y: d.y, stopAt: 0 };
      }
    }
  } else if (o.kind === 'capture' && o.target?.alive) {
    const t = o.target;
    goal = t.suppressed ? { x: t.x, y: t.y, stopAt: o.def.holdRadius * 0.5 } : { x: t.x, y: t.y, stopAt: 0, orbit: ELITE_RING };
    if (t.suppressed) avoidWeight *= HOLD_AVOID;
  } else if (o.kind === 'rescue' && o.following < (o.def.evac ? o.civilians.filter((c) => c.state !== 'dead').length : o.def.required)) {
    // 가까운 시민부터 데려온다. 필요한 인원을 채우면 보스전으로 넘어간다
    let bd = Infinity;
    for (const c of o.civilians) {
      const dd = distSq(c.x, c.y, p.x, p.y);
      if (c.state === 'waiting' && dd < bd) {
        bd = dd;
        goal = { x: c.x, y: c.y, stopAt: 0 };
      }
    }
  } else if (o.kind === 'destroy') {
    let bd = Infinity;
    for (const e of o.structures) {
      const dd = distSq(e.x, e.y, p.x, p.y);
      if (e.alive && dd < bd) {
        bd = dd;
        goal = { x: e.x, y: e.y, stopAt: 0, orbit: STRUCTURE_RING };
      }
    }
  }
  if (!goal && o.kind === 'escort' && !o.arrived && !o.failed) {
    // 차량 둘레를 돌다가, 막힌 곳이 가까워지면 먼저 가서 치운다 (차량이 멈추지 않게 호위 범위 안에서)
    const v = o.vehicle;
    const b = o.blocks.find((n) => !n.done);
    const near = b && b.at - v.traveled < o.def.escortRadius;
    goal = near ? { x: b.x, y: b.y, stopAt: 0, orbit: o.def.clearRadius * HOLD_ORBIT } : { x: v.x + o.dirX * 40, y: v.y + o.dirY * 40, stopAt: 0, orbit: 110 };
  }
  if (!goal && o.kind === 'defuse' && !o.failed && !o.core.done) {
    // 가장 가까운 전원 장치부터, 다 껐으면 본체. 구역 안에서는 가장자리를 돌며 버틴다
    let best = coreExposed(o) ? o.core : null;
    if (!best) for (const n of o.nodes) if (!n.done && (!best || distSq(n.x, n.y, p.x, p.y) < distSq(best.x, best.y, p.x, p.y))) best = n;
    if (best) goal = { x: best.x, y: best.y, stopAt: 0, orbit: o.def.holdRadius * HOLD_ORBIT };
  }
  if (!goal && o.kind === 'covert' && !o.failed && !o.done) goal = covertGoal(s, o);
  // 중기관총은 멈춰야 정확하다(거치). 중화기병이 셋 이상이면 돌지 않고 자리를 잡는다
  if (goal?.orbit && o.kind === 'covert' && s.squad.filter((m) => m.state === 'active' && m.classId === 'heavy').length >= 3) goal = { x: goal.x, y: goal.y, stopAt: goal.orbit + 20 };
  if (!goal && o.kind === 'defend' && s.walls) {
    // 이번 막에서 맞고 있는 장치, 아니면 뚫리는 곳의 장치 곁을 돈다
    const t = urgentDevice(s, o) ?? o.devices.find((x) => x.key)!;
    goal = { x: t.x, y: t.y, stopAt: 0, orbit: DEVICE_ORBIT };
    avoidWeight *= INDOOR_AVOID;
    // 다른 방이면 장치로 가는 길을 따라간다
    const way = { x: 0, y: 0 };
    if (!s.walls.grid.clearWide(p.x, p.y, t.x, t.y, 24) && s.walls.goals.get(t.id)?.field.direction(p.x, p.y, way)) goal = { x: p.x + way.x * 100, y: p.y + way.y * 100, stopAt: 0 };
  }
  if (!goal && o.kind === 'raid' && !o.leaderDown) {
    if (o.hatch && !o.hatch.done) goal = { x: o.hatch.x, y: o.hatch.y, stopAt: 0, orbit: o.def.hatch!.holdRadius * HOLD_ORBIT };
    else if (o.leader) goal = { x: o.leader.x, y: o.leader.y, stopAt: 0, orbit: LEADER_RING };
    else {
      let best = null;
      for (const n of o.consoles) if (!n.done && (!best || distSq(n.x, n.y, p.x, p.y) < distSq(best.x, best.y, p.x, p.y))) best = n;
      if (best) goal = { x: best.x, y: best.y, stopAt: 0, orbit: o.def.holdRadius * HOLD_ORBIT };
    }
  }
  // 물건: 쓰러진 대원, 후송, 확보 중일 때는 들르지 않는다
  if (!downed && !s.extraction && !(o.kind === 'capture' && o.target?.suppressed) && o.kind !== 'defend') goal = supplyGoal(s) ?? goal;
  if (!goal) return freeBot(s, style);
  const av = avoidVector(s, style.avoid);
  // 목표로 가는 길에 보스가 있으면 몸으로 부딪히지 않게 비켜 간다 (목표가 없을 때는 freeBot 이 거리를 둔다)
  if (s.boss?.alive) {
    const bx = p.x - s.boss.x;
    const by = p.y - s.boss.y;
    const bd = Math.hypot(bx, by);
    if (bd > 0 && bd < s.boss.radius + BOSS_CLEAR) {
      av.x += (bx / bd) * HAZARD_PUSH;
      av.y += (by / bd) * HAZARD_PUSH;
    }
  }
  const dx = goal.x - p.x;
  const dy = goal.y - p.y;
  const d = Math.hypot(dx, dy) || 1;
  let gx = 0;
  let gy = 0;
  const way = routeTo(s, goal.x, goal.y);
  if (way) {
    gx = way.x;
    gy = way.y;
  } else if (goal.orbit) {
    const radial = (d - goal.orbit) / goal.orbit;
    gx = (dx / d) * radial * 3 - dy / d;
    gy = (dy / d) * radial * 3 + dx / d;
  } else if (d > goal.stopAt) {
    gx = dx / d;
    gy = dy / d;
  }
  const gl = Math.hypot(gx, gy) || 1;
  if (usesInsideMove(s)) return moveInside(s, gx / gl, gy / gl, style.avoid, Math.min(1, avoidWeight / AVOID_WEIGHT));
  const push = Math.min(avoidWeight, pushMax / Math.max(1e-9, Math.hypot(av.x, av.y)));
  move(s, gx / gl + av.x * push, gy / gl + av.y * push);
}

/**
 * 소형 장비 (0.5초마다, 초보 봇은 1.5초마다): 밀집 지점에 폭발물, 넓게 몰리면 섬광탄, 둘러싸이면 연막·자극제, 위급한 대원에게 구급 키트.
 * 한 번에 한 대원만 쓴다 (Q·E 를 누르는 사람처럼).
 */
function itemBot(s: RunState, every: number): void {
  if (s.tick % every !== 0) return;
  const count = (x: number, y: number, r: number): number => s.enemies.filter((e) => e.alive && distSq(x, y, e.x, e.y) <= r * r).length;
  for (const m of s.squad) {
    if (m.state !== 'active') continue;
    for (const slot of itemSlots(m)) {
      if (itemBlockReason(s, m, slot.slot, true) !== null) continue;
      let use = false;
      if (slot.itemId === 'stealth_smoke') use = count(s.player.x, s.player.y, 220) >= 15;
      else if (slot.itemId === 'flashbang') use = count(s.player.x, s.player.y, 200) >= 12;
      else if (slot.itemId === 'deploy_plate') {
        // 분대 곁까지 온 무리나, 쏘는 적이 여럿일 때
        const c = densestEnemy(s, m);
        use = !!c && (count(s.player.x, s.player.y, 200) >= 12 || s.enemies.filter((e) => e.alive && e.ranged && distSq(m.x, m.y, e.x, e.y) <= 400 * 400).length >= 3);
      } else if (slot.itemId === 'brood_inhibitor') {
        // 숙주·번식체가 보이거나 무리가 몰려 있을 때
        const c = broodTarget(s, m);
        const d = c ?? densestEnemy(s, m, s.balance.gear.mist.radius);
        use = !!c || (!!d && count(d.x, d.y, s.balance.gear.mist.radius) >= 15);
      } else if (slot.kind === 'throw') {
        const c = densestEnemy(s, m);
        if (c) use = c.kind === 'boss' || count(c.x, c.y, s.balance.grenade.radius) >= ITEM_CLUSTER;
      } else if (slot.kind === 'medkit') {
        const t = medkitPatient(s, m);
        use = !!t && (t.state !== 'active' ? !t.stabilized : t.hp < t.maxHp * 0.5);
      } else if (slot.kind === 'self') {
        use = count(m.x, m.y, 200) >= 15;
      }
      if (use) {
        queueCommand(s, { type: 'useItem', soldier: m.id, slot: slot.slot, target: slot.itemId === 'stealth_smoke' ? { x: s.player.x, y: s.player.y } : null });
        return;
      }
    }
  }
}

/** 한 틱의 봇 판단. step() 앞에 부른다 */
export function levelBot(s: RunState, id: BotStyleId, items?: boolean): void {
  const style = BOT_STYLES[id];
  if (id === 'still' && !s.dropship && !s.extraction) setMoveInput(s, 0, 0);
  else if (s.tick % style.reactTicks === 0) moveBot(s, style);
  if (items ?? style.useItems) itemBot(s, id === 'standard' ? 30 : 90);
  // 서 있는 대원이 모두 누군가를 업고 있으면 싸울 수 없으니 탈출을 요청한다
  if (!s.dropship && !s.extraction) {
    const active = s.squad.filter((m) => m.state === 'active');
    if (active.length > 0 && active.every((m) => m.carrying >= 0)) queueCommand(s, { type: 'requestExtraction' });
  }
}
