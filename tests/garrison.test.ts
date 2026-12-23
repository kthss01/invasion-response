// 기지 방어전의 아군 방어조와 대군 (결정 83)
import { describe, expect, it } from 'vitest';
import { BALANCE, type SpawnSegment } from '../src/content/balance';
import { defenseChapter } from '../src/content/baseDefense';
import { ALLY, HORDE, hordeSchedule } from '../src/content/garrison';
import { defaultConfig, normalizeGround, type SandboxGroundConfig } from '../src/sandbox/config';
import { buildRunLaunch } from '../src/sandbox/launch';
import { damageAlly, garrisonCounts, shotHitsAlly } from '../src/simulation/garrison';
import { createEnemy, enemyTarget } from '../src/simulation/enemies';
import { step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';

function start(id: string, extra: Partial<SandboxGroundConfig> = {}, seed = 3): RunState {
  const run = buildRunLaunch(normalizeGround({ ...defaultConfig().ground, mission: `defend:${id}`, threat: 3, seed, ...extra }));
  return createRunState(seed, structuredClone(BALANCE), run, defenseChapter(run.defense!));
}

function run(s: RunState, sec: number, each?: () => void): void {
  for (let i = 0; i < sec * 60 && s.phase !== 'ended'; i++) {
    step(s);
    each?.();
    s.events.length = 0;
  }
}

const quiet = (s: RunState): void => {
  s.sandbox = { ...(s.sandbox ?? {}), spawnPaused: true } as RunState['sandbox'];
};

describe('아군 방어조', () => {
  it('끄면 아군이 없고, 켜면 처음에 경비조와 대기조 8명이 벽 밖에 선다', () => {
    expect(start('normal', { garrison: false }).garrison).toBeUndefined();
    const s = start('normal');
    step(s);
    const members = s.garrison!.groups.flatMap((g) => g.members);
    expect(members).toHaveLength(8);
    for (const a of members) expect(s.walls!.grid.findClear(a.x, a.y, a.radius)).toEqual({ x: a.x, y: a.y });
    expect(garrisonCounts(s).map((g) => [g.name, g.active, g.arrived])).toEqual([['경비조', 4, true], ['대기조', 4, true], ['지원조', 0, false]]);
  });

  it('막이 바뀌면 두 조가 서로 다른 시설로 옮겨 간다', () => {
    const s = start('normal');
    quiet(s);
    run(s, 110);
    const o = s.objective;
    if (o.kind !== 'defend') throw new Error('방어 목표가 아니다');
    expect(o.act).toBe(1);
    const at = garrisonCounts(s).slice(0, 2).map((g) => g.device);
    expect(new Set(at).size).toBe(2);
    s.garrison!.groups.slice(0, 2).forEach((g, i) => {
      const d = o.devices.find((x) => x.id === at[i])!;
      for (const a of g.members) expect(Math.hypot(a.x - d.x, a.y - d.y)).toBeLessThan(260);
    });
  });

  it('지원조는 정한 시각에 와서 알린다', () => {
    const s = start('room');
    quiet(s);
    const seen: string[] = [];
    run(s, 41, () => s.events.forEach((e) => e.type === 'allyArrived' && seen.push(`${e.name} ${Math.round(s.time)}`)));
    expect(seen).toEqual(['대기조 40']);
  });

  it('분대가 다가오면 비켜서고, 분대의 길은 막지 않는다', () => {
    const s = start('room');
    quiet(s);
    step(s);
    const a = s.garrison!.groups[0].members[0];
    const m = s.squad[0];
    for (let i = 0; i < 30; i++) {
      m.x = a.x + 5;
      m.y = a.y;
      const x = m.x;
      step(s);
      if (i === 0) expect(Math.abs(m.x - x)).toBeLessThan(20);
    }
    expect(Math.hypot(a.x - m.x, a.y - m.y)).toBeGreaterThan(5);
  });

  it('더 가까운 아군을 적이 노리고, 접촉과 탄에 다친다', () => {
    const s = start('room');
    quiet(s);
    step(s);
    const a = s.garrison!.groups[0].members[0];
    const e = createEnemy(s, 'chaser', a.x + 20, a.y);
    expect(enemyTarget(s, e)).toBe(a);
    run(s, 0.2);
    expect(a.hp).toBeLessThan(a.maxHp);
    a.invuln = 0;
    const hp = a.hp;
    expect(shotHitsAlly(s, { x: a.x, y: a.y, vx: 0, vy: 0, radius: 6, damage: 7, travelLeft: 10, alive: true })).toBe(true);
    expect(a.hp).toBe(hp - 7);
  });

  it('쓰러지면 출혈로 죽고, 곁에 온 분대가 일으킨다', () => {
    const s = start('room');
    quiet(s);
    step(s);
    // 침입 지점이 열린 동안에는 아군끼리 일으키지 못한다
    run(s, 8);
    const [a, b] = s.garrison!.groups[0].members;
    for (const x of [a, b]) {
      x.invuln = 0;
      damageAlly(s, x, 9999);
      expect(x.state).toBe('downed');
    }
    // 분대에서 먼 곳과 곁에 둔다
    const p = s.squad[0];
    b.x = p.x + 30;
    b.y = p.y;
    a.x = p.x + 400;
    a.y = p.y;
    run(s, ALLY.reviveTime + 0.5);
    expect(b.state).toBe('active');
    expect(b.hp).toBeLessThan(b.maxHp);
    run(s, ALLY.bleedTime);
    expect(a.state).toBe('dead');
  });

  it('아군의 처치는 분대 기록에 섞이지 않는다', () => {
    const s = start('room');
    run(s, 12);
    expect(s.garrison!.kills).toBeGreaterThan(0);
    expect(s.squad.reduce((n, m) => n + m.kills, 0) + s.garrison!.kills).toBeLessThanOrEqual(s.kills);
  });

  it('같은 시드는 같은 결과를 낸다', () => {
    const sum = (): unknown => {
      const s = start('small', {}, 9);
      run(s, 25);
      return [s.kills, s.garrison!.kills, s.enemies.length, s.garrison!.groups.flatMap((g) => g.members.map((a) => [a.x, a.y, a.hp]))];
    };
    expect(sum()).toEqual(sum());
  });
});

describe('대군', () => {
  const total = (list: readonly SpawnSegment[], pick: (k: string) => boolean): number =>
    list.reduce((n, seg) => {
      const w = Object.entries(seg.weights) as [string, number][];
      const all = w.reduce((a, [, v]) => a + v, 0);
      return n + (seg.to - seg.from) * seg.rate * (w.filter(([k]) => pick(k)).reduce((a, [, v]) => a + v, 0) / all);
    }, 0);

  it('총수는 rateMul 배가 되고 갑주·원거리 적의 수는 그대로다', () => {
    const base: SpawnSegment[] = [{ from: 0, to: 40, rate: 1, weights: { chaser: 3, brute: 1 } }, { from: 40, to: 60, rate: 2, weights: { runner: 1 } }];
    const out = hordeSchedule(base, HORDE);
    expect(total(out, () => true)).toBeCloseTo(total(base, () => true) * HORDE.rateMul);
    expect(total(out, (k) => k === 'brute')).toBeCloseTo(total(base, (k) => k === 'brute'));
    expect(out[0].from).toBe(0);
    out.forEach((seg, i) => i > 0 && expect(seg.from).toBeCloseTo(out[i - 1].to));
    expect(out[out.length - 1].to).toBe(60);
  });

  it('위협도 보정이 물결 구간마다 한 번만 곱해진다', () => {
    const ratio = (horde: boolean): number => {
      const { schedule } = start('normal', { horde }).balance.spawn;
      return total(schedule, (k) => k === 'brute' || k === 'spitter');
    };
    // 비중을 다시 나누므로 똑같지는 않지만, 거듭 곱해지면 열 배 넘게 어긋난다
    expect(ratio(true) / ratio(false)).toBeGreaterThan(0.8);
    expect(ratio(true) / ratio(false)).toBeLessThan(1.6);
  });

  it('캠페인과 뱀서 전환의 많은 적 배율(결정 79·82)은 겹쳐 걸리지 않는다', () => {
    const s = start('normal', { threat: 8 });
    expect(s.balance.spawn.horde.count).toBe(1);
    expect(s.shift).toBeUndefined();
  });

  it('상한은 500이고 무리 적은 약해진다. 끄면 예전 값 그대로다', () => {
    const on = start('normal').balance;
    const off = start('normal', { horde: false }).balance;
    expect(on.spawn.maxActive).toBe(500);
    expect(off.spawn.maxActive).toBeLessThanOrEqual(350);
    expect(on.enemies.chaser.hp).toBeLessThan(off.enemies.chaser.hp * 0.6);
    expect(on.enemies.brute.hp).toBe(off.enemies.brute.hp);
  });
});
