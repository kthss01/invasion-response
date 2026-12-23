// 작전실·지구본 브리핑 그림 중심 개편: 예상되는 적(모르는 적은 가림), 보상 재료, 현지 시각, 그림 구도
import { describe, expect, it } from 'vitest';
import { CHAPTERS } from '../src/content/chapters';
import { newCampaign } from '../src/meta/campaign';
import { listMissions } from '../src/meta/missions';
import type { CampaignState } from '../src/meta/types';
import { localHourOf, missionCandidates, missionIntel, missionRewards, missionThreats, sceneTime, unknownEnemyFilter } from '../src/presentation/base/missionIntel';
import { missionLook } from '../src/presentation/sandbox/cardLook';
import { storyOffer } from '../src/simulation/launch';
import type { Enemy } from '../src/simulation/state';
import type { MissionOffer } from '../src/squad/contract';

const general = (kind: MissionOffer['kind'], extra: Partial<MissionOffer> = {}): MissionOffer => ({ id: `g-${kind}`, kind, title: '시험', region: '북미 동부 · 시험장', difficulty: 1, story: false, rewards: { alloy: 4 }, threatOnIgnore: 2, seed: 7, ...extra });

function campaign(mut: (c: CampaignState) => void = () => undefined): CampaignState {
  const c = newCampaign(20261224);
  mut(c);
  return c;
}

describe('작전 정보: 예상되는 적', () => {
  it('챕터 1은 군중 셋과 선봉 돌파체, 챕터 4는 감염 계통 군중과 번식 모체', () => {
    const ch1 = missionCandidates(storyOffer(CHAPTERS[0], 1), 'vanguard').map((x) => x.look);
    expect(ch1).toEqual(['chaser', 'runner', 'brute', 'boss']);
    const ch4 = missionCandidates(storyOffer(CHAPTERS[3], 1), 'infested').map((x) => x.look);
    expect(ch4).toContain('chaser@infested');
    expect(ch4).toContain('brood_mother');
    expect(ch4).not.toContain('chaser');
  });

  it('새 캠페인에서는 모두 미확인: 이름도 외형도 넘기지 않는다', () => {
    const c = campaign();
    for (const m of listMissions(c)) for (const t of missionThreats(c, m)) expect(t).toEqual({ look: null, name: null, boss: t.boss });
  });

  it('조우한 군중은 이름과 그림이 나오고, 특수 적은 연구·창고로 안다', () => {
    const c = campaign((x) => (x.encountered = ['chaser', 'boss']));
    const ch1 = missionThreats(c, storyOffer(CHAPTERS[0], 1));
    expect(ch1.find((t) => t.look === 'chaser')?.name).toBe('잿빛 척후체');
    expect(ch1.find((t) => t.boss)?.look).toBe('boss');
    expect(ch1.filter((t) => t.look === null)).toHaveLength(2); // 추진 척후체·갑주 돌격체
    const ch5 = storyOffer(CHAPTERS[4], 1);
    expect(missionThreats(c, ch5).some((t) => t.look === 'trooper')).toBe(false);
    const studied = campaign((x) => x.research.done.push('autopsy:trooper'));
    expect(missionThreats(studied, ch5).find((t) => t.look === 'trooper')?.name).toBe('강습체');
  });

  it('그림에서는 모르는 적을 빼고, 구조물·아는 적은 남긴다', () => {
    const c = campaign((x) => (x.encountered = ['chaser']));
    const hide = unknownEnemyFilter(c, storyOffer(CHAPTERS[0], 1));
    const e = (o: Partial<Enemy>): Enemy => ({ id: 1, kind: 'chaser', ranged: null, elite: null, ...o }) as Enemy;
    expect(hide(e({}))).toBe(false);
    expect(hide(e({ kind: 'runner' }))).toBe(true);
    expect(hide(e({ kind: 'boss' }))).toBe(true);
    expect(hide(e({ role: 'outpost_spire', fixed: true }))).toBe(false);
  });
});

describe('작전 정보: 보상·현지 시각·고르지 않으면', () => {
  it('스토리 보장 노획물까지 보이고, 모르는 적의 유해는 가린다', () => {
    const c = campaign();
    const ch1 = listMissions(c).find((m) => m.chapterId === CHAPTERS[0].id)!;
    const r = missionRewards(c, ch1);
    expect(r.find((x) => x.key === 'specimen:chaser')).toMatchObject({ masked: true, name: '미확인 표본' });
    expect(r.some((x) => x.key.startsWith('artifact:') && !x.masked)).toBe(true);
    const known = campaign((x) => (x.encountered = ['chaser']));
    expect(missionRewards(known, ch1).find((x) => x.key === 'specimen:chaser')).toMatchObject({ masked: false, name: '잿빛 척후체 유해' });
  });

  it('현지 시각은 지역 경도를 따르고, 시간대 빛을 고른다', () => {
    const c = campaign((x) => {
      x.day = 0;
      x.hour = 12;
    });
    expect(localHourOf(c, general('recover', { regionId: 'eu-west' }))).toBeCloseTo(12 + 2 / 15, 5);
    expect(localHourOf(c, general('recover', { regionId: 'na-west' }))).toBeCloseTo(12 - 114 / 15, 5);
    expect([sceneTime(6, false), sceneTime(12, false), sceneTime(18, false), sceneTime(23, false), sceneTime(12, true)]).toEqual(['dawn', 'day', 'dusk', 'night', 'interior']);
    expect(missionIntel(c, general('raid')).time).toBe('interior');
  });

  it('고르지 않으면: 공포·시한·납치 묶음, 스토리는 사라지지 않음', () => {
    const c = campaign();
    const lines = missionIntel(c, general('capture', { groupId: 'abd-1', expiresAtHour: c.day * 24 + c.hour + 30 })).ignore;
    expect(lines.join(' ')).toMatch(/납치 묶음/);
    expect(lines.join(' ')).toMatch(/북미 동부 공포 \+2/);
    expect(lines.join(' ')).toMatch(/30시간 안에/);
    expect(missionIntel(c, storyOffer(CHAPTERS[0], 1)).ignore[0]).toMatch(/사라지지 않는다/);
  });
});

describe('작전 그림 구도', () => {
  it('목표 물체를 가운데에, 늦게 나오는 대상은 그 시각으로 건너뛰고, 모르면 분대만', () => {
    expect(missionLook('defuse', 'night', null)).toMatchObject({ focus: 'objective', time: 'night' });
    expect(missionLook('capture', 'day', 60)).toMatchObject({ focus: 'elite', startSec: 59 });
    expect(missionLook('eliminate', 'dusk', 300)).toMatchObject({ focus: 'boss', startSec: 299 });
    const hidden = missionLook('eliminate', 'dusk', null);
    expect(hidden.focus).toBe('squad');
    expect(hidden.startSec).toBeUndefined();
  });
});
