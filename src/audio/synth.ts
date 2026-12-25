// 합성 기본 요소: 발진기·잡음·포락선·필터·왜곡. 외부 음원 없이 코드로만 소리를 만든다.
// 같은 함수를 OfflineAudioContext(미리 굽기)와 실시간 AudioContext(음악) 양쪽에서 쓴다.

type Ctx = BaseAudioContext;

const noiseCache = new WeakMap<Ctx, AudioBuffer>();

/** 1초 길이 백색 잡음 버퍼 (컨텍스트별 1회 생성) */
export function noiseBuffer(c: Ctx): AudioBuffer {
  let buf = noiseCache.get(c);
  if (!buf) {
    buf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(c, buf);
  }
  return buf;
}

const SILENT = 0.0001;

/** 지수 포락선: 짧은 상승 후 dur 까지 감쇠 */
export function envelope(p: AudioParam, t: number, attack: number, dur: number, peak: number): void {
  const a = Math.max(0.001, Math.min(attack, dur * 0.9));
  p.setValueAtTime(SILENT, t);
  p.exponentialRampToValueAtTime(Math.max(SILENT, peak), t + a);
  p.exponentialRampToValueAtTime(SILENT, t + dur);
}

export interface ToneOpts {
  type?: OscillatorType;
  /** 시작 주파수 */
  f: number;
  /** 끝 주파수 (지정 시 지수 미끄러짐) */
  f2?: number;
  t?: number;
  dur: number;
  gain?: number;
  attack?: number;
  detune?: number;
  /** 저역 통과 필터 차단 주파수 (톱니·사각파를 부드럽게) */
  lp?: number;
}

export function tone(c: Ctx, out: AudioNode, o: ToneOpts): void {
  const t = o.t ?? 0;
  const osc = c.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.f, t);
  if (o.f2 !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f2), t + o.dur);
  if (o.detune) osc.detune.value = o.detune;
  const g = c.createGain();
  envelope(g.gain, t, o.attack ?? 0.002, o.dur, o.gain ?? 0.5);
  let node: AudioNode = osc;
  if (o.lp) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.lp;
    node.connect(f);
    node = f;
  }
  node.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + o.dur + 0.02);
}

export interface NoiseOpts {
  t?: number;
  dur: number;
  gain?: number;
  attack?: number;
  filter?: BiquadFilterType;
  /** 필터 시작 주파수 */
  f?: number;
  /** 필터 끝 주파수 (지정 시 미끄러짐) */
  f2?: number;
  q?: number;
  /** 0보다 크면 이 주파수(Hz)의 사각파로 음량을 끊어 지직거리는 전기음을 만든다 */
  crackle?: number;
  /** 1초 잡음 버퍼를 되풀이한다. 없으면 0.6초가 넘는 잡음은 중간에 끊길 수 있다 (바람·불·분사처럼 이어지는 소리) */
  loop?: boolean;
}

export function noise(c: Ctx, out: AudioNode, o: NoiseOpts): void {
  const t = o.t ?? 0;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  if (o.loop) src.loop = true;
  let node: AudioNode = src;
  if (o.filter) {
    const f = c.createBiquadFilter();
    f.type = o.filter;
    f.frequency.setValueAtTime(o.f ?? 1000, t);
    if (o.f2 !== undefined) f.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t + o.dur);
    f.Q.value = o.q ?? 0.8;
    node.connect(f);
    node = f;
  }
  const g = c.createGain();
  envelope(g.gain, t, o.attack ?? 0.001, o.dur, o.gain ?? 0.5);
  node.connect(g);
  if (o.crackle) {
    // 사각파 저주파로 음량을 0~1 사이에서 끊는다
    const chop = c.createGain();
    chop.gain.value = 0.5;
    const lfo = c.createOscillator();
    lfo.type = 'square';
    lfo.frequency.value = o.crackle;
    const depth = c.createGain();
    depth.gain.value = 0.5;
    lfo.connect(depth).connect(chop.gain);
    g.connect(chop).connect(out);
    lfo.start(t);
    lfo.stop(t + o.dur + 0.02);
  } else {
    g.connect(out);
  }
  // 잡음 버퍼의 시작 위치를 흔들어 매번 결이 조금씩 다르게 한다
  src.start(t, Math.random() * 0.4, o.dur + 0.02);
}

/** 부드러운 포화 왜곡 (화약음의 거친 질감) */
export function saturator(c: Ctx, amount: number): WaveShaperNode {
  const ws = c.createWaveShaper();
  const n = 1024;
  const curve = new Float32Array(n);
  const k = Math.max(0.01, amount);
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(k * x) / norm;
  }
  ws.curve = curve;
  return ws;
}

/** 종소리: 비조화 배음 여러 개의 긴 감쇠 */
export function bell(c: Ctx, out: AudioNode, f: number, t: number, dur: number, gain: number): void {
  const partials: [number, number][] = [
    [1, 1],
    [2, 0.5],
    [2.76, 0.35],
    [5.4, 0.15],
  ];
  for (const [ratio, amp] of partials) {
    tone(c, out, { f: f * ratio, t, dur: dur / Math.sqrt(ratio), gain: gain * amp, attack: 0.003 });
  }
}

/** 간단한 메아리(지연 + 감쇠 되먹임). 반환한 노드에 연결하면 out 으로 원음+메아리가 나간다. */
export function echo(c: Ctx, out: AudioNode, delay: number, feedback: number, wet: number): AudioNode {
  const input = c.createGain();
  const d = c.createDelay(1);
  d.delayTime.value = delay;
  const fb = c.createGain();
  fb.gain.value = feedback;
  const w = c.createGain();
  w.gain.value = wet;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1800;
  input.connect(out);
  input.connect(d);
  d.connect(lp).connect(fb).connect(d);
  lp.connect(w).connect(out);
  return input;
}

/** 반음 이동 → 재생 배율 */
export function semis(n: number): number {
  return Math.pow(2, n / 12);
}
