// 소형 장비 9종의 효과 (분대 설계 12.4, 결정 101)
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { ITEMS } from '../src/content/items';
import { enemyFx } from '../src/simulation/abilities';
import { createBreaker } from '../src/simulation/breakers';
import { damageEnemy } from '../src/simulation/combat';
import { createController } from '../src/simulation/controllers';
import { controlSpeedMul } from '../src/simulation/crowdControl';
import { createRangedEnemy } from '../src/simulation/enemies';
import { inMist, plateStopsShot } from '../src/simulation/gear';
import { createHost, updateInfestation } from '../src/simulation/infestation';
import { ITEM_USE, itemBlockReason, useItem } from '../src/simulation/items';
import { storyLaunch } from '../src/simulation/launch';
import { step } from '../src/simulation/simulation';
import { damageSoldier } from '../src/simulation/squad';
import { createRunState, type RunState } from '../src/simulation/state';
import type { DeployedSoldier } from '../src/squad/contract';
import { addEnemy, noFire, quietBalance, run, soldier, squadRun } from './helpers';

const G = BALANCE.gear;
const DT = BALANCE.run.fixedDt;
const NINE = ['personal_shield', 'toxin_liner', 'impact_plate', 'rebreather', 'repair_drone', 'mind_shield', 'mimic_sensor', 'brood_inhibitor', 'deploy_plate'];

/** 적이 움직이지 않고 아무도 쏘지 않는 런 */
function gearRun(squad: DeployedSoldier[], cells = true, enemySpeed = 0): RunState {
  const b = quietBalance((x) => {
    noFire(x);
    for (const e of Object.values(x.enemies)) e.speed = enemySpeed;
  });
  const launch = storyLaunch(CHAPTERS[0], 1, squad);
  const s = createRunState(1, b, cells ? { ...launch, hpCells: true } : launch, CHAPTERS[0]);
  s.cover = null;
  return s;
}

function hit(s: RunState, source?: 'melee' | 'pulse' | 'shot', heavy = false, i = 0, amount = 20): void {
  s.squad[i].invuln = 0;
  if (s.squad[i].cells) s.squad[i].cells!.guard = -99; // 칸 규칙의 막기는 빼고 장비만 본다
  damageSoldier(s, s.squad[i], amount, false, heavy, source);
}

const blockedBy = (s: RunState): string[] => s.events.flatMap((e) => (e.type === 'gearBlocked' ? [e.itemId] : []));

describe('소형 장비 공통', () => {
  it('9종 모두 상태를 만들거나 작전 중 쓸 수 있다', () => {
    for (const id of NINE) {
      expect(ITEMS.some((i) => i.id === id), id).toBe(true);
      const s = gearRun([soldier({ items: [id] })]);
      expect(ITEM_USE[id] !== undefined || s.squad[0].gear !== undefined, id).toBe(true);
    }
  });

  it('이 장비가 없는 대원에게는 상태를 만들지 않는다', () => {
    const s = gearRun([soldier({ items: ['vest', 'grenade'] })]);
    expect('gear' in s.squad[0]).toBe(false);
    run(s, 1);
    expect(s.squadFx.plates).toBeUndefined();
    expect(s.squadFx.mists).toBeUndefined();
  });

  it('장비를 모두 든 분대도 같은 시드면 결과가 같다', () => {
    const play = (): string => {
      const s = squadRun(structuredClone(BALANCE), NINE.map((id, i) => soldier({ id: `g${i}`, items: [id] })).slice(0, 9), 7);
      for (let i = 0; i < 60 * 40 && !s.outcome; i++) {
        if (i % 120 === 0) for (const m of s.squad) if (itemBlockReason(s, m, 0) === null) useItem(s, m, 0, null);
        step(s);
      }
      return JSON.stringify([s.tick, s.squad.map((m) => [m.x, m.y, m.hp, m.gear]), s.enemies.length]);
    };
    expect(play()).toBe(play());
  });
});

describe('개인 보호막', () => {
  for (const cells of [true, false]) {
    it(`한 번을 막고 ${G.shieldSec}초 뒤 다시 찬다 (${cells ? '칸' : '수치'} 규칙)`, () => {
      const s = gearRun([soldier({ items: ['personal_shield'] })], cells);
      const m = s.squad[0];
      hit(s, undefined, true);
      expect(m.hp).toBe(m.maxHp);
      expect(blockedBy(s)).toEqual(['personal_shield']);
      hit(s);
      expect(m.hp).toBeLessThan(m.maxHp); // 빈 동안에는 막지 못한다
      run(s, G.shieldSec - 0.5);
      expect(m.gear!.shieldLeft).toBeGreaterThan(0);
      run(s, 1);
      expect(m.gear!.shieldLeft).toBe(0);
      const hp = m.hp;
      hit(s);
      expect(m.hp).toBe(hp);
    });
  }

  it('칸 규칙의 보호막보다 먼저 쓴다', () => {
    const s = gearRun([soldier({ items: ['personal_shield', 'vest'] })]);
    const before = s.squad[0].cells!.shield;
    expect(before).toBeGreaterThan(0);
    hit(s);
    expect(s.squad[0].cells!.shield).toBe(before);
  });
});

describe('독 저항 내피·충격 흡수 갑판', () => {
  // 내피는 산성 침과 총탄을, 갑판은 붙은 적의 공격을 맡는다 (19 문서 6절)
  for (const [id, mine, other] of [['toxin_liner', 'shot', 'melee'], ['impact_plate', 'melee', 'shot']] as const) {
    it(`${id}: 칸이 닳을 공격(${mine})을 ${G.brace[id].every}번에 한 번 막는다`, () => {
      const s = gearRun([soldier({ items: [id] })]);
      const m = s.squad[0];
      const lost: boolean[] = [];
      for (let i = 0; i < G.brace[id].every * 3; i++) {
        m.hp = m.maxHp;
        hit(s, mine);
        lost.push(m.hp < m.maxHp);
      }
      expect(lost.filter((x) => !x)).toHaveLength(3);
      expect(lost.slice(0, 2)).toEqual([true, false]); // 두 번째 공격부터
    });

    it(`${id}: 맡지 않은 공격(${other})은 막지 않는다`, () => {
      const s = gearRun([soldier({ items: [id] })]);
      for (let i = 0; i < 6; i++) {
        s.squad[0].hp = s.squad[0].maxHp;
        hit(s, other);
        expect(s.squad[0].hp).toBeLessThan(s.squad[0].maxHp);
      }
    });

    it(`${id}: 수치 규칙에서는 그 피해가 ${G.brace[id].cut * 100}% 준다`, () => {
      const s = gearRun([soldier({ items: [id] }), soldier({ id: 'b' })], false);
      hit(s, mine, false, 0, 40);
      hit(s, mine, false, 1, 40);
      const [a, b] = s.squad.map((m) => m.maxHp - m.hp);
      expect(a / b).toBeCloseTo(1 - G.brace[id].cut, 1);
    });
  }

  it('한 칸 남은 대원도 무리에게 계속 맞으면 쓰러진다', () => {
    const s = gearRun([soldier({ items: ['impact_plate', 'personal_shield'] }), soldier({ id: 'b' })]);
    const m = s.squad[0];
    m.hp = 1;
    for (let i = 0; i < 6 && m.state === 'active'; i++) hit(s, 'melee');
    expect(m.state).not.toBe('active');
  });

  it('갑판은 막을 때 내피보다 적을 멀리 민다', () => {
    const push = (id: string, source: 'melee' | 'shot'): number => {
      const s = gearRun([soldier({ items: [id] })]);
      hit(s, source);
      s.squad[0].hp = s.squad[0].maxHp;
      const e = addEnemy(s, 'chaser', s.squad[0].x + 25, s.squad[0].y);
      const x = e.x;
      hit(s, source);
      return e.x - x;
    };
    expect(push('impact_plate', 'melee')).toBeGreaterThan(push('toxin_liner', 'shot'));
  });
});

describe('호흡 보호구', () => {
  it('칸 규칙: 숨 고르기가 빨라지고 1칸 더 찬다', () => {
    const rest = BALANCE.hpCells.breather;
    const go = (items: string[], sec: number): number => {
      const s = gearRun([soldier({ items, maxHp: 200 })]);
      s.squad[0].hp = 1;
      run(s, sec);
      return s.squad[0].hp;
    };
    const once = rest.calmSec * G.rebreather.calmMul + 0.1;
    expect(go(['rebreather'], once)).toBe(2);
    expect(go([], once)).toBe(1);
    expect(go(['rebreather'], rest.calmSec * 8)).toBe(rest.upTo + G.rebreather.extraCells);
    expect(go([], rest.calmSec * 8)).toBe(rest.upTo);
  });

  it('수치 규칙: 맞지 않으면 정해진 비율까지만 천천히 회복한다', () => {
    const s = gearRun([soldier({ items: ['rebreather'] })], false);
    const m = s.squad[0];
    m.hp = 20;
    run(s, G.rebreather.hpCalmSec + 0.1);
    expect(m.hp).toBe(20 + G.rebreather.hp);
    run(s, 60);
    expect(m.hp).toBeCloseTo(m.maxHp * G.rebreather.hpUpTo, 6);
  });
});

describe('수리 드론', () => {
  it('곁의 가장 다친 대원을 간격마다 1칸씩 고친다', () => {
    const s = gearRun([soldier({ items: ['repair_drone'] }), soldier({ id: 'b', maxHp: 200 })]);
    const b = s.squad[1];
    b.hp = 3;
    run(s, G.drone.interval / 2 + 0.2);
    expect(b.hp).toBe(4);
    expect(s.squad[0].gear!.drone!.beamLeft).toBeGreaterThan(0);
    // 의무병의 치료와 쉬는 시간을 함께 세므로 둘 중 긴 쪽마다
    const every = Math.max(G.drone.interval, BALANCE.hpCells.medic.restSec);
    run(s, every - 1);
    expect(b.hp).toBe(4);
    run(s, 1.2);
    expect(b.hp).toBe(5);
  });

  it('멀리 있는 대원은 고치지 않는다', () => {
    const s = gearRun([soldier({ items: ['repair_drone'] }), soldier({ id: 'b' })], false);
    s.squad[1].hp = 50;
    s.squad[1].state = 'downed';
    run(s, G.drone.interval);
    expect(s.events.some((e) => e.type === 'squadHeal')).toBe(false);
  });
});

describe('정신 차폐 장치', () => {
  it('정신 파동이 2칸이 아니라 1칸을 깎고, 수치 규칙에서는 절반만 준다', () => {
    const lose = (items: string[], cells: boolean): number => {
      const s = gearRun([soldier({ items, maxHp: 200 })], cells);
      hit(s, 'pulse', true);
      return s.squad[0].maxHp - s.squad[0].hp;
    };
    expect([lose([], true), lose(['mind_shield'], true)]).toEqual([2, 1]);
    expect(lose(['mind_shield'], false) / lose([], false)).toBeCloseTo(G.mind.pulseMul, 1);
  });

  it('정신 교란에 걸리는 시간이 짧다', () => {
    const peak = (items: string[]): number => {
      const s = gearRun([soldier({ will: 0, items })], false);
      s.squad[0].hp = s.squad[0].maxHp = 1e9;
      createController(s, s.squad[0].x + 200, s.squad[0].y);
      let most = 0;
      for (let i = 0; i < 60 * 20; i++) {
        step(s);
        most = Math.max(most, s.squad[0].mindLeft ?? 0);
      }
      return most;
    };
    const plain = peak([]);
    expect(plain).toBeGreaterThan(0);
    expect(peak(['mind_shield']) / plain).toBeCloseTo(G.mind.timeMul, 1);
  });
});

describe('위장 감지기', () => {
  it('둘레의 적이 정해진 시간 동안 피해를 더 받고, 표적 지정과 겹치지 않는다', () => {
    const s = gearRun([soldier({ items: ['mimic_sensor'] })]);
    const m = s.squad[0];
    const near = addEnemy(s, 'brute', m.x + 100, m.y);
    const far = addEnemy(s, 'brute', m.x + G.scan.radius + 200, m.y);
    expect(useItem(s, m, 0, null)).toBe(true);
    for (const e of [near, far]) e.hp = e.maxHp = 1e6;
    const dealt = (e: typeof near): number => {
      const hp = e.hp;
      damageEnemy(s, e, 100, m.index);
      return hp - e.hp;
    };
    const [a, b] = [dealt(near), dealt(far)];
    expect(a / b).toBeCloseTo(G.scan.damageMul, 2);
    enemyFx(near).markLeft = 5;
    expect(dealt(near) / b).toBeCloseTo(Math.max(G.scan.damageMul, BALANCE.abilityFx.mark.damageMul), 2);
    enemyFx(near).markLeft = 0;
    run(s, G.scan.sec + 0.1);
    expect(near.fx!.scanLeft).toBe(0);
  });

  it('둘레에 적이 없으면 쓰지 못하고 쿨타임도 돌지 않는다', () => {
    const s = gearRun([soldier({ items: ['mimic_sensor'] })]);
    expect(itemBlockReason(s, s.squad[0], 0)).toBe('noTarget');
    expect(useItem(s, s.squad[0], 0, null)).toBe(false);
  });
});

describe('번식 억제제', () => {
  function mistRun(): RunState {
    const s = gearRun([soldier({ items: ['brood_inhibitor'] })]);
    addEnemy(s, 'chaser', s.squad[0].x + 200, s.squad[0].y);
    expect(useItem(s, s.squad[0], 0, { x: s.squad[0].x + 200, y: s.squad[0].y })).toBe(true);
    for (let i = 0; i < 120 && !s.squadFx.mists?.length; i++) step(s);
    return s;
  }

  it('구름 안의 적이 느려지고 시간이 지나면 사라진다', () => {
    const s = mistRun();
    const z = s.squadFx.mists![0];
    const inside = addEnemy(s, 'chaser', z.x, z.y);
    const outside = addEnemy(s, 'chaser', z.x + z.radius + 200, z.y);
    step(s);
    expect(controlSpeedMul(s, inside)).toBe(G.mist.slow);
    expect(controlSpeedMul(s, outside)).toBe(1);
    run(s, G.mist.sec + 0.3);
    expect(s.squadFx.mists).toHaveLength(0);
    expect(controlSpeedMul(s, inside)).toBe(1);
  });

  it('구름 안의 숙주는 부화하지 않는다', () => {
    const s = mistRun();
    const z = s.squadFx.mists![0];
    const [a, b] = [createHost(s, z.x, z.y), createHost(s, z.x + 600, z.y)];
    const left = a.hatchLeft!;
    expect(inMist(s, a)).toBe(true);
    for (let i = 0; i < 60; i++) updateInfestation(s, DT);
    expect(a.hatchLeft).toBe(left);
    expect(b.hatchLeft).toBeCloseTo(left - 1, 4);
  });
});

describe('전개 장갑판', () => {
  function plateRun(speed = 0): RunState {
    const s = gearRun([soldier({ items: ['deploy_plate'] })], true, speed);
    const m = s.squad[0];
    addEnemy(s, 'chaser', m.x + 500, m.y);
    expect(useItem(s, m, 0, { x: m.x + 90, y: m.y })).toBe(true);
    for (let i = 0; i < 120 && !s.squadFx.plates?.length; i++) step(s);
    expect(s.squadFx.plates).toHaveLength(1);
    return s;
  }

  it('던진 쪽을 가로막게 서고 적 탄을 막는다', () => {
    const s = plateRun();
    const p = s.squadFx.plates![0];
    expect(Math.abs(p.uy)).toBeCloseTo(1, 6);
    expect(plateStopsShot(s, p.x, p.y + G.plate.length / 2 - 2, 4)).toBe(true);
    expect(plateStopsShot(s, p.x, p.y + G.plate.length / 2 + 20, 4)).toBe(false);
    const e = createRangedEnemy(s, 'spitter', p.x + 200, p.y);
    e.ranged!.timer = 1e3;
    let shots = 0;
    for (let i = 0; i < 60 * 4; i++) {
      step(s);
      shots = Math.max(shots, s.enemyShots.length);
    }
    expect(shots).toBeGreaterThan(0);
    expect(s.squad[0].hp).toBe(s.squad[0].maxHp);
  });

  it('무리는 돌아서 와야 하고, 시간이 지나면 사라진다', () => {
    const s = plateRun(120);
    const p = s.squadFx.plates![0];
    s.enemies.length = 0;
    const e = addEnemy(s, 'chaser', p.x + 60, p.y + 5);
    let crossed = false;
    for (let i = 0; i < 60 * 3; i++) {
      step(s);
      if (Math.abs(e.y - p.y) < G.plate.length / 2 - 4 && Math.abs(e.x - p.x) < 2) crossed = true;
    }
    expect(crossed).toBe(false);
    run(s, G.plate.sec);
    expect(s.squadFx.plates).toHaveLength(0);
  });

  it('돌파체는 판을 부순다', () => {
    const s = plateRun();
    const p = s.squadFx.plates![0];
    createBreaker(s, p.x, p.y);
    step(s);
    expect(s.squadFx.plates).toHaveLength(0);
    expect(s.events.some((e) => e.type === 'plateBroken')).toBe(true);
  });

  it('쿨타임이 유지 시간보다 길어 이어 세울 수 없다', () => {
    const it0 = ITEMS.find((i) => i.id === 'deploy_plate')!;
    expect(it0.effect!.cooldown!).toBeGreaterThan(G.plate.sec * 2);
  });
});
