// 뱀서 전환 (결정 79, docs/design/15-survivor-shift.md): 스위치, 많은 적, 조각과 레벨, 전술.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS, validateChapter } from '../src/content/chapters';
import { SHIFT, TACTIC_IDS, TACTIC_MAX_RANK, TACTICS, type TacticId } from '../src/content/survivorShift';
import { newCampaign } from '../src/meta';
import { damageEnemy } from '../src/simulation/combat';
import { createSpawn } from '../src/simulation/enemies';
import { storyLaunch } from '../src/simulation/launch';
import { chooseTactic, openTacticChoice, shiftEnabled } from '../src/simulation/shift';
import { expectedHorde, hordeLootMul, hordeRateMul, hordeSegmentMul, hordeScale, shiftBalance, softenShot, softenTouch, surrounded, touchGuard, weakenHorde } from '../src/simulation/shiftHorde';
import { damageSoldier } from '../src/simulation/squad';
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
    const rateMul = hordeRateMul(BALANCE, l, CHAPTERS[0]);
    expect(rateMul).toBeGreaterThan(3);
    // 배율이 바뀌는 시각에서 구간이 나뉘므로, 나뉜 구간마다 그 시각이 들어 있던 원래 구간과 견준다
    const from = (i: number) => BALANCE.spawn.schedule.findIndex((g) => g.from <= b.spawn.schedule[i].from && g.to > b.spawn.schedule[i].from);
    const [h0, h1] = [perSec(BALANCE, ['chaser', 'runner']), perSec(b, ['chaser', 'runner'])];
    const [o0, o1] = [perSec(BALANCE, ['brute', 'spitter']), perSec(b, ['brute', 'spitter'])];
    expect(h1.length).toBeGreaterThan(h0.length);
    h1.forEach((v, i) => expect(v).toBeCloseTo(h0[from(i)] * hordeSegmentMul(b.spawn.schedule[i], rateMul), 6));
    o1.forEach((v, i) => expect(v).toBeCloseTo(o0[from(i)], 6));
    // 시작 구간은 openMul 만큼, 뒤로 갈수록 surge 만큼 더 나온다
    expect([0, 60, ...SHIFT.horde.surge.map(([t]) => t)].map((t) => hordeSegmentMul({ from: t }, 10) / 10)).toEqual([SHIFT.horde.openMul, 1, ...SHIFT.horde.surge.map(([, m]) => m)]);
  });

  it('전리품 비율: 뒤로 갈수록 느는 무리만큼만 그 시각부터 낮아지고, 처음에는 그대로다', () => {
    const s = createRunState(1, BALANCE, launch({}, 7));
    const e = addEnemy(s, 'chaser', 300, 0);
    e.horde = true;
    const [[at, mul]] = SHIFT.horde.surge;
    const first = hordeLootMul(s, e);
    expect(first).toBeCloseTo(s.shift!.hordeShare);
    s.time = at + 1;
    expect(hordeLootMul(s, e)).toBeCloseTo(first / mul);
  });

  it('시작 구간이 길면 둘로 나누고, 시작하자마자 무리가 한꺼번에 나온다', () => {
    const base = structuredClone(BALANCE);
    base.spawn.schedule = [{ from: 0, to: 100, rate: 1, weights: { chaser: 1 } }];
    const l = launch({});
    const rateMul = hordeRateMul(base, l, CHAPTERS[0]);
    const sch = shiftBalance(base, l, CHAPTERS[0]).spawn.schedule;
    expect(sch.map((g) => [g.from, g.to])).toEqual([[0, SHIFT.horde.openSec], [SHIFT.horde.openSec, 100]]);
    expect(sch[0].rate).toBeCloseTo(rateMul * SHIFT.horde.openMul, 6);
    expect(sch[1].rate).toBeCloseTo(rateMul, 6);
    const s = createRunState(1, BALANCE, l);
    step(s);
    expect(s.enemies.length).toBeGreaterThanOrEqual(SHIFT.horde.openBurst);
  });

  it('쓰러뜨린 무리는 탄을 막지 않는다. 정한 횟수를 넘거나 끈 런에서는 막는다', () => {
    const fire = (on: boolean) => {
      const s = createRunState(1, quietBalance(), launch(on ? {} : undefined));
      const row = [120, 150, 180, 210, 240].map((x) => {
        const e = addEnemy(s, 'chaser', s.player.x + x, s.player.y);
        e.hp = 1;
        if (on) e.horde = true;
        return e;
      });
      for (let i = 0; i < 120 && s.projectiles.length === 0; i++) step(s);
      if (s.shift) s.shift.hordeRate = 2;
      const shot = s.projectiles[0];
      s.projectiles.length = 0;
      row.forEach((e) => ((e.alive = true), (e.hp = 1)));
      Object.assign(shot, { x: s.player.x + 90, y: row[0].y, vx: 600, vy: 0, travelLeft: 400, pierceLeft: 0, hitIds: [], passed: undefined, alive: true });
      s.projectiles.push(shot);
      for (const m of s.squad) Object.assign(m, { fireTimer: 99, burstLeft: 0 });
      const before = s.kills;
      for (let i = 0; i < 30 && shot.alive; i++) step(s);
      return s.kills - before;
    };
    expect(fire(true)).toBe(1 + SHIFT.horde.passThrough);
    expect(fire(false)).toBe(1);
  });

  it('체력 칸과 함께 켜면 닿은 피해는 가끔만 칸을 깎는다. 보스는 그대로다', () => {
    const lost = (kind: 'horde' | 'brute' | 'boss') => {
      const s = createRunState(1, quietBalance(), { ...launch({}), threat: 1, hpCells: true });
      const m = s.squad[0];
      const e = addEnemy(s, kind === 'horde' ? 'chaser' : 'brute', m.x, m.y);
      if (kind === 'horde') e.horde = true;
      if (kind === 'boss') e.kind = 'boss';
      s.shift!.hordeRate = 2;
      m.cells!.shield = 0; // 첫 작전이 주는 보호막은 뺀다
      m.hp = 2; // 칸이 줄어든 뒤부터 막기가 크게 쌓인다
      const before = m.hp;
      for (let i = 0; i < 2; i++) {
        m.invuln = 0;
        softenTouch(s, m, e);
        damageSoldier(s, m, 5);
      }
      return before - m.hp;
    };
    expect([lost('horde'), lost('brute'), lost('boss')]).toEqual([1, 1, 2]);
  });

  it('포위: 후반 작전에서 한자리에 오래 서 있으면 접촉을 덜 막고, 움직이거나 수송기를 부르면 풀린다', () => {
    const make = (threat: number) => {
      const s = createRunState(1, quietBalance(), { ...launch({}, threat), hpCells: true });
      s.shift!.hordeRate = 5; // 적이 저절로 나오지 않게 하면 많은 적도 꺼진 것으로 센다
      return s;
    };
    const { sec, guardMul } = SHIFT.horde.surround;
    const stand = (s: RunState, t: number) => { for (let i = 0; i < t * 60; i++) step(s); };
    const early = make(3);
    stand(early, sec + 1);
    expect(surrounded(early)).toBe(false);
    const s = make(7);
    stand(s, sec - 1);
    expect(surrounded(s)).toBe(false);
    stand(s, 2);
    expect(surrounded(s)).toBe(true);
    const e = addEnemy(s, 'chaser', 400, 0);
    const m = s.squad[0];
    softenTouch(s, m, e);
    expect(m.cells!.soft).toBeCloseTo(touchGuard(7, m.hp, e.horde === true) * guardMul);
    setMoveInput(s, 1, 0);
    stand(s, 1);
    expect(surrounded(s)).toBe(false);
  });

  it('챕터 6·7에서는 탄도 가끔 막는다. 다른 챕터, 보스의 탄, 칸이 없는 런은 그대로다 (결정 92)', () => {
    const lost = (chapter: number, opt: { boss?: true; hpCells?: false } = {}) => {
      const l: RunLaunch = { ...storyLaunch(CHAPTERS[chapter - 1], 1, SQUAD(), 7), survivorShift: {}, ...(opt.hpCells === false ? {} : { hpCells: true as const }) };
      const s = createRunState(1, BALANCE, l);
      const m = s.squad[0];
      const shot = { x: m.x, y: m.y, vx: 0, vy: 0, radius: 6, damage: 7, travelLeft: 10, alive: true, ...(opt.boss ? { source: 'boss' as const } : {}) };
      if (!m.cells) {
        softenShot(s, m, shot);
        return 0;
      }
      m.cells.shield = 0;
      m.mods.damageReduction = 0;
      m.hp = 2; // 첫 발에 1칸으로 준 다음부터 크게 막는다
      let n = 0;
      for (let i = 0; i < 2 && m.state === 'active'; i++) {
        m.invuln = 0;
        softenShot(s, m, shot);
        damageSoldier(s, m, shot.damage, true);
        n = 2 - (m.state === 'active' ? m.hp : 0);
      }
      return n;
    };
    expect([lost(6), lost(7)]).toEqual([1, 1]);
    expect([lost(1), lost(5), lost(7, { boss: true })]).toEqual([2, 2, 2]);
    expect(lost(7, { hpCells: false })).toBe(0);
    expect(CHAPTERS.filter((c) => c.shotGuard).map((c) => c.number)).toEqual([6, 7]);
    for (const c of CHAPTERS) expect(validateChapter(c, BALANCE)).toEqual([]);
    expect(validateChapter({ ...CHAPTERS[5], shotGuard: [0.3, 0.5, 0] }, BALANCE)).toHaveLength(1);
  });

  it('돌파체의 예고와 간격은 체력 칸과 함께 켠 런에서만 길어진다', () => {
    const at = (l: RunLaunch) => shiftBalance(BALANCE, l, CHAPTERS[4]).breaker;
    expect(at(launch({}))).toEqual(BALANCE.breaker);
    expect(at({ ...launch({}), hpCells: true })).toEqual({ ...BALANCE.breaker, ...SHIFT.horde.cellBreaker });
    expect(SHIFT.horde.cellBreaker.aimTime).toBeGreaterThan(BALANCE.breaker.aimTime);
  });

  it('닿을 때 쌓이는 막기는 남은 칸이 적을수록 크고, 위협도 사이를 곧게 잇는다', () => {
    const rows = SHIFT.horde.cellGuard;
    for (const r of rows) for (const horde of [true, false]) {
      const g = [1, 2, 3].map((n) => touchGuard(r.threat, n, horde));
      expect(g).toEqual(horde ? r.horde : r.other);
      expect(g[0]).toBeGreaterThan(g[1]);
      expect(g[1]).toBeGreaterThanOrEqual(g[2]);
      expect(g[0]).toBeLessThan(1); // 늘 막는 대원은 없다
    }
    for (let i = 1; i < rows.length; i++) expect(touchGuard((rows[i - 1].threat + rows[i].threat) / 2, 2, true)).toBeCloseTo((rows[i - 1].horde[1] + rows[i].horde[1]) / 2);
    expect(touchGuard(0, 1, true)).toBe(rows[0].horde[0]);
    expect(touchGuard(99, 5, true)).toBe(rows[rows.length - 1].horde[2]);
  });

  it('상한은 정한 값이고, 벽이 있는 전장은 따로다', () => {
    expect(shiftBalance(BALANCE, launch({}), CHAPTERS[0]).spawn.maxActive).toBe(SHIFT.horde.cap);
    expect(shiftBalance(BALANCE, launch({}), { ...CHAPTERS[0], interior: 'ship' }).spawn.maxActive).toBe(SHIFT.horde.wallCap);
  });

  it('무리만 약해진다. 갑주 돌격체·정예·무리장은 그대로다', () => {
    const s = quietShift();
    Object.assign(s.shift, { hordeRate: 3, hordeHp: 0.4, hordeDamage: 0.5 });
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
    expect(hordeScale(0).total).toBe(st[0].total);
    expect(hordeScale(99).hpMul).toBe(st[st.length - 1].hpMul);
    expect(hordeScale((st[0].threat + st[1].threat) / 2).total).toBeCloseTo((st[0].total + st[1].total) / 2);
  });

  it('원래 무리가 많은 작전은 배율이 낮아져 총수가 같다. 이미 목표보다 많으면 늘리지 않는다', () => {
    const l = launch({});
    const busy = structuredClone(BALANCE);
    for (const g of busy.spawn.schedule) g.rate *= 1.5;
    expect(expectedHorde(BALANCE) * hordeRateMul(BALANCE, l, CHAPTERS[0])).toBeCloseTo(hordeScale(l.threat).total, 6);
    expect(expectedHorde(busy) * hordeRateMul(busy, l, CHAPTERS[0])).toBeCloseTo(hordeScale(l.threat).total, 6);
    for (const g of busy.spawn.schedule) g.rate *= 1000;
    expect(hordeRateMul(busy, l, CHAPTERS[0])).toBe(1);
  });

  it('많은 적만 끈 런은 캠페인의 무리 배율만큼 필요 경험치가 는다', () => {
    const l = launch({ horde: false });
    const s = createRunState(3, BALANCE, l);
    const count = s.balance.spawn.horde.count;
    expect(count).toBeGreaterThan(1);
    const plain = structuredClone(s.balance);
    plain.spawn.horde.count = 1;
    expect(expectedHorde(s.balance)).toBeCloseTo(expectedHorde(plain) * count, 6);
    // 많은 적을 켠 런에는 캠페인 배율이 걸리지 않는다
    expect(createRunState(3, BALANCE, launch({})).balance.spawn.horde.count).toBe(1);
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

  it('레벨이 오르면 화력·장전·이동이 오르고, 멈춰서 셋 중 하나를 고른다', () => {
    const s = quietShift();
    s.shift.shards.push({ id: 1, x: s.squad[0].x, y: s.squad[0].y, value: s.shift.xpNext, alive: true, tick: -1, pulled: true });
    step(s);
    expect(s.shift.level).toBe(2);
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
  it('지원 화기 열하나와 강화 여덟에 모두 이름과 단계별 설명이 있다', () => {
    expect(TACTIC_IDS).toHaveLength(19);
    expect(new Set(TACTIC_IDS.map((id) => TACTICS[id].name)).size).toBe(19);
    for (const id of TACTIC_IDS) expect(new Set(TACTICS[id].ranks).size).toBe(TACTIC_MAX_RANK);
  });

  it('철갑탄: 단계만큼 더 뚫는다', () => {
    const pierceOf = (rank: number) => {
      const s = quietShift();
      learn(s, 'pierce', rank);
      addEnemy(s, 'brute', 200, 0);
      for (let i = 0; i < 120 && s.projectiles.length === 0; i++) step(s);
      return s.projectiles[0].pierceLeft;
    };
    expect(pierceOf(3) - pierceOf(0)).toBe(SHIFT.tactics.pierce.extra[2]);
  });

  it('연쇄 지뢰밭: 처치가 이어 터지다가 정한 깊이에서 멈춘다', () => {
    const s = quietShift();
    learn(s, 'mineTrail', 3);
    learn(s, 'chainBlast', 1);
    const gap = SHIFT.combos.minefield.radius - 15; // 폭발이 옆 적에게만 닿는 간격
    for (let i = 0; i < 6; i++) addEnemy(s, 'chaser', 1200 + i * gap, 0).hp = 1;
    step(s);
    s.shift.field.sureBlast = true; // 지뢰에 쓰러졌다
    damageEnemy(s, s.enemies[0], 99);
    s.shift.field.sureBlast = false;
    for (let i = 0; i < 20; i++) step(s);
    expect(s.enemies).toHaveLength(6 - 1 - SHIFT.combos.minefield.maxDepth);
  });

  it('무장 드론: 단계만큼 돈다', () => {
    const s = quietShift();
    expect(orbitBladePositions(s)).toHaveLength(0);
    learn(s, 'escortDrone', 2);
    expect(orbitBladePositions(s)).toHaveLength(2);
  });

  it('충격 수류탄: 밀어내고 3단계면 멈춘다. 보스와 구조물은 밀리지 않는다', () => {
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

  it('대용량 탄창: 장전이 빨라지고, 3단계면 장전 뒤 연사가 오른다', () => {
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

  it('방탄판: 레벨이 오를 때 회복하고, 3단계면 출혈이 느려진다', () => {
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
