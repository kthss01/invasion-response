// 병과 능력의 새 규칙과 갈래 전문화 (18 문서 1절)
import { describe, expect, it } from 'vitest';
import { BALANCE, type Balance } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { InteriorBuilder } from '../src/interior/layout';
import { abilityState, updateAbilities, type ClassFxEvent, type ClassFxKind } from '../src/simulation/abilities';
import { spawnChapterBoss } from '../src/simulation/chapterThreats';
import { CoverField } from '../src/simulation/cover';
import { storyLaunch } from '../src/simulation/launch';
import { step } from '../src/simulation/simulation';
import { damageSoldier, squadSpeed } from '../src/simulation/squad';
import { createRunState, type RunState } from '../src/simulation/state';
import type { DeployedSoldier } from '../src/squad/contract';
import { addEnemy, DT, noFire, quietBalance, run, soldier } from './helpers';

const FX = BALANCE.abilityFx;

/** 적이 서 있고 대원의 공격이 피해를 주지 않는 수치 */
const calm = (mutate?: (b: Balance) => void): Balance =>
  quietBalance((b) => {
    noFire(b);
    for (const e of Object.values(b.enemies)) e.speed = 0;
    mutate?.(b);
  });

/** 지형이 끼지 않는 런. cells 면 체력 칸 규칙을 켠다 */
function start(squad: DeployedSoldier[], opts: { cells?: boolean; b?: Balance } = {}): RunState {
  const launch = storyLaunch(CHAPTERS[0], 1, squad);
  const s = createRunState(1, opts.b ?? calm(), opts.cells ? { ...launch, hpCells: true } : launch, CHAPTERS[0]);
  s.cover = null;
  return s;
}

const shown = (s: RunState, kind: ClassFxKind): ClassFxEvent[] => s.events.filter((e): e is ClassFxEvent => e.type === 'classFx' && e.kind === kind);
const triggered = (s: RunState, id: string): number => s.events.filter((e) => e.type === 'abilityTriggered' && e.abilityId === id).length;

describe('돌입', () => {
  const abilities = ['assault_close_quarters'];
  const assault = (more: string[] = []): DeployedSoldier => soldier({ classId: 'assault', rank: 7, abilities: [...abilities, ...more] });
  /** 오른쪽 dist 에 적 셋 */
  const threeAt = (s: RunState, dist: number): void => {
    for (const dy of [0, 30, -30]) addEnemy(s, 'chaser', s.squad[0].x + dist, s.squad[0].y + dy).hp = 1e6;
  };

  it('가장 가까운 적 쪽으로 70 뛰쳐나갔다가 4초 뒤 0.4초에 걸쳐 제자리로 돌아온다', () => {
    const s = start([assault()]);
    const m = s.squad[0];
    const home = m.x;
    threeAt(s, 140);
    run(s, 0.6);
    expect(m.x - home).toBeCloseTo(FX.closeQuarters.dist, 3);
    expect(m.y).toBeCloseTo(s.player.y, 3);
    expect(shown(s, 'lunge')).toMatchObject([{ index: 0, tx: home + FX.closeQuarters.dist, sec: 4 }]);
    run(s, 3.6); // 돌입이 끝나 돌아오는 중
    expect(shown(s, 'lungeEnd')).toMatchObject([{ index: 0, sec: FX.closeQuarters.returnSec }]);
    expect(m.x - home).toBeGreaterThan(5);
    expect(m.x - home).toBeLessThan(FX.closeQuarters.dist - 5);
    run(s, FX.closeQuarters.returnSec);
    expect(m.x).toBeCloseTo(home, 3);
    expect(m.lunge).toBeUndefined();
  });

  it('적의 코앞에서 멈춘다: 몸으로 치지 않는다', () => {
    const s = start([assault()]);
    const m = s.squad[0];
    threeAt(s, 80);
    run(s, 0.6);
    const near = Math.min(...s.enemies.map((e) => Math.hypot(e.x - m.x, e.y - m.y) - e.radius - m.radius));
    expect(near).toBeCloseTo(FX.closeQuarters.gap, 3);
    expect(s.enemies.every((e) => e.hp === 1e6)).toBe(true);
  });

  it('적이 둘이면 나가지 않고, 이미 붙어 있으면 제자리에서 쏜다', () => {
    const two = start([assault()]);
    addEnemy(two, 'chaser', two.squad[0].x + 100, two.squad[0].y).hp = 1e6;
    addEnemy(two, 'chaser', two.squad[0].x + 100, two.squad[0].y + 30).hp = 1e6;
    run(two, 0.5);
    expect(two.squad[0].lunge).toBeUndefined();
    const close = start([assault()], { b: calm((b) => (b.enemies.chaser.contactDamage = 0)) });
    threeAt(close, 20);
    run(close, 0.3);
    expect(close.squad[0].lunge?.dist).toBe(0);
    expect(abilityState(close.squad[0], 'assault_close_quarters')!.activeLeft).toBeGreaterThan(3);
  });

  it('전력 질주면 100까지 나가고 8초마다 쓴다', () => {
    const s = start([assault(['assault_dash'])]);
    const m = s.squad[0];
    const home = m.x;
    threeAt(s, 149);
    run(s, 0.6);
    expect(m.x - home).toBeCloseTo(FX.dash.dist, 3);
    expect(abilityState(m, 'assault_close_quarters')!.cooldownMax).toBe(FX.dash.closeQuartersCooldown);
  });

  it('엄폐물을 뚫지 않고 그 앞에서 멈춘다', () => {
    const s = start([assault()]);
    const m = s.squad[0];
    const wall = { kind: 'barrier', x: m.x + 50, y: m.y, w: 10, h: 80, angle: 0 } as never;
    s.cover = new CoverField({ obstacles: () => [wall] });
    threeAt(s, 140);
    run(s, 0.6);
    expect(m.lunge!.dist).toBeGreaterThan(0);
    expect(m.x + m.radius).toBeLessThanOrEqual(m.x - m.lunge!.dist + 45 + 1e-6);
  });

  it('동료를 업거나 쓰러지거나 수송기가 내리면 바로 끝나고, 업은 동안에는 나가지 않는다', () => {
    const lunging = (): RunState => {
      const s = start([assault(), soldier({ id: 'b' })]);
      threeAt(s, 140);
      run(s, 0.3);
      expect(s.squad[0].lunge).toBeDefined();
      return s;
    };
    const carry = lunging();
    carry.squad[1].x = carry.squad[0].x;
    carry.squad[1].y = carry.squad[0].y;
    damageSoldier(carry, carry.squad[1], 1e9);
    run(carry, 0.1);
    expect(carry.squad[0].carrying).toBe(1);
    expect(carry.squad[0].lunge).toBeUndefined();
    abilityState(carry.squad[0], 'assault_close_quarters')!.cooldownLeft = 0;
    run(carry, 0.3);
    expect(carry.squad[0].lunge).toBeUndefined();
    expect(abilityState(carry.squad[0], 'assault_close_quarters')!.cooldownLeft).toBe(0);
    const down = lunging();
    damageSoldier(down, down.squad[0], 1e9);
    step(down);
    expect(down.squad[0].lunge).toBeUndefined();
    const boarding = lunging();
    boarding.dropship = { phase: 'landed' } as never;
    updateAbilities(boarding, DT);
    expect(boarding.squad[0].lunge).toBeUndefined();
    for (const s of [carry, down, boarding]) expect(shown(s, 'lungeEnd')).toHaveLength(0);
  });

  it('벽 너머의 적에게는 뛰쳐나가지 않는다', () => {
    const b = new InteriorBuilder(25, 13);
    b.room('left', 2, 2, 10, 9);
    b.room('right', 13, 2, 10, 9);
    b.door({ id: 'mid', cx: 12, cy: 4, w: 1, h: 5, open: false });
    b.spawn('far', 21, 9);
    const launch = { ...storyLaunch(CHAPTERS[0], 1, [assault()]), interior: b.build('base', 11, 3, { cx: 3, cy: 3 }) };
    const s = createRunState(1, calm(), launch);
    const m = s.squad[0];
    const home = m.x;
    threeAt(s, 100);
    run(s, 0.6);
    expect(triggered(s, 'assault_close_quarters')).toBe(1);
    expect(m.lunge?.dist).toBe(0);
    expect(m.x).toBeCloseTo(home, 3);
  });
});

describe('산탄 두 갈래', () => {
  /** 앞쪽에 적을 부채꼴로 두 줄 세우고 산탄 한 번을 쏜 뒤, 앞줄과 뒷줄에서 맞은 적 수 */
  const blast = (ability: string): { front: number; behind: number } => {
    const s = start([soldier({ classId: 'assault', rank: 7, aim: 100, abilities: [ability], loadout: { weaponTier: 'conventional', gun: 'pumpShotgun', armor: 'armor_basic', items: [] } })], {
      b: quietBalance((b) => {
        for (const e of Object.values(b.enemies)) e.speed = 0;
      }),
    });
    const m = s.squad[0];
    // 옆 사람과 몸이 겹치지 않게 0.15 rad 씩 벌린다. 가장 가까운 한가운데를 겨눈다
    const rows = [180, 240].map((r) =>
      Array.from({ length: 9 }, (_, i) => {
        const e = addEnemy(s, 'chaser', m.x + Math.cos((i - 4) * 0.15) * (i === 4 ? r - 1 : r), m.y + Math.sin((i - 4) * 0.15) * r);
        e.hp = e.maxHp = 1e6;
        return e;
      }),
    );
    m.fireTimer = 0;
    while (s.projectiles.length === 0) step(s);
    m.fireTimer = 1e9;
    while (s.projectiles.length > 0) step(s);
    const [front, behind] = rows.map((row) => row.filter((e) => e.hp < 1e6).length);
    return { front, behind };
  };

  it('굵은 알은 앞줄을 뚫고 뒷줄까지, 많은 알은 앞줄만 더 넓게 맞힌다', () => {
    const thick = blast('assault_buckshot');
    const many = blast('assault_wide_spread');
    expect(thick.behind).toBeGreaterThan(0);
    expect(many.behind).toBe(0);
    expect(many.front).toBeGreaterThan(thick.front);
  });
});

describe('반격 충격', () => {
  const assault = (tier: DeployedSoldier['loadout']['weaponTier'] = 'conventional'): DeployedSoldier =>
    soldier({ classId: 'assault', rank: 7, abilities: ['assault_counter'], loadout: { weaponTier: tier, armor: 'armor_basic', items: [] } });

  it('모두가 하는 밀기보다 먼저 나가, 밀기가 닿지 않는 145의 적까지 밀어내고 피해를 준다', () => {
    const s = start([assault()], { cells: true });
    const m = s.squad[0];
    m.cells!.shield = 0;
    const [near, far, out] = [90, 145, 200].map((d) => addEnemy(s, 'chaser', m.x + d, m.y));
    for (const e of [near, far, out]) e.hp = e.maxHp = 1000;
    damageSoldier(s, m, 20);
    expect(near.x - m.x).toBeCloseTo(90 + FX.counter.push, 3);
    expect(far.x - m.x).toBeCloseTo(145 + FX.counter.push, 3);
    expect([near.hp, far.hp, out.hp]).toEqual([980, 980, 1000]);
    expect(out.x - m.x).toBe(200);
    expect(shown(s, 'counter')).toMatchObject([{ index: 0, x: m.x, y: m.y, tx: m.x, ty: m.y, radius: FX.counter.radius }]);
  });

  it('보호막으로 막았을 때도 나가고, 5초 안에는 다시 나가지 않는다', () => {
    const s = start([assault()], { cells: true });
    const m = s.squad[0];
    m.cells!.shield = 1;
    const e = addEnemy(s, 'chaser', m.x + 60, m.y);
    e.hp = e.maxHp = 1000;
    const before = m.hp;
    damageSoldier(s, m, 20);
    expect(m.hp).toBe(before);
    expect(m.cells!.shield).toBe(0);
    expect(e.hp).toBe(980);
    m.invuln = 0;
    damageSoldier(s, m, 20);
    expect(triggered(s, 'assault_counter')).toBe(1);
  });

  it('피해는 무기 단계를 따르고, 보스는 밀리지 않고 거대체는 덜 밀린다', () => {
    const s = start([assault('pulse')]);
    const m = s.squad[0];
    const boss = spawnChapterBoss(s, 'walker', m.x + 100, m.y);
    const brute = addEnemy(s, 'brute', m.x - 60, m.y);
    for (const e of [boss, brute]) e.hp = e.maxHp = 1000;
    damageSoldier(s, m, 5);
    expect(brute.hp).toBe(1000 - Math.round(FX.counter.damage * BALANCE.weaponTiers.pulse.damageMul));
    expect(boss.hp).toBeLessThan(1000);
    expect(boss.x - m.x).toBe(100);
    expect(m.x - brute.x).toBeCloseTo(60 + FX.counter.push * BALANCE.items.pushWeight.brute, 3);
  });

  it('무적이면 공격받지 않은 것이라 나가지 않는다', () => {
    const s = start([assault()], { cells: true });
    s.squad[0].invuln = 1;
    damageSoldier(s, s.squad[0], 20);
    expect(triggered(s, 'assault_counter')).toBe(0);
  });
});

describe('버티기', () => {
  it('맞은 뒤의 무적에 2초를 더한다. 칸 규칙과 수치 규칙 모두', () => {
    for (const cells of [true, false]) {
      const s = start([soldier({ classId: 'assault', rank: 7, abilities: ['assault_hold_on'] })], { cells });
      const m = s.squad[0];
      const hit = (hp: number): void => {
        if (m.cells) Object.assign(m.cells, { shield: 0, guard: -1 });
        m.invuln = 0;
        m.hp = hp;
        damageSoldier(s, m, 20);
      };
      hit(m.maxHp); // 버틸 필요가 없는 공격
      const plain = m.invuln;
      expect(plain).toBeGreaterThan(0);
      hit(1);
      expect(m.state).toBe('active');
      expect(m.hp).toBe(1);
      expect(m.invuln).toBeCloseTo(plain + 2, 9);
      if (m.cells) expect(m.cells.invulnFull).toBe(m.invuln); // 피격 번쩍임이 2초 내내 이어지지 않는다
    }
  });

  it('두 번째에는 쓰러진다', () => {
    const s = start([soldier({ classId: 'assault', rank: 7, abilities: ['assault_hold_on'] }), soldier({ id: 'b' })], { cells: true });
    const m = s.squad[0];
    for (let i = 0; i < 2; i++) {
      Object.assign(m.cells!, { shield: 0, guard: -1 });
      m.invuln = 0;
      m.hp = 1;
      damageSoldier(s, m, 20);
    }
    expect(m.state).toBe('downed');
  });
});

describe('개인 이동 보너스', () => {
  it('섞인 분대에서는 분대 속도를 바꾸지 않고 자기 자리를 따라가는 속도로 나타난다', () => {
    const gap = (rushing: boolean): { left: number; speed: number } => {
      const s = start([soldier({ id: 'a', classId: 'assault', rank: 7, mobility: 235, abilities: ['assault_hit_and_run'] }), soldier({ id: 'h', classId: 'heavy', mobility: 200 })]);
      const m = s.squad[0];
      const home = m.x;
      if (rushing) abilityState(m, 'assault_hit_and_run')!.activeLeft = 1;
      const speed = squadSpeed(s);
      m.x = home + 200;
      run(s, 0.3);
      return { left: m.x - home, speed };
    };
    const plain = gap(false);
    const fast = gap(true);
    expect(fast.speed).toBe(plain.speed);
    expect((200 - fast.left) / (200 - plain.left)).toBeCloseTo(1 + FX.hitAndRun.speedBonus, 6);
  });
});
