// 기갑병의 특색 (docs/design/18-identity-overhaul.md 5절): 앞에서 막고, 막은 힘으로 되받아친다.
import { describe, expect, it } from 'vitest';
import { BALANCE, type Balance } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import type { MechSuitTier } from '../src/content/mech';
import { storyLaunch } from '../src/simulation/launch';
import { onMechBlock } from '../src/simulation/mech';
import { step } from '../src/simulation/simulation';
import { damageSoldier } from '../src/simulation/squad';
import { createRunState, type Enemy, type GameEvent, type RunState } from '../src/simulation/state';
import type { DeployedSoldier } from '../src/squad/contract';
import { addEnemy, DT, noFire, quietBalance, soldier } from './helpers';

const M = BALANCE.mech;

const mech = (suit: MechSuitTier, picks: string[] = [], opts: Partial<DeployedSoldier> = {}): DeployedSoldier =>
  soldier({ id: 'mech', classId: 'assault', rank: 1, mech: { suit, picks }, ...opts });

/** 대원의 총이 피해를 주지 않고 적이 저절로 나오지 않는 런. 캠페인처럼 체력 칸 규칙을 켠다 */
function field(squad: DeployedSoldier[], opt: { cells?: boolean; mutate?: (b: Balance) => void } = {}): RunState {
  const b = quietBalance((x) => {
    noFire(x);
    opt.mutate?.(x);
  });
  const launch = storyLaunch(CHAPTERS[0], 1, squad);
  return createRunState(1, b, opt.cells === false ? launch : { ...launch, hpCells: true }, CHAPTERS[0]);
}

/** 첫 대원의 능력을 이것만 남긴다: 다른 능력이 적을 먼저 밀어내지 않게 */
function only(s: RunState, ...ids: string[]): RunState {
  const m = s.squad[0];
  m.abilityStates = m.abilityStates.filter((a) => ids.includes(a.id));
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
    hit(s);
    hit(s);
    // 맞을 때의 공통 밀어내기를 되돌린다
    front.forEach((e, i) => Object.assign(e, { x: 100, y: -60 + 30 * i }));
    Object.assign(back, { x: -100, y: 0 });
    const ev = record(s, 0.1);
    const [hitEv] = of(ev, 'mechSlam');
    expect(hitEv).toMatchObject({ index: 0, radius: M.guard.radius, half: M.guard.halfAngle, hits: 6 });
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
    hit(s);
    hit(s);
    dummy(s, 100, 0);
    expect(of(record(s, 1), 'mechSlam')).toHaveLength(0);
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
    hit(s);
    hit(s);
    s.squad[0].cells!.guard = -1;
    s.squad[0].hp = 1;
    hit(s);
    expect(s.squad[0].state).toBe('downed');
    expect(of(record(s, 3), 'mechSlam')).toHaveLength(0);
    expect(s.squad[0].mech!.charge).toBe(0);
  });

  it('동료 대신 받아 낼 때처럼 밖에서 불러도 차고, 슈트가 없거나 쓰러진 대원은 아무 일도 없다', () => {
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
