import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { damageEnemy, scaledDamage } from '../src/simulation/combat';
import { countNormalAlive } from '../src/simulation/enemies';
import { playerSpeed, setMoveInput, step } from '../src/simulation/simulation';
import { createRunState } from '../src/simulation/state';
import { addEnemy, noFire, quietRun, run, soldier, squadRun } from './helpers';

describe('분대 이동 (QA-02)', () => {
  it('대각선 입력은 길이 1로 보정되어 직선과 같은 속도로 이동한다', () => {
    const s = quietRun();
    setMoveInput(s, 1, 1);
    expect(Math.hypot(s.moveX, s.moveY)).toBeCloseTo(1, 6);
    run(s, 1);
    expect(Math.hypot(s.player.x, s.player.y)).toBeCloseTo(playerSpeed(s), 3);
  });

  it('입력이 없으면 움직이지 않는다', () => {
    const s = quietRun();
    setMoveInput(s, 0, 0);
    run(s, 2);
    expect(s.player.x).toBe(0);
    expect(s.player.y).toBe(0);
    expect(s.squad[0].x).toBe(0);
  });
});

describe('적 생성 (QA-03, QA-05)', () => {
  it('첫 구간은 표의 속도(초당 0.8마리)로 추격형만 화면 밖에서 생성한다', () => {
    const b = structuredClone(BALANCE);
    noFire(b); // 처치로 수가 줄지 않게
    b.missionScale.baseRate = 1; // 지상 기본 생성률 배율을 빼고 표 그대로 본다
    const s = squadRun(b, [soldier()], 7); // 1인 분대 = 인원 보정 없음
    run(s, 10);
    const want = BALANCE.spawn.schedule[0].rate * 10;
    expect(Math.abs(s.enemies.length - want)).toBeLessThanOrEqual(1);
    for (const e of s.enemies) expect(e.kind).toBe('chaser');
  });

  it('생성 위치는 논리 화면 밖이다', () => {
    const s = createRunState(3);
    run(s, 2.5);
    const e = s.enemies[0];
    const view = BALANCE.world;
    expect(Math.abs(e.x) > view.viewWidth / 2 || Math.abs(e.y) > view.viewHeight / 2).toBe(true);
  });

  it('활성 상한에 도달하면 생성을 건너뛰고 상한을 넘지 않는다', () => {
    const s = quietRun((b) => {
      b.spawn.maxActive = 5;
      b.spawn.schedule[0].rate = 50;
      noFire(b);
    });
    run(s, 2);
    expect(countNormalAlive(s)).toBe(5);
    expect(s.stats.spawnSkipped).toBeGreaterThan(0);
  });

  it('적은 가장 가까운 활동 중 대원을 추적한다', () => {
    const s = quietRun(noFire);
    const e = addEnemy(s, 'chaser', 300, 0);
    run(s, 1);
    expect(e.x).toBeCloseTo(300 - BALANCE.enemies.chaser.speed, 0);
  });
});

describe('자동 공격과 피해 (QA-03)', () => {
  it('적이 없으면 발사하지 않는다', () => {
    const s = quietRun();
    run(s, 2);
    expect(s.projectiles.length).toBe(0);
  });

  it('사거리 밖의 적은 공격하지 않는다', () => {
    const s = quietRun((b) => (b.enemies.chaser.speed = 0));
    addEnemy(s, 'chaser', BALANCE.squadWeapons.rifle.range + 100, 0);
    run(s, 2);
    expect(s.projectiles.length).toBe(0);
    expect(s.kills).toBe(0);
  });

  it('발사체가 가장 가까운 적을 맞혀 처치하고, 보상은 한 번만 생성된다', () => {
    const s = quietRun((b) => (b.enemies.chaser.speed = 0));
    const e = addEnemy(s, 'chaser', 150, 0); // HP 25, 돌격소총 연발(한 발 5.6 → 6, 결정 81) → 다섯 번째 발에 처치
    addEnemy(s, 'chaser', 350, 0);
    run(s, 0.5);
    const w = BALANCE.squadWeapons.rifle;
    expect(e.hp).toBeLessThan(25);
    expect((25 - e.hp) % Math.round(w.damage)).toBe(0); // 가까운 적만 맞았다
    run(s, 1.0);
    expect(e.alive).toBe(false);
    expect(s.kills).toBe(1);
    expect(s.loot.specimens.chaser).toBe(true); // 전리품(유해)은 한 번만
    expect(s.loot.drops.filter((d) => d.key === 'specimen:chaser').length).toBe(1);
    // 이미 죽은 적에게 피해를 주어도 다시 사망 처리되지 않는다
    expect(damageEnemy(s, e, 100)).toBe(false);
    expect(s.kills).toBe(1);
  });

  it('공격력 패시브 반영 피해는 정수 반올림된다', () => {
    const s = quietRun();
    s.passiveLevels.might = 1;
    expect(scaledDamage(s, 15)).toBe(17); // 16.5 → 17
    s.passiveLevels.might = 3;
    expect(scaledDamage(s, 15)).toBe(20); // 19.5 → 20
    expect(scaledDamage(s, 8)).toBe(10); // 10.4 → 10
  });
});

describe('접촉 피해와 무적 (QA-03)', () => {
  it('접촉 시 대원이 피해 후 0.75초 무적, 이후 다시 피해 (분대 HP 합계도 갱신)', () => {
    const s = quietRun((b) => {
      b.enemies.chaser.speed = 0;
      noFire(b);
    });
    addEnemy(s, 'chaser', 5, 0);
    step(s);
    expect(s.squad[0].hp).toBe(92);
    expect(s.player.hp).toBe(92);
    run(s, 0.7);
    expect(s.squad[0].hp).toBe(92);
    run(s, 0.1);
    expect(s.squad[0].hp).toBe(84);
  });

  it('여러 적이 동시에 닿으면 가장 큰 피해 1회만 적용', () => {
    const s = quietRun((b) => {
      for (const k of ['chaser', 'brute'] as const) b.enemies[k].speed = 0;
      noFire(b);
    });
    addEnemy(s, 'chaser', 5, 0);
    addEnemy(s, 'brute', -5, 0);
    step(s);
    expect(s.squad[0].hp).toBe(100 - BALANCE.enemies.brute.contactDamage);
  });
});

describe('분대 기본 구성', () => {
  it('출격 정보를 생략하면 재래식 장비의 신병 4명이 대형으로 시작한다', () => {
    const s = createRunState(1);
    expect(s.squad.length).toBe(4);
    for (const m of s.squad) {
      expect(m).toMatchObject({ classId: 'rookie', tier: 'conventional', state: 'active', hp: 100 });
    }
    expect(s.player.hp).toBe(400);
    expect(s.player.maxHp).toBe(400);
    // 4명 = 마름모: 중심에서 같은 거리
    for (const m of s.squad) expect(Math.hypot(m.x, m.y)).toBeCloseTo(BALANCE.squad.formationSpacing, 6);
  });
});

describe('추가 무기', () => {
  it('회전 칼날은 적별 재피격 간격을 지킨다', () => {
    const s = quietRun((b) => {
      b.enemies.brute.speed = 0;
      b.enemies.brute.hp = 10000;
      noFire(b);
      b.weapons.orbit.angularSpeed = 0; // 칼날 고정
    });
    s.weaponLevels.orbit = 1;
    const e = addEnemy(s, 'brute', 65, 0); // 칼날 위치에 고정
    run(s, 1.0);
    const hits = (10000 - e.hp) / BALANCE.weapons.orbit.damage[0];
    expect(hits).toBe(2); // 0초, 0.5초 (1.0초 직전까지)
  });

  it('충격 파동은 반경 안의 적에게 발동당 1회 피해', () => {
    const s = quietRun((b) => {
      b.enemies.brute.speed = 0;
      b.enemies.brute.hp = 1000;
      noFire(b);
    });
    s.weaponLevels.pulse = 1;
    const inside = addEnemy(s, 'brute', 70, 0);
    const outside = addEnemy(s, 'brute', 0, 200);
    run(s, 0.5);
    expect(inside.hp).toBe(1000 - BALANCE.weapons.pulse.damage[0]);
    expect(outside.hp).toBe(1000);
    run(s, 3.0);
    expect(inside.hp).toBe(1000 - 2 * BALANCE.weapons.pulse.damage[0]);
  });
});
