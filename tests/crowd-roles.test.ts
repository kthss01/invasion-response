// 군중 역할 행동 (03 3.6.4): 무리장과 굳음, 갑주 파괴, 측면 우회.
import { describe, expect, it } from 'vitest';
import { BALANCE, type Balance } from '../src/content/balance';
import { CHAPTERS, type ChapterDef } from '../src/content/chapters';
import { validateBalance } from '../src/content/validate';
import { damageEnemy } from '../src/simulation/combat';
import { giveCrowdRoles, hasCrowdArmor, isPackLeader } from '../src/simulation/crowdRoles';
import { createEnemy } from '../src/simulation/enemies';
import { step } from '../src/simulation/simulation';
import type { Enemy, RunState } from '../src/simulation/state';
import { DT, noFire, placeSquad, quietBalance, run, soldier, squadRun } from './helpers';

/** 잿빛 척후체만 계속 나오는 밸런스 (무리장 시작 0초, 대원 무기 피해 0) */
function packBalance(mutate?: (b: Balance) => void): Balance {
  return quietBalance((b) => {
    noFire(b);
    b.spawn.schedule = [{ from: 0, to: 1000, rate: 4, weights: { chaser: 1 } }];
    b.crowdRoles.packs.from = 0;
    b.crowdRoles.packs.every = 4;
    mutate?.(b);
  });
}

const leadersOf = (s: RunState): Enemy[] => s.enemies.filter((e) => e.alive && isPackLeader(e));
const membersOf = (s: RunState, leader: Enemy): Enemy[] => s.enemies.filter((e) => e.alive && e.pack && e.pack.leaderId === leader.id && e !== leader);

describe('무리장과 굳음 (03 3.6.4)', () => {
  it('기본 수치가 검증을 통과한다', () => {
    expect(validateBalance(BALANCE)).toEqual([]);
  });

  it('시작 시각 뒤 잿빛 척후체 every 기마다 무리장 1기와 무리원 3~5기가 함께 나온다', () => {
    const s = squadRun(packBalance());
    run(s, 3);
    const leaders = leadersOf(s);
    expect(leaders.length).toBeGreaterThan(0);
    const cfg = s.balance.crowdRoles.packs;
    for (const l of leaders) {
      expect(l.kind).toBe('chaser');
      expect(l.maxHp).toBe(Math.round(s.balance.enemies.chaser.hp * cfg.leaderHpMul));
      expect(l.radius).toBeCloseTo(s.balance.enemies.chaser.radius * cfg.leaderRadiusMul);
      const n = membersOf(s, l).length;
      expect(n).toBeGreaterThanOrEqual(cfg.sizeMin - 1);
      expect(n).toBeLessThanOrEqual(cfg.sizeMax - 1);
    }
  });

  it('무리원 수만큼 생성 예산을 미리 써서 총 적 수는 무리가 없을 때와 거의 같다', () => {
    const withPacks = squadRun(packBalance());
    const without = squadRun(packBalance((b) => (b.crowdRoles.packs.from = 1e9)));
    run(withPacks, 20);
    run(without, 20);
    expect(Math.abs(withPacks.enemies.length - without.enemies.length)).toBeLessThanOrEqual(BALANCE.crowdRoles.packs.sizeMax);
  });

  it('시작 시각 전에는 무리가 없다', () => {
    const s = squadRun(packBalance((b) => (b.crowdRoles.packs.from = 30)));
    run(s, 10);
    expect(s.enemies.some((e) => e.pack)).toBe(false);
  });

  it('작전 데이터에서 끌 수 있다 (ChapterDef.packs = false, 계획 12)', () => {
    const off: ChapterDef = { ...CHAPTERS[0], packs: false };
    const s = squadRun(packBalance(), [soldier()], 1, off);
    run(s, 10);
    expect(s.enemies.some((e) => e.pack)).toBe(false);
  });

  it('작전별 시작 시각을 덮어쓴다', () => {
    const late: ChapterDef = { ...CHAPTERS[0], packs: { from: 5 } };
    const s = squadRun(packBalance(), [soldier()], 1, late);
    run(s, 4);
    expect(s.enemies.some((e) => e.pack)).toBe(false);
    run(s, 4);
    expect(s.enemies.some((e) => e.pack)).toBe(true);
  });

  it('동시 무리장 수 상한을 넘지 않는다', () => {
    const s = squadRun(packBalance((b) => (b.crowdRoles.packs.maxLeaders = 2)));
    for (let i = 0; i < 20 / DT; i++) {
      step(s);
      expect(leadersOf(s).length).toBeLessThanOrEqual(2);
    }
    expect(leadersOf(s).length).toBe(2);
  });

  it('무리장이 죽으면 무리원이 굳는다: 이동·접촉 피해 0, freezeTime 뒤 풀린다', () => {
    const s = squadRun(packBalance());
    run(s, 3);
    const leader = leadersOf(s)[0];
    const members = membersOf(s, leader);
    s.balance.spawn.schedule[0].rate = 0;
    damageEnemy(s, leader, 1e6);
    expect(s.events.some((e) => e.type === 'packBroken' && e.members === members.length)).toBe(true);
    const before = members.map((m) => ({ x: m.x, y: m.y }));
    step(s);
    // 굳은 동안 제자리 (밀어내기로 조금 밀릴 수는 있다)
    members.forEach((m, i) => expect(Math.hypot(m.x - before[i].x, m.y - before[i].y)).toBeLessThan(3));
    // 굳은 무리원이 대원에게 붙어 있어도 접촉 피해가 없다
    const p = s.squad[0];
    p.invuln = 0;
    const hp = p.hp;
    for (const m of members) {
      m.x = p.x;
      m.y = p.y;
    }
    step(s);
    expect(p.hp).toBe(hp);
    run(s, s.balance.crowdRoles.packs.freezeTime + 0.1);
    for (const m of members) {
      expect(m.pack!.frozen).toBe(0);
      expect(m.pack!.leaderId).toBe(-1); // 무리 해산: 다시 굳지 않는다
    }
  });

  it('무리장 곁(auraRadius 안)의 무리원은 빨라지고 멀어지면 원래 속도다', () => {
    const s = squadRun(quietBalance(noFire));
    placeSquad(s, 0, 0);
    s.crowd = { chaserSpawns: 0 };
    const leader = createEnemy(s, 'chaser', 2000, 0);
    leader.pack = { leaderId: leader.id, frozen: 0, boosted: false };
    leader.speed = 0;
    const near = createEnemy(s, 'chaser', 800, 40);
    near.pack = { leaderId: leader.id, frozen: 0, boosted: false };
    const far = createEnemy(s, 'chaser', 800, -400);
    far.pack = { leaderId: leader.id, frozen: 0, boosted: false };
    leader.x = 800;
    leader.y = 0;
    const loneX = createEnemy(s, 'chaser', 800, 400);
    const x0 = { near: near.x, lone: loneX.x };
    step(s);
    expect(near.pack.boosted).toBe(true);
    expect(far.pack.boosted).toBe(false);
    const nearStep = Math.hypot(near.x - x0.near, 0);
    const loneStep = Math.abs(loneX.x - x0.lone);
    expect(nearStep / loneStep).toBeGreaterThan(1.05);
  });

  it('같은 시드면 무리 생성과 위치가 같다 (결정성)', () => {
    const snap = (s: RunState) => s.enemies.map((e) => `${e.id}:${e.x.toFixed(3)},${e.y.toFixed(3)}:${e.pack?.leaderId ?? 'x'}`).join('|');
    const a = squadRun(packBalance(), [soldier()], 7);
    const b = squadRun(packBalance(), [soldier()], 7);
    run(a, 15);
    run(b, 15);
    expect(snap(a)).toBe(snap(b));
  });
});

describe('갑주 파괴 (03 3.6.4)', () => {
  const armorRun = () => {
    const s = squadRun(quietBalance(noFire));
    placeSquad(s, 0, 0);
    return s;
  };
  /** 생성 표에서 나온 것처럼 갑주를 입힌 갑주 돌격체 */
  const armored = (s: RunState, x = 600, y = 0) => {
    const e = createEnemy(s, 'brute', x, y);
    giveCrowdRoles(e);
    return e;
  };

  it('깨지기 전에는 받는 피해 ×damageMul, HP 절반 아래로 내려가면 깨지고 그 뒤에는 그대로 받는다', () => {
    const s = armorRun();
    const a = s.balance.crowdRoles.armor;
    const e = armored(s);
    expect(hasCrowdArmor(e)).toBe(true);
    damageEnemy(s, e, 20);
    expect(e.hp).toBe(e.maxHp - Math.round(20 * a.damageMul));
    expect(e.armorBroken).toBeFalsy();
    // 절반 아래로
    damageEnemy(s, e, Math.ceil((e.hp - e.maxHp * a.threshold) / a.damageMul) + 2);
    expect(e.armorBroken).toBe(true);
    expect(s.events.filter((ev) => ev.type === 'armorBroken')).toHaveLength(1);
    const hp = e.hp;
    damageEnemy(s, e, 10);
    expect(e.hp).toBe(hp - 10);
    // 한 번만 깨진다
    damageEnemy(s, e, 1);
    expect(s.events.filter((ev) => ev.type === 'armorBroken')).toHaveLength(1);
  });

  it('깨지면 이동이 brokenSpeedMul 배 빨라진다', () => {
    const s = armorRun();
    const e = armored(s);
    const v = e.speed;
    damageEnemy(s, e, e.maxHp);
    expect(e.alive).toBe(true); // 감소 때문에 한 번에 죽지 않는다
    expect(e.armorBroken).toBe(true);
    expect(e.speed).toBeCloseTo(v * s.balance.crowdRoles.armor.brokenSpeedMul);
  });

  it('한 번에 죽는 피해면 깨짐 이벤트 없이 죽는다', () => {
    const s = armorRun();
    const e = armored(s);
    expect(damageEnemy(s, e, 1e6)).toBe(true);
    expect(s.events.some((ev) => ev.type === 'armorBroken')).toBe(false);
  });

  it('신병 소총의 처치 발 수는 갑주가 없던 때(HP 90)와 한 발 안쪽이다 — 피해 반올림 포함', () => {
    const damage = BALANCE.squadWeapons.rifle.damage;
    const s = armorRun();
    const e = createEnemy(s, 'brute', 600, 0);
    giveCrowdRoles(e);
    e.hp = e.maxHp = BALANCE.enemies.brute.hp;
    let shots = 0;
    while (e.alive && shots < 100) {
      damageEnemy(s, e, damage);
      shots++;
    }
    // 3점사(한 발 7) 때 맞춘 값이라 같았다. 결정 81 연발(5.6)에서는 갑주 16발 · HP 90 맨몸 17발이고, 0.22초 차이라 HP 72를 그대로 두기로 했다 [잠정]
    expect(shots).toBeGreaterThanOrEqual(Math.ceil(90 / damage) - 1);
    expect(shots).toBeLessThanOrEqual(Math.ceil(90 / damage));
  });

  it('지휘 개체·구조물·원거리·역할처럼 갑주 돌격체 외형만 빌린 적에는 걸지 않는다', () => {
    const s = armorRun();
    const make = (f: (e: Enemy) => void) => {
      const e = createEnemy(s, 'brute', 600, 0);
      f(e);
      giveCrowdRoles(e);
      return e;
    };
    expect(hasCrowdArmor(make((e) => (e.commander = true)))).toBe(false);
    expect(hasCrowdArmor(make((e) => (e.fixed = true)))).toBe(false);
    expect(hasCrowdArmor(make((e) => (e.role = 'outpost_spire')))).toBe(false);
    expect(hasCrowdArmor(make((e) => (e.captureHp = 10)))).toBe(false);
    const chaser = createEnemy(s, 'chaser', 0, 600);
    giveCrowdRoles(chaser);
    expect(hasCrowdArmor(chaser)).toBe(false);
    // 직접 만든 갑주 돌격체(시험용 표적·구조물 등)에는 갑주가 없다
    expect(hasCrowdArmor(createEnemy(s, 'brute', 0, -600))).toBe(false);
  });

  it('생성 표에서 나온 갑주 돌격체는 갑주를 입는다', () => {
    const s = squadRun(quietBalance((b) => (b.spawn.schedule = [{ from: 0, to: 1000, rate: 4, weights: { brute: 1 } }])));
    run(s, 2);
    const brutes = s.enemies.filter((e) => e.kind === 'brute');
    expect(brutes.length).toBeGreaterThan(0);
    expect(brutes.every(hasCrowdArmor)).toBe(true);
  });
});

describe('측면 우회 (03 3.6.4)', () => {
  const flankRun = () => {
    const s = squadRun(quietBalance(noFire));
    placeSquad(s, 0, 0);
    return s;
  };
  /** 생성 표에서 나온 것처럼 역할을 단 추진 척후체 */
  const runner = (s: RunState, x: number, y: number) => {
    const e = createEnemy(s, 'runner', x, y);
    giveCrowdRoles(e);
    return e;
  };
  /** 적 → 가장 가까운 대원 방향과 실제 이동 방향 사이 각도(도, 부호 있음) */
  const turnOf = (s: RunState, e: Enemy): number => {
    const t = s.squad.reduce((a, m) => (Math.hypot(m.x - e.x, m.y - e.y) < Math.hypot(a.x - e.x, a.y - e.y) ? m : a));
    const want = Math.atan2(t.y - e.y, t.x - e.x);
    const x0 = e.x;
    const y0 = e.y;
    step(s);
    const got = Math.atan2(e.y - y0, e.x - x0);
    let d = ((got - want) * 180) / Math.PI;
    while (d > 180) d -= 360;
    while (d < -180) d += 360;
    return d;
  };

  it('멀리서는 표적 방향에서 angleDeg 만큼 벗어나 돌아 들어오고, 좌우는 id 짝홀로 갈린다', () => {
    const s = flankRun();
    const a = runner(s, 900, 0);
    const b = runner(s, 0, 900);
    expect(a.flankSide).toBe(-b.flankSide!);
    const ta = turnOf(s, a);
    const tb = turnOf(s, b);
    expect(Math.abs(Math.abs(ta) - s.balance.crowdRoles.flank.angleDeg)).toBeLessThan(2);
    expect(Math.abs(Math.abs(tb) - s.balance.crowdRoles.flank.angleDeg)).toBeLessThan(2);
    expect(Math.sign(ta)).toBe(-Math.sign(tb));
  });

  it('straightDistance 안에서는 곧장 달려든다', () => {
    const s = flankRun();
    const e = runner(s, 100, 0);
    expect(Math.abs(turnOf(s, e))).toBeLessThan(2);
  });

  it('돌아 들어와도 결국 분대에 닿는다 (나선이 멀어지지 않는다)', () => {
    const s = flankRun();
    s.squad[0].hp = s.squad[0].maxHp = 1e9;
    const e = runner(s, 800, 300);
    run(s, 15);
    expect(Math.hypot(e.x - s.squad[0].x, e.y - s.squad[0].y)).toBeLessThan(60);
  });

  it('직접 만든 추진 척후체와 원거리·역할 적은 곧장 쫓는다', () => {
    const s = flankRun();
    const plain = createEnemy(s, 'runner', 900, 0);
    expect(plain.flankSide).toBeUndefined();
    const linker = createEnemy(s, 'runner', 0, 900);
    linker.role = 'linker';
    giveCrowdRoles(linker);
    expect(linker.flankSide).toBeUndefined();
    expect(Math.abs(turnOf(s, plain))).toBeLessThan(2);
  });

  it('생성 표에서 나온 추진 척후체는 측면 우회를 단다', () => {
    const s = squadRun(quietBalance((b) => (b.spawn.schedule = [{ from: 0, to: 1000, rate: 4, weights: { runner: 1 } }])));
    run(s, 2);
    const rs = s.enemies.filter((e) => e.kind === 'runner');
    expect(rs.length).toBeGreaterThan(0);
    expect(rs.every((e) => e.flankSide === 1 || e.flankSide === -1)).toBe(true);
  });
});
