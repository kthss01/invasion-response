// 새 캠페인 시작 설정 (결정 49): 시작 권역(본부 위치)과 난이도. 메타 newCampaign(seed, { hqRegion, difficulty }) 옵션을 화면용으로 묶는다.
// 권역 보너스·난이도 수치는 전략층 콘텐츠(src/content/strategy.ts)에서 읽는다. 모든 명칭·수치는 [잠정]이다.
import { lonLatToMap } from '../command/geo';
import { DEFAULT_HQ_REGION, DEFECTION, PANIC, STRATEGY_AREAS, STRATEGY_REGIONS, findStrategyRegion, type StrategyAreaId, type StrategyDifficulty } from '../../content/strategy';

export interface SetupAreaView {
  id: StrategyAreaId;
  name: string;
  bonusName: string;
  bonusDesc: string;
  /** 이 권역을 고르면 본부가 서는 지역 */
  hqRegionId: string;
  hqRegionName: string;
  /** 권역 안 지역 이름 */
  regionNames: string[];
}

export interface SetupDifficultyView {
  id: StrategyDifficulty;
  label: string;
  desc: string;
}

export interface CampaignSetupView {
  areas: SetupAreaView[];
  /** 작은 지도용 지역 위치 (0~1) */
  regions: { id: string; area: StrategyAreaId; mapX: number; mapY: number }[];
  difficulties: SetupDifficultyView[];
  defaultArea: StrategyAreaId;
  defaultDifficulty: StrategyDifficulty;
}

/** 고른 값 (TitleActions.newCampaign 인자) */
export interface CampaignSetupChoice {
  areaId: StrategyAreaId;
  hqRegion: string;
  difficulty: StrategyDifficulty;
}

/** 권역 본부 지역: 월 지원금이 가장 큰 지역 (같으면 앞의 것) [잠정]. 기본 권역은 기존 기본 본부를 그대로 쓴다 */
function hqOf(area: StrategyAreaId): string {
  const def = findStrategyRegion(DEFAULT_HQ_REGION);
  if (def && def.area === area) return def.id;
  const rs = STRATEGY_REGIONS.filter((r) => r.area === area);
  return rs.reduce((a, b) => (b.funding > a.funding ? b : a), rs[0]).id;
}

export function campaignSetupView(): CampaignSetupView {
  const areas = STRATEGY_AREAS.map((a) => {
    const hq = hqOf(a.id);
    return {
      id: a.id,
      name: a.name,
      bonusName: a.bonusName,
      bonusDesc: a.bonusDesc,
      hqRegionId: hq,
      hqRegionName: findStrategyRegion(hq)?.name ?? hq,
      regionNames: STRATEGY_REGIONS.filter((r) => r.area === a.id).map((r) => r.name),
    };
  });
  return {
    areas,
    regions: STRATEGY_REGIONS.map((r) => ({ id: r.id, area: r.area, ...lonLatToMap(r.lon, r.lat) })),
    difficulties: [
      { id: 'normal', label: '보통', desc: `모든 지역 공포 ${PANIC.start}로 시작 · 한 달 이탈 최대 ${DEFECTION.maxPerMonth}곳` },
      {
        id: 'hard',
        label: '어려움',
        desc: `본부 밖 ${PANIC.hardStartHighRegions}곳 공포 ${PANIC.hardStartHigh}로 시작 · 한 달 이탈 최대 ${DEFECTION.maxPerMonthHard}곳`,
      },
    ],
    defaultArea: findStrategyRegion(DEFAULT_HQ_REGION)?.area ?? areas[0].id,
    defaultDifficulty: 'normal',
  };
}

/** 고른 권역·난이도 → newCampaign 옵션 */
export function setupChoice(view: CampaignSetupView, areaId: StrategyAreaId, difficulty: StrategyDifficulty): CampaignSetupChoice {
  const area = view.areas.find((a) => a.id === areaId) ?? view.areas[0];
  return { areaId: area.id, hqRegion: area.hqRegionId, difficulty };
}
