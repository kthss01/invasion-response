// 능력 아이콘(07 문서 9.1) 단위 테스트: 모든 능력 아이콘 ID 에 도안이 있고, 12×12 격자에 외곽선이 둘러진다.
import { describe, expect, it } from 'vitest';
import { ABILITIES } from '../src/content/classes';
import { ICON_SIZE, iconPixels, knownIcon } from '../src/presentation/hud/abilityIcons';

describe('능력 아이콘', () => {
  it('classes.ts 의 모든 아이콘 ID 를 그릴 수 있다', () => {
    const missing = [...new Set(ABILITIES.map((a) => a.icon))].filter((id) => !knownIcon(id));
    expect(missing).toEqual([]);
  });
  it('12×12 격자이고, 테두리 칸 바깥으로 새지 않으며 검은 외곽선이 있다', () => {
    for (const a of ABILITIES) {
      const px = iconPixels(a.icon)!;
      expect(px).toHaveLength(ICON_SIZE);
      for (const row of px) expect(row).toHaveLength(ICON_SIZE);
      expect(px.flat().filter((c) => c === '#000000').length).toBeGreaterThan(8);
      expect(px.flat().filter((c) => c && c !== '#000000').length).toBeGreaterThan(10);
    }
  });
  it('보조 표식이 붙은 아이콘은 기본 도안과 다르다 (rocket vs rocket-2)', () => {
    expect(JSON.stringify(iconPixels('rocket'))).not.toBe(JSON.stringify(iconPixels('rocket-2')));
  });
  it('모르는 ID 는 null', () => {
    expect(iconPixels('no-such-icon')).toBeNull();
  });
});
