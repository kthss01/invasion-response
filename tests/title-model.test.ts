// 타이틀 화면의 순수 함수 검사: 메뉴 구성(저장 유무), 설정 변경.
import { describe, expect, it } from 'vitest';
import { newCampaign } from '../src/meta';
import { DEFAULT_SETTINGS, patchSettings, titleMenu } from '../src/presentation/title/model';
import { campaignSetupView, setupChoice } from '../src/presentation/title/setup';
import { createMockTitle } from '../src/presentation/title/preview';

describe('타이틀 메뉴', () => {
  it('저장이 있으면 이어하기가 맨 위·기본이고, 없으면 이어하기가 없다', () => {
    expect(titleMenu(createMockTitle(true)).map((m) => m.id)).toEqual(['continue', 'new', 'sandbox', 'settings', 'credits']);
    expect(titleMenu(createMockTitle(true))[0].primary).toBe(true);
    const fresh = titleMenu(createMockTitle(false));
    expect(fresh.map((m) => m.id)).toEqual(['new', 'sandbox', 'settings', 'credits']);
    // 테스트 모드는 캠페인 메뉴와 구분 표시되고 "반영되지 않음"을 알린다 (결정 40)
    const sb = fresh.find((m) => m.id === 'sandbox')!;
    expect(sb.separate).toBe(true);
    expect(sb.desc).toContain('결과는 캠페인에 반영되지 않음');
    expect(fresh[0].primary).toBe(true);
  });

  it('설정 변경은 새 객체를 만들고 음량을 0~100 으로 자른다', () => {
    const s = patchSettings(DEFAULT_SETTINGS, { masterVolume: 140, sfxVolume: -3 });
    expect(s.masterVolume).toBe(100);
    expect(s.sfxVolume).toBe(0);
    expect(DEFAULT_SETTINGS.masterVolume).toBe(80);
  });
});

describe('새 캠페인 시작 설정 (결정 49)', () => {
  it('권역 5·난이도 2, 기본은 기존 본부(동아시아)·보통', () => {
    const v = campaignSetupView();
    expect(v.areas).toHaveLength(5);
    expect(v.difficulties.map((d) => d.id)).toEqual(['normal', 'hard']);
    expect(setupChoice(v, v.defaultArea, v.defaultDifficulty)).toEqual({ areaId: 'area_apac', hqRegion: 'asia-east', difficulty: 'normal' });
  });

  it('권역마다 본부 지역은 그 권역 안, 고른 값이 newCampaign 옵션으로 이어진다', () => {
    const v = campaignSetupView();
    for (const a of v.areas) expect(v.regions.find((r) => r.id === a.hqRegionId)?.area).toBe(a.id);
    const choice = setupChoice(v, 'area_na', 'hard');
    const c = newCampaign(3, { hqRegion: choice.hqRegion, difficulty: choice.difficulty });
    expect(c.strategy.hqRegion).toBe('na-east');
    expect(c.strategy.difficulty).toBe('hard');
  });
});
