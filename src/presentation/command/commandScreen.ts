// 지휘소 화면 컨트롤러: 화면 선택 상태(속도·선택 지역)만 들고, 그리기는 view.ts 순수 함수에 맡긴다.
// 캠페인 시간을 흘리고 사건을 만드는 것은 소유자(app.ts 통합, 메타 규칙)의 일이다. 계약은 04 문서 7.7절 콜백을 따른다.
//   - 감시 진행 중(vm.running && 사건 카드 없음)에는 매 프레임 actions.advance(실시간 × 속도)를 부른다.
//   - 소유자는 상태가 바뀌면 update(vm) 을 부른다. 시각·남은 시간만 다르면 글자만 고치고, 구조가 바뀌면 다시 그린다.
//   - 사건이 생기면 소유자가 running=false 로 멈추고 alerts 에 카드를 넣는다. 맨 앞 카드를 띄우고 행동을 act 로 알린다.
import './command.css';
import { audio } from '../../audio';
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
  type RegionId,
  type ScanSpeedIndex,
  type ShortcutId,
} from './model';
import { WorldMap } from './map';
import { visualSettings } from '../visualSettings';
import { alarmActive, arrangePins, renderCommand, updateLive, type CommandCallbacks } from './view';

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
  act(alertId: string, actionId: CommandActionId): void;
  /** 비행체 브리핑의 "요격 준비" (앱 통합, 선택): 요격기 선택 창을 연다 */
  contact?(contactId: string): void;
  /**
   * 작전 브리핑의 "출격 준비로" (결정 49, 선택): 그 작전을 고른 채 기지 출격 준비 화면으로 간다.
   * 없으면 작전실 바로가기(openFacility('ops'))로 대신한다
   */
  openMission?(missionId: string): void;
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
  facilityDone: 'build_done',
  excavationDone: 'build_done',
};

/** 한 프레임에 흘릴 수 있는 실시간 상한 (탭 전환 뒤 큰 dt 로 사건을 건너뛰지 않게) */
const MAX_FRAME_SEC = 0.1;

export class CommandScreen {
  private vm: CommandViewModel | null = null;
  private ui: CommandUiState | null = null;
  private key = '';
  private shownAlertId: string | null = null;
  private readonly root: HTMLDivElement;
  private readonly map = new WorldMap();
  private raf = 0;
  private lastTs = 0;
  private animT = 0;
  private readonly onKey = (e: KeyboardEvent): void => this.handleKey(e);
  /** 지도 크기가 바뀌면 핀 자리를 다시 잡는다 */
  private readonly resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => arrangePins(this.root));

  constructor(
    host: HTMLElement,
    private readonly actions: CommandActions,
  ) {
    this.root = document.createElement('div');
    this.root.className = 'screen command-screen hidden';
    host.append(this.root);
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  /** 현재 화면 선택 상태 (검증용 복사본) */
  get uiState(): CommandUiState | null {
    return this.ui ? { ...this.ui } : null;
  }

  show(vm: CommandViewModel): void {
    this.vm = vm;
    if (!this.ui) this.ui = initialCommandUi(vm);
    this.root.classList.remove('hidden');
    document.addEventListener('keydown', this.onKey);
    this.render();
    this.lastTs = 0;
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame((ts) => this.frame(ts));
  }

  hide(): void {
    this.resize?.disconnect();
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
    this.actions.selectRegion?.(id);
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
  }

  private setList(patch: { filter?: MissionFilter; listTab?: ListTab }): void {
    if (!this.ui) return;
    Object.assign(this.ui, patch);
    this.render();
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
      onLaunchMission: (id) => {
        this.pauseScan();
        if (this.ui) this.ui.focus = null;
        this.render();
        if (this.actions.openMission) this.actions.openMission(id);
        else this.actions.openFacility('ops');
      },
      onFilter: (filter) => this.setList({ filter }),
      onListTab: (listTab) => this.setList({ listTab }),
      onMapClick: (x, y) => {
        const id = this.map.regionAt(x, y);
        if (id) this.selectRegion(id);
      },
      onShortcut: (id) => {
        if (this.vm?.running) this.actions.toggleScan();
        this.actions.openFacility(id);
      },
      onAct: (alertId, actionId) => this.actions.act(alertId, actionId),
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
    if (this.vm) this.drawMap();
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private render(): void {
    if (!this.vm || !this.ui) return;
    // 사건 카드가 지역을 가리키면 그 지역을 선택해 지도·상세에서 보이게 한다
    const alert = this.vm.alerts[0] ?? null;
    const isNewAlert = alert !== null && alert.id !== this.shownAlertId;
    if (isNewAlert && alert.regionId && this.vm.regions.some((r) => r.id === alert.regionId)) this.ui.selectedRegionId = alert.regionId;
    this.key = structureKey(this.vm);
    this.root.replaceChildren(renderCommand(this.vm, this.ui, this.callbacks(), this.map.canvas));
    this.drawMap();
    arrangePins(this.root);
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

  private drawMap(): void {
    if (!this.vm) return;
    this.map.draw(this.vm, this.ui?.selectedRegionId ?? null, this.animT, { alarm: alarmActive(this.vm), still: reducedMotion() });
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
    }
  }
}
