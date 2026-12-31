// 기갑병 전투 규칙 (강화 병사 계획 09 4절): 슈트 능력, 흔적, 받아 내기, 쓰러짐과 빼내기, 기갑병 없는 작전의 결과 유지.
import { describe, expect, it } from 'vitest';
import { BALANCE, type Balance } from '../src/content/balance';
import { findAbility } from '../src/content/classes';
import { MECH_ABILITIES, mechAbilityIds, mechOptions, type MechSuitTier } from '../src/content/mech';
import { enemyTarget } from '../src/simulation/enemies';
import { mechDamageMul } from '../src/simulation/mech';
import { buildMissionReport } from '../src/simulation/report';
import { step } from '../src/simulation/simulation';
import { damageSoldier } from '../src/simulation/squad';
import type { GameEvent, RunState } from '../src/simulation/state';
import { callDropship } from '../src/simulation/dropship';
import type { DeployedSoldier } from '../src/squad/contract';
import { addEnemy, DT, flyOut, noFire, placeSquad, quietBalance, run, soldier, squadRun } from './helpers';

const mech = (suit: MechSuitTier, picks: string[] = [], opts: Partial<DeployedSoldier> = {}): DeployedSoldier =>
  soldier({ id: 'mech', classId: 'assault', rank: 1, mech: { suit, picks }, ...opts });

/** 총 피해 없이 슈트 능력만 본다 */
const quiet = (mutate?: (b: Balance) => void): Balance =>
  quietBalance((b) => {
    noFire(b);
    mutate?.(b);
  });

/** seconds 동안 진행하며 이벤트를 모은다 */
function record(s: RunState, seconds: number): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    s.events.length = 0;
    step(s);
    out.push(...s.events);
  }
  return out;
}

/** 대원 둘레에 움직이지 않는 튼튼한 적을 놓는다 */
function ring(s: RunState, n: number, dist: number, x = 0, y = 0) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i * Math.PI * 2) / n;
    const e = addEnemy(s, 'chaser', x + Math.cos(a) * dist, y + Math.sin(a) * dist);
    e.speed = 0;
    e.contactDamage = 0;
    e.hp = e.maxHp = 5000;
    return e;
  });
}

function down(s: RunState, i: number): void {
  s.squad[i].invuln = 0;
  damageSoldier(s, s.squad[i], 1e6);
}

describe('기갑병 데이터', () => {
  it('슈트 단계마다 능력 2개가 있고, 병과마다 흔적이 1개다', () => {
    for (const t of [1, 2, 3] as const) expect(mechOptions(t)).toHaveLength(2);
    expect(MECH_ABILITIES.filter((a) => a.trace).map((a) => a.trace)).toEqual(['assault', 'infantry', 'rocketeer', 'heavy', 'sniper', 'support', 'engineer']);
  });

  it('막아서기는 누구나 갖고, 고르지 않은 단계는 첫째 능력, 다른 단계의 능력은 무시한다', () => {
    expect(mechAbilityIds({ suit: 2, picks: ['mech_flamer', 'mech_mines'] }, 'heavy')).toEqual(['mech_guard', 'mech_flamer', 'mech_grenade', 'mech_trace_heavy']);
    for (const a of MECH_ABILITIES) expect(findAbility(a.id)?.name).toBe(a.name);
  });
});

describe('슈트', () => {
  it('체력과 몸집이 크고 느리며, 병과 능력·장비를 잃고 기관포를 든다', () => {
    const base = soldier({ classId: 'heavy', rank: 1, abilities: ['heavy_rocket_launcher'], items: ['medkit'] });
    const s = squadRun(quietBalance(), [base, { ...base, id: 'm', mech: { suit: 3, picks: [] } }]);
    const [a, m] = s.squad;
    expect(m.maxHp).toBe(a.maxHp + BALANCE.mech.suits[3].hp);
    expect(m.radius).toBeGreaterThan(a.radius);
    expect(m.mobility).toBeLessThan(a.mobility);
    expect(m.gun).toBe('rotaryCannon');
    expect(m.abilities).not.toContain('heavy_rocket_launcher');
    expect(m.itemCooldowns).toEqual({});
    expect(m.abilityStates.map((x) => x.id)).toContain('mech_trace_heavy');
  });

  it('단계가 오르면 더 튼튼하고, 기관포는 무기 단계를 따른다', () => {
    const hp = ([1, 2, 3] as const).map((t) => squadRun(quietBalance(), [mech(t)]).squad[0].maxHp);
    expect(hp[0]).toBeLessThan(hp[1]);
    expect(hp[1]).toBeLessThan(hp[2]);
    const dealt = (['conventional', 'laser', 'pulse'] as const).map((weaponTier) => {
      const s = squadRun(quietBalance(), [mech(1, [], { loadout: { weaponTier, armor: 'armor_basic', items: [] } })]);
      const e = ring(s, 1, 200)[0];
      run(s, 3);
      return 5000 - e.hp;
    });
    expect(dealt[0]).toBeGreaterThan(0);
    expect(dealt[1]).toBeGreaterThan(dealt[0]);
    expect(dealt[2]).toBeGreaterThan(dealt[1]);
  });

  it('적이 몰린 쪽 앞에 서고, 적은 조금 더 멀어도 기갑병을 먼저 노린다', () => {
    const s = squadRun(quiet(), [soldier(), soldier({ id: 'b' }), mech(1, [], { id: 'm' })]);
    for (let i = 0; i < 3; i++) Object.assign(addEnemy(s, 'chaser', -250, i * 20), { speed: 0, hp: 5000 });
    run(s, 2);
    const m = s.squad[2];
    expect(m.x - s.player.x).toBeLessThan(-30);
    const at = { x: s.squad[0].x, y: s.squad[0].y - 5 };
    expect(enemyTarget(s, at)).toBe(m);
    down(s, 2);
    expect(enemyTarget(s, at)).toBe(s.squad[0]);
  });
});

describe('기갑병이 여럿일 때', () => {
  it('이웃한 기갑병은 그림(폭 약 60, 머리에서 막대까지 약 90)이 겹치지 않게 벌려 선다', () => {
    const s = squadRun(quiet(), [mech(3, [], { id: 'a' }), mech(3, [], { id: 'b' }), mech(3, [], { id: 'c' }), soldier()]);
    for (let i = 0; i < 3; i++) Object.assign(addEnemy(s, 'chaser', 300, (i - 1) * 20), { speed: 0, hp: 5000 });
    run(s, 3);
    const m = s.squad.slice(0, 3);
    for (const x of m) expect(x.x - s.player.x).toBeCloseTo(BALANCE.mech.front.manyDistance, 0);
    for (const [a, b] of [[0, 1], [1, 2]]) expect(Math.hypot(m[a].x - m[b].x, m[a].y - m[b].y)).toBeGreaterThanOrEqual(90);
  });
});

describe('슈트 능력', () => {
  // 1단계는 화염 방사로 둔다: 주먹이 적을 먼저 밀어내면 다른 능력을 볼 수 없다
  const cases: [string, MechSuitTier, number, number][] = [
    ['mech_charge_punch', 1, 6, 80],
    ['mech_flamer', 1, 6, 80],
    ['mech_grenade', 2, 12, 110],
    ['mech_shock', 3, 6, 90],
  ];
  it.each(cases)('%s 가 저절로 나가 피해를 준다', (id, suit, n, dist) => {
    const s = squadRun(quiet((b) => (b.mech.grenade.minCluster = 2)), [mech(suit, id === 'mech_charge_punch' ? [id] : ['mech_flamer', id])]);
    const es = ring(s, n, dist);
    const ev = record(s, 3);
    expect(ev.some((e) => e.type === 'abilityTriggered' && e.abilityId === id)).toBe(true);
    expect(es.some((e) => e.hp < e.maxHp)).toBe(true);
  });

  it('적이 적으면 돌진 주먹을 아낀다', () => {
    const s = squadRun(quiet(), [mech(1, ['mech_charge_punch'])]);
    ring(s, 2, 80);
    expect(record(s, 2).some((e) => e.type === 'mechPunch')).toBe(false);
  });

  it('충격파에 맞은 적은 잠깐 멈춘다 (보스 제외)', () => {
    const s = squadRun(quiet(), [mech(3, ['mech_flamer', 'mech_shock'])]);
    const es = ring(s, 6, 80);
    record(s, 0.3);
    expect(es.every((e) => (e.fx?.stunLeft ?? 0) > 0)).toBe(true);
  });

  it('기뢰는 켜진 뒤 밟으면 터지고, 정해진 수보다 많이 깔지 않는다', () => {
    const s = squadRun(quiet(), [mech(3, ['mech_mines'])]);
    const es = ring(s, 6, 280); // 앞자리가 62 로 멀어져(18 문서 5절) 300 이면 뒤쪽 적을 세지 못한다
    record(s, 25);
    expect(s.mechFx!.mines.length).toBeLessThanOrEqual(BALANCE.mech.mines.max);
    expect(s.mechFx!.mines.length).toBeGreaterThan(0);
    const mine = s.mechFx!.mines.find((x) => x.armLeft <= 0)!;
    es[0].x = mine.x;
    es[0].y = mine.y;
    const ev = record(s, 0.1);
    expect(ev.some((e) => e.type === 'explosion')).toBe(true);
    expect(es[0].hp).toBeLessThan(es[0].maxHp);
  });

  it('수리 안개는 다친 슈트와 곁의 대원을 회복하고, 다치지 않았으면 쓰지 않는다', () => {
    const s = squadRun(quiet(), [mech(2, ['mech_repair_mist']), soldier({ id: 'b' })]);
    expect(record(s, 1).some((e) => e.type === 'mechMist')).toBe(false);
    s.squad[0].hp = 60;
    s.squad[1].hp = 40;
    record(s, 4);
    expect(s.squad[0].hp).toBeGreaterThan(60);
    expect(s.squad[1].hp).toBeGreaterThan(40);
  });
});

describe('원래 병과의 흔적', () => {
  const pair = (classId: DeployedSoldier['classId']): RunState => {
    const s = squadRun(quiet(), [mech(1, [], { classId }), soldier({ id: 'b' })]);
    s.mechFx!.frontX = 1;
    s.mechFx!.frontY = 0;
    Object.assign(s.squad[0], { x: 50, y: 0 });
    Object.assign(s.squad[1], { x: 0, y: 0 });
    return s;
  };
  it('돌격 = 닿은 적의 피해만 감소', () => {
    const s = pair('assault');
    expect(mechDamageMul(s, s.squad[0], false)).toBeLessThan(1);
    expect(mechDamageMul(s, s.squad[0], true)).toBe(1);
    expect(mechDamageMul(s, s.squad[1], false)).toBe(1);
  });
  it('중화기 = 뒤쪽 대원만 보호', () => {
    const s = pair('heavy');
    expect(mechDamageMul(s, s.squad[1], true)).toBeLessThan(1);
    expect(mechDamageMul(s, s.squad[0], true)).toBe(1);
    s.squad[1].x = 100; // 기갑병보다 앞
    expect(mechDamageMul(s, s.squad[1], true)).toBe(1);
  });
  it('의무 = 주변 모두, 쓰러지면 꺼진다', () => {
    const s = pair('support');
    expect(mechDamageMul(s, s.squad[1], true)).toBeLessThan(1);
    down(s, 0);
    expect(mechDamageMul(s, s.squad[1], true)).toBe(1);
  });
});

describe('쓰러진 기갑병', () => {
  it('업히지 않고, 의무병이 곁에 있으면 일어난다 (작전당 정해진 횟수)', () => {
    const s = squadRun(quiet(), [mech(1), soldier({ id: 'doc', classId: 'support' })]);
    for (let k = 0; k < BALANCE.mech.down.repairs; k++) {
      down(s, 0);
      record(s, 1);
      expect(s.squad[0].state).toBe('downed');
      record(s, BALANCE.mech.down.repairSec);
      expect(s.squad[0].state).toBe('active');
    }
    down(s, 0);
    record(s, 6);
    expect(s.squad[0].mech!.lost).toBe(true); // 더는 일으킬 수 없어 대원만 빼냈다
    expect(s.squad[0].state).toBe('carried');
  });

  it('일으킬 수단이 있는데 멀리 있으면 빼내지 않고 기다린다', () => {
    const s = squadRun(quiet(), [mech(1), soldier({ id: 'b' }), soldier({ id: 'doc', classId: 'support' })]);
    s.squad[2].mobility = 1;
    down(s, 0);
    // 의무병만 멀리 둔다
    for (let i = 0; i < 300; i++) {
      Object.assign(s.squad[2], { x: 600, y: 0 });
      step(s);
    }
    expect(s.squad[0].state).toBe('downed');
    expect(s.squad[0].mech!.lost).toBe(false);
  });

  it('수송기를 부르면 대원만 빼내 데려가고 슈트를 잃는다', () => {
    const s = squadRun(quiet(), [mech(1), soldier({ id: 'b' })]);
    down(s, 0);
    callDropship(s, 'abort');
    const ev = record(s, BALANCE.mech.down.hatchSec + 0.2);
    expect(ev.some((e) => e.type === 'mechEjected' && e.by === 1)).toBe(true);
    flyOut(s);
    const r = buildMissionReport(s).soldiers[0];
    expect(r.outcome).toBe('wounded');
    expect(r.suitLost).toBe(true);
  });

  it('일어나서 돌아오면 슈트를 지킨다', () => {
    const s = squadRun(quiet(), [mech(1), soldier({ id: 'doc', classId: 'support' })]);
    down(s, 0);
    record(s, BALANCE.mech.down.repairSec + 1);
    callDropship(s, 'abort');
    flyOut(s);
    expect(buildMissionReport(s).soldiers[0].suitLost).toBeUndefined();
  });

  it('아무도 오지 않으면 출혈로 전사하고 슈트도 잃는다', () => {
    const s = squadRun(quiet(), [mech(1), soldier({ id: 'b' })]);
    down(s, 0);
    placeSquad(s, 900, 0);
    s.squad[0].x = 0;
    record(s, s.squad[0].bleedMax + 1);
    expect(s.squad[0].state).toBe('dead');
  });
});

describe('기갑병이 없는 작전', () => {
  /** 대원·적·난수 상태를 한 줄로 */
  const print = (s: RunState): string => JSON.stringify([s.tick, s.kills, s.stats, s.rng, s.aimRng, s.squad.map((m) => [m.x, m.y, m.hp, m.ammo]), s.enemies.map((e) => [e.id, e.x, e.y, e.hp])]);
  const play = (b: Balance, seed: number): RunState => {
    const squad = (['assault', 'heavy', 'sniper', 'support'] as const).map((classId, i) => soldier({ id: `s${i}`, classId, rank: 1, aim: 70 }));
    const s = squadRun(b, squad, seed);
    for (let i = 0; i < 60 * 40; i++) {
      s.moveX = Math.sin(i / 90);
      s.moveY = Math.cos(i / 70);
      step(s);
    }
    return s;
  };
  it.each([1, 7])('기갑병 수치를 크게 바꿔도 결과가 같다 (시드 %i)', (seed) => {
    const wild = structuredClone(BALANCE);
    wild.mech.taunt = 9999;
    wild.mech.front.side = 300;
    wild.mech.trace.supportCut = 1;
    wild.mech.shock.damage = 9999;
    wild.squadWeapons.rotaryCannon!.damage = 9999;
    const a = play(BALANCE, seed);
    const b = play(wild, seed);
    expect(a.mechFx).toBeUndefined();
    expect('mech' in a.squad[0]).toBe(false);
    expect(print(b)).toBe(print(a));
  });

  it('기갑병이 있는 작전도 같은 시드면 같은 결과다', () => {
    const go = (): string => {
      const s = squadRun(structuredClone(BALANCE), [mech(3, ['mech_flamer', 'mech_repair_mist', 'mech_mines']), soldier({ id: 'b', aim: 70 })], 5);
      for (let i = 0; i < 60 * 30; i++) step(s);
      return print(s);
    };
    expect(go()).toBe(go());
  });
});
