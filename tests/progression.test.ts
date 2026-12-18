import { describe, expect, it } from 'vitest';
import { BALANCE, xpToNext } from '../src/content/balance';
import {
  ALL_UPGRADES,
  addXp,
  availableUpgrades,
  chooseUpgrade,
  openLevelUpIfPending,
} from '../src/simulation/progression';
import { playerSpeed, step } from '../src/simulation/simulation';
import { addEnemy, quietRun, run } from './helpers';

describe('XP와 레벨업 (QA-04)', () => {
  it('임계치 도달 시 레벨업, 초과분 이월', () => {
    const s = quietRun();
    addXp(s, 8); // Lv1 → 6 필요
    expect(s.level).toBe(2);
    expect(s.xp).toBe(2);
    expect(s.pendingLevelUps).toBe(1);
  });

  it('한 번에 여러 레벨이 오르면 선택 화면이 순서대로 열린다', () => {
    const s = quietRun();
    addXp(s, xpToNext(1) + xpToNext(2) + xpToNext(3)); // 3레벨 상승
    expect(s.level).toBe(4);
    expect(s.xp).toBe(0);
    openLevelUpIfPending(s);
    expect(s.phase).toBe('levelup');
    for (let i = 0; i < 3; i++) {
      expect(s.levelUpChoices.length).toBe(3);
      expect(new Set(s.levelUpChoices).size).toBe(3); // 중복 없음
      expect(chooseUpgrade(s, 0)).toBe(true);
    }
    expect(s.phase).toBe('playing');
    expect(s.pendingLevelUps).toBe(0);
  });

  it('XP 아이템은 수거 범위(28wu) 안에서 한 번만 획득된다', () => {
    const s = quietRun((b) => (b.player.magnetRadius = 0));
    s.gems.push({ x: 27, y: 0, value: 3, alive: true }, { x: 40, y: 0, value: 3, alive: true });
    step(s);
    expect(s.xp).toBe(3);
    step(s);
    expect(s.xp).toBe(3);
    expect(s.gems.length).toBe(1);
  });

  it('처치로 떨어진 XP 는 같은 틱이 아니라 다음 틱부터 수거된다', () => {
    const s = quietRun((b) => {
      b.enemies.chaser.speed = 0;
      b.enemies.chaser.hp = 1;
      b.weapons.projectile.damage = [0, 0, 0];
    });
    s.weaponLevels.pulse = 1; // 시작 즉시 발동
    addEnemy(s, 'chaser', 20, 0);
    step(s);
    expect(s.kills).toBe(1);
    expect(s.xp).toBe(0);
    expect(s.gems.length).toBe(1);
    step(s);
    expect(s.xp).toBe(1);
  });
});

describe('레벨업 선택 (QA-04)', () => {
  it('선택 중에는 시간·적·무기·충돌이 멈춘다', () => {
    const s = quietRun((b) => (b.spawn.schedule[0].rate = 5));
    run(s, 2);
    addXp(s, 6);
    openLevelUpIfPending(s);
    expect(s.phase).toBe('levelup');
    const snapshot = JSON.stringify({ t: s.time, e: s.enemies, p: s.player, pr: s.projectiles });
    run(s, 3);
    expect(JSON.stringify({ t: s.time, e: s.enemies, p: s.player, pr: s.projectiles })).toBe(snapshot);
  });

  it('최대 레벨 강화는 후보에서 제외되고 잘못된 선택은 거부된다', () => {
    const s = quietRun();
    s.weaponLevels.projectile = 3;
    s.passiveLevels.speed = 3;
    const avail = availableUpgrades(s);
    expect(avail).not.toContain('projectile');
    expect(avail).not.toContain('speed');
    addXp(s, 6);
    openLevelUpIfPending(s);
    expect(s.levelUpChoices).not.toContain('projectile');
    expect(chooseUpgrade(s, 5)).toBe(false); // 범위 밖
  });

  it('후보가 3개 미만이면 남은 수만큼만 제시한다', () => {
    const s = quietRun();
    for (const id of ALL_UPGRADES) {
      if (id === 'orbit' || id === 'pulse') continue;
      if (id === 'projectile') s.weaponLevels.projectile = 3;
      else s.passiveLevels[id] = 3;
    }
    addXp(s, 6);
    openLevelUpIfPending(s);
    expect(s.levelUpChoices.sort()).toEqual(['orbit', 'pulse']);
  });

  it('모든 강화가 최대 레벨이면 선택 없이 활동 중 대원 HP 10 회복(최대 HP 제한)', () => {
    const s = quietRun();
    const m = s.squad[0];
    s.weaponLevels = { projectile: 3, orbit: 3, pulse: 3 };
    s.passiveLevels = { speed: 3, maxHp: 3, might: 3 };
    m.hp = 50;
    addXp(s, xpToNext(1) + xpToNext(2));
    openLevelUpIfPending(s);
    expect(s.phase).toBe('playing');
    expect(m.hp).toBe(70);
    expect(s.pendingLevelUps).toBe(0);
    m.hp = m.maxHp - 3;
    addXp(s, xpToNext(3));
    openLevelUpIfPending(s);
    expect(m.hp).toBe(m.maxHp);
  });
});

describe('패시브 효과', () => {
  it('최대 체력: 모든 대원 최대 HP +15, 활동 중 대원 현재 HP +15', () => {
    const s = quietRun();
    const m = s.squad[0];
    m.hp = 60;
    addXp(s, 6);
    openLevelUpIfPending(s);
    s.levelUpChoices = ['maxHp'];
    chooseUpgrade(s, 0);
    expect(m.maxHp).toBe(115);
    expect(m.hp).toBe(75);
  });

  it('이동 속도: 레벨당 기본값의 8% 합산', () => {
    const s = quietRun();
    s.passiveLevels.speed = 3;
    expect(playerSpeed(s)).toBeCloseTo(BALANCE.player.speed * 1.24, 6);
  });

  it('신규 무기 획득 시 Lv1 로 추가된다', () => {
    const s = quietRun();
    addXp(s, 6);
    openLevelUpIfPending(s);
    s.levelUpChoices = ['orbit'];
    chooseUpgrade(s, 0);
    expect(s.weaponLevels.orbit).toBe(1);
  });
});

describe('XP 자석 (잠정 조정)', () => {
  it('자석 반경 안의 XP 는 끌려와 획득되고, 밖의 XP 는 그대로다', () => {
    const s = quietRun();
    s.gems.push({ x: 100, y: 0, value: 2, alive: true }, { x: 300, y: 0, value: 2, alive: true });
    run(s, 0.5);
    expect(s.xp).toBe(2);
    expect(s.gems.length).toBe(1);
    expect(s.gems[0].x).toBe(300);
  });

  it('자석 반경 0 이면 기획 초안대로 28wu 안에서만 획득', () => {
    const s = quietRun((b) => (b.player.magnetRadius = 0));
    s.gems.push({ x: 60, y: 0, value: 2, alive: true });
    run(s, 1);
    expect(s.xp).toBe(0);
  });
});
