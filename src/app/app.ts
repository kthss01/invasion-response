// 앱 계층: 화면 상태 전환, 고정 스텝 루프, 입력 연결, 포커스 이탈 처리.
import { RuleGuide } from '../presentation/guide/ruleGuide';
import { focusReady, frameOn, focusPoint, gradeCard, PREVIEW_INTRO_SEC, type CardLook } from '../presentation/sandbox/cardLook';
import { crowdFamilyForChapter } from '../content/visuals';
import { squadDrawStates } from './squadDraw';
import { lootDrawStates, lootHud } from './lootDraw';
import type { LootDropView, LootHudView } from '../presentation/lootView';
import { queueCommand } from '../simulation/commands';
import { TacticalControls } from '../presentation/tactical/tacticalControls';
import type { SoldierDrawState } from '../presentation/squadView';
import { ReloadSteps } from '../presentation/soldier/reloadSteps';
import { noteReloadSteps } from '../presentation/soldier/soldierActs';
import { audio } from '../audio';
import { frameLoad } from '../presentation/frameLoad';
import { onVisualSettings, visualSettings } from '../presentation/visualSettings';
import { BALANCE } from '../content/balance';
import { CHAPTERS, DEFAULT_CHAPTER, type ChapterDef } from '../content/chapters';
import { CampaignUi } from '../presentation/campaignUi';
import { Renderer } from '../presentation/renderer';
import { placeForMission } from '../terrain/places';
import { Ui } from '../presentation/ui';
import { Compass } from '../presentation/guide/compass';
import { Minimap } from '../presentation/minimap/minimap';
import { chooseUpgrade } from '../simulation/progression';
import { chooseTactic, rerollTactics } from '../simulation/shift';
import { PICK_GUARD_SEC } from '../presentation/shift/tacticPicker';
import { setMoveInput, step } from '../simulation/simulation';
import { createRunState, type Enemy, type RunState } from '../simulation/state';
import type { RunLaunch } from '../squad/contract';
import { CampaignFlow } from './campaignFlow';
import { Input } from './input';
import { SandboxFlow, type SandboxRunHook } from './sandboxFlow';
import { attachSandbox } from '../sandbox/tools';
import type { CrowdFamily } from '../content/visuals';
import { bossName, commandRadio } from '../presentation/objectiveText';

/** 성능 계측 기록 (검증 훅에서만 활성화). 단위 ms. */
export interface FrameMetrics {
  frame: number[]; // rAF 간격
  sim: number[]; // 프레임당 시뮬레이션 시간
  tick: number[]; // 틱 1회 시간
  render: number[]; // 렌더 + HUD 시간
  droppedFrames: number; // 최대 스텝 제한에 걸린 프레임 수
}

/**
 * 앱 화면 상태. 시뮬레이션 단계(playing/levelup/ended)와 구분한다.
 * - 캠페인 흐름(기본): title(새 타이틀) → prologue(새 캠페인만) → command(지구본) ↔ base(시설 화면) → run → debrief → command, command → air(요격) → command
 * - 예전 흐름(개발·E2E 빌드의 ?legacy): title(예전 타이틀) → select·briefing(작전 선택) 또는 바로 run → result
 * - 테스트 모드(결정 40): title → sandbox(설정) → run(테스트 런) → sandbox(결과). 캠페인 저장·메타와 분리
 */
export type AppMode = 'title' | 'prologue' | 'base' | 'command' | 'debrief' | 'defeat' | 'ending' | 'air' | 'sandbox' | 'select' | 'briefing' | 'run' | 'paused' | 'result';

export interface AppOptions {
  /** 예전 타이틀·작전 선택 흐름 (개발·E2E 빌드의 ?legacy 에서만 켠다. 런 규칙 검증 스크립트용) */
  legacy?: boolean;
  /** 새 캠페인을 시작할 때 프롤로그를 보인다 (결정 69). 기본 켜짐 */
  prologue?: boolean;
}

const DIGITS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7'];
const NUMPAD = ['Numpad1', 'Numpad2', 'Numpad3', 'Numpad4', 'Numpad5', 'Numpad6', 'Numpad7'];

function randomSeed(): number {
  return (Math.random() * 2 ** 32) >>> 0;
}

/** 첫 조우 드러내기 감속 (03 4.2 개정 2): 새 적이 처음 화면에 들어오면 0.5초 동안 시간 배율을 낮춘다 [잠정] */
const FIRST_SIGHT_SLOW_SEC = 0.5;
const FIRST_SIGHT_SLOW_MUL = 0.35;
const MAX_FRAME = 0.1; // 한 프레임에서 처리할 최대 실제 시간 (탭 복귀 시 폭발적 catch-up 방지)
const MAX_STEPS = 5; // 한 프레임 최대 고정 스텝 수 (docs/architecture/02-game-simulation.md)

export class App {
  mode: AppMode = 'title';
  metrics: FrameMetrics | null = null;
  /** 검증용 분대 미리보기 표시 (있으면 실제 분대 대신 그린다, 검증 훅 squadPreview) */
  squadPreview: SoldierDrawState[] | null = null;
  /** 검증용 전리품 미리보기 (있으면 실제 전리품 대신 그린다, 검증 훅 lootPreview) */
  lootPreview: { drops: LootDropView[]; hud: LootHudView } | null = null;
  state: RunState | null = null;
  /** 현재(또는 마지막으로 고른) 작전 */
  chapter: ChapterDef = DEFAULT_CHAPTER;
  /** 작전 선택 흐름으로 시작한 런이면 true (결과를 디브리핑으로 보여준다). 타이틀의 "시작"은 false. */
  campaignRun = false;
  /** 캠페인 흐름(기지에서 출격)으로 시작한 런이면 true. 끝나면 메타 반영 → 디브리핑 */
  flowRun = false;
  /** 예전 타이틀 흐름 */
  readonly legacy: boolean;
  /** 캠페인 흐름 (타이틀·기지·지휘소·디브리핑, 저장) */
  readonly flow: CampaignFlow;
  /** 테스트 모드 흐름 (결정 40, 캠페인 저장과 분리) */
  readonly sandbox: SandboxFlow;
  /** 테스트 모드 지상 런이면 그 연결. 있으면 결과를 메타에 반영하지 않고 테스트 모드 결과 화면으로 간다 */
  sandboxRun: SandboxRunHook | null = null;
  private campaign: CampaignUi;
  /** 검증 훅에서 스프라이트 상태를 확인할 수 있도록 읽기 전용 공개 */
  readonly renderer: Renderer;
  private ui: Ui;
  /** 화면 아래 아이템 바·투척 조준·탈출 요청·수송기 연출·장전 외침 (분대 설계 12.1·12.2·12.4) */
  readonly tactical: TacticalControls;
  /** 목표 방향 화살표와 미니맵 (결정 66, 표시 전용) */
  readonly compass = new Compass();
  readonly minimap: Minimap;
  private input: Input;
  private accumulator = 0;
  /** 첫 조우 감속이 남은 실제 시간(초) */
  private slowLeft = 0;
  /** 이번 런에서 새로 조우한 키 (캠페인 "조우함" 기록, 03 4.2) */
  private runSights = new Set<string>();
  /** 장전 단계 이벤트: 그림과 소리가 같은 순간에 맞춘다 (결정 73) */
  private readonly reloadSteps = new ReloadSteps();
  /** 체력 칸·분대 레벨 안내 무전 (결정 91) */
  private readonly ruleGuide = new RuleGuide();
  private levelUpOpenedAt = 0;
  private shownChoicesFor: readonly string[] | null = null;
  private lastTime = 0;
  private clock = 0;
  /** 게임 화면 캔버스 (상황 카드 장면 그림을 떠 올 때 읽는다) */
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, options: AppOptions = {}) {
    this.canvas = canvas;
    this.legacy = options.legacy ?? false;
    this.renderer = new Renderer(canvas);
    this.input = new Input(window);
    this.ui = new Ui(uiRoot, {
      onStart: () => this.startRun(),
      onResume: () => this.resume(),
      onRetry: () => this.startRun(),
      onTitle: () => (this.sandboxRun ? this.endSandboxRun() : this.flowRun ? this.abandonFlowRun() : this.toTitle()),
      onPause: () => this.pause(),
      onChoose: (i) => this.choose(i),
      onRerollTactics: () => this.rerollTactics(),
      onCampaign: () => this.toChapters(),
      onAbort: () => this.requestAbort(),
    });
    this.minimap = new Minimap(this.ui.mapSlot);
    this.renderer.addScreenLayer(this.compass.layer);
    this.campaign = new CampaignUi(uiRoot, {
      onPick: (c) => this.toBriefing(c),
      onLaunch: () => this.launchChapter(),
      onBack: () => (this.mode === 'briefing' ? this.toChapters() : this.toTitle()),
      onRetry: () => this.startRun(randomSeed(), this.chapter, true),
      onNext: () => this.toNextChapter(),
      onChapters: () => this.toChapters(),
      onTitle: () => this.toTitle(),
    });
    this.flow = new CampaignFlow(uiRoot, {
      startCampaignRun: (launch, known, storyChapter) => this.startCampaignRun(launch, launch.mission.seed, known, storyChapter),
      runSights: () => [...this.runSights],
      previewMissionRun: (launch, crowd, w, h, look, hide) => this.previewMissionRun(launch, crowd, w, h, look, hide),
      openSandbox: () => this.sandbox.open(),
      prologueOnStart: options.prologue ?? true,
      onScreen: (screen) => {
        this.sandboxRun = null;
        this.sandbox.hide();
        this.enterScreen(screen);
      },
    });
    // 전술 조작은 명령 큐로만 시뮬레이션에 들어간다 (다음 틱에 적용, 결정성 유지)
    this.tactical = new TacticalControls(uiRoot, canvas, this.renderer, {
      queue: (cmd) => {
        if (this.state && this.mode === 'run') queueCommand(this.state, cmd);
      },
    });
    this.sandbox = new SandboxFlow(uiRoot, {
      startSandboxRun: (launch, crowd, hook) => this.startSandboxRun(launch, crowd, hook),
      previewSandboxRun: (launch, crowd, hook, w, h, look) => this.previewSandboxRun(launch, crowd, hook, w, h, look),
      runState: () => (this.sandboxRun ? this.state : null),
      enterSandbox: () => {
        this.flow.hideAll();
        this.enterScreen('sandbox');
      },
      toTitle: () => this.toTitle(),
      endSandboxRun: () => this.endSandboxRun(),
    });
    this.input.onAction((code, e) => this.handleKey(code, e));
    this.input.onRelease((code) => {
      if (this.mode === 'run') this.tactical.handleKeyUp(code); // 길게 눌러 겨누던 투척
    });

    const onResize = () => this.renderer.resize(BALANCE.world.viewWidth, BALANCE.world.viewHeight);
    window.addEventListener('resize', onResize);
    onResize();
    onVisualSettings((v) => !v.autoQuality && frameLoad.reset() && onResize());
    this.onLoadLevel = onResize;

    // 포커스 이탈 시 자동 일시정지
    window.addEventListener('blur', () => this.autoPause());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.autoPause();
    });

    this.toTitle();
    requestAnimationFrame((t) => this.frame(t));
  }

  /**
   * 런 시작. 인수 없이 부르면 챕터 1(현행 규칙)로 바로 시작하는 기본 흐름이다.
   * campaign 이 true 면 결과를 작전 디브리핑으로 보여준다.
   */
  startRun(seed = randomSeed(), chapter: ChapterDef = DEFAULT_CHAPTER, campaign = false): void {
    this.leaveSandbox();
    this.chapter = chapter;
    this.campaignRun = campaign;
    this.flowRun = false;
    this.beginRun(createRunState(seed, BALANCE, chapter));
  }

  /** 캠페인 흐름 출격: 메타가 만든 RunLaunch(작전·분대·위협도·캠페인 보정)로 런을 시작한다 */
  /** @param storyChapter 지금 진행 중인 스토리 챕터 번호. 일반 미션·추락지의 군중 계통은 이 챕터를 따른다 (결정 32 안 A) */
  startCampaignRun(launch: RunLaunch, seed = launch.mission.seed, known: Iterable<string> = [], storyChapter?: number): void {
    this.leaveSandbox();
    this.campaignRun = false;
    this.flowRun = true;
    const state = createRunState(seed, BALANCE, launch);
    this.chapter = state.chapter;
    this.beginRun(state, known);
    this.ruleGuide.start(state);
    // 스토리 작전은 자기 챕터 번호로, 그 밖은 진행 중인 스토리 챕터의 계통으로 (null 이면 렌더러가 챕터 번호로 정한다)
    this.renderer.setCrowdFamily(launch.mission.story || storyChapter === undefined ? null : crowdFamilyForChapter(storyChapter));
  }

  /**
   * 테스트 모드 지상 런 (결정 40): 테스트 설정으로 만든 RunLaunch 를 기존 경로(createRunState)로 시작하고 보조 기능을 붙인다.
   * 결과는 메타에 반영하지 않고 hook.onEnd 로 테스트 모드 결과 화면에 넘긴다.
   */
  startSandboxRun(launch: RunLaunch, crowd: CrowdFamily | null, hook: SandboxRunHook): void {
    this.campaignRun = false;
    this.flowRun = false;
    const state = createRunState(launch.mission.seed, BALANCE, launch);
    attachSandbox(state, hook.options);
    hook.setup?.(state); // 도중 시작 상황 (결정 75)
    this.chapter = state.chapter;
    this.beginRun(state);
    this.sandboxRun = hook;
    this.renderer.setCrowdFamily(crowd);
  }

  /**
   * 상황 카드 장면 그림 (결정 75): 그 상황의 런을 따로 만들어 잠깐(0.6초) 진행한 뒤, 실제 렌더러로 한 장 그려 w×h 그림으로 떠 온다.
   * 진행 중인 런이 있으면 그리지 않는다(null). 그린 뒤 렌더러 연출 상태를 비운다.
   * 카드 구도(look): 핵심 대상에 2~3배 가까이 대고, HP 띠·화면 표시·첫 조우 고리를 빼고, 시간대 빛을 얹는다 (그림 전용)
   */
  previewSandboxRun(launch: RunLaunch, crowd: CrowdFamily | null, hook: SandboxRunHook, w: number, h: number, look: CardLook): HTMLCanvasElement | null {
    if (this.state) return null;
    const state = createRunState(launch.mission.seed, BALANCE, launch);
    attachSandbox(state, { ...hook.options, invincible: true });
    hook.setup?.(state);
    return this.previewState(state, crowd, w, h, look);
  }

  /**
   * 캠페인 작전 장면 그림 (작전실·지구본 브리핑): 그 작전의 런을 따로 만들어 잠깐 진행해 그린다. 캠페인 상태는 건드리지 않는다.
   * hide 로 아직 만나지 못한 적을 그림에서 뺀다. 진행 중인 런이 있으면 null
   */
  previewMissionRun(launch: RunLaunch, crowd: CrowdFamily | null, w: number, h: number, look: CardLook, hide?: (e: Enemy) => boolean): HTMLCanvasElement | null {
    if (this.state) return null;
    return this.previewState(createRunState(launch.mission.seed, BALANCE, launch), crowd, w, h, look, hide);
  }

  /** 미리보기 런을 진행하고 그린다 (상황 카드·작전 그림 공통) */
  private previewState(state: RunState, crowd: CrowdFamily | null, w: number, h: number, look: CardLook, hide?: (e: Enemy) => boolean): HTMLCanvasElement {
    // 잠깐 진행한다. 처음부터 시작하면 분대를 내려 준 수송기가 떠날 때까지 (그림마다 같은 수송기가 가운데를 차지하지 않게)
    const hz = 1 / BALANCE.run.fixedDt;
    if (look.startSec && look.startSec > state.time) {
      // 늦게 나오는 대상(지휘체·포획 대상)을 담는 그림: 그 시각 바로 앞으로 건너뛴다 (그림 전용 런)
      state.tick = Math.round(look.startSec * hz);
      state.time = state.tick / hz;
    }
    const settle = Math.round(look.settle * hz);
    for (let i = 0; i < 600 && state.phase === 'playing' && (i < settle || state.time < PREVIEW_INTRO_SEC); i++) step(state);
    // 대상(응답회·표적 등)이 늦게 오는 카드는 화면 안에 들 때까지 조금 더 (최대 look.wait 초, 30틱마다 본다)
    const waitTicks = Math.round(look.wait * hz);
    for (let i = 0; i < waitTicks && state.phase === 'playing' && (i % 30 !== 0 || !focusReady(state, look.focus)); i++) step(state);
    this.renderer.reset();
    this.renderer.setCrowdFamily(crowd);
    this.renderer.setSquad(squadDrawStates(state));
    this.renderer.setLoot(lootDrawStates(state));
    const frame = frameOn(state.player, focusPoint(state, look.focus), look, BALANCE.world.viewWidth, BALANCE.world.viewHeight);
    // 분대 화면 안의 것만 그리는 목표 그림(호송·확산 저지·돌입)이 그림 가운데의 것을 그리도록, 버리는 미리보기 런의 기준점을 옮긴다
    state.player.x = frame.x;
    state.player.y = frame.y;
    this.renderer.setPreview({ ...frame, hide });
    try {
      this.renderer.render(state, state.time);
    } finally {
      this.renderer.setPreview(null);
    }
    // 화면 가운데를 w:h 비율로 잘라 시간대 빛을 얹는다
    const out = gradeCard(this.canvas, w, h, look.time);
    this.renderer.setSquad(null);
    this.renderer.setLoot(null);
    this.renderer.takeFirstSights();
    this.renderer.reset();
    return out;
  }

  /** 테스트 모드 지상 런을 끝낸다 (끝난 런이면 결과, 진행 중이면 중단 결과) */
  endSandboxRun(): void {
    const hook = this.sandboxRun;
    const state = this.state;
    if (!hook || !state) return;
    this.sandboxRun = null;
    this.ui.hideBanner();
    this.campaign.hideRadio();
    hook.onEnd(state);
  }

  /** 테스트 모드 표시를 모두 내린다 (캠페인·예전 흐름 런을 시작할 때) */
  private leaveSandbox(): void {
    this.sandboxRun = null;
    this.sandbox.hide();
  }

  /** 런이 아닌 화면 상태로 (캠페인 화면·테스트 모드 화면): 런·HUD·예전 화면을 내린다 */
  private enterScreen(mode: AppMode): void {
    this.state = null;
    this.mode = mode;
    this.input.clear();
    this.ui.setHudVisible(false);
    this.campaign.setHudVisible(false);
    this.ui.hideBanner();
    this.ui.show(null);
    this.campaign.show(null);
  }

  /** @param known 캠페인에서 이미 조우한 적 키 (첫 조우 연출을 다시 띄우지 않는다). 캠페인 밖 런은 빈 것 */
  private beginRun(state: RunState, known: Iterable<string> = []): void {
    this.flow.hideAll(); // 검증 훅이 캠페인 화면 위에서 바로 런을 시작해도 화면이 남지 않게
    this.state = state;
    this.ruleGuide.start(null); // 캠페인 출격만 startCampaignRun 이 다시 켠다
    this.renderer.reset();
    this.renderer.setKnownAliens(known);
    audio.setSite(placeForMission(state.launch.mission, state.seed)); // 전장 장소 → 환경음 (결정 52)
    this.renderer.setCrowdFamily(null);
    this.runSights.clear();
    this.slowLeft = 0;
    this.input.clear();
    this.accumulator = 0;
    this.mode = 'run';
    this.ui.show(null);
    this.campaign.show(null);
    this.ui.hideBanner();
    this.campaign.hideRadio();
    this.ui.setHudVisible(true);
    this.campaign.setHudVisible(true);
    this.tactical.reset(state);
    this.compass.reset();
    this.minimap.reset();
    this.ui.updateHud(this.state);
    this.campaign.updateHud(this.state);
  }

  toTitle(): void {
    this.leaveSandbox();
    if (!this.legacy) {
      this.flowRun = false;
      this.flow.showTitle();
      return;
    }
    this.flow.hideAll();
    this.state = null;
    this.mode = 'title';
    this.ui.setHudVisible(false);
    this.campaign.setHudVisible(false);
    this.ui.hideBanner();
    this.campaign.show(null);
    this.ui.show('title');
  }

  /** 캠페인 런 도중 일시정지 메뉴의 "타이틀로": 작전을 철수로 처리하고 저장한 뒤 타이틀 */
  private abandonFlowRun(): void {
    this.flowRun = false;
    this.flow.abandonRun();
  }

  /** 작전 선택 화면 (진행 저장 없이 챕터 1~3 모두 열림) */
  toChapters(): void {
    this.flow.hideAll();
    this.state = null;
    this.mode = 'select';
    this.input.clear();
    this.ui.setHudVisible(false);
    this.campaign.setHudVisible(false);
    this.ui.hideBanner();
    this.ui.show(null);
    this.campaign.show('select');
  }

  toBriefing(chapter: ChapterDef): void {
    this.chapter = chapter;
    this.state = null;
    this.mode = 'briefing';
    this.input.clear();
    this.ui.setHudVisible(false);
    this.campaign.setHudVisible(false);
    this.ui.show(null);
    this.campaign.renderBriefing(chapter);
    this.campaign.show('briefing');
  }

  launchChapter(): void {
    if (this.mode !== 'briefing') return;
    this.startRun(randomSeed(), this.chapter, true);
  }

  private nextChapter(): ChapterDef | null {
    const i = CHAPTERS.indexOf(this.chapter);
    return i >= 0 && i + 1 < CHAPTERS.length ? CHAPTERS[i + 1] : null;
  }

  private toNextChapter(): void {
    const next = this.nextChapter();
    if (next) this.toBriefing(next);
  }

  pause(): void {
    if (this.mode !== 'run' || !this.state) return;
    // 레벨업 선택 중에는 이미 시뮬레이션이 멈춰 있으므로 일시정지 창을 겹치지 않는다.
    if (this.state.phase !== 'playing') return;
    this.mode = 'paused';
    this.input.clear();
    this.tactical.suspend();
    this.ui.setPauseCampaign(this.flowRun);
    this.ui.show('pause');
  }

  resume(): void {
    if (this.mode !== 'paused') return;
    this.mode = 'run';
    this.accumulator = 0;
    this.ui.show(null);
  }

  /** 레벨업 선택. 창이 열린 직후의 입력은 무시해 이전 입력이 자동 선택되지 않게 한다. */
  choose(index: number): void {
    const state = this.state;
    if (this.mode !== 'run' || !state || state.phase !== 'levelup') return;
    if (this.clock - this.levelUpOpenedAt < this.pickGuard(state)) return;
    if (state.shift) {
      // 뱀서 전환: 누르고 있던 이동 키는 지우지 않는다. 고른 뒤 그대로 이어서 움직인다
      if (!chooseTactic(state, index)) return;
    } else {
      if (!chooseUpgrade(state, index)) return;
      this.input.clear();
    }
    this.syncPhase(state);
  }

  /** 작전 변경: 전술 후보를 다시 뽑는다 (분대 누적 레벨 5부터). 새 후보에도 입력 보호가 다시 걸린다 */
  rerollTactics(): void {
    const state = this.state;
    if (this.mode !== 'run' || !state || state.phase !== 'levelup') return;
    if (this.clock - this.levelUpOpenedAt < this.pickGuard(state)) return;
    if (rerollTactics(state)) this.syncPhase(state);
  }

  /** 선택 창이 뜬 직후 입력을 무시하는 시간(초) */
  private pickGuard(state: RunState): number {
    return state.shift ? PICK_GUARD_SEC : state.balance.levelUp.inputGuard;
  }

  /** 시뮬레이션 단계 변화에 맞춰 화면을 전환한다. */
  private syncPhase(state: RunState): void {
    if (state.phase === 'ended') {
      if (this.sandboxRun) {
        // 테스트 모드: 메타 반영 없이 결과 요약 (결정 40)
        this.endSandboxRun();
        return;
      }
      if (this.flowRun) {
        // 캠페인 흐름: 결과 보고 → 메타 반영·저장 → 디브리핑 (flow 가 화면을 바꾼다)
        this.flowRun = false;
        this.campaign.hideRadio();
        this.flow.finishRun(state);
        return;
      }
      if (this.mode !== 'result') {
        this.mode = 'result';
        this.input.clear();
        this.ui.hideBanner();
        this.campaign.hideRadio();
        if (this.campaignRun) {
          this.ui.show(null); // 레벨업 등 기본 화면이 남지 않도록
          this.campaign.renderDebrief(state, this.nextChapter() !== null);
          this.campaign.show('debrief');
        } else {
          this.ui.renderResult(state);
          this.ui.show('result');
        }
      }
      return;
    }
    if (state.phase === 'levelup') {
      const choices = state.shift?.choices ?? state.levelUpChoices;
      if (this.ui.screen !== 'levelup' || this.shownChoicesFor !== choices) {
        this.shownChoicesFor = choices;
        this.levelUpOpenedAt = this.clock;
        this.accumulator = 0;
        if (state.shift) this.tactical.suspend(); // 던지려던 조준을 거둔다: 카드를 누른 클릭이 투척이 되지 않게
        else this.input.clear();
        this.ui.renderChoices(state);
        this.ui.show('levelup');
        if (state.shift) this.ui.openTactics(state);
      }
    } else if (state.phase === 'playing' && this.ui.screen === 'levelup') {
      this.ui.show(null);
      this.accumulator = 0;
    }
  }

  private autoPause(): void {
    this.input.clear();
    this.pause();
  }

  /** 탈출(철수) 요청: 수송기 호출 명령을 큐에 넣는다 (다음 틱 적용). 일시정지 중이면 재개한다. */
  requestAbort(): void {
    if (!this.state || this.state.outcome) return;
    queueCommand(this.state, { type: 'requestExtraction' });
    if (this.mode === 'paused') this.resume();
  }

  /** 화면별 단축키. 처리했으면 true. */
  private handleKey(code: string, e?: KeyboardEvent): boolean {
    const isPauseKey = code === 'Escape' || code === 'KeyP';
    switch (this.mode) {
      case 'prologue':
      case 'base':
      case 'command':
      case 'debrief':
      case 'defeat':
      case 'ending':
      case 'air':
      case 'sandbox':
        return false; // 각 화면 컨트롤러가 키를 받는다
      case 'title':
        if (!this.legacy) return false; // 새 타이틀 화면이 키를 받는다
        if (code === 'Enter' || code === 'Space') {
          this.startRun();
          return true;
        }
        if (code === 'KeyC') {
          this.toChapters();
          return true;
        }
        return false;
      case 'select': {
        const i = Math.max(DIGITS.indexOf(code), NUMPAD.indexOf(code));
        if (i >= 0 && i < CHAPTERS.length) {
          this.toBriefing(CHAPTERS[i]);
          return true;
        }
        if (code === 'Escape') {
          this.toTitle();
          return true;
        }
        return false;
      }
      case 'briefing':
        if (code === 'Enter' || code === 'Space') {
          this.launchChapter();
          return true;
        }
        if (code === 'Escape') {
          this.toChapters();
          return true;
        }
        return false;
      case 'paused':
        if (isPauseKey) {
          this.resume();
          return true;
        }
        // 철수 요청 (일시정지 중에만 받아 실수로 누르지 않게 한다). 후송 지점이 열리고 작전은 이어진다.
        if (code === 'KeyX' && this.state && !this.state.outcome) {
          this.requestAbort();
          return true;
        }
        return false;
      case 'run': {
        if (this.state?.phase === 'levelup') {
          const idx = ['Digit1', 'Digit2', 'Digit3'].indexOf(code);
          const npIdx = ['Numpad1', 'Numpad2', 'Numpad3'].indexOf(code);
          if (idx >= 0 || npIdx >= 0) {
            this.choose(Math.max(idx, npIdx));
            return true;
          }
          if (code === 'KeyT' && this.state.shift) {
            this.rerollTactics();
            return true;
          }
          // 선택 창에서 Enter/Space 는 포커스된 카드 클릭으로 처리되며, 진입 직후 입력 보호가 적용된다.
          if (code === 'Enter' || code === 'Space') {
            if (this.clock - this.levelUpOpenedAt < this.pickGuard(this.state)) return true;
          }
          return false;
        }
        if (code === 'KeyR' && (e?.ctrlKey || e?.metaKey)) return false; // 새로 고침 단축키는 브라우저에 맡긴다
        // 아이템 바 단축키(1~6, Shift+1~6), 분대 장전(R), 본부 지원(F), 탈출 요청(X), 조준 취소(Esc) — 조준 중 Esc 는 일시정지보다 먼저
        if (this.tactical.handleKey(code, e?.shiftKey ?? false)) return true;
        if (this.minimap.handleKey(code)) return true; // V: 미니맵 작게 → 크게 → 숨김
        if (isPauseKey) {
          this.pause();
          return true;
        }
        return false;
      }
      case 'result':
        if (code === 'Enter' || code === 'KeyR') {
          if (this.campaignRun) this.startRun(randomSeed(), this.chapter, true);
          else this.startRun();
          return true;
        }
        if (code === 'KeyN' && this.campaignRun && this.state?.outcome?.result === 'victory' && this.nextChapter()) {
          this.toNextChapter();
          return true;
        }
        return false;
    }
  }

  private resizeDue = false;
  private onLoadLevel: () => void = () => undefined;

  private frame(now: number): void {
    const m = this.metrics;
    if (m && this.lastTime) m.frame.push(now - this.lastTime);
    const gap = this.lastTime ? now - this.lastTime : 0;
    const real = this.lastTime ? Math.min((now - this.lastTime) / 1000, MAX_FRAME) : 0;
    this.lastTime = now;
    this.clock += real;

    const state = this.state;
    // 전투가 느리면 그림 해상도와 효과 양을 줄이고, 여유가 돌아오면 되돌린다 (frameLoad.ts)
    if (this.mode === 'run' && gap > 0 && visualSettings().autoQuality && frameLoad.note(gap)) this.resizeDue = true;
    // 그림 해상도를 바꾸면 브라우저가 0.3초쯤 멈춘다. 싸우는 중에는 미루고 고르기·일시정지·출격 때 바꾼다
    if (this.resizeDue && !(this.mode === 'run' && state?.phase === 'playing' && state.time > 0.5)) {
      this.resizeDue = false;
      this.onLoadLevel();
    }
    audio.setMode(this.mode); // 화면 상태별 음악·일시정지 (src/audio)
    if (this.mode === 'run' && state) {
      const mv = this.input.moveVector();
      setMoveInput(state, mv.x, mv.y);
      const dt = state.balance.run.fixedDt;
      // 첫 조우 감속: 남은 동안 시뮬레이션에 넘기는 시간을 줄인다 (시뮬레이션 규칙은 그대로)
      // 테스트 모드 게임 속도는 같은 방식으로 넘기는 시간에 곱한다 (결정 40, 테스트 모드 런에서만)
      this.accumulator += (this.slowLeft > 0 ? real * FIRST_SIGHT_SLOW_MUL : real) * (this.sandboxRun?.timeScale() ?? 1);
      if (state.phase === 'playing') this.slowLeft = Math.max(0, this.slowLeft - real);
      let steps = 0;
      const simStart = m ? performance.now() : 0;
      while (this.accumulator >= dt && steps < MAX_STEPS && state.phase === 'playing') {
        const t0 = m ? performance.now() : 0;
        step(state);
        if (m) m.tick.push(performance.now() - t0);
        this.accumulator -= dt;
        steps++;
      }
      if (m) {
        m.sim.push(performance.now() - simStart);
        if (steps >= MAX_STEPS && this.accumulator >= dt) m.droppedFrames++;
      }
      // 처리하지 못한 시간은 버린다 (고부하·선택 단계 진입 시 누적 방지)
      if (steps >= MAX_STEPS || state.phase !== 'playing') this.accumulator %= dt;
      this.afterSteps(state, real);
    } else if (this.mode === 'result' && state) {
      this.renderer.updateEffects(real);
    }

    // 아이템 바: 작전 중(일시정지 포함)에만 보인다
    this.tactical.setVisible((this.mode === 'run' || this.mode === 'paused') && this.state !== null && this.state.phase !== 'ended');
    const r0 = m ? performance.now() : 0;
    // 분대 표시 상태를 매 프레임 넘긴다 (런이 없으면 그리지 않음)
    this.renderer.setSquad(this.state ? (this.squadPreview ?? squadDrawStates(this.state)) : null);
    // 처치 전리품 (결정 27). 런이 끝나면 넘기지 않는다
    this.renderer.setLoot(this.lootPreview?.drops ?? (this.state && this.state.phase !== 'ended' ? lootDrawStates(this.state) : null));
    // 지상 작전은 경험치 막대 대신 "확보 전리품" 줄 (결정 26·27). 같은 값이면 ui 가 다시 그리지 않는다
    this.ui.updateLoot(this.lootPreview?.hud ?? (this.state ? lootHud(this.state) : null));
    this.renderer.render(this.state, this.clock);
    if (m) m.render.push(performance.now() - r0);
    requestAnimationFrame((t) => this.frame(t));
  }

  private afterSteps(state: RunState, real: number): void {
    for (const ev of state.events) {
      if (ev.type === 'bossSpawned') this.ui.showBanner(`⚠ ${bossName(state)} 출현!`, 3); // 챕터 보스 이름 (작업 04)
    }
    this.renderer.handleEvents(state.events);
    this.campaign.handleEvents(state.events);
    this.tactical.handleEvents(state.events, state);
    // 첫 조우 (03 4.2, 작업 C): 무전 한 줄 + 0.5초 감속 + 캠페인 "조우함" 기록
    const sights = this.renderer.takeFirstSights();
    if (sights.length > 0) {
      this.slowLeft = FIRST_SIGHT_SLOW_SEC;
      for (const s of sights) this.runSights.add(s.key);
    }
    this.campaign.handleEvents(sights.map((s) => ({ type: 'radio' as const, text: s.radio })));
    this.campaign.handleEvents(this.ruleGuide.lines(state, state.events).map((text) => ({ type: 'radio' as const, text })));
    this.campaign.handleEvents(commandRadio(state, state.events).map((text) => ({ type: 'radio' as const, text }))); // 지휘 명령과 지휘 승계 (18 문서 4절)
    const reloadSteps = this.reloadSteps.update(state); // 한 프레임에 한 번만 부른다
    noteReloadSteps(reloadSteps);
    audio.onRun(state, reloadSteps); // 이벤트 → 효과음·출혈 박동·전투 음악, 장전 단계마다 장전음 (src/audio)
    this.sandboxRun?.onEvents(state.events); // 테스트 모드 결과 통계 (능력 발동 등)
    state.events.length = 0;
    // 레벨업 선택 중에는 세계와 함께 연출도 멈춘다 (선택 후 이어서 재생)
    if (state.phase === 'playing') {
      this.renderer.updateEffects(real);
      this.campaign.updateRadio(real);
    }
    this.ui.updateBanner(real);
    this.tactical.update(state, real);
    this.minimap.update(state, real);
    this.ui.updateHud(state);
    this.campaign.updateHud(state);
    this.syncPhase(state);
  }
}
