// 타이틀의 저장 기록 칸에 넣을 그림 자료: 가장 계급이 높은 대원(초상)과 지역 상태(작은 지도).
import { RANK_NAMES } from '../../content/content';
import { STRATEGY_REGIONS } from '../../content/strategy';
import type { CampaignState } from '../../meta/types';
import { lonLatToMap } from '../command/geo';
import type { SaveSummary } from './model';

/** 저장된 캠페인 → 저장 기록 칸의 그림 자료. 대원이 없으면 초상은 뺀다 */
export function savePictures(c: CampaignState): Pick<SaveSummary, 'leader' | 'regions'> {
  const top = c.roster.reduce<CampaignState['roster'][number] | null>((best, s) => (!best || s.rank > best.rank ? s : best), null);
  const byId = new Map(c.strategy.regions.map((r) => [r.id, r]));
  return {
    ...(top ? { leader: { id: top.id, classId: top.classId, rank: top.rank, tier: top.loadout.weaponTier, label: `${RANK_NAMES[top.rank]} ${top.name}` } } : {}),
    regions: STRATEGY_REGIONS.map((d) => ({ ...lonLatToMap(d.lon, d.lat), left: byId.get(d.id)?.left ?? false, panic: byId.get(d.id)?.panic ?? 0 })),
  };
}
