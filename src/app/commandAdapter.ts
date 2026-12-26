// 지휘소 어댑터: 캠페인(src/meta) → 지구 상황판 뷰 모델(04 7.7), 감시 진행 → 메타 날짜 경과.
// - 지역 공포·위성·이탈·권역 보너스·월간 보고·납치·테러는 전략층(src/meta/strategy, strategyOverview)의 실제 상태를 옮긴다.
// - 시계: 캠페인 날짜(c.day) + 그날의 시각(c.hour). 둘 다 메타가 들고 저장한다(결정 51의 5)
// - 감시 진행은 메타 passHours 로 흐른다. 자정마다 하루 진행(연구·공사·개량·공중전·전략층), 미션 시한은 그 시각에 끝난다.
//   사건이 있으면 그 시각(자정 또는 시한)에서 멈추고 사건 카드
// - 지역이 없는 옛 접촉·작전(저장 형식 6 이전)만 ID 해시·본부 지역으로 놓는다.
import { wingSeatViews } from '../presentation/hangar/model';
import { withCellText } from '../content/cellText';
import { itemName } from '../content/content';
import { missionIntel } from '../presentation/base/missionIntel';
import { fatigueStage } from '../content/fatigue';
import { CAMPAIGN_START_HOUR, findResearch } from '../content/research';
import { facilityDef } from '../content/facilities';
import { findFoundryProject } from '../content/foundry';
import { STORY_MISSIONS, findRegionByName } from '../content/missions';
import { UFOS } from '../content/airWaves';
import { STRATEGY_REGIONS, findStrategyRegion } from '../content/strategy';
import { withJosa } from '../core/josa';
import { deliver, type NewsItem } from './alertDesk';
import { addFinished, finishedBetween, progressView } from './progressBoard';
import type { FinishedItem, ProgressItem, ProgressKind } from '../presentation/progress/model';
import { hqView, type HqBriefing } from './hqSummary';
import { STORY_BRIEFS, SPEAKERS } from '../content/commandLines';
import { incidentAlertParts, incidentLaterParts, incidentResultParts, contactMissText, eventNews, reportFirst, reportStory, researchPicks, researchStatusText, voiceFor, withVoice } from './campaignNews';
import {
  activeContacts,
  openedWingSlot,
  wingGaps,
  campaignFunds,
  campaignLost,
  councilRequestViews,
  panicIfIgnored,
  strategyOverview,
  type MonthlyReport,
  type StrategyEvent,
  type IncidentResult,
  nextIncidentHour,
  metUfoClasses,
  missionGains,
  missionResourceHints,
  monthlyLeaveCap,
  pilotOf,
  readyInterceptors,
  resourceShortages,
  nowHour,
  passHours,
  pendingAbilityRanks,
  totalEngineers,
  type AirDebrief,
  enhanceResultText,
  type EnhanceJob,
  type RushDone,
  type CampaignState,
  type MissionDebrief,
  type UfoContactState,
} from '../meta';
import type { BaseEvent } from '../meta/facilities/types';
import { pilotDebriefText } from '../presentation/air/pilotText';
import { lonLatToMap } from '../presentation/command/geo';
import {
  DEFAULT_SHORTCUTS,
  assignStoryRegions,
  HOURS_PER_DAY,
  makeClock,
  clampPanic,
  type AlertView,
  type MonthlyReportView,
  type CommandActionId,
  type CommandViewModel,
  type ContactView,
  type MissionPinView,
  type NewsView,
  type RegionId,
  type ScheduledKind,
  type ScheduledView,
  type ShortcutId,
  type ShortcutView,
} from '../presentation/command/model';
import { isDeployable, type BaseTab } from '../presentation/base/model';
import type { MissionOffer, SoldierRecord } from '../squad/contract';

/** 작전 카드의 버튼: 작전실에서 견주기(기본) · 바로 출격 준비 · 나중에 (결정 74) */
function missionActions(missionId: string | undefined): AlertView['actions'] {
  return [
    { id: 'openMission', label: '작전실로' },
    ...(missionId ? [{ id: 'launchMission' as const, label: '출격 준비', targetId: missionId }] : []),
    { id: 'dismiss', label: '나중에' },
  ];
}

/** 본부 지역 기본값 [잠정]. 캠페인의 실제 본부는 c.strategy.hqRegion */
export const HQ_REGION: RegionId = 'asia-east';

/** 협약 지역 표시명 */
export function regionName(id: string | undefined): string {
  return findStrategyRegion(id)?.name ?? id ?? '';
}

/** 옛 일반 미션(지역 ID 없음)의 메타 권역 → 세계 지도 지역 [과도기]. 핀이 겹치지 않게 본부 주변으로 나눈다 */
const AREA_TO_REGION: Record<string, RegionId> = {
  area_north: 'asia-east',
  area_coast: 'oceania',
  area_metro: 'asia-south',
  area_inland: 'mideast',
};

/** 새 캠페인 첫 시각 (메타 CAMPAIGN_START_HOUR 와 같다. 이어하기는 저장된 시각) */
export const START_HOUR_OF_DAY = CAMPAIGN_START_HOUR;

/** 지휘소 화면 상태 (앱이 들고, 저장하지 않는다) */
export interface CommandClock {
  /** 그날의 시각 0~23. 원본은 캠페인(c.hour)이고 감시 진행 뒤 맞춰 둔다(표시 호환용 사본) */
  hourOfDay: number;
  /** 아직 캠페인에 넘기지 않은 1시간 미만의 감시 진행 (매 프레임 실시간 × 속도로 들어오는 소수 시간을 모은다) */
  carry: number;
  running: boolean;
  alerts: AlertView[];
  /** 시간을 멈추지 않는 소식 (새것부터, 결정 74) */
  news: NewsItem[];
  /** 막 끝난 일 (새것부터, 결정 118). 지구본의 진행 띠와 진행 상황 화면이 보인다 */
  finished: FinishedItem[];
  nextAlertId: number;
}

export function createCommandClock(): CommandClock {
  return { hourOfDay: START_HOUR_OF_DAY, carry: 0, running: false, alerts: [], news: [], finished: [], nextAlertId: 1 };
}

/** 사건 카드 행동 → 기지 화면 탭 */
export const ACTION_TABS: Partial<Record<CommandActionId, BaseTab>> = {
  openMission: 'ops',
  openAbduction: 'ops',
  openResearch: 'lab',
  openEngineering: 'engineering',
  openBarracks: 'barracks',
  openHangar: 'hangar',
  openBase: 'hub',
};

/** 바로가기 → 기지 화면 탭 */
export const SHORTCUT_TABS: Record<ShortcutId, BaseTab> = {
  build: 'hub',
  ops: 'ops',
  barracks: 'barracks',
  engineering: 'engineering',
  lab: 'lab',
  training: 'training',
  hangar: 'hangar',
  squads: 'squads',
};

/** 작전 지역(메타 표시명) → 세계 지도 지역. 스토리·모르는 지역은 본부 */
function missionRegion(regionName: string, story: boolean): RegionId {
  if (story) return HQ_REGION;
  const area = findRegionByName(regionName)?.area;
  return (area && AREA_TO_REGION[area]) || HQ_REGION;
}

/** 카드의 보상 줄: 성공하면 받는 것 모두 (기본 보상, 무기 파편과 비행체 부품 같은 추가 재료, 인력) */
function rewardTexts(m: MissionOffer): string[] {
  return [
    ...Object.entries(missionGains(m)).map(([k, n]) => `${itemName(k)} +${n}`),
    ...(m.staffReward ? [`${m.staffReward.kind === 'scientists' ? '과학자' : '기술자'} +${m.staffReward.count}`] : []),
  ];
}

/** 진행 상황의 일 → '예정' 목록의 종류와 갈 시설 */
const SCHEDULED_AS: Partial<Record<ProgressKind, { kind: ScheduledKind; go?: ShortcutId; suffix?: string }>> = {
  research: { kind: 'research', go: 'lab' },
  foundry: { kind: 'manufacture', go: 'engineering' },
  satellite: { kind: 'manufacture', go: 'engineering' },
  interceptor: { kind: 'manufacture', go: 'hangar', suffix: ' 제작' },
  build: { kind: 'facility', go: 'build', suffix: ' 건설' },
  repair: { kind: 'facility', go: 'build', suffix: ' 수리' },
  dig: { kind: 'excavation', go: 'build', suffix: ' 굴착' },
  orbit: { kind: 'satellite', suffix: ' 위성 궤도 진입' },
  craft: { kind: 'repair', go: 'hangar', suffix: ' 정비' },
  enhance: { kind: 'recruit', go: 'barracks' },
  recruit: { kind: 'recruit', go: 'barracks' },
};

/** 왼쪽 '예정' 목록: 진행 상황(progressBoard)의 일 가운데 날로 끝나는 것 + 월간 보고. 부상과 파일럿 휴식은 진행 상황 화면이 보인다 */
function scheduled(items: readonly ProgressItem[], c: CampaignState): ScheduledView[] {
  const out: ScheduledView[] = [];
  for (const i of items) {
    const as = SCHEDULED_AS[i.kind];
    if (!as) continue;
    out.push({
      id: i.id,
      kind: as.kind,
      label: `${i.label}${as.suffix ?? ''}`,
      hoursLeft: i.hoursLeft,
      ...(i.frac !== null ? { frac: i.frac } : {}),
      ...(i.note ? { note: i.note } : {}),
      ...(as.go ? { go: as.go } : {}),
    });
  }
  out.push({ id: 'report', kind: 'report', label: '월간 협약 보고', hoursLeft: Math.max(0, (30 - (c.day % 30)) * HOURS_PER_DAY - c.hour) });
  return out.sort((a, b) => (a.hoursLeft ?? Infinity) - (b.hoursLeft ?? Infinity) || 0);
}

function shortcuts(c: CampaignState): ShortcutView[] {
  const researching = c.research.active !== null;
  const tired = c.roster.filter((s) => fatigueStage(s.fatigue).id !== 'fresh').length;
  const promotable = c.roster.some((s) => pendingAbilityRanks(s).length > 0);
  const jobs = c.base.jobs.length;
  const notes: Partial<Record<ShortcutId, Partial<ShortcutView>>> = {
    build: jobs > 0 ? { note: `공사 ${jobs}` } : {},
    ops: { note: c.missions.length > 0 ? `작전 ${c.missions.length}` : undefined, alert: c.missions.some((m) => m.story) },
    lab: researching ? { note: '연구 중' } : { note: '과제 없음', alert: true },
    barracks: promotable ? { note: '진급', alert: true } : { note: `출격 ${c.roster.filter(isDeployable).length}명` },
    hangar: { note: `대기 ${readyInterceptors(c).length}기`, alert: readyInterceptors(c).length === 0 && c.interceptors.length > 0 },
    squads: tired > 0 ? { note: `지침 ${tired}` } : {},
  };
  return DEFAULT_SHORTCUTS.map((d) => ({ ...d, ...notes[d.id] }));
}

/** 문자열 → 0 이상 정수 (지역·방향을 접촉 ID 로 고정한다. Math.random 을 쓰지 않는다) */
function hashOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** 접촉의 세계 지역: 전략층이 정한 지역. 지역이 없는 옛 접촉만 ID 로 고른다 */
export function contactRegion(k: Pick<UfoContactState, 'id' | 'regionId'>): RegionId {
  return k.regionId ?? STRATEGY_REGIONS[hashOf(k.id) % STRATEGY_REGIONS.length].id;
}

/** 스토리 장 번호 (chapterId → 1~7). 모르면 undefined */
function storyChapter(m: CampaignState['missions'][number]): number | undefined {
  return m.story ? STORY_MISSIONS.find((d) => d.chapterId === m.chapterId)?.number : undefined;
}

/**
 * 작전 핀의 지역: 전략층 regionId (납치·테러·추락지·잔해 지대). 없으면
 * 스토리 = 캠페인 시드로 정한 장별 지역(결정 49, model.assignStoryRegions — 저장된 시드로 늘 같은 배정), 일반 = 메타 권역 대응
 */
function missionPinRegion(c: CampaignState, m: CampaignState['missions'][number]): RegionId {
  if (m.regionId) return m.regionId;
  if (m.origin === 'crash' || m.origin === 'debris' || m.origin === 'grounded') return STRATEGY_REGIONS[hashOf(m.id) % STRATEGY_REGIONS.length].id;
  if (m.story) {
    const plan = assignStoryRegions(c.seed, c.strategy.hqRegion, STRATEGY_REGIONS, STORY_MISSIONS.length);
    return plan[(storyChapter(m) ?? 1) - 1] ?? c.strategy.hqRegion;
  }
  return missionRegion(m.region, false);
}

export function ufoName(k: Pick<UfoContactState, 'ufoClass'>): string {
  return UFOS[k.ufoClass]?.name ?? k.ufoClass;
}

/**
 * 이 급의 비행체를 아는가: 이 접촉과 교전했거나 같은 급과 마주친 적이 있다 [잠정].
 * 위성을 노리는 접촉은 하는 일로 정체가 드러난다 (카드 제목이 이미 "위성 사냥선"이라고 말한다)
 */
export function ufoIdentified(c: CampaignState, k: Pick<UfoContactState, 'ufoClass' | 'engaged' | 'purpose'>): boolean {
  return k.engaged || k.purpose === 'huntSatellite' || metUfoClasses(c).has(k.ufoClass);
}

/** 모르는 급의 이름 자리 */
export const UFO_UNKNOWN_NAME = '미확인 비행체';

/** 요격기 선택 창의 표적: 모르는 급이면 이름을 가리고, 급을 알아야 낼 수 있는 위협 줄(ufoClass)을 뺀다 */
export function interceptTarget(c: CampaignState, k: UfoContactState): { ufoName: string; ufoClass?: UfoContactState['ufoClass'] } {
  return ufoIdentified(c, k) ? { ufoName: ufoName(k), ufoClass: k.ufoClass } : { ufoName: UFO_UNKNOWN_NAME };
}

function contactView(c: CampaignState, k: UfoContactState, hour: number): ContactView {
  const identified = ufoIdentified(c, k);
  return {
    id: k.id,
    ufoClass: k.ufoClass,
    ufoName: identified ? ufoName(k) : UFO_UNKNOWN_NAME,
    identified,
    regionId: contactRegion(k),
    purpose: k.purpose ?? 'scout',
    hoursLeft: Math.max(0, (k.endsDay + 1) * HOURS_PER_DAY - hour),
    bossHpFrac: k.bossHpFrac,
    interceptable: readyInterceptors(c).length > 0,
    heading: ((hashOf(`${k.id}:h`) % 628) / 100) as number,
  };
}

/** 새 접촉 → 비행체 탐지 카드 */
export function contactAlert(clock: CommandClock, c: CampaignState, k: UfoContactState): AlertView {
  const ready = readyInterceptors(c)[0];
  const hunter = k.purpose === 'huntSatellite';
  const landing = k.purpose === 'land';
  const miss = contactMissText(c, contactRegion(k));
  return withVoice({
    id: `alert-${clock.nextAlertId++}`,
    type: 'ufoDetected',
    title: hunter ? '위성 사냥선 탐지' : landing ? '외계 비행체 탐지 — 하강 중' : '외계 비행체 탐지',
    // 위치·기체는 그림과 아래 표가 말한다. 글은 결과만 한 줄
    body: [hunter ? '놓치면 이 지역 위성이 파괴되고 공포가 오른다.' : landing ? '착륙을 노린다. 격추하면 추락지나 잔해 지대, 놓치면 착륙지 작전이 열린다.' : '격추하면 추락지나 잔해를 회수하는 작전이 열린다.'],
    regionId: contactRegion(k),
    targetId: k.id,
    actions: [
      { id: 'openIntercept', label: ready ? '요격기 선택' : '출격 가능한 요격기 없음' },
      { id: 'dismiss', label: '추적만 한다', hint: hunter ? '위성을 잃을 수 있다' : landing ? '착륙하면 지상군을 보내야 한다' : miss, tone: 'bad' },
    ],
  });
}

/** 요격기 정비·재무장 완료 카드 */
export function repairAlert(clock: CommandClock, name: string): AlertView {
  return {
    id: `alert-${clock.nextAlertId++}`,
    type: 'interceptorReady',
    title: '요격기 정비 완료',
    body: [name, '격납고에서 다시 출격할 수 있다.'],
    quiet: true,
    actions: [{ id: 'dismiss', label: '확인' }],
  };
}

/** 새 요격기 도착 카드 (제작 주문 완료) */
export function craftArrivedAlert(clock: CommandClock, name: string, pilot: string | null): AlertView {
  return {
    id: `alert-${clock.nextAlertId++}`,
    type: 'manufactureDone',
    title: '새 요격기 도착',
    body: [name, pilot ? `조종 ${pilot}. 격납고에서 장비와 배치를 바꿀 수 있다.` : '격납고에서 조종사를 배치한다.'],
    actions: [{ id: 'dismiss', label: '확인' }],
  };
}

/** 답을 기다리는 상황 사건의 카드 (없으면 빈 배열). 같은 사건의 카드가 이미 있으면 만들지 않는다 */
export function incidentAlerts(clock: CommandClock, c: CampaignState): AlertView[] {
  const parts = incidentAlertParts(c);
  if (!parts || clock.alerts.some((a) => a.type === 'incident' && a.targetId === parts.targetId)) return [];
  return [{ id: `alert-${clock.nextAlertId++}`, type: 'incident', ...parts }];
}

/** 상황 사건에 답한 결과 카드 */
export function incidentResultAlert(clock: CommandClock, c: CampaignState, r: IncidentResult): AlertView {
  return { id: `alert-${clock.nextAlertId++}`, type: 'incidentResult', ...incidentResultParts(c, r), actions: [{ id: 'dismiss', label: '확인' }] };
}

/** 이미 끝난 일의 카드를 지운다: 사라진 비행체, 시한이 지났거나 다녀온 작전, 답할 때가 지난 상황 사건. 출격·기지에 있는 동안 시간이 지나면 생긴다 */
export function pruneAlerts(c: CampaignState, clock: CommandClock): void {
  const live = new Set(activeContacts(c).map((k) => k.id));
  const missions = new Set(c.missions.flatMap((m) => (m.groupId ? [m.id, m.groupId] : [m.id])));
  const incident = c.strategy.incidents.pending ? String(c.strategy.incidents.pending.serial) : null;
  clock.alerts = clock.alerts.filter((a) => {
    if (a.type === 'ufoDetected') return a.targetId !== undefined && live.has(a.targetId);
    if (a.type === 'incident') return a.targetId === incident;
    if (MISSION_CARDS.has(a.type)) return a.targetId === undefined || missions.has(a.targetId);
    return true;
  });
  // 저장을 이어 하거나 기지에서 시간이 흘러 카드 없이 남은 상황 사건은 카드를 다시 만든다
  clock.alerts.push(...incidentAlerts(clock, c));
}

/** 작전(또는 납치 묶음) 하나가 걸린 카드 종류. 그 작전이 사라지면 카드도 지운다 */
const MISSION_CARDS: ReadonlySet<AlertView['type']> = new Set(['abduction', 'terror', 'councilMission', 'ufoLanded', 'resourceMission', 'rescueMission', 'storyMission', 'crashSite', 'debrisSite', 'landingSite']);

/** 기체별 귀환 문구 (순수 함수, 테스트용): 편대면 처치와 모선 피해 몫도 붙인다 (결정 56) */
export function craftDebriefLines(d: Pick<AirDebrief, 'craft'>): string[] {
  const wing = d.craft.length > 1;
  const lines = d.craft.map((k) => {
    const share = wing ? ` · 처치 ${k.escortKills} · 모선 피해 ${Math.round(k.bossShare * 100)}%` : '';
    return k.lost ? `${k.name} 손실${share}` : `${k.name} 귀환 · 정비 ${k.repairDays}일${share}`;
  });
  if (d.craft.some((k) => k.lost)) lines.push('조종사는 비상 탈출했다. 격납고 기체가 줄었다.');
  return lines;
}

/** 격추한 비행체의 지상 상황 카드: 추락, 공중 폭파(미사일), 불시착 */
const AIR_SITE_CARD = {
  crash: { type: 'crashSite', title: '비행체 격추 — 추락지 확인', text: '회수 작전을 작전실에서 고를 수 있다.' },
  debris: { type: 'debrisSite', title: '비행체 공중 폭파 — 잔해 지대 확인', text: '흩어진 조각을 거두는 작전을 작전실에서 고를 수 있다. 추락지보다 합금은 많고 부품은 적다.' },
  grounded: { type: 'landingSite', title: '비행체 불시착 — 승무원 생존', text: '거의 온전하게 내려앉았다. 출입구를 열고 들어가 좁은 선체 안에서 싸운다. 추락지보다 합금이 많고 부품이 온전하다.' },
} as const;

/** 공중전 결과 → 사건 카드 */
export function airResultAlert(clock: CommandClock, d: AirDebrief): AlertView {
  const id = `alert-${clock.nextAlertId++}`;
  if (d.crashMission) {
    const site = AIR_SITE_CARD[d.crashMission.origin === 'debris' || d.crashMission.origin === 'grounded' ? d.crashMission.origin : 'crash'];
    return {
      id,
      type: site.type,
      title: site.title,
      body: [d.crashMission.title, site.text, ...craftDebriefLines(d), ...(d.pilots ?? []).map(pilotDebriefText)],
      targetId: d.crashMission.id,
      ...(d.crashMission.regionId ? { regionId: d.crashMission.regionId } : {}),
      airOutcome: d.outcome, // 결정 88: 지구본이 격추·귀환을 먼저 보여 준다
      actions: missionActions(d.crashMission.id),
    };
  }
  const text: Record<AirDebrief['outcome'], string> = {
    shotDown: '비행체 격추',
    escaped: '비행체 이탈 — 접촉 상실',
    aborted: '요격 중단 — 철수',
    lost: '요격기 격추됨',
  };
  return {
    id,
    type: 'interceptorReady',
    title: text[d.outcome],
    body: [...craftDebriefLines(d), ...(d.pilots ?? []).map(pilotDebriefText)],
    airOutcome: d.outcome, // 결정 88
    actions: [{ id: 'dismiss', label: '확인' }],
  };
}

/** 캠페인 + 지휘소 시계 → 7.7 뷰 모델 */
export function campaignToCommandVm(c: CampaignState, clock: CommandClock, briefing: HqBriefing | null = null): CommandViewModel {
  const hour = nowHour(c) + clock.carry;
  const s = strategyOverview(c);
  const regions = s.regions.map((r) => ({
    id: r.id,
    area: r.area,
    name: r.name,
    panic: clampPanic(r.panic),
    satellite: r.satellite,
    left: r.left,
    neglected: r.neglected,
    funding: r.funding,
    ...lonLatToMap(r.lon, r.lat),
  }));
  const shortages = resourceShortages(c);
  const progress = progressView(c, clock.finished);
  const missions: MissionPinView[] = c.missions.map((m) => {
    const pin: MissionPinView = {
      id: m.id,
      // 자원 미션 두 종류(보급품 확보·합금 수집)는 지도에서 '자원 수급' 한 분류로 보인다 (결정 51)
      origin: m.origin === 'salvage' ? 'supply' : (m.origin ?? (m.story ? 'story' : 'general')),
      kind: m.kind,
      title: m.title,
      regionId: missionPinRegion(c, m),
      hoursLeft: m.expiresAtHour === undefined ? null : Math.max(0, m.expiresAtHour - hour),
      rewardsText: rewardTexts(m),
      panicIfIgnored: panicIfIgnored(c, m),
      site: m.region,
      difficulty: m.difficulty,
      gains: missionResourceHints(c, m, shortages).map((h) => ({ name: h.name, amount: h.amount, short: h.short, unlocks: h.unlocks, story: h.story })),
    };
    pin.intel = missionIntel(c, m);
    if (m.staffReward) pin.staffText = `${m.staffReward.kind === 'scientists' ? '과학자' : '기술자'} +${m.staffReward.count}`;
    if (m.groupId) pin.groupId = m.groupId;
    const chapter = storyChapter(m);
    if (chapter !== undefined) pin.chapter = chapter;
    return pin;
  });
  return {
    clock: makeClock(hour),
    running: clock.running,
    funds: campaignFunds(c),
    scientists: c.staffing.scientists,
    engineers: totalEngineers(c),
    satellites: { active: s.satellites.active, launching: s.satellites.launching, capacity: s.satellites.capacity, inStock: s.satellites.inStock },
    regionsLeft: s.regionsLeft,
    regionsLeftLimit: s.regionsLeftLimit,
    alienStage: s.alienStage,
    areas: s.areas.map((a) => ({ ...a })),
    regions,
    contacts: activeContacts(c).map((k) => contactView(c, k, hour)),
    missions,
    alerts: clock.alerts.map((a) => alertView(c, a)),
    news: clock.news.map((n) => newsView(n)),
    scheduled: scheduled(progress.items, c),
    progress,
    hq: hqView(c, briefing, shortages),
    orgName: '방위 협약 직속 대응 본부 [가칭]',
    baseName: '전진 작전 기지',
    hqRegionId: s.hqRegion,
    alienStageMax: 8,
    shortcuts: shortcuts(c),
    ...(clock.alerts.some((a) => a.type === 'wingSlotOpen') ? { wingSeats: wingSeatViews(c) } : {}),
    report: s.lastReport ? reportView(s.lastReport) : null,
  };
}

/** 소식 원본 → 화면 */
function newsView({ hour, ...n }: NewsItem): NewsView {
  const k = makeClock(hour);
  return { ...n, when: `${k.month}개월 차 ${k.dayOfMonth}일 ${String(Math.floor(hour) % HOURS_PER_DAY).padStart(2, '0')}:00` };
}

/** 카드 원본 → 화면: 지금 상태에 따라 달라지는 것(다음 연구 고르기)을 채운다 */
function alertView(c: CampaignState, a: AlertView): AlertView {
  const out: AlertView = { ...a, body: a.body.slice(), actions: a.actions.slice() };
  if (a.type === 'researchDone') {
    const picks = researchPicks(c);
    if (picks.length > 0) out.picks = picks;
    const status = researchStatusText(c);
    if (status) out.status = status;
  }
  // 상황 사건의 선택지는 지금 가진 재료로 다시 판단한다 (기지에 다녀오면 달라질 수 있다)
  if (a.type === 'incident') out.actions = incidentAlertParts(c)?.actions ?? out.actions;
  return out;
}

/** 메타 월간 보고 → 화면 보고서. 권역 보너스·A 등급 배수 몫은 기본 지원금에 합쳐 보여 준다 */
export function reportView(r: MonthlyReport): MonthlyReportView {
  return {
    month: r.month,
    grade: r.grade,
    baseFunding: r.baseFunding + r.bonusFunding,
    upkeep: r.upkeep,
    scientistsGained: r.scientistsGained,
    engineersGained: r.engineersGained,
    rows: r.rows.map((x) => ({ ...x, panicBefore: clampPanic(x.panicBefore), panicAfter: clampPanic(x.panicAfter) })),
    warnings: r.warnings.slice(),
    ...reportStory(r),
  };
}

const PANIC_TEXT = (d: Record<string, number>): string =>
  Object.entries(d)
    .filter(([, v]) => v !== 0)
    .map(([id, v]) => `${regionName(id)} ${v > 0 ? '+' : ''}${v}`)
    .join(', ');

/** 전략층 사건 → 사건 카드 */
export function strategyAlerts(clock: CommandClock, c: CampaignState, events: readonly StrategyEvent[]): AlertView[] {
  const out: AlertView[] = [];
  const id = (): string => `alert-${clock.nextAlertId++}`;
  const lost: Extract<StrategyEvent, { kind: 'missionIgnored' | 'contactLost' }>[] = [];
  for (const e of reportFirst(events)) {
    switch (e.kind) {
      case 'abduction': {
        const group = c.missions.filter((m) => m.groupId === e.groupId);
        out.push({
          id: id(),
          type: 'abduction',
          title: '납치 사건 — 세 곳 동시 발생',
          body: ['한 곳에만 출격할 수 있다. 나머지 두 곳은 공포가 오른다.'],
          regionId: group[0]?.regionId,
          regionIds: group.flatMap((m) => (m.regionId ? [m.regionId] : [])),
          targetId: e.groupId,
          actions: [
            { id: 'openAbduction', label: '작전실로' },
            { id: 'dismiss', label: '나중에' },
          ],
        });
        break;
      }
      case 'terror': {
        out.push({
          id: id(),
          type: 'terror',
          title: `테러 공격 — ${regionName(e.regionId)}`,
          body: ['실패해도 이 지역은 협약을 떠난다.'],
          regionId: e.regionId,
          targetId: e.missionId,
          actions: missionActions(e.missionId),
        });
        break;
      }
      case 'council': {
        const m = c.missions.find((x) => x.id === e.missionId);
        out.push({
          id: id(),
          type: 'councilMission',
          title: `협약 특수 임무 — ${regionName(e.regionId)}`,
          body: [m?.title ?? '협약이 특수 임무를 요청했다', '성공하면 이 지역 공포 −2.'],
          regionId: e.regionId,
          targetId: e.missionId,
          actions: missionActions(e.missionId),
        });
        break;
      }
      case 'landed': {
        const m = c.missions.find((x) => x.id === e.missionId);
        out.push({
          id: id(),
          type: 'ufoLanded',
          title: `비행체 착륙 — ${regionName(e.regionId)}`,
          body: [m?.title ?? '착륙지 강습', '승무원이 모두 살아 있다. 진압하면 비행체 부품을 온전히 회수한다.'],
          regionId: e.regionId,
          targetId: e.missionId,
          actions: missionActions(e.missionId),
        });
        break;
      }
      case 'rescueMission': {
        out.push({
          id: id(),
          type: 'rescueMission',
          title: `구조 요청 — ${regionName(e.regionId)}`,
          body: [e.urgent ? '출격할 대원이 모자란다. 협약 지원 대원이 함께 간다.' : '구한 사람 가운데 새 대원을 뽑을 수 있다. 놓쳐도 공포는 오르지 않는다.'],
          regionId: e.regionId,
          targetId: e.missionId,
          actions: missionActions(e.missionId),
        });
        break;
      }
      case 'councilRequest': {
        const v = councilRequestViews(c).find((x) => x.id === e.request.id);
        out.push({
          id: id(),
          type: 'councilRequest',
          title: `협약 요청 — ${regionName(e.request.regionId)}`,
          body: [v ? `${v.label} · 기한 ${v.daysLeft}일` : '협약 지역이 물자를 요청했다', v ? `보상: ${v.rewardText}` : ''],
          regionId: e.request.regionId,
          targetId: e.request.id,
          actions: [
            { id: 'openEngineering', label: '정비소로' },
            { id: 'dismiss', label: '나중에' },
          ],
        });
        break;
      }
      case 'requestExpired':
      case 'requestFulfilled':
      case 'staffGained':
        // 요청 만료·납품과 인력 보상은 카드 없이 지나간다 (정비소·디브리핑이 보여 준다)
        break;
      case 'incident':
        out.push(...incidentAlerts(clock, c));
        break;
      case 'incidentLater':
        out.push({ id: id(), type: 'incidentResult', ...incidentLaterParts(c, e), actions: [{ id: 'dismiss', label: '확인' }] });
        break;
      case 'missionAftermath':
        // 귀환 보고 카드가 보여 준다 (returnAlerts)
        break;
      case 'contactLost':
      case 'missionIgnored':
        // 한 번에 놓친 작전은 카드 하나로 묶는다 (아래 lost)
        lost.push(e);
        break;
      case 'resourceMission': {
        const m = c.missions.find((x) => x.id === e.missionId);
        const hints = m ? missionResourceHints(c, m) : [];
        // "채운다"는 받으면 정말 막힌 것이 열리는 재료에만 쓴다. 모자라지만 이것만으로 부족하면 보탬이다
        const fills = hints.filter((h) => h.unlocks).map((h) => h.name);
        const helps = hints.filter((h) => h.short).map((h) => h.name);
        const note = fills.length > 0 ? `지금 모자란 ${withJosa(fills.join('·'), '을')} 채울 수 있다.` : helps.length > 0 ? `지금 모자란 ${helps.join('·')}에 보탬이 된다.` : '놓쳐도 공포는 오르지 않는다.';
        out.push({
          id: id(),
          type: 'resourceMission',
          title: `${e.origin === 'salvage' ? '합금 수집' : '보급품 확보'} — ${regionName(e.regionId)}`,
          // 장소와 보상은 그림과 아래 표가 말한다
          body: [note],
          regionId: e.regionId,
          targetId: e.missionId,
          actions: missionActions(e.missionId),
        });
        break;
      }
      case 'satelliteBuilt':
        out.push({
          id: id(),
          type: 'manufactureDone',
          title: '제작 완료 — 정찰 위성',
          body: [`위성 ${e.quantity}기가 재고에 들어왔다.`, '지도에서 지역을 고르고 위성을 발사한다.'],
          pics: ['item:satellite'],
          actions: [{ id: 'dismiss', label: '확인' }],
        });
        break;
      case 'satelliteOnline':
        out.push({
          id: id(),
          type: 'satelliteOnline',
          title: '위성 궤도 진입',
          body: [`${regionName(e.regionId)} 상공 감시 시작`, '이 지역의 비행체를 탐지하고 다음 보고부터 지원금이 들어온다.'],
          pics: ['item:satellite'],
          regionId: e.regionId,
          actions: [{ id: 'dismiss', label: '확인' }],
        });
        break;
      case 'satelliteLost':
        out.push({
          id: id(),
          type: 'satelliteLost',
          title: '위성 신호 끊김',
          body: [`${regionName(e.regionId)} 위성이 파괴되었다.`, '이 지역 공포 +2, 같은 권역 +1.'],
          pics: ['item:satellite'],
          regionId: e.regionId,
          actions: [{ id: 'dismiss', label: '확인' }],
        });
        break;
      case 'regionLeft':
        out.push({
          id: id(),
          type: 'regionLeft',
          title: `협약 이탈 — ${regionName(e.regionId)}`,
          body: [e.cause === 'terror' ? '테러를 막지 못해 이 지역이 협약을 떠났다.' : '공포를 견디지 못한 이 지역이 협약을 떠났다.', `이탈 ${c.strategy.regions.filter((r) => r.left).length} / ${strategyOverview(c).regionsLeftLimit}`],
          regionId: e.regionId,
          ...(e.cause === 'panic' ? { monthEnd: true } : {}),
          actions: [{ id: 'dismiss', label: '확인' }],
        });
        break;
      case 'monthlyReport': {
        const r = e.report;
        const total = r.baseFunding + r.regionFunding + r.bonusFunding;
        out.push({
          id: id(),
          type: 'monthlyReport',
          title: `${r.month}개월 차 협약 보고`,
          body: [`평가 ${r.grade} · 지원금 ${total} − 유지비 ${r.upkeep} = ${r.net >= 0 ? '+' : ''}${r.net}`, r.leftRegions.length > 0 ? `이탈: ${r.leftRegions.map(regionName).join(', ')}` : '이번 달 이탈 지역 없음'],
          actions: [{ id: 'dismiss', label: '확인' }],
        });
        break;
      }
      case 'campaignLost':
        out.push({
          id: id(),
          type: 'campaignLost',
          title: '방위 협약 붕괴',
          body: [`협약 지역 ${strategyOverview(c).regionsLeftLimit}곳이 이탈했다.`, '본부는 지원을 잃고 작전이 종료된다. 캠페인 패배.'],
          actions: [{ id: 'dismiss', label: '타이틀로' }],
        });
        break;
    }
  }
  if (lost.length > 0) {
    const what: Record<string, string> = { abduction: '납치', terror: '테러', council: '협약 특수 임무', landed: '착륙지' };
    const onlyContacts = lost.every((e) => e.kind === 'contactLost');
    const missed = lost.find((e) => e.kind === 'missionIgnored');
    out.push({
      id: id(),
      type: 'missionLost',
      title: onlyContacts ? `놓친 비행체 — ${lost.map((e) => regionName(e.regionId)).join(', ')}` : lost.length === 1 ? `작전 기회 상실 — ${regionName(lost[0].regionId)}` : `작전 기회 상실 ${lost.length}건`,
      body: [lost.map((e) => `${e.kind === 'contactLost' ? '비행체' : (what[e.origin] ?? '작전')} · ${regionName(e.regionId)}`).join(', ')],
      news: eventNews(c, events).lost,
      ...(missed ? { sceneId: missed.missionId } : {}),
      regionId: lost[0].regionId,
      regionIds: lost.map((e) => e.regionId),
      actions: [{ id: 'dismiss', label: '확인' }],
    });
  }
  return out.map((a) => withVoice(a));
}

/** 공포 변화 텍스트. 예: "북미 동부 −2" */
export function panicChangeText(d: Record<string, number>): string {
  return PANIC_TEXT(d);
}

/** 하루 경과 결과 → 사건 카드 */
export function dayAlerts(
  clock: CommandClock,
  r: { completed: readonly string[]; foundryCompleted: readonly string[]; enhanceCompleted?: readonly EnhanceJob[]; recruitsArrived?: readonly SoldierRecord[]; baseEvents: readonly BaseEvent[] },
  c?: CampaignState,
): AlertView[] {
  const out: AlertView[] = [];
  const id = (): string => `alert-${clock.nextAlertId++}`;
  for (const rid of r.completed) {
    const def = findResearch(rid);
    out.push({
      id: id(),
      type: 'researchDone',
      title: '연구 완료',
      body: [def?.name ?? rid, ...(def?.report ?? [])],
      voice: voiceFor(def?.kind === 'autopsy' ? 'autopsyDone' : def?.kind === 'interrogation' ? 'interrogationDone' : 'researchDone', rid),
      targetId: rid,
      actions: [
        { id: 'openResearch', label: '연구실로' },
        { id: 'dismiss', label: '확인' },
      ],
    });
  }
  for (const fid of r.foundryCompleted) {
    const project = findFoundryProject(fid);
    out.push({
      id: id(),
      type: 'manufactureDone',
      title: '개량 완료',
      body: [project?.name ?? fid, project ? withCellText(project).description : '', '효과가 다음 작전부터 적용된다.'].filter((t) => t !== ''),
      voice: voiceFor('foundryDone', fid),
      pics: [`item:${fid}`],
      actions: [
        { id: 'openEngineering', label: '정비소로' },
        { id: 'dismiss', label: '확인' },
      ],
    });
  }
  for (const job of c ? (r.enhanceCompleted ?? []) : []) {
    const t = enhanceResultText(c!, job);
    if (!t) continue;
    out.push({
      id: id(),
      type: 'enhanceDone',
      title: '강화 완료',
      body: [t.name, t.result, t.detail].filter((x) => x !== ''),
      voice: voiceFor('enhanceDone', job.soldierId),
      pics: [`soldier:${job.soldierId}`],
      targetId: job.soldierId,
      actions: [
        { id: 'openBarracks', label: '병영으로' },
        { id: 'dismiss', label: '확인' },
      ],
    });
  }
  for (const s of r.recruitsArrived ?? []) {
    out.push({
      id: id(),
      type: 'recruitArrived',
      title: '신병 도착',
      body: [s.name, '모집에 응한 신병이다. 지금은 예비 인원이다.'],
      voice: voiceFor('recruitArrived', s.id),
      pics: [`soldier:${s.id}`],
      targetId: s.id,
      actions: [
        { id: 'openBarracks', label: '병영으로' },
        { id: 'dismiss', label: '확인' },
      ],
    });
  }
  for (const e of r.baseEvents) {
    if (e.kind === 'built') {
      out.push({
        id: id(),
        type: 'facilityDone',
        title: '시설 완공',
        body: [facilityDef(e.facility).name, '기지 건설의 단면도에서 확인할 수 있다.'],
        pics: [`facility:${e.facility}`],
        actions: [
          { id: 'openBase', label: '기지 건설로' },
          { id: 'dismiss', label: '확인' },
        ],
      });
    } else if (e.kind === 'excavated') {
      out.push({
        id: id(),
        type: 'excavationDone',
        title: '굴착 완료',
        body: [`지하 ${e.floor}층 칸을 쓸 수 있다.`],
        actions: [
          { id: 'openBase', label: '기지 건설로' },
          { id: 'dismiss', label: '확인' },
        ],
      });
    }
  }
  return out;
}

/**
 * 감시 진행: hours 만큼 캠페인 시계(메타 c.hour)를 흘린다. 자정이나 미션 시한마다 메타 passHours 로 끊어 진행하고,
 * 사건(완료·시한 초과)이 나오면 그 시각에서 멈춘다(running = false, alerts 추가). 바뀐 캠페인을 돌려준다(저장은 소유자).
 */
/**
 * 새 스토리 작전 카드: 관문이 채워지면 메타 refreshMissions 가 스토리 작전을 바로 넣는다 (strategy-layer a51a69c).
 * before = 진행 전 캠페인. 진행 뒤 새로 생긴 story 작전마다 카드 하나.
 */
export function newStoryAlerts(clock: CommandClock, before: CampaignState, after: CampaignState): AlertView[] {
  const had = new Set(before.missions.map((m) => m.id));
  return after.missions
    .filter((m) => m.story && !had.has(m.id))
    .map((m) => {
      const chapter = storyChapter(m);
      const regionId = missionPinRegion(after, m);
      return withVoice({
        id: `alert-${clock.nextAlertId++}`,
        type: 'storyMission' as const,
        title: `스토리 작전${chapter !== undefined ? ` ${chapter}장` : ''} — ${m.title}`,
        body: ['준비가 되면 브리핑을 열고 출격한다.'],
        regionId,
        targetId: m.id,
        actions: missionActions(m.id),
      });
    });
}

/** 편대 자리가 새로 열렸을 때의 카드 (19 문서 8절). 누르면 격납고의 편대 짜기로 간다. 열리지 않았으면 빈 목록 */
export function wingAlerts(clock: CommandClock, before: CampaignState, after: CampaignState): AlertView[] {
  const n = openedWingSlot(before, after);
  if (n === null) return [];
  const gap = wingGaps(after)[0];
  return [
    withVoice({
      id: `alert-${clock.nextAlertId++}`,
      type: 'wingSlotOpen' as const,
      title: `편대 자리가 열렸다 — 이제 ${n}기까지`,
      body: [n === 2 ? '첫 모선을 격추했다. 다음 요격부터 동료 한 기가 함께 난다.' : '비행체 기술 분석을 마쳤다. 다음 요격부터 세 기가 함께 난다.', ...(gap ? [`${gap.text}. ${gap.fix}.`] : ['앞에 설 기체와 동료를 격납고에서 미리 정해 둔다.'])],
      actions: [
        { id: 'openHangar', label: '편대 짜러 가기' },
        { id: 'dismiss', label: '나중에' },
      ],
    }),
  ];
}

/** 월말 평가 며칠 전에 이탈 위험을 알리는가 [잠정] */
export const PANIC_WARNING_DAYS = 5;

/**
 * 공포가 높은 지역의 월말 전망 (규칙: meta/strategy/report.ts). 위성이 지키는 지역은 판정 전에 공포가 내려가 떠나지 않는다.
 * 돌보지 않은 곳은 반드시 떠나지만 한 달에 떠나는 수에 상한이 있고 판정 순서를 섞으므로, 곳마다는 "가장 크다"까지만 말한다
 */
function leaveOutlook(r: CampaignState['strategy']['regions'][number]): string {
  if (r.panic < 5) return '한 번 더 흔들리면 위험하다.';
  if (r.satellite === 'active') return '위성이 지키는 동안은 떠나지 않는다.';
  if (r.satellite === 'launching') return '올린 위성이 평가 전에 궤도에 들면 버틴다.';
  return r.neglected ? '돌보지 않은 곳. 떠날 위험이 가장 크다.' : '떠날지 남을지 반반이다.';
}

/** 월말 평가 전 이탈 경고 (결정 74): 달마다 한 번, 공포 4 이상인 지역이 있을 때. 대응할 시간이 남은 때 알려 준다 */
export function panicWarningAlerts(clock: CommandClock, before: CampaignState, after: CampaignState): AlertView[] {
  const mark = 30 - PANIC_WARNING_DAYS;
  const passed = (day: number): number => Math.floor((day - mark) / 30);
  if (passed(after.day) === passed(before.day) || campaignLost(after)) return [];
  const risky = after.strategy.regions.filter((r) => !r.left && r.panic >= 4).sort((a, b) => b.panic - a.panic || Number(b.neglected) - Number(a.neglected));
  if (risky.length === 0) return [];
  const days = 30 - (after.day % 30);
  return [
    withVoice({
      id: `alert-${clock.nextAlertId++}`,
      type: 'panicWarning',
      title: `이탈 위험 — 월말 평가까지 ${days}일`,
      // 어느 지역인지는 아래 줄마다 나온다
      body: [`공포 5로 평가를 맞으면 협약을 떠날 수 있다. 한 달에 많아야 ${monthlyLeaveCap(after)}곳이 떠난다. 위성을 올리거나 그 지역 작전에 성공하면 공포가 내려간다.`],
      news: risky.map((r) => ({
        tone: 'bad' as const,
        text: leaveOutlook(r),
        shifts: [{ regionId: r.id, name: regionName(r.id), before: clampPanic(r.panic), after: clampPanic(r.panic) }],
      })),
      regionId: risky[0].id,
      regionIds: risky.map((r) => r.id),
      actions: [
        { id: 'openMission', label: '작전실로' },
        { id: 'dismiss', label: '확인' },
      ],
    }),
  ];
}

/** 서둘러 끝낸 일의 보고 (결정 118): 시간이 흘러 끝난 것과 같은 카드·소식으로 올린다 */
export function rushAlerts(clock: CommandClock, before: CampaignState, after: CampaignState, done: RushDone): AlertView[] {
  return [...strategyAlerts(clock, after, done.strategyEvents), ...dayAlerts(clock, done, after), ...craftAlerts(clock, before, after), ...newStoryAlerts(clock, before, after)];
}

/** 시간이 흐른 뒤 요격기 쪽 카드: 정비 완료·새 기체 도착 */
function craftAlerts(clock: CommandClock, before: CampaignState, after: CampaignState): AlertView[] {
  const repairing = new Set(before.interceptors.filter((i) => i.status !== 'ready').map((i) => i.id));
  const owned = new Set(before.interceptors.map((i) => i.id));
  return [
    ...after.interceptors.filter((i) => repairing.has(i.id) && i.status === 'ready').map((i) => repairAlert(clock, i.name)),
    ...after.interceptors.filter((i) => !owned.has(i.id)).map((i) => craftArrivedAlert(clock, i.name, pilotOf(after, i.id)?.callsign ?? null)),
  ];
}

/**
 * 귀환 보고 (결정 74): 작전에 나간 동안(12시간) 벌어진 일을 지휘소 카드로 만든다. 예전에는 이 사건들이 화면에 나오지 않았다.
 * 순서: 스토리 상황 글 → 다녀온 곳과 고르지 않은 곳 → 그동안 생긴 전략 사건 → 기지 완료 보고 → 새 비행체 → 새 스토리 작전 → 이탈 경고.
 */
export function returnAlerts(clock: CommandClock, before: CampaignState, after: CampaignState, d: MissionDebrief, offer: MissionOffer): AlertView[] {
  const out: AlertView[] = [];
  const brief = d.storyAdvanced ? STORY_BRIEFS[after.storyProgress] : undefined;
  if (brief) {
    out.push({
      id: `alert-${clock.nextAlertId++}`,
      type: 'storyBrief',
      title: brief.title,
      body: brief.body.slice(),
      voice: { who: SPEAKERS[brief.who], line: brief.line, id: brief.who },
      art: `story-${after.storyProgress}`,
      tags: { title: '다음 할 일', items: [brief.next] },
      actions: [{ id: 'dismiss', label: '확인' }],
    });
  }
  const news = eventNews(after, d.strategyEvents, d.leftBehind);
  if (news.visited.length + news.left.length > 0) {
    const won = d.outcome === 'success';
    out.push({
      id: `alert-${clock.nextAlertId++}`,
      type: 'missionAftermath',
      title: news.left.length > 0 ? '한 곳을 고른 결과' : `작전 이후 — ${regionName(offer.regionId)}`,
      body: [`「${offer.title}」 ${won ? '성공' : d.outcome === 'aborted' ? '철수' : '실패'}`, ...(news.left.length > 0 ? [`부대가 한 곳에 있는 동안 나머지 ${news.left.length}곳은 스스로 버텨야 했다.`] : [])],
      sceneId: offer.id,
      news: [...news.visited, ...news.left],
      ...(offer.regionId ? { regionId: offer.regionId } : {}),
      regionIds: [offer.regionId, ...d.leftBehind.map((l) => l.regionId)].filter((x): x is string => x !== undefined),
      actions: [{ id: 'dismiss', label: '확인' }],
    });
  }
  out.push(
    ...strategyAlerts(clock, after, d.strategyEvents),
    ...dayAlerts(clock, { completed: d.researchCompleted, foundryCompleted: d.foundryCompleted, enhanceCompleted: d.enhanceCompleted, recruitsArrived: d.recruitsArrived, baseEvents: d.baseEvents }, after),
    ...wingAlerts(clock, before, after),
    ...craftAlerts(clock, before, after),
    ...d.newContacts.map((k) => contactAlert(clock, after, k)),
    // 실패·철수로 다시 목록에 오른 같은 스토리 작전은 새 소식이 아니다
    ...newStoryAlerts(clock, before, after).filter((a) => !offer.story || after.missions.find((m) => m.id === a.targetId)?.chapterId !== offer.chapterId),
    ...panicWarningAlerts(clock, before, after),
  );
  return out;
}

export function advanceCommand(c: CampaignState, clock: CommandClock, hours: number): { campaign: CampaignState; daysPassed: number } {
  const total = clock.carry + Math.max(0, Number.isFinite(hours) ? hours : 0);
  let left = Math.floor(total);
  clock.carry = total - left;
  let campaign = c;
  let daysPassed = 0;
  // 패배한 캠페인은 시간이 흐르지 않는다
  if (campaignLost(c)) {
    clock.running = false;
    clock.carry = 0;
    clock.hourOfDay = c.hour;
    return { campaign, daysPassed };
  }
  while (left > 0) {
    // 다음 끊는 시각: 자정 또는 가장 가까운 미션 시한
    const now = nowHour(campaign);
    let step = Math.min(left, HOURS_PER_DAY - campaign.hour);
    const incident = nextIncidentHour(campaign);
    if (incident !== null && incident > now) step = Math.min(step, incident - now);
    for (const m of campaign.missions) if (m.expiresAtHour !== undefined && m.expiresAtHour > now) step = Math.min(step, m.expiresAtHour - now);
    left -= step;
    const r = passHours(campaign, step);
    if (!r.ok) break;
    const prev = campaign;
    campaign = r.campaign;
    daysPassed += r.daysPassed;
    clock.finished = addFinished(clock.finished, finishedBetween(prev, campaign));
    const alerts = [
      ...strategyAlerts(clock, campaign, r.strategyEvents),
      ...dayAlerts(clock, r, campaign),
      ...wingAlerts(clock, prev, campaign),
      ...craftAlerts(clock, prev, campaign),
      ...r.newContacts.map((k) => contactAlert(clock, campaign, k)),
      ...newStoryAlerts(clock, prev, campaign),
      ...panicWarningAlerts(clock, prev, campaign),
    ];
    // 가벼운 소식만 왔으면 멈추지 않고 계속 흘린다 (결정 74)
    if (deliver(clock, nowHour(campaign), alerts)) {
      clock.running = false;
      clock.carry = 0;
      break;
    }
  }
  clock.hourOfDay = campaign.hour + clock.carry;
  return { campaign, daysPassed };
}
