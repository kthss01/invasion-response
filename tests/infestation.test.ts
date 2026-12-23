// 번식체·숙주 (03 3.6.4 D, 챕터 4): 시민 감염, 숙주 부화, 구조 불가와의 연결.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { findChapter, type ChapterDef } from '../src/content/chapters';
import { validateBalance } from '../src/content/validate';
import { damageEnemy, enemyStableId } from '../src/simulation/combat';
import { createEnemy } from '../src/simulation/enemies';
import { createHost } from '../src/simulation/infestation';
import type { RescueObjectiveState } from '../src/simulation/objectives';
import { step } from '../src/simulation/simulation';
import type { Enemy, RunState } from '../src/simulation/state';
import { noFire, placeSquad, quietBalance, run, soldier, squadRun } from './helpers';

/** 자동 생성·연결체·보스 없는 챕터 4 (쏘지 않는 분대) */
function rescueRun(seed = 1): { s: RunState; o: RescueObjectiveState } {
  const c: ChapterDef = structuredClone(findChapter('ch4-night-of-fear')!);
  for (const seg of c.spawn?.schedule ?? []) seg.rate = 0;
  delete c.linkers;
  c.boss = { enabled: false };
  const s = squadRun(quietBalance(noFire), [soldier()], seed, c);
  step(s);
  const o = s.objective;
  if (o.kind !== 'rescue') throw new Error('구조 목표가 아님');
  return { s, o };
}

function infector(s: RunState, x: number, y: number): Enemy {
  const e = createEnemy(s, 'runner', x, y);
  e.role = 'infector';
  return e;
}

const hosts = (s: RunState) => s.enemies.filter((e) => e.alive && e.role === 'host');

describe('번식체·숙주 (03 3.6.4 D)', () => {
  it('기본 수치가 검증을 통과한다', () => {
    expect(validateBalance(BALANCE)).toEqual([]);
  });

  it('번식체는 반경 seekRadius 안의 시민을 대원보다 먼저 노린다', () => {
    const { s, o } = rescueRun();
    const c = o.civilians[0];
    placeSquad(s, c.x + 300, c.y);
    const e = infector(s, c.x - 200, c.y + 1); // 대원보다 시민이 가깝지 않아도 시민 쪽으로
    const d0 = Math.hypot(e.x - c.x, e.y - c.y);
    step(s);
    expect(Math.hypot(e.x - c.x, e.y - c.y)).toBeLessThan(d0);
    // 반경 밖이면 대원을 쫓는다
    const far = infector(s, c.x, c.y + BALANCE.infestation.seekRadius + 400);
    const p = s.squad[0];
    const before = Math.hypot(far.x - p.x, far.y - p.y);
    step(s);
    expect(Math.hypot(far.x - p.x, far.y - p.y)).toBeLessThan(before);
  });

  it('번식체가 시민에 닿으면 시민은 숙주가 된다 (civilianInfected·civilianLost)', () => {
    const { s, o } = rescueRun();
    const c = o.civilians[0];
    placeSquad(s, c.x + 600, c.y);
    infector(s, c.x + 30, c.y);
    run(s, 1);
    expect(c.state).toBe('dead');
    const h = hosts(s);
    expect(h).toHaveLength(1);
    expect(enemyStableId(h[0])).toBe('host');
    expect(h[0].hatchLeft).toBeLessThan(BALANCE.infestation.host.hatchTime);
    expect(s.events.some((e) => e.type === 'civilianInfected')).toBe(true);
  });

  it('한 명을 붙잡은 번식체는 grabTime 동안 멈추고 곁의 다른 시민을 감염시키지 않는다', () => {
    const { s, o } = rescueRun();
    const [c1, c2] = o.civilians;
    placeSquad(s, c1.x + 600, c1.y);
    c2.x = c1.x + 12; // 뭉쳐 있는 시민
    c2.y = c1.y;
    const e = infector(s, c1.x + 20, c1.y);
    step(s);
    expect([c1.state, c2.state].filter((x) => x === 'dead')).toHaveLength(1);
    const x = e.x;
    run(s, BALANCE.infestation.grabTime - 0.1);
    expect([c1.state, c2.state].filter((x) => x === 'dead')).toHaveLength(1);
    expect(Math.abs(e.x - x)).toBeLessThan(e.speed * 0.25); // 스스로 움직이지 않는다 (곁에 생긴 숙주에 조금 밀릴 뿐)
    run(s, 0.3);
    expect([c1.state, c2.state].filter((x) => x === 'dead')).toHaveLength(2);
  });

  it('숙주는 hatchTime 초 뒤 터져 번식 유충 larvae 기를 낸다 (처치로 세지 않는다)', () => {
    const { s } = rescueRun();
    placeSquad(s, 0, 0);
    const h = createHost(s, 600, 0);
    const kills = s.kills;
    run(s, BALANCE.infestation.host.hatchTime - 0.1);
    expect(h.alive).toBe(true);
    run(s, 0.2);
    expect(h.alive).toBe(false);
    expect(s.kills).toBe(kills);
    const larvae = s.enemies.filter((e) => e.id > h.id && e.alive && e.kind === BALANCE.infestation.host.larvaKind && !e.role);
    expect(larvae).toHaveLength(BALANCE.infestation.host.larvae);
  });

  it('터지기 전에 잡으면 유충이 나오지 않는다', () => {
    const { s } = rescueRun();
    placeSquad(s, 0, 0);
    const h = createHost(s, 600, 0);
    run(s, 3);
    damageEnemy(s, h, 1e6, 0);
    run(s, BALANCE.infestation.host.hatchTime);
    expect(s.enemies.some((e) => e.id > h.id)).toBe(false);
    expect(s.events.some((e) => e.type === 'hostHatched')).toBe(false);
  });

  it('쓰러진 대원은 감염되지 않는다', () => {
    const { s } = rescueRun();
    const p = s.squad[0];
    p.hp = 1;
    p.invuln = 0;
    const e = infector(s, p.x + 5, p.y);
    e.contactDamage = 50;
    run(s, 2);
    expect(hosts(s)).toHaveLength(0);
  });

  it('감염으로 살아 있는 시민이 필요 인원보다 적어지면 구조 불가로 자동 철수한다', () => {
    const { s, o } = rescueRun();
    placeSquad(s, 5000, 5000);
    const lose = o.civilians.length - o.def.required + 1;
    for (let i = 0; i < lose; i++) infector(s, o.civilians[i].x + 20, o.civilians[i].y);
    run(s, 2);
    expect(o.civilians.filter((c) => c.state === 'dead').length).toBeGreaterThanOrEqual(lose);
    expect(o.failed).toBe(true);
  });

  it('번식 모체가 낳는 개체는 번식체다', () => {
    const c: ChapterDef = structuredClone(findChapter('ch4-night-of-fear')!);
    for (const seg of c.spawn?.schedule ?? []) seg.rate = 0;
    delete c.linkers;
    c.boss.time = 0.5;
    const s = squadRun(quietBalance(noFire), [soldier()], 1, c);
    run(s, 0.5 + BALANCE.chapterBosses.brood_mother.spawnInterval + 0.2);
    expect(s.enemies.some((e) => e.alive && e.role === 'infector')).toBe(true);
  });

  it('같은 시드면 감염과 부화가 같다 (결정성)', () => {
    const go = () => {
      const { s, o } = rescueRun(5);
      for (const c of o.civilians) infector(s, c.x + 40, c.y + 10);
      run(s, 12);
      return s.enemies.map((e) => `${e.id}:${e.role ?? e.kind}:${e.alive}:${e.x.toFixed(2)}`).join('|');
    };
    expect(go()).toBe(go());
  });
});
