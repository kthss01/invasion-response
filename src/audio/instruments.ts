// 음악용 합성 악기 (배경음 2차, 작업 일지 14차). 모두 코드 합성이며 외부 음원·원작 음색 복제가 없다.
// 실시간 AudioContext(배경음)와 OfflineAudioContext(짧은 테마 미리 굽기) 양쪽에서 쓴다.
// 공통 원칙: 날카로운 톱니파는 반드시 저역 통과 필터를 거치고, 음이 시작할 때 필터가 열렸다 닫히는 '숨'을 준다.
import { noise, noiseBuffer, tone } from './synth';

type Ctx = BaseAudioContext;

const SILENT = 0.0001;

export function midiToHz(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}

/** 느린 상승·하강 포락선 (패드·지속음) */
function swell(p: AudioParam, t: number, dur: number, peak: number, attack: number, release: number): void {
  const a = Math.min(attack, dur * 0.6);
  const r = Math.min(release, dur - a);
  p.setValueAtTime(SILENT, t);
  p.exponentialRampToValueAtTime(Math.max(SILENT, peak), t + a);
  p.setValueAtTime(Math.max(SILENT, peak), t + dur - r);
  p.exponentialRampToValueAtTime(SILENT, t + dur);
}

/**
 * 신스 패드: 음마다 톱니 두 개(±8센트) + 한 옥타브 아래 삼각파. 공통 저역 필터가 천천히 열렸다 닫힌다.
 * cutoff 는 가장 열렸을 때 주파수.
 */
export function pad(c: Ctx, out: AudioNode, notes: readonly number[], t: number, dur: number, gain: number, cutoff = 900): void {
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 0.6;
  f.frequency.setValueAtTime(cutoff * 0.35, t);
  f.frequency.exponentialRampToValueAtTime(cutoff, t + dur * 0.45);
  f.frequency.exponentialRampToValueAtTime(cutoff * 0.5, t + dur);
  const g = c.createGain();
  swell(g.gain, t, dur, gain, Math.min(1.6, dur * 0.35), Math.min(1.4, dur * 0.3));
  f.connect(g).connect(out);
  for (const m of notes) {
    const hz = midiToHz(m);
    for (const det of [-8, 8]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = hz;
      o.detune.value = det;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }
  // 바닥을 받치는 부드러운 삼각파 (가장 낮은 음의 한 옥타브 아래)
  const low = c.createOscillator();
  low.type = 'triangle';
  low.frequency.value = midiToHz(Math.min(...notes) - 12);
  const lg = c.createGain();
  lg.gain.value = 0.7;
  low.connect(lg).connect(f);
  low.start(t);
  low.stop(t + dur + 0.05);
}

/** 깔리는 저음 지속 (근음 + 5도, 아주 낮게) */
export function drone(c: Ctx, out: AudioNode, root: number, t: number, dur: number, gain: number): void {
  const g = c.createGain();
  swell(g.gain, t, dur, gain, Math.min(2, dur * 0.4), Math.min(2, dur * 0.4));
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 260;
  f.connect(g).connect(out);
  for (const [m, type] of [
    [root, 'sine'],
    [root + 7, 'triangle'],
  ] as const) {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = midiToHz(m);
    o.connect(f);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}

/** 낮은 현악풍 반복음 (오스티나토): 짧게 튕기는 톱니 둘, 필터가 순간 열렸다 닫힌다 */
export function ostinato(c: Ctx, out: AudioNode, m: number, t: number, len: number, gain: number, bright = 1): void {
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 1.2;
  f.frequency.setValueAtTime(1400 * bright, t);
  f.frequency.exponentialRampToValueAtTime(380, t + len);
  const g = c.createGain();
  g.gain.setValueAtTime(SILENT, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(gain * 0.35, t + len * 0.6);
  g.gain.exponentialRampToValueAtTime(SILENT, t + len);
  f.connect(g).connect(out);
  for (const det of [-5, 5]) {
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = midiToHz(m);
    o.detune.value = det;
    o.connect(f);
    o.start(t);
    o.stop(t + len + 0.02);
  }
}

/** 서브 베이스 (사인 + 약한 삼각) */
export function subBass(c: Ctx, out: AudioNode, m: number, t: number, len: number, gain: number): void {
  tone(c, out, { f: midiToHz(m), t, dur: len, gain, attack: 0.01 });
  tone(c, out, { type: 'triangle', f: midiToHz(m + 12), t, dur: len * 0.8, gain: gain * 0.25, attack: 0.01, lp: 500 });
}

/** 큰 북(군악 북·대고풍): 낮게 떨어지는 사인 + 가죽 잡음 */
export function bigDrum(c: Ctx, out: AudioNode, t: number, gain: number): void {
  tone(c, out, { f: 105, f2: 46, t, dur: 0.7, gain, attack: 0.003 });
  tone(c, out, { f: 62, f2: 40, t, dur: 0.9, gain: gain * 0.6, attack: 0.01 });
  noise(c, out, { t, dur: 0.12, gain: gain * 0.5, filter: 'lowpass', f: 420 });
}

/** 행진 작은북: 줄 울림(대역 잡음) + 몸통 + 찰싹 */
export function snare(c: Ctx, out: AudioNode, t: number, gain: number): void {
  noise(c, out, { t, dur: 0.2, gain, filter: 'bandpass', f: 2600, q: 0.6 });
  noise(c, out, { t, dur: 0.07, gain: gain * 0.7, filter: 'highpass', f: 6500 });
  tone(c, out, { type: 'triangle', f: 230, f2: 175, t, dur: 0.07, gain: gain * 0.6 });
}

/** 낮은 킥 */
export function kick(c: Ctx, out: AudioNode, t: number, gain: number): void {
  tone(c, out, { f: 120, f2: 44, t, dur: 0.28, gain, attack: 0.002 });
}

/** 하이햇·쉐이커: 짧은 고역 잡음 */
export function hat(c: Ctx, out: AudioNode, t: number, gain: number, open = false): void {
  noise(c, out, { t, dur: open ? 0.16 : 0.045, gain, filter: 'highpass', f: 7800 });
}

/** 팀파니: 음높이 있는 북. roll 이면 len 동안 점점 커지는 연타 */
export function timpani(c: Ctx, out: AudioNode, m: number, t: number, gain: number, roll = 0): void {
  const hit = (at: number, g: number): void => {
    tone(c, out, { f: midiToHz(m), f2: midiToHz(m) * 0.97, t: at, dur: 1.1, gain: g, attack: 0.004 });
    tone(c, out, { f: midiToHz(m) * 1.5, t: at, dur: 0.4, gain: g * 0.25, attack: 0.004 });
    noise(c, out, { t: at, dur: 0.05, gain: g * 0.3, filter: 'lowpass', f: 600 });
  };
  if (roll <= 0) {
    hit(t, gain);
    return;
  }
  const n = Math.max(4, Math.round(roll / 0.07));
  for (let i = 0; i < n; i++) hit(t + (i * roll) / n, gain * (0.25 + (0.75 * i) / n));
}

/** 금속 타격 (모루·철판): 비조화 배음의 짧은 울림 */
export function metal(c: Ctx, out: AudioNode, t: number, gain: number, base = 210): void {
  for (const [ratio, amp, d] of [
    [1, 1, 1.2],
    [2.76, 0.6, 0.8],
    [5.4, 0.35, 0.5],
    [8.93, 0.2, 0.3],
  ] as const) {
    tone(c, out, { f: base * ratio, t, dur: d, gain: gain * amp, attack: 0.002 });
  }
  noise(c, out, { t, dur: 0.05, gain: gain * 0.8, filter: 'bandpass', f: 3500, q: 1 });
}

/**
 * 금관풍 음: 톱니 세 개 + 필터 포락선(불어 넣는 순간 밝아짐) + 늦게 걸리는 비브라토.
 * bright 0~1: 0 이면 멀리서 울리는 둥근 소리, 1 이면 앞으로 나오는 힘찬 소리.
 */
export function brass(c: Ctx, out: AudioNode, m: number, t: number, dur: number, gain: number, bright = 0.5): void {
  const hz = midiToHz(m);
  const peak = 700 + 2400 * bright;
  const f = c.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 1.4;
  f.frequency.setValueAtTime(220, t);
  f.frequency.exponentialRampToValueAtTime(peak, t + 0.07 + (1 - bright) * 0.08);
  f.frequency.exponentialRampToValueAtTime(peak * 0.55, t + Math.min(dur, 0.6));
  f.frequency.setValueAtTime(peak * 0.55, t + Math.max(0.6, dur - 0.15));
  f.frequency.exponentialRampToValueAtTime(260, t + dur + 0.2);
  const g = c.createGain();
  g.gain.setValueAtTime(SILENT, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.05 + (1 - bright) * 0.07);
  g.gain.setValueAtTime(gain * 0.85, t + Math.max(0.12, dur - 0.05));
  g.gain.exponentialRampToValueAtTime(SILENT, t + dur + 0.22);
  f.connect(g).connect(out);
  // 비브라토: 0.25초 뒤부터 서서히
  const lfo = c.createOscillator();
  lfo.frequency.value = 5.2;
  const depth = c.createGain();
  depth.gain.setValueAtTime(0, t);
  depth.gain.linearRampToValueAtTime(0, t + 0.25);
  depth.gain.linearRampToValueAtTime(7, t + Math.max(0.3, dur * 0.8));
  lfo.connect(depth);
  lfo.start(t);
  lfo.stop(t + dur + 0.25);
  for (const det of [-6, 0, 6]) {
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = hz;
    o.detune.value = det;
    depth.connect(o.detune);
    o.connect(f);
    o.start(t);
    o.stop(t + dur + 0.25);
  }
}

/** 금관 화음 찌르기 (짧고 밝게) */
export function stab(c: Ctx, out: AudioNode, notes: readonly number[], t: number, dur: number, gain: number, bright = 0.8): void {
  for (const m of notes) brass(c, out, m, t, dur, gain / Math.sqrt(notes.length), bright);
}

/** 단말기 신호음 (기지 분위기용, 아주 작게) */
export function blip(c: Ctx, out: AudioNode, m: number, t: number, gain: number): void {
  tone(c, out, { type: 'triangle', f: midiToHz(m), t, dur: 0.14, gain, attack: 0.004 });
}

/** 낮은 심장 박동 같은 맥박 (기지의 '낮은 펄스') */
/**
 * 시계 똑딱 (탈출 카운트다운, 결정 52): 나무토막 같은 짧은 공명 + 딸깍. semis 로 높낮이를 올린다
 * (같은 박자 위에서 마감이 가까울수록 높고 촘촘해진다).
 */
export function clockTick(c: Ctx, out: AudioNode, t: number, gain: number, semis = 0): void {
  const f = 1250 * Math.pow(2, semis / 12);
  tone(c, out, { type: 'triangle', f, f2: f * 0.94, t, dur: 0.05, gain, attack: 0.001 });
  tone(c, out, { type: 'sine', f: f * 2.4, t, dur: 0.025, gain: gain * 0.35, attack: 0.001 });
  noise(c, out, { t, dur: 0.012, gain: gain * 0.6, filter: 'bandpass', f: f * 1.6, q: 3 });
}

/** 상승음 (긴장 고조): 열리는 잡음 + 위로 미끄러지는 톱니. len 초 동안 커지다 끝에서 끊긴다 */
export function riser(c: Ctx, out: AudioNode, m: number, t: number, len: number, gain: number): void {
  const f = midiToHz(m);
  noise(c, out, { t, dur: len, gain: gain * 0.7, filter: 'bandpass', f: 400, f2: 5000, q: 1.2, attack: len * 0.92 });
  tone(c, out, { type: 'sawtooth', f, f2: f * 2, t, dur: len, gain: gain * 0.5, lp: 3000, attack: len * 0.9 });
  tone(c, out, { type: 'sawtooth', f: f * 1.5, f2: f * 3, t, dur: len, gain: gain * 0.3, lp: 3000, attack: len * 0.9, detune: 8 });
}

export function pulse(c: Ctx, out: AudioNode, t: number, gain: number): void {
  tone(c, out, { f: 58, f2: 44, t, dur: 0.32, gain, attack: 0.02 });
}

/** 공중전용 필터 톱니 아르페지오 음 */
export function arpNote(c: Ctx, out: AudioNode, m: number, t: number, len: number, gain: number): void {
  tone(c, out, { type: 'sawtooth', f: midiToHz(m), t, dur: len, gain, attack: 0.004, lp: 1800 });
}

/**
 * 잔향 노드: 감쇠하는 잡음으로 만든 공간 응답(2~3초). 반환 노드에 보내면 out 으로 잔향만 나간다.
 * 고역을 조금씩 줄여 어두운 홀 느낌을 낸다.
 */
export function reverb(c: Ctx, out: AudioNode, seconds = 2.6, wet = 0.3): AudioNode {
  const conv = c.createConvolver();
  const len = Math.max(1, Math.floor(c.sampleRate * seconds));
  const ir = c.createBuffer(2, len, c.sampleRate);
  // 잡음 버퍼를 같은 결로 재사용하지 않도록 채널마다 다른 위치에서 읽는다
  const src = noiseBuffer(c).getChannelData(0);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const k = i / len;
      const n = src[(i * 7 + ch * 4099) % src.length];
      // 뒤로 갈수록 고역을 더 깎는다 (한 극 저역 통과)
      const a = 0.35 + 0.6 * k;
      lp = lp * a + n * (1 - a);
      d[i] = lp * Math.pow(1 - k, 2.4);
    }
  }
  conv.buffer = ir;
  const g = c.createGain();
  g.gain.value = wet;
  conv.connect(g).connect(out);
  return conv;
}

/**
 * 단말기 음색 (결정 52): 기지·지휘소·격납고의 버튼·완료·진급·구조 소리를 한 계열로 묶는 목소리.
 * 부드러운 사각파 + 한 옥타브 위 삼각파 + 짧게 사라지는 맑은 배음(유리 같은 끝). 음은 D 단조 5음(D F G A C) 안에서 고른다.
 */
export function termTone(c: Ctx, out: AudioNode, m: number, t: number, dur: number, gain: number): void {
  const f = midiToHz(m);
  tone(c, out, { type: 'square', f, t, dur, gain: gain * 0.45, lp: 3800, attack: 0.002 });
  tone(c, out, { type: 'triangle', f: f * 2, t, dur: dur * 0.8, gain: gain * 0.35, attack: 0.002 });
  tone(c, out, { type: 'sine', f: f * 3, t, dur: Math.min(dur, 0.05), gain: gain * 0.25, attack: 0.001 });
}

/** 단말기 계열의 화음 끝 울림 (완료·진급·구조): 음들을 겹쳐 길게 */
export function termChord(c: Ctx, out: AudioNode, notes: readonly number[], t: number, dur: number, gain: number): void {
  for (const m of notes) {
    tone(c, out, { type: 'triangle', f: midiToHz(m), t, dur, gain: gain * 0.5, attack: 0.01 });
    tone(c, out, { type: 'sine', f: midiToHz(m) * 2, t, dur: dur * 0.6, gain: gain * 0.2, attack: 0.01 });
  }
}
