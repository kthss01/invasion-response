// 요격기·비행체 접촉·공중전 결과 (전략층 설계 04 4.2~4.11, 5.3). 결정적이며 무작위는 시드에서만 만든다.
// - 시작 요격기 2기, 접촉은 달마다 시드로 2~4기를 미리 정해 두고 그날이 되면 나타난다(rngCounter 를 쓰지 않는다).
// - 출격: airLaunchFor(접촉, 요격기) → AirLaunch(배치된 파일럿 포함). 결과: applyAirReport(AirReport) → 수리·손실·복무 기록·파일럿 성장·회수 미션.
// - 격추한 비행체는 추락지(포로 끝냄)나 잔해 지대(미사일로 끝내 공중 폭파)를 남긴다. 첫 격추는 언제나 추락한다(AirLaunch.firstKill).
// - 회수 미션은 접촉 하나에 한 번만 생긴다: 격추 보고를 반영하면 접촉이 사라져 같은 보고를 다시 반영하면 unknown_contact 로 거절된다.
// - 시간: 하루마다 요격기 수리, 접촉 만료(놓치면 그 지역 공포 +2), 새 접촉(지역·탐지는 전략층 placeContact), 회수 미션 만료
//   (advanceAirDay, src/meta/base.ts 가 부른다). 공포는 전략층(src/meta/strategy)이 정하고 위협도는 그 호환 값이다.
import { AIR_FOUNDRY_EFFECT, AIR_WING, airRepairAfter } from '../content/aircraft';
import {
  AIR_REPAIR_FOUNDRY_MUL,
  ALIEN_STAGE_MAX,
  CALLSIGNS,
  CRASH_SITES, landingSite,
  DAYS_PER_MONTH,
  DEBRIS_FIELDS,
  STARTING_INTERCEPTORS,
  UFO_CONTACTS,
  UFO_FIRST_STAGE,
  UFO_NAMES,
} from '../content/ufos';
import { Rng } from '../core/rng';
import type { AirLaunch, AirReport, CrashSiteInfo, InterceptorRecord, MissionOffer, PilotRecord, ResourceBag, UfoClass } from '../squad/contract';
import { foundryEffectOn } from './foundry';
import { advanceInterceptorOrders, rollInterceptor } from './interceptorOrders';
import { mixSeed, nextRng, randInt } from './random';
import { contactExpired, contactResult, ensureFirstScout, placeContact, strategyAlienStage, syncThreat } from './strategy';
import { nowHour } from './clock';
import { advancePilotDay, applyPilotReport, canLaunch, crewOf, pilotOf, type PilotDebrief } from './pilots';
import type { StrategyEvent } from './strategy';
import type { CampaignState, InterceptorLoss, MetaResult, UfoContactState } from './types';

const INTERCEPTOR_SALT = 0x51a7e;
const CONTACT_SALT = 0xc0a7;

// ─── 요격기 ─────────────────────────────────────────────

/** 시작 요격기 (캠페인 시드로 편차·호출명을 정한다. 기존 저장 마이그레이션도 같은 결과를 쓴다) */
export function startingInterceptors(seed: number): InterceptorRecord[] {
  const rng = new Rng(mixSeed(seed, INTERCEPTOR_SALT));
  const names = rng.shuffle(CALLSIGNS);
  const out: InterceptorRecord[] = [];
  for (let i = 0; i < STARTING_INTERCEPTORS.count; i++) out.push(rollInterceptor(rng, i + 1, names[i % names.length], STARTING_INTERCEPTORS.hullType));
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

/** 마주친 급을 적는 조우 기록의 열쇠 (CampaignState.encountered). 요격에 나서거나 추락지·착륙지로 출격하면 적힌다 */
export const ufoSightKey = (cls: UfoClass): string => `ufo:${cls}`;

/** 지금까지 마주친 비행체의 급: 조우 기록, 교전한 접촉, 파일럿의 출격 기록, 잃은 요격기, 지도에 있거나 나가 있는 회수 작전 */
export function metUfoClasses(c: Pick<CampaignState, 'encountered' | 'contacts' | 'pilots' | 'interceptorMemorial' | 'missions' | 'activeMission'>): Set<UfoClass> {
  const met = new Set((Object.keys(UFO_NAMES) as UfoClass[]).filter((u) => c.encountered?.includes(ufoSightKey(u))));
  for (const k of c.contacts) if (k.engaged) met.add(k.ufoClass);
  for (const p of c.pilots) for (const s of p.log ?? []) met.add(s.ufoClass);
  for (const l of c.interceptorMemorial) met.add(l.ufoClass);
  for (const m of [...c.missions, ...(c.activeMission ? [c.activeMission.offer] : [])]) if (m.ufoClass) met.add(m.ufoClass);
  return met;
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

/**
 * 한 번에 출격할 수 있는 기체 수 (04 4.15) [잠정]: 처음 1기, 첫 모선 격추 뒤 2기, 비행체 기술 분석 뒤 3기.
 * 기체와 파일럿이 실제로 있어야 하는 것은 airLaunchFor 가 따로 확인한다.
 */
export function squadronLimit(c: CampaignState): number {
  if (c.research.done.includes('analysis:craft')) return AIR_WING.maxCraft;
  return c.ufosShotDown > 0 ? 2 : 1;
}

/** 다음 편대 자리를 여는 조건 문구 (출격 창 안내). 모두 열렸으면 null */
export function nextSquadronSlotText(c: CampaignState): string | null {
  const n = squadronLimit(c);
  if (n >= AIR_WING.maxCraft) return null;
  return n === 1 ? '모선을 처음 격추하면 2기까지 출격한다' : '비행체 기술 분석을 마치면 3기까지 출격한다';
}

/**
 * 공중전 출격 입력을 만든다. 런 시드를 굴리므로 캠페인이 바뀐다(rngCounter).
 * interceptorId 가 편대장기, wingIds 가 동료 기체다 (편대 한도 안, 저마다 정비 끝·파일럿 대기).
 */
export function airLaunchFor(campaign: CampaignState, contactId: string, interceptorId: string, wingIds: readonly string[] = []): MetaResult<{ launch: AirLaunch }> {
  const contact = activeContacts(campaign).find((k) => k.id === contactId);
  if (!contact) return { ok: false, error: 'unknown_contact' };
  const ids = [interceptorId, ...wingIds];
  if (ids.length > squadronLimit(campaign) || new Set(ids).size !== ids.length) return { ok: false, error: 'squadron_limit' };
  const crew: { interceptor: InterceptorRecord; pilot: PilotRecord | null }[] = [];
  for (const id of ids) {
    const icpt = campaign.interceptors.find((i) => i.id === id);
    if (!icpt) return { ok: false, error: 'unknown_interceptor' };
    if (icpt.status !== 'ready') return { ok: false, error: 'interceptor_unavailable' };
    if (!canLaunch(campaign, icpt)) return { ok: false, error: 'pilot_unavailable' };
    crew.push(structuredClone({ interceptor: icpt, pilot: pilotOf(campaign, id) }));
  }
  const c = structuredClone(campaign);
  const seed = Math.floor(nextRng(c).next() * 4294967296) >>> 0;
  // 공중전 안에서 효과가 나는 개량 공방 과제 (요격기 무장 개량, 05 5.2). 없으면 필드를 넣지 않는다
  const foundry = Object.keys(AIR_FOUNDRY_EFFECT).filter((id) => foundryEffectOn(c, id));
  const launch: AirLaunch = {
    contact: { id: contact.id, ufoClass: contact.ufoClass, bossHpFrac: contact.bossHpFrac },
    interceptor: crew[0].interceptor,
    pilot: crew[0].pilot,
    ...(crew.length > 1 ? { wing: crew.slice(1) } : {}),
    alienStage: alienStage(c),
    ...(foundry.length ? { foundry } : {}),
    ...(c.ufosShotDown === 0 ? { firstKill: true as const } : {}),
    seed,
  };
  return { ok: true, campaign: c, launch };
}

/** 기체 한 대의 귀환 결과 (지휘소 화면 알림용) */
export interface AirCraftDebrief {
  interceptorId: string;
  name: string;
  lost: boolean;
  /** 귀환한 기체의 정비 일수 (손실이면 0) */
  repairDays: number;
  escortKills: number;
  /** 모선 피해 중 이 기체의 몫 0~1 */
  bossShare: number;
}

/** 공중전 결과 요약 (지휘소 화면 알림용). interceptor* · repairDays · lost 는 출격 때의 편대장기 */
export interface AirDebrief {
  outcome: AirReport['outcome'];
  interceptorId: string;
  interceptorName: string;
  /** 귀환한 기체의 정비 일수 (손실이면 0) */
  repairDays: number;
  lost: boolean;
  /** 격추로 생긴 회수 미션: 추락지(origin 'crash'), 불시착(origin 'grounded'), 공중 폭파의 잔해 지대(origin 'debris') */
  crashMission: MissionOffer | null;
  threatDelta: number;
  /** 기체별 결과, 출격 자리 순서 (한 대면 한 줄) */
  craft: AirCraftDebrief[];
  /** 파일럿 귀환 결과 (경험·계급·숙련·부상) */
  pilots: PilotDebrief[];
}

/**
 * 공중전 결과를 반영한다.
 * - 기체마다(report.crew, 없으면 한 대로 해석): 출격 +1, 처치·피해 누계, 모선 격추에 참여했으면 격추 +1.
 * - 귀환한 기체: 내구 = hullAfter, 정비는 airRepairAfter(격납고 정비 교범이 켜져 있으면 ×0.7, 올림, 최소 1일).
 * - 잃은 기체: 명단에서 빼고 격납고 추모 기록에 남긴다. 모선을 격추했어도 잃은 기체는 돌아오지 않는다.
 * - 격추: 캠페인 격추 수는 편대 전체에 +1, 접촉 제거, 그 지역 공포 −1·방치 해제, 추락지(공중 폭파면 잔해 지대) 회수 미션 추가(대응 시한·부품 보존 비율).
 * - 이탈·철수·손실(모두 잃음): 그 지역 공포 +1. 접촉의 보스 남은 HP 비율을 저장한다(접촉 창이 남아 있으면 다른 요격기로 재교전).
 * - threatDelta 는 위협도 호환 값(공포에서 다시 계산)의 변화다.
 */
export function applyAirReport(campaign: CampaignState, report: AirReport): MetaResult<{ debrief: AirDebrief }> {
  const crew = crewOf(report);
  if (crew.some((r) => !campaign.interceptors.some((i) => i.id === r.interceptorId))) return { ok: false, error: 'unknown_interceptor' };
  const ki = campaign.contacts.findIndex((k) => k.id === report.contactId);
  if (ki < 0) return { ok: false, error: 'unknown_contact' };
  const c = structuredClone(campaign);
  const contact = c.contacts[ki];
  const shotDown = report.outcome === 'shotDown';
  const mul = foundryEffectOn(c, 'foundry:air-repair') ? AIR_REPAIR_FOUNDRY_MUL : 1;
  const bossTotal = crew.reduce((n, r) => n + count(r.bossDamage ?? 0), 0);

  const craft = crew.map((r): AirCraftDebrief => {
    const idx = c.interceptors.findIndex((i) => i.id === r.interceptorId);
    const icpt = c.interceptors[idx];
    icpt.sorties += 1;
    icpt.escortKills = (icpt.escortKills ?? 0) + count(r.escortKills);
    icpt.damageTaken = (icpt.damageTaken ?? 0) + count(r.damageTaken);
    if (shotDown) icpt.kills += 1;
    const out: AirCraftDebrief = {
      interceptorId: icpt.id,
      name: icpt.name,
      lost: !r.survived,
      repairDays: 0,
      escortKills: count(r.escortKills),
      bossShare: bossTotal > 0 ? count(r.bossDamage ?? 0) / bossTotal : crew.length === 1 ? 1 : 0,
    };
    if (!r.survived) {
      c.interceptors.splice(idx, 1);
      const loss: InterceptorLoss = { id: icpt.id, name: icpt.name, hullType: icpt.hullType, sorties: icpt.sorties, kills: icpt.kills, lostDay: c.day, ufoClass: contact.ufoClass };
      c.interceptorMemorial.push(loss);
    } else {
      icpt.hull = Math.max(0, Math.min(icpt.hullMax, Math.round(r.hullAfter)));
      const repair = airRepairAfter(icpt.hull, icpt.hullMax);
      icpt.status = repair.status;
      icpt.repairDays = Math.max(1, Math.ceil(repair.days * mul));
      out.repairDays = icpt.repairDays;
    }
    return out;
  });

  const debrief: AirDebrief = {
    outcome: report.outcome,
    interceptorId: craft[0].interceptorId,
    interceptorName: craft[0].name,
    repairDays: craft[0].repairDays,
    lost: craft[0].lost,
    crashMission: null,
    threatDelta: 0,
    craft,
    pilots: [],
  };

  debrief.pilots = applyPilotReport(c, report);

  const threatBefore = c.threat;
  contactResult(c, contact, shotDown);
  syncThreat(c);
  debrief.threatDelta = c.threat - threatBefore;
  if (shotDown) {
    c.contacts.splice(ki, 1);
    c.ufosShotDown += 1;
    if (report.crashSite) {
      const offer = wreckOffer(c, contact.ufoClass, report.crashSite);
      // 회수 현장은 비행체가 있던 협약 지역에 생긴다 (지휘소 핀 위치)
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

/** 격추한 비행체의 지상 미션: 형체를 지킨 채 떨어졌으면 추락지 회수, 공중에서 폭파했으면 잔해 지대, 거의 온전하게 내려앉았으면 불시착 강습 */
function wreckOffer(c: CampaignState, ufoClass: UfoClass, site: CrashSiteInfo): MissionOffer {
  const def = site.breakup ? DEBRIS_FIELDS[ufoClass] : site.landing ? landingSite(ufoClass) : CRASH_SITES[ufoClass];
  const name = UFO_NAMES[ufoClass];
  const rng = nextRng(c);
  c.nextMissionSerial += 1;
  const serial = c.nextMissionSerial - 1;
  const wreck = site.breakup
    ? { id: `debris_${serial}`, origin: 'debris' as const, title: `잔해 지대 — ${name}`, region: '잔해 낙하 지대' }
    : site.landing
      ? { id: `landing_${serial}`, origin: 'grounded' as const, title: `불시착 강습 — ${name}`, region: '불시착 지점', salvageFrac: Math.max(0, Math.min(1, site.salvageFrac)) }
      : { id: `crash_${serial}`, origin: 'crash' as const, title: `추락지 회수 — ${name}`, region: '추락 지점', salvageFrac: Math.max(0, Math.min(1, site.salvageFrac)) };
  return {
    ...wreck,
    kind: site.missionKind,
    difficulty: def.difficulty,
    story: false,
    rewards: { alloy: def.alloy },
    threatOnIgnore: 0,
    seed: Math.floor(rng.next() * 4294967296) >>> 0,
    ufoClass,
    expiresAtHour: nowHour(c) + Math.max(0, Math.round(site.expiresInHours)),
  };
}

/** 비행체 회수에 성공하면 받는 부품. 추락지·착륙지·불시착은 등급별 부품 × 보존 비율(내림), 잔해 지대는 표 그대로 */
export function crashSalvage(offer: MissionOffer): ResourceBag {
  if (!offer.ufoClass) return {};
  if (offer.origin === 'debris') return { ...DEBRIS_FIELDS[offer.ufoClass].parts };
  if (offer.origin !== 'crash' && offer.origin !== 'landed' && offer.origin !== 'grounded') return {};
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
 * 오늘 접촉 생성(전략층 placeContact: 지역·탐지·사냥선), 회수 미션 만료. 새로 나타난 접촉 중 탐지한 것을 돌려준다.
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
  advanceInterceptorOrders(c);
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
