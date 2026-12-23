// 뱀서 전환 (결정 79, docs/design/15-survivor-shift.md): 스위치, 많은 적, 조각과 레벨, 전술.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { SHIFT, TACTIC_IDS, TACTIC_MAX_RANK, TACTICS, type TacticId } from '../src/content/survivorShift';
import { newCampaign } from '../src/meta';
import { damageEnemy } from '../src/simulation/combat';
import { createSpawn } from '../src/simulation/enemies';
import { storyLaunch } from '../src/simulation/launch';
import { chooseTactic, openTacticChoice, shiftEnabled } from '../src/simulation/shift';
import { hordeScale, shiftBalance, weakenHorde } from '../src/simulation/shiftHorde';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';
import { orbitBladePositions } from '../src/simulation/weapons';
import type { RunLaunch, SurvivorShiftOptions } from '../src/squad/contract';
import { addEnemy, quietBalance, soldier } from './helpers';

const SQUAD = () => [0, 1, 2, 3].map((i) => soldier({ id: `t${i}`, aim: 65 }));
function launch(shift?: SurvivorShiftOptions, threat = 4): RunLaunch {
  return { ...storyLaunch(CHAPTERS[0], 1, SQUAD(), threat), ...(shift ? { survivorShift: shift } : {}) };
}

/** 적이 저절로 나오지 않는 뱀서 전환 런 */
function quietShift(): RunState & { shift: NonNullable<RunState['shift']> } {
  const s = createRunState(1, quietBalance(), launch({}));
  return s as RunState & { shift: NonNullable<RunState['shift']> };
}

/** 원을 그리며 움직이고, 고를 차례면 첫 후보를 고른다 */
function play(s: RunState, sec: number): void {
  for (let i = 0; i < sec * 60 && s.phase !== 'ended'; i++) {
    if (s.phase === 'levelup') chooseTactic(s, 0);
    setMoveInput(s, Math.cos(s.time), Math.sin(s.time));
    step(s);
    if (i % 60 === 0) s.events.length = 0;
  }
}
const print = (s: RunState) => JSON.stringify([s.tick, s.kills, s.stats, s.loot, s.enemies.map((e) => [e.id, e.kind, e.x, e.y, e.hp]), s.squad.map((m) => [m.x, m.y, m.hp, m.ammo, m.kills])]);

/** 전술을 단계만큼 고른 상태로 만든다 */
function learn(s: RunState, id: TacticId, rank: number): void {
  for (let i = 0; i < rank; i++) {
    s.shift!.pendingPicks = 1;
    s.shift!.choices = [id];
    s.phase = 'levelup';
    expect(chooseTactic(s, 0)).toBe(true);
  }
}

describe('스위치', () => {
  it('넣지 않은 런에는 상태가 없고, 모두 끈 런은 같은 시드에서 평소와 똑같다', () => {
    const off = createRunState(7, BALANCE, launch());
    const neutral = createRunState(7, BALANCE, launch({ horde: false, levels: false }));
    expect(off.shift).toBeUndefined();
    expect(neutral.shift).toBeDefined();
    play(off, 100);
    play(neutral, 100);
    expect(off.kills).toBeGreaterThan(20);
    expect(print(neutral)).toBe(print(off));
  }, 20_000); // 캠페인 기본 적 수가 늘어(결정 82) 100초를 두 번 도는 데 오래 걸린다

  it('켠 런도 같은 시드면 같은 결과다', () => {
    const a = createRunState(7, BALANCE, launch({}));
    const b = createRunState(7, BALANCE, launch({}));
    play(a, 60);
    play(b, 60);
    expect(print(a)).toBe(print(b));
    expect(a.shift!.level).toBe(b.shift!.level);
  });

  it('공유 밸런스를 바꾸지 않는다', () => {
    const before = JSON.stringify(BALANCE);
    createRunState(1, BALANCE, launch({}));
    expect(JSON.stringify(BALANCE)).toBe(before);
  });

  it('기지 방어전과 비밀 작전에는 적용하지 않고, 새 캠페인에는 흔적이 없다', () => {
    expect(shiftEnabled(launch({}))).toBe(true);
    expect(shiftEnabled(launch({}), 'covert')).toBe(false);
    expect(shiftEnabled({ ...launch({}), defense: {} as RunLaunch['defense'] })).toBe(false);
    expect(JSON.stringify(newCampaign(1))).not.toContain('survivorShift');
  });
});

describe('많은 적', () => {
  const perSec = (b: typeof BALANCE, kinds: string[]) =>
    b.spawn.schedule.map((g) => {
      const w = Object.entries(g.weights);
      return (g.rate * w.filter(([k]) => kinds.includes(k)).reduce((a, [, v]) => a + v, 0)) / w.reduce((a, [, v]) => a + v, 0);
    });

  it('무리 생성만 배율만큼 늘고 다른 적이 나오는 수는 그대로다', () => {
    const l = launch({});
    const b = shiftBalance(BALANCE, l, CHAPTERS[0]);
    const { rateMul } = hordeScale(l.threat);
    const [h0, h1] = [perSec(BALANCE, ['chaser', 'runner']), perSec(b, ['chaser', 'runner'])];
    const [o0, o1] = [perSec(BALANCE, ['brute', 'spitter']), perSec(b, ['brute', 'spitter'])];
    h0.forEach((v, i) => expect(h1[i]).toBeCloseTo(v * rateMul, 6));
    o0.forEach((v, i) => expect(o1[i]).toBeCloseTo(v, 6));
  });

  it('상한은 600, 벽이 있는 전장은 따로다', () => {
    expect(shiftBalance(BALANCE, launch({}), CHAPTERS[0]).spawn.maxActive).toBe(600);
    expect(shiftBalance(BALANCE, launch({}), { ...CHAPTERS[0], interior: 'ship' }).spawn.maxActive).toBe(SHIFT.horde.wallCap);
  });

  it('무리만 약해진다. 갑주 돌격체·정예·무리장은 그대로다', () => {
    const s = quietShift();
    const hp = { ...s.balance.enemies };
    const from = s.enemies.length;
    const horde = createSpawn(s, 'chaser', 900, 0);
    const brute = createSpawn(s, 'brute', 900, 50);
    const elite = createSpawn(s, 'chaser', 900, 100);
    elite.variant = 'elite';
    const leader = createSpawn(s, 'chaser', 900, 150);
    leader.pack = { leaderId: leader.id, frozen: 0, boosted: false };
    weakenHorde(s, from);
    expect(horde.hp).toBe(Math.max(1, Math.round(hp.chaser.hp * s.shift.hordeHp)));
    expect([brute.hp, elite.hp, leader.hp]).toEqual([hp.brute.hp, hp.chaser.hp, hp.chaser.hp]);
    expect([horde.horde, brute.horde, elite.horde, leader.horde]).toEqual([true, undefined, undefined, undefined]);
  });

  it('배율 표는 사이를 잇고 끝 값에서 멈춘다', () => {
    const st = SHIFT.horde.steps;
    expect(hordeScale(0).rateMul).toBe(st[0].rateMul);
    expect(hordeScale(99).hpMul).toBe(st[st.length - 1].hpMul);
    expect(hordeScale((st[0].threat + st[1].threat) / 2).rateMul).toBeCloseTo((st[0].rateMul + st[1].rateMul) / 2);
  });
});

describe('조각과 분대 레벨', () => {
  it('처치한 적이 조각을 떨어뜨리고, 가까우면 끌려와 경험치가 된다', () => {
    const s = quietShift();
    s.shift.xpNext = 1000;
    damageEnemy(s, addEnemy(s, 'chaser', SHIFT.shard.magnet - 40, 0), 9999);
    damageEnemy(s, addEnemy(s, 'chaser', 2000, 0), 9999);
    expect(s.shift.shards).toHaveLength(2);
    for (let i = 0; i < 60; i++) step(s);
    expect(s.shift.xp).toBe(1);
    expect(s.shift.shards).toHaveLength(1); // 먼 조각은 남는다
  });

  it('상한을 넘으면 가장 먼 조각을 합쳐 총량을 지킨다', () => {
    const s = quietShift();
    const n = SHIFT.shard.maxField + 25;
    for (let i = 0; i < n; i++) damageEnemy(s, addEnemy(s, 'chaser', 1000 + i, 0), 9999);
    const alive = s.shift.shards.filter((g) => g.alive);
    expect(alive).toHaveLength(SHIFT.shard.maxField);
    expect(alive.reduce((a, g) => a + g.value, 0)).toBe(n);
  });

  it('레벨이 오르면 화력·장전·이동이 오르고, 3레벨마다 멈춰서 셋 중 하나를 고른다', () => {
    const s = quietShift();
    s.shift.shards.push({ id: 1, x: s.squad[0].x, y: s.squad[0].y, value: s.shift.xpNext + Math.ceil(s.shift.xpUnit * (1 + SHIFT.level.growth)), alive: true, tick: -1, pulled: true });
    step(s);
    expect(s.shift.level).toBe(3);
    expect(s.phase).toBe('levelup');
    expect(new Set(s.shift.choices).size).toBe(3);
    const tick = s.tick;
    step(s);
    expect(s.tick).toBe(tick); // 고를 때까지 멈춘다
    expect(chooseTactic(s, 5)).toBe(false);
    const id = s.shift.choices[1];
    expect(chooseTactic(s, 1)).toBe(true);
    expect([s.phase, s.shift.tactics[id], s.shift.choices.length]).toEqual(['playing', 1, 0]);
    expect(s.events.map((e) => e.type)).toEqual(expect.arrayContaining(['shardPicked', 'squadLevelUp', 'tacticOffered', 'tacticPicked']));
  });

  it('모두 최고 단계면 멈추지 않는다', () => {
    const s = quietShift();
    for (const id of TACTIC_IDS) s.shift.tactics[id] = TACTIC_MAX_RANK;
    s.shift.pendingPicks = 1;
    openTacticChoice(s);
    expect([s.phase, s.shift.pendingPicks]).toEqual(['playing', 0]);
  });
});

describe('전술', () => {
  it('여섯 개 모두 이름과 단계별 설명이 있다', () => {
    expect(TACTIC_IDS).toHaveLength(6);
    for (const id of TACTIC_IDS) expect(new Set(TACTICS[id].ranks).size).toBe(TACTIC_MAX_RANK);
  });

  it('관통탄: 단계만큼 더 뚫는다', () => {
    const pierceOf = (rank: number) => {
      const s = quietShift();
      learn(s, 'pierce', rank);
      addEnemy(s, 'brute', 200, 0);
      for (let i = 0; i < 120 && s.projectiles.length === 0; i++) step(s);
      return s.projectiles[0].pierceLeft;
    };
    expect(pierceOf(3) - pierceOf(0)).toBe(3);
  });

  it('연쇄 폭발: 처치 자리에서 터지고 정한 깊이에서 멈춘다', () => {
    const s = quietShift();
    learn(s, 'chainBlast', 1);
    s.shift.rng.next = () => 0; // 늘 터진다
    for (let i = 0; i < 6; i++) addEnemy(s, 'chaser', 1200 + i * 50, 0).hp = 1; // 폭발이 옆 적에게만 닿는 간격
    step(s);
    damageEnemy(s, s.enemies[0], 99);
    for (let i = 0; i < 20; i++) step(s);
    expect(s.enemies).toHaveLength(6 - 1 - SHIFT.tactics.chainBlast.maxDepth);
  });

  it('호위 드론: 단계만큼 돈다', () => {
    const s = quietShift();
    expect(orbitBladePositions(s)).toHaveLength(0);
    learn(s, 'escortDrone', 2);
    expect(orbitBladePositions(s)).toHaveLength(2);
  });

  it('충격파: 밀어내고 3단계면 멈춘다. 보스와 구조물은 밀리지 않는다', () => {
    const s = quietShift();
    const e = addEnemy(s, 'brute', 100, 0);
    const rock = addEnemy(s, 'brute', 0, 110);
    rock.fixed = true;
    learn(s, 'shockwave', 3);
    s.weaponTimers.pulse = 0;
    step(s);
    expect(e.x).toBeGreaterThan(150);
    expect(e.fx?.stunLeft).toBeGreaterThan(0);
    expect(rock.y).toBe(110);
  });

  it('급속 장전: 장전이 빨라지고, 3단계면 장전 뒤 연사가 오른다', () => {
    const reload = (rank: number) => {
      const s = quietShift();
      learn(s, 'rapidReload', rank);
      s.squad[0].ammo = 0;
      step(s);
      const t = s.squad[0].reloadTime;
      for (let i = 0; i < t * 60 + 5; i++) step(s);
      return { t, surge: s.shift.surge[0] };
    };
    const [a, b] = [reload(0), reload(3)];
    expect(b.t / a.t).toBeCloseTo(SHIFT.tactics.rapidReload.reloadMul[2], 5);
    expect(a.surge).toBe(0);
    expect(b.surge).toBeGreaterThan(0);
  });

  it('전장 응급: 레벨이 오를 때 회복하고, 3단계면 출혈이 느려진다', () => {
    const s = quietShift();
    learn(s, 'fieldAid', 3);
    const [a, b] = s.squad;
    a.hp = 10;
    b.state = 'downed';
    b.hp = 0;
    b.bleed = 20;
    b.x = b.y = 5000; // 아무도 업지 않게
    s.shift.shards.push({ id: 1, x: a.x, y: a.y, value: s.shift.xpNext, alive: true, tick: -1, pulled: true });
    step(s);
    expect(a.hp).toBeCloseTo(10 + a.maxHp * SHIFT.tactics.fieldAid.healFrac[2], 5);
    expect(20 - b.bleed).toBeCloseTo(SHIFT.tactics.fieldAid.bleedMul[2] / 60, 6);
  });
});
