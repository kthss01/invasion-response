// 능력 아이콘(07 문서 9.1) 단위 테스트: 모든 능력 아이콘 ID 에 도안이 있고, 12×12 격자에 외곽선이 둘러진다.
import { describe, expect, it } from 'vitest';
import { ABILITIES } from '../src/content/classes';
import { COMBO_IDS, TACTIC_IDS } from '../src/content/survivorShift';
import { ICON_SIZE, iconPixels, knownIcon } from '../src/presentation/hud/abilityIcons';
import { comboIconId, TACTIC_ART } from '../src/presentation/shift/tacticArt';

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
  it('의무병 강화 계열 새 도안 4종은 서로, 그리고 빌려 쓰던 아이콘과 다르다 (결정 45)', () => {
    const ids = ['command-aura', 'stim', 'target-share', 'morale', 'crosshair', 'burst', 'mark', 'spearhead'];
    const pics = new Set(ids.map((id) => JSON.stringify(iconPixels(id))));
    expect(pics.size).toBe(ids.length);
    const icons = Object.fromEntries(ABILITIES.map((a) => [a.id, a.icon]));
    expect([icons.support_field_command, icons.support_combat_stim, icons.support_target_share, icons.support_morale]).toEqual(['command-aura', 'stim', 'target-share', 'morale']);
  });
  it('지원 화기 11, 강화 8, 진화 11의 그림이 모두 있고 서로 다르다. 진화는 원래 그림에 금색 꺾쇠를 두른다 (19 문서 5.1절)', () => {
    const ids = [...TACTIC_IDS.map((id) => TACTIC_ART[id].icon), ...COMBO_IDS.map(comboIconId)];
    expect(ids.filter((id) => !knownIcon(id))).toEqual([]);
    expect(new Set(ids.map((id) => JSON.stringify(iconPixels(id)))).size).toBe(TACTIC_IDS.length + COMBO_IDS.length);
    const gold = (id: string): number => iconPixels(id)!.flat().filter((c) => c === '#ffd75e').length;
    for (const id of COMBO_IDS) expect(gold(comboIconId(id)), id).toBeGreaterThanOrEqual(12);
    for (const id of TACTIC_IDS) expect(gold(TACTIC_ART[id].icon), id).toBe(0);
  });
  it('모르는 ID 는 null', () => {
    expect(iconPixels('no-such-icon')).toBeNull();
  });
});
