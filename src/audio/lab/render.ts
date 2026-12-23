// 오프라인 장면 렌더·측정 (결정 52): 게임과 같은 소리 경로(GameAudio → 연출 → 엔진 → 버스·압축기)를
// OfflineAudioContext 위에서 프레임마다 suspend 로 끊어 가며 돌린다. 사람이 듣지 않고도 개선 전후를 수치로 비교한다.
// 개발 서버·E2E 빌드에서만 __slAudio.lab() 으로 불러 쓴다 (본편 번들에 넣지 않으려고 동적 import).
import { BAND_NAMES, measure, prominenceDb, type Measurement } from '../analysis';
import { offlineRenderer, type BufferRenderer } from '../engine';
import { GameAudio } from '../index';
import { cycleBars, TRACKS, type TrackId } from '../music';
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
