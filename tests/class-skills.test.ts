// 병과 능력의 새 규칙과 갈래 전문화 (18 문서 1절)
import { describe, expect, it } from 'vitest';
import { BALANCE, type Balance } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { abilitiesForLines, COMBAT_CLASSES, type CombatClassId } from '../src/content/classes';
import { LINE_MASTERY, lineMastery, MASTERY_FX } from '../src/content/lineMastery';
import { InteriorBuilder } from '../src/interior/layout';
import { abilityState, fieldCommandRadius, healInterval, healRadius, rocketInterval, sweepAngle, updateAbilities, type ClassFxEvent, type ClassFxKind } from '../src/simulation/abilities';
import { spawnChapterBoss } from '../src/simulation/chapterThreats';
import { CoverField } from '../src/simulation/cover';
import { storyLaunch } from '../src/simulation/launch';
import { chooseUpgrade } from '../src/simulation/progression';
import { setMoveInput, step } from '../src/simulation/simulation';
import { computeMods, damageSoldier, squadSpeed } from '../src/simulation/squad';
import { createRunState, type RunState, type Soldier } from '../src/simulation/state';
import type { DeployedSoldier, RankIndex, RunLaunch } from '../src/squad/contract';
import { addEnemy, DT, noFire, quietBalance, run, soldier } from './helpers';

const FX = BALANCE.abilityFx;

/** 적이 서 있고 대원의 공격이 피해를 주지 않는 수치 */
const calm = (mutate?: (b: Balance) => void): Balance =>
  quietBalance((b) => {
    noFire(b);
    delete b.squadWeapons.shotgun.hitPush; // 능력의 자리만 본다: 산탄이 적을 밀지 않게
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

describe('예비 로켓', () => {
  const heavy = (): DeployedSoldier => soldier({ classId: 'heavy', rank: 7, abilities: ['heavy_rocket_launcher', 'heavy_extra_rocket'] });
  /** (dx, dy) 둘레에 적 n 마리 */
  const cluster = (s: RunState, dx: number, dy: number, n: number): void => {
    for (let i = 0; i < n; i++) addEnemy(s, 'chaser', s.squad[0].x + dx + (i % 3) * 26, s.squad[0].y + dy + Math.floor(i / 3) * 26).hp = 1e6;
  };
  /** 로켓을 쏘게 하고 로켓마다 날아가는 각도 */
  const fire = (s: RunState): number[] => {
    s.squad[0].kitTimer = 0;
    for (let i = 0; i < 12 && !s.projectiles.some((p) => p.kind === 'rocket'); i++) step(s);
    return s.projectiles.filter((p) => p.kind === 'rocket').map((p) => Math.atan2(p.vy, p.vx));
  };

  it('두 번째 로켓은 첫 폭발 밖의 다음 밀집 지점으로 간다', () => {
    const s = start([heavy()]);
    cluster(s, 260, 0, 9);
    cluster(s, 0, 260, 6);
    const angles = fire(s);
    expect(angles).toHaveLength(2);
    expect(Math.abs(angles[0])).toBeLessThan(0.3);
    expect(angles[1]).toBeGreaterThan(1.2);
    const [fx] = shown(s, 'nextRocket');
    expect(fx.radius).toBe(BALANCE.classKits.rocket.radius);
    expect(Math.atan2(fx.ty - fx.y, fx.tx - fx.x)).toBeCloseTo(angles[1], 6);
  });

  it('다른 밀집 지점이 없거나 적이 모자라면 나란히 쏜다', () => {
    for (const second of [0, 4]) {
      const s = start([heavy()]);
      cluster(s, 260, 0, 9);
      cluster(s, 0, 260, second);
      const angles = fire(s);
      expect(angles).toHaveLength(2);
      expect(angles[1] - angles[0]).toBeCloseTo(0.18, 6);
      expect(shown(s, 'nextRocket')).toHaveLength(0);
    }
  });
});

describe('탄막', () => {
  const SEC = 2;
  const gunner = (abilities: string[], b = calm()): RunState => {
    const s = start([soldier({ classId: 'heavy', rank: 7, aim: 100, abilities, loadout: { weaponTier: 'conventional', gun: 'lmg', armor: 'armor_basic', items: [] } })], { b });
    s.squad[0].kitTimer = 1e9;
    return s;
  };
  const angles = (s: RunState): number[] => s.events.filter((e) => e.type === 'soldierFired').map((e) => Math.atan2(e.dirY, e.dirX));

  it('표적을 가운데 두고 좌우로 한 번씩 훑으며 두 배로 쏘고 탄을 쓰지 않는다', () => {
    const shots = (abilities: string[]): { s: RunState; fired: number[]; used: number } => {
      const s = gunner(abilities);
      const m = s.squad[0];
      m.fireTimer = 0;
      m.spin = 1;
      addEnemy(s, 'brute', m.x + 200, m.y).hp = 1e9;
      const ammo = m.ammo;
      run(s, SEC);
      return { s, fired: angles(s), used: ammo - m.ammo };
    };
    const plain = shots([]);
    const sweep = shots(['heavy_suppress']);
    expect(plain.used).toBe(plain.fired.length);
    expect(sweep.used).toBeLessThanOrEqual(1); // 마지막 틱의 보통 사격
    expect(sweep.fired.length / plain.fired.length).toBeCloseTo(FX.suppress.fireRateMul, 0);
    expect(Math.max(...sweep.fired)).toBeGreaterThan(FX.suppress.arc * 0.95);
    expect(Math.min(...sweep.fired)).toBeLessThan(-FX.suppress.arc * 0.95);
    expect(Math.max(...sweep.fired.map(Math.abs))).toBeLessThanOrEqual(FX.suppress.arc + 1e-9);
    expect(shown(sweep.s, 'sweep')).toMatchObject([{ index: 0, arc: FX.suppress.arc, sec: SEC, radius: BALANCE.squadWeapons.mg.range }]);
    expect(triggered(sweep.s, 'heavy_suppress')).toBe(1);
  });

  it('끝나면 표적을 똑바로 쏘고, 10초마다 다시 훑는다', () => {
    const s = gunner(['heavy_suppress']);
    const m = s.squad[0];
    m.magazine = m.ammo = 1e6;
    addEnemy(s, 'brute', m.x + 200, m.y).hp = 1e9;
    run(s, SEC + 0.1);
    expect(sweepAngle(s, m)).toBeNull();
    s.events.length = 0;
    run(s, 7.5);
    expect(angles(s).every((a) => Math.abs(a) < 1e-6)).toBe(true);
    run(s, 1);
    expect(triggered(s, 'heavy_suppress')).toBe(1);
  });

  it('가운데 방향은 새 표적 쪽으로 천천히 돈다', () => {
    const s = gunner(['heavy_suppress']);
    const m = s.squad[0];
    const first = addEnemy(s, 'chaser', m.x + 200, m.y);
    first.hp = 1e9;
    run(s, 0.2);
    first.alive = false;
    addEnemy(s, 'chaser', m.x, m.y + 200).hp = 1e9;
    run(s, 0.5);
    expect(m.fx.sweep).toBeGreaterThan(0.4);
    expect(m.fx.sweep).toBeLessThan(0.6 * FX.suppress.turnPerSec);
  });

  it('표적이 없으면 아껴 두고, 쓰러지면 멈춘다', () => {
    const s = gunner(['heavy_suppress']);
    run(s, 1);
    expect(triggered(s, 'heavy_suppress')).toBe(0);
    addEnemy(s, 'brute', s.squad[0].x + 200, s.squad[0].y).hp = 1e9;
    run(s, 0.3);
    expect(triggered(s, 'heavy_suppress')).toBe(1);
    damageSoldier(s, s.squad[0], 1e9);
    const fired = angles(s).length;
    run(s, 1);
    expect(angles(s).length).toBe(fired);
  });
});

describe('거치 사격', () => {
  it('걸으면서도 멈춰 거치했을 때만큼 자주, 세게 쏜다', () => {
    const walking = (abilities: string[], move: boolean): { shots: number; damage: number } => {
      const s = start([soldier({ classId: 'heavy', rank: 7, aim: 100, abilities, loadout: { weaponTier: 'conventional', gun: 'hmg', armor: 'armor_basic', items: [] } })], {
        b: calm((b) => (b.squadWeapons.hmg!.damage = 100)),
      });
      const m = s.squad[0];
      m.kitTimer = 1e9;
      m.stillTime = 10;
      m.spin = 1;
      if (move) setMoveInput(s, -1, 0);
      addEnemy(s, 'brute', m.x + 100, m.y).hp = 1e9;
      run(s, 2);
      return { shots: s.events.filter((e) => e.type === 'soldierFired').length, damage: Math.max(...s.projectiles.map((p) => p.damage)) };
    };
    const still = walking(['heavy_braced'], false);
    expect(walking(['heavy_braced'], true)).toEqual(still);
    const plain = walking([], true);
    expect(plain.shots).toBeLessThan(still.shots);
    expect(plain.damage * BALANCE.squadWeapons.hmg!.brace!.damageMul).toBeCloseTo(still.damage, 6);
  });
});

/** 적이 서 있고 대원의 공격은 제대로 피해를 주는 수치 */
const live = (): Balance => quietBalance((b) => Object.values(b.enemies).forEach((e) => (e.speed = 0)));

const sniper = (...abilities: string[]): DeployedSoldier => soldier({ classId: 'sniper', rank: 7, abilities });

/** kind 이벤트가 처음 나올 때까지(최대 sec 초) 돌리고 그때까지 걸린 시간(초). 나오지 않으면 Infinity */
function until(s: RunState, kind: ClassFxKind, sec: number): number {
  for (let i = 1; i <= Math.round(sec / DT); i++) {
    step(s);
    if (shown(s, kind).length > 0) return i * DT;
  }
  return Infinity;
}

describe('정밀 사수', () => {
  it('지휘 개체, 단단한 적 차례로 먼저 노린다: 가까이 붙은 무리보다 앞선다', () => {
    for (const commander of [true, false]) {
      const s = start([sniper('sniper_marksman')], { b: live() });
      const m = s.squad[0];
      for (const dy of [0, 40, -40]) addEnemy(s, 'chaser', m.x - 70, m.y + dy).hp = 1;
      const tough = addEnemy(s, 'brute', m.x + 300, m.y + 100);
      const target = addEnemy(s, 'chaser', m.x + 400, m.y - 200);
      tough.hp = target.hp = 1e6;
      if (commander) target.captureHp = 10;
      else target.hp = 1; // 약한 적은 값진 표적이 아니다
      expect(until(s, 'precision', 1)).toBeLessThan(0.6);
      const [fx] = shown(s, 'precision');
      const prize = commander ? target : tough;
      expect(fx).toMatchObject({ index: 0, enemy: prize.id, tx: prize.x, ty: prize.y, radius: prize.radius });
      expect(triggered(s, 'sniper_marksman')).toBe(1);
    }
  });

  it('값진 표적이 없으면 보통 사격을 하며 3초 기다렸다가 쓴다', () => {
    const s = start([sniper('sniper_marksman')], { b: live() });
    for (let i = 0; i < 16; i++) addEnemy(s, 'chaser', s.squad[0].x + Math.cos(i * 0.39) * 300, s.squad[0].y + Math.sin(i * 0.39) * 300).hp = 1;
    const sec = until(s, 'precision', 8);
    expect(sec).toBeGreaterThanOrEqual(FX.marksman.waitSec);
    expect(sec).toBeLessThan(FX.marksman.waitSec + 1.3); // 다음 사격 차례
    expect(s.kills).toBeGreaterThanOrEqual(2); // 그동안에도 쏘고 있었다
  });

  it('강화 사격은 무리를 지나 표적까지 날아간다', () => {
    const s = start([sniper('sniper_marksman')], { b: live() });
    const m = s.squad[0];
    const wall = [...Array(8).keys()].map((i) => addEnemy(s, 'chaser', m.x + 100 + i * 30, m.y));
    for (const e of wall) {
      e.hp = 1e5; // 쓰러지지 않아 보통 탄(관통 3)이면 넷째에서 멈춘다
      e.horde = true;
    }
    const elite = addEnemy(s, 'brute', m.x + 450, m.y);
    elite.hp = 1e6;
    elite.variant = 'elite';
    until(s, 'precision', 1);
    expect(s.projectiles.filter((p) => p.enhanced)).toHaveLength(1);
    run(s, 0.6);
    expect(elite.hp).toBeLessThan(1e6);
    expect(wall.every((e) => e.hp < 1e5)).toBe(true);
  });
});

describe('경직탄', () => {
  it('맞은 자리 둘레 70 안의 적까지 0.8초 멈추고, 풀린 적은 1.5초 동안 다시 걸리지 않는다', () => {
    const s = start([sniper('sniper_stagger')]);
    const m = s.squad[0];
    const hit = addEnemy(s, 'chaser', m.x + 300, m.y);
    const near = addEnemy(s, 'chaser', m.x + 360, m.y + 30);
    const far = addEnemy(s, 'chaser', m.x + 300, m.y + 150);
    for (const e of [hit, near, far]) e.hp = 1e6;
    until(s, 'stagger', 2);
    expect(shown(s, 'stagger')).toMatchObject([{ index: 0, tx: hit.x, ty: hit.y, radius: FX.stagger.radius, sec: FX.stagger.aroundSec }]);
    expect(hit.fx!.stunLeft).toBeCloseTo(FX.stagger.sec, 6);
    expect(near.fx!.stunLeft).toBeCloseTo(FX.stagger.aroundSec, 6);
    expect(far.fx?.stunLeft ?? 0).toBe(0);
    run(s, FX.stagger.aroundSec + 0.05);
    const shots = s.squad[0].shotsHit;
    for (let i = 0; i < Math.round(1.4 / DT); i++) {
      step(s);
      expect(near.fx!.stunLeft).toBe(0);
    }
    expect(s.squad[0].shotsHit).toBeGreaterThan(shots); // 그 사이에도 맞았다
  });

  it('맞은 적이 쓰러져도 둘레는 멈춘다. 보스는 멈추지 않는다', () => {
    const s = start([sniper('sniper_stagger')], { b: live() });
    const m = s.squad[0];
    addEnemy(s, 'chaser', m.x + 300, m.y).hp = 1;
    const near = addEnemy(s, 'chaser', m.x + 300, m.y + 60);
    near.hp = 1e6;
    until(s, 'stagger', 2);
    expect(near.fx!.stunLeft).toBeGreaterThan(0);

    const t = start([sniper('sniper_stagger')]);
    const boss = spawnChapterBoss(t, 'walker', t.squad[0].x + 300, t.squad[0].y);
    run(t, 2);
    expect(t.squad[0].shotsHit).toBeGreaterThan(0);
    expect(boss.fx?.stunLeft ?? 0).toBe(0);
    expect(shown(t, 'stagger')).toHaveLength(0);
  });
});

describe('쌍발과 급소 사격의 표시', () => {
  it('쌍발의 두 탄은 서로 다른 줄에 선다', () => {
    const s = start([sniper('sniper_twin_shot')]);
    addEnemy(s, 'brute', s.squad[0].x + 500, s.squad[0].y).hp = 1e6;
    for (let i = 0; i < 60 && s.projectiles.length === 0; i++) step(s);
    expect(s.projectiles.map((p) => p.lane)).toEqual([-1, 1]);
    const one = start([sniper()]);
    addEnemy(one, 'brute', one.squad[0].x + 500, one.squad[0].y).hp = 1e6;
    for (let i = 0; i < 60 && one.projectiles.length === 0; i++) step(one);
    expect(one.projectiles.map((p) => p.lane)).toEqual([undefined]);
  });

  it('급소 사격은 지나간 약한 적을 모두 쓰러뜨리고 자리마다 알린다. 지휘 개체는 살아남는다', () => {
    const s = start([sniper('sniper_marksman', 'sniper_execute')], { b: live() });
    const m = s.squad[0];
    const weak = [120, 170, 220].map((d, i) => {
      const e = addEnemy(s, 'chaser', m.x + d, m.y);
      e.hp = i === 0 ? 1 : 1e5;
      e.horde = true;
      return e;
    });
    const target = addEnemy(s, 'chaser', m.x + 320, m.y);
    target.hp = target.maxHp = 1e6;
    target.captureHp = 10;
    until(s, 'precision', 1);
    run(s, 0.5);
    expect(weak.every((e) => !e.alive)).toBe(true);
    expect(target.alive).toBe(true);
    expect(shown(s, 'execute').map((e) => [e.enemy, e.tx, e.ty])).toEqual(weak.map((e) => [e.id, e.x, e.y]));
  });
});

/** 체력 칸 규칙의 분대. 쌓이는 막기는 끄고, 의무병은 맨 앞에 선다 */
const medicSquad = (abilities: string[], more = 3): RunState =>
  start([soldier({ id: 'medic', classId: 'support', rank: 7, abilities }), ...Array.from({ length: more }, (_, i) => soldier({ id: `s${i}` }))], {
    cells: true,
    b: calm((b) => (b.hpCells.guardByCells = [0, 0, 0])),
  });

/** 대원 i 를 한 번 때린다 (무적은 무시한다) */
function hit(s: RunState, i: number): void {
  s.squad[i].invuln = 0;
  damageSoldier(s, s.squad[i], 10);
}
const shields = (s: RunState): number[] => s.squad.map((m) => m.cells!.shield);

describe('사기 진작 (체력 칸 규칙)', () => {
  it('1칸만 남으면 분대 피해가 오르고 그 대원만 보호막을 받는다. 20초 쉰다', () => {
    const s = medicSquad(['support_morale']);
    hit(s, 1);
    expect(shown(s, 'morale')).toHaveLength(0); // 2칸
    hit(s, 1);
    expect(s.squad[1].hp).toBe(1);
    expect(shields(s)).toEqual([0, 1, 0, 0]);
    expect(s.squadFx.moraleLeft).toBe(FX.morale.sec);
    const [fx] = shown(s, 'morale');
    expect(fx).toMatchObject({ index: 0, ally: 1, sec: FX.morale.sec });
    for (const m of s.squad) expect(Math.hypot(m.x - fx.tx, m.y - fx.ty)).toBeLessThan(fx.radius);

    run(s, FX.morale.lastCellRest - 0.1);
    for (const i of [2, 2]) hit(s, i);
    expect(s.squad[2].hp).toBe(1);
    expect(shown(s, 'morale')).toHaveLength(1); // 아직 쉰다
    run(s, 0.2);
    for (const i of [3, 3]) hit(s, i);
    expect(shown(s, 'morale')).toHaveLength(2);
    expect(shields(s)).toEqual([0, 1, 0, 1]);
  });

  it('쓰러지면 쉬는 중에도 나가고, 보호막이 없는 모두에게 준다. 막은 공격과 쓰러진 의무병은 부르지 않는다', () => {
    const s = medicSquad(['support_morale']);
    hit(s, 1);
    hit(s, 1);
    hit(s, 1); // 보호막이 막는다
    expect(shown(s, 'morale')).toHaveLength(1);
    hit(s, 1);
    expect(s.squad[1].state).toBe('downed');
    expect(shown(s, 'morale')).toHaveLength(2);
    expect(shown(s, 'morale')[1].ally).toBeUndefined();
    expect(shields(s)).toEqual([1, 0, 1, 1]);

    const t = medicSquad(['support_morale']);
    t.squad[0].state = 'downed';
    hit(t, 1);
    hit(t, 1);
    expect(t.squad[1].hp).toBe(1);
    expect(shown(t, 'morale')).toHaveLength(0);
  });
});

describe('이중 방호 (체력 칸 규칙)', () => {
  /** 다친 대원 하나를 의무 장비로 치료할 때까지 돌린다 */
  const heal = (abilities: string[], shield = 0): RunState => {
    const s = medicSquad(['support_medic_kit', ...abilities]);
    s.squad[2].hp = 1;
    s.squad[2].cells!.shield = shield;
    s.squad[0].kitTimer = 0;
    run(s, 0.3);
    expect(s.squad[2].hp).toBe(2);
    return s;
  };

  it('의무 장비로 치료한 대원에게 보호막도 걸고 분대가 빨라진다', () => {
    const plain = heal([]);
    expect(shields(plain)).toEqual([0, 0, 0, 0]);
    expect(plain.squadFx.careLeft).toBe(0);
    const s = heal(['support_combat_care']);
    expect(shields(s)).toEqual([0, 0, 1, 0]);
    expect(shown(s, 'ward')).toMatchObject([{ index: 0, ally: 2 }]);
    expect(s.squadFx.careLeft).toBeGreaterThan(FX.combatCare.sec - 0.3);
  });

  it('보호막은 쌓이지 않는다: 이미 있으면 치료만 한다', () => {
    const s = heal(['support_combat_care'], 1);
    expect(shields(s)).toEqual([0, 0, 1, 0]);
    expect(shown(s, 'ward')).toHaveLength(0);
    expect(s.squadFx.careLeft).toBe(0);
  });

  it('방호 자극제는 두 명에게 건다', () => {
    for (const [abilities, n] of [
      [['support_combat_stim'], 1],
      [['support_combat_stim', 'support_combat_care'], 2],
    ] as const) {
      const s = medicSquad([...abilities]);
      for (const dy of [0, 40, -40]) addEnemy(s, 'chaser', s.squad[0].x + 120, s.squad[0].y + dy).hp = 1e6;
      run(s, 0.3);
      expect(shown(s, 'ward')).toHaveLength(n);
      expect(shields(s).reduce((a, b) => a + b, 0)).toBe(n);
    }
  });
});

describe('갈래 전문화', () => {
  /** 2계급부터 차례로 n 개를 갈래 line 에서, 나머지는 다른 갈래에서 고른 능력 */
  const picks = (classId: CombatClassId, line: 0 | 1, n: number, rank: RankIndex = 6): string[] =>
    abilitiesForLines(classId, rank, (r) => (r - 2 < n ? line : line === 0 ? 1 : 0));
  /** 갈래 line 에서 n 개를 고른 대원 한 명의 런 */
  const master = (classId: CombatClassId, line: 0 | 1, n: number, cells = true): { s: RunState; m: Soldier } => {
    const s = start([soldier({ classId, rank: 6, abilities: picks(classId, line, n) })], { cells });
    return { s, m: s.squad[0] };
  };
  /** 3·4·5개를 골랐을 때의 값 */
  const steps = <T>(classId: CombatClassId, line: 0 | 1, read: (s: RunState, m: Soldier) => T): T[] =>
    [3, 4, 5].map((n) => {
      const { s, m } = master(classId, line, n);
      return read(s, m);
    });

  it('한 갈래 4개면 1단계, 5개면 2단계다. 고정 계급은 세지 않고, 갈래 능력이 없거나 신병이면 없다', () => {
    for (const classId of COMBAT_CLASSES) {
      for (const line of [0, 1] as const) {
        const got = [3, 4, 5].map((n) => lineMastery(classId, picks(classId, line, n, 7))!);
        expect(got.map((m) => [m.line, m.count, m.stage])).toEqual([[line, 3, 0], [line, 4, 1], [line, 5, 2]]);
        expect(got[2].def).toBe(LINE_MASTERY[classId][line]);
        expect([LINE_MASTERY[classId][line].title, ...LINE_MASTERY[classId][line].stages].every((t) => t.length > 0 && !/undefined|NaN/.test(t))).toBe(true);
      }
      expect(lineMastery(classId, picks(classId, 0, 5, 1))).toBeNull(); // 일병
    }
    expect(lineMastery('rookie', picks('assault', 0, 5))).toBeNull();
    expect(lineMastery('assault', picks('heavy', 0, 5))).toBeNull();
    expect(lineMastery('assault', ['assault_breach_fire', 'assault_grit'])).toMatchObject({ line: 0, count: 1, stage: 0 }); // 같으면 앞 갈래
    expect(new Set(COMBAT_CLASSES.flatMap((c) => LINE_MASTERY[c].map((d) => d.title))).size).toBe(8);
  });

  it('고르기 전에, 고르면 몇 단계가 되는지 미리 볼 수 있다', () => {
    const have = picks('sniper', 1, 5, 4); // 상병~소위 세 개
    expect(lineMastery('sniper', have)).toMatchObject({ line: 1, count: 3, stage: 0 });
    expect(lineMastery('sniper', [...have, 'sniper_mark'])).toMatchObject({ line: 1, count: 4, stage: 1, def: { title: '엄호 전문' } });
    expect(lineMastery('sniper', [...have, 'sniper_execute'])).toMatchObject({ line: 1, count: 3, stage: 0 });
  });

  it.each([
    ['assault', 0, 'closeDamageMul', 1, MASTERY_FX.breach.closeDamageMul],
    ['heavy', 0, 'rocketRadiusMul', 1, MASTERY_FX.rocket.radiusMul],
    ['heavy', 1, 'spreadMul', 1, MASTERY_FX.gunner.spreadMul],
    ['heavy', 1, 'magazineMul', 2, MASTERY_FX.gunner.magazineMul],
    ['sniper', 0, 'eliteDamageMul', 1, MASTERY_FX.marksman.eliteDamageMul],
    ['sniper', 1, 'rangeMul', 1, MASTERY_FX.overwatch.rangeMul],
  ] as const)('%s 갈래 %i: %s 는 %i단계부터 능력 수치에 곱해진다', (classId, line, key, stage, mul) => {
    const got = steps(classId, line, (s, m) => m.mods[key] / computeMods(s, m.abilities)[key]);
    [0, 1, 2].forEach((at, i) => expect(got[i]).toBeCloseTo(at >= stage ? mul : 1, 9));
  });

  it('쿨다운과 범위는 단계대로 바뀐다', () => {
    const close = (got: (number | undefined)[], want: (number | undefined)[]): void =>
      got.forEach((v, i) => (want[i] === undefined ? expect(v).toBeUndefined() : expect(v).toBeCloseTo(want[i], 9)));
    const cd = (id: string) => (_s: RunState, m: Soldier): number | undefined => abilityState(m, id)?.cooldownMax;
    close(steps('heavy', 0, rocketInterval), [6, 6, 6 * MASTERY_FX.rocket.cooldownMul]);
    close(steps('sniper', 0, cd('sniper_marksman')), [8, 8, 7]);
    close(steps('sniper', 1, cd('sniper_close_guard')), [undefined, undefined, 3]);
    const heal = BALANCE.hpCells.medic.interval * BALANCE.abilities.support_quick_care.healIntervalMul!;
    close(steps('support', 0, healInterval), [heal, heal, heal - MASTERY_FX.rescue.cooldownSec]);
    close(steps('support', 0, healRadius), [220, 242, 242]);
    close(steps('support', 1, fieldCommandRadius), [200, 230, 230]);
    close(steps('assault', 1, (_s, m) => m.mods.damageReduction), [0, 0.05, 0.05]);
  });

  it('엄호 전문 2단계의 경직탄은 둘레 90까지 멈춘다', () => {
    for (const n of [4, 5]) {
      const { s, m } = master('sniper', 1, n, false);
      const e = addEnemy(s, 'chaser', m.x + 300, m.y);
      const near = addEnemy(s, 'chaser', m.x + 300, m.y + 95); // 70 밖, 90 + 몸 반지름 안
      e.hp = near.hp = 1e6;
      until(s, 'stagger', 2);
      expect(shown(s, 'stagger')[0].radius).toBe(n === 5 ? 90 : 70);
      expect((near.fx?.stunLeft ?? 0) > 0).toBe(n === 5);
    }
  });

  it('돌파 전문 2단계는 돌입이 끝날 때 둘레의 적을 밀어내고 피해를 준다', () => {
    for (const n of [4, 5]) {
      const s = start([soldier({ classId: 'assault', rank: 6, abilities: picks('assault', 0, n) })], { cells: true, b: calm((b) => (b.abilityFx.breachPush.push = 0)) });
      const m = s.squad[0];
      for (const dy of [0, 30, -30]) addEnemy(s, 'chaser', m.x + 140, m.y + dy).hp = 1e6;
      run(s, 3.9); // 돌입이 끝나기 직전
      expect(m.lunge!.dist).toBeGreaterThan(0);
      expect(shown(s, 'burst')).toHaveLength(0);
      const at = { x: m.x, y: m.y };
      const close = addEnemy(s, 'chaser', at.x, at.y - 60);
      close.hp = close.maxHp = 1000;
      run(s, 0.3);
      expect(shown(s, 'burst')).toHaveLength(n === 5 ? 1 : 0);
      expect(close.hp).toBe(n === 5 ? 1000 - MASTERY_FX.breach.burst.damage : 1000);
      if (n === 4) continue;
      expect(shown(s, 'burst')[0]).toMatchObject({ index: 0, radius: 90 });
      expect(at.y - close.y).toBeCloseTo(60 + MASTERY_FX.breach.burst.push, 0);
    }
  });

  it('보호막을 두르고 시작한다: 생존 전문은 스스로, 지원 전문은 칸이 가장 적은 두 명. 쌓이지 않는다', () => {
    const squad = (armor = 'armor_basic'): DeployedSoldier[] => [
      soldier({ id: 'm', classId: 'support', rank: 6, maxHp: 140, abilities: picks('support', 1, 5) }),
      soldier({ id: 'a', classId: 'assault', rank: 6, abilities: picks('assault', 1, 5), loadout: { weaponTier: 'conventional', armor, items: [] } }),
      soldier({ id: 'b', maxHp: 140 }),
      soldier({ id: 'c' }),
    ];
    // 돌격병은 스스로 두르고, 의무병은 남은 셋 가운데 3칸인 c 와 (4칸 동률이면 앞 순서인) 자신에게 건다
    for (const armor of ['armor_basic', 'armor_reinforced']) {
      const s = start(squad(armor), { cells: true });
      expect(s.squad.map((m) => m.hp)).toEqual([4, 3, 4, 3]);
      expect(shields(s)).toEqual([1, 1, 0, 1]);
      expect(s.squad.map((m) => m.cells!.warded)).toEqual([true, false, false, true]);
    }
    expect(start(squad()).squad.every((m) => m.cells === undefined)).toBe(true); // 수치 규칙
    const four = squad();
    four[0].abilities = picks('support', 1, 4);
    four[1].abilities = picks('assault', 1, 4);
    expect(shields(start(four, { cells: true }))).toEqual([0, 0, 0, 0]);
  });

  it('기갑병은 병과 능력을 쓰지 않으므로 전문화도 없다', () => {
    const s = start([soldier({ classId: 'assault', rank: 6, abilities: picks('assault', 1, 5), mech: { suit: 1, picks: [] } })], { cells: true });
    expect(s.squad[0].mastery).toBeUndefined();
    expect(master('assault', 1, 5).m.mastery).toEqual({ line: 1, stage: 2 });
    expect(master('assault', 1, 3).m.mastery).toBeUndefined();
  });
});

describe('모든 병과 능력을 함께 켠 분대', () => {
  /** 돌격 돌파·중화기 기관총·저격 엄호·의무 보호 갈래의 소령 네 명과 반대 갈래의 두 명, 캠페인 규칙(칸 + 뱀서 전환) */
  const veterans = (seed: number, rules: Partial<RunLaunch>): RunState => {
    const make = (classId: CombatClassId, line: 0 | 1): DeployedSoldier => soldier({ id: `${classId}${line}`, classId, rank: 7, aim: 85, abilities: abilitiesForLines(classId, 7, () => line) });
    const squad = [make('assault', 0), make('heavy', 1), make('sniper', 1), make('support', 1), make('assault', 1), make('heavy', 0)];
    return createRunState(seed, BALANCE, { ...storyLaunch(CHAPTERS[3], seed, squad, 6), ...rules }, CHAPTERS[3]);
  };
  const digest = (s: RunState): string =>
    JSON.stringify([s.tick, s.kills, s.stats, s.squad.map((m) => [m.x, m.y, m.hp, m.state, m.ammo, m.shotsHit, m.damageDealt, m.abilityStates]), s.enemies.map((e) => [e.id, e.x, e.y, e.hp])]);

  it.each([
    ['캠페인 규칙', { hpCells: true, survivorShift: {} }],
    ['뱀서 전환이 꺼진 런', { hpCells: true }],
    ['수치 규칙', {}],
  ] as [string, Partial<RunLaunch>][])('%s: 같은 시드 두 번은 같고, 값이 깨지지 않으며, 능력이 실제로 나간다', (_, rules) => {
    const play = (): { s: RunState; kinds: Set<string> } => {
      const s = veterans(5, rules);
      const kinds = new Set<string>();
      for (let i = 0; i < 60 * 45 && s.phase !== 'ended'; i++) {
        if (s.phase === 'levelup') chooseUpgrade(s, 0);
        if (i % 600 === 0) for (let k = 0; k < 12; k++) addEnemy(s, 'chaser', s.player.x + Math.cos(k / 2) * 180, s.player.y + Math.sin(k / 2) * 180); // 붙어야 나가는 능력을 위해 가까이 세운다
        setMoveInput(s, Math.cos(i / 200), Math.sin(i / 200));
        step(s);
        for (const e of s.events) if (e.type === 'classFx') kinds.add(e.kind);
        s.events.length = 0;
      }
      return { s, kinds };
    };
    const a = play();
    expect(digest(play().s)).toBe(digest(a.s));
    for (const m of a.s.squad) for (const v of [m.x, m.y, m.hp, m.invuln, m.fireTimer]) expect(Number.isFinite(v)).toBe(true);
    for (const kind of ['lunge', 'lungeEnd', 'burst', 'sweep', 'stagger']) expect(a.kinds).toContain(kind);
  });

  it('끝난 런에서는 아무 능력도 나가지 않는다', () => {
    const s = veterans(5, { hpCells: true, survivorShift: {} });
    run(s, 5);
    s.squad.forEach((m) => m.state === 'active' && (m.state = 'dead'));
    for (let i = 0; i < 30 && s.phase !== 'ended'; i++) step(s);
    expect(s.phase).toBe('ended');
    s.events.length = 0;
    run(s, 2);
    expect(s.events).toEqual([]);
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
