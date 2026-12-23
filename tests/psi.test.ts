// 감응병 (09 6절): 능력 발동 조건과 효과, 의지 저항, 의무병·통제체와의 관계, 감응병 없는 런에 흔적이 없는지.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { findPsiAbility, PSI_ABILITIES, psiAbilitiesOf, psiCastText, psiOptions } from '../src/content/psi';
import { createBreaker } from '../src/simulation/breakers';
import { createController } from '../src/simulation/controllers';
import { createRangedEnemy, makeElite } from '../src/simulation/enemies';
import { enemyWill, isDominated, isPsiHeld, type PsiEvent } from '../src/simulation/psi';
import { resistChance } from '../src/simulation/psiWill';
import { buildMissionReport } from '../src/simulation/report';
import { step } from '../src/simulation/simulation';
import type { Enemy, RunState } from '../src/simulation/state';
import type { PsiLoadout } from '../src/squad/contract';
import { addEnemy, noFire, quietBalance, run, soldier, squadRun, wipe } from './helpers';

const P = BALANCE.psi;
const dt = BALANCE.run.fixedDt;

/** 쏘지 않는 감응병 하나. 의지 200 이면 적이 거의 버티지 못한다(5%) */
function psiRun(psi: PsiLoadout | undefined, will = 200, extra = 0, seed = 1): RunState {
  const squad = [soldier({ id: 'psi', will, ...(psi ? { psi } : {}) })];
  for (let i = 0; i < extra; i++) squad.push(soldier({ id: `m${i}`, will: 30 }));
  const s = squadRun(quietBalance((b) => noFire(b)), squad, seed);
  for (const m of s.squad) m.hp = m.maxHp = 1e6;
  return s;
}

const casts = (s: RunState) => s.events.filter((e): e is Extract<PsiEvent, { type: 'psiCast' }> => e.type === 'psiCast');
function brute(s: RunState, x: number, y: number, hp = 1000): Enemy {
  const e = addEnemy(s, 'brute', x, y);
  e.hp = e.maxHp = hp;
  return e;
}
function ring(s: RunState, n: number, r: number): Enemy[] {
  return Array.from({ length: n }, (_, i) => addEnemy(s, 'chaser', Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r));
}

describe('감응 데이터', () => {
  it('1단계는 하나, 2·3단계는 둘 중 하나이고 고르지 않은 단계는 비운다', () => {
    expect(PSI_ABILITIES.map((a) => a.level)).toEqual([1, 2, 2, 3, 3, 'final']);
    expect(psiOptions(2)).toHaveLength(2);
    expect(psiAbilitiesOf({ level: 1, picks: ['psi_dread'] })).toEqual(['psi_rupture']);
    expect(psiAbilitiesOf({ level: 3, picks: ['psi_dread', 'psi_ward', '모름'] })).toEqual(['psi_rupture', 'psi_dread', 'psi_ward']);
    expect(psiAbilitiesOf({ level: 3, picks: ['psi_ward'] })).toEqual(['psi_rupture', 'psi_ward']);
    expect(psiCastText('psi_dread', 'swarm')).toBe('공포의 파동 · 무리 접근');
  });

  it('의지 저항은 통제체와 같은 식이다', () => {
    expect(resistChance(60, 60)).toBe(0.5);
    expect(resistChance(0, 100)).toBe(0.05);
    expect(resistChance(200, 0)).toBe(0.95);
  });
});

describe('감응병이 없는 런', () => {
  it('감응 상태·이벤트가 전혀 생기지 않는다', () => {
    const s = squadRun(BALANCE, [soldier(), soldier({ id: 'b' })], 7, CHAPTERS[1]);
    run(s, 60);
    expect(s.psi).toBeUndefined();
    expect(s.squad.every((m) => m.psi === undefined && m.steadyLeft === undefined)).toBe(true);
    expect(s.enemies.every((e) => e.psi === undefined)).toBe(true);
    expect(s.events.some((e) => e.type.startsWith('psi'))).toBe(false);
  });

  it('감응병이 있어도 능력을 쓰기 전까지 적 생성은 같다 (전용 난수)', () => {
    const make = (psi?: PsiLoadout) => squadRun(structuredClone(BALANCE), [soldier({ ...(psi ? { psi } : {}) })], 5);
    const a = make();
    const b = make({ level: 1, picks: [] });
    run(a, 10);
    run(b, 10);
    expect(casts(b)).toHaveLength(0);
    expect(b.enemies.map((e) => [e.id, e.x, e.y])).toEqual(a.enemies.map((e) => [e.id, e.x, e.y]));
  });
});

describe('정신 파열', () => {
  it('강한 적에게만 쓰고, 피해를 주고 멈춘다', () => {
    const s = psiRun({ level: 1, picks: [] });
    ring(s, 5, 200);
    run(s, 0.3);
    expect(casts(s)).toHaveLength(0); // 무리에는 쓰지 않는다
    const e = brute(s, 250, 0);
    run(s, 0.3);
    expect(casts(s)).toHaveLength(1);
    expect(casts(s)[0]).toMatchObject({ abilityId: 'psi_rupture', reason: 'strong', targets: 1, resisted: 0 });
    expect(e.hp).toBeLessThan(1000 - P.rupture.damage * 0.7);
    const x = e.x;
    run(s, 1);
    expect(e.x).toBe(x);
    run(s, P.rupture.stunSec);
    expect(e.x).toBeLessThan(x);
    expect(casts(s)).toHaveLength(1); // 쿨다운
    expect(s.squad[0].psi!.uses).toBe(1);
  });

  it('통제체의 정신 교란 예고를 끊는다', () => {
    const s = psiRun({ level: 1, picks: [] });
    brute(s, 60, 0);
    const c = createController(s, 300, 0);
    c.mind!.phase = 'aim';
    c.mind!.timer = 1;
    c.mind!.target = 0;
    c.mind!.hpAtAim = c.hp;
    run(s, 0.2);
    expect(casts(s)[0]).toMatchObject({ reason: 'interrupt' });
    expect(c.mind!.phase).toBe('idle');
    expect(s.squad[0].mindLeft ?? 0).toBe(0);
  });

  it('의지가 낮으면 자주 버티고, 버티면 멈추지 않고 피해가 줄며 "저항" 이벤트가 난다', () => {
    const count = (will: number): number => {
      let n = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const s = psiRun({ level: 1, picks: [] }, will, 0, seed);
        const e = brute(s, 250, 0);
        run(s, 0.2);
        if (casts(s)[0].resisted === 0) continue;
        n++;
        expect(e.fx?.stunLeft ?? 0).toBe(0);
        expect(s.events.some((v) => v.type === 'psiResisted' && v.id === e.id)).toBe(true);
      }
      return n;
    };
    expect(count(20)).toBeGreaterThan(count(80) + 5);
  });
});

describe('용기의 파동', () => {
  const psi: PsiLoadout = { level: 2, picks: ['psi_courage'] };

  it('동료의 정신 교란을 풀고, 지속 중에는 다시 걸리지 않는다. HP 는 회복하지 않는다', () => {
    const s = psiRun(psi, 200, 1);
    s.squad[1].mindLeft = 4;
    s.squad[1].hp = 500;
    run(s, 0.2);
    expect(casts(s)[0]).toMatchObject({ abilityId: 'psi_courage', reason: 'mind' });
    expect(s.squad[1].mindLeft).toBe(0);
    expect(s.squad[1].hp).toBe(500);
    s.squad[0].psi!.abilities = [];
    const c = createController(s, 300, 0);
    Object.assign(c.mind!, { phase: 'aim', timer: 0.05, target: 1, hpAtAim: c.hp });
    run(s, 0.1);
    expect(s.events.some((e) => e.type === 'mindStruck' && e.resisted && e.duration === 0)).toBe(true);
    expect(s.squad[1].mindLeft).toBe(0);
  });

  it('적이 붙으면 쓰고, 닿은 적을 밀어낸다', () => {
    const s = psiRun(psi);
    const es = ring(s, 6, 30);
    run(s, 0.4);
    expect(casts(s)[0]).toMatchObject({ reason: 'surrounded' });
    expect(s.events.some((e) => e.type === 'psiSteadyPush')).toBe(true);
    expect(Math.max(...es.map((e) => Math.hypot(e.x, e.y)))).toBeGreaterThan(50);
  });

  it('교란된 감응병은 능력을 쓰지 못한다', () => {
    const s = psiRun(psi);
    s.squad[0].mindLeft = 2;
    brute(s, 200, 0);
    run(s, 1);
    expect(casts(s)).toHaveLength(0);
  });
});

describe('공포의 파동', () => {
  it('무리가 도망치고 닿아도 피해를 주지 않는다. 끝나면 다시 쫓는다', () => {
    const s = psiRun({ level: 2, picks: ['psi_dread'] });
    const es = ring(s, 12, 110);
    run(s, 0.2);
    const c = casts(s)[0];
    expect(c).toMatchObject({ abilityId: 'psi_dread', reason: 'swarm', radius: P.dread.radius });
    expect(c.targets + c.resisted).toBe(12);
    expect(c.targets).toBeGreaterThan(8);
    const fled = es.filter(isPsiHeld);
    const before = fled.map((e) => Math.hypot(e.x, e.y));
    run(s, 1);
    fled.forEach((e, i) => expect(Math.hypot(e.x, e.y)).toBeGreaterThan(before[i] + 40));
    run(s, P.dread.sec);
    expect(es.some(isPsiHeld)).toBe(false);
    const far = fled.map((e) => Math.hypot(e.x, e.y));
    run(s, 0.5);
    fled.forEach((e, i) => expect(Math.hypot(e.x, e.y)).toBeLessThan(far[i]));
  });

  it('기계와 구조물에는 듣지 않는다', () => {
    const s = psiRun({ level: 2, picks: ['psi_dread'] });
    const es = ring(s, 12, 110);
    for (const e of es) e.role = 'repair_drone';
    run(s, 0.3);
    expect(casts(s)).toHaveLength(0);
  });
});

describe('방어 구역', () => {
  const psi: PsiLoadout = { level: 3, picks: ['psi_ward'] };
  const shot = (s: RunState, x: number, vx: number) =>
    s.enemyShots.push({ x, y: 0, vx, vy: 0, radius: 6, damage: 10, travelLeft: 600, alive: true });

  it('탄이 몰리면 세우고, 밖에서 온 탄만 막으며 힘이 다하면 깨진다', () => {
    const s = psiRun(psi);
    for (let i = 0; i < 4; i++) shot(s, 260 + i * 10, -260);
    run(s, 0.2);
    expect(casts(s)[0]).toMatchObject({ abilityId: 'psi_ward', reason: 'shots' });
    const hp = s.squad[0].hp;
    run(s, 1);
    expect(s.squad[0].hp).toBe(hp);
    expect(s.psi!.wards[0].strength).toBe(P.ward.strength - 4);
    shot(s, 100, -260); // 안에서 쏜 탄은 막지 못한다
    run(s, 0.6);
    expect(s.squad[0].hp).toBeLessThan(hp);
    for (let i = 0; i < P.ward.strength; i++) shot(s, 200 + i, -260);
    run(s, 0.6);
    expect(s.psi!.wards).toHaveLength(0);
    expect(s.events.some((e) => e.type === 'psiWardEnded' && e.broken)).toBe(true);
    expect(s.squad[0].abilityStates.find((a) => a.id === 'psi_ward')!.activeLeft).toBe(0);
  });

  it('돌파체의 돌진을 돔 가장자리에서 멈춘다', () => {
    const s = psiRun(psi);
    s.squad[0].abilityStates.find((a) => a.id === 'psi_rupture')!.cooldownLeft = 99;
    const e = createBreaker(s, 330, 0);
    e.breach!.timer = 0;
    run(s, 0.3);
    expect(casts(s)[0]).toMatchObject({ reason: 'dash' });
    run(s, BALANCE.breaker.aimTime + 0.6);
    expect(s.events.some((v) => v.type === 'psiWardBlocked' && v.dash)).toBe(true);
    expect(s.events.some((v) => v.type === 'breakerHit')).toBe(false);
  });
});

describe('지배', () => {
  const psi: PsiLoadout = { level: 3, picks: ['psi_dominate'] };
  function setup(): { s: RunState; e: Enemy; crowd: Enemy[] } {
    const s = psiRun(psi);
    s.squad[0].abilityStates.find((a) => a.id === 'psi_rupture')!.cooldownLeft = 99;
    const e = brute(s, 200, 0);
    const crowd = [40, 80, 120, 160, 200].map((y) => addEnemy(s, 'chaser', 260, y));
    run(s, 0.2);
    return { s, e, crowd };
  }

  it('정예 하나가 아군이 되어 다른 적을 치고, 분대의 표적과 피해에서 빠진다', () => {
    const { s, e, crowd } = setup();
    expect(casts(s)[0]).toMatchObject({ abilityId: 'psi_dominate', reason: 'elite', targets: 1 });
    expect(isDominated(e)).toBe(true);
    expect(e.suppressed).toBe(true);
    run(s, 3);
    expect(s.events.some((v) => v.type === 'psiAllyStrike')).toBe(true);
    expect(crowd.some((c) => !c.alive)).toBe(true);
    expect(s.squad[0].kills).toBeGreaterThan(0);
    expect(e.hp).toBe(1000);
    run(s, 6);
    expect(isDominated(e)).toBe(false);
    expect(e.suppressed).toBe(false);
    expect(s.events.some((v) => v.type === 'psiEnded' && v.kind === 'dominate')).toBe(true);
  });

  it('감응병이 쓰러지면 바로 풀린다', () => {
    const { s, e } = setup();
    expect(isDominated(e)).toBe(true);
    wipe(s);
    s.phase = 'playing';
    step(s);
    expect(isDominated(e)).toBe(false);
  });

  it('보스·포획 대상·싸울 상대가 없는 정예에게는 쓰지 않는다', () => {
    const s = psiRun(psi);
    s.squad[0].abilityStates.find((a) => a.id === 'psi_rupture')!.cooldownLeft = 99;
    brute(s, 200, 0);
    run(s, 0.5);
    expect(casts(s)).toHaveLength(0);
    s.enemies[0].captureHp = 10;
    for (let i = 0; i < 6; i++) addEnemy(s, 'chaser', 260, i * 30);
    run(s, 0.2);
    expect(casts(s)).toHaveLength(0);
  });

  it('지배된 사수는 거리를 두고 쏜다', () => {
    const s = psiRun(psi);
    s.squad[0].abilityStates.find((a) => a.id === 'psi_rupture')!.cooldownLeft = 99;
    const e = createRangedEnemy(s, 'spitter', 200, 0);
    makeElite(s, e);
    for (let i = 0; i < 6; i++) brute(s, 330, i * 40 - 100, 100 + i);
    e.hp = e.maxHp = 5000;
    run(s, 2);
    expect(isDominated(e)).toBe(true);
    expect(s.events.some((v) => v.type === 'psiAllyStrike' && v.ranged)).toBe(true);
    expect(s.enemyShots).toHaveLength(0);
  });
});

describe('균열 (마지막 작전)', () => {
  const rift = (): PsiLoadout => ({ level: 1, picks: ['psi_rift'] });

  it('성장 단계의 선택지에는 없고, 받은 감응병만 쓴다', () => {
    for (const l of [1, 2, 3] as const) expect(psiOptions(l).some((a) => a.id === 'psi_rift')).toBe(false);
    expect(psiAbilitiesOf(rift())).toEqual(['psi_rupture', 'psi_rift']);
  });

  it('적이 몰린 곳에 잠깐 뒤 터지고, 범위 밖의 적은 그대로다', () => {
    const s = psiRun(rift());
    const pack = Array.from({ length: 14 }, (_, i) => brute(s, 250 + (i % 4) * 14, (i % 5) * 14 - 28, 1000));
    const away = brute(s, -340, 0, 1000);
    s.squad[0].abilityStates.find((a) => a.id === 'psi_rupture')!.cooldownLeft = 99;
    run(s, 0.3);
    expect(casts(s)[0]).toMatchObject({ abilityId: 'psi_rift', reason: 'dense', radius: P.rift.radius });
    expect(pack.every((e) => e.hp === 1000)).toBe(true);
    run(s, P.rift.delay);
    expect(pack.every((e) => e.hp <= 1000 - P.rift.damage)).toBe(true);
    expect(away.hp).toBe(1000);
  });

  it('적이 적고 보스가 없으면 아낀다', () => {
    const s = psiRun(rift());
    ring(s, P.rift.count - 1, 200);
    run(s, 0.4);
    expect(casts(s).some((c) => c.abilityId === 'psi_rift')).toBe(false);
  });
});

describe('공통', () => {
  it('병과 능력을 그대로 갖고 체력만 조금 낮다. 능력 상태가 HUD 배열에 붙는다', () => {
    const s = squadRun(quietBalance(), [soldier({ classId: 'sniper', rank: 1, abilities: ['sniper_marksman'], psi: { level: 2, picks: ['psi_dread'] } })]);
    const m = s.squad[0];
    expect(m.maxHp).toBe(Math.round(100 * P.hpMul));
    expect(m.abilities).toEqual(['sniper_marksman']);
    expect(m.abilityStates.map((a) => a.id)).toEqual(['sniper_marksman', 'psi_rupture', 'psi_dread']);
  });

  it('한 능력을 쓴 뒤 gapSec 동안 다른 능력을 쓰지 않는다', () => {
    const s = psiRun({ level: 2, picks: ['psi_dread'] });
    ring(s, 12, 110);
    brute(s, 250, 0);
    run(s, P.gapSec - 0.1);
    expect(casts(s)).toHaveLength(1);
    run(s, 0.4);
    expect(casts(s).map((c) => c.abilityId)).toEqual(['psi_dread', 'psi_rupture']);
  });

  it('한 감응병이 쓴 파동은 다른 감응병의 같은 능력도 쉬게 한다', () => {
    const psi: PsiLoadout = { level: 2, picks: ['psi_dread'] };
    const s = squadRun(quietBalance((b) => noFire(b)), [soldier({ id: 'a', will: 200, psi }), soldier({ id: 'b', will: 200, psi })], 1);
    for (const m of s.squad) m.hp = m.maxHp = 1e6;
    ring(s, 14, 110);
    run(s, 0.2);
    expect(casts(s).filter((c) => c.abilityId === 'psi_dread')).toHaveLength(1);
    for (const m of s.squad) expect(m.abilityStates.find((a) => a.id === 'psi_dread')!.cooldownLeft).toBeGreaterThan(18 * P.shareMul - 1);
  });

  it('적 의지: 정예·지휘 개체·통제체가 무리보다 높다', () => {
    const s = psiRun(undefined);
    const c = addEnemy(s, 'chaser', 900, 0);
    const base = enemyWill(c);
    makeElite(s, c);
    expect(enemyWill(c)).toBeGreaterThan(base);
    expect(enemyWill(createController(s, 900, 50))).toBeGreaterThan(enemyWill(c));
  });

  it('같은 시드면 결과가 같고, 보고에 쓴 횟수가 담긴다', () => {
    const go = () => {
      // 결정 81(돌격소총 연발)로 분대 화력이 올라 무리가 늦게 모인다: 챕터 1 150초에서 여러 번 쓴다
      const s = squadRun(structuredClone(BALANCE), [soldier({ id: 'p', will: 50, psi: { level: 3, picks: ['psi_dread', 'psi_dominate'] } }), soldier({ id: 'q' })], 11, CHAPTERS[0]);
      run(s, 150);
      wipe(s);
      for (let i = 0; i < 60 * 60 && !s.outcome; i++) step(s);
      return s;
    };
    const a = go();
    const b = go();
    expect(b.kills).toBe(a.kills);
    expect(b.stats).toEqual(a.stats);
    const r = buildMissionReport(a);
    expect(r.soldiers[0].psiUses).toBe(a.squad[0].psi!.uses);
    expect(r.soldiers[0].psiUses).toBeGreaterThan(0);
    expect('psiUses' in r.soldiers[1]).toBe(false);
  });

  it('쿨다운 데이터가 모두 양수이고 설명이 있다', () => {
    for (const a of PSI_ABILITIES) {
      expect(findPsiAbility(a.id)).toBe(a);
      expect(a.trigger.cooldownSec).toBeGreaterThan(0);
      expect(a.description.length).toBeGreaterThan(10);
    }
    expect(dt).toBeGreaterThan(0);
  });
});
