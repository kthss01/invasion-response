// 추락지 회수 작전의 비행체 등급별 적 구성(04 4.11), 정예 변형(03 2.8), 지휘 개체, 위협도 보정.
import { describe, expect, it } from 'vitest';
import { BALANCE, type Balance } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { createRunState } from '../src/simulation/state';
import { createEnemy, createRangedEnemy, makeElite, spawnPoint, updateCommanders, updateSpawning } from '../src/simulation/enemies';
import { isHighValue } from '../src/simulation/abilities';
import { updateRangedEnemies } from '../src/simulation/ranged';
import { dropLoot } from '../src/simulation/loot';
import { defaultSquad, resolveMissionBalance, storyOffer } from '../src/simulation/launch';
import type { MissionOffer, RunLaunch, UfoClass } from '../src/squad/contract';
import { quietBalance, soldier, squadRun } from './helpers';

const recoverChapter = CHAPTERS.find((c) => c.objective.kind === 'recover')!;

function crashLaunch(ufoClass: UfoClass | undefined, threat = 0): RunLaunch {
  const base = storyOffer(recoverChapter, 7);
  const mission: MissionOffer = {
    ...base,
    id: 'crash_1',
    story: false,
    chapterId: undefined,
    kind: 'recover',
    ...(ufoClass ? { origin: 'crash' as const, ufoClass, expiresAtHour: 48, salvageFrac: 0.5 } : {}),
  };
  return { mission, squad: defaultSquad(), threat };
}

const totalRate = (b: Balance): number => b.spawn.schedule.reduce((a, s) => a + s.rate, 0);

/** 위협도 보정을 직선으로 두고 다른 위협도 가산을 끈 밸런스 (보정 하나씩 확인용) */
function linearBalance(): Balance {
  const b = structuredClone(BALANCE);
  const m = b.missionScale;
  m.threatCurve = 1;
  m.hpPerThreat = 0;
  m.flatRatePerThreat = 0;
  m.damagePerThreat = 0;
  m.elitePerThreat = 0;
  m.eliteFromThreat = 0;
  m.objectiveHpShare = 1;
  m.bossHpShare = 1;
  m.kindThreat = {};
  m.kindCurve = {};
  m.surgePerThreat = 0;
  m.crowdKinds = [];
  m.horde.maxActive = 0; // 많은 적의 동시 상한 (결정 82)
  m.capPerThreat = 0;
  m.heavyWeightPerThreat = 0;
  m.forwardPerThreat = 0;
  return b;
}

describe('추락지 적 구성 (ufoClass)', () => {
  it('소형 정찰선 < 전투함 < 지휘함 순으로 생성률·정예 확률·지휘 개체가 는다', () => {
    const small = resolveMissionBalance(BALANCE, crashLaunch('scoutSmall'));
    const war = resolveMissionBalance(BALANCE, crashLaunch('warship'));
    const cmd = resolveMissionBalance(BALANCE, crashLaunch('command'));
    expect(totalRate(small)).toBeLessThan(totalRate(war));
    expect(totalRate(war)).toBeLessThan(totalRate(cmd));
    expect(small.spawn.eliteChance).toBeLessThan(war.spawn.eliteChance);
    expect(war.spawn.eliteChance).toBeLessThan(cmd.spawn.eliteChance);
    expect(small.spawn.commanderTimes.length).toBe(0);
    expect(war.spawn.commanderTimes.length).toBeLessThan(cmd.spawn.commanderTimes.length);
  });

  it('추락지가 아닌 일반 미션은 등급 보정이 없다', () => {
    const plain = resolveMissionBalance(BALANCE, crashLaunch(undefined));
    expect(plain.spawn.commanderTimes).toEqual([]);
    expect(plain.spawn.eliteChance).toBe(BALANCE.spawn.eliteChance + BALANCE.missionScale.elitePerThreat * 0);
  });

  it('추락으로 승무원이 다쳐 소형 정찰선 적 HP 가 기준보다 낮다', () => {
    const small = resolveMissionBalance(BALANCE, crashLaunch('scoutSmall'));
    const plain = resolveMissionBalance(BALANCE, crashLaunch(undefined));
    expect(small.enemies.chaser.hp).toBeLessThan(plain.enemies.chaser.hp);
  });

  it('createRunState 가 RunLaunch 의 추락지 등급을 반영한다', () => {
    const s = createRunState(7, BALANCE, crashLaunch('command'));
    expect(s.balance.spawn.commanderTimes.length).toBe(BALANCE.crashSite.command.commanders.length);
  });
});

describe('정예 변형 (03 2.8)', () => {
  it('eliteChance 1 이면 생성되는 적이 모두 정예: HP ×2, 접촉 피해 ×1.3, 고가치 대상', () => {
    const s = squadRun(
      quietBalance((b) => {
        b.spawn.schedule[0].rate = 10;
        b.spawn.eliteChance = 1;
      }),
      [soldier()],
    );
    updateSpawning(s, 1);
    const spawned = s.enemies.filter((e) => e.kind === 'chaser');
    expect(spawned.length).toBeGreaterThan(0);
    for (const e of spawned) {
      expect(e.variant).toBe('elite');
      expect(e.maxHp).toBe(Math.round(BALANCE.enemies.chaser.hp * BALANCE.eliteVariant.hpMul));
      expect(e.contactDamage).toBe(Math.round(BALANCE.enemies.chaser.contactDamage * BALANCE.eliteVariant.damageMul));
      expect(isHighValue(e)).toBe(true);
    }
  });

  it('eliteChance 0 이면 난수를 더 굴리지 않는다 (같은 시드의 생성 위치가 그대로)', () => {
    const mk = (chance: number) => {
      const s = squadRun(
        quietBalance((b) => {
          b.spawn.schedule[0].rate = 5;
          b.spawn.eliteChance = chance;
        }),
        [soldier()],
      );
      updateSpawning(s, 1);
      updateSpawning(s, 1);
      return s.enemies.map((e) => `${Math.round(e.x)},${Math.round(e.y)}`);
    };
    const a = mk(0);
    expect(mk(0)).toEqual(a);
    expect(a.every((p) => !p.includes('NaN'))).toBe(true);
  });

  it('정예 원거리 개체의 탄 피해가 ×1.3', () => {
    const s = squadRun(quietBalance(), [soldier()]);
    const e = createRangedEnemy(s, 'spitter', s.player.x + 200, s.player.y);
    makeElite(s, e);
    e.ranged!.mode = 'aim';
    e.ranged!.timer = 1e3;
    updateRangedEnemies(s, 0);
    expect(s.enemyShots.length).toBe(1);
    expect(s.enemyShots[0].damage).toBe(Math.round(BALANCE.ranged.spitter.shotDamage * BALANCE.eliteVariant.damageMul));
  });
});

describe('정예 전리품 (03 2.8)', () => {
  it('정예는 같은 적보다 자원 드롭 수량이 dropAmountMul 배, 확률은 최대 1', () => {
    const b = quietBalance();
    b.loot.table.chaser = { alloy: [1, 2] };
    const total = (elite: boolean): number => {
      const s = squadRun(structuredClone(b), [soldier()]);
      const e = createEnemy(s, 'chaser', s.player.x + 300, s.player.y);
      if (elite) makeElite(s, e);
      dropLoot(s, e, false);
      return s.loot.drops.filter((d) => d.key === 'alloy').reduce((a, d) => a + d.amount, 0);
    };
    expect(total(false)).toBe(2);
    expect(total(true)).toBe(2 * BALANCE.eliteVariant.dropAmountMul);
  });
});

describe('지휘 개체', () => {
  it('commanderTimes 시각에 보호막 지휘 개체가 하나씩 나온다', () => {
    const s = squadRun(
      quietBalance((b) => {
        b.spawn.commanderTimes = [1, 2];
      }),
      [soldier()],
    );
    updateCommanders(s);
    expect(s.enemies.filter((e) => e.commander).length).toBe(0);
    s.tick = Math.round(1 / s.balance.run.fixedDt);
    updateCommanders(s);
    const c = s.enemies.filter((e) => e.commander);
    expect(c.length).toBe(1);
    expect(c[0].elite?.shield).toBe(BALANCE.commander.shield.max);
    expect(c[0].maxHp).toBe(BALANCE.commander.hp);
    expect(isHighValue(c[0])).toBe(true);
    s.tick = Math.round(5 / s.balance.run.fixedDt);
    updateCommanders(s);
    expect(s.enemies.filter((e) => e.commander).length).toBe(2);
    updateCommanders(s);
    expect(s.enemies.filter((e) => e.commander).length).toBe(2);
  });
});

describe('위협도 보정', () => {
  it('위협도가 오르면 정예 확률이 오르되 상한(eliteMax)을 넘지 않는다', () => {
    const b = linearBalance();
    b.missionScale.elitePerThreat = 0.1;
    const lo = resolveMissionBalance(b, crashLaunch(undefined, 1));
    const hi = resolveMissionBalance(b, crashLaunch(undefined, 20));
    expect(lo.spawn.eliteChance).toBeCloseTo(0.1, 9);
    expect(hi.spawn.eliteChance).toBe(b.missionScale.eliteMax);
  });
});

describe('위협도 보정: 고정 생성률·피해·포획 목표', () => {
  it('flatRatePerThreat 는 모든 구간에 같은 초당 생성 수를 더한다', () => {
    const b = linearBalance();
    b.missionScale.flatRatePerThreat = 0.5;
    const zero = resolveMissionBalance(b, crashLaunch(undefined, 0));
    const four = resolveMissionBalance(b, crashLaunch(undefined, 4));
    const perThreatMul = 1 + b.missionScale.perThreat * 4;
    zero.spawn.schedule.forEach((seg, i) => {
      expect(four.spawn.schedule[i].rate).toBeCloseTo(seg.rate * perThreatMul + 2, 9);
    });
  });

  it('damagePerThreat 는 접촉·탄·보스·지휘 개체 피해에 곱한다', () => {
    const b = linearBalance();
    b.missionScale.damagePerThreat = 0.25;
    const r = resolveMissionBalance(b, crashLaunch(undefined, 4));
    expect(r.enemies.chaser.contactDamage).toBe(Math.round(BALANCE.enemies.chaser.contactDamage * 2));
    expect(r.ranged.spitter.shotDamage).toBe(Math.round(BALANCE.ranged.spitter.shotDamage * 2));
    expect(r.boss.contactDamage).toBe(Math.round(BALANCE.boss.contactDamage * 2));
    expect(r.commander.contactDamage).toBe(Math.round(BALANCE.commander.contactDamage * 2));
  });

  it('포획 목표 HP 는 위협도 HP 가산의 objectiveHpShare 몫만 받는다', () => {
    const b = linearBalance();
    b.missionScale.hpPerThreat = 0.5;
    b.missionScale.objectiveHpShare = 0.4;
    const r = resolveMissionBalance(b, crashLaunch(undefined, 5));
    expect(r.enemies.chaser.hp).toBe(Math.round(BALANCE.enemies.chaser.hp * 3.5));
    expect(r.spawn.objectiveHpMul).toBeCloseTo(1 + 0.5 * 5 * 0.4, 9);
  });

  it('위협도 0 스토리 작전은 기준 수치 그대로 (기준 해시 보존)', () => {
    const b = linearBalance();
    const r = resolveMissionBalance(b, crashLaunch(undefined, 0));
    expect(r.enemies.chaser.contactDamage).toBe(BALANCE.enemies.chaser.contactDamage);
    expect(r.spawn.objectiveHpMul).toBe(1);
    expect(r.spawn.eliteChance).toBe(0);
  });
});

describe('위협도 곡선', () => {
  it('threatCurve 2 면 낮은 위협도는 완만하고 threatRef 에서는 직선과 같다', () => {
    const b = linearBalance();
    b.missionScale.hpPerThreat = 0.5;
    b.missionScale.threatCurve = 2;
    b.missionScale.threatRef = 8;
    const lin = structuredClone(b);
    lin.missionScale.threatCurve = 1;
    const hp = (bb: Balance, t: number) => resolveMissionBalance(bb, crashLaunch(undefined, t)).enemies.brute.hp;
    expect(hp(b, 3)).toBeLessThan(hp(lin, 3));
    expect(hp(b, 8)).toBe(hp(lin, 8));
    expect(hp(b, 3)).toBe(Math.round(BALANCE.enemies.brute.hp * (1 + 0.5 * (9 / 8))));
  });
});

describe('보스 HP 몫·미션 종류별 위협도 가중', () => {
  const survive = CHAPTERS.find((c) => c.objective.kind === 'survive')!;
  it('bossHpShare 는 보스 HP 의 위협도 가산만 줄인다', () => {
    const b = linearBalance();
    b.missionScale.hpPerThreat = 0.5;
    b.missionScale.bossHpShare = 0.4;
    const r = resolveMissionBalance(b, { mission: storyOffer(survive, 1), squad: defaultSquad(), threat: 4 });
    expect(r.enemies.chaser.hp).toBe(Math.round(BALANCE.enemies.chaser.hp * 3));
    expect(r.boss.hp).toBe(Math.round(BALANCE.boss.hp * (1 + 0.5 * 4 * 0.4)));
  });

  it('kindThreat 는 그 미션 종류의 실효 위협도에만 곱한다', () => {
    const b = linearBalance();
    b.missionScale.hpPerThreat = 0.5;
    b.missionScale.kindThreat = { recover: 2 };
    const rec = resolveMissionBalance(b, crashLaunch(undefined, 2));
    const sur = resolveMissionBalance(b, { mission: storyOffer(survive, 1), squad: defaultSquad(), threat: 2 });
    expect(rec.enemies.chaser.hp).toBe(Math.round(BALANCE.enemies.chaser.hp * 3));
    expect(sur.enemies.chaser.hp).toBe(Math.round(BALANCE.enemies.chaser.hp * 2));
  });
});

describe('총공세 구간', () => {
  it('surgeFrom 을 넘은 위협도만큼 실효 위협도가 더 오른다', () => {
    const b = linearBalance();
    b.missionScale.hpPerThreat = 1;
    b.missionScale.surgeFrom = 8;
    b.missionScale.surgePerThreat = 1.5;
    const hp = (t: number) => resolveMissionBalance(b, crashLaunch(undefined, t)).enemies.brute.hp;
    expect(hp(8)).toBe(Math.round(BALANCE.enemies.brute.hp * 9));
    expect(hp(10)).toBe(Math.round(BALANCE.enemies.brute.hp * (1 + 10 + 3)));
  });
});

describe('절충 위협도 (6.13): 군중 HP·동시 상한·구성비·앞쪽 생성', () => {
  it('군중 종류 HP 는 위협도 그대로에, 다른 적은 실효 위협도에 건다', () => {
    const b = linearBalance();
    b.missionScale.hpPerThreat = 1;
    b.missionScale.crowdKinds = ['chaser'];
    b.missionScale.crowdHpPerThreat = 0.5;
    b.missionScale.kindThreat = { recover: 3 };
    const r = resolveMissionBalance(b, crashLaunch(undefined, 4));
    expect(r.enemies.chaser.hp).toBe(Math.round(BALANCE.enemies.chaser.hp * 3));
    expect(r.enemies.brute.hp).toBe(Math.round(BALANCE.enemies.brute.hp * 13));
  });

  it('동시 상한은 위협도만큼 오르되 capMax 를 넘지 않는다', () => {
    const b = linearBalance();
    b.missionScale.capPerThreat = 10;
    b.missionScale.capMax = 350;
    expect(resolveMissionBalance(b, crashLaunch(undefined, 4)).spawn.maxActive).toBe(BALANCE.spawn.maxActive + 40);
    expect(resolveMissionBalance(b, crashLaunch(undefined, 30)).spawn.maxActive).toBe(350);
  });

  it('중장갑·원거리 가중과 앞쪽 생성 확률이 실효 위협도로 오른다', () => {
    const b = linearBalance();
    b.missionScale.heavyWeightPerThreat = 0.1;
    b.missionScale.forwardPerThreat = 0.05;
    b.missionScale.forwardMax = 0.5;
    const r = resolveMissionBalance(b, crashLaunch(undefined, 4));
    const seg = r.spawn.schedule.findIndex((x) => x.weights.brute !== undefined);
    expect(r.spawn.schedule[seg].weights.brute).toBeCloseTo(BALANCE.spawn.schedule[seg].weights.brute! * 1.4, 9);
    expect(r.spawn.forwardBias).toBeCloseTo(0.2, 9);
    expect(resolveMissionBalance(b, crashLaunch(undefined, 40)).spawn.forwardBias).toBe(0.5);
  });

  it('앞쪽 생성: 확률 1 이면 이동 방향 부채꼴 안에서만 나온다', () => {
    const s = squadRun(quietBalance(), [soldier()]);
    s.balance.spawn.forwardBias = 1;
    s.balance.spawn.forwardCone = 0.5;
    s.moveX = 1;
    s.moveY = 0;
    for (let i = 0; i < 50; i++) {
      const p = spawnPoint(s);
      expect(Math.abs(Math.atan2(p.y - s.player.y, p.x - s.player.x))).toBeLessThanOrEqual(0.5 + 1e-9);
    }
  });
});
