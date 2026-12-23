// 배경음 3차 악기 (결정 72): 어둡고 긴장된 군사 스릴러 음색을 코드 합성만으로 만든다.
// 외부 음원·악기 샘플 없음. 원작의 음색·선율을 옮기지 않는다.
//
// 2차 악기(instruments.ts)와 다른 점
// - 한 소리를 여러 목소리로 겹치고(합주), 목소리마다 좌우에 흩어 넓이를 만든다 (2차는 모두 가운데 한 점).
// - 현은 활 긁는 잡음·음높이 미끄러짐·느린 떨림을 넣어 '튕기는 전자음'이 아니라 '긋는 소리'에 가깝게 한다.
// - 북은 막의 배음(1 : 1.59 : 2.14)과 늦게 따라오는 두 번째 북으로 큰 북 합주처럼 만든다 (2차는 사인 한 줄 = 전자 킥).
// - 금관은 필터가 천천히 피어나는 둥근 호른과, 드물게 쓰는 거친 저음 금관 강조를 나눈다.
//
// 부하: 목소리 수는 quality 로 줄인다 ('lite' 면 합주 목소리를 줄이고 두 번째 북·공기 잡음을 뺀다).
import { midiToHz } from './instruments';
import { noise, saturator, tone } from './synth';

type Ctx = BaseAudioContext;

const SILENT = 0.0001;

export type MusicQuality = 'full' | 'lite';
let quality: MusicQuality = 'full';

/** 음악 악기의 목소리 수 단계 (MusicPlayer 가 정한다) */
export function setOrchestraQuality(q: MusicQuality): void {
  quality = q;
}

export function orchestraQuality(): MusicQuality {
  return quality;
}

/** 좌우 배치 노드. 스테레오 패너가 없는 환경(시험용 가짜 컨텍스트)에서는 그대로 out */
export function panTo(c: Ctx, out: AudioNode, pan: number): AudioNode {
  const make = (c as Partial<Pick<BaseAudioContext, 'createStereoPanner'>>).createStereoPanner;
  if (!make || pan === 0) return out;
  const p = make.call(c);
  p.pan.value = Math.max(-1, Math.min(1, pan));
  p.connect(out);
  return p;
}

function swell(p: AudioParam, t: number, dur: number, peak: number, attack: number, release: number): void {
  const a = Math.max(0.005, Math.min(attack, dur * 0.7));
  const r = Math.max(0.02, Math.min(release, dur - a));
  p.setValueAtTime(SILENT, t);
  p.exponentialRampToValueAtTime(Math.max(SILENT, peak), t + a);
  p.setValueAtTime(Math.max(SILENT, peak), t + Math.max(a, dur - r));
  p.exponentialRampToValueAtTime(SILENT, t + dur);
}

/** 느린 떨림 LFO (현·호른 공용). depth 센트 */
function vibrato(c: Ctx, t: number, dur: number, rate: number, depth: number, delay: number): AudioNode {
  const lfo = c.createOscillator();
  lfo.frequency.value = rate;
  const d = c.createGain();
  d.gain.setValueAtTime(0, t);
  d.gain.linearRampToValueAtTime(0, t + Math.min(delay, dur * 0.5));
  d.gain.linearRampToValueAtTime(depth, t + Math.min(dur, delay + 0.8));
  lfo.connect(d);
  lfo.start(t);
  lfo.stop(t + dur + 0.1);
  return d;
}

export interface EnsembleOpts {
  /** 가장 열렸을 때 필터 주파수 (낮은 현 900, 중음 현 1800) */
  cutoff?: number;
  attack?: number;
  release?: number;
}

/**
 * 현 합주 (지속음): 음마다 톱니 여러 개를 조금씩 어긋나게 겹쳐 좌우로 흩는다.
 * 좌·우 두 줄의 필터를 공유해 목소리가 늘어도 필터 수는 둘이다.
 */
export function ensemble(c: Ctx, out: AudioNode, notes: readonly number[], t: number, dur: number, gain: number, o: EnsembleOpts = {}): void {
  const cutoff = o.cutoff ?? 1600;
  const voices = quality === 'lite' ? 2 : 3;
  const g = c.createGain();
  swell(g.gain, t, dur, gain / Math.sqrt(notes.length * voices), o.attack ?? 0.9, o.release ?? 1.2);
  g.connect(out);
  const vib = vibrato(c, t, dur, 4.6, 9, 0.4);
  const sides = [-0.55, 0.55].map((pan) => {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 0.5;
    f.frequency.setValueAtTime(cutoff * 0.45, t);
    f.frequency.exponentialRampToValueAtTime(cutoff, t + Math.min(dur * 0.5, 1.6));
    f.frequency.setValueAtTime(cutoff, t + Math.max(0.1, dur - 0.8));
    f.frequency.exponentialRampToValueAtTime(cutoff * 0.5, t + dur);
    f.connect(panTo(c, g, pan));
    return f;
  });
  const spread = voices === 3 ? [-11, 2, 12] : [-9, 9];
  notes.forEach((m, ni) => {
    spread.forEach((det, vi) => {
      const osc = c.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = midiToHz(m);
      osc.detune.value = det;
      vib.connect(osc.detune);
      osc.connect(sides[(ni + vi) % 2]);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    });
  });
}

/**
 * 낮은 현 마르카토 (짧게 긋는 반복 음형): 톱니 둘 + 활 긁는 잡음 + 시작 때 살짝 아래에서 올라오는 음높이.
 * pan 으로 첼로(왼쪽)·더블베이스(오른쪽)처럼 나눠 앉힌다.
 */
export function marcato(c: Ctx, out: AudioNode, m: number, t: number, len: number, gain: number, bright = 0.6, pan = 0): void {
  const dest = panTo(c, out, pan);
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 0.9;
  const peak = 500 + 1500 * bright;
  f.frequency.setValueAtTime(260, t);
  f.frequency.exponentialRampToValueAtTime(peak, t + 0.035);
  f.frequency.exponentialRampToValueAtTime(Math.max(300, peak * 0.4), t + Math.max(0.06, len));
  const g = c.createGain();
  g.gain.setValueAtTime(SILENT, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.014);
  g.gain.exponentialRampToValueAtTime(gain * 0.55, t + Math.min(len * 0.5, 0.12));
  g.gain.setValueAtTime(gain * 0.5, t + Math.max(0.02, len * 0.85));
  g.gain.exponentialRampToValueAtTime(SILENT, t + len + 0.06);
  f.connect(g).connect(dest);
  for (const det of quality === 'lite' ? [0] : [-7, 6]) {
    const osc = c.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = midiToHz(m);
    // 활을 대는 순간 음이 살짝 낮았다 제자리로
    osc.detune.setValueAtTime(det - 18, t);
    osc.detune.linearRampToValueAtTime(det, t + 0.04);
    osc.connect(f);
    osc.start(t);
    osc.stop(t + len + 0.1);
  }
  // 활 잡음 (송진 긁힘)
  noise(c, dest, { t, dur: 0.05, gain: gain * 0.22, filter: 'bandpass', f: 2200 + 900 * bright, q: 1.4, attack: 0.004 });
}

/**
 * 신스 베이스 (반복 음형의 바닥): 톱니 + 한 옥타브 아래 사인. 공진 필터가 빠르게 닫혀 '둥' 하고 맥박친다.
 * 가운데 고정 (저음은 좌우로 흩지 않는다).
 */
export function synthBass(c: Ctx, out: AudioNode, m: number, t: number, len: number, gain: number, open = 0.5): void {
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 3.2;
  const top = 280 + 900 * open;
  f.frequency.setValueAtTime(top, t);
  f.frequency.exponentialRampToValueAtTime(150, t + Math.max(0.05, Math.min(len, 0.22)));
  const g = c.createGain();
  g.gain.setValueAtTime(SILENT, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(gain * 0.6, t + Math.max(0.02, len * 0.7));
  g.gain.exponentialRampToValueAtTime(SILENT, t + len + 0.03);
  f.connect(g).connect(out);
  const saw = c.createOscillator();
  saw.type = 'sawtooth';
  saw.frequency.value = midiToHz(m);
  saw.connect(f);
  saw.start(t);
  saw.stop(t + len + 0.05);
  // 바닥 사인은 톱니와 같은 음 (한 옥타브 더 내리면 30Hz대라 웅웅거림만 남는다)
  tone(c, out, { f: midiToHz(m), t, dur: len + 0.03, gain: gain * 0.7, attack: 0.006 });
}

/**
 * 큰 북 합주 (태고·대고풍): 막의 배음 둘 + 때리는 잡음 + 낮은 울림. 'full' 이면 12ms 늦은 두 번째 북을 옆에 앉힌다.
 * big 이면 아주 낮은 붐(40Hz대)을 길게 더한다 (구간 첫 박·강조).
 */
export function taiko(c: Ctx, out: AudioNode, t: number, gain: number, pitch = 1, big = false, pan = 0): void {
  const hit = (at: number, g: number, p: number, dest: AudioNode): void => {
    // 바닥 울림은 짧게 (길면 저역이 겹쳐 쌓인다)
    tone(c, dest, { f: 92 * p, f2: 58 * p, t: at, dur: 0.6, gain: g, attack: 0.002 });
    tone(c, dest, { f: 146 * p, f2: 110 * p, t: at, dur: 0.28, gain: g * 0.35, attack: 0.002 });
    tone(c, dest, { f: 197 * p, t: at, dur: 0.12, gain: g * 0.18, attack: 0.002 });
    noise(c, dest, { t: at, dur: 0.07, gain: g * 0.55, filter: 'lowpass', f: 1100 });
  };
  hit(t, gain, pitch, panTo(c, out, pan));
  if (quality === 'full') hit(t + 0.012, gain * 0.55, pitch * 0.97, panTo(c, out, pan + (pan >= 0 ? -0.35 : 0.35)));
  if (big) tone(c, out, { f: 58, f2: 42, t, dur: 1.3, gain: gain * 0.4, attack: 0.01 });
}

/** 테 가장자리를 치는 마른 소리 (작은북 대신 쓰는 가벼운 박) */
export function rim(c: Ctx, out: AudioNode, t: number, gain: number, pan = 0): void {
  const dest = panTo(c, out, pan);
  noise(c, dest, { t, dur: 0.05, gain, filter: 'bandpass', f: 1900, q: 2.2 });
  tone(c, dest, { type: 'triangle', f: 420, f2: 360, t, dur: 0.05, gain: gain * 0.5 });
}

/** 마른 쉐이커·데이터 딸깍 (아주 작고 짧게, 좌우로 흩는다) */
export function click(c: Ctx, out: AudioNode, t: number, gain: number, pan = 0, open = false): void {
  noise(c, panTo(c, out, pan), { t, dur: open ? 0.12 : 0.03, gain, filter: 'highpass', f: 6800 });
}

/**
 * 차가운 패드: 삼각파 둘(어긋나게)과 한 옥타브 위 사인. 'full' 이면 높은 공기 잡음이 천천히 숨 쉰다.
 * 음마다 좌우를 번갈아 앉혀 넓게 깐다.
 */
export function coldPad(c: Ctx, out: AudioNode, notes: readonly number[], t: number, dur: number, gain: number, cutoff = 2200): void {
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 0.7;
  f.frequency.setValueAtTime(cutoff * 0.4, t);
  f.frequency.exponentialRampToValueAtTime(cutoff, t + dur * 0.5);
  f.frequency.exponentialRampToValueAtTime(cutoff * 0.45, t + dur);
  const g = c.createGain();
  swell(g.gain, t, dur, gain / Math.sqrt(notes.length), Math.min(2.4, dur * 0.4), Math.min(2, dur * 0.35));
  f.connect(g).connect(out);
  notes.forEach((m, i) => {
    const dest = panTo(c, f, i % 2 ? 0.45 : -0.45);
    for (const det of [-6, 7]) {
      const o = c.createOscillator();
      o.type = 'triangle';
      o.frequency.value = midiToHz(m);
      o.detune.value = det;
      o.connect(dest);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
    tone(c, dest, { f: midiToHz(m + 12), t, dur, gain: 0.25, attack: Math.min(2, dur * 0.4) });
  });
  if (quality === 'full') noise(c, out, { t, dur, gain: gain * 0.35, filter: 'bandpass', f: 3200, f2: 2400, q: 0.9, attack: dur * 0.45 });
}

/**
 * 호른 (선율·주제): 톱니 둘 + 한 옥타브 아래 삼각. 필터가 천천히 피어나 둥글게 시작하고, 늦게 떨림이 걸린다.
 * bright 0 이면 멀리서 부는 소리, 1 이면 앞으로 나온 힘찬 소리.
 */
export function horn(c: Ctx, out: AudioNode, m: number, t: number, dur: number, gain: number, bright = 0.4, pan = 0): void {
  const dest = panTo(c, out, pan);
  const peak = 600 + 1800 * bright;
  const bloom = 0.12 + (1 - bright) * 0.15;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 0.9;
  f.frequency.setValueAtTime(240, t);
  f.frequency.exponentialRampToValueAtTime(peak, t + bloom);
  f.frequency.exponentialRampToValueAtTime(peak * 0.7, t + Math.max(bloom + 0.05, Math.min(dur, 0.8)));
  f.frequency.setValueAtTime(peak * 0.7, t + Math.max(bloom + 0.06, dur - 0.1));
  f.frequency.exponentialRampToValueAtTime(260, t + dur + 0.3);
  const g = c.createGain();
  g.gain.setValueAtTime(SILENT, t);
  g.gain.exponentialRampToValueAtTime(gain, t + bloom);
  g.gain.setValueAtTime(gain * 0.9, t + Math.max(bloom + 0.01, dur - 0.05));
  g.gain.exponentialRampToValueAtTime(SILENT, t + dur + 0.3);
  f.connect(g).connect(dest);
  const vib = vibrato(c, t, dur + 0.3, 4.8, 6, 0.35);
  for (const [type, det, oct, lvl] of quality === 'lite'
    ? ([['sawtooth', 0, 0, 1]] as const)
    : ([
        ['sawtooth', -5, 0, 1],
        ['sawtooth', 5, 0, 1],
        ['triangle', 0, -12, 0.5],
      ] as const)) {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = midiToHz(m + oct);
    o.detune.value = det;
    vib.connect(o.detune);
    const lg = c.createGain();
    lg.gain.value = lvl;
    o.connect(lg).connect(f);
    o.start(t);
    o.stop(t + dur + 0.35);
  }
}

/**
 * 저음 금관 강조 (드물게): 화음을 거칠게 한 번 불고(포화) 길게 끈다. 구간 첫 박·보스 단계 같은 곳에만.
 */
export function brassHit(c: Ctx, out: AudioNode, notes: readonly number[], t: number, dur: number, gain: number): void {
  const sat = saturator(c, 2.2);
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 1.1;
  f.frequency.setValueAtTime(400, t);
  f.frequency.exponentialRampToValueAtTime(2600, t + 0.05);
  f.frequency.exponentialRampToValueAtTime(700, t + Math.max(0.1, dur));
  const g = c.createGain();
  g.gain.setValueAtTime(SILENT, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.03);
  g.gain.exponentialRampToValueAtTime(gain * 0.35, t + 0.35);
  g.gain.setValueAtTime(gain * 0.35, t + Math.max(0.36, dur - 0.2));
  g.gain.exponentialRampToValueAtTime(SILENT, t + dur + 0.4);
  sat.connect(f).connect(g).connect(out);
  const per = 1 / Math.sqrt(notes.length * 2);
  for (const m of notes) {
    for (const det of quality === 'lite' ? [0] : [-7, 7]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = midiToHz(m);
      o.detune.value = det;
      const lg = c.createGain();
      lg.gain.value = per;
      o.connect(lg).connect(sat);
      o.start(t);
      o.stop(t + dur + 0.45);
    }
  }
}

/** 차가운 종(첼레스타·비브라폰 사이): 사인 바탕 + 비조화 배음이 빨리 사라진다 */
export function coldBell(c: Ctx, out: AudioNode, m: number, t: number, dur: number, gain: number, pan = 0): void {
  const dest = panTo(c, out, pan);
  const f = midiToHz(m);
  tone(c, dest, { f, t, dur: Math.max(0.6, dur), gain, attack: 0.003 });
  tone(c, dest, { f: f * 3.01, t, dur: 0.45, gain: gain * 0.22, attack: 0.002 });
  tone(c, dest, { f: f * 4.17, t, dur: 0.22, gain: gain * 0.12, attack: 0.002 });
}

/**
 * 수중 탐지음 같은 감시 핑: 높은 사인이 살짝 내려가며 사라지고, 좌우를 오가는 메아리가 몇 번 따라온다.
 * echo 는 메아리 간격(초).
 */
export function sonar(c: Ctx, out: AudioNode, m: number, t: number, gain: number, echo = 0.4): void {
  const f = midiToHz(m);
  const repeats = quality === 'lite' ? 1 : 3;
  for (let k = 0; k <= repeats; k++) {
    const at = t + k * echo;
    const g = gain * Math.pow(0.42, k);
    const dest = panTo(c, out, k === 0 ? 0 : k % 2 ? -0.6 : 0.6);
    tone(c, dest, { f, f2: f * 0.985, t: at, dur: 1.1, gain: g, attack: 0.004 });
    tone(c, dest, { f: f * 2, t: at, dur: 0.18, gain: g * 0.18, attack: 0.002 });
  }
}

/** 공중전 신스 선율: 사각 + 톱니, 필터를 조금 열고 떨림을 건다 */
export function lead(c: Ctx, out: AudioNode, m: number, t: number, dur: number, gain: number, bright = 0.6): void {
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 2;
  const top = 900 + 2600 * bright;
  f.frequency.setValueAtTime(top * 0.5, t);
  f.frequency.exponentialRampToValueAtTime(top, t + 0.03);
  f.frequency.exponentialRampToValueAtTime(top * 0.6, t + Math.max(0.05, dur));
  const g = c.createGain();
  g.gain.setValueAtTime(SILENT, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.setValueAtTime(gain * 0.8, t + Math.max(0.02, dur - 0.03));
  g.gain.exponentialRampToValueAtTime(SILENT, t + dur + 0.08);
  f.connect(g).connect(out);
  const vib = vibrato(c, t, dur, 5.6, 10, 0.18);
  for (const [type, det] of [
    ['square', -4],
    ['sawtooth', 5],
  ] as const) {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = midiToHz(m);
    o.detune.value = det;
    vib.connect(o.detune);
    o.connect(f);
    o.start(t);
    o.stop(t + dur + 0.1);
  }
}
