// 지원 화기·강화·진화 (docs/design/19-modern-squad-combat.md 5.1절, 결정 100·113)
import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../src/content/chapters';
import { BOOST_IDS, COMBO_IDS, COMBOS, combosOf, SHIFT, SUPPORT_IDS, TACTIC_IDS, TACTIC_MAX_RANK, TACTIC_SLOTS, tacticKind, TACTICS, type TacticId } from '../src/content/survivorShift';
import { comboHint, evoRows } from '../src/presentation/shift/tacticPicker';
import { damageEnemy } from '../src/simulation/combat';
import { storyLaunch } from '../src/simulation/launch';
import { chooseTactic, completesCombo, gainTactic, openTacticChoice, shiftArmorMul, shiftDamageMul, startShiftAt } from '../src/simulation/shift';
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
  const offer = (s: ShiftState) => {
    s.shift.pendingPicks += 1;
    s.shift.pickWait = 0;
    openTacticChoice(s);
    return s.shift.choices;
  };

  it('첫 고르기에는 쓸어버리는 지원 화기가 적어도 하나 있다', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const s = createRunState(seed, quietBalance(), { ...storyLaunch(CHAPTERS[0], seed, [soldier()], 4), survivorShift: {} }) as ShiftState;
      expect(offer(s)).toHaveLength(3);
      expect(s.shift.choices.some((id) => TACTICS[id].sweep)).toBe(true);
    }
  });

  it('칸이 비어 있으면 지원 화기와 강화가 함께 나온다', () => {
    const s = quiet();
    gain(s, 'barrage');
    for (let i = 0; i < 6; i++) {
      expect(new Set(offer(s).map(tacticKind)).size).toBe(2);
      chooseTactic(s, 0);
    }
  });

  it('지원 화기와 강화를 여섯 종류씩 가지면 가진 것의 단계만 나오고, 모두 올리면 더 묻지 않는다', () => {
    const s = quiet();
    s.shift.pendingPicks = 100;
    openTacticChoice(s);
    let picks = 0;
    while (s.phase === 'levelup') {
      for (const ids of [SUPPORT_IDS, BOOST_IDS] as (readonly TacticId[])[]) {
        const owned = ids.filter((id) => s.shift.tactics[id] > 0);
        expect(owned.length).toBeLessThanOrEqual(TACTIC_SLOTS);
        if (owned.length === TACTIC_SLOTS) for (const id of s.shift.choices.filter((c) => ids.includes(c))) expect(owned).toContain(id);
      }
      expect(chooseTactic(s, 0)).toBe(true);
      picks++;
    }
    expect(picks).toBe(TACTIC_SLOTS * TACTIC_MAX_RANK * 2);
  });

  it('창과 창 사이에는 간격이 있고, 밀린 고르기는 다음 창에서 이어서 한다', () => {
    const s = quiet();
    offer(s);
    chooseTactic(s, 0);
    expect(s.phase).toBe('playing');
    s.shift.pendingPicks = 2;
    play(s, SHIFT.level.pickGapSec - 1);
    expect([s.phase, s.shift.pendingPicks]).toEqual(['playing', 2]);
    play(s, 1.2);
    expect(s.phase).toBe('levelup');
    chooseTactic(s, 0);
    expect(s.phase).toBe('levelup');
    chooseTactic(s, 0);
    expect(s.phase).toBe('playing');
  });
});

describe('지원 화기', () => {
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

  it.each(['barrage', 'flameRing', 'arcBolt', 'lanceBeam', 'seekers', 'escortDrone', 'cryoField', 'gravityWell', 'jointFire'] as TacticId[])('%s: 서 있어도 가까운 적에게 피해를 준다', (id) => {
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

  it('최루 연막: 가까운 적이 느려진다', () => {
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

  it('화력 통제망: 소형 장비의 대기 시간이 더 빨리 찬다', () => {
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

describe('강화', () => {
  it('철갑탄과 방탄판: 주는 피해와 받는 피해가 단계만큼 바뀐다', () => {
    const s = quiet();
    expect([shiftDamageMul(s), shiftArmorMul(s)]).toEqual([1, 1]);
    gain(s, 'pierce', 2);
    gain(s, 'fieldAid', 3);
    expect(shiftDamageMul(s)).toBeCloseTo(1 + SHIFT.tactics.pierce.damage[1], 6);
    expect(shiftArmorMul(s)).toBe(SHIFT.tactics.fieldAid.damageMul[2]);
  });

  it('경량 군장: 같은 시간에 더 멀리 간다', () => {
    const far = (rank: number) => {
      const s = quiet();
      gain(s, 'mobility', rank);
      play(s, 2, [1, 0]);
      return s.player.x;
    };
    expect(far(3) / far(0)).toBeCloseTo(1 + SHIFT.tactics.mobility.move[2], 1);
  });

  it('대용량 탄창: 고르는 순간 탄창이 커진다', () => {
    const s = quiet();
    const before = s.squad[0].magazine;
    gain(s, 'rapidReload', 2);
    expect(s.squad[0].magazine).toBe(Math.round(before * (1 + SHIFT.tactics.rapidReload.magazine[1])));
  });

  it('고폭 장약과 화력 통제망: 폭발이 넓어지고 더 자주 나간다', () => {
    const shots = (boosts: TacticId[]) => {
      const s = quiet();
      gain(s, 'barrage');
      for (const b of boosts) gain(s, b, 3);
      tough(s, ...at(s, 150, 0)).fixed = true;
      const ev = play(s, 30).filter((v) => v.type === 'tacticBlast');
      return { n: ev.length, radius: ev[0].type === 'tacticBlast' ? ev[0].radius : 0 };
    };
    const [a, b] = [shots([]), shots(['chainBlast', 'gearCycle'])];
    expect(b.radius / a.radius).toBeCloseTo(1 + SHIFT.tactics.chainBlast.radius[2], 5);
    expect(b.n).toBeGreaterThan(a.n);
  });
});

describe('진화', () => {
  it('지원 화기마다 하나씩이고, 최고 단계에 짝 강화가 있어야 한 번만 켜진다', () => {
    expect(COMBO_IDS.map((c) => COMBOS[c].pair[0]).sort()).toEqual([...SUPPORT_IDS].sort());
    for (const c of COMBO_IDS) {
      const s = quiet();
      const [weapon, boost] = COMBOS[c].pair;
      expect([tacticKind(weapon), tacticKind(boost)]).toEqual(['support', 'boost']);
      gain(s, boost, SHIFT.boostRank);
      gain(s, weapon, TACTIC_MAX_RANK - 1);
      expect(comboOn(s.shift, c)).toBe(false);
      expect(completesCombo(s.shift, weapon)).toBe(true);
      expect(gainTactic(s, s.shift, weapon)).toEqual([c]);
      expect(comboOn(s.shift, c)).toBe(true);
      expect(gainTactic(s, s.shift, boost)).toEqual([]);
      expect(s.shift.combos).toEqual([c]);
      expect(combosOf(weapon)).toEqual([c]);
    }
  });

  it('연쇄 지뢰밭: 지뢰에 쓰러진 적만 다시 터진다', () => {
    const s = quiet();
    gain(s, 'chainBlast');
    gain(s, 'mineTrail', 3);
    s.shift.field.mines.push({ x: s.player.x + 300, y: s.player.y, arm: 0 });
    addEnemy(s, 'chaser', ...at(s, 300, 0)).hp = 1;
    expect(play(s, 0.2).filter((v) => v.type === 'tacticBlast').map((v) => v.src)).toEqual(['mine', 'chain']);
    const e = addEnemy(s, 'chaser', ...at(s, 300, 0));
    damageEnemy(s, e, 999);
    expect(play(s, 0.2).some((v) => v.type === 'tacticBlast')).toBe(false);
  });

  it('화염 저지선: 지나온 길에 불이 남고, 진화 전에는 남지 않는다', () => {
    const trail = (boost: boolean) => {
      const s = quiet();
      gain(s, 'flameRing', 3);
      if (boost) gain(s, 'mobility');
      play(s, 2, [1, 0]);
      return s.shift.field.burns.filter((b) => b.trail).length;
    };
    expect(trail(false)).toBe(0);
    expect(trail(true)).toBeGreaterThan(2);
  });

  it('집중 포화: 포탄이 두 배로 떨어진다', () => {
    const shells = (boost: boolean) => {
      const s = quiet();
      gain(s, 'barrage', 3);
      if (boost) gain(s, 'chainBlast');
      for (let i = 0; i < 24; i++) tough(s, ...at(s, 200 * Math.cos(i), 200 * Math.sin(i)));
      return play(s, 3).filter((v) => v.type === 'tacticBlast' && v.src === 'shell').length;
    };
    expect(shells(true)).toBe(shells(false) * SHIFT.combos.saturation.countMul);
  });

  it('카드 안내: 짝의 이름을 알리고, 이번에 진화하면 달라지는 점을 적는다', () => {
    const s = quiet();
    expect(comboHint(s.shift.tactics, 'pierce')).toMatchObject({ done: false, text: expect.stringContaining('지향성 폭약') });
    expect(comboHint(s.shift.tactics, 'lanceBeam')).toMatchObject({ done: false, text: expect.stringContaining('철갑탄') });
    gain(s, 'pierce', 1);
    gain(s, 'lanceBeam', 2);
    expect(comboHint(s.shift.tactics, 'lanceBeam')).toMatchObject({ done: true, text: expect.stringContaining(COMBOS.prism.line) });
    expect(comboHint(s.shift.tactics, 'pierce')?.done).toBe(false);
    // 강화 하나가 진화 둘에 들면 가진 지원 화기의 것, 이번에 진화하는 것을 먼저 보인다
    expect(evoRows(s.shift.tactics, 'chainBlast').map((r) => r.combo)).toEqual(['saturation', 'minefield']);
    gain(s, 'mineTrail', 1);
    expect(evoRows(s.shift.tactics, 'chainBlast')[0]).toMatchObject({ combo: 'minefield', state: 'wait' });
    gain(s, 'barrage', 3);
    expect(evoRows(s.shift.tactics, 'chainBlast')[0]).toMatchObject({ combo: 'saturation', state: 'now' });
  });
});
