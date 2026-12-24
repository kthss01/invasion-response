// 체력 칸 규칙 (설계 docs/design/17-health-cells.md, 결정 86)
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { cellAbilityText } from '../src/content/cellText';
import { heavyMarks } from '../src/presentation/cellsView';
import { squadBarModel } from '../src/presentation/hud/squadBarModel';
import { woundDuration } from '../src/meta/missions';
import {
  bodyCells,
  cellWoundMissions,
  giveShield,
  groundDamage,
  healCells,
  healShare,
  healSoldier,
  isHeavyHazard,
} from '../src/simulation/healthCells';
import { storyLaunch } from '../src/simulation/launch';
import { damageSoldier } from '../src/simulation/squad';
import { createRunState, type RunState } from '../src/simulation/state';
import { CHAPTERS } from '../src/content/chapters';
import type { DeployedSoldier } from '../src/squad/contract';
import { defaultConfig } from '../src/sandbox/config';
import { buildRunLaunch } from '../src/sandbox/launch';
import { findScenario } from '../src/sandbox/scenarios';
import { digestRun, digestState } from './health-cells-digest';
import { addEnemy, noFire, quietBalance, run, soldier } from './helpers';

const C = BALANCE.hpCells;

/** 칸 규칙을 켠, 적이 저절로 나오지 않는 런 */
function cellRun(squad: DeployedSoldier[] = [soldier()], on = true): RunState {
  const b = quietBalance((x) => {
    noFire(x);
    for (const e of Object.values(x.enemies)) e.speed = 0;
  });
  const launch = storyLaunch(CHAPTERS[0], 1, squad);
  return createRunState(1, b, on ? { ...launch, hpCells: true } : launch, CHAPTERS[0]);
}

function hit(s: RunState, i = 0, heavy = false): void {
  s.squad[i].invuln = 0;
  damageSoldier(s, s.squad[i], 5, false, heavy);
}

/** 쌓인 막기를 비우고 맞는다: 칸이 반드시 닳는다 */
function hurt(s: RunState, i = 0): void {
  s.squad[i].cells!.guard = -1;
  hit(s, i);
}

const armored = (armor: string, items: string[] = []): DeployedSoldier => soldier({ loadout: { weaponTier: 'conventional', armor, items } });

describe('꺼진 런은 칸 규칙의 영향을 받지 않는다', () => {
  it('칸 규칙의 수치를 엉뚱하게 바꿔도 결과가 끝까지 같다 (접촉·탄·치료·투지·업기)', () => {
    const plain = digestRun(11);
    const odd = digestRun(11, {}, (b) => {
      Object.assign(b.hpCells, { base: 1, max: 1, heavyCost: 9, hpPerCell: 1, invuln: 99, bleedMul: 9, fallenInvuln: 9, guardByCells: [9, 9, 9] });
      Object.assign(b.hpCells.push, { radius: 900, dist: 900 });
      Object.assign(b.hpCells.breather, { calmSec: 0.1, upTo: 9 });
      Object.assign(b.hpCells.ease, { shield: 9, calmSec: 0.1 });
    });
    expect(odd).toBe(plain);
    expect(digestRun(11, { hpCells: true })).not.toBe(plain); // 요약값이 규칙의 차이를 실제로 잡아낸다
  }, 60_000);

  it('피해는 적힌 수치만큼 깎이고 무적 시간과 피해 감소도 전과 같다', () => {
    const s = cellRun([soldier({ defense: 25 })], false);
    const m = s.squad[0];
    damageSoldier(s, m, 20, false, true);
    expect(m.hp).toBe(m.maxHp - Math.round(20 * (1 - m.mods.damageReduction)));
    expect(m.invuln).toBe(BALANCE.squad.invulnTime * m.mods.invulnMul);
    expect(s.events.some((e) => e.type === 'cellLost')).toBe(false);
  });

  it('대원에게 칸 상태를 만들지 않고 칸 함수도 아무 일을 하지 않는다', () => {
    const s = cellRun([soldier()], false);
    const m = s.squad[0];
    expect(m.cells).toBeUndefined();
    expect(giveShield(s, m)).toBe(false);
    expect(groundDamage(s, m, 1, () => expect.unreachable())).toBe(false);
    m.hp = 50;
    expect(healSoldier(s, m, 10)).toBe(10);
    expect(healShare(s, m, 0.1)).toBe(10);
    expect(squadBarModel(s)[0].shield).toBeNull();
  });
});

describe('출격할 때 칸으로 바꾸기', () => {
  it('저장된 최대 체력이 높을수록 칸이 늘고 상한이 있다', () => {
    const s = cellRun();
    expect(bodyCells(s, 60)).toBe(3);
    expect(bodyCells(s, 129)).toBe(3);
    expect(bodyCells(s, 130)).toBe(4);
    expect(bodyCells(s, 999)).toBe(C.max);
  });

  it('방어구는 칸이나 보호막이 된다', () => {
    const of = (d: DeployedSoldier): [number, number] => {
      const m = cellRun([d]).squad[0];
      return [m.maxHp, m.cells!.shield];
    };
    expect(of(armored('armor_basic'))).toEqual([3, 0]);
    expect(of(armored('armor_reinforced'))).toEqual([3 + C.gear.armor_reinforced.cells, C.gear.armor_reinforced.shield]);
    expect(of(armored('armor_alloy'))).toEqual([3 + C.gear.armor_alloy.cells, C.gear.armor_alloy.shield]);
    expect(of(armored('armor_basic', ['vest']))).toEqual([3, C.gear.vest.shield]);
  });

  it('기갑병은 조종사의 칸 위에 슈트의 칸을 더한다', () => {
    const s = cellRun([soldier({ classId: 'heavy', mech: { suit: 1, picks: [] } })]);
    expect(s.squad[0].maxHp).toBe(3 + C.suitCells[1]);
  });
});

describe('맞기', () => {
  it('피해량과 관계없이 한 번에 1칸, 큰 공격은 2칸', () => {
    const s = cellRun([soldier({ maxHp: 200 })]);
    const m = s.squad[0];
    expect(m.hp).toBe(5);
    damageSoldier(s, m, 500);
    expect(m.hp).toBe(4);
    hit(s, 0, true);
    expect(m.hp).toBe(2);
    expect(s.events.filter((e) => e.type === 'cellLost').map((e) => 'cost' in e && e.cost)).toEqual([1, 2]);
  });

  it('맞은 직후에는 무적이고 주변 적이 밀려난다', () => {
    const s = cellRun();
    const m = s.squad[0];
    const e = addEnemy(s, 'chaser', m.x + 20, m.y);
    const before = e.x;
    damageSoldier(s, m, 5);
    damageSoldier(s, m, 5);
    expect(m.hp).toBe(2);
    expect(m.invuln).toBeGreaterThanOrEqual(C.invulnMin);
    expect(e.x - before).toBeCloseTo(C.push.dist, 3);
  });

  it('보호막은 큰 공격이라도 한 번을 막는다', () => {
    const s = cellRun([armored('armor_reinforced')]);
    hit(s, 0, true);
    expect(s.squad[0].hp).toBe(3);
    expect(s.squad[0].cells!.shield).toBe(0);
    hit(s);
    expect(s.squad[0].hp).toBe(2);
  });

  it('피해 감소 25%는 네 번에 한 번을 막는다', () => {
    const s = cellRun([soldier({ defense: 25, maxHp: 200 })]);
    for (let i = 0; i < 4; i++) hit(s);
    expect(s.squad[0].hp).toBe(2);
    expect(s.events.filter((e) => e.type === 'cellBlocked')).toHaveLength(1);
  });

  it('남은 칸이 적을수록 막기가 많이 쌓인다: 3칸은 두 번은 그대로 닳고, 마지막 칸에서 두 번 버틴 뒤 쓰러진다', () => {
    const s = cellRun();
    const left: number[] = [];
    for (let i = 0; i < 5; i++) {
      hit(s);
      left.push(s.squad[0].hp);
    }
    expect(left).toEqual([2, 1, 1, 1, 0]);
    expect(s.squad[0].state).toBe('downed');
    for (let i = 1; i < 3; i++) expect(C.guardByCells[i - 1]).toBeGreaterThan(C.guardByCells[i]);
    expect(C.guardByCells[0]).toBeLessThan(1); // 늘 막는 대원은 없다
  });

  it('칸만 켜지는 방어전과 비밀 작전은 칸이 넉넉할 때도 조금 막는다. 늘 막지는 않는다', () => {
    const lost = (kind: string): number => {
      const s = cellRun();
      s.objective = { ...s.objective, kind } as RunState['objective'];
      let n = 0;
      for (let i = 0; i < 10; i++) {
        s.squad[0].hp = 3;
        hit(s);
        n += 3 - s.squad[0].hp;
      }
      return n;
    };
    expect(lost('survive')).toBe(10);
    for (const kind of ['defend', 'covert']) {
      expect(lost(kind)).toBeLessThan(10);
      expect(lost(kind)).toBeGreaterThan(0);
      for (let i = 0; i < 3; i++) expect(C.guardByCells[i] + C.guardByKind[kind]![i]).toBeLessThan(1);
    }
  });

  it('마지막 칸이 닳으면 쓰러지고 남은 대원이 잠깐 무적이 된다', () => {
    const s = cellRun([soldier({ id: 'a' }), soldier({ id: 'b' })]);
    for (let i = 0; i < 3; i++) hurt(s);
    expect(s.squad[0].state).toBe('downed');
    expect(s.squad[1].invuln).toBe(C.downPush.squadInvuln);
  });

  it('쓰러진 동료가 있으면 맞은 뒤 무적이 길어진다', () => {
    const s = cellRun([soldier({ id: 'a' }), soldier({ id: 'b' })]);
    hit(s, 1);
    const alone = s.squad[1].invuln;
    for (let i = 0; i < 3; i++) hurt(s, 0);
    hit(s, 1);
    expect(s.squad[1].invuln).toBeGreaterThan(alone);
    expect(s.squad[1].invuln).toBeLessThanOrEqual(C.fallenInvulnMax);
  });

  it('바닥 피해는 정한 시간을 머물 때마다 한 번 맞은 것으로 센다', () => {
    const s = cellRun();
    let n = 0;
    for (let i = 0; i < 60 * C.groundSec; i++) groundDamage(s, s.squad[0], 1 / 60, () => n++);
    expect(n).toBeGreaterThanOrEqual(1);
  });

  it('2칸 공격만 화면에 표시한다: 포격·정신 파동·자폭은 하고 착지·투척탄은 하지 않는다', () => {
    expect(['artillery', 'pulse', 'selfDestruct', 'landing', 'grenade'].map((kind) => isHeavyHazard({ kind } as never))).toEqual([true, true, true, false, false]);
    const s = cellRun();
    const h = { x: 10, y: 20, radius: 50, inner: 0, delayLeft: 1, delayMax: 1, damage: 5 };
    s.hazards.push({ ...h, kind: 'artillery' }, { ...h, kind: 'grenade' });
    expect(heavyMarks(s)).toEqual([{ x: 10, y: 20 }]);
  });

  it('돌파체 돌진과 응답회 저격은 겨누는 동안에만 2칸 표시가 뜬다', () => {
    const s = cellRun();
    const breaker = addEnemy(s, 'brute', 300, 0);
    breaker.breach = { phase: 'walk', timer: 0, dirX: -1, dirY: 0, left: 0, target: -1, hit: 0 };
    expect(heavyMarks(s)).toEqual([]);
    breaker.breach.phase = 'aim';
    expect(heavyMarks(s)).toEqual([{ x: 300 - BALANCE.breaker.dashDistance * 0.5, y: 0 }]);
    breaker.breach.phase = 'dash';
    const sniper = addEnemy(s, 'chaser', 0, 200);
    sniper.rival = { mode: 'aim', attack: 'snipe', dirX: 0, dirY: -1 } as unknown as NonNullable<typeof sniper.rival>;
    expect(heavyMarks(s)).toEqual([{ x: 0, y: 110 }]);
    sniper.rival.attack = 'rifle';
    expect(heavyMarks(s)).toEqual([]);
  });
});

describe('회복과 의무병', () => {
  const medic = (id: string, abilities: string[]): DeployedSoldier => soldier({ id, classId: 'support', rank: 3, abilities });

  it('수치 회복은 모여서 1칸이 되고, 칸 회복은 최대 칸을 넘지 않는다', () => {
    const s = cellRun();
    const m = s.squad[0];
    m.hp = 1;
    expect(healSoldier(s, m, C.hpPerCell - 1)).toBe(0);
    expect(healSoldier(s, m, 1)).toBe(1);
    expect(healCells(s, m, 5)).toBe(1);
    expect(m.hp).toBe(3);
  });

  it('맞지 않고 있으면 숨을 고르고 1칸을 되찾는다', () => {
    const s = cellRun();
    s.squad[0].hp = 1;
    run(s, C.breather.calmSec + 0.5);
    expect(s.squad[0].hp).toBeGreaterThanOrEqual(2);
  });

  it('감응병은 숨을 고르는 데 두 배 걸린다', () => {
    const s = cellRun([soldier({ id: 'a' }), soldier({ id: 'b', psi: { level: 1, picks: [] } })]);
    for (const m of s.squad) m.hp = 1;
    run(s, C.breather.calmSec + 0.5);
    expect(s.squad.map((m) => m.hp)).toEqual([2, 1]);
    run(s, C.breather.calmSec * (C.psiBreathMul - 1));
    expect(s.squad.map((m) => m.hp)).toEqual([2, 2]);
  });

  it('의무병이 둘이어도 같은 대원을 곧바로 두 번 치료하지 못한다', () => {
    const s = cellRun([soldier({ id: 'a', maxHp: 200 }), medic('m1', ['support_medic_kit']), medic('m2', ['support_medic_kit'])]);
    s.squad[0].hp = 3; // 숨 고르기 대상이 아니다
    run(s, C.medic.restSec * 0.9);
    expect(s.squad[0].hp).toBe(4);
  });

  it('방호 자극제는 보호막이 없는 대원 한 명에게 보호막을 건다', () => {
    const s = cellRun([soldier({ id: 'a' }), medic('m', ['support_medic_kit', 'support_combat_stim'])]);
    const shields = (): number => s.squad.reduce((n, m) => n + m.cells!.shield, 0);
    for (let i = 0; i < 60 * 30 && shields() === 0; i++) {
      while (s.enemies.length < 3) addEnemy(s, 'chaser', s.player.x + 110, s.player.y - 60 + s.enemies.length * 60); // 발동 조건: 가까운 적 3
      run(s, 1 / 60);
    }
    expect(shields()).toBe(1);
    expect(cellAbilityText('support_combat_stim')?.name).toBe('방호 자극제');
  });

  it('보호막은 겹쳐 쌓이지 않는다', () => {
    const s = cellRun();
    expect(giveShield(s, s.squad[0], 'medic')).toBe(true);
    expect(giveShield(s, s.squad[0], 'medic')).toBe(false);
  });
});

describe('부상', () => {
  it('마지막 1칸까지 몰린 대원은 치료받아도 쉬고, 쓰러졌던 대원은 더 오래 쉰다', () => {
    const s = cellRun();
    const m = s.squad[0];
    hurt(s);
    expect([m.hp, cellWoundMissions(s, m)]).toEqual([2, 0]);
    hurt(s);
    expect([m.hp, cellWoundMissions(s, m)]).toEqual([1, C.wound.hurt]);
    healCells(s, m, 2);
    expect([m.hp, cellWoundMissions(s, m)]).toEqual([3, C.wound.hurt]);
    m.downedCount = 1;
    expect(cellWoundMissions(s, m)).toBe(C.wound.downed);
  });

  it('메타는 칸 규칙의 부상 기간에도 단축을 적용한다', () => {
    const r = { downedCount: 1, damageTaken: 900, woundMissions: 2 } as never;
    expect(woundDuration(r)).toBe(2);
    expect(woundDuration(r, 1)).toBe(1);
  });
});

describe('다른 규칙과 함께', () => {
  it('테스트 모드 카드 두 장이 스위치를 켠다: 체력 칸만, 뱀서 전환과 함께', () => {
    const on = (id: string): [boolean, boolean] => {
      const launch = buildRunLaunch(findScenario(id)!.apply(defaultConfig()).ground);
      return [launch.hpCells === true, launch.survivorShift !== undefined];
    };
    expect(on('hp-cells')).toEqual([true, false]);
    expect(on('hp-cells-shift')).toEqual([true, true]);
    expect(on('surrounded')).toEqual([false, false]);
  });

  it('켠 런도 같은 시드에서 같은 결과이고, 칸은 늘 정수로 남는다', () => {
    const a = digestState(11, { hpCells: true }, 60);
    const b = digestState(11, { hpCells: true }, 60);
    expect(a.squad.map((m) => [m.hp, m.x, m.y])).toEqual(b.squad.map((m) => [m.hp, m.x, m.y]));
    for (const m of a.squad) {
      expect(Number.isInteger(m.hp) && Number.isInteger(m.maxHp)).toBe(true);
      expect(m.hp).toBeLessThanOrEqual(m.maxHp);
    }
  }, 30_000);

  it('뱀서 전환과 함께 켜도 칸은 정수로 남는다', () => {
    const s = digestState(12, { hpCells: true, survivorShift: {} }, 60);
    expect(s.squad.every((m) => Number.isInteger(m.hp) && m.hp <= m.maxHp)).toBe(true);
  }, 30_000);
});
