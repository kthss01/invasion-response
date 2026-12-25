// 기갑병의 특색 (docs/design/18-identity-overhaul.md 5절): 앞에서 막고, 막은 힘으로 되받아친다.
import { describe, expect, it } from 'vitest';
import { BALANCE, type Balance } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import type { MechSuitTier } from '../src/content/mech';
import { CELL, cellCenter, InteriorBuilder, type InteriorLayout } from '../src/interior/layout';
import { stunEnemy } from '../src/simulation/crowdControl';
import { storyLaunch } from '../src/simulation/launch';
import { onMechBlock } from '../src/simulation/mech';
import { chooseTactic } from '../src/simulation/shift';
import { setMoveInput, step } from '../src/simulation/simulation';
import { damageSoldier } from '../src/simulation/squad';
import { createRunState, type Enemy, type GameEvent, type RunState } from '../src/simulation/state';
import type { DeployedSoldier } from '../src/squad/contract';
import { addEnemy, DT, noFire, quietBalance, soldier } from './helpers';

const M = BALANCE.mech;

const mech = (suit: MechSuitTier, picks: string[] = [], opts: Partial<DeployedSoldier> = {}): DeployedSoldier =>
  soldier({ id: 'mech', classId: 'assault', rank: 1, mech: { suit, picks }, ...opts });

/** 대원의 총이 피해를 주지 않고 적이 저절로 나오지 않는 런. 캠페인처럼 체력 칸 규칙을 켠다 */
function field(squad: DeployedSoldier[], opt: { cells?: false; mutate?: (b: Balance) => void; interior?: InteriorLayout } = {}): RunState {
  const b = quietBalance((x) => {
    noFire(x);
    opt.mutate?.(x);
  });
  const launch = { ...storyLaunch(CHAPTERS[0], 1, squad), ...(opt.interior ? { interior: opt.interior } : {}) };
  return createRunState(1, b, opt.cells === false ? launch : { ...launch, hpCells: true }, CHAPTERS[0]);
}

/** 오른쪽 벽 가까이에서 시작하는 방. 벽(두께 CELL) 너머에 닫힌 문으로 막힌 방이 하나 더 있다. wall = 벽의 왼쪽 x */
function room(d: DeployedSoldier): { s: RunState; wall: number } {
  const b = new InteriorBuilder(22, 13);
  b.room('a', 2, 2, 10, 9);
  b.room('b', 13, 2, 7, 9);
  b.door({ id: 'mid', cx: 12, cy: 2, w: 1, h: 5, open: false });
  b.spawn('far', 3, 3);
  const s = field([d], { interior: b.build('base', 9, 6) });
  return { s, wall: cellCenter(s.walls!.layout, 12, 6).x - CELL / 2 };
}

/** 첫 대원의 능력을 이것만 남긴다: 다른 능력이 적을 먼저 밀어내지 않게 */
function only(s: RunState, ...ids: string[]): RunState {
  const m = s.squad[0];
  m.abilityStates = m.abilityStates.filter((a) => ids.includes(a.id));
  expect(m.abilityStates).toHaveLength(ids.length);
  return s;
}

/** 움직이지도 해치지도 않는 튼튼한 적 */
function dummy(s: RunState, x: number, y: number, kind: Parameters<typeof addEnemy>[1] = 'chaser'): Enemy {
  return Object.assign(addEnemy(s, kind, x, y), { speed: 0, contactDamage: 0, hp: 5000, maxHp: 5000 });
}

function record(s: RunState, seconds: number): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    s.events.length = 0;
    step(s);
    out.push(...s.events);
  }
  return out;
}

type Of<T extends GameEvent['type']> = Extract<GameEvent, { type: T }>;
const of = <T extends GameEvent['type']>(ev: readonly GameEvent[], type: T): Of<T>[] => ev.filter((e): e is Of<T> => e.type === type);

/** 무적을 풀고 한 번 맞는다. 쌓인 막기는 비워 칸이 닳게 한다 */
function hit(s: RunState, i = 0): void {
  s.squad[i].invuln = 0;
  if (s.squad[i].cells) s.squad[i].cells!.guard = -1;
  damageSoldier(s, s.squad[i], 5);
}

/** 힘이 다 찰 때까지 보호막으로 막아 낸다 (칸은 닳지 않는다) */
function fill(s: RunState): void {
  const m = s.squad[0];
  while (m.mech!.charge < M.guard.charge) {
    m.cells!.shield = 1;
    hit(s);
  }
}

describe('막아서기', () => {
  it('막아도 칸이 닳아도 힘이 하나씩 차고, 막은 순간의 자리와 공격이 온 쪽을 알린다', () => {
    const s = only(field([mech(1)]), 'mech_guard');
    const m = s.squad[0];
    dummy(s, m.x - 60, m.y);
    record(s, DT);
    m.cells!.shield = 1;
    s.events.length = 0;
    hit(s);
    expect(of(s.events, 'cellBlocked')).toHaveLength(1); // 보호막이 막았다
    const [a] = of(s.events, 'mechBlock');
    expect(a).toMatchObject({ index: 0, charge: 1, chargeMax: M.guard.charge });
    expect(a.dirX).toBeLessThan(-0.99);
    hit(s);
    expect(of(s.events, 'cellLost')).toHaveLength(1);
    expect(m.mech!.charge).toBe(2);
    expect(m.abilityStates[0].stacks).toBe(2); // 대원 칸의 아이콘도 같은 수를 보인다
    fill(s);
    hit(s);
    expect(m.mech!.charge).toBe(M.guard.charge); // 넘치지 않는다
  });

  it('체력 칸 규칙이 꺼진 런에서도 맞을 때마다 찬다', () => {
    const s = field([mech(1)], { cells: false });
    hit(s);
    expect(s.squad[0].mech!.charge).toBe(1);
  });

  it('힘이 다 차면 적이 몰린 쪽 반원을 내리쳐 밀어내고 멈춘다. 뒤쪽과 보스는 그대로다', () => {
    const s = only(field([mech(1)]), 'mech_guard');
    const m = s.squad[0];
    const front = [-60, -30, 0, 30, 60].map((y) => dummy(s, 100, y));
    const back = dummy(s, -100, 0);
    const boss = Object.assign(dummy(s, 60, 0), { kind: 'boss' as const });
    fill(s);
    // 맞을 때의 공통 밀어내기를 되돌린다
    front.forEach((e, i) => Object.assign(e, { x: 100, y: -60 + 30 * i }));
    Object.assign(back, { x: -100, y: 0 });
    const ev = record(s, 0.1);
    const [hitEv] = of(ev, 'mechSlam');
    expect(hitEv).toMatchObject({ index: 0, radius: M.guard.radius, half: M.guard.halfAngle, hits: front.length }); // 보스는 밀 수 없어 세지 않는다
    expect(hitEv.dirX).toBeGreaterThan(0.9);
    expect(ev.some((e) => e.type === 'abilityTriggered' && e.abilityId === 'mech_guard')).toBe(true);
    expect(m.mech!.charge).toBe(0);
    for (const e of front) expect(e.fx!.stunLeft).toBeGreaterThan(0.6);
    expect(back.fx?.stunLeft ?? 0).toBe(0);
    expect(boss.fx?.stunLeft ?? 0).toBe(0);
    record(s, 0.4);
    expect(front[2].x).toBeCloseTo(100 + M.guard.push, 0);
    expect([back.x, boss.x]).toEqual([-100, 60]);
  });

  it('앞에 적이 모자라면 힘을 쥐고 기다리고, 다시 내리치기까지 적어도 4초가 걸린다', () => {
    const s = only(field([mech(1)]), 'mech_guard');
    const m = s.squad[0];
    for (const y of [-40, 0, 40]) dummy(s, 100, y);
    m.mech!.charge = M.guard.charge - 1;
    expect(of(record(s, 1), 'mechSlam')).toHaveLength(0); // 덜 찼다
    s.enemies.length = 0;
    fill(s);
    dummy(s, 100, 0);
    expect(of(record(s, 1), 'mechSlam')).toHaveLength(0); // 적이 모자라다
    expect(m.mech!.charge).toBe(M.guard.charge);
    for (const y of [-40, 40]) dummy(s, 100, y);
    const at: number[] = [];
    for (let i = 0; i < 60 * 9; i++) {
      s.events.length = 0;
      step(s);
      if (of(s.events, 'mechSlam').length > 0) at.push(s.time);
      m.mech!.charge = M.guard.charge; // 힘이 늘 차 있어도
      s.enemies.forEach((e, k) => Object.assign(e, { x: 100, y: -40 + 40 * k }));
    }
    expect(at.length).toBe(3);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(4 - 1e-6);
  });

  it('쓰러지면 힘을 잃고 내리치지 않는다', () => {
    const s = only(field([mech(1), soldier({ id: 'b' })]), 'mech_guard');
    for (const y of [-40, 0, 40]) dummy(s, 100, y);
    fill(s);
    s.squad[0].hp = 1;
    hit(s);
    expect(s.squad[0].state).toBe('downed');
    expect(of(record(s, 3), 'mechSlam')).toHaveLength(0);
    expect(s.squad[0].mech!.charge).toBe(0);
  });

  it('동료 대신 받아 낼 때처럼 밖에서 불러도 차고, 슈트가 없는 대원은 아무 일도 없다', () => {
    const s = field([mech(1), soldier({ id: 'b' })]);
    const [m, b] = s.squad;
    onMechBlock(s, m, m.x, m.y + 50);
    expect(m.mech!.charge).toBe(1);
    expect(of(s.events, 'mechBlock')[0].dirY).toBeCloseTo(1, 5);
    onMechBlock(s, b, 0, 0);
    m.mech!.lost = true;
    onMechBlock(s, m, 0, 0);
    expect(of(s.events, 'mechBlock')).toHaveLength(1);
  });
});

describe('돌진 주먹', () => {
  /** 방아쇠가 될 만큼 앞에 모인 적과 돌진을 시작한 런 */
  function charge(s: RunState, at: [number, number][]): Enemy[] {
    only(s, 'mech_charge_punch');
    const list = at.map(([x, y]) => dummy(s, x, y));
    for (let i = 0; i < 12 && !s.squad[0].mech!.dash; i++) step(s);
    expect(s.squad[0].mech!.dash).not.toBeNull();
    return list;
  }

  it('지나는 길의 적을 치고 옆으로 헤친 뒤, 끝에서 크게 내리쳐 밀어낸다', () => {
    const s = field([mech(1)]);
    const m = s.squad[0];
    record(s, 0.5); // 앞자리에 선다
    // 떠나는 자리 양옆 둘(길 폭에 걸친다), 방아쇠를 채울 앞쪽 둘, 등 뒤 하나
    const [up, down, a, b, off] = charge(s, [[m.x, 24], [m.x, -24], [m.x + 140, 30], [m.x + 140, -30], [m.x - 130, 0]]);
    const start = { x: m.x, y: m.y };
    const dir = { x: m.mech!.dash!.dirX, y: m.mech!.dash!.dirY };
    expect(dir.x).toBeGreaterThan(0.95);
    const ev: GameEvent[] = [];
    while (m.mech!.dash) ev.push(...record(s, DT));
    const punch = of(ev, 'mechPunch')[0];
    expect(punch).toMatchObject({ index: 0, radius: M.punch.radius, width: M.punch.width, dirX: dir.x, dirY: dir.y });
    expect(Math.hypot(punch.x - punch.x0, punch.y - punch.y0)).toBeCloseTo(M.punch.distance, 3);
    expect([punch.x0, punch.y0]).toEqual([start.x, start.y]);
    // 떠난 자리의 적: 길 피해만 한 번 (끝자리에서는 이미 멀다)
    expect([up, down].map((e) => e.maxHp - e.hp)).toEqual([M.punch.pathDamage, M.punch.pathDamage]);
    expect(off.hp).toBe(off.maxHp);
    // 끝자리: 큰 피해
    for (const e of [a, b]) expect(e.maxHp - e.hp).toBeGreaterThanOrEqual(M.punch.damage);
    record(s, 0.4);
    expect(up.y).toBeCloseTo(24 + M.punch.pathPush * 0.8, 0);
    expect(down.y).toBeCloseTo(-24 - M.punch.pathPush * 0.8, 0);
    for (const e of [a, b]) expect(Math.hypot(e.x - punch.x, e.y - punch.y)).toBeGreaterThan(M.punch.push);
  });

  it('달리는 동안 쓰러지면 내리치지 않는다', () => {
    const s = field([mech(1), soldier({ id: 'b' })]);
    charge(s, [[100, 0], [100, 20], [100, -20], [120, 0]]);
    record(s, DT);
    s.squad[0].hp = 0;
    s.squad[0].state = 'downed';
    expect(of(record(s, 1), 'mechPunch')).toHaveLength(0);
    expect(s.squad[0].mech!.dash).toBeNull();
  });

  it('벽 앞에서 멈추고 그 자리를 친다', () => {
    const { s, wall } = room(mech(1));
    const m = s.squad[0];
    expect(wall - m.x).toBeLessThan(M.punch.distance - 40);
    const near = charge(s, [[wall - 30, m.y], [wall - 30, m.y + 20], [wall - 30, m.y - 20], [wall - 50, m.y]]);
    const ev: GameEvent[] = [];
    while (m.mech!.dash) ev.push(...record(s, DT));
    const punch = of(ev, 'mechPunch')[0];
    expect(wall - punch.x).toBeGreaterThan(0);
    expect(wall - punch.x).toBeLessThan(m.radius * 2);
    record(s, 0.4);
    for (const o of [m, ...near]) expect(s.walls!.grid.blockedAt(o.x, o.y)).toBe(false); // 밀려난 적도 벽을 뚫지 않는다
  });
});

describe('앞자리', () => {
  it('앞으로 나가 서고, 그 자리에서 쓰러져도 가운데에 선 의무병이 일으키고 동료가 빼낼 수 있다', () => {
    const at = (mate: Partial<DeployedSoldier>): RunState => {
      const s = field([mech(1), soldier({ id: 'b', ...mate })]);
      record(s, 1);
      expect(s.squad[0].x - s.player.x).toBeCloseTo(M.front.distance, 0);
      s.squad[0].hp = 0;
      s.squad[0].state = 'downed';
      return s;
    };
    const doc = at({ classId: 'support' });
    record(doc, M.down.repairSec + 0.5);
    expect(doc.squad[0].state).toBe('active');
    const mate = at({ classId: 'heavy' });
    record(mate, M.down.hatchSec + 0.5);
    expect(mate.squad[0].mech!.lost).toBe(true);
  });
});

describe('유탄', () => {
  const G = M.grenade;

  it('3발을 0.18초 간격으로 쏘고 떨어지는 자리를 옆으로 벌린다. 능력 발동은 한 번이다', () => {
    const s = only(field([mech(2, ['mech_grenade'])]), 'mech_grenade');
    const m = s.squad[0];
    record(s, 0.5);
    const mid = m.x + 200;
    const list = [[0, 0], [10, 8], [10, -8], [0, 60], [0, -60]].map(([x, y]) => dummy(s, mid + x, y));
    const at: number[] = [];
    const ev: GameEvent[] = [];
    for (let i = 0; i < 90; i++) {
      const e = record(s, DT);
      if (of(e, 'mechGrenade').length > 0) at.push(s.time);
      ev.push(...e);
    }
    const shots = of(ev, 'mechGrenade');
    expect(shots.map((e) => [e.shot, e.of])).toEqual([[1, G.shots], [2, G.shots], [3, G.shots]]);
    for (const i of [1, 2]) expect(Math.abs(at[i] - at[i - 1] - G.gapSec)).toBeLessThan(DT + 1e-9);
    const gap = (i: number): number => Math.hypot(shots[i].tx - shots[0].tx, shots[i].ty - shots[0].ty);
    expect([gap(1), gap(2)]).toEqual([expect.closeTo(G.spread, 3), expect.closeTo(G.spread, 3)]);
    expect(Math.hypot(shots[1].tx - shots[2].tx, shots[1].ty - shots[2].ty)).toBeCloseTo(G.spread * 2, 3);
    expect(ev.filter((e) => e.type === 'abilityTriggered' && e.abilityId === 'mech_grenade')).toHaveLength(1);
    expect(of(ev, 'explosion')).toHaveLength(G.shots);
    expect(list[0].maxHp - list[0].hp).toBe(G.damage * 3); // 가운데는 세 발을 모두 맞는다
    expect(list[3].maxHp - list[3].hp).toBeLessThan(G.damage * 3); // 가장자리는 덜 맞는다
    expect(list[3].hp).toBeLessThan(list[3].maxHp);
  });

  it('쏘다가 쓰러지면 남은 발은 나가지 않는다', () => {
    const s = only(field([mech(2, ['mech_grenade']), soldier({ id: 'b' })]), 'mech_grenade');
    for (const y of [-20, 0, 20, 40]) dummy(s, 200, y);
    let n = 0;
    for (let i = 0; i < 60 && n === 0; i++) n += of(record(s, DT), 'mechGrenade').length;
    expect(n).toBe(1);
    s.squad[0].hp = 0;
    s.squad[0].state = 'downed';
    expect(of(record(s, 1), 'mechGrenade')).toHaveLength(0);
    expect(s.squad[0].mech!.volley).toBeNull();
  });
});

describe('수리 안개', () => {
  const crew = (cells?: false): RunState => only(field([mech(2, ['mech_repair_mist']), soldier({ id: 'b' }), soldier({ id: 'c' })], { cells }), 'mech_repair_mist');
  const mists = (ev: readonly GameEvent[]): number => of(ev, 'mechMist').length;

  it('아무도 다치지 않았으면 쓰지 않고, 동료가 1칸만 닳아도 나가 바로 채운다. 기갑병은 2칸, 막기는 없다', () => {
    const s = crew();
    const [m, b, c] = s.squad;
    expect(mists(record(s, 2))).toBe(0);
    b.hp -= 1;
    const ev = record(s, 0.2);
    expect(mists(ev)).toBe(1);
    expect(ev.some((e) => e.type === 'abilityTriggered' && e.abilityId === 'mech_repair_mist')).toBe(true);
    expect(of(ev, 'cellHealed').map((e) => [e.index, e.cells])).toEqual([[1, 1]]);
    // 안개가 남아 있는 동안 다친 대원도 한 번씩 채운다
    m.hp -= 3;
    c.hp -= 2;
    const later = record(s, 0.2);
    expect(of(later, 'cellHealed').map((e) => [e.index, e.cells])).toEqual([[0, M.mist.suitCells], [2, M.mist.cells]]);
    expect(of([...ev, ...later], 'shieldGained')).toHaveLength(0);
    expect(s.squad.map((x) => x.cells!.shield)).toEqual([0, 0, 0]);
    // 같은 안개로 두 번 채우지 않고, 다음 안개는 20초 뒤다
    expect(of(record(s, 17), 'cellHealed')).toHaveLength(0);
    expect(mists(record(s, 3))).toBe(1);
  });

  it('체력 칸 규칙이 꺼진 런은 1칸만큼의 HP 를 채운다', () => {
    const s = crew(false);
    const per = BALANCE.hpCells.hpPerCell;
    const b = s.squad[1];
    b.hp -= per - 1;
    expect(mists(record(s, 1))).toBe(0);
    b.hp -= 10;
    const before = b.hp;
    expect(mists(record(s, 0.2))).toBe(1);
    expect(b.hp).toBe(before + per);
  });

  it('멀리 있는 대원만 다쳤으면 아낀다', () => {
    const s = crew();
    const b = s.squad[1];
    b.hp -= 1;
    for (let i = 0; i < 60; i++) {
      Object.assign(b, { x: 400, y: 0 });
      s.events.length = 0;
      step(s);
      expect(mists(s.events)).toBe(0);
    }
  });
});

describe('기뢰 살포', () => {
  const N = M.mines;

  it('앞쪽에 5개를 부채꼴 벽으로 뿌리고 10개를 넘기지 않는다', () => {
    const s = only(field([mech(3, ['mech_mines'])]), 'mech_mines');
    const m = s.squad[0];
    record(s, 0.5);
    for (const y of [-60, -20, 20, 60]) dummy(s, m.x + 300, y);
    const ev: GameEvent[] = [];
    for (let i = 0; i < 30 && of(ev, 'mechMineLaid').length === 0; i++) ev.push(...record(s, DT));
    const laid = of(ev, 'mechMineLaid');
    expect(laid).toHaveLength(N.count);
    for (const e of laid) {
      expect(Math.hypot(e.x - m.x, e.y - m.y)).toBeCloseTo(N.distance, 3);
      expect((e.x - m.x) * e.dirX + (e.y - m.y) * e.dirY).toBeCloseTo(N.distance, 3); // 파편은 바깥쪽
      expect(e.dirX).toBeGreaterThan(0.5); // 모두 적이 오는 쪽
    }
    // 이웃한 기뢰 사이로 적이 지나가면 하나는 밟는다
    for (let i = 1; i < laid.length; i++) expect(Math.hypot(laid[i].x - laid[i - 1].x, laid[i].y - laid[i - 1].y)).toBeLessThan((N.triggerRadius + 12) * 2);
    record(s, 25);
    expect(s.mechFx!.mines.length).toBeLessThanOrEqual(N.max);
  });

  it('밟히면 파편이 바깥쪽 부채꼴로만 튀고, 폭발 이벤트에 방향·길이·각도가 있다', () => {
    const s = only(field([mech(3, ['mech_mines'])]), 'mech_mines');
    s.mechFx!.mines.push({ id: 1, x: 300, y: 0, dirX: 1, dirY: 0, armLeft: 0, left: 9, owner: 0 });
    const step1 = dummy(s, 300, 0);
    const out = dummy(s, 300 + N.length - 10, 0);
    const inside = dummy(s, 300 - N.radius - 40, 0);
    const side = dummy(s, 300, N.radius + 40);
    const beyond = dummy(s, 300 + N.length + 40, 0);
    s.squad[0].abilityStates[0].cooldownLeft = 9; // 새 기뢰는 뿌리지 않는다
    const ev = record(s, DT * 2);
    expect(of(ev, 'explosion')).toEqual([{ type: 'explosion', x: 300, y: 0, radius: N.radius, cone: { dirX: 1, dirY: 0, length: N.length, half: N.halfAngle } }]);
    expect([step1, out].map((e) => e.maxHp - e.hp)).toEqual([N.damage, N.damage]);
    for (const e of [inside, side, beyond]) expect(e.hp).toBe(e.maxHp);
    expect(s.mechFx!.mines).toHaveLength(0);
  });
});

describe('전기 충격파', () => {
  const K = M.shock;

  it('둘레의 적을 1.8초 멈추고 해치지 못하게 한다. 보스는 피해만 받고 멈추지 않는다', () => {
    const s = only(field([mech(3, ['mech_shock'])]), 'mech_shock');
    const m = s.squad[0];
    record(s, 0.5);
    const list = [0, 1, 2, 3, 4, 5].map((i) => dummy(s, m.x + Math.cos(i) * 80, m.y + Math.sin(i) * 80));
    const boss = Object.assign(dummy(s, m.x - 90, m.y), { kind: 'boss' as const });
    const far = dummy(s, m.x + K.radius + 40, m.y);
    const ev: GameEvent[] = [];
    for (let i = 0; i < 30 && of(ev, 'mechShock').length === 0; i++) ev.push(...record(s, DT));
    const [shock] = of(ev, 'mechShock');
    expect(shock).toMatchObject({ index: 0, radius: K.radius, sec: K.stunSec });
    for (const e of [...list, boss]) expect(e.maxHp - e.hp).toBe(K.damage);
    for (const e of list) {
      expect(e.fx!.stunLeft).toBeGreaterThan(K.stunSec - 0.1);
      expect(e.fx!.blindLeft).toBeGreaterThan(K.stunSec - 0.1);
    }
    expect([boss.fx?.stunLeft ?? 0, far.fx?.stunLeft ?? 0]).toEqual([0, 0]);
    // 전기 줄기: 기갑병에서 시작해 맞은 적의 자리만 한 번씩 잇는다
    const spots = [...list, boss].map((e) => `${e.x},${e.y}`);
    const seen: string[] = [];
    for (const arc of shock.arcs) {
      expect(arc.slice(0, 2)).toEqual([shock.x, shock.y]);
      expect(arc.length).toBeGreaterThanOrEqual(4);
      for (let i = 2; i < arc.length; i += 2) seen.push(`${arc[i]},${arc[i + 1]}`);
    }
    expect([...seen].sort()).toEqual([...spots].sort());
  });

  it('막 풀려난 적은 다시 멈추지 않는다', () => {
    const s = only(field([mech(3, ['mech_shock'])]), 'mech_shock');
    const list = [0, 1, 2, 3, 4, 5].map((i) => dummy(s, Math.cos(i) * 60, Math.sin(i) * 60));
    for (const e of list) stunEnemy(s, e, 0.05);
    record(s, 0.3);
    expect(list.every((e) => e.hp < e.maxHp && (e.fx!.stunLeft ?? 0) === 0)).toBe(true);
  });
});

describe('작전 전체', () => {
  /** 캠페인처럼 체력 칸과 뱀서 전환을 켠 작전에 고른 능력이 서로 다른 기갑병 둘 */
  function battle(seed: number, seconds: number): { s: RunState; ev: GameEvent[] } {
    const squad = [
      mech(3, ['mech_charge_punch', 'mech_grenade', 'mech_mines']),
      mech(3, ['mech_flamer', 'mech_repair_mist', 'mech_shock'], { id: 'mech2', classId: 'heavy' }),
      soldier({ id: 'b', classId: 'sniper', aim: 70 }),
      soldier({ id: 'c', classId: 'support', aim: 70 }),
    ];
    const s = createRunState(seed, structuredClone(BALANCE), { ...storyLaunch(CHAPTERS[2], seed, squad), threat: 6, hpCells: true, survivorShift: {} }, CHAPTERS[2]);
    const ev: GameEvent[] = [];
    for (let i = 0; i < seconds * 60 && s.phase !== 'ended'; i++) {
      if (s.phase === 'levelup') chooseTactic(s, 0);
      setMoveInput(s, Math.cos(s.time * 0.4) * 0.6, Math.sin(s.time * 0.4) * 0.6);
      s.events.length = 0;
      step(s);
      ev.push(...s.events.filter((e) => e.type.startsWith('mech') || e.type === 'explosion'));
    }
    return { s, ev };
  }

  it('모든 능력이 나가고, 같은 시드 두 번이 이벤트의 자리까지 같다', () => {
    const [a, b] = [battle(3, 45), battle(3, 45)];
    for (const t of ['mechBlock', 'mechSlam', 'mechPunch', 'mechGrenade', 'mechMineLaid', 'mechMist', 'mechShock'] as const) expect(of(a.ev, t).length, t).toBeGreaterThan(0);
    const text = JSON.stringify(a.ev);
    expect(text).not.toContain('null'); // 0 으로 나눈 자리나 방향이 없다
    expect(JSON.stringify(b.ev)).toBe(text);
    const print = (s: RunState): string => JSON.stringify([s.tick, s.kills, s.rng, s.squad.map((m) => [m.x, m.y, m.hp, m.mech]), s.enemies.map((e) => [e.id, e.x, e.y, e.hp])]);
    expect(print(b.s)).toBe(print(a.s));
  }, 60_000);

  it('벽 너머의 적에는 몸으로 쓰는 무장을 쓰지 않는다', () => {
    for (const picks of [['mech_charge_punch', 'mech_grenade', 'mech_shock'], ['mech_flamer', 'mech_grenade', 'mech_shock']]) {
      const { s, wall } = room(mech(3, picks));
      const m = s.squad[0];
      record(s, 0.5);
      for (const y of [-40, -20, 0, 20, 40, 60]) dummy(s, wall + CELL + 14, m.y + y);
      m.mech!.charge = M.guard.charge;
      const near = s.enemies.filter((e) => Math.hypot(e.x - m.x, e.y - m.y) < M.shock.triggerRadius);
      expect(near.length).toBeGreaterThanOrEqual(M.shock.triggerCount); // 거리만 보면 모두 방아쇠가 된다
      expect(record(s, 1).filter((e) => e.type === 'abilityTriggered')).toEqual([]);
      // 같은 편에 나타나면 쓴다
      for (const y of [-40, -20, 0, 20, 40, 60]) dummy(s, m.x - 60, m.y + y);
      expect(record(s, 1).filter((e) => e.type === 'abilityTriggered').length).toBeGreaterThan(0);
    }
  });

  it('슈트를 잃은 뒤에는 막아서기도 다른 능력도 나가지 않는다', () => {
    const s = field([mech(3, ['mech_flamer', 'mech_grenade', 'mech_shock']), soldier({ id: 'b' }), soldier({ id: 'c' })]);
    const m = s.squad[0];
    m.mech!.repairsLeft = 0;
    m.hp = 1;
    hit(s);
    expect(m.state).toBe('downed');
    record(s, M.down.hatchSec + 0.5);
    expect(m.mech!.lost).toBe(true);
    // 다시 일어난 대원(구급 키트 따위)이라도 슈트의 힘은 없다
    Object.assign(m, { state: 'active', hp: 2, carriedBy: -1 });
    s.squad.forEach((x) => (x.carrying = -1));
    for (let i = 0; i < 10; i++) dummy(s, m.x + Math.cos(i) * 70, m.y + Math.sin(i) * 70);
    hit(s);
    const ev = record(s, 6);
    expect(ev.filter((e) => e.type.startsWith('mech') || (e.type === 'abilityTriggered' && e.index === 0))).toEqual([]);
    expect(m.mech!.charge).toBe(0);
  });
});

describe('화염 방사', () => {
  const F = M.flamer;

  it('멀리까지 태우고, 불길이 지나간 자리 셋이 남아 뒤에 온 적을 태운다', () => {
    const s = only(field([mech(1, ['mech_flamer'])]), 'mech_flamer');
    const m = s.squad[0];
    record(s, 0.5);
    const list = [-30, -10, 10, 30].map((y) => dummy(s, m.x + 100, y));
    const far = dummy(s, m.x + 200, 0);
    record(s, 0.5);
    expect(m.mech!.flameLeft).toBeGreaterThan(0);
    expect(far.hp).toBeLessThan(far.maxHp);
    record(s, 2.4);
    expect(m.mech!.flameLeft).toBe(0);
    const fires = s.squadFx.fires;
    expect(fires.map((f) => Math.round(f.x - m.x))).toEqual(F.scorch.at);
    for (const f of fires) expect(f).toMatchObject({ radius: F.scorch.radius, owner: 0 });
    // 불길이 멎은 뒤에 가운데 자리로 들어온 적
    for (const e of [...list, far]) e.alive = false;
    const late = dummy(s, fires[1].x, fires[1].y);
    record(s, 1);
    expect(late.hp).toBeLessThan(late.maxHp);
    record(s, F.scorch.sec);
    expect(s.squadFx.fires).toHaveLength(0);
  });

  it('불탄 자리는 벽을 넘지 않는다', () => {
    const { s, wall } = room(mech(1, ['mech_flamer']));
    only(s, 'mech_flamer');
    const m = s.squad[0];
    for (const y of [-30, -10, 10, 30]) dummy(s, wall - 20, m.y + y);
    let n = 0;
    for (let i = 0; i < 60 * 3; i++) {
      step(s);
      for (const f of s.squadFx.fires) expect(f.x).toBeLessThan(wall);
      n = Math.max(n, s.squadFx.fires.length);
    }
    expect(n).toBe(F.scorch.at.length);
  });

  it('뿜다가 쓰러지면 멎고 자리를 더 남기지 않는다', () => {
    const s = only(field([mech(1, ['mech_flamer']), soldier({ id: 'b' })]), 'mech_flamer');
    for (const y of [-30, -10, 10, 30]) dummy(s, 120, y);
    record(s, 0.2);
    expect(s.squad[0].mech!.flameLeft).toBeGreaterThan(0);
    s.squad[0].hp = 0;
    s.squad[0].state = 'downed';
    record(s, 2);
    expect(s.squad[0].mech!.flameLeft).toBe(0);
    expect(s.squadFx.fires).toHaveLength(0);
  });
});
