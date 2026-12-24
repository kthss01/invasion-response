// 광역 전술과 조합 (결정 100, docs/design/15-survivor-shift.md 9절)
import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../src/content/chapters';
import { COMBO_IDS, COMBOS, combosOf, SHIFT, TACTIC_IDS, TACTIC_MAX_RANK, TACTIC_SLOTS, TACTICS, type TacticId } from '../src/content/survivorShift';
import { comboHint } from '../src/presentation/shift/tacticPicker';
import { damageEnemy } from '../src/simulation/combat';
import { storyLaunch } from '../src/simulation/launch';
import { chooseTactic, gainTactic, openTacticChoice, startShiftAt } from '../src/simulation/shift';
import { comboOn, crowdSpots } from '../src/simulation/shiftTactics';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type GameEvent, type RunState } from '../src/simulation/state';
import { BALANCE } from '../src/content/balance';
import type { ClassId } from '../src/squad/contract';
import { addEnemy, noFire, quietBalance, soldier } from './helpers';

type ShiftState = RunState & { shift: NonNullable<RunState['shift']> };

/** 적이 저절로 나오지 않고 대원의 총도 피해가 없는 런. 피해는 전술에서만 나온다 */
function quiet(classes: ClassId[] = ['rookie'], items: string[] = []): ShiftState {
  const launch = { ...storyLaunch(CHAPTERS[0], 1, classes.map((classId, i) => soldier({ id: `t${i}`, classId, items })), 4), survivorShift: {} };
  return createRunState(1, quietBalance(noFire), launch) as ShiftState;
}
function gain(s: ShiftState, id: TacticId, rank = 1): void {
  for (let i = 0; i < rank; i++) gainTactic(s, s.shift, id);
}
/** sec 초 동안 진행하며 나온 이벤트를 모은다 */
function play(s: RunState, sec: number, move: [number, number] = [0, 0]): GameEvent[] {
  const out: GameEvent[] = [];
  for (let i = 0; i < sec * 60; i++) {
    setMoveInput(s, move[0], move[1]);
    s.events.length = 0;
    step(s);
    out.push(...s.events);
  }
  return out;
}
const tough = (s: RunState, x: number, y: number) => {
  const e = addEnemy(s, 'brute', x, y);
  e.hp = e.maxHp = 1e6;
  return e;
};
const at = (s: RunState, dx: number, dy: number): [number, number] => [s.player.x + dx, s.player.y + dy];

describe('고르기 후보', () => {
  it('첫 고르기에는 쓸어버리는 전술이 적어도 하나 있고, 장비가 없으면 장비 순환은 나오지 않는다', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const launch = { ...storyLaunch(CHAPTERS[0], seed, [soldier()], 4), survivorShift: {} };
      const s = createRunState(seed, quietBalance(), launch) as ShiftState;
      s.shift.pendingPicks = 1;
      openTacticChoice(s);
      expect(s.shift.choices).toHaveLength(3);
      expect(s.shift.choices.some((id) => TACTICS[id].sweep)).toBe(true);
      expect(s.shift.choices).not.toContain('gearCycle');
    }
  });

  it('여섯 종류를 가지면 가진 전술의 단계만 나오고, 모두 올리면 더 묻지 않는다', () => {
    const s = quiet();
    s.shift.pendingPicks = 100;
    openTacticChoice(s);
    let picks = 0;
    while (s.phase === 'levelup') {
      const owned = TACTIC_IDS.filter((id) => s.shift.tactics[id] > 0);
      if (owned.length >= TACTIC_SLOTS) for (const id of s.shift.choices) expect(owned).toContain(id);
      expect(chooseTactic(s, 0)).toBe(true);
      picks++;
    }
    expect(picks).toBe(TACTIC_SLOTS * TACTIC_MAX_RANK);
  });
});

describe('광역 전술', () => {
  it('여러 전술을 갖춘 런도 같은 시드면 같은 결과다', () => {
    const once = () => {
      const s = createRunState(3, BALANCE, { ...storyLaunch(CHAPTERS[0], 3, ['assault', 'heavy', 'sniper', 'support'].map((c, i) => soldier({ id: `t${i}`, classId: c as ClassId })), 7), survivorShift: {} }) as ShiftState;
      startShiftAt(s, 12, TACTIC_IDS.flatMap((id) => [id, id, id]));
      for (let i = 0; i < 25 * 60 && s.phase !== 'ended'; i++) {
        if (s.phase === 'levelup') chooseTactic(s, 0);
        setMoveInput(s, Math.cos(s.time), Math.sin(s.time));
        step(s);
        s.events.length = 0;
      }
      return JSON.stringify([s.tick, s.kills, s.enemies.map((e) => [e.id, e.x, e.y, e.hp]), s.squad.map((m) => [m.x, m.hp, m.ammo])]);
    };
    expect(once()).toBe(once());
  });

  it('적이 몰린 자리를 고른다', () => {
    const s = quiet();
    for (let i = 0; i < 8; i++) addEnemy(s, 'chaser', ...at(s, 250 + i * 6, 0));
    addEnemy(s, 'chaser', ...at(s, -250, 0));
    step(s); // 적의 자리를 해시에 넣는다
    const [spot] = crowdSpots(s, 1, 420, 80);
    expect(spot.x).toBeGreaterThan(s.player.x + 200);
  });

  it.each(['barrage', 'flameRing', 'arcBolt', 'lanceBeam', 'seekers', 'gravityWell', 'jointFire'] as TacticId[])('%s: 서 있어도 가까운 적에게 피해를 준다', (id) => {
    const s = quiet();
    gain(s, id);
    const foes = [0, 1, 2].map((i) => tough(s, ...at(s, 110 + i * 14, i * 10)));
    play(s, 6);
    expect(foes.some((e) => e.hp < e.maxHp)).toBe(true);
  });

  it('지뢰: 움직인 자리에만 늘고, 상한을 넘지 않는다', () => {
    const s = quiet();
    gain(s, 'mineTrail');
    play(s, 8);
    expect(s.shift.field.mines).toHaveLength(1);
    play(s, 12, [1, 0]);
    expect(s.shift.field.mines).toHaveLength(SHIFT.tactics.mineTrail.max[0]);
    const m = s.shift.field.mines[SHIFT.tactics.mineTrail.max[0] - 2]; // 가깝고 이미 살아난 지뢰
    const e = tough(s, m.x, m.y);
    const ev = play(s, 0.2);
    expect(e.hp).toBeLessThan(e.maxHp);
    expect(ev.some((v) => v.type === 'tacticBlast' && v.src === 'mine')).toBe(true);
  });

  it('보스에게는 분대 레벨의 피해 상승이 일부만 든다. 다른 적에게는 모두 든다', () => {
    const s = quiet();
    startShiftAt(s, SHIFT.level.maxBoostLevel, []);
    const boss = tough(s, ...at(s, 400, 0));
    boss.kind = 'boss';
    const foe = tough(s, ...at(s, 420, 0));
    const full = 1 + SHIFT.level.damage * (SHIFT.level.maxBoostLevel - 1);
    damageEnemy(s, boss, 1000 * full);
    damageEnemy(s, foe, 1000 * full);
    expect(1e6 - boss.hp).toBeCloseTo(1000 * (1 + (full - 1) * SHIFT.level.bossShare), -1);
    expect(1e6 - foe.hp).toBeCloseTo(1000 * full, -1);
  });

  it('냉각 장막: 가까운 적이 느려진다', () => {
    const gone = (on: boolean) => {
      const s = quiet();
      if (on) gain(s, 'cryoField', 3);
      const e = tough(s, ...at(s, 190, 0));
      const x = e.x;
      play(s, 0.8);
      return x - e.x;
    };
    expect(gone(true)).toBeLessThan(gone(false) * 0.8);
  });

  it('장비 순환: 대기 시간이 더 빨리 찬다', () => {
    const left = (on: boolean) => {
      const s = quiet(['rookie'], ['grenade']);
      if (on) gain(s, 'gearCycle');
      const cds = Object.values(s.squad[0].itemCooldowns);
      expect(cds.length).toBeGreaterThan(0);
      for (const cd of cds) cd.left = 10;
      play(s, 2);
      return cds[0].left;
    };
    expect(left(true)).toBeLessThan(left(false) - 0.5);
  });
});

describe('조합', () => {
  it('짝이 겹치지 않고, 두 전술이 모두 2단계면 한 번만 켜진다', () => {
    const used = COMBO_IDS.flatMap((c) => [...COMBOS[c].pair]);
    expect(new Set(used).size).toBe(used.length);
    for (const c of COMBO_IDS) {
      const s = quiet();
      const [a, b] = COMBOS[c].pair;
      gain(s, a, 3);
      gain(s, b, 1);
      expect(comboOn(s.shift, c)).toBe(false);
      expect(gainTactic(s, s.shift, b)).toEqual([c]);
      expect(gainTactic(s, s.shift, b)).toEqual([]);
      expect(s.shift.combos).toEqual([c]);
      expect(combosOf(a)).toEqual([c]);
    }
  });

  it('연쇄 지뢰밭: 지뢰에 쓰러진 적은 반드시 터진다', () => {
    const s = quiet();
    gain(s, 'chainBlast', 2);
    gain(s, 'mineTrail', 2);
    s.shift.rng.next = () => 0.99;
    s.shift.field.mines.push({ x: s.player.x + 300, y: s.player.y, arm: 0 });
    addEnemy(s, 'chaser', ...at(s, 300, 0)).hp = 1;
    expect(play(s, 0.2).filter((v) => v.type === 'tacticBlast').map((v) => v.src)).toEqual(['mine', 'chain']);
    const e = addEnemy(s, 'chaser', ...at(s, 300, 0));
    damageEnemy(s, e, 999);
    expect(play(s, 0.2).some((v) => v.type === 'tacticBlast')).toBe(false); // 지뢰가 아니면 확률을 따른다
  });

  it('화염 파동: 충격파 자리에 불이 남는다', () => {
    const s = quiet();
    gain(s, 'flameRing', 2);
    gain(s, 'shockwave', 2);
    play(s, 0.1);
    expect(s.shift.field.burns).toHaveLength(1);
  });

  it('카드 안내: 짝의 이름을 알리고, 이번에 켜지면 효과를 적는다', () => {
    const s = quiet();
    expect(comboHint(s.shift.tactics, 'fieldAid')).toBeNull();
    expect(comboHint(s.shift.tactics, 'pierce')).toMatchObject({ done: false, text: expect.stringContaining('관통 광선') });
    gain(s, 'pierce', 2);
    gain(s, 'lanceBeam', 1);
    expect(comboHint(s.shift.tactics, 'lanceBeam')).toMatchObject({ done: true, text: expect.stringContaining(COMBOS.prism.line) });
  });
});
