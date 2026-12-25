// 전략층 시간 진행과 다른 메타 규칙(공중전·작전)에 잇는 고리 (04 3.3~3.6). 결정적이다.
// - 하루 진행(advanceStrategyDay): 시한 지난 납치·테러·협약 특수 임무·착륙지 = 미대응 → 위성 제작·궤도 진입
//   → (달이 바뀌면) 월간 보고 → 오늘 일정의 납치·테러·협약 특수 임무 → 협약 요청.
// - 비행체 접촉: 지역·탐지·목적(정찰·착륙·위성 사냥) 지정(placeContact), 사라짐(contactExpired: 착륙 목적이면 착륙지 작전),
//   공중전 결과(contactResult).
// - 작전: 납치 묶음 중 하나를 고르면 나머지는 미대응(ignoreAbductionGroup), 결과에 따른 공포(missionResultPanic).
import { SATELLITE, STRATEGY_EVENTS, STRATEGY_REGIONS } from '../../content/strategy';
import { DAYS_PER_MONTH } from '../../content/ufos';
import { Rng } from '../../core/rng';
import type { MissionOffer, MissionReport } from '../../squad/contract';
import { nowHour } from '../clock';
import { mixSeed } from '../random';
import type { CampaignState, UfoContactState } from '../types';
import { applyPanic } from './panic';
import { createAbductionGroup, createCouncilMission, createLandedMission, createTerrorMission, strategySchedule } from './offers';
import { runMonthlyReport } from './report';
import { advanceRequests, grantStaff } from './requests';
import { advanceResourceMissions } from './resources';
import { advanceRescueMissions } from './rescues';
import { advanceSatellites, destroySatellite } from './satellites';
import { areaOf, currentMonth, isCovered, isDetected, syncThreat } from './state';
import type { StrategyEvent } from './types';

const CONTACT_REGION_SALT = 0x2e610;

type StrategyOrigin = 'abduction' | 'terror' | 'council' | 'landed';
type StrategyOffer = MissionOffer & { origin: StrategyOrigin; regionId: string };

/** 시한이 지나면 공포가 오르는(전략층이 처리하는) 미션인가. 추락지와 잔해 지대는 무시해도 공포가 오르지 않는다(04 3.3) */
export function isStrategyOffer(m: MissionOffer): m is StrategyOffer {
  return (m.origin === 'abduction' || m.origin === 'terror' || m.origin === 'council' || m.origin === 'landed') && typeof m.regionId === 'string';
}

/** 미대응 처리 (시한 초과): 납치 = 지역 +2·권역 +1·방치, 테러 = 지역 이탈·권역 +2, 협약 특수 임무 +2, 착륙지 = 미요격과 같다 */
function ignoreOffer(c: CampaignState, m: StrategyOffer, events: StrategyEvent[], answeredArea = false, uncounted = false): void {
  const e: Extract<StrategyEvent, { kind: 'missionIgnored' }> = { kind: 'missionIgnored', missionId: m.id, origin: m.origin, regionId: m.regionId };
  events.push(e);
  if (m.origin === 'abduction') e.panic = applyPanic(c, { kind: 'abductionIgnored', regionId: m.regionId, answeredArea, uncounted }, events);
  else if (m.origin === 'terror') e.panic = applyPanic(c, { kind: 'terrorLost', regionId: m.regionId }, events);
  else if (m.origin === 'council') e.panic = applyPanic(c, { kind: 'councilIgnored', regionId: m.regionId }, events);
  else e.panic = applyPanic(c, { kind: 'landedLost', regionId: m.regionId }, events);
}

/**
 * 시한이 지난 미션을 지운다 (복사본에만, 지금 시각 nowHour 기준). 납치·테러·협약 특수 임무·착륙지는 미대응 처리(공포)를 하고,
 * 추락지·잔해 지대처럼 공포가 걸리지 않은 미션은 조용히 지운다. 하루 진행과 시간 진행(passHours) 모두 부른다.
 */
export function expireOffers(c: CampaignState): StrategyEvent[] {
  const events: StrategyEvent[] = [];
  const now = nowHour(c);
  const expired = c.missions.filter((m) => m.expiresAtHour !== undefined && m.expiresAtHour <= now);
  if (expired.length === 0) return events;
  c.missions = c.missions.filter((m) => !expired.includes(m));
  // 납치는 묶음 단위로 센다: 묶음의 마지막 미대응(남은 같은 묶음 미션이 없을 때)만 1건, 나머지는 공포만
  const counted = new Set<MissionOffer>();
  for (let i = expired.length - 1; i >= 0; i--) {
    const m = expired[i];
    if (m.origin !== 'abduction' || !m.groupId) counted.add(m);
    else if (!c.missions.some((x) => x.groupId === m.groupId) && ![...counted].some((x) => x.groupId === m.groupId)) counted.add(m);
  }
  for (const m of expired) if (isStrategyOffer(m)) ignoreOffer(c, m, events, false, !counted.has(m));
  return events;
}

/**
 * 하루 진행 (복사본에만, c.day 는 이미 오늘). 공중전 하루 진행(advanceAirDay) 다음에 부른다.
 * 패배한 캠페인은 새 사건을 만들지 않는다.
 */
export function advanceStrategyDay(c: CampaignState): StrategyEvent[] {
  const events: StrategyEvent[] = [];
  // 1) 시한 지난 납치·테러·협약 특수 임무·착륙지
  events.push(...expireOffers(c));
  // 2) 위성
  advanceSatellites(c, events);
  // 3) 월간 보고 (30일 24시 = 다음 달 0시)
  if (c.day > 0 && c.day % DAYS_PER_MONTH === 0) runMonthlyReport(c, c.day / DAYS_PER_MONTH, events);
  // 4) 오늘의 납치·테러
  if (!c.strategy.lost) {
    const month = currentMonth(c);
    const plan = strategySchedule(c.seed, month, c.storyProgress >= 6);
    if (plan.abductionDays.includes(c.day)) {
      const group = createAbductionGroup(c);
      if (group.length > 0) {
        c.missions.push(...group);
        events.push({ kind: 'abduction', groupId: group[0].groupId!, missionIds: group.map((m) => m.id) });
      }
    }
    if (plan.terrorDay === c.day) {
      const terror = createTerrorMission(c);
      if (terror) {
        c.missions.push(terror);
        events.push({ kind: 'terror', missionId: terror.id, regionId: terror.regionId! });
      }
    }
    for (const d of plan.councilDays) {
      if (d !== c.day) continue;
      const council = createCouncilMission(c);
      if (council) {
        c.missions.push(council);
        events.push({ kind: 'council', missionId: council.id, regionId: council.regionId! });
      }
    }
  }
  // 5) 자원 미션 (결정 51: 한 번에 하나, 주기 제한, 방치해도 공포 없음)
  advanceResourceMissions(c, events);
  // 5b) 구조 요청 (결정 50: 한 번에 하나, 대원이 모자라면 늘 하나)
  advanceRescueMissions(c, events);
  // 6) 협약 요청 (기한 정리는 패배 뒤에도 한다)
  advanceRequests(c, events);
  syncThreat(c);
  return events;
}

// ─── 비행체 접촉 ───────────────────────────────────────────

function hashText(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * 새 접촉의 지역·탐지·목적을 정한다 (복사본에만). 무작위는 시드와 접촉 ID 로만 만든다(rngCounter 를 쓰지 않는다).
 * - 지역: 절반은 탐지 지역(위성·본부 권역)에서, 절반은 전 지역에서 고른다 [잠정: 위성이 적은 초반에도 공중전이 나오도록].
 * - 위성 사냥선: 탐지 접촉을 2회 연속 놓쳤고 가동 위성이 3기 이상이면 이번 접촉이 위성 지역을 노리는 사냥선이 된다 (04 3.4).
 */
export function placeContact(c: CampaignState, contact: UfoContactState): void {
  const s = c.strategy;
  const rng = new Rng(mixSeed(mixSeed(c.seed, CONTACT_REGION_SALT), hashText(contact.id)));
  const covered = s.regions.filter(isCovered);
  if (s.missedStreak >= SATELLITE.hunterAfterMissed && covered.length >= SATELLITE.hunterMinSatellites) {
    contact.ufoClass = 'hunter';
    contact.purpose = 'huntSatellite';
    contact.regionId = covered[Math.floor(rng.next() * covered.length)].id;
    contact.detected = true;
    s.missedStreak = 0;
    return;
  }
  const detectable = STRATEGY_REGIONS.filter((r) => isDetected(s, r.id));
  const pool = detectable.length > 0 && rng.next() < 0.5 ? detectable : STRATEGY_REGIONS;
  contact.regionId = pool[Math.floor(rng.next() * pool.length)].id;
  contact.detected = isDetected(s, contact.regionId);
  // 착륙 목적: 요격하지 않으면 사라질 때 착륙지 작전이 생긴다 (04 4.2·4.11) [잠정 비율]
  contact.purpose = contact.ufoClass !== 'hunter' && rng.next() < STRATEGY_EVENTS.landingChance ? 'land' : 'scout';
}

/**
 * 요격 창이 지나 사라진 접촉 (복사본에만): 미탐지 = 월말 +1, 미교전 = 지역 +2·방치, 사냥선 = 위성 파괴,
 * 착륙 목적의 미교전 = 착륙지 작전 (공포는 착륙지를 무시하거나 실패할 때 오른다).
 */
export function contactExpired(c: CampaignState, contact: UfoContactState, events: StrategyEvent[]): void {
  const s = c.strategy;
  const regionId = contact.regionId;
  if (!regionId) return;
  if (contact.detected === false) {
    s.undetected[regionId] = (s.undetected[regionId] ?? 0) + 1;
    return;
  }
  if (contact.purpose === 'huntSatellite') destroySatellite(c, regionId, events);
  if (contact.engaged) return;
  s.missedStreak += 1;
  if (contact.purpose === 'land' && !s.lost) {
    const landed = createLandedMission(c, contact);
    if (landed) {
      c.missions.push(landed);
      events.push({ kind: 'landed', missionId: landed.id, regionId, contactId: contact.id });
      return;
    }
  }
  events.push({ kind: 'contactLost', contactId: contact.id, regionId, panic: applyPanic(c, { kind: 'ufoMissed', regionId }, events) });
}

/** 공중전 결과 (복사본에만): 격추 −1·방치 해제, 이탈·철수·손실 = 비행체 이탈 +1 */
export function contactResult(c: CampaignState, contact: UfoContactState, shotDown: boolean): Record<string, number> {
  c.strategy.missedStreak = 0;
  if (!contact.regionId) return {};
  return applyPanic(c, { kind: shotDown ? 'ufoShotDown' : 'ufoEscaped', regionId: contact.regionId });
}

// ─── 지상 작전 ────────────────────────────────────────────

/** 납치 묶음 중 하나를 골랐다 (복사본에만): 같은 묶음의 나머지는 목록에서 빠지고 미대응 처리된다 */
export function ignoreAbductionGroup(c: CampaignState, chosen: MissionOffer, events: StrategyEvent[]): void {
  if (chosen.origin !== 'abduction' || !chosen.groupId) return;
  const others = c.missions.filter((m) => m.id !== chosen.id && m.groupId === chosen.groupId);
  c.missions = c.missions.filter((m) => !others.includes(m));
  const answered = chosen.regionId ? areaOf(chosen.regionId) : undefined;
  // 묶음 하나에 대응했으니 나머지 미대응은 월말 등급에 세지 않는다 (공포는 오른다)
  for (const m of others) if (isStrategyOffer(m)) ignoreOffer(c, m, events, answered !== undefined && areaOf(m.regionId) === answered, true);
}

/** 작전 결과에 따른 공포 (복사본에만). 스토리 챕터 6(외계 거점 습격) 성공은 전 지역 −2 */
export function missionResultPanic(c: CampaignState, offer: MissionOffer, outcome: MissionReport['outcome'], storyChapter: number | null, events: StrategyEvent[]): void {
  const success = outcome === 'success';
  if (isStrategyOffer(offer)) {
    const { origin, regionId } = offer;
    const e: Extract<StrategyEvent, { kind: 'missionAftermath' }> = { kind: 'missionAftermath', missionId: offer.id, origin, regionId, outcome, panic: {} };
    events.push(e);
    if (origin === 'abduction') e.panic = applyPanic(c, { kind: success ? 'abductionSuccess' : 'abductionFailed', regionId }, events);
    else if (origin === 'terror') e.panic = applyPanic(c, { kind: success ? 'terrorSuccess' : 'terrorLost', regionId }, events);
    else if (origin === 'council') e.panic = applyPanic(c, { kind: success ? 'councilSuccess' : 'councilFailed', regionId }, events);
    else e.panic = applyPanic(c, { kind: success ? 'landedCleared' : 'landedLost', regionId }, events);
    if (success && offer.staffReward) grantStaff(c, offer.staffReward, origin === 'council' ? 'council' : 'mission', events);
  } else if (offer.story && success && storyChapter === 6) {
    applyPanic(c, { kind: 'alienBaseCleared' }, events);
  }
}
