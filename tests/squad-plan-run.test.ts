// 분대 특기와 누적 레벨이 작전에서 하는 일 (18 문서 3절), 새 멈춤과 이동 가속의 공통 규칙 (18 문서 0·4절).
import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../src/content/chapters';
import { SQUAD_SPECIALTIES, type SquadSpecialtyId } from '../src/content/squadSpecialties';
import { TACTICS, TACTIC_IDS } from '../src/content/survivorShift';
import { enemyFx, hasteSquad } from '../src/simulation/abilities';
import { STUN_REST, stunEnemy } from '../src/simulation/crowdControl';
import { storyLaunch } from '../src/simulation/launch';
import { chooseTactic, openTacticChoice, rerollTactics } from '../src/simulation/shift';
import { step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';
import type { RunLaunch } from '../src/squad/contract';
import { addEnemy, quietBalance, soldier } from './helpers';

function run(specialty: SquadSpecialtyId, level: number, more: Partial<RunLaunch> = {}, seed = 1): RunState & { shift: NonNullable<RunState['shift']> } {
  const launch: RunLaunch = {
    ...storyLaunch(CHAPTERS[0], 1, [0, 1, 2, 3].map((i) => soldier({ id: `t${i}`, aim: 65 })), 4),
    survivorShift: {},
    squadPlan: { squadId: 'q1', name: '1분대', emblem: 'spark', specialty, level },
    ...more,
  };
  return createRunState(seed, quietBalance(), launch) as RunState & { shift: NonNullable<RunState['shift']> };
}

function offer(s: RunState): void {
  s.shift!.pendingPicks = 1;
  openTacticChoice(s);
}

describe('누적 레벨 혜택', () => {
  it('레벨 2부터 시작 전술을 들고 시작하고 레벨 8이면 두 단계다', () => {
    for (const def of SQUAD_SPECIALTIES) {
      const rank = (level: number): number => run(def.id, level).shift.tactics[def.tactic];
      expect([rank(1), rank(2), rank(7), rank(8), rank(10)], def.id).toEqual([0, 1, 1, 2, 2]);
    }
    expect(run('breach', 8).weaponLevels.pulse).toBe(2);
    expect(run('battery', 2).shift.picks).toEqual([]); // 고른 것으로 치지 않는다
  });

  it('레벨 3부터 첫 고르기에 짝 전술이 나오고, 쓸어버리는 전술도 하나는 나온다', () => {
    for (const def of SQUAD_SPECIALTIES) {
      for (let seed = 1; seed <= 12; seed++) {
        const s = run(def.id, 3, {}, seed);
        offer(s);
        expect(s.shift.choices, `${def.id} ${seed}`).toContain(def.partner);
        expect(s.shift.choices.some((id) => TACTICS[id].sweep), `${def.id} ${seed}`).toBe(true);
        expect(new Set(s.shift.choices).size).toBe(3);
      }
    }
    // 첫 고르기가 끝나면 더 보장하지 않는다
    const s = run('drill', 3);
    offer(s);
    chooseTactic(s, 0);
    expect(s.shift.partner).toBeNull();
  });

  it('레벨 5부터 후보를 다시 뽑는다: 버린 후보는 나오지 않고 횟수가 준다', () => {
    const none = run('battery', 4);
    offer(none);
    expect(rerollTactics(none)).toBe(false);
    const s = run('battery', 9);
    expect(rerollTactics(s)).toBe(false); // 고르는 중이 아니다
    offer(s);
    const first = s.shift.choices.slice();
    expect(rerollTactics(s)).toBe(true);
    expect(s.shift.choices.filter((id) => first.includes(id))).toEqual([]);
    expect([s.phase, s.shift.choices.length, s.shift.rerolls]).toEqual(['levelup', 3, 1]);
    expect(rerollTactics(s)).toBe(true);
    const before = s.shift.choices.slice();
    expect(rerollTactics(s)).toBe(false);
    expect(s.shift.choices).toEqual(before);
    expect(chooseTactic(s, 0)).toBe(true);
  });

  it('새로 나올 후보가 없으면 다시 뽑지 않고 횟수도 쓰지 않는다', () => {
    const s = run('battery', 5);
    for (const id of TACTIC_IDS) s.shift.tactics[id] = 3;
    s.shift.tactics.barrage = 1;
    offer(s);
    expect(s.shift.choices).toEqual(['barrage']);
    expect(rerollTactics(s)).toBe(false);
    expect([s.shift.rerolls, s.shift.choices]).toEqual([1, ['barrage']]);
  });

  it('특기가 없거나 뱀서 전환이 꺼진 작전에는 아무것도 생기지 않는다', () => {
    const plain = run('battery', 10, { squadPlan: undefined });
    expect([plain.squadSkill, plain.shift.rerolls, plain.shift.innate]).toEqual([undefined, 0, null]);
    const off = run('battery', 10, { survivorShift: undefined });
    expect([off.shift, off.squadSkill]).toEqual([undefined, undefined]);
    expect(run('battery', 10).squadSkill).toMatchObject({ id: 'battery', rank: 3, cooldownMax: 22.5 });
  });
});

describe('공통 규칙', () => {
  it('새 멈춤은 풀린 뒤 잠깐 다시 걸리지 않고, 보스는 멈추지 않는다', () => {
    const s = run('battery', 1);
    const e = addEnemy(s, 'chaser', 900, 0);
    expect(stunEnemy(s, e, 0.5)).toBe(true);
    expect(stunEnemy(s, e, 2)).toBe(false);
    for (let i = 0; i < 36; i++) step(s);
    expect(enemyFx(e).stunLeft).toBe(0);
    expect(stunEnemy(s, e, 0.5)).toBe(false); // 풀렸지만 아직 쉬는 중
    for (let i = 0; i < STUN_REST * 60; i++) step(s);
    expect(stunEnemy(s, e, 0.5)).toBe(true);
    const boss = addEnemy(s, 'chaser', 800, 0);
    boss.kind = 'boss';
    expect(stunEnemy(s, boss, 1)).toBe(false);
  });

  it('이동 가속은 겹치지 않고 센 쪽이 남는다', () => {
    const s = run('battery', 1);
    const now = (): number[] => [s.squadFx.hasteLeft, s.squadFx.hasteMul];
    hasteSquad(s, 4, 1.2);
    hasteSquad(s, 2, 1.2);
    expect(now()).toEqual([4, 1.2]); // 짧은 효과가 긴 효과를 덮지 않는다
    hasteSquad(s, 3, 1.4);
    expect(now()).toEqual([3, 1.4]);
    hasteSquad(s, 9, 1.1);
    expect(now()).toEqual([3, 1.4]);
  });
});
