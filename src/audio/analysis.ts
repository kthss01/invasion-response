// 소리 측정 (결정 52 사운드 개선): 사람이 듣지 않고도 개선 전후를 비교할 수 있게
// 렌더한 PCM 에서 음량(LUFS·RMS), 최대치, 대역 분포, 반복 주기, 경보가 묻히는 정도를 잰다.
// 순수 함수만 둔다 (노드 테스트에서 그대로 검증).

/** 2차 IIR 필터 계수 (a0 = 1 로 정규화) */
interface Biquad {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

function filter(x: Float32Array, f: Biquad): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const o = f.b0 * v + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = o;
    y[i] = o;
  }
  return y;
}

/** RBJ 저역·고역 통과 (Q 0.7071 = 버터워스) */
function pass(type: 'low' | 'high', freq: number, sr: number, q = Math.SQRT1_2): Biquad {
  const w = (2 * Math.PI * Math.min(freq, sr * 0.49)) / sr;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const a0 = 1 + alpha;
  const b1 = type === 'low' ? 1 - cos : -(1 + cos);
  const b0 = type === 'low' ? (1 - cos) / 2 : (1 + cos) / 2;
  return { b0: b0 / a0, b1: b1 / a0, b2: b0 / a0, a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}

/** ITU-R BS.1770 K 가중 필터 두 단 (표본율에 맞춰 계수를 계산) */
function kWeighting(sr: number): [Biquad, Biquad] {
  // 1단: 고역 선반 (머리 효과)
  let f0 = 1681.974450955533;
  const g = 3.999843853973347;
  let q = 0.7071752369554196;
  let k = Math.tan((Math.PI * f0) / sr);
  const vh = 10 ** (g / 20);
  const vb = vh ** 0.4996667741545416;
  let a0 = 1 + k / q + k * k;
  const shelf: Biquad = {
    b0: (vh + (vb * k) / q + k * k) / a0,
    b1: (2 * (k * k - vh)) / a0,
    b2: (vh - (vb * k) / q + k * k) / a0,
    a1: (2 * (k * k - 1)) / a0,
    a2: (1 - k / q + k * k) / a0,
  };
  // 2단: RLB 고역 통과
  f0 = 38.13547087602444;
  q = 0.5003270373238773;
  k = Math.tan((Math.PI * f0) / sr);
  a0 = 1 + k / q + k * k;
  const hp: Biquad = { b0: 1, b1: -2, b2: 1, a1: (2 * (k * k - 1)) / a0, a2: (1 - k / q + k * k) / a0 };
  return [shelf, hp];
}

export function kWeighted(x: Float32Array, sr: number): Float32Array {
  const [a, b] = kWeighting(sr);
  return filter(filter(x, a), b);
}

const SILENT_DB = -120;
const toDb = (energy: number): number => (energy > 0 ? 10 * Math.log10(energy) : SILENT_DB);

export function rmsDb(x: Float32Array): number {
  let s = 0;
  for (const v of x) s += v * v;
  return toDb(x.length ? s / x.length : 0);
}

export function peakDb(x: Float32Array): number {
  let p = 0;
  for (const v of x) p = Math.max(p, Math.abs(v));
  return p > 0 ? 20 * Math.log10(p) : SILENT_DB;
}

/** 채널들의 K 가중 블록 에너지 (블록 길이·간격 초) */
function blockEnergies(channels: readonly Float32Array[], sr: number, block: number, hop: number): number[] {
  const kw = channels.map((c) => kWeighted(c, sr));
  const n = Math.floor(block * sr);
  const h = Math.max(1, Math.floor(hop * sr));
  const len = kw[0]?.length ?? 0;
  const out: number[] = [];
  for (let start = 0; start + n <= len; start += h) {
    let z = 0;
    for (const c of kw) {
      let s = 0;
      for (let i = start; i < start + n; i++) s += c[i] * c[i];
      z += s / n;
    }
    out.push(z);
  }
  return out;
}

const lufsOf = (z: number): number => (z > 0 ? -0.691 + 10 * Math.log10(z) : SILENT_DB);

/** 통합 음량 LUFS (BS.1770-4: 400ms 블록 75% 겹침, 절대 −70 · 상대 −10 LU 게이트) */
export function integratedLufs(channels: readonly Float32Array[], sr: number): number {
  const z = blockEnergies(channels, sr, 0.4, 0.1);
  const abs = z.filter((e) => lufsOf(e) > -70);
  if (!abs.length) return SILENT_DB;
  const mean = (a: number[]): number => a.reduce((s, v) => s + v, 0) / a.length;
  const rel = lufsOf(mean(abs)) - 10;
  const gated = abs.filter((e) => lufsOf(e) > rel);
  return lufsOf(mean(gated.length ? gated : abs));
}

/** 가장 큰 순간 음량 (400ms) LUFS */
export function maxMomentaryLufs(channels: readonly Float32Array[], sr: number): number {
  const z = blockEnergies(channels, sr, 0.4, 0.1);
  return z.length ? lufsOf(Math.max(...z)) : SILENT_DB;
}

/** 대역 경계 (Hz): 저저역 · 저역 · 중역 · 존재감 · 고역 */
export const BAND_EDGES = [100, 400, 1500, 5000] as const;
export const BAND_NAMES = ['sub', 'low', 'mid', 'presence', 'high'] as const;
export type BandName = (typeof BAND_NAMES)[number];

/** 대역별 에너지 비율 (합 1). 2차 필터 두 번(4차)으로 나눈다 */
export function bandShares(x: Float32Array, sr: number): Record<BandName, number> {
  const edges = [0, ...BAND_EDGES, sr / 2];
  const energies = BAND_NAMES.map((_, i) => {
    let y = x;
    const lo = edges[i];
    const hi = edges[i + 1];
    if (lo > 0) y = filter(filter(y, pass('high', lo, sr)), pass('high', lo, sr));
    if (hi < sr / 2) y = filter(filter(y, pass('low', hi, sr)), pass('low', hi, sr));
    let s = 0;
    for (const v of y) s += v * v;
    return s;
  });
  const total = energies.reduce((s, v) => s + v, 0) || 1;
  const out = {} as Record<BandName, number>;
  BAND_NAMES.forEach((n, i) => (out[n] = energies[i] / total));
  return out;
}

/** 음량 포락 (frame 초 간격 RMS dB) */
export function envelopeDb(x: Float32Array, sr: number, frame = 0.1): number[] {
  const n = Math.max(1, Math.floor(frame * sr));
  const out: number[] = [];
  for (let s = 0; s + n <= x.length; s += n) {
    let e = 0;
    for (let i = s; i < s + n; i++) e += x[i] * x[i];
    out.push(Math.max(-80, toDb(e / n)));
  }
  return out;
}

export interface Repetition {
  /** 반복 주기(초). 뚜렷한 반복이 없으면 null */
  period: number | null;
  /** 그 주기의 자기 상관 (1 이면 똑같이 되풀이) */
  corr: number;
}

/**
 * 반복 주기: 음량 포락의 자기 상관이 가장 높은 지연. 최고치에 가까운(−0.03) 가장 짧은 지연을 고른다
 * (주기의 배수도 상관이 높으므로). minLag 보다 짧은 반복(박자)은 보지 않는다.
 */
export function repetition(x: Float32Array, sr: number, minLag = 4, threshold = 0.6): Repetition {
  const frame = 0.1;
  const env = envelopeDb(x, sr, frame);
  const n = env.length;
  const mean = env.reduce((s, v) => s + v, 0) / (n || 1);
  const z = env.map((v) => v - mean);
  const lag0 = Math.ceil(minLag / frame);
  const maxLag = Math.floor(n / 2);
  const corrs: [number, number][] = [];
  for (let lag = lag0; lag <= maxLag; lag++) {
    let num = 0;
    let da = 0;
    let db = 0;
    for (let i = 0; i + lag < n; i++) {
      num += z[i] * z[i + lag];
      da += z[i] * z[i];
      db += z[i + lag] * z[i + lag];
    }
    corrs.push([lag, da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0]);
  }
  if (!corrs.length) return { period: null, corr: 0 };
  const best = Math.max(...corrs.map(([, c]) => c));
  if (best < threshold) return { period: null, corr: +best.toFixed(3) };
  const first = corrs.find(([, c]) => c >= best - 0.03) ?? corrs[0];
  return { period: +(first[0] * frame).toFixed(1), corr: +first[1].toFixed(3) };
}

/**
 * 경보가 들리는 정도 (dB): 경보를 넣은 렌더와 뺀 렌더의 차이 신호(= 경보가 실제로 보탠 소리)를
 * 경보를 뺀 배경과 비교한다. 창마다 K 가중 에너지 비율. 0 dB 이상이면 배경만큼 크게 들린다.
 */
export function prominenceDb(withAlert: Float32Array, without: Float32Array, sr: number, windows: readonly [number, number][]): number[] {
  const a = kWeighted(withAlert, sr);
  const b = kWeighted(without, sr);
  return windows.map(([t0, t1]) => {
    const s = Math.max(0, Math.floor(t0 * sr));
    const e = Math.min(a.length, Math.floor(t1 * sr));
    let sig = 0;
    let bg = 0;
    for (let i = s; i < e; i++) {
      const d = a[i] - b[i];
      sig += d * d;
      bg += b[i] * b[i];
    }
    return +(toDb(sig) - toDb(bg)).toFixed(1);
  });
}

/** 스테레오 → 모노 (평균) */
export function mono(channels: readonly Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const out = new Float32Array(channels[0].length);
  for (const c of channels) for (let i = 0; i < out.length; i++) out[i] += c[i] / channels.length;
  return out;
}

export interface Measurement {
  lufs: number;
  maxMomentary: number;
  rms: number;
  peak: number;
  bands: Record<BandName, number>;
  repetition: Repetition;
}

export function measure(channels: readonly Float32Array[], sr: number, opts: { repetition?: boolean } = {}): Measurement {
  const m = mono(channels);
  return {
    lufs: +integratedLufs(channels, sr).toFixed(1),
    maxMomentary: +maxMomentaryLufs(channels, sr).toFixed(1),
    rms: +rmsDb(m).toFixed(1),
    peak: +Math.max(...channels.map((c) => peakDb(c))).toFixed(1),
    bands: bandShares(m, sr),
    repetition: opts.repetition === false ? { period: null, corr: 0 } : repetition(m, sr),
  };
}
