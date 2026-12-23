// 오프라인 장면 렌더·측정 (결정 52): 게임과 같은 소리 경로(GameAudio → 연출 → 엔진 → 버스·압축기)를
// OfflineAudioContext 위에서 프레임마다 suspend 로 끊어 가며 돌린다. 사람이 듣지 않고도 개선 전후를 수치로 비교한다.
// 개발 서버·E2E 빌드에서만 __slAudio.lab() 으로 불러 쓴다 (본편 번들에 넣지 않으려고 동적 import).
import { BAND_NAMES, measure, prominenceDb, type Measurement } from '../analysis';
import { offlineRenderer, type BufferRenderer } from '../engine';
import { GameAudio } from '../index';
import { cycleBars, SCORES, TRACKS, TRACK_IDS, type MusicQuality, type ScoreId, type TrackId } from '../music';
import { RENDER_ORDER, SOUNDS, type SoundDef, type SoundId } from '../sounds';
import { ALERT_WINDOW, SCENES, seeded, seededPerId, type SceneDef } from './scenes';

export { SCENES } from './scenes';

const FPS = 60;
const SAMPLE_RATE = 44100;

/** 구운 효과음 버퍼를 렌더마다 다시 굽지 않도록 공유한다 */
const bakeCache = new Map<SoundDef, Map<number, Promise<AudioBuffer>>>();
function cachedRenderer(): BufferRenderer {
  const base = offlineRenderer();
  return (def, variant) => {
    let m = bakeCache.get(def);
    if (!m) bakeCache.set(def, (m = new Map()));
    let p = m.get(variant);
    if (!p) m.set(variant, (p = base(def, variant)));
    return p;
  };
}

export interface RenderOptions {
  withAlerts?: boolean;
  seed?: number;
  sampleRate?: number;
  /** 앞부분만 (미리 듣기) */
  seconds?: number;
}

/** 장면 하나를 오프라인으로 렌더한다 (스테레오) */
export async function renderScene(scene: SceneDef, o: RenderOptions = {}): Promise<AudioBuffer> {
  const sr = o.sampleRate ?? SAMPLE_RATE;
  const seconds = o.seconds ?? scene.seconds;
  const off = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
  const audio = new GameAudio(
    {
      createContext: () => off as unknown as AudioContext,
      renderer: cachedRenderer,
      store: null,
      offline: true,
      random: seededPerId((o.seed ?? 1) * 7919),
    },
    { synth: null, makeUtterance: null },
  );
  const e = audio.engine;
  e.unlock();
  await e.whenReady();
  const rng = seeded(o.seed ?? 1);
  const withAlerts = o.withAlerts ?? true;
  const dt = 1 / FPS;
  const step = (f: number): void => {
    const t = f * dt;
    const fr = scene.frame(t, dt, rng, withAlerts);
    if (fr.air) {
      audio.setMode(fr.mode);
      audio.setOverride(fr.mode);
      audio.onAir(fr.air);
    } else {
      audio.setOverride(null);
      audio.setMode(fr.mode);
      if (fr.run) audio.onRun(fr.run);
      else e.beginFrame();
    }
    audio.setSite(fr.site ?? null);
    for (const c of fr.cues ?? []) audio.cue(c);
    e.tickMusic();
  };
  step(0);
  const frames = Math.floor(seconds * FPS) - 1;
  for (let f = 1; f <= frames; f++) {
    void off.suspend(f * dt).then(() => {
      step(f);
      void off.resume();
    });
  }
  return off.startRendering();
}

const channels = (b: AudioBuffer): Float32Array[] => Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));

export interface SceneReport {
  id: string;
  label: string;
  seconds: number;
  m: Measurement;
  /** 경보마다 [설명, 들리는 정도 dB] */
  alerts: [string, number][];
  renderMs: number;
}

export async function measureScene(scene: SceneDef, seed = 1): Promise<SceneReport> {
  const t0 = performance.now();
  const full = await renderScene(scene, { seed });
  const renderMs = Math.round(performance.now() - t0);
  const m = measure(channels(full), full.sampleRate);
  let alerts: [string, number][] = [];
  if (scene.alerts.length) {
    const without = await renderScene(scene, { seed, withAlerts: false });
    const windows = scene.alerts.map(([t]) => [t, t + ALERT_WINDOW] as [number, number]);
    const p = prominenceDb(full.getChannelData(0), without.getChannelData(0), full.sampleRate, windows);
    alerts = scene.alerts.map(([, note], i) => [note, p[i]]);
  }
  return { id: scene.id, label: scene.label, seconds: scene.seconds, m, alerts, renderMs };
}

/** 효과음 하나의 특성: 최대 순간 음량, 대역 무게중심, 실제 길이(−40dB 까지) */
export interface SfxReport {
  id: SoundId;
  maxMomentary: number;
  peak: number;
  centroid: number;
  tail: number;
}

const BAND_CENTER = [60, 200, 775, 2740, 9000];

export async function measureSfx(ids: readonly SoundId[] = RENDER_ORDER): Promise<SfxReport[]> {
  const render = cachedRenderer();
  const out: SfxReport[] = [];
  for (const id of ids) {
    const def: SoundDef = SOUNDS[id];
    const buf = await render(def, 0);
    const d = buf.getChannelData(0);
    // 재생 음량(def.gain)을 곱해 실제로 버스에 들어가는 크기로 잰다. 순간 음량(400ms)을 재려고 짧은 소리는 뒤를 비워 늘린다
    const g = new Float32Array(Math.max(d.length, Math.ceil(buf.sampleRate * 0.4)));
    for (let i = 0; i < d.length; i++) g[i] = d[i] * def.gain;
    const m = measure([g], buf.sampleRate, { repetition: false });
    const centroid = BAND_NAMES.reduce((s, n, i) => s + m.bands[n] * Math.log(BAND_CENTER[i]), 0);
    let peak = 0;
    for (const v of g) peak = Math.max(peak, Math.abs(v));
    let last = 0;
    for (let i = 0; i < g.length; i++) if (Math.abs(g[i]) > peak * 0.01) last = i;
    out.push({ id, maxMomentary: m.maxMomentary, peak: m.peak, centroid: Math.round(Math.exp(centroid)), tail: +(last / buf.sampleRate).toFixed(2) });
  }
  return out;
}

/** 곡 한 바퀴 길이(초) */
export function trackCycles(): Record<TrackId, number> {
  const out = {} as Record<TrackId, number>;
  for (const id of Object.keys(TRACKS) as TrackId[]) out[id] = +((cycleBars(TRACKS[id]) * 240) / TRACKS[id].bpm).toFixed(1);
  return out;
}

/** 모든 장면 측정 (측정 스크립트 scripts/audio-measure.mjs 가 부른다) */
export async function measureAll(ids?: readonly string[]): Promise<{ scenes: SceneReport[]; cycles: Record<TrackId, number> }> {
  const scenes: SceneReport[] = [];
  for (const s of SCENES) if (!ids || ids.includes(s.id)) scenes.push(await measureScene(s));
  return { scenes, cycles: trackCycles() };
}

// ─── 배경음 측정 (결정 72) ───

export interface TrackRenderOptions {
  score?: ScoreId;
  intensity?: number;
  urgency?: number;
  quality?: MusicQuality;
  seconds?: number;
  sampleRate?: number;
}

/**
 * 곡 하나만 오프라인으로 렌더한다 (게임과 같은 음악 버스·압축기 경로). 예약(JS) 시간을 따로 잰다.
 * renderMs 는 오디오 처리(발진기·필터·잔향)에 든 시간에 가깝다: 오디오 초 ÷ 렌더 초 = 실시간 대비 배속.
 */
export async function renderTrack(
  id: TrackId,
  o: TrackRenderOptions = {},
): Promise<{ buffer: AudioBuffer; renderMs: number; scheduleMs: number; voices: number; startsPerSec: number }> {
  const sr = o.sampleRate ?? SAMPLE_RATE;
  const seconds = o.seconds ?? 30;
  const off = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
  const audio = new GameAudio(
    { createContext: () => off as unknown as AudioContext, renderer: cachedRenderer, store: null, offline: true, random: seededPerId(7919) },
    { synth: null, makeUtterance: null },
  );
  const e = audio.engine;
  e.unlock();
  await e.whenReady();
  e.setMusicScore(o.score ?? 'v2');
  if (o.quality) e.setMusicQuality(o.quality);
  e.setIntensity(o.intensity ?? 0.5);
  e.setUrgency(o.urgency ?? 0);
  e.setMusic(id);
  // 부하 지표: 발진기·잡음 소스가 동시에 몇 개 울리는가 (시작~정지 길이의 합 ÷ 곡 길이). 기계가 바빠도 흔들리지 않는다
  const voice = { sec: 0, n: 0 };
  const wrap = <T extends AudioScheduledSourceNode>(make: () => T): (() => T) => () => {
    const node = make();
    let at = 0;
    const start = node.start.bind(node);
    const stop = node.stop.bind(node);
    node.start = ((when = 0, ...rest: number[]) => {
      at = when;
      voice.n++;
      (start as (...a: number[]) => void)(when, ...rest);
    }) as typeof node.start;
    node.stop = ((when = 0) => {
      voice.sec += Math.max(0, Math.min(seconds, when) - at);
      stop(when);
    }) as typeof node.stop;
    return node;
  };
  off.createOscillator = wrap(off.createOscillator.bind(off));
  off.createBufferSource = wrap(off.createBufferSource.bind(off));
  let scheduleMs = 0;
  const tick = (): void => {
    const t0 = performance.now();
    e.tickMusic();
    scheduleMs += performance.now() - t0;
  };
  tick();
  const dt = 0.025;
  for (let f = 1; f < Math.floor(seconds / dt); f++) {
    void off.suspend(f * dt).then(() => {
      tick();
      void off.resume();
    });
  }
  const t0 = performance.now();
  const buffer = await off.startRendering();
  return { buffer, renderMs: Math.round(performance.now() - t0), scheduleMs: +scheduleMs.toFixed(1), voices: +(voice.sec / seconds).toFixed(1), startsPerSec: +(voice.n / seconds).toFixed(1) };
}

/** 좌우 넓이: 옆 성분(L−R)과 가운데 성분(L+R)의 에너지 비 (dB). −∞ 에 가까울수록 한 점 */
export function stereoWidthDb(b: AudioBuffer): number {
  if (b.numberOfChannels < 2) return -99;
  const l = b.getChannelData(0);
  const r = b.getChannelData(1);
  let es = 0;
  let em = 0;
  for (let i = 0; i < l.length; i++) {
    const m = l[i] + r[i];
    const sd = l[i] - r[i];
    em += m * m;
    es += sd * sd;
  }
  return em > 0 ? +(10 * Math.log10(Math.max(1e-12, es / em))).toFixed(1) : -99;
}

export interface TrackReport {
  id: TrackId;
  score: ScoreId;
  intensity: number;
  quality: MusicQuality;
  seconds: number;
  m: Measurement;
  widthDb: number;
  renderMs: number;
  /** 오디오 1초를 만드는 데 든 렌더 시간(ms) */
  renderMsPerSec: number;
  /** 오디오 1초 분량을 예약하는 데 든 JS 시간(ms) */
  scheduleMsPerSec: number;
  /** 평균 동시 발음 수 (발진기 + 잡음 소스) */
  voices: number;
  /** 초당 새로 시작하는 소스 수 */
  startsPerSec: number;
  cycleSec: number;
}

/** 곡별 측정: 판(v1·v2) × 강도 (측정 스크립트 scripts/music-measure.mjs 가 부른다) */
export async function measureTracks(opts: { ids?: readonly TrackId[]; scores?: readonly ScoreId[]; intensities?: readonly number[]; qualities?: readonly MusicQuality[]; seconds?: number } = {}): Promise<TrackReport[]> {
  const out: TrackReport[] = [];
  const seconds = opts.seconds ?? 40;
  for (const score of opts.scores ?? (['v1', 'v2'] as const)) {
    for (const id of opts.ids ?? TRACK_IDS) {
      for (const intensity of opts.intensities ?? [0.3, 1]) {
        for (const quality of opts.qualities ?? (['full'] as const)) {
          const { buffer, renderMs, scheduleMs, voices, startsPerSec } = await renderTrack(id, { score, intensity, quality, seconds });
          const tracks = SCORES[score];
          out.push({
            id,
            score,
            intensity,
            quality,
            seconds,
            m: measure(channels(buffer), buffer.sampleRate),
            widthDb: stereoWidthDb(buffer),
            renderMs,
            renderMsPerSec: +(renderMs / seconds).toFixed(1),
            scheduleMsPerSec: +(scheduleMs / seconds).toFixed(2),
            voices,
            startsPerSec,
            cycleSec: +((cycleBars(tracks[id]) * 240) / tracks[id].bpm).toFixed(1),
          });
        }
      }
    }
  }
  return out;
}
