// 비행체 돌입 목표 (docs/design/11-missions-and-maps.md 3.4) [잠정]: 두 방의 제어반을 끄면 조종실 격문이 열리고,
// 안에 있던 지휘 개체를 쓰러뜨리면 목표 달성이다. 수송기는 들어온 착륙장에 온다. 실내 맵이 있어야 한다.
import type { RaidObjectiveDef } from '../content/chapters';
import { distSq } from '../core/math';
import { CELL, cellCenter, zoneCenter, type InteriorLayout } from '../interior/layout';
import { countNormalAlive, createEnemy, createSpawn } from './enemies';
import { hordeBatch, weakenCrowd } from './horde';
import { createHoldPoint, tickHold, type HoldPoint } from './holdPoint';
import { tickEliteGuard } from './objectives';
import type { Enemy, RunState } from './state';
import { clearSpot, setDoor, setPathGoal } from './walls';

export interface RaidObjectiveState {
  kind: 'raid';
  def: RaidObjectiveDef;
  consoles: HoldPoint[];
  /** 끈 제어반 수 */
  cut: number;
  /** 격문이 열린 틱 (-1 이면 닫힘) */
  openedTick: number;
  /** 지휘 개체가 자리를 떠나 싸우기 시작한 틱. 호위 소환 주기가 여기서 시작한다 (-1 이면 아직) */
  engagedTick: number;
  leader: Enemy | null;
  leaderDown: boolean;
}

export function createRaidState(def: RaidObjectiveDef, toTicks: (seconds: number) => number, layout: InteriorLayout | null): RaidObjectiveState {
  if (!layout) throw new Error('비행체 돌입에는 실내 맵이 있어야 합니다');
  return {
    kind: 'raid',
    def,
    consoles: def.consoles.map(({ zone }) => {
      const c = zoneCenter(layout, zone);
      return createHoldPoint(c.x, c.y, toTicks(def.holdTime));
    }),
    cut: 0,
    openedTick: -1,
    engagedTick: -1,
    leader: null,
    leaderDown: false,
  };
}

/** 지휘 개체가 지키는 자리 (목적지 이름) */
const SEAT = 'raid-seat';
/** 경비는 분대에서 이만큼 떨어진 환기구에서만 나온다. 발밑에서 솟지 않게 [잠정] */
const VENT_GAP = 280;

/** 제어반에 머무는 동안 그 방 환기구에서 경비가 나온다. 분대에서 먼 환기구부터 번갈아 쓴다 (난수 없음) */
function updateAlarm(state: RunState, o: RaidObjectiveState, i: number): void {
  const a = o.def.alarm;
  const every = Math.max(1, Math.round(a.interval / state.balance.run.fixedDt));
  const t = o.consoles[i].ticks;
  if (t % every !== 1 || state.sandbox?.spawnPaused) return;
  const p = state.player;
  const { layout } = state.walls!;
  const vents = layout.spawns
    .filter((s) => o.def.consoles[i].vents.includes(s.id))
    .map((s) => cellCenter(layout, s.cx, s.cy))
    .filter((c) => distSq(c.x, c.y, p.x, p.y) >= VENT_GAP * VENT_GAP);
  const room = state.balance.spawn.maxActive - countNormalAlive(state);
  const n = vents.length > 0 ? Math.min(hordeBatch(state, a.kind, a.count * state.launch.mission.difficulty), room) : 0;
  for (let k = 0; k < n; k++) {
    const c = vents[((t - 1) / every + k) % vents.length];
    weakenCrowd(state, createSpawn(state, a.kind, c.x, c.y));
  }
}

/** 분대가 조종실에 들어왔는가 */
function insideGuard(state: RunState, o: RaidObjectiveState): boolean {
  const { layout } = state.walls!;
  const z = layout.zones.find((v) => v.id === o.def.guardZone);
  if (!z) return true;
  const x0 = layout.originX + z.cx * CELL;
  const y0 = layout.originY + z.cy * CELL;
  return state.squad.some((s) => s.state === 'active' && s.x >= x0 && s.y >= y0 && s.x <= x0 + z.w * CELL && s.y <= y0 + z.h * CELL);
}

function spawnLeader(state: RunState, o: RaidObjectiveState): Enemy {
  const d = o.def.leader;
  const c = zoneCenter(state.walls!.layout, o.def.leaderZone);
  const at = clearSpot(state, c.x, c.y, d.radius);
  const e = createEnemy(state, d.baseKind, at.x, at.y);
  const mul = state.balance.spawn.objectiveHpMul;
  const dmg = state.balance.spawn.threatDamageMul;
  e.hp = e.maxHp = Math.round(d.hp * mul);
  e.speed = d.speed;
  e.contactDamage = Math.round(d.contactDamage * dmg);
  e.radius = d.radius;
  e.commander = true;
  setPathGoal(state.walls!, SEAT, at.x, at.y);
  e.goal = SEAT;
  const shield = Math.round(d.shield.max * mul);
  e.elite = { shield, shieldMax: shield, regenDelay: d.shield.regenDelay, regenRate: d.shield.regenRate, sinceHit: 0 };
  return e;
}

export function updateRaid(state: RunState, o: RaidObjectiveState): void {
  if (o.leaderDown) return;
  if (o.openedTick < 0) {
    for (let i = 0; i < o.consoles.length; i++) {
      const c = o.consoles[i];
      const before = c.ticks;
      const done = tickHold(state, c, o.def.holdRadius);
      if (c.ticks > before) updateAlarm(state, o, i);
      if (!done) continue;
      o.cut += 1;
      state.events.push({ type: 'consoleCut', x: c.x, y: c.y, remaining: o.consoles.length - o.cut });
    }
    if (o.cut < o.consoles.length) return;
    setDoor(state, o.def.door, true);
    o.openedTick = state.tick;
    o.leader = spawnLeader(state, o);
    state.events.push({ type: 'leaderSpawned', x: o.leader.x, y: o.leader.y });
    return;
  }
  const e = o.leader;
  if (!e) return;
  if (!e.alive) {
    o.leaderDown = true;
    state.events.push({ type: 'leaderDown', x: e.x, y: e.y });
    return;
  }
  if (e.goal !== undefined) {
    // 자리를 지키는 동안에는 호위도 부르지 않는다. 분대가 들어오거나 맞으면 싸운다
    if (e.hp === e.maxHp && e.elite!.shield === e.elite!.shieldMax && !insideGuard(state, o)) return;
    e.goal = undefined;
    o.engagedTick = state.tick;
    state.events.push({ type: 'leaderEngaged', x: e.x, y: e.y });
  }
  tickEliteGuard(state, e, o.def.leader.summon, state.tick - o.engagedTick);
}
