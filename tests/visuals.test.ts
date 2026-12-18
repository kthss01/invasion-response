import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { ENEMY_NAMES, UPGRADE_NAMES } from '../src/content/content';
import { CHAPTERS } from '../src/content/chapters';
import { CLASS_NAMES, RANK_NAMES, UPGRADE_NAMES as NAMES, weaponName } from '../src/content/content';
import {
  AGENT_SPRITE,
  ALIEN_SPRITES,
  CLASS_COLORS,
  CLASS_WEAPON_KIND,
  DRONE_SPRITE,
  EXTRA_PALETTES,
  EXTRA_SPRITES,
  ROUND_SPRITE,
  TIER_FX,
  TIER_PALETTES,
} from '../src/content/visuals';

// 시각 데이터는 판정과 독립이지만, 구울 때 기준 반지름이 판정 반지름과 맞아야 배율 보정 없이 그려진다.
describe('시각 데이터', () => {
  it('스프라이트 기준 반지름이 현재 판정 반지름과 같다', () => {
    for (const k of ['chaser', 'runner', 'brute'] as const) {
      expect(ALIEN_SPRITES[k].baseRadius).toBe(BALANCE.enemies[k].radius);
    }
    expect(ALIEN_SPRITES.boss.baseRadius).toBe(BALANCE.boss.radius);
    expect(AGENT_SPRITE.baseRadius).toBe(BALANCE.player.radius);
    expect(DRONE_SPRITE.baseRadius).toBe(BALANCE.weapons.orbit.bladeRadius);
    expect(ROUND_SPRITE.baseRadius).toBe(BALANCE.weapons.projectile.radius);
  });

  it('표시 전용 외형·추가 스프라이트 기준 반지름이 원거리·포획 대상 값과 같다', () => {
    expect(ALIEN_SPRITES.spitter.baseRadius).toBe(BALANCE.ranged.spitter.radius);
    expect(EXTRA_SPRITES.acidShot.baseRadius).toBe(BALANCE.ranged.spitter.shotRadius);
    const capture = CHAPTERS.map((c) => c.objective).find((o) => o.kind === 'capture');
    if (capture?.kind === 'capture') expect(ALIEN_SPRITES.warden.baseRadius).toBe(capture.radius);
    for (const [id, spec] of Object.entries(EXTRA_SPRITES)) {
      expect(spec.cell).toBeGreaterThanOrEqual(spec.baseRadius * 2);
      expect(EXTRA_PALETTES[id as keyof typeof EXTRA_PALETTES].length).toBeGreaterThan(0);
    }
  });

  it('셀이 판정 원을 모두 담는다 (그림이 잘려 판정보다 작아 보이지 않도록)', () => {
    for (const spec of Object.values(ALIEN_SPRITES)) {
      expect(spec.cell).toBeGreaterThanOrEqual(spec.baseRadius * 2);
      expect(spec.frames).toBeGreaterThanOrEqual(1);
      expect(spec.cyclesPerSecond).toBeGreaterThan(0);
    }
    expect(AGENT_SPRITE.cell).toBeGreaterThanOrEqual(AGENT_SPRITE.baseRadius * AGENT_SPRITE.scale * 2);
  });

  it('모든 적·강화에 테마 표시명이 있다 (내부 ID 유지)', () => {
    for (const k of ['chaser', 'runner', 'brute', 'boss'] as const) expect(ENEMY_NAMES[k].length).toBeGreaterThan(0);
    for (const id of ['projectile', 'orbit', 'pulse', 'speed', 'maxHp', 'might'] as const) {
      expect(UPGRADE_NAMES[id].length).toBeGreaterThan(0);
    }
  });

  it('분대: 병과 5종·무기 단계 3개·계급 8단계에 표시 데이터가 모두 있다', () => {
    const classes = ['rookie', 'assault', 'heavy', 'sniper', 'support'] as const;
    for (const c of classes) {
      expect(CLASS_NAMES[c].length).toBeGreaterThan(0);
      expect(CLASS_COLORS[c].main).toMatch(/^#[0-9a-f]{6}$/);
      expect(CLASS_WEAPON_KIND[c]).toBeDefined();
    }
    for (const t of ['conventional', 'laser', 'pulse'] as const) {
      expect(TIER_PALETTES[t].length).toBe(4);
      expect(TIER_FX[t].round).toBeDefined();
    }
    for (let r = 0; r <= 7; r++) expect(RANK_NAMES[r as 0].length).toBeGreaterThan(0);
    // 시작 무기 표시명과 3단계 이름 (분대 설계 5.2절)
    expect(NAMES.projectile).toBe('재래식 소총');
    expect(weaponName('rookie', 'pulse')).toBe('펄스 돌격소총');
  });
});

