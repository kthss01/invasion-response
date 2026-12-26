// 분대: 대형 이동, 적 표적, 병과 무기, 조준 흩어짐, 무기 단계, 쓰러짐 → 업기 → 전사, 의무병, 전멸.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { resolveMissionBalance, storyLaunch } from '../src/simulation/launch';
import { requestAbort } from '../src/simulation/objectives';
import { eventNotice, objectiveLine, outcomeReason } from '../src/presentation/objectiveText';
import { formationOffset, squadSpeed } from '../src/simulation/squad';
import { createRunState } from '../src/simulation/state';
import { setMoveInput, step } from '../src/simulation/simulation';
import type { RunState } from '../src/simulation/state';
import { aimSpread } from '../src/simulation/weapons';
import { addEnemy, noFire, placeSquad, quietBalance, run, soldier, squadRun } from './helpers';
import { queueCommand } from '../src/simulation/commands';

const HZ = 60;
const SQ = BALANCE.squad;

function squad4(mutate?: Parameters<typeof quietBalance>[0], classes: ('rookie' | 'assault' | 'heavy' | 'sniper' | 'support')[] = ['rookie', 'rookie', 'rookie', 'rookie']): RunState {
  return squadRun(
    quietBalance(mutate),
    classes.map((c, i) => soldier({ id: `s${i}`, classId: c })),
  );
}

/** 대원을 쓰러뜨린다 (무적 무시) */
function down(s: RunState, i: number): void {
  const m = s.squad[i];
  m.invuln = 0;
  m.hp = 1;
  s.squad[i].invuln = 0;
  // 접촉 피해 경로와 같은 처리를 쓰기 위해 큰 피해를 준다
  const e = addEnemy(s, 'brute', m.x, m.y);
  e.contactDamage = 1e6;
  e.speed = 0;
  step(s);
  e.alive = false;
}

describe('대형과 이동', () => {
  it('4명은 마름모, 6명은 육각 슬롯에 선다', () => {
    const s = squad4();
    const r4 = formationOffset(s, 0, 4);
    expect(r4.x).toBeCloseTo(0, 6);
    expect(r4.y).toBeCloseTo(-SQ.formationSpacing, 6);
    const six = [0, 1, 2, 3, 4, 5].map((i) => formationOffset(s, i, 6));
    for (const o of six) expect(Math.hypot(o.x, o.y)).toBeCloseTo(SQ.formationSpacing * 1.2, 6);
  });

  it('대원은 이동하는 분대 중심의 슬롯을 따라간다', () => {
    const s = squad4(noFire);
    setMoveInput(s, 1, 0);
    run(s, 1);
    setMoveInput(s, 0, 0);
    run(s, 1);
    s.squad.forEach((m, i) => {
      const o = formationOffset(s, i, 4);
      expect(m.x).toBeCloseTo(s.player.x + o.x, 3);
      expect(m.y).toBeCloseTo(s.player.y + o.y, 3);
    });
  });

  it('분대 속도는 가장 느린 활동 대원의 기동력이고, 업은 대원 한 명당 10% 느려진다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a', mobility: 240 }), soldier({ id: 'b', mobility: 200 }), soldier({ id: 'c', mobility: 230 })]);
    expect(squadSpeed(s)).toBe(200);
    s.squad[0].carrying = 2; // 업은 상태를 직접 만든다(속도 계산만 확인)
    expect(squadSpeed(s)).toBeCloseTo(200 * (1 - SQ.carrySlow), 6);
  });

  it('의지가 높을수록 출혈 시간이 길고, 방어는 받는 피해를 줄인다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a', will: 50 }), soldier({ id: 'b', will: 100, defense: 20 })]);
    expect(s.squad[0].bleedMax).toBeCloseTo(SQ.bleedTime, 6);
    expect(s.squad[1].bleedMax).toBeCloseTo(SQ.bleedTime * (1 + 50 * SQ.bleedPerWill), 6);
    expect(s.squad[1].mods.damageReduction).toBeCloseTo(0.2, 9);
  });

  it('캠페인 보정(출혈 시간 연장)이 출혈 시간에 더해진다', () => {
    const launch = storyLaunch(CHAPTERS[0], 1, [soldier({ will: 50 })]);
    launch.campaignMods = { bleedOutBonusSec: 10 };
    const s = createRunState(1, quietBalance(noFire), launch, CHAPTERS[0]);
    expect(s.squad[0].bleedMax).toBeCloseTo(SQ.bleedTime + 10, 6);
  });
});

describe('적의 표적', () => {
  it('적은 가장 가까운 활동 중 대원을 쫓는다 (쓰러진 대원은 표적이 아니다)', () => {
    const s = squad4(noFire);
    const e = addEnemy(s, 'chaser', 0, -400);
    step(s);
    expect(e.x).toBeCloseTo(0, 3); // 위쪽 슬롯 대원 방향으로 직진
    down(s, 0);
    const m = s.squad[0];
    // 쓰러진 대원만 원점에 두고 분대는 멀리 오른쪽으로
    placeSquad(s, 3000, 0);
    m.x = 0;
    m.y = 0;
    const ex = addEnemy(s, 'chaser', 0, -50);
    run(s, 0.5);
    expect(ex.x).toBeGreaterThan(20); // 쓰러진 대원이 아니라 분대 쪽으로 간다
  });
});

describe('병과 무기와 조준', () => {
  it('조준 100이면 흩어짐 0, 조준이 낮을수록 흩어짐이 커진다', () => {
    const s = squadRun(quietBalance(), [soldier({ aim: 100 }), soldier({ aim: 65 }), soldier({ aim: 30 })]);
    for (const m of s.squad) m.stillTime = 1; // 걸으면 돌격소총은 더 퍼진다 (19 문서 3절)
    expect(aimSpread(s, s.squad[0])).toBe(0);
    expect(aimSpread(s, s.squad[1])).toBeCloseTo(BALANCE.squadWeapons.rifle.spread * 0.35, 9);
    expect(aimSpread(s, s.squad[2])).toBeGreaterThan(aimSpread(s, s.squad[1]));
  });

  it('흩어짐은 시드로 결정되고, 낮은 조준은 탄이 실제로 빗나간다', () => {
    const dirs = (seed: number, aim: number) => {
      const s = squadRun(quietBalance((b) => (b.enemies.brute.speed = 0)), [soldier({ aim })], seed);
      const e = addEnemy(s, 'brute', 300, 0);
      e.hp = e.maxHp = 1e9;
      const out: number[] = [];
      for (let i = 0; i < 6 * HZ && out.length < 6; i++) {
        const n = s.projectiles.length;
        step(s);
        if (s.projectiles.length > n) {
          const p = s.projectiles[s.projectiles.length - 1];
          out.push(Math.atan2(p.vy, p.vx));
        }
      }
      return out;
    };
    expect(dirs(3, 20)).toEqual(dirs(3, 20));
    expect(dirs(3, 100).every((a) => Math.abs(a) < 1e-9)).toBe(true);
    expect(dirs(3, 20).some((a) => Math.abs(a) > 0.02)).toBe(true);
  });

  it('산탄총은 한 번에 여러 탄을 원뿔로 쏜다', () => {
    const s = squadRun(quietBalance((b) => (b.enemies.brute.speed = 0)), [soldier({ classId: 'assault' })]);
    addEnemy(s, 'brute', 150, 0).hp = 1e9;
    step(s);
    expect(s.projectiles.length).toBe(BALANCE.squadWeapons.shotgun.pellets);
    expect(s.projectiles.every((p) => p.kind === 'shotgun')).toBe(true);
  });

  it('저격총은 정해진 수만큼 관통한다', () => {
    const s = squadRun(quietBalance((b) => (b.enemies.chaser.speed = 0)), [soldier({ classId: 'sniper' })]);
    const line = [120, 180, 240, 300].map((x) => addEnemy(s, 'chaser', x, 0));
    for (const e of line) e.hp = e.maxHp = 1e9;
    step(s);
    run(s, 0.9); // 조준 사격(기본 방식) 0.3초 조준 뒤 발사 (12.5)
    const hit = line.filter((e) => e.hp < 1e9).length;
    expect(hit).toBe(1 + BALANCE.squadWeapons.sniperRifle.pierce);
  });

  it('무기 단계가 오르면 피해가 단계 배율만큼 늘어난다', () => {
    /** 첫 명중 한 발의 피해 (연발 간격 0.22초라 한 틱에 두 발이 맞지 않는다) */
    const dmg = (tier: 'conventional' | 'laser' | 'pulse') => {
      const s = squadRun(quietBalance((b) => (b.enemies.brute.speed = 0)), [soldier({ tier })]);
      const e = addEnemy(s, 'brute', 120, 0);
      e.hp = e.maxHp = 1e6;
      for (let i = 0; i < 120 && e.hp === e.maxHp; i++) step(s);
      return 1e6 - e.hp;
    };
    const base = BALANCE.squadWeapons.rifle.damage;
    expect(dmg('conventional')).toBe(Math.round(base));
    expect(dmg('laser')).toBe(Math.round(base * BALANCE.weaponTiers.laser.damageMul));
    expect(dmg('pulse')).toBe(Math.round(base * BALANCE.weaponTiers.pulse.damageMul));
  });

  it('돌격소총은 연발(결정 81): 방아쇠마다 한 발을 cooldown 간격으로 쏜다 (설계 3.4)', () => {
    const w = BALANCE.squadWeapons.rifle;
    expect(w.burst).toBe(1);
    const s = squadRun(quietBalance((b) => (b.enemies.brute.speed = 0)), [soldier()]);
    addEnemy(s, 'brute', 200, 0).hp = 1e9;
    const ticks: number[] = [];
    for (let i = 0; i < HZ; i++) {
      const n = s.squad[0].shotsFired;
      step(s);
      if (s.squad[0].shotsFired > n) ticks.push(s.tick);
    }
    expect(ticks.length).toBeGreaterThanOrEqual(4);
    // 남은 시간이 0 이하가 되는 틱에 쏜다 (간격 0.22초 → 13~14틱)
    for (let i = 1; i < ticks.length; i++) {
      expect(ticks[i] - ticks[i - 1]).toBeGreaterThanOrEqual(Math.floor(w.cooldown * HZ));
      expect(ticks[i] - ticks[i - 1]).toBeLessThanOrEqual(Math.ceil(w.cooldown * HZ));
    }
  });

  it('기관총은 계속 쏘면 달아올라 퍼짐이 커지고, 쉬면 식는다', () => {
    const w = BALANCE.squadWeapons.mg;
    const s = squadRun(quietBalance((b) => (b.enemies.brute.speed = 0)), [soldier({ classId: 'heavy', aim: 50, loadout: { weaponTier: 'conventional', gun: 'lmg', armor: 'armor_basic', items: [] } })] /* 경기관총 수치(mg 키) 검사 — 결정 43 이후 중화기 기본은 중기관총 */);
    s.squad[0].kitTimer = 1e9; // 로켓은 쏘지 않는다
    const e = addEnemy(s, 'brute', 200, 0);
    e.hp = e.maxHp = 1e9;
    s.squad[0].stillTime = 10; // 멈춰 선 상태(거치)에서 비교한다 (이동 퍼짐·거치 배율이 같게, 12.8)
    const cold = aimSpread(s, s.squad[0]);
    run(s, w.heatTime + 0.5);
    expect(s.squad[0].heat).toBe(1);
    expect(aimSpread(s, s.squad[0])).toBeCloseTo(cold * w.heatSpreadMul, 9);
    e.alive = false;
    run(s, w.heatTime);
    expect(s.squad[0].heat).toBe(0);
  });

  it('수류탄은 자동으로 던지지 않고, 명령(자동 대상)이면 가장 밀집한 곳에 던지며 쿨타임이 지나면 다시 쓴다 (12.4, 결정 94)', () => {
    const g = BALANCE.grenade;
    const s = squadRun(quietBalance(noFire), [soldier({ loadout: { weaponTier: 'conventional', armor: 'armor_basic', items: ['grenade'] } })]);
    const m = s.squad[0];
    expect(m.itemCooldowns.grenade.left).toBe(0);
    for (let i = 0; i < 3; i++) addEnemy(s, 'brute', 200, -150 + i * 150).speed = 0;
    const pack = Array.from({ length: 5 }, (_, i) => {
      const e = addEnemy(s, 'brute', 240 + (i % 3) * 12, 80 + Math.floor(i / 3) * 12);
      e.speed = 0;
      e.hp = e.maxHp = 1e6;
      return e;
    });
    run(s, 3);
    expect(m.itemCooldowns.grenade.left).toBe(0); // 밀집해 있어도 명령 없이는 던지지 않는다
    queueCommand(s, { type: 'useItem', soldier: m.id, slot: 0, target: null });
    run(s, 2);
    expect(m.itemCooldowns.grenade.left).toBeCloseTo(12, 0);
    for (const e of pack) expect(1e6 - e.hp).toBe(g.damage);
    run(s, 13);
    expect(m.itemCooldowns.grenade.left).toBe(0);
    // 지점을 찍어 던지면 그 지점(사거리 밖이면 사거리 끝)에 떨어진다
    queueCommand(s, { type: 'useItem', soldier: m.id, slot: 0, target: { x: m.x + 5000, y: m.y } });
    s.events.length = 0;
    step(s);
    const used = s.events.find((e) => e.type === 'itemUsed');
    expect(used).toMatchObject({ itemId: 'grenade', slot: 0 });
    if (used?.type === 'itemUsed') expect(Math.hypot(used.tx - used.x, used.ty - used.y)).toBeCloseTo(g.range, 3);
    run(s, 1);
    queueCommand(s, { type: 'useItem', soldier: m.id, slot: 0, target: null });
    s.events.length = 0;
    step(s);
    expect(s.events.find((e) => e.type === 'itemFailed')).toMatchObject({ reason: 'cooldown' });
  });

  it('방어구·소형 장비 효과가 대원 수치에 들어간다 (items.ts)', () => {
    const s = squadRun(quietBalance(), [
      soldier({ id: 'a', aim: 70, maxHp: 100, mobility: 220, loadout: { weaponTier: 'conventional', armor: 'armor_alloy', items: ['scope'] } }),
      soldier({ id: 'b', loadout: { weaponTier: 'conventional', armor: 'armor_basic', items: ['medkit', 'no_such_item'] } }),
    ]);
    const [a, b] = s.squad;
    expect(a.maxHp).toBe(140);
    expect(a.mods.damageReduction).toBeCloseTo(0.2, 9);
    expect(a.mobility).toBe(210);
    expect(a.aim).toBe(80);
    expect(a.mods.rangeMul).toBeCloseTo(1.15, 9);
    expect(b.itemCooldowns).toEqual({ medkit: { left: 0, max: 0 } });
  });

  it('로켓병의 로켓은 밀집 지점(minCluster)에서 터져 반경 안의 적에게 피해를 준다', () => {
    const s = squadRun(
      quietBalance((b) => {
        b.enemies.chaser.speed = 0;
        b.classKits.rocket.minCluster = 2;
      }),
      [soldier({ classId: 'rocketeer' })],
    );
    s.squad[0].kitTimer = 0;
    s.squad[0].fireTimer = 1e9; // 총은 쏘지 않는다
    const a = addEnemy(s, 'chaser', 200, 0);
    const b = addEnemy(s, 'chaser', 200, 40);
    a.hp = a.maxHp = b.hp = b.maxHp = 1e6;
    run(s, 1);
    expect(s.events.length).toBeGreaterThanOrEqual(0);
    expect(1e6 - a.hp).toBe(BALANCE.classKits.rocket.damage);
    expect(1e6 - b.hp).toBe(BALANCE.classKits.rocket.damage);
  });

  it('로켓 발사(능력 없는 기본 로켓 포함)마다 soldierFired kind rocket 이벤트가 한 번 나온다', () => {
    const s = squadRun(
      quietBalance((b) => {
        b.enemies.chaser.speed = 0;
        b.classKits.rocket.minCluster = 2;
      }),
      [soldier({ classId: 'rocketeer' })],
    );
    s.squad[0].kitTimer = 0;
    s.squad[0].fireTimer = 1e9;
    const a = addEnemy(s, 'chaser', 200, 0);
    const b = addEnemy(s, 'chaser', 200, 40);
    a.hp = a.maxHp = b.hp = b.maxHp = 1e6;
    s.events.length = 0;
    run(s, 1);
    const fired = s.events.filter((e) => e.type === 'soldierFired' && e.kind === 'rocket');
    expect(fired.length).toBe(1);
    const e = fired[0] as Extract<(typeof s.events)[number], { type: 'soldierFired' }>;
    expect(e.index).toBe(0);
    expect(Math.hypot(e.dirX, e.dirY)).toBeCloseTo(1, 6);
    expect(e.dirX).toBeGreaterThan(0.9); // 적은 오른쪽(200, 0~40)
  });

  it('의무병은 다친 대원이 있으면 반경 안 활동 대원을 회복한다 (판정은 checkEveryTicks 마다)', () => {
    const s = squad4(noFire, ['support', 'rookie', 'rookie', 'rookie']);
    for (const m of s.squad) m.hp = 50;
    s.squad[0].kitTimer = 0;
    for (let i = 0; i < BALANCE.abilityFx.checkEveryTicks; i++) step(s);
    for (const m of s.squad) expect(m.hp).toBe(50 + BALANCE.classKits.heal.amount);
  });

  it('처치는 쏜 대원의 기록으로 남는다', () => {
    const s = squadRun(quietBalance((b) => (b.enemies.chaser.speed = 0)), [soldier({ id: 'a' })]);
    addEnemy(s, 'chaser', 150, 0);
    run(s, 2);
    expect(s.kills).toBe(1);
    expect(s.squad[0].kills).toBe(1);
  });

  it('능력 ID 는 수치로 해석되고, 모르는 ID 는 무시한다', () => {
    const s = squadRun(quietBalance(), [soldier({ classId: 'sniper', abilities: ['sniper_pierce', 'sniper_twin_shot', 'no_such'] , aim: 70 })]);
    const m = s.squad[0];
    expect(m.mods.pierce).toBe(2);
    expect(m.aim).toBe(70);
  });
});

describe('쓰러짐 → 업기 → 전사 (설계 6절)', () => {
  it('HP 0 이면 쓰러지고, 표적·사격에서 빠지며 출혈 시간이 흐른다', () => {
    const s = squad4(noFire);
    down(s, 0);
    const m = s.squad[0];
    expect(m.state).toBe('downed');
    expect(m.downedCount).toBe(1);
    // 분대를 멀리 옮겨 아무도 업지 못하게 한 뒤 출혈만 본다
    placeSquad(s, 5000, 0);
    m.x = 0;
    m.y = 0;
    run(s, 10);
    expect(Math.abs(m.bleed - (SQ.bleedTime - 10))).toBeLessThan(0.02); // 쓰러진 틱 오차 1틱 이내
    expect(s.events.some((e) => e.type === 'soldierKilled')).toBe(false);
  });

  it('출혈 시간이 다하면 전사한다', () => {
    const s = squad4(noFire);
    down(s, 0);
    const m = s.squad[0];
    placeSquad(s, 5000, 0);
    m.x = 0;
    m.y = 0;
    run(s, SQ.bleedTime + 0.1);
    expect(m.state).toBe('dead');
  });

  it('활동 대원이 닿으면 가장 가까운 대원이 업고, 업힌 동안 출혈이 멈추며 업은 대원은 쏘지 않는다', () => {
    const s = squad4((b) => (b.enemies.brute.speed = 0));
    down(s, 0);
    const m = s.squad[0];
    // 대형이 그대로라 이웃 대원이 곧 닿는다 → 분대 중심을 쓰러진 자리로
    placeSquad(s, m.x, m.y + 0.0001);
    m.x = s.player.x;
    m.y = s.player.y - SQ.formationSpacing; // 원래 슬롯 위치
    for (let i = 0; i < HZ && m.state === 'downed'; i++) step(s);
    expect(m.state).toBe('carried');
    const carrier = s.squad[m.carriedBy];
    expect(carrier.carrying).toBe(0);
    const bleed = m.bleed;
    const target = addEnemy(s, 'brute', carrier.x + 100, carrier.y);
    target.hp = target.maxHp = 1e6;
    carrier.fireTimer = 0;
    run(s, 2);
    expect(m.bleed).toBe(bleed);
    expect(s.projectiles.every((p) => p.owner !== carrier.index)).toBe(true);
  });

  it('업은 대원이 쓰러지면 업힌 대원이 그 자리에 떨어지고 출혈이 남은 값부터 흐른다', () => {
    const s = squad4(noFire);
    const a = s.squad[0];
    const c = s.squad[1];
    a.state = 'carried';
    a.hp = 0;
    a.bleed = 25;
    a.carriedBy = 1;
    c.carrying = 0;
    down(s, 1);
    expect(c.state).toBe('downed');
    expect(a.state).toBe('downed');
    expect(a.carriedBy).toBe(-1);
    expect(a.bleed).toBeGreaterThan(24.9); // 떨어진 틱부터 다시 흐른다
    expect(a.bleed).toBeLessThan(25);
    expect(s.events.some((e) => e.type === 'soldierDropped')).toBe(true);
  });

  it('의무병이 가까이 있으면 쓰러진 대원을 안정화해 출혈이 멈춘다', () => {
    const s = squad4(noFire, ['support', 'rookie', 'rookie', 'rookie']);
    down(s, 2);
    const m = s.squad[2];
    // 업히지 않게 다른 대원은 쓰러진 상태가 아닌 먼 곳에 두고, 의무병만 안정화 거리 안
    placeSquad(s, 5000, 0);
    m.x = 0;
    m.y = 0;
    const sup = s.squad[0];
    sup.x = SQ.stabilizeReach / 2;
    sup.y = 0;
    s.moveX = 0;
    // 의무병이 따라가 버리지 않도록 이번 틱에 바로 처리되는지만 본다
    step(s);
    expect(m.stabilized).toBe(true);
    const bleed = m.bleed;
    placeSquad(s, 9000, 0);
    run(s, 5);
    expect(m.bleed).toBe(bleed);
  });

  it('적 탄은 쓰러진 대원을 맞히지 않고 지나간다', () => {
    const s = squadRun(quietBalance(noFire), [soldier(), soldier({ id: 'b' })]);
    down(s, 0);
    const m = s.squad[0];
    placeSquad(s, 5000, 0);
    m.x = 0;
    m.y = 0;
    s.enemyShots.push({ x: 60, y: 0, vx: -300, vy: 0, radius: 6, damage: 7, travelLeft: 200, alive: true });
    run(s, 0.5);
    expect(m.hp).toBe(0);
    expect(m.state).toBe('downed');
  });

  it('활동 대원이 모두 쓰러지면 전멸 패배', () => {
    const s = squadRun(quietBalance(noFire), [soldier(), soldier({ id: 'b' })]);
    down(s, 0);
    expect(s.outcome).toBeNull();
    down(s, 1);
    expect(s.outcome).toEqual({ result: 'defeat', reason: 'death' });
  });
});

describe('미션 규모 보정과 철수 문구 (작업 A-4)', () => {
  it('분대 인원·위협도는 적 생성 속도를, 난이도는 적 HP 를 올린다', () => {
    const m = BALANCE.missionScale;
    const launch = storyLaunch(CHAPTERS[0], 1, [soldier({ id: 'a' }), soldier({ id: 'b' }), soldier({ id: 'c' })], 5);
    launch.mission.difficulty = 3;
    launch.mission.story = false; // 첫 작전 완화(storyEase)는 level-design.test.ts 에서 본다
    const b = resolveMissionBalance(BALANCE, launch);
    // 실효 위협도 (위협도 곡선, 6.10)
    const curve = m.kindCurve.eliminate ?? m.threatCurve;
    const t = (5 ** curve / m.threatRef ** (curve - 1) + m.surgePerThreat * Math.max(0, 5 - m.surgeFrom)) * (m.kindThreat.eliminate ?? 1);
    const mul = m.baseRate * (1 + m.perExtraSoldier * 2) * (1 + m.perThreat * t);
    BALANCE.spawn.schedule.forEach((seg, i) => expect(b.spawn.schedule[i].rate).toBeCloseTo(seg.rate * mul + m.flatRatePerThreat * t, 9));
    const hpMul = m.difficultyHp[2] * (1 + m.hpPerThreat * t);
    expect(b.enemies.brute.hp).toBe(Math.round(BALANCE.enemies.brute.hp * hpMul));
    // 기본 군중은 위협도 그대로에 건다 (6.13)
    expect(b.enemies.chaser.hp).toBe(Math.round(BALANCE.enemies.chaser.hp * m.difficultyHp[2] * (1 + m.crowdHpPerThreat * 5)));
    expect(b.boss.hp).toBe(Math.round(BALANCE.boss.hp * m.difficultyHp[2] * (1 + m.hpPerThreat * t * m.bossHpShare)));
    expect(BALANCE.spawn.schedule[0].rate).toBe(0.8); // 원본은 그대로
    const unit = structuredClone(BALANCE);
    unit.missionScale.baseRate = 1;
    expect(resolveMissionBalance(unit, storyLaunch(CHAPTERS[0], 1, [soldier()]))).toBe(unit); // 보정이 없으면 원본 그대로
  });

  it('철수 중에는 목표 줄이 철수 안내로 바뀌고, 철수 사유 문구가 있다', () => {
    const s = squadRun(quietBalance(noFire), [soldier()]);
    requestAbort(s);
    expect(objectiveLine(s).text).toContain('철수');
    expect(outcomeReason(s, { result: 'defeat', reason: 'aborted' })).toContain('철수');
    expect(eventNotice({ type: 'extractionCalled', x: 0, y: 0, cause: 'abort' })).toContain('철수');
  });
});

describe('장전 (설계 3.5, 결정 28)', () => {
  const still = (b: Parameters<NonNullable<Parameters<typeof quietBalance>[0]>>[0]) => {
    b.enemies.brute.speed = 0;
  };
  const target = (s: RunState, x = 200) => {
    const e = addEnemy(s, 'brute', x, 0);
    e.hp = e.maxHp = 1e9;
    return e;
  };

  it('소총: 교전 중 탄이 30% 아래가 되면 장전하고(장전 시간 동안 사격 없음), 끝나면 탄창이 찬다', () => {
    const w = BALANCE.squadWeapons.rifle;
    const s = squadRun(quietBalance(still), [soldier()]);
    target(s);
    const m = s.squad[0];
    for (let i = 0; i < 20 * HZ && !m.reloading; i++) step(s);
    // 점사 단위로 쏘므로 30% 아래로 처음 내려간 점사 뒤에 장전한다
    const fired = m.shotsFired;
    expect(m.magazine - fired).toBeLessThan(w.magazine * BALANCE.squad.coverReloadBelow);
    expect(m.magazine - fired + w.burst).toBeGreaterThanOrEqual(w.magazine * BALANCE.squad.coverReloadBelow);
    run(s, w.reloadTime - 0.1);
    expect(m.shotsFired).toBe(fired);
    run(s, 0.2);
    expect(m.reloading).toBe(false);
    expect(m.shotsFired).toBeGreaterThan(fired);
  });

  it('탄창이 비면 장전한다 (다른 대원이 장전 중이라 끝까지 쏜 경우)', () => {
    const w = BALANCE.squadWeapons.rifle;
    const s = squadRun(quietBalance(still), [soldier({ id: 'a' }), soldier({ id: 'b' })]);
    target(s);
    const [a, b] = s.squad;
    b.reloading = true;
    b.ammo = 0;
    b.reloadLeft = 1e9; // 계속 장전 중
    for (let i = 0; i < 20 * HZ && !a.reloading; i++) step(s);
    expect(a.shotsFired).toBe(w.magazine);
    expect(a.ammo).toBe(0);
  });

  it('주변에 적이 없으면 탄이 절반 아래일 때 미리 장전한다 (전술 장전)', () => {
    const s = squadRun(quietBalance(still), [soldier()]);
    const m = s.squad[0];
    m.ammo = Math.floor(m.magazine * 0.4);
    step(s);
    expect(m.reloading).toBe(true);
    const t = squadRun(quietBalance(still), [soldier()]);
    t.squad[0].ammo = Math.ceil(t.squad[0].magazine * 0.6);
    step(t);
    expect(t.squad[0].reloading).toBe(false);
  });

  it('엄호 규칙: 다른 대원이 장전 중이면 탄이 30% 아래여도 장전을 미루고 쏜다', () => {
    const make = (otherReloading: boolean) => {
      const s = squadRun(quietBalance(still), [soldier({ id: 'a' }), soldier({ id: 'b' })]);
      target(s);
      const [a, b] = s.squad;
      a.ammo = Math.floor(a.magazine * 0.2);
      a.fireTimer = 0;
      if (otherReloading) {
        b.ammo = 0;
        b.reloading = true;
        b.reloadLeft = 10;
      }
      step(s);
      return a;
    };
    expect(make(false).reloading).toBe(true);
    const covered = make(true);
    expect(covered.reloading).toBe(false);
    expect(covered.shotsFired).toBe(1);
  });

  it('산탄총은 한 발씩 장전하고, 표적이 있으면 들어간 만큼 바로 쏜다', () => {
    const w = BALANCE.squadWeapons.shotgun;
    const s = squadRun(quietBalance(still), [soldier({ classId: 'assault' })]);
    const m = s.squad[0];
    m.ammo = 0;
    step(s);
    expect(m.reloading).toBe(true);
    run(s, w.reloadTime * 2 + 0.05); // 두 발 장전
    expect(m.ammo).toBe(2);
    target(s, 150);
    step(s);
    expect(m.reloading).toBe(false);
    expect(m.ammo).toBe(1);
    expect(m.shotsFired).toBe(w.pellets);
  });

  it('기관총은 장전하면 가열이 식는다', () => {
    const s = squadRun(quietBalance(still), [soldier({ classId: 'heavy', loadout: { weaponTier: 'conventional', gun: 'lmg', armor: 'armor_basic', items: [] } })]);
    const m = s.squad[0];
    m.kitTimer = 1e9;
    target(s);
    m.heat = 0.9;
    m.ammo = 1;
    run(s, 0.1);
    expect(m.reloading).toBe(true);
    run(s, BALANCE.squadWeapons.mg.reloadTime + 0.05);
    expect(m.reloading).toBe(false);
    expect(m.heat).toBeLessThan(0.1);
  });

  it('쓰러지거나 업고 있으면 장전도 멈춘다', () => {
    const s = squadRun(quietBalance(still), [soldier({ id: 'a' }), soldier({ id: 'b' })]);
    const m = s.squad[0];
    m.ammo = 0;
    step(s);
    expect(m.reloading).toBe(true);
    const left = m.reloadLeft;
    m.carrying = 1; // 업은 상태(장전 진행만 확인)
    run(s, 1);
    expect(m.reloadLeft).toBe(left);
  });
});
