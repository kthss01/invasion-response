// 많은 적 (결정 82): 무리 적만 늘리고 약하게, 나머지 적과 재료 기대량은 그대로.
import { describe, expect, it } from 'vitest';
import { BALANCE, type Balance } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { validateBalance } from '../src/content/validate';
import { createEnemy, makeElite } from '../src/simulation/enemies';
import { crowdLootMul, crowdPassThrough, hordeBatch, hordeCopies, openingMul, resolveHorde, weakenCrowd } from '../src/simulation/horde';
import { defaultSquad, storyLaunch } from '../src/simulation/launch';
import { createRunState, type RunState } from '../src/simulation/state';
import type { RunLaunch } from '../src/squad/contract';
import { noFire, run } from './helpers';

const HORDE = { count: 2.5, hp: 0.4, damage: 0.5, open: 1, burst: 0, pass: 0 };

/** 모든 위협도에 같은 배율을 건 밸런스. 사격은 끈다 */
function hordeBalance(count = HORDE.count, mutate?: (b: Balance) => void): Balance {
  const b = structuredClone(BALANCE);
  noFire(b);
  b.missionScale.horde.byThreat = [{ threat: 1, ...HORDE, count }];
  b.missionScale.horde.kindShare = {};
  b.missionScale.eliteMax = 0;
  b.missionScale.elitePerThreat = 0;
  mutate?.(b);
  return b;
}

const launch = (threat: number, extra: Partial<RunLaunch> = {}): RunLaunch => ({ ...storyLaunch(CHAPTERS[1], 1, defaultSquad(), threat), ...extra });
const start = (b: Balance, l: RunLaunch = launch(4), seed = 3): RunState => {
  const s = createRunState(seed, b, l);
  s.sandbox = { invincible: true, spawnPaused: false };
  return s;
};
const spawned = (s: RunState, f: (e: RunState['enemies'][number]) => boolean): number => s.enemies.filter(f).length;

describe('많은 적 배율 정하기', () => {
  it('기본 수치가 검증을 통과한다', () => {
    expect(validateBalance(BALANCE)).toEqual([]);
  });

  it('위협도 사이는 직선으로 잇고 양 끝 밖에서는 끝 값을 쓴다', () => {
    const b = structuredClone(BALANCE);
    b.missionScale.horde.kindShare = {};
    b.missionScale.horde.byThreat = [
      { threat: 2, count: 4, hp: 0.2, damage: 1, open: 3, burst: 20, pass: 0 },
      { threat: 6, count: 2, hp: 0.6, damage: 0.5, open: 1, burst: 0, pass: 0 },
    ];
    const at = (t: number) => resolveHorde(b, launch(t), CHAPTERS[1])!;
    expect(at(1).count).toBe(4);
    expect(at(4).count).toBeCloseTo(3, 9);
    expect(at(4).hp).toBeCloseTo(0.4, 9);
    expect(at(5).damage).toBeCloseTo(0.625, 9);
    expect(at(12).count).toBe(2);
  });

  it('작전 종류의 몫은 늘리는 수에만 곱한다', () => {
    const b = hordeBalance(3);
    b.missionScale.horde.kindShare = { recover: 0.25 };
    expect(resolveHorde(b, launch(4), CHAPTERS[1])!.count).toBeCloseTo(1.5, 9);
    expect(resolveHorde(b, launch(4), CHAPTERS[1])!.hp).toBe(HORDE.hp);
  });

  it('챕터 조정은 그 스토리 챕터에만 걸리고, 모든 조정의 챕터 ID가 실제로 있다', () => {
    const b = hordeBalance(3);
    b.missionScale.horde.byChapter = { [CHAPTERS[1].id]: { share: 0.5, hp: 0.5, damage: 0.8 } };
    const h = resolveHorde(b, launch(4), CHAPTERS[1])!;
    expect([h.count, h.hp, h.damage]).toEqual([2, HORDE.hp * 0.5, HORDE.damage * 0.8]);
    expect(resolveHorde(b, storyLaunch(CHAPTERS[0], 1, defaultSquad(), 4), CHAPTERS[0])!.count).toBe(3);
    for (const id of Object.keys(BALANCE.missionScale.horde.byChapter)) expect(CHAPTERS.some((c) => c.id === id)).toBe(true);
  });

  it('위협도 0(기준 출격)과 뱀서 전환에는 걸지 않는다', () => {
    expect(resolveHorde(BALANCE, launch(0), CHAPTERS[1])).toBeNull();
    expect(resolveHorde(BALANCE, launch(4, { survivorShift: {} }), CHAPTERS[1])).toBeNull();
    expect(createRunState(1, BALANCE, launch(4, { survivorShift: {} })).balance.spawn.horde.count).toBe(1);
    expect(createRunState(1, BALANCE, launch(4, { survivorShift: { horde: false } })).balance.spawn.horde.count).toBeGreaterThan(1); // 많은 적만 끄면 평소 캠페인과 같다
    expect(createRunState(1, BALANCE, launch(4)).balance.spawn.horde.count).toBeGreaterThan(1);
  });
});

describe('많은 적 생성', () => {
  it('무리 적만 늘고 갑주 돌격체·사수의 수는 그대로다', () => {
    const count = (k: number): [number, number] => {
      const s = start(hordeBalance(k, (b) => {
        b.crowdRoles.packs.from = 1e9;
        b.missionScale.heavyWeightPerThreat = 0;
      }));
      s.balance.spawn.schedule = [{ from: 0, to: 1000, rate: 4, weights: { chaser: 2, brute: 1 } }];
      run(s, 15);
      const crowd = spawned(s, (e) => !e.ranged && (e.kind === 'chaser' || e.kind === 'runner'));
      return [crowd, s.enemies.length - crowd];
    };
    const [c1, o1] = count(1);
    const [c3, o3] = count(3);
    // 추가로 나온 적이 난수를 더 쓰므로 정확히 같지는 않다
    expect(c3 / c1).toBeGreaterThan(2.3);
    expect(c3 / c1).toBeLessThan(3.8);
    expect(Math.abs(o3 - o1)).toBeLessThanOrEqual(8);
  });

  it('소수 배율은 모아서 평균을 맞추고, 무리가 아닌 적은 늘리지 않는다', () => {
    const s = start(hordeBalance(2.5));
    expect([1, 2, 3, 4].map(() => hordeCopies(s, 'chaser'))).toEqual([2, 3, 2, 3]);
    expect(hordeCopies(s, 'brute')).toBe(1);
    expect(hordeBatch(s, 'runner', 4)).toBe(10);
    expect(hordeBatch(s, 'spitter', 4)).toBe(4);
  });

  it('무리 적은 한 번만 약해지고 정예와 역할 적은 그대로다', () => {
    const s = start(hordeBalance());
    const e = createEnemy(s, 'chaser', 0, 0);
    const [hp, dmg] = [e.maxHp, e.contactDamage];
    weakenCrowd(s, e);
    weakenCrowd(s, e);
    expect(e.maxHp).toBe(Math.round(hp * 0.4));
    expect(e.contactDamage).toBe(Math.round(dmg * 0.5));
    expect(crowdLootMul(e)).toBeCloseTo(0.4, 9);
    const elite = createEnemy(s, 'chaser', 0, 0);
    makeElite(s, elite);
    const role = createEnemy(s, 'runner', 0, 0);
    role.role = 'infector';
    for (const x of [elite, role, createEnemy(s, 'brute', 0, 0)]) {
      const before = x.maxHp;
      weakenCrowd(s, x);
      expect(x.maxHp).toBe(before);
      expect(crowdLootMul(x)).toBe(1);
    }
  });

  it('시작 무렵에는 무리가 한꺼번에 오고, 배율은 서서히 1로 돌아온다', () => {
    const make = (open: number, burst: number): RunState => {
      const s = start(hordeBalance(2, (b) => (b.missionScale.horde.byThreat = [{ threat: 1, ...HORDE, count: 2, open, burst }])));
      s.balance.spawn.schedule = [{ from: 0, to: 1000, rate: 1, weights: { chaser: 1 } }];
      return s;
    };
    const crowd = (s: RunState): number => spawned(s, (e) => e.kind === 'chaser');
    const plain = make(1, 0);
    const burst = make(3, 24);
    run(plain, 0.2);
    run(burst, 0.2);
    expect(crowd(plain)).toBe(0);
    expect(crowd(burst)).toBe(24);
    run(plain, 10);
    run(burst, 10);
    expect(crowd(burst) - 24).toBeGreaterThan(crowd(plain) * 2.3);

    const { holdSec, fadeSec } = burst.balance.missionScale.horde.opening;
    const at = (sec: number): number => {
      burst.time = sec;
      return openingMul(burst);
    };
    expect(at(holdSec)).toBe(3);
    expect(at((holdSec + fadeSec) / 2)).toBeCloseTo(2, 9);
    expect(at(fadeSec)).toBe(1);
  });

  it('시작 무렵에 는 무리는 그만큼 전리품 확률이 더 낮다', () => {
    const s = start(hordeBalance(2));
    const e = createEnemy(s, 'chaser', 0, 0);
    weakenCrowd(s, e, 2.5);
    expect(crowdLootMul(e)).toBeCloseTo(1 / 5, 9);
  });

  it('탄은 방금 쓰러뜨린 무리만, 정한 횟수만큼 지나간다', () => {
    const s = start(hordeBalance(2, (b) => (b.missionScale.horde.byThreat = [{ threat: 1, ...HORDE, count: 2, pass: 1 }])));
    const make = (alive: boolean) => {
      const e = createEnemy(s, 'chaser', 0, 0);
      weakenCrowd(s, e);
      e.alive = alive;
      return e;
    };
    const bullet = () => ({ passed: undefined }) as unknown as RunState['projectiles'][number];
    const brute = createEnemy(s, 'brute', 0, 0);
    brute.alive = false;
    const pr = bullet();
    expect(crowdPassThrough(s, pr, make(true))).toBe(false);
    expect(crowdPassThrough(s, pr, brute)).toBe(false);
    expect(crowdPassThrough(s, pr, make(false))).toBe(true);
    expect(crowdPassThrough(s, pr, make(false))).toBe(false);
    s.balance.spawn.horde.pass = 0;
    expect(crowdPassThrough(s, bullet(), make(false))).toBe(false);
  });

  it('동시 상한을 넘지 않는다', () => {
    const s = start(hordeBalance(4, (b) => {
      b.missionScale.horde.maxActive = 0;
      b.missionScale.capPerThreat = 0;
      b.spawn.maxActive = 20;
    }));
    for (let i = 0; i < 8; i++) {
      run(s, 5);
      expect(s.enemies.filter((e) => e.alive && e.kind !== 'boss').length).toBeLessThanOrEqual(20);
    }
    expect(s.stats.spawnSkipped).toBeGreaterThan(0);
  });

  it('응답회가 나오는 테스트 모드 런은 늘리지 않는다', () => {
    const s = start(hordeBalance());
    s.sandbox = { invincible: true, spawnPaused: false, rivalCrowd: 1 };
    expect(hordeCopies(s, 'chaser')).toBe(1);
  });

  it('같은 시드는 같은 결과다', () => {
    const go = () => {
      const s = start(hordeBalance());
      run(s, 30);
      return s.enemies.map((e) => [e.id, e.kind, e.x, e.y, e.hp]);
    };
    expect(go()).toEqual(go());
  });
});
