// 구조 요청 미션 생성 (결정 50). 자원 미션(resources.ts)처럼 rngCounter 를 쓰지 않는다(시드 + 일련번호).
import { RESCUE_MISSION, RESCUE_SUPPORT } from '../../content/rescue';
import { findStrategyRegion } from '../../content/strategy';
import { Rng } from '../../core/rng';
import type { MissionOffer } from '../../squad/contract';
import { nowHour } from '../clock';
import { canDeploy } from '../enhance';
import { mixSeed, pick } from '../random';
import type { CampaignState } from '../types';
import type { StrategyEvent } from './types';

const RESCUE_SALT = 0x5e5c;

/** 지금 출격할 수 있는 대원 수. 슈트를 잃은 기갑병은 다치지 않았어도 나갈 수 없다 */
export function readySoldiers(c: CampaignState): number {
  return c.roster.filter(canDeploy).length;
}

/** 구조 요청 하나를 만든다 (복사본에만). 이탈하지 않은 지역이 없으면 null */
export function createRescueMission(c: CampaignState): MissionOffer | null {
  const live = c.strategy.regions.filter((r) => !r.left);
  if (live.length === 0) return null;
  const rng = new Rng(mixSeed(mixSeed(c.seed, RESCUE_SALT), c.nextMissionSerial));
  const region = pick(rng, live);
  const name = findStrategyRegion(region.id)?.name ?? region.id;
  const offer: MissionOffer = {
    id: `rescue_${c.nextMissionSerial}`,
    kind: 'rescue',
    title: `${RESCUE_MISSION.title} — ${name}`,
    region: `${name} · ${pick(rng, RESCUE_MISSION.sites)}`,
    difficulty: RESCUE_MISSION.difficulty,
    story: false,
    rewards: { ...RESCUE_MISSION.rewards },
    threatOnIgnore: 0,
    seed: Math.floor(rng.next() * 4294967296) >>> 0,
    origin: 'rescue',
    regionId: region.id,
    expiresAtHour: nowHour(c) + RESCUE_MISSION.deadlineHours,
  };
  c.nextMissionSerial += 1;
  return offer;
}

function addRescueMission(c: CampaignState, events: StrategyEvent[], urgent: boolean): boolean {
  const offer = createRescueMission(c);
  if (!offer) return false;
  c.missions.push(offer);
  events.push({ kind: 'rescueMission', missionId: offer.id, regionId: offer.regionId!, urgent });
  return true;
}

const hasRescue = (c: CampaignState): boolean => c.missions.some((m) => m.origin === 'rescue');

/** 하루 진행 (복사본에만): 구조 요청이 없고 그날이 되었으면 하나를 만든다. 대원이 모자라면 날짜와 상관없이 만든다 */
export function advanceRescueMissions(c: CampaignState, events: StrategyEvent[]): void {
  ensureRescueMission(c, events);
  if (c.strategy.lost || c.day < c.rescue.nextMissionDay || hasRescue(c)) return;
  if (!addRescueMission(c, events, false)) return;
  const jitter = new Rng(mixSeed(mixSeed(c.seed, RESCUE_SALT + 1), c.day)).next();
  c.rescue.nextMissionDay = c.day + Math.ceil(RESCUE_MISSION.deadlineHours / 24) + RESCUE_MISSION.intervalDays + Math.floor(jitter * (RESCUE_MISSION.jitterDays + 1));
}

/** 막힘 방지 (복사본에만): 출격 가능한 대원이 모자라면 구조 요청이 늘 하나 있게 한다 */
export function ensureRescueMission(c: CampaignState, events: StrategyEvent[]): void {
  if (c.strategy.lost || hasRescue(c) || readySoldiers(c) >= RESCUE_SUPPORT.guaranteeBelow) return;
  addRescueMission(c, events, true);
}
