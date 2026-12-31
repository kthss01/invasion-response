// 게임 소리 진입점. 다른 계층은 이 파일의 `audio` 하나만 쓴다.
//
// 연결 지점(다른 세션 소유 파일에는 한두 줄만 넣는다):
//   main.ts : audio.install(document.body)          — 첫 입력 잠금 해제, UI 클릭음, M 키, 설정 버튼
//   app.ts  : audio.setMode(this.mode)              — 매 프레임, 화면 상태에 따른 음악·일시정지
//             audio.onRun(state)                    — afterSteps 에서 events 를 비우기 전
//   공중전 앱: audio.onAir(airState)               — 공중전 한 프레임 (events 를 비우기 전)
//   디브리핑: audio.debrief(view.totals)            — 전사가 있으면 추모, 진급이 있으면 진급음
//   장전 외침: audio.shout(index, text)              — 말풍선이 뜬 순간, 대원 음성(음성 합성)으로 말한다 (결정 46)
//   기지·지휘소 화면: audio.cue('alarm_ufo') 처럼 사건 소리를 직접 부르거나,
//             버튼에 data-sfx="research_done" 속성을 달면 클릭 때 그 소리가 난다(data-sfx="none" 이면 무음).
import { AudioEngine, offlineRenderer, type EngineDeps } from './engine';
import { AirAudioDirector, type AirView } from './airMap';
import { siteOf, type SiteId } from './ambience';
import { RunAudioDirector, sceneMusic, type DirectorOutput, type ReloadStepLike, type RunView } from './eventMap';
import { DEFAULT_LIMITER } from './limiter';
import { audioStorage, effectiveGain } from './settings';
import { AudioSettingsPanel } from './settingsPanel';
import { isSoundId, type SoundId } from './sounds';
import { SquadVoice, browserSpeech, type VoiceDeps } from './voice';
import { SHOUT_REPEAT_GAP } from '../presentation/tactical/reloadShout';

export type { SoundId } from './sounds';
export type { RunView } from './eventMap';
export type { AirView } from './airMap';

/** 단말기 UI 소리 이름 */
export type UiCue = 'click' | 'tab' | 'type' | 'confirm' | 'back' | 'error';

const UI_SOUND: Record<UiCue, SoundId> = {
  click: 'ui_click',
  tab: 'ui_tab',
  type: 'ui_type',
  confirm: 'ui_confirm',
  back: 'ui_back',
  error: 'ui_error',
};

/** 클릭 소리를 낼 요소 */
/** 추모 종이 잦아든 뒤 진급음 (ms) [잠정] */
const DEBRIEF_PROMOTION_DELAY_MS = 2200;

const CLICKABLE = '[data-sfx], button, [role="button"], [role="tab"], a[href], summary, select, input[type="checkbox"], input[type="radio"]';

/** 효과음을 굽는 사이에 화면이 먼저 그려지게 기다린다. 쉴 틈이 없으면 0.15초 뒤에 이어 간다 */
const rest = (): Promise<void> =>
  new Promise((done) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => done(), { timeout: 150 });
    else setTimeout(done, 16);
  });

function isTextField(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (t.isContentEditable) return true;
  if (t instanceof HTMLTextAreaElement) return true;
  return t instanceof HTMLInputElement && !['range', 'checkbox', 'radio', 'button', 'submit'].includes(t.type);
}

/** 대원 음성 외침 길이 (대략, 초): 이동안 덕킹 */
const VOICE_DUCK_SEC = 1.3;

export class GameAudio {
  readonly engine: AudioEngine;
  readonly director = new RunAudioDirector();
  readonly airDirector = new AirAudioDirector();
  private debriefTimer: ReturnType<typeof setTimeout> | null = null;
  private mode = '';
  /** 앱 모드 (app.ts 가 매 프레임 넘김) */
  private appMode = '';
  /** 앱 모드보다 앞서는 화면 모드 (공중전처럼 app.ts 밖에서 도는 화면). null 이면 앱 모드를 따른다 */
  private overrideMode: string | null = null;
  private panel: AudioSettingsPanel | null = null;
  private installed = false;
  private site: string | null = null;
  /** 검증용: onRun 1회 처리 시간(ms). null 이면 계측하지 않는다 */
  metrics: number[] | null = null;

  /** 대원 음성 (장전 외침, 결정 46) */
  readonly voice: SquadVoice;

  constructor(deps?: Partial<EngineDeps>, speech?: Pick<VoiceDeps, 'synth' | 'makeUtterance'>) {
    this.engine = new AudioEngine({
      createContext: () => new AudioContext({ latencyHint: 'interactive' }),
      renderer: () => offlineRenderer(),
      rest,
      store: audioStorage(),
      limiter: DEFAULT_LIMITER,
      music: true,
      ...deps,
    });
    const e = this.engine;
    this.voice = new SquadVoice({
      ...(speech ?? browserSpeech()),
      now: () => (typeof performance !== 'undefined' ? performance.now() / 1000 : Date.now() / 1000),
      play: (id) => e.play(id),
      volume: () => (e.isPaused ? 0 : effectiveGain(e.settings, 'master') * effectiveGain(e.settings, 'sfx')),
      unlocked: () => e.unlocked,
      enabled: () => e.settings.voice,
      repeatGap: () => SHOUT_REPEAT_GAP,
    });
    // 음성을 끄거나 음소거하면 말하던 음성도 끊는다
    e.onChange(() => {
      if (!e.settings.voice || effectiveGain(e.settings, 'master') === 0 || effectiveGain(e.settings, 'sfx') === 0) this.voice.silence();
    });
  }

  /**
   * 장전 외침 말풍선이 뜬 순간 (tactical/reloadShout.ts): 대원 음성으로 말한다.
   * 음성이 꺼졌거나 지원하지 않으면 아무것도 하지 않는다 — 그때는 장전 이벤트의 무전 잡음(reload_radio)이 대신한다.
   */
  shout(index: number, text: string): void {
    // 음성이 말하는 동안 음악·전투음을 살짝 낮춰 외침이 묻히지 않게 한다 (결정 52)
    if (this.voice.say(index, text) === 'spoken') this.engine.duckFor(VOICE_DUCK_SEC);
  }

  /** 입력 리스너와 설정 버튼을 단다. 여러 번 불러도 한 번만 적용된다. */
  install(host: HTMLElement = document.body): void {
    if (this.installed || typeof window === 'undefined') return;
    this.installed = true;
    const unlock = (): void => this.engine.unlock();
    // 브라우저 자동 재생 정책: 사용자 입력 안에서 AudioContext 를 만들고 재개해야 한다
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    window.addEventListener('touchend', unlock, { capture: true });

    window.addEventListener(
      'keydown',
      (e) => {
        if (e.repeat) return;
        if (isTextField(e.target)) {
          if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Enter') this.ui('type');
          return;
        }
        if (e.code === 'KeyM' && !e.ctrlKey && !e.metaKey && !e.altKey) this.engine.toggleMute('master');
      },
      { capture: true },
    );

    host.addEventListener('click', (e) => this.onClick(e), { capture: true });
    document.addEventListener('visibilitychange', () => this.engine.setHidden(document.hidden));
    this.panel = new AudioSettingsPanel(host, this.engine);
  }

  private onClick(e: MouseEvent): void {
    const target = e.target instanceof Element ? e.target : null;
    const el = target?.closest(CLICKABLE);
    if (!el || el.closest('[data-sfx="none"]')) return;
    const named = el.getAttribute('data-sfx');
    if (named) {
      if (isSoundId(named)) this.engine.play(named);
      return;
    }
    // 레벨업 카드는 선택 완료 소리(card_select)를 런 쪽에서 낸다
    if (el.matches('.cards > .card, .air-levelup button')) return;
    if (el.matches('[role="tab"], [data-tab], .nav-item, .tab')) this.ui('tab');
    else if (el.matches('.primary')) this.ui('confirm');
    else this.ui('click');
  }

  /** 단말기 UI 소리 */
  ui(cue: UiCue): void {
    this.engine.play(UI_SOUND[cue]);
  }

  /**
   * 이름으로 소리 재생 (경보음·완료음 등 화면 사건). 모르는 이름은 무시한다.
   * key 를 주면 연출을 건너뛸 때 stopCue(key) 로 도중에 끊을 수 있다. 같은 key 로 다시 부르면 앞의 소리를 끊는다.
   */
  cue(id: SoundId | string, key?: string): void {
    if (isSoundId(id)) this.engine.play(id, key ? { key: `cue:${key}` } : undefined);
  }

  /** cue(id, key) 로 시작한 소리를 짧게 줄이며 끊는다. 울리는 소리가 없으면 아무 일도 없다 */
  stopCue(key: string): void {
    this.engine.stop(`cue:${key}`);
  }

  /** 앱 화면 상태가 바뀔 때(매 프레임 불러도 된다): 음악 곡과 일시정지를 맞춘다 */
  setMode(mode: string): void {
    this.appMode = mode;
    this.applyMode(this.overrideMode ?? mode);
  }

  /**
   * 앱 모드를 덮는 화면 모드. 공중전 화면이 열려 있는 동안 'air'·'airPaused'·'airResult' 를 넘기고,
   * 닫을 때 null 을 넘기면 다시 앱 모드(app.ts 의 setMode)를 따른다.
   */
  setOverride(mode: string | null): void {
    this.overrideMode = mode;
    this.applyMode(mode ?? this.appMode);
  }

  private applyMode(mode: string): void {
    if (mode === this.mode) return;
    const prev = this.mode;
    this.mode = mode;
    this.engine.setPaused(/paused/i.test(mode));
    const m = sceneMusic(mode);
    if (m !== 'run' || /paused/i.test(mode)) this.voice.silence();
    if (m !== 'run') this.engine.setMusic(m);
    this.updateAmbience(null);
    // 새 런 시작 시 연출 상태를 비운다 (일시정지에서 돌아온 것은 제외)
    if (m === 'run' && !/paused/i.test(prev) && !/paused/i.test(mode)) {
      this.director.reset();
      this.airDirector.reset();
      this.voice.reset();
    }
  }

  /**
   * 런 한 프레임: 이벤트 → 소리, 출혈 박동, 음악 곡·강도. events 를 비우기 전에 부른다.
   * steps: 같은 프레임의 장전 단계 이벤트 (결정 73). 넘기면 장전음이 동작 단계마다 난다.
   */
  onRun(run: RunView, steps?: readonly ReloadStepLike[]): void {
    this.apply(() => this.director.update(run, steps));
    if (run.site) this.updateAmbience(run.site);
  }

  /** 요격 공중전 한 프레임: 무장 발사음·격추·경보·카드 선택, 보스 곡 */
  onAir(run: AirView): void {
    this.apply(() => this.airDirector.update(run));
  }

  /**
   * 디브리핑 화면을 띄울 때: 전사자가 있으면 추모 종을 먼저, 진급자가 있으면 그 뒤에 진급음.
   * DebriefView.totals 를 그대로 넘기면 된다.
   */
  debrief(totals: { readonly kia?: number; readonly promoted?: number }): void {
    if (this.debriefTimer !== null) clearTimeout(this.debriefTimer);
    this.debriefTimer = null;
    const kia = (totals.kia ?? 0) > 0;
    const promoted = (totals.promoted ?? 0) > 0;
    if (kia) this.cue('memorial');
    if (promoted) {
      if (kia) this.debriefTimer = setTimeout(() => this.cue('promotion'), DEBRIEF_PROMOTION_DELAY_MS);
      else this.cue('promotion');
    }
    if (!kia && !promoted) this.cue('alarm_report');
  }

  private apply(direct: () => DirectorOutput): void {
    const t0 = this.metrics ? performance.now() : 0;
    const e = this.engine;
    e.beginFrame();
    const out = direct();
    if (e.unlocked) {
      if (out.stops) for (const key of out.stops) e.stop(key);
      // 대원 음성이 외침을 맡으면 장전 무전 잡음은 음성 앞뒤 무전음(radio_open·radio_close)으로 대신한다
      const voiced = this.voice.active;
      for (const s of out.sounds) {
        if (voiced && s.id === 'reload_radio') continue;
        if (s.sustain) e.sustain(s.sustain, s.id, s);
        else e.play(s.id, s);
      }
    }
    if (sceneMusic(this.mode) === 'run' || this.mode === '') e.setMusic(out.music);
    e.setIntensity(out.intensity);
    e.setUrgency(out.urgency ?? 0);
    if (this.metrics) this.metrics.push(performance.now() - t0);
  }

  /** 작전 장소 (환경음). 기지·지휘소는 화면 모드로 정한다. RunView.site 가 있으면 그쪽이 앞선다 */
  setSite(site: string | null): void {
    this.site = site;
    this.updateAmbience(null);
  }

  /** 화면 모드·작전 장소 → 환경음 장소 (결정 52) */
  private updateAmbience(runSite: string | null | undefined): void {
    const mode = this.mode;
    let site: SiteId | null = null;
    if (/paused|result|air|title|prologue|defeat|sandbox/i.test(mode)) site = null;
    else if (sceneMusic(mode) === 'run') site = siteOf(runSite ?? this.site) ?? 'city';
    else if (/command/i.test(mode)) site = 'command';
    else if (mode) site = 'base';
    this.engine.setAmbience(site);
  }

  get currentSite(): string | null {
    return this.site;
  }

  /** 측정·미리 듣기 도구 (개발용, 동적 import 로 본편 번들에 넣지 않는다) */
  lab(): Promise<typeof import('./lab/render')> {
    return import('./lab/render');
  }

  get settingsPanel(): AudioSettingsPanel | null {
    return this.panel;
  }
}

export const audio = new GameAudio();

// 개발 서버·E2E 빌드에서만 검증용으로 노출한다
if (import.meta.env?.DEV || import.meta.env?.MODE === 'e2e') {
  (globalThis as { __slAudio?: GameAudio }).__slAudio = audio;
}
