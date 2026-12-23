// 테스트 모드 흐름 (결정 40): 테스트 모드 화면 ↔ 지상 런·공중전 런 → 결과 요약.
// 분리 원칙: 캠페인 저장(src/meta)을 읽거나 쓰지 않고, 결과를 어디에도 반영하지 않는다. 설정만 별도 키(src/sandbox/storage.ts)에 남긴다.
// 런은 기존 경로로 돌린다: 지상은 app.ts 의 고정 스텝 루프(startSandboxRun), 공중은 startAirRun. 보조 기능은 테스트 모드 런에서만 켠다.
import { cardLook, type CardLook } from '../presentation/sandbox/cardLook';
import type { CrowdFamily } from '../content/visuals';
import type { AirRunHandle } from '../presentation/air/airMode';
import { SandboxScreen, type SandboxSummary } from '../presentation/sandbox/sandboxScreen';
import { SandboxToolbar } from '../presentation/sandbox/toolbar';
import { defendIdOf, normalizeConfig, rivalRunOptions, type SandboxAssist, type SandboxConfig } from '../sandbox/config';
import { buildAirLaunch, buildRunLaunch, crowdFamilyFor } from '../sandbox/launch';
import { applyScene, sceneEnemiesLeft } from '../sandbox/scenes';
import { findScenario } from '../sandbox/scenarios';
import { loadSandboxConfig, saveSandboxConfig } from '../sandbox/storage';
import { airSummary, groundSummary, SandboxEventTally } from '../sandbox/stats';
import { sandboxHurryDropship, sandboxRequestExtraction, sandboxSpawn, setSandboxOptions } from '../sandbox/tools';
import type { GameEvent, RunState, SandboxRunOptions } from '../simulation/state';
import type { RunLaunch } from '../squad/contract';

/** app.ts 가 테스트 모드 지상 런 동안 부르는 연결 */
export interface SandboxRunHook {
  /** 런 시작 때 state.sandbox 로 넣을 보조 기능 */
  readonly options: SandboxRunOptions;
  /** 런을 만든 직후·첫 틱 전에 한 번: 도중 시작 상황 적용 (결정 75) */
  setup?(state: RunState): void;
  /** 게임 속도 배율 (매 프레임 읽는다) */
  timeScale(): number;
  /** 그 프레임의 이벤트 (비우기 전) */
  onEvents(events: readonly GameEvent[]): void;
  /** 런이 끝났거나 중단했다 (state.outcome 이 없으면 중단) */
  onEnd(state: RunState): void;
}

/** app.ts 가 제공하는 것 */
export interface SandboxFlowHost {
  startSandboxRun(launch: RunLaunch, crowd: CrowdFamily | null, hook: SandboxRunHook): void;
  /** 상황 카드 장면 그림: 그 런의 첫 순간을 실제 렌더러로 그려 w×h 캔버스로 (런 중이면 null) */
  previewSandboxRun(launch: RunLaunch, crowd: CrowdFamily | null, hook: SandboxRunHook, w: number, h: number, look: CardLook): HTMLCanvasElement | null;
  /** 진행 중인 지상 런 상태 */
  runState(): RunState | null;
  /** 앱을 테스트 모드 화면 상태로 (런·HUD·캠페인 화면을 내린다) */
  enterSandbox(): void;
  toTitle(): void;
  /** 진행 중인 테스트 지상 런을 중단하고 결과로 */
  endSandboxRun(): void;
}

export class SandboxFlow {
  /** 현재 설정 (열기 전에는 저장값을 아직 읽지 않았다) */
  config: SandboxConfig | null = null;
  /** 진행 중인 테스트 공중전 (검증 스크립트가 읽는다) */
  air: AirRunHandle | null = null;
  /** 마지막 결과 요약 (검증 스크립트가 읽는다) */
  lastSummary: SandboxSummary | null = null;
  private screen: SandboxScreen | null = null;
  private toolbar: SandboxToolbar | null = null;
  private assist: SandboxAssist | null = null;
  private lastLab: 'ground' | 'air' = 'ground';
  /** 지난 결과 (이번 판과 나란히 보여 준다, 메모리에만) */
  private history: { summary: SandboxSummary; label: string }[] = [];
  /** 처음부터 다시: 끝난 런의 결과를 건너뛰고 바로 다시 시작한다 */
  private restarting = false;
  private paused = false;

  constructor(
    private readonly hostEl: HTMLElement,
    private readonly app: SandboxFlowHost,
  ) {}

  /** 테스트 모드 화면 열기 (타이틀 메뉴) */
  open(): void {
    this.config = loadSandboxConfig();
    this.app.enterSandbox();
    this.ensureScreen().show(this.config);
  }

  /** 지금 테스트 모드 화면(설정·결과)이 떠 있는가 */
  get visible(): boolean {
    return this.screen?.visible ?? false;
  }

  /** 모든 테스트 모드 표시를 내린다 (캠페인 화면으로 갈 때). 진행 중인 공중전도 보고 없이 닫는다 */
  hide(): void {
    this.screen?.hide();
    this.removeToolbar();
    this.air?.stop();
    this.air = null;
  }

  private ensureScreen(): SandboxScreen {
    this.screen ??= new SandboxScreen(this.hostEl, {
      change: (c) => {
        this.config = c;
        saveSandboxConfig(c);
      },
      launchGround: () => this.launchGround(),
      launchAir: () => void this.launchAir(),
      back: () => {
        this.hide();
        this.app.toTitle();
      },
      retry: () => (this.lastLab === 'air' ? void this.launchAir() : this.launchGround()),
      thumbnail: (c) => this.thumbnail(c),
    });
    return this.screen;
  }

  /** 지상 런 보조 기능 (설정 그대로) */
  private groundOptions(c: SandboxConfig): SandboxRunOptions {
    return { invincible: c.assist.invincible, spawnPaused: c.assist.spawnPaused, ...(defendIdOf(c.ground.mission) ? {} : rivalRunOptions(c.ground)) };
  }

  /** 상황 카드 장면 그림 (결정 75): 실제 렌더러로 그 상황의 첫 순간을 그린다 */
  private async thumbnail(c: SandboxConfig): Promise<string | null> {
    const w = 640;
    const h = 360;
    if (c.lab === 'ground') {
      const hook: SandboxRunHook = { options: this.groundOptions(c), setup: (state) => void applyScene(state, c.ground.scene), timeScale: () => 1, onEvents: () => undefined, onEnd: () => undefined };
      const cv = this.app.previewSandboxRun(buildRunLaunch(c.ground), crowdFamilyFor(c.ground), hook, w, h, cardLook(c.scenario));
      return cv ? cv.toDataURL('image/jpeg', 0.82) : null;
    }
    if (this.air) return null;
    const { previewAir } = await import('../presentation/sandbox/airPreview');
    return previewAir(buildAirLaunch(c.air), c.air.order, w, h, cardLook(c.scenario)).toDataURL('image/jpeg', 0.82);
  }

  /** 처음부터 다시 (도구 막대) */
  private restart(): void {
    this.restarting = true;
    if (this.lastLab === 'air') this.endAir();
    else this.app.endSandboxRun();
  }

  /** 공중전 철수. 멈춘 채면 철수 처리가 돌지 않으므로 먼저 푼다 */
  private endAir(): void {
    const h = this.air;
    if (!h) return;
    this.paused = false;
    h.timeScale = this.assist?.speed ?? 1;
    h.abort();
  }

  private currentConfig(): SandboxConfig {
    this.config = normalizeConfig(this.config ?? loadSandboxConfig());
    return this.config;
  }

  private removeToolbar(): void {
    this.toolbar?.remove();
    this.toolbar = null;
  }

  // ─── 지상 ───

  launchGround(): void {
    const c = this.currentConfig();
    saveSandboxConfig(c);
    this.lastLab = 'ground';
    this.assist = { ...c.assist };
    const tally = new SandboxEventTally();
    this.paused = false;
    // "모두 처치하면 끝" (결정 70·75): 미리 놓은 적을 다 잡으면 결과로
    let cleared = false;
    const clearToWin = c.ground.scene.clearToWin;
    const hook: SandboxRunHook = {
      options: this.groundOptions(c),
      setup: (state) => void applyScene(state, c.ground.scene),
      timeScale: () => (this.paused ? 0 : (this.assist?.speed ?? 1)),
      onEvents: (events) => {
        tally.add(events);
        if (!clearToWin || cleared) return;
        const s = this.app.runState();
        if (s && s.phase === 'playing' && sceneEnemiesLeft(s) === 0) {
          cleared = true;
          // 프레임 처리 도중이라 다음 차례에 끝낸다
          setTimeout(() => this.app.endSandboxRun(), 0);
        }
      },
      onEnd: (state) => {
        if (this.restarting) {
          this.restarting = false;
          this.launchGround();
          return;
        }
        const summary = groundSummary(state, tally);
        if (cleared && !state.outcome) this.finish({ ...summary, outcome: '모두 처치 — 시험 끝', tone: 'good' });
        else this.finish(summary);
      },
    };
    this.screen?.hide();
    this.app.startSandboxRun(buildRunLaunch(c.ground), crowdFamilyFor(c.ground), hook);
    this.removeToolbar();
    this.toolbar = new SandboxToolbar(this.hostEl, 'ground', this.assist, {
      setAssist: (patch) => {
        this.assist = { ...this.assist!, ...patch };
        const s = this.app.runState();
        const opts: Partial<SandboxRunOptions> = {};
        if (patch.invincible !== undefined) opts.invincible = patch.invincible;
        if (patch.spawnPaused !== undefined) opts.spawnPaused = patch.spawnPaused;
        setSandboxOptions(s, opts);
      },
      spawn: (kind, count, elite) => void sandboxSpawn(this.app.runState(), kind, count, elite),
      ...(defendIdOf(c.ground.mission)
        ? {}
        : {
            extract: () => void sandboxRequestExtraction(this.app.runState()),
            hurry: () => void sandboxHurryDropship(this.app.runState()),
          }),
      end: () => this.app.endSandboxRun(),
      setPaused: (p) => (this.paused = p),
      restart: () => this.restart(),
    });
  }

  // ─── 공중 ───

  async launchAir(): Promise<void> {
    const c = this.currentConfig();
    saveSandboxConfig(c);
    this.lastLab = 'air';
    this.assist = { ...c.assist };
    this.paused = false;
    this.screen?.hide();
    this.app.enterSandbox();
    // 공중전 모듈은 처음 쓸 때 불러온다 (캠페인 흐름과 같은 방식)
    const { startAirRun } = await import('../presentation/air/airMode');
    this.air?.stop();
    const handle = startAirRun(buildAirLaunch(c.air), {
      skipResult: true,
      onEnd: (report) => {
        this.air = null;
        if (this.restarting) {
          this.restarting = false;
          this.removeToolbar();
          void this.launchAir();
          return;
        }
        this.finish(airSummary(handle.state, report));
      },
    });
    handle.state.sandbox = { invincible: c.assist.invincible };
    handle.state.wingOrder = c.air.order;
    handle.state.autoHeavy = c.air.autoHeavy;
    handle.timeScale = c.assist.speed;
    this.air = handle;
    this.removeToolbar();
    // 공중전 화면은 document.body 에 덮이므로(z-index 50) 도구 막대도 같은 곳에 붙여 그 위에 둔다
    this.toolbar = new SandboxToolbar(document.body, 'air', this.assist, {
      setAssist: (patch) => {
        this.assist = { ...this.assist!, ...patch };
        if (patch.invincible !== undefined) handle.state.sandbox = { invincible: patch.invincible };
        if (patch.speed !== undefined && !this.paused) handle.timeScale = patch.speed;
      },
      end: () => this.endAir(),
      setPaused: (p) => {
        this.paused = p;
        handle.timeScale = p ? 0 : (this.assist?.speed ?? 1);
      },
      restart: () => this.restart(),
    });
  }

  // ─── 결과 ───

  private finish(summary: SandboxSummary): void {
    this.removeToolbar();
    this.lastSummary = summary;
    this.app.enterSandbox();
    const c = this.currentConfig();
    const label = findScenario(c.scenario)?.name ?? (summary.kind === 'ground' ? '직접 설정 (지상)' : '직접 설정 (공중)');
    // 이전 판: 같은 종류(지상·공중)의 바로 앞 결과
    const prev = this.history.find((h) => h.summary.kind === summary.kind) ?? null;
    this.history = [{ summary, label }, ...this.history].slice(0, 6);
    this.ensureScreen().showResult(c, summary, prev, label);
  }
}
