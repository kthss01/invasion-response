// 적 외형 개정 2 (결정 32): 계통 스킨 선택, 표시명, 첫 조우 드러내기 추적
import { describe, expect, it } from 'vitest';
import { ALIEN_SKIN_NAMES, ENEMY_NAMES, FIRST_SIGHT, alienDisplayName } from '../src/content/content';
import { ALIEN_PALETTES, ALIEN_SKIN_PALETTES, ALIEN_SKIN_SPRITES, ALIEN_SPRITES, CROWD_KINDS, crowdFamilyForChapter, skinForEnemy } from '../src/content/visuals';
import { SKIN_DRAW } from '../src/presentation/alienShapes';
import { FirstSightTracker, sightKey } from '../src/presentation/firstSight';

describe('계통 스킨 (03 3.4 안 A)', () => {
  it('챕터 → 군중 계통: 1~3 선발대, 4 감염, 5 기계, 6~7 혼성', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(crowdFamilyForChapter)).toEqual([
      'vanguard', 'vanguard', 'vanguard', 'infested', 'machine', 'mixed', 'mixed',
    ]);
  });

  it('혼성은 id 해시로 세 계통을 고르고, 같은 개체는 늘 같은 계통', () => {
    const counts: Record<string, number> = {};
    for (let id = 1; id <= 3000; id++) {
      const s = skinForEnemy('mixed', id);
      expect(skinForEnemy('mixed', id)).toBe(s);
      counts[s] = (counts[s] ?? 0) + 1;
    }
    for (const s of ['vanguard', 'infested', 'machine']) expect(counts[s]).toBeGreaterThan(800);
    expect(skinForEnemy('infested', 7)).toBe('infested');
  });

  it('선발대 팔레트는 대원 파랑·시료 청록·후송 초록·목표 금색을 쓰지 않는다 (2.11 색 예약)', () => {
    const reserved = ['#5aa8ff', '#3ff0d2', '#6cf08a', '#ffd166'];
    for (const k of ['chaser', 'runner', 'brute', 'spitter', 'boss'] as const) {
      for (const c of reserved) expect(ALIEN_PALETTES[k]).not.toContain(c);
    }
    expect(ALIEN_SPRITES.spitter.alert).toBe(true);
    expect(ALIEN_SPRITES.boss.alert).toBe(true);
    expect(ALIEN_SPRITES.runner.hover).toBeDefined();
  });

  it('감염·기계 군중 스킨 6종은 사양·팔레트·그림 함수가 모두 있고 색 예약을 지킨다 (2차)', () => {
    const reserved = ['#5aa8ff', '#3ff0d2', '#6cf08a', '#ffd166'];
    for (const skin of ['infested', 'machine'] as const) {
      for (const k of CROWD_KINDS) {
        expect(ALIEN_SKIN_SPRITES[skin]?.[k]).toBeDefined();
        const pal = ALIEN_SKIN_PALETTES[skin]?.[k] ?? [];
        expect(pal.length).toBeGreaterThan(2);
        for (const c of reserved) expect(pal).not.toContain(c);
        expect(typeof SKIN_DRAW[`${k}@${skin}`]).toBe('function');
      }
    }
  });

  it('표시명: 선발대 기본과 계통별 군중 이름', () => {
    expect(ENEMY_NAMES).toEqual({ chaser: '잿빛 척후체', runner: '추진 척후체', brute: '갑주 돌격체', boss: '선봉 돌파체' });
    expect(alienDisplayName('spitter')).toBe('잿빛 사수');
    expect(alienDisplayName('chaser', 'infested')).toBe('번식 유충');
    expect(alienDisplayName('brute', 'machine')).toBe('소형 보행기');
    expect(ALIEN_SKIN_NAMES.vanguard.runner).toBe(ENEMY_NAMES.runner);
  });
});

describe('첫 조우 드러내기 (03 4.2)', () => {
  it('처음 본 외형만 한 번, 같은 프레임 무리의 중심으로 무전을 낸다', () => {
    const t = new FirstSightTracker();
    const run = {};
    t.begin(run);
    t.see('chaser', 0, 0, 12);
    t.see('chaser', 100, 0, 12);
    t.see('warden', 50, 50, 24); // 무전 문구가 없는 외형은 조용히 기록만
    t.flush(1);
    const s = t.take();
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ key: 'chaser', name: '잿빛 척후체', radio: FIRST_SIGHT.chaser.radio, x: 50, y: 0 });
    t.see('chaser', 0, 0, 12);
    t.flush(2);
    expect(t.take()).toEqual([]);
    // 새 런이면 다시
    t.begin({});
    t.see('chaser', 0, 0, 12);
    t.flush(3);
    expect(t.take()).toHaveLength(1);
  });

  it('캠페인에서 이미 조우한 키는 띄우지 않고, 계통 군중은 계통 키로 묶는다', () => {
    const t = new FirstSightTracker();
    t.setKnown(['chaser']);
    t.begin({});
    t.see('chaser', 0, 0, 12);
    t.see(sightKey('runner', 'infested'), 10, 10, 10);
    t.see(sightKey('brute', 'infested'), 20, 10, 18);
    t.flush(0);
    const s = t.take();
    expect(s.map((x) => x.key)).toEqual(['@infested']);
    expect(s[0].name).toBe('번식 유충');
    expect(sightKey('spitter', 'vanguard')).toBe('spitter');
  });
});
