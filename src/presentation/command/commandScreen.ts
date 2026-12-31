// 지휘소 화면 컨트롤러: 화면 선택 상태(속도·선택 지역)와 지구본 보기(결정 74)를 들고, 그리기는 view.ts·map.ts 에 맡긴다.
// 지구본: 끌어서 돌리고(휠·키보드로 확대·회전), 가만히 두면 천천히 돈다. 사건이 생기면 그 지점으로 돌아가며 확대하고,
// 작전·지역을 고르면 그쪽으로 돈다. 출격하면 기지에서 목적지로 나는 궤적을 보여 준 뒤 넘어간다.
// 결정 88: 스캔 중에는 본부·위성 레이더 빔이 돌고, 새 상황은 지구본의 그 자리(신호 고리·이름표)에서 먼저 벌어진 뒤 카드가 뜬다.
// 요격 출격은 격납고 발진 → 지구본 접근(편대) → 조준 고정 → 섬광으로 공중전에 이어지고, 돌아오면 격추·귀환을 보여 준다.
// 움직임 줄이기 설정이면 회전 연출 없이 바로 그 자리로 간다.
// 캠페인 시간을 흘리고 사건을 만드는 것은 소유자(app.ts 통합, 메타 규칙)의 일이다. 계약은 04 문서 7.7절 콜백을 따른다.
//   - 감시 진행 중(vm.running && 사건 카드 없음)에는 매 프레임 actions.advance(실시간 × 속도)를 부른다.
//   - 소유자는 상태가 바뀌면 update(vm) 을 부른다. 시각·남은 시간만 다르면 글자만 고치고, 구조가 바뀌면 다시 그린다.
//   - 사건이 생기면 소유자가 running=false 로 멈추고 alerts 에 카드를 넣는다. 맨 앞 카드를 띄우고 행동을 act 로 알린다.
import './command.css';
import { audio } from '../../audio';
import { NewsToasts } from './newsToast';
import {
  DEFAULT_SHORTCUTS,
  SCAN_SPEEDS,
  focusAlive,
  initialCommandUi,
  structureKey,
  type CommandActionId,
  type CommandAlertType,
  type CommandFocus,
  type CommandUiState,
  type CommandViewModel,
  type ListTab,
  type MissionFilter,
  type AlertView,
  type NewsView,
  type RegionId,
  type RegionView,
  type ScanSpeedIndex,
  type ShortcutId,
} from './model';
import type { ProgressGo, ProgressPic } from '../progress/model';
import { WorldMap, contactLonLat, radarSources, regionLonLat, type FlightView, type Leader } from './map';
import { RADAR_TURN_SEC, type DetectLine, type LockView, type LonLat, type Ping } from './globeFx';
import { HANGAR_SEC, LaunchStage, type HangarArtKit, type StageCraft } from './launchStage';
import { isSoundId } from '../../audio/sounds';
import { resolveLoadout } from '../../content/aircraft';
import type { AirLaunch } from '../../squad/contract';
import { angularDistance, clampView, dragView, ease, fitView, greatCirclePoint, lerpView, projectVec, toVec, viewBasis, type GlobeFrame, type GlobeView } from './globe';
import { layoutOverlay, measureOverlay, type OverlayCache } from './globeOverlay';
import { visualSettings } from '../visualSettings';
import { alarmActive, renderCommand, updateLive, type CommandCallbacks } from './view';

/** 움직임 줄이기: 공용 화면 설정 또는 운영체제 설정 (10 3절 prefers-reduced-motion) */
function reducedMotion(): boolean {
  return visualSettings().reduceMotion || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
}

export interface CommandActions {
  /** 감시 진행/중지 (7.7). 소유자가 running 을 바꾸고 update 한다 */
  toggleScan(): void;
  /** 캠페인 시간을 hours 만큼 진행한다. 사건 시각에서 정확히 멈추는 것은 소유자 책임 (7.7) */
  advance(hours: number): void;
  /** 정찰 위성 발사 (7.7) */
  launchSatellite(regionId: RegionId): void;
  /**
   * 사건 카드 행동 (7.7). openIntercept·openAbduction 등 화면 이동도 여기로 온다.
   * 요격: actionId 'openIntercept' → model.airContactOf(vm, alert.targetId) 로 AirLaunch.contact 를 만들어
   * 공중전 런(air-combat 세션 startAirRun)을 시작하고, 결과(onAirEnd → AirReport)를 메타가 반영한 뒤 update(vm) 한다.
   */
  act(alertId: string, actionId: CommandActionId, targetId?: string): void;
  /** 비행체 브리핑의 "요격 준비" (앱 통합, 선택): 요격기 선택 창을 연다 */
  contact?(contactId: string): void;
  /**
   * 작전 브리핑의 "출격 준비로" (결정 49, 선택): 그 작전을 고른 채 기지 출격 준비 화면으로 간다.
   * 없으면 작전실 바로가기(openFacility('ops'))로 대신한다
   */
  openMission?(missionId: string): void;
  /** 작전 브리핑의 현장 그림 칸 (선택). 없으면 그림 없이 글만 */
  missionScene?(missionId: string, className?: string): HTMLElement | null;
  /** 대원 초상 (사건 카드). 없으면 카드에 대원 그림이 나오지 않는다 */
  soldierFace?(soldierId: string): HTMLElement | null;
  /** 지역 선택 알림 (7.7, 선택). 화면은 스스로 선택을 그린다 */
  selectRegion?(regionId: RegionId): void;
  /** 기지 시설 바로가기 (확장) */
  openFacility(id: ShortcutId): void;
  /** 진행 상황 화면을 연다 (결정 118, 선택). 없으면 진행 띠를 그리지 않는다 */
  openProgress?(): void;
  /** 진행 띠의 그림을 누름: 그 일을 하는 화면으로 (선택) */
  openProgressItem?(go: ProgressGo): void;
  /** 대원·파일럿·기체 그림 (진행 띠, 선택) */
  progressPicture?(pic: ProgressPic): HTMLElement | null;
  /** 방금 끝난 연구의 보고서 (결정 93, 선택) */
  openResearchReport?(researchId: string): void;
  /** 타이틀로 (확장) */
  exit(): void;
}

/** 사건 카드가 뜰 때 경보음 (사운드 모듈 결정 25). 없는 종류는 단말기 확인음 */
const ALERT_SOUND: Partial<Record<CommandAlertType, string>> = {
  ufoDetected: 'alarm_ufo',
  ufoLanded: 'alarm_ufo',
  satelliteLost: 'alarm_ufo',
  baseReport: 'build_done',
  abduction: 'alarm_mission',
  terror: 'alarm_mission',
  crashSite: 'alarm_mission',
  debrisSite: 'alarm_mission',
  landingSite: 'alarm_mission',
  councilMission: 'alarm_mission',
  storyMission: 'alarm_mission',
  resourceMission: 'alarm_mission',
  rescueMission: 'alarm_mission',
  monthlyReport: 'theme_report',
  regionLeft: 'alarm_report',
  campaignLost: 'alarm_report',
  researchDone: 'research_done',
  manufactureDone: 'build_done',
  enhanceDone: 'research_done',
  recruitArrived: 'build_done',
  wingSlotOpen: 'research_done',
  facilityDone: 'build_done',
  excavationDone: 'build_done',
};

/** 새 소리가 아직 없으면 대체 소리로 (결정 88: sound 세션에 요청한 이름). key 를 주면 건너뛸 때 stopCue 로 끊는다 */
function cue(id: string, fallback?: string, key?: string): void {
  if (isSoundId(id)) audio.cue(id, key);
  else if (fallback) audio.cue(fallback, key);
}

/** 출격 연출 소리 key (건너뛰면 끊는다) */
const SORTIE_SOUND_KEYS = ['sortie-scramble', 'sortie-approach'] as const;
/** intercept_engage 가 '고정'되는 순간(소리 시작 기준, 초) */
const ENGAGE_LOCK_AT = 0.22;
/** contact_blip 뒤 alarm_ufo 를 부르는 간격(초) */
const BLIP_TO_ALARM_MS = 500;

/** 요격 출격 연출 시간(초) [잠정]: 격납고 발진 → 지구본 접근 → 조준 고정 → 섬광. 합 약 6초 */
const SORTIE = { hangar: HANGAR_SEC, approach: 2.4, lock: 1.1, flash: 0.35 };
/** 공중전 뒤 귀환 연출(초) [잠정] */
const RETURN_SEC = { mark: 0.7, fly: 1.5 };
/** 새 사건 카드가 늦게 뜨는 시간(초) [잠정]: 지구본에서 상황을 먼저 보여 준다 */
const LEAD_SEC = { default: 1, ufo: 1.8, airReturn: 2.6 };

/** 상황 고리 색 */
const PING_RGB = { ufo: '255, 93, 108', mission: '255, 170, 80', good: '120, 230, 160' };

/** 출격 연출 진행 상태 */
interface Sortie {
  t0: number;
  phase: 'hangar' | 'approach' | 'lock' | 'flash';
  from: LonLat;
  to: LonLat;
  count: number;
  label: string;
  stage: LaunchStage | null;
  flash: HTMLDivElement | null;
  done: () => void;
}

/** 한 프레임에 흘릴 수 있는 실시간 상한 (탭 전환 뒤 큰 dt 로 사건을 건너뛰지 않게) */
const MAX_FRAME_SEC = 0.1;

/** 지구본 연출 수치 [잠정] */
const GLOBE = {
  /** 손을 떼고 이만큼(초) 지나면 천천히 돌기 시작 */
  idleSec: 6,
  /** 저절로 도는 속도 (도/초) */
  spinDegPerSec: 4,
  /** 사건 지점 확대 배율 */
  alertZoom: 1.6,
  /** 작전·비행체 브리핑 배율 */
  focusZoom: 1.3,
  /** 브리핑이 열리면 지구본을 오른쪽으로 비키는 몫 (지도 폭 비율, 최대 px) */
  briefShift: 0.15,
  briefShiftMax: 170,
  regionShift: 0.09,
  regionShiftMax: 100,
  /** 키보드 한 번에 돌리는 각도 */
  keyStepDeg: 15,
  /** 끌기로 치는 최소 이동(px). 이보다 작으면 클릭 */
  dragPx: 5,
};

interface Tween {
  from: GlobeView;
  to: GlobeView;
  offFrom: number;
  offTo: number;
  t0: number;
  dur: number;
}

interface Flight {
  view: FlightView;
  t0: number;
  dur: number;
  done: () => void;
}

export class CommandScreen {
  private vm: CommandViewModel | null = null;
  private ui: CommandUiState | null = null;
  private key = '';
  private shownAlertId: string | null = null;
  private readonly root: HTMLDivElement;
  private readonly map = new WorldMap();
  /** 멈추지 않는 소식의 알림 (다시 그려도 이어진다) */
  private readonly toasts = new NewsToasts();
  private raf = 0;
  private lastTs = 0;
  private animT = 0;
  private readonly onKey = (e: KeyboardEvent): void => this.handleKey(e);
  /** 지도 크기가 바뀌면 캔버스 해상도와 표지 크기를 다시 잰다 */
  private readonly resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.measure());

  // ---- 지구본 보기 (결정 74) ----
  private view: GlobeView = { lon: 120, lat: 25, zoom: 1 };
  /** 브리핑이 열렸을 때 지구본을 오른쪽으로 비키는 몫(px) */
  private offX = 0;
  private tween: Tween | null = null;
  private flight: Flight | null = null;
  private drag: { id: number; lastX: number; lastY: number; moved: number } | null = null;
  private lastInputT = 0;
  private spin = 0;
  private zoomedForAlert = false;
  private viewInit = false;
  private overlay: OverlayCache | null = null;
  private readonly prefer = new Map<string, number>();
  private leaders: Leader[] = [];
  private movingShown = false;
  /** 첫 그림에서 캔버스 크기를 안 뒤 지구본 자리를 잡는다 */
  private pendingInitOffset = false;

  // ---- 스캔·발견·출격 연출 (결정 88) ----
  private pings: (Ping & { t0: number })[] = [];
  private detect: (DetectLine & { t0: number }) | null = null;
  private lock: (LockView & { t0: number; cued?: boolean }) | null = null;
  private sortie: Sortie | null = null;
  /** 신호 포착음 뒤에 경보를 늦게 울린다 */
  private alarmAfterBlip = false;
  /** 스캔 레이더가 한 바퀴 돈 횟수 (scan_sweep 소리) */
  private sweepTurns = -1;
  /** 지구본 위 이름표 (신호 포착·조준 고정). 표지보다 위에 보이도록 DOM 으로 붙인다 */
  private readonly callout = makeCallout();
  /** 마지막 출격: 공중전에서 돌아오면 귀환을 보여 준다 */
  private lastSortie: { at: LonLat; from: LonLat; count: number } | null = null;

  constructor(
    host: HTMLElement,
    private readonly actions: CommandActions,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'screen command-screen hidden';
    host.append(this.root);
    this.bindGlobeInput();
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  /** 현재 화면 선택 상태 (검증용 복사본) */
  get uiState(): CommandUiState | null {
    return this.ui ? { ...this.ui } : null;
  }

  /** 지구본 보기 (검증용 복사본) */
  get globeView(): GlobeView & { offX: number; moving: boolean } {
    return { ...this.view, offX: this.offX, moving: this.isMoving() };
  }

  /** 경위도의 화면(client) 좌표와 앞면 여부 (검증용: 지도 캔버스 클릭 검사) */
  clientPointOf(lon: number, lat: number): { x: number; y: number; front: boolean } | null {
    const rect = this.map.canvas.getBoundingClientRect();
    if (rect.width === 0) return null;
    const f = this.globeFrame();
    const [x, y, z] = toVec(lon, lat);
    const p = projectVec(x, y, z, viewBasis(this.view), f);
    const k = rect.width / this.map.canvas.width;
    return { x: rect.left + p.x * k, y: rect.top + p.y * k, front: p.z > 0.12 };
  }

  /** listTab 을 주면 왼쪽 목록을 그 탭으로 연다 (귀환 뒤 '본부' 알림) */
  show(vm: CommandViewModel, listTab?: ListTab): void {
    this.vm = vm;
    if (!this.ui) this.ui = initialCommandUi(vm);
    if (listTab) this.ui.listTab = listTab;
    if (!this.viewInit) {
      // 처음에는 본부(또는 선택 지역)를 가운데에
      const r = vm.regions.find((x) => x.id === (this.ui!.selectedRegionId ?? vm.hqRegionId));
      if (r) this.view = clampView({ ...this.view, ...regionLonLat(r) });
      this.viewInit = true;
      this.pendingInitOffset = true;
    }
    this.lastInputT = this.animT;
    this.root.classList.remove('hidden');
    document.addEventListener('keydown', this.onKey);
    this.render();
    this.lastTs = 0;
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame((ts) => this.frame(ts));
  }

  hide(): void {
    this.resize?.disconnect();
    // 진행 중인 출격 궤적은 바로 끝낸다 (다음 화면으로 넘어가는 중)
    const fl = this.flight;
    this.flight = null;
    if (fl) fl.done();
    this.finishSortie();
    this.root.classList.add('hidden');
    document.removeEventListener('keydown', this.onKey);
    cancelAnimationFrame(this.raf);
  }

  /** 새 뷰 모델 반영. 구조가 같으면 글자만 고친다(매 프레임 불러도 가볍다) */
  update(vm: CommandViewModel): void {
    this.vm = vm;
    if (!this.ui) this.ui = initialCommandUi(vm);
    if (this.ui.selectedRegionId && !vm.regions.some((r) => r.id === this.ui!.selectedRegionId)) this.ui.selectedRegionId = vm.hqRegionId ?? null;
    // 브리핑 대상이 사라지면(작전 만료·비행체 이탈) 닫는다. 다시 그리기는 구조 변경이 맡는다
    if (this.ui.focus && !focusAlive(vm, this.ui.focus)) this.ui.focus = null;
    if (!this.visible) return;
    if (structureKey(vm) === this.key) updateLive(this.root, vm);
    else this.render();
  }

  setSpeed(speed: ScanSpeedIndex): void {
    if (!this.ui) return;
    this.ui.speed = speed;
    this.render();
  }

  selectRegion(id: RegionId): void {
    if (!this.ui) return;
    this.ui.selectedRegionId = id;
    this.ui.focus = null;
    this.render();
    this.lookAtRegion(id);
    this.actions.selectRegion?.(id);
  }

  /** 그 지역을 가운데로 돌린다. instant 이거나 움직임 줄이기면 바로 (검증·키보드에서도 쓴다) */
  lookAtRegion(id: RegionId, opts: { zoom?: number; instant?: boolean } = {}): void {
    const r = this.vm?.regions.find((x) => x.id === id);
    if (!r) return;
    this.lookAt({ ...regionLonLat(r), zoom: opts.zoom ?? Math.max(this.view.zoom, 1) }, this.briefOffset(), opts.instant);
  }

  private lookAt(target: GlobeView, offTo: number, instant = false): void {
    const to = clampView(target);
    this.lastInputT = this.animT;
    if (instant || reducedMotion()) {
      this.view = to;
      this.offX = offTo;
      this.tween = null;
      return;
    }
    const dist = angularDistance(this.view, to);
    const dur = Math.min(1.2, 0.35 + (dist / 180) * 0.9 + Math.abs(to.zoom - this.view.zoom) * 0.15);
    this.tween = { from: { ...this.view }, to, offFrom: this.offX, offTo, t0: this.animT, dur };
    this.syncMoving();
  }

  /** 사건 카드에 걸린 지역 (regionIds, 없으면 regionId 하나). 모르는 지역은 뺀다 */
  private alertRegions(alert: AlertView): RegionView[] {
    const ids = alert.regionIds?.length ? alert.regionIds : alert.regionId ? [alert.regionId] : [];
    const out: RegionView[] = [];
    for (const id of new Set(ids)) {
      const r = this.vm?.regions.find((x) => x.id === id);
      if (r) out.push(r);
    }
    return out;
  }

  /** 브리핑이 열려 있으면 지구본을 오른쪽으로 비킨다 */
  private briefOffset(): number {
    const W = this.map.canvas.width;
    if (this.ui?.focus) return Math.min(W * GLOBE.briefShift, GLOBE.briefShiftMax);
    // 지역 상세 카드(왼쪽 아래)를 조금 비킨다
    if (this.ui?.selectedRegionId) return Math.min(W * GLOBE.regionShift, GLOBE.regionShiftMax);
    return 0;
  }

  private globeFrame(): GlobeFrame {
    return this.map.frameFor(this.view, this.offX);
  }

  private isMoving(): boolean {
    return this.tween !== null || this.flight !== null || this.sortie !== null || (this.drag !== null && this.drag.moved >= GLOBE.dragPx) || this.spin > 0;
  }

  /** 작전·비행체 브리핑 열기/닫기 (핀·목록이 같은 브리핑을 연다, 결정 49) */
  focus(f: CommandFocus | null): void {
    if (!this.ui || !this.vm) return;
    if (f && !focusAlive(this.vm, f)) return;
    const same = f !== null && this.ui.focus?.type === f.type && this.ui.focus.id === f.id;
    this.ui.focus = f;
    if (f) {
      const regionId = f.type === 'mission' ? this.vm.missions.find((m) => m.id === f.id)?.regionId : this.vm.contacts.find((c) => c.id === f.id)?.regionId;
      if (regionId) this.ui.selectedRegionId = regionId;
      if (!same) audio.ui('type');
    }
    this.render();
    if (f) {
      const regionId = this.ui.selectedRegionId;
      if (regionId) this.lookAtRegion(regionId, { zoom: Math.max(this.view.zoom, GLOBE.focusZoom) });
    } else this.lookAt({ ...this.view }, this.briefOffset());
  }

  private setList(patch: { filter?: MissionFilter; listTab?: ListTab }): void {
    if (!this.ui) return;
    Object.assign(this.ui, patch);
    this.render();
  }

  /** 소식을 누름: 갈 곳이 있으면 그 화면으로, 없으면 그 지역을 고른다 (결정 74) */
  private openNews(n: NewsView): void {
    if (this.vm && this.vm.alerts.length > 0) return;
    if (n.actionId) {
      this.pauseScan();
      this.actions.act(n.id, n.actionId);
    } else if (n.regionId) this.selectRegion(n.regionId);
  }

  private openShortcut(id: ShortcutId): void {
    this.pauseScan();
    this.actions.openFacility(id);
  }

  /** 화면을 떠나는 행동 전에 감시를 멈춘다 */
  private pauseScan(): void {
    if (this.vm?.running) this.actions.toggleScan();
  }

  /** 시간을 hours 만큼 즉시 진행한다 (검증·디버그용, 감시 진행과 같은 경로) */
  advanceBy(hours: number): void {
    if (!this.vm || this.vm.alerts.length > 0) return;
    this.actions.advance(hours);
  }

  private callbacks(): CommandCallbacks {
    return {
      onToggleScan: () => this.actions.toggleScan(),
      onSpeed: (s) => this.setSpeed(s),
      onSelectRegion: (id) => this.selectRegion(id),
      onContact: this.actions.contact
        ? (id) => {
            this.pauseScan();
            this.actions.contact?.(id);
          }
        : undefined,
      onFocus: (f) => this.focus(f),
      missionScene: this.actions.missionScene ? (id, cls) => this.actions.missionScene?.(id, cls) ?? null : undefined,
      soldierFace: this.actions.soldierFace ? (id) => this.actions.soldierFace?.(id) ?? null : undefined,
      onLaunchMission: (id) => {
        if (this.flight) return;
        this.pauseScan();
        const target = this.vm?.missions.find((m) => m.id === id)?.regionId;
        if (this.ui) this.ui.focus = null;
        this.render();
        const go = (): void => {
          if (this.actions.openMission) this.actions.openMission(id);
          else this.actions.openFacility('ops');
        };
        // 출격 궤적: 본부 → 작전 지역 수송기 (움직임 줄이기면 바로 넘어간다)
        if (!target || !this.vm?.hqRegionId) go();
        else this.fly('transport', this.vm.hqRegionId, target, go);
      },
      onFilter: (filter) => this.setList({ filter }),
      onListTab: (listTab) => this.setList({ listTab }),
      onNews: (n) => this.openNews(n),
      onShortcut: (id) => this.openShortcut(id),
      onResearchReport: this.actions.openResearchReport
        ? (id) => {
            if (this.vm && this.vm.alerts.length > 0) return;
            this.pauseScan();
            this.actions.openResearchReport?.(id);
          }
        : undefined,
      onProgress: this.actions.openProgress ? () => this.openProgress() : undefined,
      onProgressItem: (go) => {
        if (this.vm && this.vm.alerts.length > 0) return;
        this.pauseScan();
        this.actions.openProgressItem?.(go);
      },
      progressPicture: this.actions.progressPicture,
      onAct: (alertId, actionId, targetId) => this.actions.act(alertId, actionId, targetId),
      onLaunchSatellite: (id) => this.actions.launchSatellite(id),
      onExit: () => {
        if (this.vm?.running) this.actions.toggleScan();
        this.actions.exit();
      },
    };
  }

  private frame(ts: number): void {
    if (!this.visible) return;
    const dt = this.lastTs === 0 ? 0 : Math.min(MAX_FRAME_SEC, (ts - this.lastTs) / 1000);
    this.lastTs = ts;
    this.animT += dt;
    if (this.vm && this.ui && this.vm.running && this.vm.alerts.length === 0 && dt > 0) {
      this.actions.advance(dt * SCAN_SPEEDS[this.ui.speed]);
    }
    if (!this.visible) return; // 진행 중 다른 화면으로 넘어갔다
    this.stepGlobe(dt);
    this.toasts.step(dt, (this.vm?.alerts.length ?? 0) > 0);
    if (this.vm) this.drawMap();
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  /** 지구본 보기 한 걸음: 이동 연출 → 출격 궤적 → 저절로 돌기 */
  private stepGlobe(dt: number): void {
    if (this.tween) {
      const tw = this.tween;
      const k = ease((this.animT - tw.t0) / tw.dur);
      this.view = lerpView(tw.from, tw.to, k);
      this.offX = tw.offFrom + (tw.offTo - tw.offFrom) * k;
      if (k >= 1) this.tween = null;
    }
    this.stepSortie();
    if (this.vm?.running && !reducedMotion()) {
      const turns = Math.floor(this.animT / RADAR_TURN_SEC);
      if (this.sweepTurns >= 0 && turns !== this.sweepTurns) cue('scan_sweep');
      this.sweepTurns = turns;
    } else this.sweepTurns = -1;
    this.pings = this.pings.filter((p) => this.animT - p.t0 < 9);
    if (this.flight) {
      const fl = this.flight;
      fl.view.progress = Math.min(1, Math.max(0, (this.animT - fl.t0) / fl.dur));
      if (this.animT - fl.t0 >= fl.dur + 0.3) {
        this.flight = null;
        fl.done();
      }
    }
    // 마우스가 지도 위에 있으면 저절로 돌지 않는다 (겨냥하는 동안 표지가 움직이지 않게)
    const hover = this.root.querySelector('.geo-map')?.matches(':hover') ?? false;
    const idle =
      !reducedMotion() && !hover && !this.drag && !this.tween && !this.flight && !this.sortie && !this.ui?.focus && (this.vm?.alerts.length ?? 0) === 0 && this.animT - this.lastInputT > GLOBE.idleSec;
    // 천천히 돌기 시작하고 천천히 멈춘다
    this.spin = idle ? Math.min(1, this.spin + dt * 0.6) : Math.max(0, this.spin - dt * 3);
    if (this.spin > 0) this.view = clampView({ ...this.view, lon: this.view.lon - GLOBE.spinDegPerSec * this.spin * dt });
  }

  /** 출격 궤적: from 지역 → to 지역. 궤적을 보여 준 뒤 done (움직임 줄이기면 바로 done) */
  private fly(kind: FlightView['kind'], fromRegion: RegionId, toRegion: RegionId, done: () => void): void {
    const a = this.vm?.regions.find((r) => r.id === fromRegion);
    const b = this.vm?.regions.find((r) => r.id === toRegion);
    if (!a || !b || reducedMotion() || !this.visible) {
      done();
      return;
    }
    const from = regionLonLat(a);
    const to = regionLonLat(b);
    const dist = angularDistance(from, to);
    const mid = greatCirclePoint(from, to, 0.5);
    this.lookAt({ ...mid, zoom: Math.min(1.5, Math.max(0.9, 1.55 - dist / 110)) }, 0);
    const dur = 1.1 + (dist / 180) * 0.9;
    this.flight = { view: { kind, from, to, progress: 0 }, t0: this.animT + (this.tween?.dur ?? 0) * 0.6, dur, done };
    this.syncMoving();
  }

  /**
   * 요격기 출격 연출 (결정 74·88): 격납고 발진 → 지구본에서 비행체로 접근 → 조준 고정 → 섬광. 끝나면 resolve.
   * 아무 키·클릭이면 건너뛴다. 지휘소가 보이지 않거나 움직임 줄이기면 바로 resolve 한다.
   * launch 가 있으면 편대(기체 수·외형·파일럿)를 그린다.
   */
  async flyIntercept(contactId: string, launch?: AirLaunch): Promise<void> {
    const vm = this.vm;
    const c = vm?.contacts.find((x) => x.id === contactId);
    const hq = vm?.regions.find((r) => r.id === vm.hqRegionId);
    if (!vm || !c || !hq || this.flight || this.sortie) return;
    const crafts = launch ? stageCrafts(launch) : [];
    const count = Math.max(1, crafts.length);
    const from = regionLonLat(hq);
    const to = contactLonLat(vm, c, this.animT) ?? from;
    this.lastSortie = { at: to, from, count };
    if (reducedMotion() || !this.visible) return;
    // 격납고 그림은 격납고 화면(결정 89)과 같은 것을 처음 출격할 때 불러온다
    let kit: HangarArtKit | null = null;
    try {
      const [art, view] = await Promise.all([import('../hangar/hangarArt'), import('../hangar/craftView')]);
      kit = { art, view };
    } catch {
      kit = null;
    }
    if (!this.visible || this.sortie) return;
    const label = `접촉 · ${c.ufoName} · 교전 개시`;
    return new Promise((resolve) => {
      const stage = new LaunchStage(crafts.length ? crafts : [{ look: { hullType: 'interceptor', weapon: 'air-cannon' }, name: '요격기', pilot: null }], kit);
      const geo = this.root.querySelector('.geo-map');
      geo?.append(stage.root);
      // 문 닫힌·열린 격납고와 기체를 미리 굽는다 (한 번, 연출 시작 전)
      stage.prepare(this.map.canvas.width || 960);
      // 굽는 데 걸린 시간을 다음 프레임의 dt 로 넘기지 않는다
      this.lastTs = 0;
      geo?.classList.add('sortie-on');
      this.sortie = { t0: this.animT, phase: 'hangar', from, to, count, label, stage, flash: null, done: resolve };
      this.lastInputT = this.animT;
      cue('scramble', 'boost_ignite', SORTIE_SOUND_KEYS[0]);
      // 발진하는 동안 지구본은 본부를 비춘다
      this.lookAt({ ...from, zoom: 1.4 }, 0);
      this.syncMoving();
    });
  }

  /** 출격 연출 한 걸음: 단계가 바뀌는 순간에 지구본을 옮기고 소리를 낸다 */
  private stepSortie(): void {
    const s = this.sortie;
    if (!s) return;
    const t = this.animT - s.t0;
    if (s.phase === 'hangar') {
      s.stage?.draw(t);
      if (t < SORTIE.hangar) return;
      s.stage?.root.remove();
      s.stage = null;
      s.phase = 'approach';
      this.lookAt(fitView([s.from, s.to], 1.6), 0);
      const dur = SORTIE.approach;
      this.flight = { view: { kind: 'interceptor', from: s.from, to: s.to, progress: 0, count: s.count }, t0: this.animT + 0.25, dur: dur - 0.25, done: () => undefined };
      cue('intercept_approach', undefined, SORTIE_SOUND_KEYS[1]);
      return;
    }
    if (s.phase === 'approach') {
      if (t < SORTIE.hangar + SORTIE.approach) return;
      s.phase = 'lock';
      this.flight = null;
      this.lookAt({ ...s.to, zoom: 2.2 }, 0);
      this.lock = { ...s.to, k: 0, label: s.label, t0: this.animT };
      return;
    }
    if (s.phase === 'lock') {
      const k = (t - SORTIE.hangar - SORTIE.approach) / (SORTIE.lock * 0.7);
      if (this.lock) {
          // 소리의 '고정'(0.22초)이 꺾쇠가 다 좁혀지는 순간과 맞도록 그만큼 먼저 부른다
        const lockAt = SORTIE.lock * 0.7;
        const since = this.animT - this.lock.t0;
        if (!this.lock.cued && since >= lockAt - ENGAGE_LOCK_AT) {
          this.lock.cued = true;
          cue('intercept_engage', 'missile_lock');
        }
        this.lock.k = Math.min(1, k);
      }
      if (t < SORTIE.hangar + SORTIE.approach + SORTIE.lock) return;
      s.phase = 'flash';
      const flash = document.createElement('div');
      flash.className = 'sortie-flash';
      this.root.querySelector('.geo-map')?.append(flash);
      s.flash = flash;
      return;
    }
    if (t >= SORTIE.hangar + SORTIE.approach + SORTIE.lock + SORTIE.flash) this.finishSortie();
  }

  /** 출격 연출을 끝낸다 (끝까지 갔거나 건너뜀) */
  private finishSortie(): void {
    const s = this.sortie;
    if (!s) return;
    this.sortie = null;
    // 건너뛰면 발진·접근 소리를 끊는다
    for (const key of SORTIE_SOUND_KEYS) audio.stopCue(key);
    this.root.querySelector('.geo-map')?.classList.remove('sortie-on');
    s.stage?.root.remove();
    s.flash?.remove();
    this.flight = null;
    this.lock = null;
    this.syncMoving();
    s.done();
  }

  /** 공중전에서 돌아온 결과 카드: 격추·이탈·잃음을 그 자리에 보이고 편대가 본부로 돌아온다 (결정 88) */
  private playAirReturn(outcome: NonNullable<AlertView['airOutcome']>): boolean {
    const s = this.lastSortie;
    this.lastSortie = null;
    if (!s || !this.viewInit) return false;
    const text: Record<typeof outcome, [string, string]> = {
      shotDown: ['격추 확인', PING_RGB.good],
      escaped: ['비행체 이탈 · 접촉 상실', PING_RGB.ufo],
      aborted: ['요격 중단 · 귀환', PING_RGB.mission],
      lost: ['요격기 신호 끊김', PING_RGB.ufo],
    };
    const [label, rgb] = text[outcome];
    this.pings.push({ ...s.at, age: 0, rgb, label, t0: this.animT });
    this.lookAt(fitView([s.at, s.from], 1.5), 0);
    if (outcome === 'shotDown') cue('air_kill');
    else if (outcome === 'lost') cue('signal_lost', 'radio_close');
    else cue('radio_close');
    if (outcome !== 'lost' && !reducedMotion()) {
      this.flight = {
        view: { kind: 'interceptor', from: s.at, to: s.from, progress: 0, count: s.count },
        t0: this.animT + RETURN_SEC.mark,
        dur: RETURN_SEC.fly,
        done: () => undefined,
      };
    }
    this.syncMoving();
    return true;
  }

  /** 지구본 입력: 끌기·클릭(지역 선택)·휠(확대)·조작 단추. 캔버스와 화면 뿌리는 다시 그려도 그대로라 한 번만 붙인다 */
  private bindGlobeInput(): void {
    const cv = this.map.canvas;
    cv.addEventListener('pointerdown', (e) => {
      if (!this.vm || this.vm.alerts.length > 0 || this.flight) return;
      this.drag = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY, moved: 0 };
      cv.setPointerCapture?.(e.pointerId);
      this.lastInputT = this.animT;
    });
    cv.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.lastX;
      const dy = e.clientY - d.lastY;
      d.lastX = e.clientX;
      d.lastY = e.clientY;
      d.moved += Math.abs(dx) + Math.abs(dy);
      if (d.moved < GLOBE.dragPx) return;
      const k = this.map.canvas.width / (cv.getBoundingClientRect().width || 1);
      this.tween = null;
      this.view = dragView(this.view, dx * k, dy * k, this.globeFrame().r);
      this.lastInputT = this.animT;
    });
    const end = (e: PointerEvent): void => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      this.drag = null;
      this.lastInputT = this.animT;
      if (d.moved >= GLOBE.dragPx || e.type === 'pointercancel') return;
      const id = this.map.regionAt(e.clientX, e.clientY, this.view, this.globeFrame());
      if (id) this.selectRegion(id);
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    // 휠 확대: 지도 위 어디서든 (표지 위에서도). 카드 안의 스크롤은 그대로 둔다
    this.root.addEventListener(
      'wheel',
      (e) => {
        if (!this.vm || this.vm.alerts.length > 0) return;
        const t = e.target instanceof Element ? e.target : null;
        if (!t?.closest('.geo-map') || t.closest('.focus-card')) return;
        e.preventDefault();
        this.tween = null;
        this.view = clampView({ ...this.view, zoom: this.view.zoom * Math.exp(-e.deltaY * 0.0015) });
        this.lastInputT = this.animT;
      },
      { passive: false },
    );
    this.root.addEventListener('pointerdown', () => {
      this.lastInputT = this.animT;
      if (this.sortie) this.finishSortie();
    });
    this.root.addEventListener('click', (e) => {
      const b = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-globe]') : null;
      if (b?.dataset.globe) this.globeStep(b.dataset.globe);
    });
  }

  /** 조작 단추·키보드 한 걸음 */
  private globeStep(dir: string): void {
    if (!this.vm || this.vm.alerts.length > 0) return;
    const s = GLOBE.keyStepDeg;
    const base = this.tween?.to ?? this.view;
    const off = this.tween?.offTo ?? this.offX;
    if (dir === 'home') {
      if (this.vm.hqRegionId) this.lookAtRegion(this.vm.hqRegionId, { zoom: 1 });
      return;
    }
    const next: Record<string, GlobeView> = {
      left: { ...base, lon: base.lon - s },
      right: { ...base, lon: base.lon + s },
      up: { ...base, lat: base.lat + s * 0.7 },
      down: { ...base, lat: base.lat - s * 0.7 },
      in: { ...base, zoom: base.zoom * 1.2 },
      out: { ...base, zoom: base.zoom / 1.2 },
    };
    const v = next[dir];
    if (v) this.lookAt(v, off);
  }

  /** 지도 크기·표지 크기 다시 재기 (다시 그린 뒤·크기가 바뀔 때) */
  private measure(): void {
    const overlay = this.root.querySelector<HTMLElement>('.geo-overlay');
    if (overlay) this.map.resize(overlay.clientWidth, overlay.clientHeight);
    this.overlay = measureOverlay(this.root, this.prefer);
  }

  private render(): void {
    if (!this.vm || !this.ui) return;
    // 사건 카드가 지역을 가리키면 그 지역을 선택해 지도·상세에서 보이게 한다
    const alert = this.vm.alerts[0] ?? null;
    const isNewAlert = alert !== null && alert.id !== this.shownAlertId;
    if (isNewAlert && alert.regionId && this.vm.regions.some((r) => r.id === alert.regionId)) this.ui.selectedRegionId = alert.regionId;
    this.key = structureKey(this.vm);
    const news = this.vm.news ?? [];
    const command = renderCommand(this.vm, this.ui, this.callbacks(), this.map.canvas);
    command.append(this.toasts.root);
    this.root.replaceChildren(command);
    // '소식' 목록이 열려 있으면 지금 보인 것까지 읽은 것으로 친다
    if (this.ui.listTab === 'news' || news.length === 0) this.ui.readNewsId = news[0]?.id;
    const fresh = this.toasts.sync(news, (n) => this.openNews(n), () => this.setList({ listTab: 'news' }));
    if (fresh.length > 0 && this.vm.alerts.length === 0) {
      const sound = ALERT_SOUND[fresh[0].type];
      if (sound) audio.cue(sound);
      else audio.ui('confirm');
    }
    this.movingShown = false;
    // 다시 그려도 출격 연출 덮개는 지도 위에 남긴다
    const geo = this.root.querySelector('.geo-map');
    geo?.append(this.callout.root);
    geo?.classList.toggle('sortie-on', this.sortie !== null);
    if (geo && this.sortie?.stage) geo.append(this.sortie.stage.root);
    if (geo && this.sortie?.flash) geo.append(this.sortie.flash);
    this.measure();
    if (this.pendingInitOffset) {
      this.pendingInitOffset = false;
      this.offX = this.briefOffset();
    }
    // 사건이 생기면 그 지점으로 돌아가며 확대하고, 카드를 닫으면 원래 크기로.
    // 여러 지역이 걸린 사건(납치 세 곳 등)은 걸린 지역이 한 화면에 들도록 가운데·배율을 맞춘다 (반대편이면 가장자리 표시)
    const alertRegions = alert ? this.alertRegions(alert) : [];
    if (isNewAlert && alert.airOutcome && this.lastSortie) {
      // 공중전 귀환 연출이 지구본을 맡는다 (stageAlert)
      this.zoomedForAlert = true;
    } else if (isNewAlert && alertRegions.length > 1 && this.viewInit) {
      this.lookAt(fitView(alertRegions.map((r) => regionLonLat(r)), GLOBE.alertZoom), this.briefOffset());
      this.zoomedForAlert = true;
    } else if (isNewAlert && alert.regionId && this.viewInit) {
      this.lookAtRegion(alert.regionId, { zoom: GLOBE.alertZoom });
      this.zoomedForAlert = true;
    } else if (!alert && this.zoomedForAlert) {
      this.zoomedForAlert = false;
      this.detect = null;
      // 여러 지역을 담느라 작게 본 경우는 그 배율을 지켜 걸린 지역이 계속 보이게
      const cur = this.tween?.to ?? this.view;
      this.lookAt({ ...cur, zoom: Math.min(1.1, cur.zoom) }, this.briefOffset());
    }
    // 새 사건: 지구본의 그 자리에서 상황이 먼저 벌어지고(신호 고리·탐지선) 카드는 조금 뒤에 뜬다 (결정 88, 움직임 줄이기면 바로)
    const lead = isNewAlert ? this.stageAlert(alert, alertRegions) : 0;
    if (lead > 0 && !reducedMotion()) {
      const modal = this.root.querySelector<HTMLElement>('.cmd-modal');
      modal?.classList.add('globe-lead');
      modal?.style.setProperty('--lead', `${lead}s`);
    }
    this.drawMap();
    const mapEl = this.root.querySelector('.geo-map');
    if (this.resize && mapEl) {
      this.resize.disconnect();
      this.resize.observe(mapEl);
    }
    this.shownAlertId = alert?.id ?? null;
    if (isNewAlert) {
      const sound = ALERT_SOUND[alert.type];
      const late = this.alarmAfterBlip;
      this.alarmAfterBlip = false;
      if (sound && late) setTimeout(() => this.visible && audio.cue(sound), BLIP_TO_ALARM_MS);
      else if (sound) audio.cue(sound);
      else audio.ui('confirm');
      (this.root.querySelector('.ev-opt.primary:not(:disabled)') as HTMLElement | null)?.focus({ preventScroll: true });
    }
  }

  /** 한 프레임: 표지 배치(투영) + 지구본 캔버스. 프레임 시간 측정(scripts/perf-command-map.mjs)이 이 함수를 잰다 */
  private drawMap(): void {
    if (!this.vm) return;
    const f = this.globeFrame();
    const still = reducedMotion();
    const t = still ? 0 : this.animT;
    const anchors = new Map<string, LonLat>();
    for (const c of this.vm.contacts) {
      const p = contactLonLat(this.vm, c, t);
      if (p) anchors.set(`contact:${c.id}`, p);
    }
    if (this.overlay) this.leaders = layoutOverlay(this.overlay, this.vm, this.view, f, anchors);
    this.map.draw(this.vm, this.view, f, this.animT, {
      scan: this.vm.running,
      pings: this.pings.map((p) => ({ ...p, age: this.animT - p.t0 })),
      detect: this.detect ? { ...this.detect, k: (this.animT - this.detect.t0) / 0.6 } : null,
      lock: this.lock,
      alarm: alarmActive(this.vm),
      still: reducedMotion(),
      selectedRegionId: this.ui?.selectedRegionId ?? null,
      alertRegionIds: this.vm.alerts[0] ? this.alertRegions(this.vm.alerts[0]).map((r) => r.id) : undefined,
      flight: this.flight?.view ?? null,
      leaders: this.leaders,
    });
    this.placeCallout(f, still);
    this.syncMoving();
  }

  /** 이름표: 조준 고정이 끝났으면 그 이름, 아니면 막 생긴 신호 고리의 이름 (글자가 한 자씩 찍힌다) */
  private placeCallout(f: GlobeFrame, still: boolean): void {
    const c = this.callout;
    let at: LonLat | null = null;
    let label = '';
    let sub = '';
    let rgb = PING_RGB.mission;
    let age = 99;
    if (this.lock && this.lock.k >= 1) {
      at = this.lock;
      label = this.lock.label;
      rgb = '255, 209, 102';
    } else {
      const p = this.pings.find((x) => x.label && this.animT - x.t0 >= 0 && this.animT - x.t0 < 4.5);
      if (p) {
        at = p;
        label = p.label ?? '';
        sub = p.sub ?? '';
        rgb = p.rgb;
        age = this.animT - p.t0;
      }
    }
    if (!at) {
      if (!c.root.hidden) c.root.hidden = true;
      return;
    }
    const [x, y, z] = toVec(at.lon, at.lat);
    const q = projectVec(x, y, z, viewBasis(this.view), f);
    if (q.z <= 0.1) {
      c.root.hidden = true;
      return;
    }
    const n = still ? label.length : Math.min(label.length, Math.floor(age * 24));
    const text = label.slice(0, n);
    if (c.label.textContent !== text) c.label.textContent = text;
    const subText = n >= label.length ? sub : '';
    if (c.sub.textContent !== subText) c.sub.textContent = subText;
    c.root.style.setProperty('--callout-rgb', rgb);
    c.root.hidden = false;
    const W = this.map.canvas.width;
    const left = Math.min(Math.max(4, q.x + 26), W - 260);
    const top = Math.max(4, q.y - 64);
    c.root.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
  }

  /**
   * 새 사건 카드의 지구본 연출: 걸린 지역마다 신호 고리, 비행체면 레이더 → 비행체 탐지선, 공중전 결과면 귀환.
   * 카드를 늦게 띄울 시간(초)을 돌려준다. 지역이 없는 카드(보고·연구 완료)는 0.
   */
  private stageAlert(alert: AlertView, regions: readonly RegionView[]): number {
    if (!this.vm || !this.viewInit) return 0;
    this.pings = [];
    this.detect = null;
    if (alert.airOutcome) return this.playAirReturn(alert.airOutcome) ? LEAD_SEC.airReturn : 0;
    if (regions.length === 0) return 0;
    if (alert.type === 'ufoDetected' || alert.type === 'ufoLanded') {
      const c = this.vm.contacts.find((x) => x.id === alert.targetId);
      const at = (c && contactLonLat(this.vm, c, this.animT)) || regionLonLat(regions[0]);
      this.pings.push({ ...at, age: 0, rgb: PING_RGB.ufo, label: '신호 포착', sub: c ? `${c.ufoName} · ${regions[0].name}` : regions[0].name, t0: this.animT });
      // 가장 가까운 레이더(위성·본부)에서 비행체로 탐지선
      const src = radarSources(this.vm).sort((a, b) => angularDistance(a, at) - angularDistance(b, at))[0];
      if (src && angularDistance(src, at) < 60) this.detect = { from: src, to: at, k: 0, t0: this.animT };
      cue('contact_blip', 'missile_lock');
      this.alarmAfterBlip = true;
      return LEAD_SEC.ufo;
    }
    const title = alert.title.length > 18 ? `${alert.title.slice(0, 17)}…` : alert.title;
    regions.forEach((r, i) =>
      this.pings.push({ ...regionLonLat(r), age: 0, rgb: PING_RGB.mission, label: i === 0 ? title : undefined, sub: i === 0 ? r.name : undefined, t0: this.animT + i * 0.15 }),
    );
    return LEAD_SEC.default;
  }

  /** 검증이 연출이 끝나기를 기다릴 수 있게 지도에 움직이는 중 표시 (연출을 시작하는 순간에도 바로 붙인다) */
  private syncMoving(): void {
    const moving = this.isMoving();
    if (moving !== this.movingShown) {
      this.movingShown = moving;
      this.root.querySelector('.geo-map')?.toggleAttribute('data-moving', moving);
    }
  }

  /** 진행 상황 화면 (결정 118). 사건 카드가 떠 있으면 열지 않는다 */
  private openProgress(): void {
    if (this.vm && this.vm.alerts.length > 0) return;
    this.pauseScan();
    this.actions.openProgress?.();
  }

  private handleKey(e: KeyboardEvent): void {
    if (!this.visible || !this.vm) return;
    // 이 화면이 떠 있는 동안 아래 화면(app.ts 의 window 키 입력)으로 키가 새지 않게 한다
    e.stopPropagation();
    if (this.sortie) {
      // 출격 연출: 아무 키나 누르면 건너뛴다 (결정 88)
      e.preventDefault();
      this.finishSortie();
      return;
    }
    if (e.repeat) return;
    if (this.vm.alerts.length > 0) {
      if (e.key === 'Enter') {
        // 초점이 다른 버튼에 있으면 그 버튼의 기본 동작에 맡긴다
        if (document.activeElement instanceof HTMLButtonElement && this.root.contains(document.activeElement)) return;
        const primary = this.root.querySelector('.ev-opt.primary:not(:disabled)') as HTMLButtonElement | null;
        if (primary) {
          e.preventDefault();
          primary.click();
        }
      }
      return;
    }
    if (this.flight) return; // 출격 궤적 중
    const focus = this.ui?.focus ?? null;
    if (focus && e.key === 'Escape') {
      e.preventDefault();
      audio.ui('back');
      this.focus(null);
      return;
    }
    if (focus && e.key === 'Enter') {
      if (document.activeElement instanceof HTMLButtonElement && this.root.contains(document.activeElement)) return;
      const go = this.root.querySelector('.brief-go:not(:disabled)') as HTMLButtonElement | null;
      if (go) {
        e.preventDefault();
        go.click();
      }
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      audio.ui(this.vm.running ? 'back' : 'confirm');
      this.actions.toggleScan();
      return;
    }
    // 시설 바로가기 (결정 93): 아래 메뉴 순서대로 1~8, B = 기지 건설. 시설 화면의 왼쪽 메뉴와 같은 번호다
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const list = this.vm.shortcuts ?? DEFAULT_SHORTCUTS;
      const pick = /^[1-9]$/.test(e.key) ? list[Number(e.key) - 1] : e.key === 'b' || e.key === 'B' ? list.find((s) => s.id === 'build') : undefined;
      if (pick && !pick.disabled) {
        e.preventDefault();
        this.openShortcut(pick.id);
        return;
      }
    }
    if ((e.key === 'p' || e.key === 'P') && !e.ctrlKey && !e.metaKey && !e.altKey && this.actions.openProgress) {
      e.preventDefault();
      this.openProgress();
      return;
    }
    // 지구본 키보드 조작 (결정 74): 화살표 회전, +/- 확대, H 본부
    const dir: Record<string, string> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', '+': 'in', '=': 'in', '-': 'out', h: 'home', H: 'home' };
    const d = dir[e.key];
    if (d) {
      e.preventDefault();
      this.globeStep(d);
    }
  }
}

/** 출격 편대 → 발진 장면의 기체들 (편대장 먼저) */
function stageCrafts(launch: AirLaunch): StageCraft[] {
  const entries = [{ interceptor: launch.interceptor, pilot: launch.pilot ?? null }, ...(launch.wing ?? []).map((w) => ({ interceptor: w.interceptor, pilot: w.pilot ?? null }))];
  return entries.slice(0, 3).map((e, i) => {
    const lo = resolveLoadout(e.interceptor);
    return {
      look: { hullType: e.interceptor.hullType, weapon: lo.weaponPart, missile: lo.missilePart, modules: e.interceptor.moduleParts, slot: i as 0 | 1 | 2 },
      name: e.interceptor.name,
      pilot: e.pilot ? e.pilot.callsign : null,
    };
  });
}

/** 지구본 이름표 DOM */
function makeCallout(): { root: HTMLDivElement; label: HTMLElement; sub: HTMLElement } {
  const root = document.createElement('div');
  root.className = 'geo-callout';
  root.hidden = true;
  root.setAttribute('role', 'status');
  const label = document.createElement('b');
  const sub = document.createElement('small');
  root.append(label, sub);
  return { root, label, sub };
}
