// 요격기·비행체 접촉·공중전 결과 (전략층 설계 04 4.2~4.11, 5.3). 결정적이며 무작위는 시드에서만 만든다.
// - 시작 요격기 2기, 접촉은 달마다 시드로 2~4기를 미리 정해 두고 그날이 되면 나타난다(rngCounter 를 쓰지 않는다).
// - 출격: airLaunchFor(접촉, 요격기) → AirLaunch(배치된 파일럿 포함). 결과: applyAirReport(AirReport) → 수리·손실·복무 기록·파일럿 성장·추락지 미션.
// - 추락지 미션은 접촉 하나에 한 번만 생긴다: 격추 보고를 반영하면 접촉이 사라져 같은 보고를 다시 반영하면 unknown_contact 로 거절된다.
// - 시간: 하루마다 요격기 수리, 접촉 만료(놓치면 그 지역 공포 +2), 새 접촉(지역·탐지는 전략층 placeContact), 추락지 미션 만료
//   (advanceAirDay, src/meta/base.ts 가 부른다). 공포는 전략층(src/meta/strategy)이 정하고 위협도는 그 호환 값이다.
import { HULLS, airRepairAfter } from '../content/aircraft';
import {
  AIR_REPAIR_FOUNDRY_MUL,
  ALIEN_STAGE_MAX,
  CALLSIGNS,
  CRASH_SITES,
  DAYS_PER_MONTH,
  STARTING_INTERCEPTORS,
  UFO_CONTACTS,
  UFO_FIRST_STAGE,
  UFO_NAMES,
} from '../content/ufos';
import { Rng } from '../core/rng';
import type { AirLaunch, AirReport, InterceptorRecord, MissionOffer, ResourceBag, UfoClass } from '../squad/contract';
import { foundryEffectOn } from './foundry';
import { mixSeed, nextRng, randInt } from './random';
import { contactExpired, contactResult, ensureFirstScout, placeContact, strategyAlienStage, syncThreat } from './strategy';
import { nowHour } from './clock';
import { advancePilotDay, applyPilotReport, canLaunch, pilotOf, type PilotDebrief } from './pilots';
import type { StrategyEvent } from './strategy';
import type { CampaignState, InterceptorLoss, MetaResult, UfoContactState } from './types';

const INTERCEPTOR_SALT = 0x51a7e;
const CONTACT_SALT = 0xc0a7;

// ─── 요격기 ─────────────────────────────────────────────

function vary(rng: Rng, base: number, variance: number): number {
  return Math.round(base * (1 + (rng.next() * 2 - 1) * variance));
}

/** 시작 요격기 (캠페인 시드로 편차·호출명을 정한다. 기존 저장 마이그레이션도 같은 결과를 쓴다) */
export function startingInterceptors(seed: number): InterceptorRecord[] {
  const rng = new Rng(mixSeed(seed, INTERCEPTOR_SALT));
  const hull = HULLS[STARTING_INTERCEPTORS.hullType];
  const names = rng.shuffle(CALLSIGNS);
  const out: InterceptorRecord[] = [];
  for (let i = 0; i < STARTING_INTERCEPTORS.count; i++) {
    const hullMax = vary(rng, hull.hullMax, STARTING_INTERCEPTORS.variance);
    out.push({
      id: `icpt_${i + 1}`,
      name: `${names[i % names.length]} ${randInt(rng, 1, 9)}`,
      hullType: hull.id,
      hull: hullMax,
      hullMax,
      speed: vary(rng, hull.speed, STARTING_INTERCEPTORS.variance),
      agility: Math.min(100, vary(rng, hull.agility, STARTING_INTERCEPTORS.variance)),
      weaponPart: STARTING_INTERCEPTORS.weaponPart,
      missilePart: STARTING_INTERCEPTORS.missilePart,
      moduleParts: [],
      kills: 0,
      sorties: 0,
      status: 'ready',
      repairDays: 0,
      escortKills: 0,
      damageTaken: 0,
    });
  }
  return out;
}

/** 출격 가능한 요격기: 정비가 끝났고 배치된 파일럿이 대기 중 (결정 47) */
export function readyInterceptors(c: CampaignState): InterceptorRecord[] {
  return c.interceptors.filter((i) => canLaunch(c, i));
}

// ─── 외계 진척과 접촉 ─────────────────────────────────────

/** 외계 진척 단계 = 경과 개월 + 외계 거점 습격 후 +1 (04 5.3), 0~8. 규칙 본체는 전략층 */
export function alienStage(c: CampaignState): number {
  return strategyAlienStage(c);
}

/** 이 단계에 일반 접촉으로 나올 수 있는 비행체 등급 */
export function ufoClassesAt(stage: number): UfoClass[] {
  return (Object.entries(UFO_FIRST_STAGE) as [UfoClass, number][]).filter(([, s]) => stage >= s).map(([k]) => k);
}

/** 한 달의 접촉 일정 (그 달 안의 날짜와 등급). 시드와 월 번호만으로 정해진다 */
export function contactSchedule(seed: number, month: number, storyBonus = 0): { day: number; ufoClass: UfoClass }[] {
  const rng = new Rng(mixSeed(mixSeed(seed, CONTACT_SALT), month));
  const [lo, hi] = UFO_CONTACTS.perMonth;
  const count = randInt(rng, lo, hi);
  const first = month * DAYS_PER_MONTH + UFO_CONTACTS.firstDayOfMonth;
  const last = (month + 1) * DAYS_PER_MONTH - 1;
  const days = rng.shuffle([...Array(last - first + 1).keys()].map((i) => first + i)).slice(0, count).sort((a, b) => a - b);
  const classes = ufoClassesAt(Math.min(ALIEN_STAGE_MAX, month + storyBonus));
  return days.map((day) => ({ day, ufoClass: classes[Math.floor(rng.next() * classes.length)] }));
}

/** 지금 요격할 수 있는 접촉 (탐지한 것만. 위성 없는 지역의 비행체는 보이지 않는다, 04 3.4 ②) */
export function activeContacts(c: CampaignState): UfoContactState[] {
  return c.contacts.filter((k) => k.endsDay >= c.day && k.detected !== false);
}

// ─── 출격과 결과 ───────────────────────────────────────────

/** 공중전 출격 입력을 만든다. 런 시드를 굴리므로 캠페인이 바뀐다(rngCounter) */
export function airLaunchFor(campaign: CampaignState, contactId: string, interceptorId: string): MetaResult<{ launch: AirLaunch }> {
  const contact = activeContacts(campaign).find((k) => k.id === contactId);
  if (!contact) return { ok: false, error: 'unknown_contact' };
  const icpt = campaign.interceptors.find((i) => i.id === interceptorId);
  if (!icpt) return { ok: false, error: 'unknown_interceptor' };
  if (icpt.status !== 'ready') return { ok: false, error: 'interceptor_unavailable' };
  if (!canLaunch(campaign, icpt)) return { ok: false, error: 'pilot_unavailable' };
  const pilot = pilotOf(campaign, icpt.id);
  const c = structuredClone(campaign);
  const seed = Math.floor(nextRng(c).next() * 4294967296) >>> 0;
  const launch: AirLaunch = {
    contact: { id: contact.id, ufoClass: contact.ufoClass, bossHpFrac: contact.bossHpFrac },
    interceptor: structuredClone(icpt),
    pilot: pilot ? structuredClone(pilot) : null,
    alienStage: alienStage(c),
    seed,
  };
  return { ok: true, campaign: c, launch };
}

/** 공중전 결과 요약 (지휘소 화면 알림용) */
export interface AirDebrief {
  outcome: AirReport['outcome'];
  interceptorId: string;
  interceptorName: string;
  /** 귀환한 기체의 정비 일수 (손실이면 0) */
  repairDays: number;
  lost: boolean;
  /** 격추로 생긴 추락지 회수 미션 */
  crashMission: MissionOffer | null;
  threatDelta: number;
  /** 파일럿 귀환 결과 (경험·계급·숙련·부상) */
  pilots: PilotDebrief[];
}

/**
 * 공중전 결과를 반영한다.
 * - 귀환: 내구 = hullAfter, 정비는 airRepairAfter(격납고 정비 교범이 켜져 있으면 ×0.7, 올림, 최소 1일).
 * - 손실: 명단에서 빼고 격납고 추모 기록에 남긴다. 접촉은 이탈처럼 남는다.
 * - 격추: 격추 수 +1, 접촉 제거, 그 지역 공포 −1·방치 해제, 추락지 회수 미션 추가(대응 시한·부품 보존 비율).
 * - 이탈·철수·손실: 그 지역 공포 +1. 접촉의 보스 남은 HP 비율을 저장한다(접촉 창이 남아 있으면 다른 요격기로 재교전).
 * - threatDelta 는 위협도 호환 값(공포에서 다시 계산)의 변화다.
 */
export function applyAirReport(campaign: CampaignState, report: AirReport): MetaResult<{ debrief: AirDebrief }> {
  const ci = campaign.interceptors.findIndex((i) => i.id === report.interceptorId);
  if (ci < 0) return { ok: false, error: 'unknown_interceptor' };
  const ki = campaign.contacts.findIndex((k) => k.id === report.contactId);
  if (ki < 0) return { ok: false, error: 'unknown_contact' };
  const c = structuredClone(campaign);
  const icpt = c.interceptors[ci];
  const contact = c.contacts[ki];
  icpt.sorties += 1;
  icpt.escortKills = (icpt.escortKills ?? 0) + count(report.escortKills);
  icpt.damageTaken = (icpt.damageTaken ?? 0) + count(report.damageTaken);
  const debrief: AirDebrief = {
    outcome: report.outcome,
    interceptorId: icpt.id,
    interceptorName: icpt.name,
    repairDays: 0,
    lost: report.outcome === 'lost',
    crashMission: null,
    threatDelta: 0,
    pilots: [],
  };

  if (report.outcome === 'lost') {
    c.interceptors.splice(ci, 1);
    const loss: InterceptorLoss = { id: icpt.id, name: icpt.name, hullType: icpt.hullType, sorties: icpt.sorties, kills: icpt.kills, lostDay: c.day, ufoClass: contact.ufoClass };
    c.interceptorMemorial.push(loss);
  } else {
    icpt.hull = Math.max(0, Math.min(icpt.hullMax, Math.round(report.hullAfter)));
    const repair = airRepairAfter(icpt.hull, icpt.hullMax);
    const mul = foundryEffectOn(c, 'foundry:air-repair') ? AIR_REPAIR_FOUNDRY_MUL : 1;
    icpt.status = repair.status;
    icpt.repairDays = Math.max(1, Math.ceil(repair.days * mul));
    debrief.repairDays = icpt.repairDays;
  }

  debrief.pilots = applyPilotReport(c, report);

  const threatBefore = c.threat;
  contactResult(c, contact, report.outcome === 'shotDown');
  syncThreat(c);
  debrief.threatDelta = c.threat - threatBefore;
  if (report.outcome === 'shotDown') {
    icpt.kills += 1;
    c.contacts.splice(ki, 1);
    c.ufosShotDown += 1;
    if (report.crashSite) {
      const offer = crashOffer(c, contact.ufoClass, report.crashSite.missionKind, report.crashSite.expiresInHours, report.crashSite.salvageFrac);
      // 추락지는 비행체가 있던 협약 지역에 생긴다 (지휘소 핀 위치)
      if (contact.regionId) offer.regionId = contact.regionId;
      c.missions.push(offer);
      debrief.crashMission = structuredClone(offer);
    }
  } else {
    contact.engaged = true;
    contact.bossHpFrac = Math.max(0, Math.min(1, report.bossHpFracAfter));
  }
  return { ok: true, campaign: c, debrief };
}

function count(v: number): number {
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function crashOffer(c: CampaignState, ufoClass: UfoClass, kind: MissionOffer['kind'], expiresInHours: number, salvageFrac: number): MissionOffer {
  const def = CRASH_SITES[ufoClass];
  const rng = nextRng(c);
  c.nextMissionSerial += 1;
  return {
    id: `crash_${c.nextMissionSerial - 1}`,
    kind,
    title: `추락지 회수 — ${UFO_NAMES[ufoClass]}`,
    region: '추락 지점',
    difficulty: def.difficulty,
    story: false,
    rewards: { alloy: def.alloy },
    threatOnIgnore: 0,
    seed: Math.floor(rng.next() * 4294967296) >>> 0,
    origin: 'crash',
    ufoClass,
    expiresAtHour: nowHour(c) + Math.max(0, Math.round(expiresInHours)),
    salvageFrac: Math.max(0, Math.min(1, salvageFrac)),
  };
}

/** 추락지 회수 성공 시 받는 비행체 부품 (등급별 부품 × 보존 비율, 내림) */
export function crashSalvage(offer: MissionOffer): ResourceBag {
  if ((offer.origin !== 'crash' && offer.origin !== 'landed') || !offer.ufoClass) return {};
  const frac = offer.salvageFrac ?? 0.5;
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(CRASH_SITES[offer.ufoClass].parts)) {
    const v = Math.floor(n * frac);
    if (v > 0) out[k] = v;
  }
  return out as ResourceBag;
}

// ─── 하루 진행 ─────────────────────────────────────────────

/**
 * 하루 진행 (복사본에만, c.day 는 이미 오늘로 올라 있다): 파일럿 휴식·부상 회복, 요격기 정비, 접촉 만료(전략층 contactExpired: 공포·위성 사냥),
 * 오늘 접촉 생성(전략층 placeContact: 지역·탐지·사냥선), 추락지 미션 만료. 새로 나타난 접촉 중 탐지한 것을 돌려준다.
 * 납치·테러 미션의 시한은 전략층 하루 진행이 처리한다(미대응 공포).
 */
export function advanceAirDay(c: CampaignState, events: StrategyEvent[] = []): UfoContactState[] {
  advancePilotDay(c);
  for (const i of c.interceptors) {
    if (i.status === 'ready') continue;
    i.repairDays = Math.max(0, i.repairDays - 1);
    if (i.repairDays === 0) {
      i.status = 'ready';
      i.hull = i.hullMax;
    }
  }
  const expired = c.contacts.filter((k) => k.endsDay < c.day);
  if (expired.length > 0) {
    c.contacts = c.contacts.filter((k) => k.endsDay >= c.day);
    for (const k of expired) contactExpired(c, k, events);
  }
  const month = Math.floor(c.day / DAYS_PER_MONTH);
  const appeared: UfoContactState[] = [];
  contactSchedule(c.seed, month, c.storyProgress >= 6 ? 1 : 0).forEach((s, i) => {
    if (s.day !== c.day) return;
    const contact: UfoContactState = { id: `ufo_${month}_${i}`, ufoClass: s.ufoClass, bossHpFrac: 1, detectedDay: c.day, endsDay: c.day + UFO_CONTACTS.windowDays, engaged: false };
    placeContact(c, contact);
    c.contacts.push(contact);
    if (contact.detected !== false) appeared.push(contact);
  });
  // 첫 격추 관문(G1)이 막히지 않게: 1장 뒤 격추가 없고 요격할 접촉이 없으면 본부 지역에 정찰선 (결정 51의 6)
  const scout = ensureFirstScout(c);
  if (scout) appeared.push(scout);
  // 미션 시한(추락지 포함)은 전략층 expireOffers 가 지금 시각으로 처리한다
  syncThreat(c);
  return appeared;
}
