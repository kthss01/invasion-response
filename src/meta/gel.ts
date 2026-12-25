// 공생 겔 통이 놓이는 작전 (강화 병사 09 3절) [잠정]. 난수를 쓰지 않고 작전 시드로 정하므로 브리핑과 출격이 같은 답을 낸다.
import { GEL_CANS, GEL_FROM_CHAPTER, GEL_MISSION_CHANCE } from '../content/gel';
import type { MissionOffer } from '../squad/contract';
import type { CampaignState } from './types';

/** 이 작전에 놓일 통 수. 0 이면 없음 */
export function gelCansFor(c: CampaignState, offer: MissionOffer): number {
  if (c.storyProgress + 1 < GEL_FROM_CHAPTER) return 0;
  // 스토리 작전은 난이도를 따로 맞추고, 자원 미션(결정 51)은 이미 재료를 주는 작전이다.
  // 격추한 비행체의 회수(추락지·잔해 지대)는 무엇으로 끝냈든 같은 확률이라 격추 방법이 겔 공급을 바꾸지 않는다
  if (offer.story || offer.origin === 'supply' || offer.origin === 'salvage') return 0;
  // 실내(돌입·기지 방어)는 통로 밖에 놓일 수 있고, 해제·호송은 시간이나 차량에 매여 통을 고를 틈이 없다
  if (offer.kind === 'raid' || offer.kind === 'defend' || offer.kind === 'defuse' || offer.kind === 'escort') return 0;
  const roll = (Math.imul(offer.seed ^ 0x5bd1e995, 0x9e3779b1) >>> 0) / 4294967296;
  return roll < GEL_MISSION_CHANCE ? GEL_CANS.length : 0;
}
