// 자원 미션: 보급품 확보(시료 중심)·잔해 수집(합금 중심) (결정 51). 지상 시뮬레이션은 회수 목표(recover)를 쓴다.
// rngCounter 를 쓰지 않는다(캠페인 시드 + 일련번호로 굴려 다른 사건의 난수를 흔들지 않는다).
import { RESOURCE_MISSION, findStrategyRegion, type ResourceMissionOrigin } from '../../content/strategy';
import { Rng } from '../../core/rng';
import type { MissionOffer } from '../../squad/contract';
import { nowHour } from '../clock';
import { mixSeed } from '../random';
import type { CampaignState } from '../types';
import type { StrategyEvent } from './types';

const RESOURCE_SALT = 0x5e50;

export function isResourceOrigin(origin: MissionOffer['origin']): origin is ResourceMissionOrigin {
  return origin === 'supply' || origin === 'salvage';
}

/** 지금 모자란 쪽: 합금이 시료의 shortageRatio 배보다 적으면 잔해 수집, 아니면 보급품 확보 */
export function resourceMissionKind(c: CampaignState): ResourceMissionOrigin {
  return c.materials.alloy < c.materials.sample * RESOURCE_MISSION.shortageRatio ? 'salvage' : 'supply';
}

/** 자원 미션 하나를 만든다 (복사본에만). 이탈하지 않은 지역이 없으면 null */
export function createResourceMission(c: CampaignState, origin: ResourceMissionOrigin = resourceMissionKind(c)): MissionOffer | null {
  const live = c.strategy.regions.filter((r) => !r.left);
  if (live.length === 0) return null;
  const rng = new Rng(mixSeed(mixSeed(c.seed, RESOURCE_SALT), c.nextMissionSerial));
  const region = live[Math.floor(rng.next() * live.length)];
  const name = findStrategyRegion(region.id)?.name ?? region.id;
  const offer: MissionOffer = {
    id: `${origin}_${c.nextMissionSerial}`,
    kind: 'recover',
    title: `${RESOURCE_MISSION.titles[origin]} — ${name}`,
    region: `${name} · ${RESOURCE_MISSION.sites[origin]}`,
    difficulty: RESOURCE_MISSION.difficulty,
    story: false,
    rewards: { ...RESOURCE_MISSION.rewards[origin] },
    threatOnIgnore: 0,
    seed: Math.floor(rng.next() * 4294967296) >>> 0,
    origin,
    regionId: region.id,
    expiresAtHour: nowHour(c) + RESOURCE_MISSION.deadlineHours,
  };
  c.nextMissionSerial += 1;
  return offer;
}

/**
 * 하루 진행 (복사본에만): 자원 미션이 없고 그날이 되었으면 하나를 만든다. 다음 날짜 = 오늘 + 시한(일) + intervalDays + 0~jitterDays.
 * 끝내거나 놓쳐도 주기는 그대로라 한 달에 약 3회로 묶인다.
 */
export function advanceResourceMissions(c: CampaignState, events: StrategyEvent[]): void {
  if (c.strategy.lost || c.day < c.strategy.nextResourceDay) return;
  if (c.missions.some((m) => isResourceOrigin(m.origin))) return;
  const offer = createResourceMission(c);
  if (!offer) return;
  const jitter = new Rng(mixSeed(mixSeed(c.seed, RESOURCE_SALT + 1), c.day)).next();
  c.strategy.nextResourceDay = c.day + Math.ceil(RESOURCE_MISSION.deadlineHours / 24) + RESOURCE_MISSION.intervalDays + Math.floor(jitter * (RESOURCE_MISSION.jitterDays + 1));
  c.missions.push(offer);
  events.push({ kind: 'resourceMission', missionId: offer.id, origin: offer.origin as ResourceMissionOrigin, regionId: offer.regionId! });
}
