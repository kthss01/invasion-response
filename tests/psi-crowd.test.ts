// 뱀서 전환 런의 감응 (18 문서 6절): 무리를 띄우고, 겁을 옮기고, 돔 밖으로 밀고, 무리째 편을 바꾼다. 꺼진 런의 규칙은 psi.test.ts 가 본다.
import { describe, expect, it } from 'vitest';
import { BALANCE, type Balance } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { PSI_ABILITIES, findPsiAbility, type PsiAbilityId } from '../src/content/psi';
import { SHIFT } from '../src/content/survivorShift';
import { enemyFx } from '../src/simulation/abilities';
import { damageEnemy } from '../src/simulation/combat';
import { createController } from '../src/simulation/controllers';
import { isShoved } from '../src/simulation/crowdControl';
import { countNormalAlive, makeElite } from '../src/simulation/enemies';
import { storyLaunch } from '../src/simulation/launch';
import { isDominated, isPsiHeld, type PsiEvent } from '../src/simulation/psi';
import { step } from '../src/simulation/simulation';
import { createRunState, type Enemy, type GameEvent, type RunState } from '../src/simulation/state';
import type { DeployedSoldier, PsiLoadout, RunLaunch } from '../src/squad/contract';
import { addEnemy, noFire, quietBalance, run, soldier, wipe } from './helpers';

const P = BALANCE.psi.crowd;
const DREAD: PsiLoadout = { level: 2, picks: ['psi_dread'] };
const COURAGE: PsiLoadout = { level: 2, picks: ['psi_courage'] };
const WARD: PsiLoadout = { level: 3, picks: ['psi_ward'] };
const DOMINATE: PsiLoadout = { level: 3, picks: ['psi_dominate'] };

interface Options {
  /** 의지 200 이면 정예도 거의 버티지 못한다(5%) */
  will?: number;
  seed?: number;
  man?: Partial<DeployedSoldier> & { tier?: 'conventional' | 'laser' | 'pulse' };
  more?: DeployedSoldier[];
  launch?: Partial<RunLaunch>;
  balance?: (b: Balance) => void;
}

/** 뱀서 전환을 켠 조용한 전장의 쏘지 않는 감응병 하나. 조각을 주워도 전술을 고르느라 멈추지 않는다 */
function crowdRun(psi: PsiLoadout, o: Options = {}): RunState {
  const b = quietBalance((x) => {
    noFire(x);
    o.balance?.(x);
  });
  const squad = [soldier({ id: 'psi', will: o.will ?? 200, psi, ...o.man }), ...(o.more ?? [])];
  const s = createRunState(o.seed ?? 1, b, { ...storyLaunch(CHAPTERS[0], 1, squad), survivorShift: {}, ...o.launch });
  s.spawnBudget = 0;
  s.shift!.levels = false;
  for (const m of s.squad) if (!o.launch?.hpCells) m.hp = m.maxHp = 1e6;
  return s;
}

type Cast = Extract<PsiEvent, { type: 'psiCast' }>;
const of = <T extends GameEvent['type']>(s: RunState, type: T): Extract<GameEvent, { type: T }>[] => s.events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
const casts = (s: RunState, id?: PsiAbilityId): Cast[] => of(s, 'psiCast').filter((e) => !id || e.abilityId === id);
/** 이 능력만 남기고 나머지는 쉬게 한다 */
function only(s: RunState, id: PsiAbilityId): void {
  for (const m of s.squad) for (const a of m.abilityStates) if (findPsiAbility(a.id) && a.id !== id) a.cooldownLeft = 999;
}

/** (x, y) 에 겹치지 않게 모인 무리 n 기 */
function pack(s: RunState, n: number, x: number, y: number, hp = 1000): Enemy[] {
  const side = Math.ceil(Math.sqrt(n));
  return Array.from({ length: n }, (_, i) => {
    const e = addEnemy(s, 'chaser', x + ((i % side) - (side - 1) / 2) * 26, y + (Math.floor(i / side) - (side - 1) / 2) * 26);
    e.hp = e.maxHp = hp;
    return e;
  });
}
/** 분대 둘레 r 에 고르게 선 무리 n 기. turn = 돌려 세우는 칸 수 */
function ring(s: RunState, n: number, r: number, hp = 1000, turn = 0): Enemy[] {
  return Array.from({ length: n }, (_, i) => {
    const a = ((i + turn) / n) * Math.PI * 2;
    const e = addEnemy(s, 'chaser', Math.cos(a) * r, Math.sin(a) * r);
    e.hp = e.maxHp = hp;
    return e;
  });
}
function elite(s: RunState, x: number, y: number, hp = 1000): Enemy {
  const e = addEnemy(s, 'chaser', x, y);
  makeElite(s, e);
  e.hp = e.maxHp = hp;
  return e;
}
function boss(s: RunState, x: number, y: number): Enemy {
  s.tick = Math.round(s.balance.run.bossTime * 60) - 1;
  s.time = s.tick / 60;
  for (let i = 0; i < 5 && !s.boss; i++) step(s);
  s.enemies = [s.boss!];
  Object.assign(s.boss!, { x, y });
  s.events.length = 0;
  for (const m of s.squad) if (m.psi) m.psi.gapLeft = 0;
  return s.boss!;
}

describe('뱀서 전환 런의 감응 데이터', () => {
  it('쿨다운과 지속 시간이 바뀌고, 꺼진 런은 능력 표의 값 그대로다', () => {
    const psi: PsiLoadout = { level: 3, picks: ['psi_dread', 'psi_dominate'] };
    const on = crowdRun(psi);
    const off = createRunState(1, quietBalance(), storyLaunch(CHAPTERS[0], 1, [soldier({ psi })]));
    const max = (s: RunState) => Object.fromEntries(s.squad[0].abilityStates.map((a) => [a.id, a.cooldownMax]));
    expect(max(on)).toEqual({ psi_rupture: 9, psi_dread: 18, psi_dominate: 35 });
    expect(max(off)).toEqual({ psi_rupture: 12, psi_dread: 18, psi_dominate: 35 });
    expect(crowdRun({ level: 3, picks: ['psi_courage', 'psi_ward'] }).squad[0].abilityStates.map((a) => a.cooldownMax)).toEqual([9, 20, 26]);
  });

  it('설명에 적힌 수가 규칙의 수치와 같다', () => {
    const text = (id: PsiAbilityId) => findPsiAbility(id)!.description;
    const sec = (id: PsiAbilityId) => P.times[id]?.durationSec ?? findPsiAbility(id)!.trigger.durationSec;
    P.lift.counts.forEach((n, i) => expect(text('psi_rupture')).toContain(i === 0 ? `무리 ${n}기` : `${i + 1}단계 ${n}기`));
    expect(text('psi_rupture')).toContain(`${BALANCE.psi.rupture.stunSec}초 멈추고`);
    expect(text('psi_courage')).toContain(`${sec('psi_courage')}초 동안`);
    expect(text('psi_courage')).toContain(`${P.courage.everySec}초마다`);
    expect(text('psi_dread')).toContain(`${P.dread.sec}초 동안`);
    expect(text('psi_dread')).toContain(`${Math.round((P.dread.damageTaken - 1) * 100)}% 더`);
    expect(text('psi_ward')).toContain(`${sec('psi_ward')}초 동안`);
    expect(text('psi_dominate')).toContain(`무리 ${P.dominate.followers}기를 ${sec('psi_dominate')}초 동안`);
    for (const a of PSI_ABILITIES) expect(a.description.length, a.id).toBeLessThan(100);
  });
});

describe('정신 파열: 띄웠다 내리꽂기', () => {
  it('강한 적이 없으면 가장 몰린 자리의 무리를 단계마다 10·14·18기 띄우고, 1초 뒤 내리꽂는다', () => {
    for (const level of [1, 2, 3] as const) {
      const s = crowdRun({ level, picks: [] });
      const es = pack(s, 25, 220, 0);
      const alone = pack(s, 3, -200, 0);
      for (const e of es) e.speed = 0; // 걸어오는 무리에 밀리지 않게 세워 둔다
      run(s, 0.2);
      const c = casts(s)[0];
      const up = es.filter((e) => (e.psi?.liftLeft ?? 0) > 0);
      expect(c).toMatchObject({ abilityId: 'psi_rupture', reason: 'dense', targets: P.lift.counts[level - 1], resisted: 0 });
      expect(c.ids!.slice().sort((a, b) => a - b)).toEqual(up.map((e) => e.id));
      expect(s.psi!.lifts).toHaveLength(1);
      expect(s.psi!.lifts[0].enemies.every((e) => Math.hypot(e.x - c.tx, e.y - c.ty) + e.radius <= c.radius + 1e-6)).toBe(true);
      // 끌어모으지 않고 그 자리에 떠 있다. 닿아도 해치지 않는다
      const at = up.map((e) => [e.x, e.y]);
      run(s, 0.6);
      expect(up.map((e) => [e.x, e.y])).toEqual(at);
      expect(up.every((e) => (e.fx!.blindLeft ?? 0) > 0 && e.hp === 1000)).toBe(true);
      run(s, 0.4);
      expect(of(s, 'psiSlam')).toHaveLength(1);
      expect(of(s, 'psiSlam')[0].points).toHaveLength(up.length * 2);
      expect(up.every((e) => e.hp === 1000 - P.lift.damage && e.psi!.liftLeft === 0)).toBe(true);
      expect([...es.filter((e) => !up.includes(e)), ...alone].every((e) => e.hp === 1000)).toBe(true);
      expect(s.psi!.lifts).toHaveLength(0);
      run(s, 2);
      expect(casts(s)).toHaveLength(1); // 쿨다운
      expect(s.squad[0].psi!.uses).toBe(1);
    }
  });

  it('모인 무리가 적으면 쓰지 않고 기다린다', () => {
    const s = crowdRun({ level: 1, picks: [] });
    pack(s, P.lift.min - 1, 220, 0);
    run(s, 0.5);
    expect(casts(s)).toHaveLength(0);
    pack(s, 1, 220, 60);
    run(s, 0.3);
    expect(casts(s)).toHaveLength(1);
  });

  it('강한 적을 먼저 치고, 그 둘레 90 의 무리 6기가 함께 뜬다', () => {
    const s = crowdRun({ level: 3, picks: [] });
    const strong = createController(s, 200, 0);
    strong.hp = strong.maxHp = 1000;
    const es = pack(s, 9, 200, 60);
    pack(s, 25, -220, 0);
    run(s, 0.2);
    const c = casts(s)[0];
    expect(c).toMatchObject({ reason: 'strong', targets: 1 + P.lift.around, resisted: 0 });
    expect(c.ids).toHaveLength(P.lift.around);
    expect(c.ids).not.toContain(strong.id);
    expect(es.filter((e) => (e.psi?.liftLeft ?? 0) > 0)).toHaveLength(P.lift.around);
    expect(strong.psi?.liftLeft ?? 0).toBe(0);
    expect(strong.fx!.stunLeft!).toBeGreaterThan(P.lift.sec);
    expect(strong.hp).toBe(1000 - 60 - 120);
  });

  it('무리에 섞인 정예 변형과 갑주 돌격체는 띄울 무리가 없을 때만 노린다', () => {
    const near = crowdRun({ level: 1, picks: [] });
    const e = elite(near, 60, 0);
    pack(near, 12, 220, 0);
    run(near, 0.2);
    expect(casts(near)[0]).toMatchObject({ reason: 'dense' });
    expect(e.hp).toBe(1000);
    const alone = crowdRun({ level: 1, picks: [] });
    const f = elite(alone, 60, 0);
    run(alone, 0.2);
    expect(casts(alone)[0]).toMatchObject({ reason: 'strong', targets: 1 });
    expect(f.hp).toBeLessThan(1000);
  });

  it('막 멈췄다 풀린 적은 다시 뜨지 않고, 정예와 보스도 뜨지 않는다', () => {
    const s = crowdRun({ level: 3, picks: [] });
    const es = pack(s, 16, 220, 0);
    for (const e of es.slice(0, 8)) enemyFx(e).stunRest = 1;
    const mixed = elite(s, 220, 70);
    run(s, 0.2);
    expect(casts(s)[0].ids).toEqual(expect.arrayContaining(es.slice(8).map((e) => e.id)));
    expect(casts(s)[0].ids).toHaveLength(8);
    expect(mixed.psi?.liftLeft ?? 0).toBe(0);

    const b = crowdRun({ level: 3, picks: [] });
    const lord = boss(b, 200, 0);
    pack(b, 10, 200, 70);
    const hp = lord.hp;
    run(b, 0.2);
    expect(casts(b)[0].reason).toBe('boss');
    expect(lord.hp).toBeLessThan(hp);
    expect(lord.psi?.liftLeft ?? 0).toBe(0);
    expect(lord.fx?.stunLeft ?? 0).toBe(0);
  });

  it('피해에 무기 단계와 분대 레벨 상승이 든다. 균열에는 들지 않는다', () => {
    const s = crowdRun({ level: 1, picks: [] }, { man: { tier: 'pulse' } });
    s.shift!.level = 11;
    const [e] = pack(s, 6, 220, 0);
    run(s, 1.4);
    expect(e.hp).toBe(1000 - Math.round(P.lift.damage * BALANCE.weaponTiers.pulse.damageMul * (1 + SHIFT.level.damage * 10)));

    const r = crowdRun({ level: 1, picks: ['psi_rift'] }, { man: { tier: 'pulse' } });
    r.shift!.level = 11;
    only(r, 'psi_rift');
    const [f] = pack(r, 14, 220, 0);
    run(r, 1);
    expect(casts(r)[0].abilityId).toBe('psi_rift');
    expect(f.hp).toBe(1000 - BALANCE.psi.rift.damage - 300);
  });

  it('떠 있는 사이에 죽은 적은 건너뛰고, 감응병이 쓰러져도 내리꽂는다', () => {
    const s = crowdRun({ level: 1, picks: [] }, { more: [soldier({ id: 'b' })] });
    const es = pack(s, 10, 220, 0);
    run(s, 0.2);
    damageEnemy(s, es[0], 1e6);
    s.squad[0].state = 'downed';
    run(s, 1);
    expect(of(s, 'psiSlam')[0].points).toHaveLength(9 * 2);
    expect(es.slice(1).every((e) => e.hp === 1000 - P.lift.damage)).toBe(true);
  });
});

describe('용기의 파동', () => {
  it('70 안에 6기가 붙으면 쓰고, 6초 동안 붙은 적을 1초마다 48 밀어낸다. 보호막은 주지 않는다', () => {
    const few = crowdRun(COURAGE);
    only(few, 'psi_courage');
    ring(few, P.courage.nearCount - 1, 60);
    run(few, 0.2);
    expect(casts(few)).toHaveLength(0);

    const s = crowdRun(COURAGE, { launch: { hpCells: true } });
    only(s, 'psi_courage');
    const es = ring(s, P.courage.nearCount, 60);
    const [light] = pack(s, 1, 20, 0);
    const heavy = elite(s, -20, 0);
    const far = elite(s, 0, 120);
    const shield = s.squad[0].cells!.shield;
    s.squad[0].invuln = 99; // 칸 규칙에서는 맞는 순간 둘레가 밀려난다
    while (of(s, 'psiSteadyPush').length === 0 && s.tick < 30) step(s);
    expect(casts(s)[0]).toMatchObject({ abilityId: 'psi_courage', reason: 'surrounded' });
    expect(s.squad[0].steadyLeft!).toBeCloseTo(6, 1);
    expect(s.squad[0].cells!.shield).toBe(shield);
    expect(light.fx!.pushX).toBeCloseTo(P.courage.push, 0);
    expect(heavy.fx!.pushX).toBeCloseTo(-P.courage.push * BALANCE.items.pushWeight.elite, 0); // 정예는 덜 밀린다
    // 붙은 적은 모두, 붙지 않은 적은 하나도 밀리지 않는다
    const first = of(s, 'psiSteadyPush')[0];
    expect(first.radius).toBe(s.squad[0].radius + P.courage.reach);
    expect(first.targets).toBe(s.enemies.filter(isShoved).length);
    for (const e of s.enemies) expect(isShoved(e), String(e.id)).toBe(Math.hypot(e.x, e.y) <= first.radius! + e.radius);
    expect(isShoved(far)).toBe(false);
    run(s, 4.4);
    const pushes = of(s, 'psiSteadyPush');
    expect(pushes.length).toBeGreaterThanOrEqual(3);
    expect(pushes.length).toBeLessThanOrEqual(5);
    expect(es.every((e) => Math.hypot(e.x - s.squad[0].x, e.y - s.squad[0].y) < 120)).toBe(true); // 밀려났다 다시 다가온다
    run(s, 2);
    expect(s.squad[0].steadyLeft).toBe(0);
    s.events.length = 0;
    run(s, 1);
    expect(of(s, 'psiSteadyPush')).toHaveLength(0);
  });

  it('보스는 밀리지 않는다', () => {
    const s = crowdRun(COURAGE);
    const lord = boss(s, 60, 0);
    only(s, 'psi_courage');
    s.squad[0].steadyLeft = 5;
    lord.x = 20;
    run(s, 0.1);
    expect(lord.fx?.pushLeft ?? 0).toBe(0);
  });
});

describe('공포의 파동', () => {
  it('260 안에 12기가 모이면 300 안의 무리가 모두 3.5초 달아난다. 무리는 버티지 못한다', () => {
    const few = crowdRun(DREAD);
    only(few, 'psi_dread');
    ring(few, P.dread.count - 1, 200);
    run(few, 0.2);
    expect(casts(few)).toHaveLength(0);

    const s = crowdRun(DREAD, { will: 0 });
    only(s, 'psi_dread');
    const es = [...ring(s, P.dread.count, 200), ...ring(s, 8, 295)];
    run(s, 0.2);
    expect(casts(s)[0]).toMatchObject({ abilityId: 'psi_dread', reason: 'swarm', radius: P.dread.radius, targets: 20, resisted: 0 });
    expect(es.every(isPsiHeld)).toBe(true);
    const before = es.map((e) => Math.hypot(e.x, e.y));
    run(s, 1);
    es.forEach((e, i) => expect(Math.hypot(e.x, e.y)).toBeGreaterThan(before[i] + 60));
    run(s, 2.6);
    expect(es.some(isPsiHeld)).toBe(false);
  });

  it('정예는 의지로 버티고, 겁먹은 적은 피해를 25% 더 받는다. 보스는 겁먹지 않는다', () => {
    const s = crowdRun(DREAD, { will: 0 });
    only(s, 'psi_dread');
    const es = ring(s, P.dread.count, 200);
    const hard = Array.from({ length: 10 }, (_, i) => elite(s, 120, i * 30 - 150));
    run(s, 0.2);
    expect(casts(s)[0].resisted).toBeGreaterThan(6);
    expect(of(s, 'psiResisted')).toHaveLength(casts(s)[0].resisted);
    expect(casts(s)[0].targets + casts(s)[0].resisted).toBe(es.length + hard.length);
    damageEnemy(s, es[0], 100);
    expect(es[0].hp).toBe(875);
    const calm = hard.find((e) => !isPsiHeld(e))!;
    damageEnemy(s, calm, 100);
    expect(calm.hp).toBe(900);
    run(s, 4);
    damageEnemy(s, es[1], 100);
    expect(es[1].hp).toBe(900); // 끝나면 원래대로

    const b = crowdRun(DREAD);
    const lord = boss(b, 100, 0);
    only(b, 'psi_dread');
    ring(b, P.dread.count, 200);
    run(b, 0.2);
    expect(casts(b)).toHaveLength(1);
    expect(isPsiHeld(lord)).toBe(false);
  });

  it('달아나는 무리가 곁의 무리에게 한 번씩 공포를 옮기고, 25기에서 멈춘다', () => {
    const s = crowdRun(DREAD);
    only(s, 'psi_dread');
    const inner = ring(s, 30, 260);
    // 바깥으로 이어진 무리: 달아나는 쪽에 촘촘히 서 있다
    const outer = [340, 370, 400, 430].flatMap((r) => ring(s, 40, r));
    run(s, 0.2);
    expect(casts(s)[0].targets).toBe(inner.length);
    expect(outer.some(isPsiHeld)).toBe(false);
    run(s, 2.5);
    const spread = of(s, 'psiFearSpread');
    expect(spread).toHaveLength(P.dread.spreadMax);
    expect(new Set(spread.map((e) => e.from)).size).toBe(spread.length); // 한 기가 한 번씩
    expect(new Set(spread.map((e) => e.to)).size).toBe(spread.length);
    const ids = new Set(outer.map((e) => e.id));
    expect(spread.every((e) => ids.has(e.to))).toBe(true);
    for (const e of spread) expect(Math.hypot(e.tx - e.x, e.ty - e.y)).toBeLessThanOrEqual(P.dread.reach + 12);
    run(s, 4);
    expect(s.enemies.some(isPsiHeld)).toBe(false);
  });

  it('정예에게는 옮지 않고, 멈춘 동안에는 달아나지 못한다', () => {
    const s = crowdRun(DREAD);
    only(s, 'psi_dread');
    const es = ring(s, P.dread.count, 250);
    const hard = ring(s, 12, 330, 1000, 0.5);
    for (const e of hard) {
      makeElite(s, e);
      e.speed = 0;
    }
    for (const e of es) enemyFx(e).stunLeft = 1;
    run(s, 0.5);
    expect(es.every((e) => Math.abs(Math.hypot(e.x, e.y) - 250) < 1)).toBe(true);
    run(s, 2);
    expect(es.every((e) => Math.hypot(e.x, e.y) > 280)).toBe(true);
    expect(hard.some(isPsiHeld)).toBe(false);
    expect(of(s, 'psiFearSpread')).toHaveLength(0);
  });
});

describe('방어 구역', () => {
  it('150 안에 14기가 몰리면 세우고, 걸어오는 무리를 경계 밖으로 밀어내며 힘이 준다', () => {
    const few = crowdRun(WARD);
    only(few, 'psi_ward');
    ring(few, P.ward.near - 1, 120);
    run(few, 0.2);
    expect(casts(few)).toHaveLength(0);

    const s = crowdRun(WARD);
    only(s, 'psi_ward');
    const es = ring(s, P.ward.near, 120);
    run(s, 0.1);
    expect(casts(s)[0]).toMatchObject({ abilityId: 'psi_ward', reason: 'swarm', radius: P.ward.radius });
    run(s, 0.4);
    expect(es.every((e) => Math.hypot(e.x, e.y) >= P.ward.radius)).toBe(true);
    const hp = s.squad[0].hp;
    run(s, 3);
    expect(es.every((e) => Math.hypot(e.x, e.y) > P.ward.radius - 5)).toBe(true); // 경계를 넘지 못한다
    expect(s.squad[0].hp).toBe(hp);
    const pushed = of(s, 'psiWardPush').reduce((n, e) => n + e.points.length / 2, 0);
    expect(pushed).toBeGreaterThan(P.ward.near * 2);
    expect(s.psi!.wards[0].strength).toBeCloseTo(P.ward.strength - pushed * P.ward.pushCost, 6);
  });

  it('무리에게 힘을 다 쓰면 깨진다', () => {
    const s = crowdRun(WARD, { balance: (b) => void (b.psi.crowd.ward.strength = 3) });
    only(s, 'psi_ward');
    ring(s, 24, 120);
    run(s, 0.3);
    expect(of(s, 'psiWardEnded')[0]).toMatchObject({ broken: true });
    expect(s.psi!.wards).toHaveLength(0);
    expect(of(s, 'psiWardPush').reduce((n, e) => n + e.points.length / 2, 0)).toBe(20);
    expect(s.squad[0].abilityStates.find((a) => a.id === 'psi_ward')!.activeLeft).toBe(0);
  });

  it('정예는 밀리지 않고 느리게 지나온다. 보스는 그대로 걷는다', () => {
    const s = crowdRun(WARD);
    only(s, 'psi_ward');
    s.psi!.wards.push({ x: 0, y: 0, radius: P.ward.radius, left: 5, max: 5, strength: 24, strengthMax: 24, by: 0 });
    const e = elite(s, 140, 0);
    const out = elite(s, -400, 0);
    run(s, 0.1);
    const [x, far] = [e.x, out.x];
    run(s, 1);
    expect(x - e.x).toBeCloseTo((out.x - far) * P.ward.slow, 1);
    expect(isShoved(e)).toBe(false);
    expect(s.psi!.wards[0].strength).toBe(24);

    const b = crowdRun(WARD);
    const lord = boss(b, 145, 0);
    only(b, 'psi_ward');
    b.psi!.wards.push({ x: 0, y: 0, radius: P.ward.radius, left: 5, max: 5, strength: 24, strengthMax: 24, by: 0 });
    run(b, 0.3);
    expect(lord.fx?.pushLeft ?? 0).toBe(0);
  });
});

describe('지배: 무리째 편을 바꾸기', () => {
  function turned(will = 200, seed = 1): { s: RunState; e: Enemy; band: Enemy[]; rest: Enemy[] } {
    const s = crowdRun(DOMINATE, { will, seed });
    only(s, 'psi_dominate');
    const e = elite(s, 200, 0, 5000);
    const band = pack(s, 9, 200, 60, 400);
    const rest = pack(s, 16, 200, -180, 400);
    run(s, 0.2);
    return { s, e, band, rest };
  }

  it('정예와 둘레 120 의 무리 8기가 함께 편을 바꾸고, 끝나면 모두 원래대로 돌아온다', () => {
    const { s, e, band, rest } = turned();
    const c = casts(s)[0];
    expect(c).toMatchObject({ abilityId: 'psi_dominate', reason: 'elite', targets: 9, resisted: 0 });
    expect(c.ids![0]).toBe(e.id);
    const allies = s.enemies.filter(isDominated);
    expect(allies).toHaveLength(9);
    expect(allies.every((a) => a.suppressed && c.ids!.includes(a.id))).toBe(true);
    expect(band.filter(isDominated)).toHaveLength(8);
    expect(countNormalAlive(s)).toBe(26); // 상한에는 그대로 센다
    run(s, 3);
    expect(new Set(of(s, 'psiAllyStrike').map((v) => v.id)).size).toBeGreaterThan(5);
    expect(rest.some((r) => !r.alive || r.hp < 400)).toBe(true);
    expect(allies.every((a) => a.alive && a.hp === a.maxHp)).toBe(true);
    run(s, 5.2);
    expect(s.enemies.some(isDominated)).toBe(false);
    expect(allies.every((a) => !a.suppressed && a.psi!.by === -1 && a.psi!.foe === undefined)).toBe(true);
    expect(of(s, 'psiEnded').filter((v) => v.kind === 'dominate')).toHaveLength(9);
    // 잠깐 멈췄다가 다시 분대로 온다
    run(s, 2);
    const d = allies.map((a) => Math.hypot(a.x, a.y));
    run(s, 0.5);
    expect(allies.filter((a, i) => a.alive && Math.hypot(a.x, a.y) >= d[i] && d[i] > 40)).toHaveLength(0);
  });

  it('정예가 버티면 다음 정예를 한 번 더 노리고, 둘 다 버티면 무리만 데려온다', () => {
    let second = 0;
    let none = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const s = crowdRun(DOMINATE, { will: 30, seed });
      only(s, 'psi_dominate');
      const first = elite(s, 200, 0, 5000);
      const next = elite(s, 200, 30, 4000);
      elite(s, 230, 0, 3000);
      pack(s, 25, 200, -90);
      run(s, 0.2);
      const c = casts(s)[0];
      if (c.resisted === 1) {
        expect(c.ids![0]).toBe(next.id);
        second++;
      }
      if (c.resisted === 2) {
        expect(c).toMatchObject({ reason: 'dense', targets: P.dominate.followers });
        expect([first, next].some(isDominated)).toBe(false);
        none++;
      }
      expect(c.resisted).toBeLessThanOrEqual(P.dominate.tries);
    }
    expect(second).toBeGreaterThan(0);
    expect(none).toBeGreaterThan(0);
  });

  it('무리도 없이 정예만 버텨내면 짧게 쉰다', () => {
    for (let seed = 1; seed <= 24; seed++) {
      const s = crowdRun(DOMINATE, { will: 0, seed });
      only(s, 'psi_dominate');
      elite(s, 200, 0, 5000);
      for (let i = 0; i < 5; i++) elite(s, 260, i * 40, 100).captureHp = 1;
      run(s, 0.2);
      const c = casts(s)[0];
      if (c.targets > 0) continue;
      expect(c).toMatchObject({ targets: 0, resisted: 1 });
      expect(s.squad[0].abilityStates.find((a) => a.id === 'psi_dominate')!.cooldownLeft).toBeCloseTo(35 * P.dominate.resistCooldownMul, 0);
      return;
    }
    expect.fail('한 번도 버티지 않았다');
  });

  it('정예가 없으면 무리가 많을 때만 무리 8기를 데려온다. 상대가 남지 않을 만큼 데려가지 않는다', () => {
    const s = crowdRun(DOMINATE);
    only(s, 'psi_dominate');
    pack(s, P.dominate.followers + P.dominate.crowd - 1, 200, 0);
    run(s, 0.3);
    expect(casts(s)).toHaveLength(0);
    pack(s, 1, 200, 80);
    run(s, 0.2);
    expect(casts(s)[0]).toMatchObject({ reason: 'dense', targets: P.dominate.followers, resisted: 0 });

    const t = crowdRun(DOMINATE);
    only(t, 'psi_dominate');
    elite(t, 200, 0, 5000);
    pack(t, P.dominate.crowd + 3, 200, 60);
    run(t, 0.2);
    expect(casts(t)[0].targets).toBe(1 + 3);
  });

  it('감응병이 쓰러지면 모두 바로 풀린다. 무리장과 보스는 편을 바꾸지 않는다', () => {
    const { s } = turned();
    expect(s.enemies.filter(isDominated)).toHaveLength(9);
    wipe(s);
    s.phase = 'playing';
    step(s);
    expect(s.enemies.some((e) => isDominated(e) || e.suppressed)).toBe(false);

    const b = crowdRun(DOMINATE);
    const lord = boss(b, 200, 0);
    only(b, 'psi_dominate');
    const es = pack(b, 20, 200, 70);
    es[4].pack = { leaderId: es[4].id, frozen: 0, boosted: false };
    run(b, 0.2);
    expect(casts(b)[0]).toMatchObject({ reason: 'dense', targets: P.dominate.followers });
    expect(isDominated(lord)).toBe(false);
    expect(isDominated(es[4])).toBe(false);
  });
});

describe('여럿과 되풀이', () => {
  it('한 감응병이 쓰면 다른 감응병의 같은 능력은 켠 런의 쿨다운의 60% 를 쉰다. 정신 파열은 나누지 않는다', () => {
    const s = crowdRun(DREAD, { more: [soldier({ id: 'b', will: 200, psi: DREAD })] });
    pack(s, 25, 200, 0);
    run(s, 0.2);
    expect(casts(s, 'psi_dread')).toHaveLength(1);
    const left = (i: number, id: string) => s.squad[i].abilityStates.find((a) => a.id === id)!.cooldownLeft;
    const caster = casts(s, 'psi_dread')[0].index;
    expect(left(caster, 'psi_dread')).toBeGreaterThan(17.7);
    expect(left(1 - caster, 'psi_dread')).toBeGreaterThan(18 * BALANCE.psi.shareMul - 0.3);
    expect(left(1 - caster, 'psi_dread')).toBeLessThan(18 * BALANCE.psi.shareMul + 0.01);
    run(s, 5);
    expect(new Set(casts(s, 'psi_rupture').map((c) => c.index)).size).toBe(2);
  });

  it('같은 시드 두 번이 같고, 켠 런에서도 감응병이 없으면 흔적이 없다', () => {
    const go = (psi?: PsiLoadout[]) => {
      const squad = [0, 1, 2, 3].map((i) => soldier({ id: `t${i}`, aim: 65, will: 50, ...(psi?.[i] ? { psi: psi[i] } : {}) }));
      const s = createRunState(9, structuredClone(BALANCE), { ...storyLaunch(CHAPTERS[1], 9, squad, 6), survivorShift: {}, hpCells: true });
      s.shift!.levels = false;
      const seen: string[] = [];
      for (let i = 0; i < 60 * 45 && s.phase === 'playing'; i++) {
        s.moveX = Math.cos(i / 200);
        s.moveY = Math.sin(i / 200);
        step(s);
        for (const e of s.events) if (e.type.startsWith('psi')) seen.push(JSON.stringify(e));
        s.events.length = 0;
      }
      return { seen, kills: s.kills, at: s.enemies.map((e) => [e.id, e.x, e.y, e.hp]), psi: s.psi };
    };
    const both: PsiLoadout[] = [{ level: 3, picks: ['psi_dread', 'psi_dominate'] }, { level: 3, picks: ['psi_courage', 'psi_ward'] }];
    const a = go(both);
    const b = go(both);
    expect(a.seen.length).toBeGreaterThan(20);
    expect(b.seen).toEqual(a.seen);
    expect([b.kills, b.at]).toEqual([a.kills, a.at]);
    const plain = go();
    expect(plain.seen).toHaveLength(0);
    expect(plain.psi).toBeUndefined();
  });
});
