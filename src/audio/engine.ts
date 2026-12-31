// 오디오 엔진: AudioContext·버스(마스터/효과음/음악/UI)·버퍼 캐시·발음 제한·반복음·일시정지.
// AudioContext 는 첫 사용자 입력에서 만들고 재개한다(브라우저 자동 재생 정책).
import { DEFAULT_LIMITER, VoiceLimiter, type LimiterOptions } from './limiter';
import { AmbiencePlayer, type SiteId } from './ambience';
import { MusicPlayer, type MusicQuality, type QualitySetting, type ScoreId, type TrackId } from './music';
import { BUS_IDS, effectiveGain, loadSettings, saveSettings, type AudioSettings, type BusId, type KeyValueStore } from './settings';
import { RENDER_ORDER, SOUNDS, isSoundId, type SoundDef, type SoundId } from './sounds';

export interface PlayOptions {
  /** 좌우 위치 -1~1 */
  pan?: number;
  /** 추가 음량 배율 */
  gain?: number;
  /** 변형 번호 (생략 시 무작위) */
  variant?: number;
  /** 재생 배율 (음높이) */
  rate?: number;
  /** 거리 0~1 (화면 중심에서 멀수록 1). 멀면 고역을 깎아 멀리서 나는 소리처럼 */
  far?: number;
  /** 지정 시 stop(key) 로 도중에 끊을 수 있다 (장전 중단). 같은 key 가 다시 오면 앞의 소리를 끊는다 */
  key?: string;
}

interface KeyedVoice {
  src: AudioBufferSourceNode;
  gain: GainNode;
  id: SoundId;
}

/** 소리 하나를 버퍼로 굽는 함수. 테스트에서는 가짜로 바꿔 끼운다. */
export type BufferRenderer = (def: SoundDef, variant: number) => Promise<AudioBuffer>;

/** OfflineAudioContext 로 굽는 기본 렌더러 */
export function offlineRenderer(sampleRate = 32000): BufferRenderer {
  return async (def, variant) => {
    const length = Math.ceil(def.dur * sampleRate);
    const off = new OfflineAudioContext(1, length, sampleRate);
    const out = off.createGain();
    out.connect(off.destination);
    def.render(off, out, variant);
    return off.startRendering();
  };
}

export interface EngineDeps {
  createContext: () => AudioContext;
  renderer: () => BufferRenderer;
  store: KeyValueStore | null;
  limiter: LimiterOptions;
  /** 효과음을 하나 구울 때마다 기다린다. 화면이 쉬는 틈에 굽게 해서 게임이 끊기지 않게 한다. 없으면 이어서 굽는다 (검사, 측정 도구) */
  rest?: () => Promise<void>;
  /** false 면 음악 재생기를 만들지 않는다 (테스트) */
  music: boolean;
  /**
   * 오프라인 렌더(측정·미리 듣기 도구): OfflineAudioContext 를 suspend 로 끊어 가며 프레임마다 직접 진행한다.
   * 컨텍스트가 멈춰 있어도 재생을 받고, 음악은 타이머 대신 tickMusic() 으로 예약한다.
   */
  offline?: boolean;
  /**
   * 변형 고르기·흔들기용 난수 (측정에서 같은 결과를 내려고 바꿔 끼운다). 기본 Math.random.
   * 소리 ID 를 넘기므로 소리마다 따로 흐르게 할 수 있다 (경보 하나를 넣고 빼도 다른 소리의 흔들기가 어긋나지 않게).
   */
  random?: (id?: string) => number;
}

interface LoopVoice {
  src: AudioBufferSourceNode;
  gain: GainNode;
  /** 이 시각까지 갱신이 없으면 멈춘다 */
  until: number;
  /** 갱신이 끊겨 멈출 때 남길 꼬리 */
  tail: SoundId | null;
}

/** 반복음은 마지막 갱신 뒤 이 시간 안에 다시 갱신되지 않으면 꼬리를 남기고 멈춘다 */
const LOOP_HOLD = 0.16;

/**
 * 믹싱 (결정 52) [잠정]: 덕킹 깊이 1 이 몇 dB 인가, 경보가 울릴 때 전투 효과음을 몇 dB 낮추는가,
 * 내려갈 때·돌아올 때 시간 상수(초). 총소리마다 낮추지 않도록 덕킹은 소리 정의의 duck·alert 로만 건다.
 */
export const MIX = {
  duckDb: 6,
  alertBodyDb: 5,
  alertDuck: 0.5,
  attack: 0.03,
  release: 0.25,
  /** 먼 소리 고역 차단: far=0 → 18kHz, far=1 → 약 2.5kHz */
  farTopHz: 18000,
  farLowRatio: 0.14,
  farMin: 0.15,
} as const;

/** 덕킹 한 갈래: 지금 깊이와 풀리는 시각 */
interface Duck {
  node: GainNode;
  depthDb: number;
  until: number;
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  settings: AudioSettings;
  readonly limiter: VoiceLimiter;
  private buses: Partial<Record<BusId, GainNode>> = {};
  /** 전투 효과음 묶음 (경보 때 낮춘다). 경보는 이 묶음을 거치지 않는다 */
  private sfxBody: Duck | null = null;
  /** 음악 덕킹 (곡 재생기는 여기로 나간다. 결과 테마는 거치지 않는다) */
  private musicDuck: Duck | null = null;
  private buffers = new Map<SoundId, AudioBuffer[]>();
  private loading: Promise<void> | null = null;
  private loops = new Map<string, LoopVoice>();
  private keyed = new Map<string, KeyedVoice>();
  private music: MusicPlayer | null = null;
  private ambience: AmbiencePlayer | null = null;
  private wantSite: SiteId | null = null;
  private wantTrack: TrackId | null = null;
  private wantIntensity = 0;
  private wantUrgency = 0;
  private wantScore: ScoreId = 'v2';
  private wantQuality: QualitySetting = 'auto';
  private paused = false;
  /** 마지막 beginFrame 시각. 런 밖(메뉴)에서는 프레임 호출이 없으므로 재생 시 스스로 갱신한다 */
  private frameAt = -1;
  private listeners = new Set<() => void>();
  /** 재생 요청·실제 시작 수 (계측) */
  readonly counters = { requested: 0, started: 0, notReady: 0 };

  constructor(private readonly deps: EngineDeps) {
    this.settings = loadSettings(deps.store);
    this.limiter = new VoiceLimiter(deps.limiter ?? DEFAULT_LIMITER);
  }

  private rand(id?: string): number {
    return this.deps.random ? this.deps.random(id) : Math.random();
  }

  get unlocked(): boolean {
    return this.ctx !== null && (this.ctx.state === 'running' || this.deps.offline === true);
  }

  get ready(): boolean {
    return this.buffers.size === RENDER_ORDER.length;
  }

  /** 첫 사용자 입력에서 부른다. 컨텍스트를 만들고 재개하며, 효과음 굽기를 시작한다. */
  unlock(): void {
    if (!this.ctx) {
      try {
        this.ctx = this.deps.createContext();
      } catch {
        return; // Web Audio 미지원 환경: 소리 없이 진행
      }
      this.buildGraph(this.ctx);
    }
    if (this.ctx.state === 'suspended' && !this.paused) void this.ctx.resume().catch(() => undefined);
    if (!this.loading) this.loading = this.loadAll();
  }

  private buildGraph(c: AudioContext): void {
    const master = c.createGain();
    // 마지막 단의 압축기로 겹친 소리가 찢어지지 않게 한다
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 8;
    comp.ratio.value = 6;
    comp.attack.value = 0.003;
    comp.release.value = 0.2;
    master.connect(comp).connect(c.destination);
    this.buses.master = master;
    for (const id of BUS_IDS) {
      if (id === 'master') continue;
      const g = c.createGain();
      g.connect(master);
      this.buses[id] = g;
    }
    this.applyVolumes();
    const duckNode = (to: GainNode | undefined): Duck | null => {
      if (!to) return null;
      const node = c.createGain();
      node.connect(to);
      return { node, depthDb: 0, until: 0 };
    };
    this.sfxBody = duckNode(this.buses.sfx);
    this.musicDuck = duckNode(this.buses.music);
    // 환경음은 전투 효과음 묶음 안에 둔다 (경보가 울리면 함께 낮아진다)
    const ambOut = this.sfxBody?.node ?? this.buses.sfx;
    if (this.deps.music && ambOut) {
      this.ambience = new AmbiencePlayer(c, ambOut, this.deps.offline === true);
      this.ambience.setSite(this.wantSite);
      if (this.paused) this.ambience.setPaused(true);
    }
    if (this.deps.music && this.musicDuck) {
      this.music = new MusicPlayer(c, this.musicDuck.node, this.deps.offline === true);
      this.music.setIntensity(this.wantIntensity);
      this.music.setUrgency(this.wantUrgency);
      this.music.setScore(this.wantScore);
      if (this.wantQuality !== 'auto') this.music.setQuality(this.wantQuality);
      if (this.wantTrack) this.music.play(this.wantTrack);
      if (this.paused) this.music.setPaused(true);
    }
  }

  /** 아직 굽지 않았는데 틀려고 한 소리 */
  private wanted = new Set<SoundId>();

  private async loadAll(): Promise<void> {
    const render = this.deps.renderer();
    const left = new Set(RENDER_ORDER);
    while (left.size > 0) {
      // 게임이 찾은 소리를 먼저 굽는다
      const id = [...this.wanted].find((w) => left.has(w)) ?? (left.values().next().value as SoundId);
      this.wanted.delete(id);
      left.delete(id);
      const def: SoundDef = SOUNDS[id];
      const n = def.variants ?? 1;
      const list: AudioBuffer[] = [];
      try {
        for (let v = 0; v < n; v++) {
          await this.deps.rest?.();
          list.push(await render(def, v));
        }
      } catch {
        continue; // 굽기 실패한 소리는 건너뛴다
      }
      this.buffers.set(id, list);
    }
  }

  /** 모든 소리가 구워질 때까지 기다린다 (검증용) */
  whenReady(): Promise<void> {
    return this.loading ?? Promise.resolve();
  }

  // ─── 설정 ───

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(): void {
    this.applyVolumes();
    saveSettings(this.settings, this.deps.store);
    for (const fn of this.listeners) fn();
  }

  setVolume(bus: BusId, v: number): void {
    this.settings.volume[bus] = Math.min(1, Math.max(0, v));
    this.changed();
  }

  setMuted(bus: BusId, muted: boolean): void {
    this.settings.muted[bus] = muted;
    this.changed();
  }

  /** 대원 음성 켜기/끄기 (결정 46) */
  setVoice(on: boolean): void {
    this.settings.voice = on;
    this.changed();
  }

  toggleMute(bus: BusId = 'master'): boolean {
    this.setMuted(bus, !this.settings.muted[bus]);
    return this.settings.muted[bus];
  }

  private applyVolumes(): void {
    const c = this.ctx;
    if (!c) return;
    for (const id of BUS_IDS) {
      const node = this.buses[id];
      if (!node) continue;
      const target = effectiveGain(this.settings, id);
      node.gain.cancelScheduledValues(c.currentTime);
      node.gain.setTargetAtTime(target, c.currentTime, 0.02);
    }
  }

  // ─── 재생 ───

  /** 프레임마다 한 번: 프레임 예산을 되돌리고, 갱신이 끊긴 반복음을 멈춘다 */
  beginFrame(): void {
    const c = this.ctx;
    if (!c) return;
    const now = c.currentTime;
    this.frameAt = now;
    this.limiter.beginFrame(now);
    for (const [key, lv] of this.loops) {
      if (lv.until < now) this.stopLoop(key, lv, true);
    }
  }

  play(id: SoundId, opts: PlayOptions = {}): boolean {
    this.counters.requested++;
    const c = this.ctx;
    if (!c || !this.unlocked) return false;
    const def: SoundDef = SOUNDS[id];
    // UI 소리는 일시정지 중에도 울린다
    if (this.paused && def.bus !== 'ui') return false;
    if (effectiveGain(this.settings, 'master') === 0 || effectiveGain(this.settings, def.bus) === 0) return false;
    const list = this.buffers.get(id);
    if (!list) {
      this.counters.notReady++;
      this.wanted.add(id);
      return false;
    }
    let rate = opts.rate ?? 1;
    let gain = def.gain * (opts.gain ?? 1);
    if (def.jitter) {
      // 같은 소리가 되풀이될 때 기계적으로 들리지 않게 높낮이·세기를 조금씩 흔든다
      rate *= 1 + (this.rand(id) * 2 - 1) * def.jitter.pitch;
      gain *= 1 + (this.rand(id) * 2 - 1) * def.jitter.gain;
    }
    if (c.currentTime - this.frameAt > 0.1) this.beginFrame();
    if (this.limiter.tryStart(id, c.currentTime, def.dur / rate, def.policy) !== null) return false;
    const v = opts.variant !== undefined ? Math.abs(opts.variant) % list.length : Math.floor(this.rand(id) * list.length);
    const src = c.createBufferSource();
    src.buffer = list[v];
    src.playbackRate.value = rate;
    const g = c.createGain();
    g.gain.value = gain;
    src.connect(g);
    this.route(c, this.distance(c, g, opts.far), def.bus, opts.pan, def.alert === true);
    const hold = def.hold ?? (def.dur * (def.alert ? 0.7 : 0.5)) / rate;
    if (def.alert) {
      this.duck(this.sfxBody, MIX.alertBodyDb, hold);
      this.duck(this.musicDuck, MIX.duckDb * (def.duck ?? MIX.alertDuck), hold);
    } else if (def.duck) this.duck(this.musicDuck, MIX.duckDb * def.duck, hold);
    if (opts.key) {
      const key = opts.key;
      this.stop(key);
      this.keyed.set(key, { src, gain: g, id });
      src.onended = () => {
        if (this.keyed.get(key)?.src === src) this.keyed.delete(key);
      };
    }
    src.start();
    this.counters.started++;
    return true;
  }

  /** key 로 시작한 소리를 짧게 줄이며 끊는다. 발음 제한 기록도 지금 끝난 것으로 고친다 */
  stop(key: string): boolean {
    const kv = this.keyed.get(key);
    const c = this.ctx;
    if (!kv || !c) return false;
    this.keyed.delete(key);
    const now = c.currentTime;
    kv.gain.gain.setTargetAtTime(0, now, 0.015);
    kv.src.stop(now + 0.06);
    const def: SoundDef = SOUNDS[kv.id];
    this.limiter.release(kv.id, now, def.policy.group);
    return true;
  }

  get keyedCount(): number {
    return this.keyed.size;
  }

  /** 먼 소리는 고역을 깎는다 (거리감). 가까운 소리는 노드를 만들지 않는다 */
  private distance(c: AudioContext, node: AudioNode, far: number | undefined): AudioNode {
    if (!far || far < MIX.farMin) return node;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = MIX.farTopHz * Math.pow(MIX.farLowRatio, Math.min(1, far));
    node.connect(f);
    return f;
  }

  /**
   * 덕킹: depthDb 만큼 빠르게 낮췄다가 hold 초 뒤 천천히 돌린다. 겹치면 더 깊은 쪽·더 늦은 쪽을 따른다.
   */
  private duck(d: Duck | null, depthDb: number, hold: number): void {
    const c = this.ctx;
    if (!d || !c || depthDb <= 0) return;
    const now = c.currentTime;
    const active = now < d.until;
    const depth = active ? Math.max(d.depthDb, depthDb) : depthDb;
    const until = Math.max(active ? d.until : 0, now + hold);
    if (active && depth === d.depthDb && until === d.until) return;
    d.depthDb = depth;
    d.until = until;
    const p = d.node.gain;
    p.cancelScheduledValues(now);
    p.setTargetAtTime(Math.pow(10, -depth / 20), now, MIX.attack);
    p.setTargetAtTime(1, until, MIX.release);
  }

  /** 대원 음성(음성 합성)처럼 Web Audio 밖의 소리가 날 때: 음악·전투 효과음을 잠깐 낮춘다 */
  duckFor(seconds: number, depth = MIX.alertDuck): void {
    this.duck(this.sfxBody, MIX.alertBodyDb, seconds);
    this.duck(this.musicDuck, MIX.duckDb * depth, seconds);
  }

  /** 덕킹 상태 (검증용): 지금 dB */
  get duckState(): { musicDb: number; sfxDb: number } {
    const now = this.ctx?.currentTime ?? 0;
    const db = (d: Duck | null): number => (d && now < d.until ? -d.depthDb : 0);
    return { musicDb: db(this.musicDuck), sfxDb: db(this.sfxBody) };
  }

  private route(c: AudioContext, node: AudioNode, bus: 'sfx' | 'ui' | 'music', pan: number | undefined, alert = false): void {
    const dest = bus === 'sfx' && !alert ? (this.sfxBody?.node ?? this.buses.sfx) : this.buses[bus];
    if (!dest) return;
    if (pan && Math.abs(pan) > 0.02 && typeof c.createStereoPanner === 'function') {
      const p = c.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(p).connect(dest);
    } else {
      node.connect(dest);
    }
  }

  /**
   * 반복음 유지(기관총 연사). 같은 key 로 계속 부르는 동안 끊김 없이 돌고,
   * 호출이 끊기면 다음 beginFrame 에서 꼬리를 남기고 멈춘다.
   */
  sustain(key: string, id: SoundId, opts: PlayOptions = {}): boolean {
    const c = this.ctx;
    if (!c || !this.unlocked || this.paused) return false;
    const now = c.currentTime;
    const existing = this.loops.get(key);
    if (existing) {
      existing.until = now + LOOP_HOLD;
      return true;
    }
    const def: SoundDef = SOUNDS[id];
    const list = this.buffers.get(id);
    if (!list) return false;
    if (this.limiter.tryStart(id, now, LOOP_HOLD, def.policy) !== null) return false;
    const src = c.createBufferSource();
    src.buffer = list[0];
    src.loop = true;
    const g = c.createGain();
    g.gain.value = def.gain * (opts.gain ?? 1);
    src.connect(g);
    this.route(c, g, def.bus, opts.pan);
    // 반복 시작 위치를 흔들어 여러 대원이 같은 박자로 겹치지 않게 한다
    src.start(now, this.rand(id) * def.dur);
    this.loops.set(key, { src, gain: g, until: now + LOOP_HOLD, tail: def.tail && isSoundId(def.tail) ? def.tail : null });
    return true;
  }

  private stopLoop(key: string, lv: LoopVoice, tail: boolean): void {
    const c = this.ctx;
    this.loops.delete(key);
    if (!c) return;
    const now = c.currentTime;
    lv.gain.gain.setTargetAtTime(0, now, 0.02);
    lv.src.stop(now + 0.1);
    if (tail && lv.tail) this.play(lv.tail);
  }

  get loopCount(): number {
    return this.loops.size;
  }

  // ─── 음악·일시정지 ───

  setMusic(track: TrackId | null): void {
    this.wantTrack = track;
    this.music?.play(track);
  }

  /** 오프라인 렌더: 음악·환경음 예약을 지금 시각까지 진행한다 */
  tickMusic(): void {
    this.music?.tick();
    this.ambience?.tick();
  }

  /** 장소 환경음 (결정 52). null 이면 서서히 끈다 */
  setAmbience(site: SiteId | null): void {
    this.wantSite = site;
    this.ambience?.setSite(site);
  }

  get ambienceSite(): SiteId | null {
    return this.ambience?.site ?? this.wantSite;
  }

  get musicTrack(): TrackId | null {
    return this.music?.current ?? this.wantTrack;
  }

  setIntensity(v: number): void {
    this.wantIntensity = v;
    this.music?.setIntensity(v);
  }

  /** 악보 판 (결정 72): v2 = 3차(기본), v1 = 2차. 음향 실험실의 전후 비교용 */
  setMusicScore(s: ScoreId): void {
    this.wantScore = s;
    this.music?.setScore(s);
  }

  get musicScore(): ScoreId {
    return this.music?.currentScore ?? this.wantScore;
  }

  /** 음악 품질 (결정 72): auto 는 기기·예약 지연으로 고른다 */
  setMusicQuality(q: QualitySetting): void {
    this.wantQuality = q;
    this.music?.setQuality(q);
  }

  get musicQuality(): { setting: QualitySetting; active: MusicQuality } {
    return this.music?.musicQuality ?? { setting: this.wantQuality, active: this.wantQuality === 'lite' ? 'lite' : 'full' };
  }

  /** 긴급도 (탈출 시계 층, 결정 52) */
  setUrgency(v: number): void {
    this.wantUrgency = v;
    this.music?.setUrgency(v);
  }

  /** 음악 상태 (검증용) */
  get musicState(): { track: TrackId | null; intensity: number; urgency: number } {
    return { track: this.musicTrack, intensity: this.music?.smoothedIntensity ?? this.wantIntensity, urgency: this.music?.currentUrgency ?? this.wantUrgency };
  }

  /** 게임 일시정지: 전투 소리·반복음·음악을 멈춘다. UI 소리는 계속 낸다. */
  setPaused(p: boolean): void {
    if (this.paused === p) return;
    this.paused = p;
    if (p) for (const [key, lv] of this.loops) this.stopLoop(key, lv, false);
    this.music?.setPaused(p);
    this.ambience?.setPaused(p);
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /** 탭이 숨겨지면 컨텍스트 자체를 멈춰 CPU 를 쓰지 않는다 */
  setHidden(hidden: boolean): void {
    const c = this.ctx;
    if (!c) return;
    if (hidden && c.state === 'running') void c.suspend().catch(() => undefined);
    else if (!hidden && c.state === 'suspended') void c.resume().catch(() => undefined);
  }
}
