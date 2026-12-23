// 지휘소 화면 컨트롤러: 화면 선택 상태(속도·선택 지역)와 지구본 보기(결정 74)를 들고, 그리기는 view.ts·map.ts 에 맡긴다.
// 지구본: 끌어서 돌리고(휠·키보드로 확대·회전), 가만히 두면 천천히 돈다. 사건이 생기면 그 지점으로 돌아가며 확대하고,
// 작전·지역을 고르면 그쪽으로 돈다. 출격하면 기지에서 목적지로 나는 궤적을 보여 준 뒤 넘어간다.
// 움직임 줄이기 설정이면 회전 연출 없이 바로 그 자리로 간다.
// 캠페인 시간을 흘리고 사건을 만드는 것은 소유자(app.ts 통합, 메타 규칙)의 일이다. 계약은 04 문서 7.7절 콜백을 따른다.
//   - 감시 진행 중(vm.running && 사건 카드 없음)에는 매 프레임 actions.advance(실시간 × 속도)를 부른다.
//   - 소유자는 상태가 바뀌면 update(vm) 을 부른다. 시각·남은 시간만 다르면 글자만 고치고, 구조가 바뀌면 다시 그린다.
//   - 사건이 생기면 소유자가 running=false 로 멈추고 alerts 에 카드를 넣는다. 맨 앞 카드를 띄우고 행동을 act 로 알린다.
import './command.css';
import { audio } from '../../audio';
import { NewsToasts } from './newsToast';
import {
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
import { WorldMap, regionLonLat, type FlightView, type Leader } from './map';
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
  /** 지역 선택 알림 (7.7, 선택). 화면은 스스로 선택을 그린다 */
  selectRegion?(regionId: RegionId): void;
  /** 기지 시설 바로가기 (확장) */
  openFacility(id: ShortcutId): void;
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
  facilityDone: 'build_done',
  excavationDone: 'build_done',
};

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

  show(vm: CommandViewModel): void {
    this.vm = vm;
    if (!this.ui) this.ui = initialCommandUi(vm);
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
    return this.tween !== null || this.flight !== null || (this.drag !== null && this.drag.moved >= GLOBE.dragPx) || this.spin > 0;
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
      onShortcut: (id) => {
        if (this.vm?.running) this.actions.toggleScan();
        this.actions.openFacility(id);
      },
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
      !reducedMotion() && !hover && !this.drag && !this.tween && !this.flight && !this.ui?.focus && (this.vm?.alerts.length ?? 0) === 0 && this.animT - this.lastInputT > GLOBE.idleSec;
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
   * 요격기 출격 궤적 (앱 통합, 결정 74): 기지 → 비행체 지역. 궤적이 끝나면 resolve.
   * 지휘소가 보이지 않거나 움직임 줄이기면 바로 resolve 한다.
   */
  flyIntercept(contactId: string, fromRegion?: RegionId): Promise<void> {
    const c = this.vm?.contacts.find((x) => x.id === contactId);
    const from = fromRegion ?? this.vm?.hqRegionId;
    return new Promise((resolve) => {
      if (!c || !from || this.flight) resolve();
      else this.fly('interceptor', from, c.regionId, resolve);
    });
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
    this.root.addEventListener('pointerdown', () => (this.lastInputT = this.animT));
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
    this.measure();
    if (this.pendingInitOffset) {
      this.pendingInitOffset = false;
      this.offX = this.briefOffset();
    }
    // 사건이 생기면 그 지점으로 돌아가며 확대하고, 카드를 닫으면 원래 크기로.
    // 여러 지역이 걸린 사건(납치 세 곳 등)은 걸린 지역이 한 화면에 들도록 가운데·배율을 맞춘다 (반대편이면 가장자리 표시)
    const alertRegions = alert ? this.alertRegions(alert) : [];
    if (isNewAlert && alertRegions.length > 1 && this.viewInit) {
      this.lookAt(fitView(alertRegions.map((r) => regionLonLat(r)), GLOBE.alertZoom), this.briefOffset());
      this.zoomedForAlert = true;
    } else if (isNewAlert && alert.regionId && this.viewInit) {
      this.lookAtRegion(alert.regionId, { zoom: GLOBE.alertZoom });
      this.zoomedForAlert = true;
    } else if (!alert && this.zoomedForAlert) {
      this.zoomedForAlert = false;
      // 여러 지역을 담느라 작게 본 경우는 그 배율을 지켜 걸린 지역이 계속 보이게
      const cur = this.tween?.to ?? this.view;
      this.lookAt({ ...cur, zoom: Math.min(1.1, cur.zoom) }, this.briefOffset());
    }
    // 새 사건: 지구본이 그 지점으로 도는 것을 먼저 보여 주고 카드는 조금 뒤에 뜬다 (움직임 줄이기면 바로)
    if (isNewAlert && alertRegions.length > 0 && this.viewInit && !reducedMotion()) {
      this.root.querySelector('.cmd-modal')?.classList.add('globe-lead');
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
      if (sound) audio.cue(sound);
      else audio.ui('confirm');
      (this.root.querySelector('.ev-opt.primary:not(:disabled)') as HTMLElement | null)?.focus({ preventScroll: true });
    }
  }

  /** 한 프레임: 표지 배치(투영) + 지구본 캔버스. 프레임 시간 측정(scripts/perf-command-map.mjs)이 이 함수를 잰다 */
  private drawMap(): void {
    if (!this.vm) return;
    const f = this.globeFrame();
    if (this.overlay) this.leaders = layoutOverlay(this.overlay, this.vm, this.view, f);
    this.map.draw(this.vm, this.view, f, this.animT, {
      alarm: alarmActive(this.vm),
      still: reducedMotion(),
      selectedRegionId: this.ui?.selectedRegionId ?? null,
      alertRegionIds: this.vm.alerts[0] ? this.alertRegions(this.vm.alerts[0]).map((r) => r.id) : undefined,
      flight: this.flight?.view ?? null,
      leaders: this.leaders,
    });
    this.syncMoving();
  }

  /** 검증이 연출이 끝나기를 기다릴 수 있게 지도에 움직이는 중 표시 (연출을 시작하는 순간에도 바로 붙인다) */
  private syncMoving(): void {
    const moving = this.isMoving();
    if (moving !== this.movingShown) {
      this.movingShown = moving;
      this.root.querySelector('.geo-map')?.toggleAttribute('data-moving', moving);
    }
  }

  private handleKey(e: KeyboardEvent): void {
    if (!this.visible || !this.vm) return;
    // 이 화면이 떠 있는 동안 아래 화면(app.ts 의 window 키 입력)으로 키가 새지 않게 한다
    e.stopPropagation();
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
    // 지구본 키보드 조작 (결정 74): 화살표 회전, +/- 확대, H 본부
    const dir: Record<string, string> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', '+': 'in', '=': 'in', '-': 'out', h: 'home', H: 'home' };
    const d = dir[e.key];
    if (d) {
      e.preventDefault();
      this.globeStep(d);
    }
  }
}
