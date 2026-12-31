// 능력 아이콘(07 문서 9.1) 단위 테스트: 모든 능력 아이콘 ID 에 도안이 있고, 12×12 격자에 외곽선이 둘러진다.
import { describe, expect, it } from 'vitest';
import { ABILITIES, COMBAT_CLASSES } from '../src/content/classes';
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
  it('한 병과 안의 능력 아이콘은 모두 서로 다른 그림이다 (19 문서 2.3)', () => {
    for (const cls of COMBAT_CLASSES) {
      const ids = ABILITIES.filter((a) => a.classId === cls).map((a) => a.icon);
      expect(new Set(ids).size, cls).toBe(ids.length);
      expect(new Set(ids.map((id) => JSON.stringify(iconPixels(id)))).size, cls).toBe(ids.length);
    }
  });
  it('헷갈리기 쉬운 계열은 색만이 아니라 모양으로 갈린다 (유탄, 유도탄, 드론, 포탑)', () => {
    const families = [
      ['rifle-grenade', 'finishing-grenade', 'flash-shell', 'cluster-shell', 'grenade-volley', 'thermobaric'],
      ['rocket', 'rocket-2', 'barrage', 'guided', 'triple-guided', 'top-attack', 'swarm'],
      ['medic', 'attack-drone', 'drone-dive', 'drone-emp', 'twin-drone', 'drone-overdrive', 'drone-wing'],
      ['turret', 'shoulder-gun', 'twin-turret', 'turret-rocket', 'heavy-turret', 'walking-turret', 'self-destruct'],
    ];
    // 칠한 칸의 자리만 본다 (색을 지운 실루엣)
    const shape = (id: string): string => iconPixels(id)!.map((row) => row.map((c) => (c && c !== '#000000' ? '1' : '0')).join('')).join('');
    const differ = (a: string, b: string): number => [...a].filter((ch, i) => ch !== b[i]).length;
    for (const ids of families) {
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) expect(differ(shape(ids[i]), shape(ids[j])), `${ids[i]} / ${ids[j]}`).toBeGreaterThanOrEqual(8);
    }
  });
  it('분대 명령과 전술 카드가 쓰는 아이콘도 그릴 수 있다', () => {
    for (const id of ['sprint', 'burst', 'crosshair', 'heart', 'shield', 'brain', 'cover-fire', 'rocket', 'barricade', 'drone', 'swift', 'counter']) expect(iconPixels(id), id).not.toBeNull();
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
