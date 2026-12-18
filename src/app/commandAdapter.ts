// 과도기 지휘소 어댑터: 캠페인(src/meta) → 지구 상황판 뷰 모델(04 7.7), 감시 진행 → 메타 날짜 경과.
//
// 전략층 규칙(04: 지역 공포·위성·지원금·월간 보고·비행체 접촉)은 아직 메타에 없다. 그래서 이 어댑터는 [과도기]로
// - 시계: 캠페인 날짜(c.day) + 앱이 들고 있는 그날의 시각(저장하지 않음, 이어하기는 08:00 부터)
// - 날이 바뀔 때마다 메타 passDays(c, 1) (연구·공사·개량 진행) → 완료가 있으면 그 자정에서 멈추고 사건 카드
// - 작전 핀: c.missions 를 본부 권역 근처 지역에 놓는다(메타 지역은 한 나라 안 구역이라 세계 지도와 대응이 없다)
// - 공포·위성·지원금·월간 보고는 비워 둔다(0)
// 전략층이 메타에 들어오면 이 파일을 그 변환으로 바꾼다.
import { findResearch } from '../content/research';
import { facilityDef } from '../content/facilities';
import { findFoundryProject } from '../content/foundry';
import { findRegionByName } from '../content/missions';
import {
  campaignFunds,
  listFoundry,
  listResearch,
  passDays,
  pendingAbilityRanks,
  totalEngineers,
  type CampaignState,
} from '../meta';
import type { BaseEvent } from '../meta/facilities/types';
import { lonLatToMap } from '../presentation/command/geo';
import { AREAS, REGION_SEEDS } from '../presentation/command/mock';
import {
  DEFAULT_SHORTCUTS,
  HOURS_PER_DAY,
  makeClock,
  type AlertView,
  type CommandActionId,
  type CommandViewModel,
  type MissionPinView,
  type RegionId,
  type ScheduledView,
  type ShortcutId,
  type ShortcutView,
} from '../presentation/command/model';
import type { BaseTab } from '../presentation/base/model';

/** 본부 지역 [잠정] */
export const HQ_REGION: RegionId = 'asia-east';

/** 메타 권역(한 나라 안) → 세계 지도 지역 [과도기]. 핀이 겹치지 않게 본부 주변으로 나눈다 */
const AREA_TO_REGION: Record<string, RegionId> = {
  area_north: 'asia-east',
  area_coast: 'oceania',
  area_metro: 'asia-south',
  area_inland: 'mideast',
};

/** 새 캠페인·이어하기 첫 시각 */
export const START_HOUR_OF_DAY = 8;

/** 지휘소 화면 상태 (앱이 들고, 저장하지 않는다) */
export interface CommandClock {
  /** 그날의 시각 0~24 */
  hourOfDay: number;
  running: boolean;
  alerts: AlertView[];
  nextAlertId: number;
}

export function createCommandClock(): CommandClock {
  return { hourOfDay: START_HOUR_OF_DAY, running: false, alerts: [], nextAlertId: 1 };
}

/** 사건 카드 행동 → 기지 화면 탭 */
export const ACTION_TABS: Partial<Record<CommandActionId, BaseTab>> = {
  openMission: 'ops',
  openAbduction: 'ops',
  openResearch: 'lab',
  openEngineering: 'engineering',
  openBarracks: 'barracks',
  openHangar: 'launch',
  openBase: 'hub',
};

/** 바로가기 → 기지 화면 탭 */
export const SHORTCUT_TABS: Record<ShortcutId, BaseTab> = {
  ops: 'ops',
  barracks: 'barracks',
  engineering: 'engineering',
  lab: 'lab',
  training: 'training',
  hangar: 'launch',
};

/** 작전 지역(메타 표시명) → 세계 지도 지역. 스토리·모르는 지역은 본부 */
function missionRegion(regionName: string, story: boolean): RegionId {
  if (story) return HQ_REGION;
  const area = findRegionByName(regionName)?.area;
  return (area && AREA_TO_REGION[area]) || HQ_REGION;
}

function materialText(rewards: Partial<Record<string, number>>): string[] {
  const names: Record<string, string> = { sample: '에너지 시료', alloy: '외계 합금', core: '동력 핵' };
  return Object.entries(rewards)
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([k, n]) => `${names[k] ?? k} +${n}`);
}

function scheduled(c: CampaignState, hourOfDay: number): ScheduledView[] {
  const out: ScheduledView[] = [];
  const hours = (days: number): number => Math.max(0, days * HOURS_PER_DAY - hourOfDay);
  for (const r of listResearch(c)) {
    if (r.status === 'active' && r.daysLeft !== null) out.push({ id: `research-${r.def.id}`, kind: 'research', label: r.def.name, hoursLeft: hours(r.daysLeft) });
  }
  for (const f of listFoundry(c)) {
    if (f.status === 'active' && f.daysLeft !== undefined && !f.paused) out.push({ id: `foundry-${f.def.id}`, kind: 'manufacture', label: f.def.name, hoursLeft: hours(f.daysLeft) });
  }
  for (const j of c.base.jobs) {
    if (!j.active) continue;
    const label = j.kind === 'build' && j.facility ? `${facilityDef(j.facility).name} 건설` : '굴착';
    out.push({ id: `job-${j.id}`, kind: j.kind === 'build' ? 'facility' : 'excavation', label, hoursLeft: hours(j.daysLeft) });
  }
  return out.sort((a, b) => a.hoursLeft - b.hoursLeft);
}

function shortcuts(c: CampaignState): ShortcutView[] {
  const researching = c.research.active !== null;
  const promotable = c.roster.some((s) => pendingAbilityRanks(s).length > 0);
  const notes: Partial<Record<ShortcutId, Partial<ShortcutView>>> = {
    ops: { note: c.missions.length > 0 ? `작전 ${c.missions.length}` : undefined, alert: c.missions.some((m) => m.story) },
    lab: researching ? { note: '연구 중' } : { note: '과제 없음', alert: true },
    barracks: promotable ? { note: '진급', alert: true } : {},
    hangar: { note: '출격 준비' },
  };
  return DEFAULT_SHORTCUTS.map((d) => ({ ...d, ...notes[d.id] }));
}

/** 캠페인 + 지휘소 시계 → 7.7 뷰 모델 */
export function campaignToCommandVm(c: CampaignState, clock: CommandClock): CommandViewModel {
  const hour = c.day * HOURS_PER_DAY + clock.hourOfDay;
  const regions = REGION_SEEDS.map(([id, area, name, , funding, lon, lat]) => ({
    id,
    area,
    name,
    panic: 0 as const,
    satellite: 'none' as const,
    left: false,
    neglected: false,
    funding,
    ...lonLatToMap(lon, lat),
  }));
  const missions: MissionPinView[] = c.missions.map((m) => ({
    id: m.id,
    origin: m.story ? 'story' : 'council',
    kind: m.kind,
    title: m.title,
    regionId: missionRegion(m.region, m.story),
    hoursLeft: null,
    rewardsText: materialText(m.rewards),
    panicIfIgnored: {},
  }));
  return {
    clock: makeClock(hour),
    running: clock.running,
    funds: campaignFunds(c),
    scientists: c.staffing.scientists,
    engineers: totalEngineers(c),
    satellites: { active: 0, launching: 0, capacity: 0, inStock: 0 },
    regionsLeft: 0,
    regionsLeftLimit: 7,
    alienStage: c.storyProgress,
    areas: AREAS.map((a) => ({ ...a, covered: 0, total: regions.filter((r) => r.area === a.id).length, bonusActive: false })),
    regions,
    contacts: [],
    missions,
    alerts: clock.alerts.map((a) => ({ ...a, body: a.body.slice(), actions: a.actions.slice() })),
    scheduled: scheduled(c, clock.hourOfDay),
    orgName: '방위 협약 직속 대응 본부 [가칭]',
    baseName: '전진 작전 기지',
    hqRegionId: HQ_REGION,
    alienStageMax: 7,
    shortcuts: shortcuts(c),
    report: null,
  };
}

/** 하루 경과 결과 → 사건 카드 */
export function dayAlerts(
  clock: CommandClock,
  r: { completed: readonly string[]; foundryCompleted: readonly string[]; baseEvents: readonly BaseEvent[] },
): AlertView[] {
  const out: AlertView[] = [];
  const id = (): string => `alert-${clock.nextAlertId++}`;
  for (const rid of r.completed) {
    out.push({
      id: id(),
      type: 'researchDone',
      title: '연구 완료',
      body: [findResearch(rid)?.name ?? rid, '연구실에서 다음 과제를 고르세요.'],
      actions: [
        { id: 'openResearch', label: '연구실로' },
        { id: 'dismiss', label: '확인' },
      ],
    });
  }
  for (const fid of r.foundryCompleted) {
    out.push({
      id: id(),
      type: 'manufactureDone',
      title: '개량 완료',
      body: [findFoundryProject(fid)?.name ?? fid, '효과가 다음 작전부터 적용된다.'],
      actions: [
        { id: 'openEngineering', label: '정비소로' },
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
        body: [facilityDef(e.facility).name, '기지 지휘실에서 확인할 수 있다.'],
        actions: [
          { id: 'openBase', label: '기지로' },
          { id: 'dismiss', label: '확인' },
        ],
      });
    } else if (e.kind === 'excavated') {
      out.push({
        id: id(),
        type: 'excavationDone',
        title: '굴착 완료',
        body: [`지하 ${e.floor + 1}층 칸을 쓸 수 있다.`],
        actions: [
          { id: 'openBase', label: '기지로' },
          { id: 'dismiss', label: '확인' },
        ],
      });
    }
  }
  return out;
}

/**
 * 감시 진행: hours 만큼 시각을 흘린다. 자정을 넘을 때마다 메타 passDays(c, 1)을 부르고, 사건(완료)이 나오면
 * 그 자정에서 멈춘다(running = false, alerts 추가). 바뀐 캠페인을 돌려준다(저장은 소유자).
 */
export function advanceCommand(c: CampaignState, clock: CommandClock, hours: number): { campaign: CampaignState; daysPassed: number } {
  let left = Math.max(0, hours);
  let campaign = c;
  let daysPassed = 0;
  while (left > 0) {
    const toMidnight = HOURS_PER_DAY - clock.hourOfDay;
    if (left < toMidnight) {
      clock.hourOfDay += left;
      break;
    }
    left -= toMidnight;
    clock.hourOfDay = 0;
    const r = passDays(campaign, 1);
    if (!r.ok) break;
    campaign = r.campaign;
    daysPassed += 1;
    const alerts = dayAlerts(clock, r);
    if (alerts.length > 0) {
      clock.alerts.push(...alerts);
      clock.running = false;
      break;
    }
  }
  return { campaign, daysPassed };
}
