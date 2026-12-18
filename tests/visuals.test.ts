import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { ENEMY_NAMES, UPGRADE_NAMES } from '../src/content/content';
import { CHAPTERS } from '../src/content/chapters';
import { AGENT_SPRITE, ALIEN_SPRITES, DRONE_SPRITE, EXTRA_PALETTES, EXTRA_SPRITES, ROUND_SPRITE } from '../src/content/visuals';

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
});
