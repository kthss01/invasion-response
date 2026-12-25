// 목업 상황판: 메타(전략층 규칙)가 올라오기 전 지휘소 화면 개발·검증용. 실제 규칙이 아니며 수치는 모두 임의 [잠정]이다.
// 구조는 메타가 할 일을 흉내 낸다: 절대 시각으로 된 내부 상태 → buildVm() → 7.7 CommandViewModel.
// 메타 쪽 "캠페인 상태 → CommandViewModel" 변환 함수를 만들 때 buildVm 을 본보기로 쓸 수 있다.
// 권역·지역 구성은 04 문서 3.2 표(5권역 × 3지역)를 따른다. 결정적으로 만든다(Math.random 미사용).
// 개발·E2E 빌드의 검증 훅(preview.ts)과 단위 테스트에서만 불러온다.
import type { MissionKind } from '../../squad/contract';
import { lonLatToMap } from './geo';
import {
  DEFAULT_SHORTCUTS,
  HOURS_PER_DAY,
  HOURS_PER_MONTH,
  clampPanic,
  makeClock,
  type AlertView,
  type AreaView,
  type CommandActionId,
  type CommandViewModel,
  type MissionOrigin,
  type MonthlyReportRow,
  type MonthlyReportView,
  type PanicLevel,
  type RegionId,
  type ReportGrade,
  type SatelliteState,
  type ScheduledKind,
  type ShortcutId,
  type ShortcutView,
  type UfoClass,
  type UfoPurpose,
} from './model';

const H = (day: number, hh: number, month = 1): number => (month - 1) * HOURS_PER_MONTH + (day - 1) * HOURS_PER_DAY + hh;

/** 목업 시작 시각: 1개월 차 3일 08:00 */
export const MOCK_START_HOUR = H(3, 8);

// ---------- 내부 상태 (절대 시각) ----------

export interface MockArea {
  id: string;
  name: string;
  bonusName: string;
  bonusDesc: string;
  startArea: boolean;
}

interface MockRegion {
  id: RegionId;
  area: string;
  name: string;
  panic: PanicLevel;
  satellite: SatelliteState;
  left: boolean;
  neglected: boolean;
  funding: number;
  mapX: number;
  mapY: number;
}

interface MockContact {
  id: string;
  ufoClass: UfoClass;
  ufoName: string;
  regionId: RegionId;
  purpose: UfoPurpose;
  endsAt: number;
  heading: number;
}

interface MockPin {
  id: string;
  origin: MissionOrigin;
  kind: MissionKind;
  title: string;
  regionId: RegionId;
  expiresAt: number | null;
  rewardsText: string[];
  groupId?: string;
  /** 브리핑 (결정 49) */
  difficulty?: 1 | 2 | 3;
  chapter?: number;
  site?: string;
}

interface MockScheduled {
  id: string;
  kind: ScheduledKind;
  label: string;
  at: number;
}

/** 목업 사건 (내부 타임라인). 발생하면 AlertView 로 바뀐다 */
export type MockEvent = { id: string; at: number } & (
  | { kind: 'satelliteOnline'; regionId: RegionId }
  | { kind: 'ufoDetected'; contact: MockContact }
  | { kind: 'researchDone'; name: string; unlocks: string }
  | { kind: 'abduction'; groupId: string; pins: MockPin[] }
  | { kind: 'manufactureDone'; name: string; quantity: number }
  | { kind: 'woundHealed'; soldiers: string[] }
  | { kind: 'monthlyReport'; month: number }
);

export interface CommandMockState {
  hour: number;
  running: boolean;
  funds: number;
  scientists: number;
  engineers: number;
  satStock: number;
  satCapacity: number;
  alienStage: number;
  areas: MockArea[];
  regions: MockRegion[];
  contacts: MockContact[];
  pins: MockPin[];
  scheduled: MockScheduled[];
  alerts: AlertView[];
  report: MonthlyReportView | null;
  timeline: MockEvent[];
  fired: Set<string>;
  /** 요격 지시 기록 (contactId) */
  intercepts: string[];
  /** 열린 기지 화면 기록 (바로가기·사건 행동) */
  opened: string[];
  /** 위성 발사 기록 (regionId) */
  launches: RegionId[];
  /** 이번 달 부정 사건 수 (평가 등급용) */
  negatives: number;
  exits: number;
}

/** 권역 가안 (04 3절) [잠정]. 앱 통합의 과도기 지휘소(src/app/commandAdapter.ts)도 이 표를 쓴다 */
export const AREAS: MockArea[] = [
  { id: 'area_na', name: '북미', bonusName: '공동 연구망', bonusDesc: '연구동·공작동 건설비 50%', startArea: false },
  { id: 'area_sa', name: '남미', bonusName: '생체 해석 공조', bonusDesc: '해부·심문 즉시 완료', startArea: false },
  { id: 'area_eu', name: '유럽', bonusName: '장교 교류 협정', bonusDesc: '장교 훈련 시설·개량 공방 건설비 50%', startArea: false },
  { id: 'area_afme', name: '아프리카·중동', bonusName: '항공 지원 협정', bonusDesc: '요격기·부품 제작비 50%', startArea: false },
  { id: 'area_apac', name: '아시아·태평양', bonusName: '재정 분담 협정', bonusDesc: '월 지원금 +30%', startArea: true },
];

export type RegionSeed = [id: string, area: string, name: string, panic: number, funding: number, lon: number, lat: number];

/** 지역 위치는 경위도로 적고 lonLatToMap 으로 정규화한다 */
export const REGION_SEEDS: RegionSeed[] = [
  ['na-west', 'area_na', '북미 서부', 1, 40, -114, 46],
  ['na-east', 'area_na', '북미 동부', 2, 60, -82, 42],
  ['central-am', 'area_na', '중미', 1, 20, -98, 21],
  ['sa-north', 'area_sa', '남미 북부', 1, 20, -64, 1],
  ['sa-east', 'area_sa', '남미 동부', 2, 40, -45, -12],
  ['sa-south', 'area_sa', '남미 남부', 1, 20, -66, -34],
  ['eu-west', 'area_eu', '서유럽', 1, 60, 2, 46],
  ['eu-north', 'area_eu', '북유럽', 0, 40, 18, 63],
  ['eu-east', 'area_eu', '동유럽', 3, 30, 38, 53],
  ['af-north', 'area_afme', '북아프리카', 2, 20, 12, 20],
  ['mideast', 'area_afme', '중동', 3, 40, 48, 27],
  ['af-south', 'area_afme', '남아프리카', 1, 30, 25, -18],
  ['asia-east', 'area_apac', '동아시아', 1, 60, 116, 42],
  ['asia-south', 'area_apac', '남아시아', 2, 40, 84, 21],
  ['oceania', 'area_apac', '오세아니아', 0, 30, 134, -24],
];

export const MOCK_HQ: RegionId = 'asia-east';
export const MOCK_INTERCEPTOR = '송골매-1';

const abductionPins = (at: number): MockPin[] => [
  { id: 'pin-abd-1', origin: 'abduction', kind: 'rescue', regionId: 'sa-east', title: '항구 도시 실종 신고', rewardsText: ['과학자 +2'], expiresAt: at + 24, groupId: 'abd-1' },
  { id: 'pin-abd-2', origin: 'abduction', kind: 'rescue', regionId: 'af-north', title: '사막 정착촌 납치', rewardsText: ['자금 +60'], expiresAt: at + 24, groupId: 'abd-1' },
  { id: 'pin-abd-3', origin: 'abduction', kind: 'rescue', regionId: 'eu-east', title: '국경 마을 습격', rewardsText: ['기술자 +2'], expiresAt: at + 24, groupId: 'abd-1' },
];

/** 목업 사건 타임라인 (시각 순). 월간 보고는 6개월 치를 미리 둔다 */
export function createMockTimeline(): MockEvent[] {
  const events: MockEvent[] = [
    { id: 'ev-sat-na-east', kind: 'satelliteOnline', at: H(3, 14), regionId: 'na-east' },
    {
      id: 'ev-ufo-1',
      kind: 'ufoDetected',
      at: H(5, 2),
      contact: { id: 'ufo-1', ufoClass: 'scoutSmall', ufoName: '소형 정찰선', regionId: 'eu-west', purpose: 'scout', endsAt: H(5, 8), heading: 0.3 },
    },
    { id: 'ev-research-1', kind: 'researchDone', at: H(6, 10), name: '외계 합금 구조 분석', unlocks: '합금 방탄판 제작 해금' },
    { id: 'ev-abduction-1', kind: 'abduction', at: H(8, 7), groupId: 'abd-1', pins: abductionPins(H(8, 7)) },
    { id: 'ev-craft-1', kind: 'manufactureDone', at: H(10, 20), name: '합금 방탄판', quantity: 2 },
    { id: 'ev-wound-1', kind: 'woundHealed', at: H(13, 12), soldiers: ['윤하린 상병', '배준호 일병'] },
    {
      id: 'ev-ufo-2',
      kind: 'ufoDetected',
      at: H(18, 3),
      contact: { id: 'ufo-2', ufoClass: 'abductor', ufoName: '납치선', regionId: 'na-east', purpose: 'land', endsAt: H(18, 11), heading: 2.6 },
    },
  ];
  for (let m = 1; m <= 6; m++) events.push({ id: `ev-report-${m}`, kind: 'monthlyReport', at: m * HOURS_PER_MONTH, month: m });
  return events;
}

function scheduledFrom(timeline: MockEvent[], fromHour: number): MockScheduled[] {
  const month = Math.floor(fromHour / HOURS_PER_MONTH) + 1;
  const out: MockScheduled[] = [];
  for (const e of timeline) {
    if (e.at < fromHour) continue;
    if (e.kind === 'researchDone') out.push({ id: e.id, kind: 'research', label: e.name, at: e.at });
    else if (e.kind === 'manufactureDone') out.push({ id: e.id, kind: 'manufacture', label: `${e.name} ×${e.quantity}`, at: e.at });
    else if (e.kind === 'woundHealed') out.push({ id: e.id, kind: 'recruit', label: `부상 대원 ${e.soldiers.length}명 복귀`, at: e.at });
    else if (e.kind === 'satelliteOnline') out.push({ id: e.id, kind: 'satellite', label: `${REGION_SEEDS.find((r) => r[0] === e.regionId)?.[2] ?? e.regionId} 위성 궤도 진입`, at: e.at });
    else if (e.kind === 'monthlyReport' && e.month === month) out.push({ id: e.id, kind: 'report', label: '월간 협약 보고', at: e.at });
  }
  return out;
}

export function createMockCommand(): CommandMockState {
  const timeline = createMockTimeline();
  return {
    hour: MOCK_START_HOUR,
    running: false,
    funds: 420,
    scientists: 8,
    engineers: 6,
    satStock: 1,
    satCapacity: 4,
    alienStage: 2,
    areas: AREAS.map((a) => ({ ...a })),
    regions: REGION_SEEDS.map(([id, area, name, panic, funding, lon, lat]) => ({
      id,
      area,
      name,
      panic: clampPanic(panic),
      satellite: id === MOCK_HQ || id === 'eu-west' ? 'active' : id === 'na-east' ? 'launching' : 'none',
      left: false,
      neglected: false,
      funding,
      ...lonLatToMap(lon, lat),
    })),
    contacts: [],
    pins: [
      // 스토리 작전은 본부가 아닌 지역에 뜬다 (결정 49). 북쪽 끝(북유럽) 핀이 잘리지 않는지도 이 핀으로 본다
      { id: 'pin-story-2', origin: 'story', kind: 'recover', regionId: 'eu-north', title: '추락 지점', rewardsText: ['외계 합금 +30'], expiresAt: null, difficulty: 1, chapter: 2, site: '추락 현장' },
      { id: 'pin-crash-0', origin: 'crash', kind: 'recover', regionId: 'oceania', title: '정찰선 추락지', rewardsText: ['비행체 핵심 부품 +1'], expiresAt: H(4, 20), difficulty: 2 },
    ],
    scheduled: scheduledFrom(timeline, MOCK_START_HOUR),
    alerts: [],
    report: null,
    timeline,
    fired: new Set(),
    intercepts: [],
    opened: [],
    launches: [],
    negatives: 0,
    exits: 0,
  };
}

// ---------- 내부 상태 → 7.7 뷰 모델 ----------

function shortcuts(s: CommandMockState): ShortcutView[] {
  const has = (k: ScheduledKind): boolean => s.scheduled.some((q) => q.kind === k);
  const pins = s.pins.length;
  const notes: Partial<Record<ShortcutId, Partial<ShortcutView>>> = {
    build: { note: '공사 2' },
    ops: { note: pins > 0 ? `작전 ${pins}` : undefined, alert: s.pins.some((p) => p.expiresAt !== null) },
    barracks: has('recruit') ? { note: '부상 2' } : { note: '진급 1', alert: true },
    engineering: { note: has('manufacture') ? '제작 중' : '대기' },
    lab: has('research') ? { note: '연구 중' } : { note: '과제 없음', alert: true },
    hangar: { note: '대기 1기' },
  };
  return DEFAULT_SHORTCUTS.map((d) => ({ ...d, ...notes[d.id] }));
}

/** 내부 상태 → 화면 뷰 모델 (메타 변환 함수의 본보기) */
export function buildVm(s: CommandMockState): CommandViewModel {
  const left = (at: number): number => at - s.hour;
  const areas: AreaView[] = s.areas.map((a) => {
    const rs = s.regions.filter((r) => r.area === a.id);
    const covered = rs.filter((r) => r.satellite === 'active' && !r.left).length;
    return { ...a, covered, total: rs.length, bonusActive: a.startArea || (covered === rs.length && rs.length > 0) };
  });
  return {
    clock: makeClock(s.hour),
    running: s.running,
    funds: s.funds,
    scientists: s.scientists,
    engineers: s.engineers,
    satellites: {
      active: s.regions.filter((r) => r.satellite === 'active' && !r.left).length,
      launching: s.regions.filter((r) => r.satellite === 'launching').length,
      capacity: s.satCapacity,
      inStock: s.satStock,
    },
    regionsLeft: s.regions.filter((r) => r.left).length,
    regionsLeftLimit: 7,
    alienStage: s.alienStage,
    areas,
    regions: s.regions.map((r) => ({ ...r })),
    contacts: s.contacts.map((c) => ({
      id: c.id,
      ufoClass: c.ufoClass,
      ufoName: c.ufoName,
      regionId: c.regionId,
      purpose: c.purpose,
      hoursLeft: left(c.endsAt),
      bossHpFrac: 1,
      interceptable: true,
      heading: c.heading,
    })),
    missions: s.pins.map((p) => ({
      id: p.id,
      origin: p.origin,
      kind: p.kind,
      title: p.title,
      regionId: p.regionId,
      hoursLeft: p.expiresAt === null ? null : left(p.expiresAt),
      rewardsText: p.rewardsText.slice(),
      groupId: p.groupId,
      panicIfIgnored: p.origin === 'abduction' ? abductionPenalty(s, p.regionId) : {},
      ...(p.difficulty ? { difficulty: p.difficulty } : {}),
      ...(p.chapter ? { chapter: p.chapter } : {}),
      ...(p.site ? { site: p.site } : {}),
    })),
    alerts: s.alerts.map((a) => ({ ...a, body: a.body.slice(), actions: a.actions.slice() })),
    scheduled: s.scheduled
      .slice()
      .sort((a, b) => a.at - b.at)
      .map((q) => ({ id: q.id, kind: q.kind, label: q.label, hoursLeft: left(q.at) })),
    orgName: '방위 협약 직속 대응 본부 [가칭]',
    baseName: '전진 작전 기지 「등대」',
    hqRegionId: MOCK_HQ,
    alienStageMax: 8,
    shortcuts: shortcuts(s),
    hq: {
      notices: ['개량 완료: 정밀 회수 기법'],
      finished: [{ id: 'analysis:alloy', name: '외계 합금 분석' }],
      todos: [{ id: 'promotion', text: '능력 선택 대기 1명', detail: '진급한 대원의 새 능력을 고른다', go: 'barracks' }],
      alerts: s.regions.filter((r) => !r.left && r.panic >= 4).map((r) => ({ id: `panic:${r.id}`, tone: r.panic >= 5 ? ('risk' as const) : ('caution' as const), text: `${r.name} 공포 ${r.panic} / 5`, regionId: r.id })),
    },
    report: s.report,
  };
}

/** 납치 방치 시 공포 변화: 그 지역 +2, 같은 권역 나머지 +1 (3.3) */
function abductionPenalty(s: CommandMockState, regionId: RegionId): Partial<Record<RegionId, number>> {
  const r = s.regions.find((x) => x.id === regionId);
  const out: Partial<Record<RegionId, number>> = { [regionId]: 2 };
  if (r) for (const o of s.regions) if (o.area === r.area && o.id !== regionId && !o.left) out[o.id] = 1;
  return out;
}

function bumpPanic(s: CommandMockState, regionId: RegionId, own: number, areaRest: number): void {
  const r = s.regions.find((x) => x.id === regionId);
  if (!r) return;
  for (const o of s.regions) {
    if (o.left) continue;
    if (o.id === regionId) o.panic = clampPanic(o.panic + own);
    else if (o.area === r.area && areaRest !== 0) o.panic = clampPanic(o.panic + areaRest);
  }
}

const regionName = (s: CommandMockState, id: RegionId): string => s.regions.find((r) => r.id === id)?.name ?? id;

// ---------- 감시 진행 ----------

export interface ScanStep {
  hour: number;
  event: MockEvent | null;
}

/**
 * 시간을 hours 만큼 진행한다. 진행 구간 (from, from + hours] 안의 첫 사건에서 멈춘다.
 * 이미 처리한 사건(fired)은 건너뛴다. 사건 순서는 (시각, 목록 순서)로 정한다. 난수를 쓰지 않는다.
 * (7.7: "사건이 생기면 그 시각에서 정확히 멈춘다(메타가 다음 사건 시각까지만 진행)")
 */
export function advanceScan(from: number, hours: number, timeline: readonly MockEvent[], fired: ReadonlySet<string>): ScanStep {
  const to = from + Math.max(0, hours);
  let next: MockEvent | null = null;
  for (const e of timeline) {
    if (fired.has(e.id) || e.at > to) continue;
    if (!next || e.at < next.at) next = e;
  }
  return next ? { hour: Math.max(from, next.at), event: next } : { hour: to, event: null };
}

/** 목업 월간 보고: 위성 지역 공포 4 이상 −1(확률 판정 대신 고정), 공포 5 + 방치 지역 이탈, 지원금 정산 */
function buildReport(s: CommandMockState, month: number): MonthlyReportView {
  const rows: MonthlyReportRow[] = [];
  let leftNow = 0;
  for (const r of s.regions) {
    if (r.left) continue;
    const before = r.panic;
    const sat = r.satellite === 'active';
    if (sat && r.panic >= 4) r.panic = clampPanic(r.panic - 1);
    const leaving = r.panic === 5 && r.neglected;
    if (leaving) {
      r.left = true;
      leftNow++;
      r.satellite = 'none';
    }
    rows.push({ regionId: r.id, panicBefore: before, panicAfter: r.panic, funding: sat && !leaving ? r.funding : 0, satellite: sat, left: leaving });
    r.neglected = false;
  }
  const negatives = s.negatives + leftNow;
  const grades: ReportGrade[] = ['A', 'B', 'C', 'D', 'F'];
  let gi = negatives === 0 ? 0 : negatives === 1 ? 1 : negatives <= 3 ? 2 : negatives <= 5 ? 3 : 4;
  if (leftNow >= 2) gi = Math.min(4, gi + 1);
  const report: MonthlyReportView = {
    month,
    grade: grades[gi],
    baseFunding: 150,
    upkeep: 95,
    scientistsGained: 2,
    engineersGained: 1,
    rows,
    warnings: s.regions.filter((r) => !r.left && r.panic >= 4).map((r) => `${r.name}: 공포 ${r.panic} — 다음 보고에서 이탈 위험`),
  };
  s.funds += report.baseFunding + rows.reduce((a, r) => a + r.funding, 0) - report.upkeep;
  s.scientists += report.scientistsGained;
  s.engineers += report.engineersGained;
  s.negatives = 0;
  return report;
}

/** 시한이 지난 핀·비행체를 정리하고 공포를 올린다 */
function expire(s: CommandMockState): void {
  s.pins = s.pins.filter((p) => {
    if (p.expiresAt === null || p.expiresAt > s.hour) return true;
    if (p.origin === 'abduction') {
      bumpPanic(s, p.regionId, 2, 1);
      const r = s.regions.find((x) => x.id === p.regionId);
      if (r) r.neglected = true;
      s.negatives++;
    }
    return false;
  });
  s.contacts = s.contacts.filter((c) => {
    if (c.endsAt > s.hour) return true;
    bumpPanic(s, c.regionId, 2, 0);
    const r = s.regions.find((x) => x.id === c.regionId);
    if (r) r.neglected = true;
    s.negatives++;
    return false;
  });
}

/** 사건 → 사건 카드 */
function toAlert(s: CommandMockState, e: MockEvent): AlertView {
  switch (e.kind) {
    case 'satelliteOnline':
      return {
        id: `al-${e.id}`,
        type: 'satelliteOnline',
        title: '정찰 위성 가동',
        body: [`${regionName(s, e.regionId)} 상공 궤도 진입`, '지역 공포 −2 · 월 지원금 지급 · 비행체 탐지 시작'],
        regionId: e.regionId,
        actions: [{ id: 'dismiss', label: '확인' }],
      };
    case 'ufoDetected':
      return {
        id: `al-${e.id}`,
        type: 'ufoDetected',
        title: '외계 비행체 탐지',
        body: [`${regionName(s, e.contact.regionId)} 상공 · ${e.contact.ufoName}`, '격추하면 추락지나 잔해를 회수하는 작전이 열린다. 미요격 시 지역 공포 +2'],
        regionId: e.contact.regionId,
        targetId: e.contact.id,
        actions: [
          { id: 'openIntercept', label: `요격기 출격 (${MOCK_INTERCEPTOR})` },
          { id: 'dismiss', label: '추적만 한다' },
        ],
      };
    case 'researchDone':
      return {
        id: `al-${e.id}`,
        type: 'researchDone',
        title: '연구 완료',
        body: [e.name, e.unlocks],
        targetId: 'analysis:alloy',
        actions: [
          { id: 'openResearch', label: '연구실로 이동' },
          { id: 'dismiss', label: '확인' },
        ],
      };
    case 'abduction':
      return {
        id: `al-${e.id}`,
        type: 'abduction',
        title: `납치 동시 발생 ${e.pins.length}곳`,
        body: ['서로 다른 권역의 세 곳에서 동시에 신고가 들어왔다. 수송기는 한 곳에만 보낼 수 있다.'],
        targetId: e.groupId,
        // 여러 지역이 걸린 사건 (결정 74): 지구본이 세 곳을 한 화면에 담는다
        regionId: e.pins[0].regionId,
        regionIds: e.pins.map((p) => p.regionId),
        actions: [
          { id: 'openAbduction', label: '작전실로 이동' },
          { id: 'dismiss', label: '확인' },
        ],
      };
    case 'manufactureDone':
      return {
        id: `al-${e.id}`,
        type: 'manufactureDone',
        title: '제작 완료',
        body: [`${e.name} ×${e.quantity}`, '재고에 들어갔다. 출격 준비에서 장착할 수 있다.'],
        actions: [
          { id: 'openEngineering', label: '정비소로 이동' },
          { id: 'dismiss', label: '확인' },
        ],
      };
    case 'woundHealed':
      return {
        id: `al-${e.id}`,
        type: 'woundHealed',
        title: '대원 복귀',
        body: ['부상 대원이 작전 가능 상태로 복귀했다.', e.soldiers.join(' · ')],
        actions: [
          { id: 'openBarracks', label: '병영으로 이동' },
          { id: 'dismiss', label: '확인' },
        ],
      };
    case 'monthlyReport':
      return {
        id: `al-${e.id}`,
        type: 'monthlyReport',
        title: `${e.month}개월 차 협약 보고`,
        body: [`평가 ${s.report?.grade ?? '-'} · 순수입 ${s.report ? s.report.baseFunding + s.report.rows.reduce((a, r) => a + r.funding, 0) - s.report.upkeep : 0}`],
        actions: [{ id: 'dismiss', label: '확인' }],
      };
  }
}

/** 감시 진행: hours 만큼 시간을 흘리고, 첫 사건에서 멈춰 카드를 띄운다 (카드가 남아 있으면 진행하지 않는다) */
export function mockAdvance(s: CommandMockState, hours: number): AlertView | null {
  if (s.alerts.length > 0) return null;
  const step = advanceScan(s.hour, hours, s.timeline, s.fired);
  s.hour = step.hour;
  expire(s);
  const e = step.event;
  if (!e) return null;
  s.fired.add(e.id);
  s.scheduled = s.scheduled.filter((q) => q.id !== e.id);
  switch (e.kind) {
    case 'ufoDetected':
      s.contacts.push({ ...e.contact });
      break;
    case 'abduction':
      s.pins.push(...e.pins.map((p) => ({ ...p })));
      break;
    case 'satelliteOnline': {
      const r = s.regions.find((x) => x.id === e.regionId);
      if (r) {
        r.satellite = 'active';
        r.panic = clampPanic(r.panic - 2);
        r.neglected = false;
      }
      break;
    }
    case 'monthlyReport': {
      s.report = buildReport(s, e.month);
      const next = s.timeline.find((x) => x.kind === 'monthlyReport' && x.month === e.month + 1);
      if (next) s.scheduled.push({ id: next.id, kind: 'report', label: '월간 협약 보고', at: next.at });
      break;
    }
    default:
      break;
  }
  const alert = toAlert(s, e);
  s.alerts.push(alert);
  s.running = false;
  return alert;
}

/** 행동이 여는 기지 화면 (목업 기록용) */
const OPENS: Partial<Record<CommandActionId, string>> = {
  openIntercept: 'hangar',
  openAbduction: 'ops',
  openMission: 'ops',
  openResearch: 'lab',
  openEngineering: 'engineering',
  openHangar: 'hangar',
  openBarracks: 'barracks',
  openBase: 'base',
};

/** 사건 카드 행동 */
export function mockAct(s: CommandMockState, alertId: string, actionId: CommandActionId): void {
  const alert = s.alerts.find((a) => a.id === alertId);
  if (!alert) return;
  s.alerts = s.alerts.filter((a) => a.id !== alertId);
  if (alert.type === 'ufoDetected' && actionId === 'openIntercept' && alert.targetId) {
    // 목업 결과: 바로 격추 → 회수 핀, 지역 공포 −1 (요격 지시 화면·공중전 런 연결은 통합 단계).
    // 첫 격추는 추락지, 그다음은 공중 폭파한 잔해 지대로 두어 두 핀을 모두 본다
    const c = s.contacts.find((x) => x.id === alert.targetId);
    s.contacts = s.contacts.filter((x) => x.id !== alert.targetId);
    s.intercepts.push(alert.targetId);
    if (c) {
      bumpPanic(s, c.regionId, -1, 0);
      const base = { kind: 'recover', regionId: c.regionId } as const;
      s.pins.push(
        s.intercepts.length === 1
          ? { ...base, id: `pin-crash-${c.id}`, origin: 'crash', title: `${c.ufoName} 추락지`, rewardsText: ['외계 합금 +20', '핵심 부품 +1'], expiresAt: s.hour + 48 }
          : { ...base, id: `pin-debris-${c.id}`, origin: 'debris', title: `잔해 지대 — ${c.ufoName}`, rewardsText: ['외계 합금 +30', '비행체 동력 조각 +1'], expiresAt: s.hour + 72 },
      );
    }
  }
  if (alert.type === 'monthlyReport') s.report = null;
  const target = OPENS[actionId];
  if (target) s.opened.push(target);
}

/** 위성 발사: 재고 1 소모, 2일 뒤 가동 (3.4) */
export function mockLaunchSatellite(s: CommandMockState, regionId: RegionId): boolean {
  const r = s.regions.find((x) => x.id === regionId);
  const used = s.regions.filter((x) => x.satellite !== 'none' && !x.left).length;
  if (!r || r.left || r.satellite !== 'none' || s.satStock <= 0 || used >= s.satCapacity) return false;
  r.satellite = 'launching';
  s.satStock--;
  s.launches.push(regionId);
  const id = `ev-sat-${regionId}-${Math.round(s.hour)}`;
  const at = s.hour + 2 * HOURS_PER_DAY;
  s.timeline.push({ id, kind: 'satelliteOnline', at, regionId });
  s.scheduled.push({ id, kind: 'satellite', label: `${r.name} 위성 궤도 진입`, at });
  return true;
}
