// 분대장 지휘 보너스(분대 설계 3.2, 07 3.4)와 장전 관련 능력·장비 (07 개정, 결정 28).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { commandBonus } from '../src/content/classes';
import { activeCommand, damageSoldier } from '../src/simulation/squad';
import { step } from '../src/simulation/simulation';
import { aimSpread } from '../src/simulation/weapons';
import { addEnemy, noFire, quietBalance, run, soldier, squadRun } from './helpers';

describe('분대장 지휘 보너스', () => {
  it('출격 분대의 최고 계급 장교가 분대장이다 (동률이면 앞선 대원, 장교가 없으면 없음)', () => {
    const b = quietBalance(noFire);
    expect(squadRun(b, [soldier({ id: 'a', rank: 3 }), soldier({ id: 'b', rank: 2 })]).commandLeader).toBe(-1);
    expect(squadRun(b, [soldier({ id: 'a', rank: 4 }), soldier({ id: 'b', rank: 6 }), soldier({ id: 'c', rank: 6 })]).commandLeader).toBe(1);
  });

  it('분대장이 활동 중이면 분대 전원 조준이 오르고, 쓰러지면 보너스가 사라진다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'l', rank: 7, aim: 60 }), soldier({ id: 'b', aim: 60 })]);
    const bonus = commandBonus(7)!;
    const w = BALANCE.squadWeapons.rifle;
    s.squad[1].stillTime = 1; // 서서 쏠 때의 퍼짐
    expect(aimSpread(s, s.squad[1])).toBeCloseTo(w.spread * (1 - (60 + bonus.aim) / 100), 9);
    s.squad[0].invuln = 0;
    damageSoldier(s, s.squad[0], 1e9);
    expect(activeCommand(s)).toBeNull();
    expect(aimSpread(s, s.squad[1])).toBeCloseTo(w.spread * 0.4, 9);
  });

  it('분대장이 활동 중일 때 쓰러진 대원은 출혈 시간이 길다 (출혈 연장 + 의지)', () => {
    const make = (leaderRank: 0 | 7) => {
      const s = squadRun(quietBalance(noFire), [soldier({ id: 'l', rank: leaderRank }), soldier({ id: 'b' })]);
      s.squad[1].invuln = 0;
      damageSoldier(s, s.squad[1], 1e9);
      return s.squad[1];
    };
    const bonus = commandBonus(7)!;
    const plain = make(0);
    const led = make(7);
    expect(led.bleed - plain.bleed).toBeCloseTo(bonus.bleedOutSec + BALANCE.squad.bleedTime * BALANCE.squad.bleedPerWill * bonus.will, 6);
  });
});

describe('장전 능력·장비', () => {
  it('확장 탄창 +50%. 탄띠 급탄은 탄창을 늘리지 않는다 (19 문서 2.3: 두 번에 한 번 장전을 건너뛴다)', () => {
    const s = squadRun(quietBalance(noFire), [
      soldier({ id: 'a', items: ['extended_mag'] }),
      soldier({ id: 'b', classId: 'heavy', abilities: ['heavy_ammo_belt'], loadout: { weaponTier: 'conventional', gun: 'lmg', armor: 'armor_basic', items: [] } }), // 경기관총(결정 43 이후 중화기 기본은 중기관총)
    ]);
    expect(s.squad[0].magazine).toBe(90);
    const belt = BALANCE.squadWeapons.mg.magazine; // 경기관총 탄 120 (결정 97)
    expect(s.squad[1].magazine).toBe(belt);
    expect(s.squad[1].ammo).toBe(belt);
  });
});

describe('보스 우선 조준 (squad.bossPriority) [잠정]', () => {
  /** 보스(300 거리)와 군중 1마리(crowdDist)를 두고 1초 쏜 뒤 [보스가 맞았나, 군중이 맞았나] */
  const shoot = (classId: 'rookie' | 'heavy' | 'assault', crowdDist: number, on = true) => {
    const s = squadRun(
      quietBalance((b) => {
        b.enemies.chaser.speed = 0;
        b.boss.speed = 0;
        b.boss.dashInterval = 1e9;
        b.squad.bossPriority = on;
        b.classKits.rocket.damage = 0;
      }),
      [soldier({ classId })],
    );
    s.tick = Math.round(s.balance.run.bossTime * 60) - 1;
    step(s);
    const boss = s.boss!;
    const m = s.squad[0];
    m.kitTimer = 1e9; // 로켓은 따로 본다
    boss.x = m.x + 300;
    boss.y = m.y;
    boss.hp = boss.maxHp = 1e6;
    const crowd = addEnemy(s, 'chaser', m.x, m.y + crowdDist);
    crowd.hp = 1e6;
    crowd.maxHp = 1e5; // 단단한 적 우선(중화기병)이 보스를 더 단단하게 보도록 (최대 체력 비교, 12.6)
    run(s, 1);
    return [boss.hp < 1e6, crowd.hp < 1e6];
  };

  it('근접 위협 반경 밖의 군중보다 사거리 안 보스를 먼저 쏜다', () => {
    expect(shoot('rookie', BALANCE.squad.bossCloseThreatRadius + 40)).toEqual([true, false]);
  });

  it('돌격병·의무병·신병은 근접 위협 반경 안에 군중이 있으면 그 군중을 먼저 쏜다', () => {
    expect(shoot('rookie', BALANCE.squad.bossCloseThreatRadius - 30)).toEqual([false, true]);
    expect(shoot('assault', BALANCE.squad.bossCloseThreatRadius - 30)[1]).toBe(true);
  });

  it('중화기병(단단한 적 우선)은 반경 밖 군중보다 보스를 쏘지만, 근접 위협은 안전 규칙으로 먼저 쏜다 (12.6)', () => {
    expect(shoot('heavy', BALANCE.squad.bossCloseThreatRadius + 40)).toEqual([true, false]);
    expect(shoot('heavy', BALANCE.squad.bossCloseThreatRadius - 30)).toEqual([false, true]);
  });

  it('끄면 가장 가까운 적 우선순위(신병)는 가장 가까운 적을 쏜다 (단단한 적 우선은 우선순위대로 보스)', () => {
    expect(shoot('rookie', BALANCE.squad.bossCloseThreatRadius + 40, false)).toEqual([false, true]);
    expect(shoot('heavy', BALANCE.squad.bossCloseThreatRadius + 40, false)).toEqual([true, false]);
  });
});
