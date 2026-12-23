// 지휘소 요격 연출 소리 (결정 88): 레이더 스캔 → 비행체 포착 → 요격기 발진 → 접근 → 조준 고정. 모두 합성음 [잠정].
// 순서대로 이어 울리므로 뒤로 갈수록 커지게 잡는다. 포착 뒤에는 기존 비행체 경보(alarm_ufo)가 이어진다.
import { termTone } from './instruments';
import { noise, noiseBuffer, saturator, tone } from './synth';

type Ctx = BaseAudioContext;
/** 음량 곡선의 한 점: [시각(초), 크기] */
type Point = readonly [number, number];

/** 점을 지수로 잇는 음량 곡선 (끝은 거의 0) */
function curve(p: AudioParam, points: readonly Point[]): void {
  points.forEach(([t, v], i) => {
    const x = Math.max(0.0001, v);
    if (i === 0) p.setValueAtTime(x, t);
    else p.exponentialRampToValueAtTime(x, t);
  });
}

/**
 * 길게 이어지는 제트 배기: 저역 통과 잡음의 밝기와 크기를 따로 움직인다.
 * synth 의 noise 는 1초짜리 잡음을 한 번만 틀어 긴 소리가 중간에 끊기므로 여기서는 되풀이해 튼다.
 */
function exhaust(c: Ctx, out: AudioNode, amp: readonly Point[], cutoff: readonly Point[]): void {
  const start = amp[0][0];
  const end = amp[amp.length - 1][0];
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  src.loop = true;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.7;
  curve(lp.frequency, cutoff);
  const g = c.createGain();
  curve(g.gain, amp);
  src.connect(lp).connect(g).connect(out);
  src.start(start);
  src.stop(end + 0.02);
}

/** 레이더 빔 한 바퀴: 아주 작은 '삐-'. 오래 되풀이되므로 모서리를 둥글게 하고 높은 배음을 뺀다 */
export function scanSweep(c: Ctx, out: AudioNode): void {
  tone(c, out, { f: 988, dur: 0.18, gain: 0.3, attack: 0.02 });
  tone(c, out, { type: 'triangle', f: 494, dur: 0.12, gain: 0.08, attack: 0.02, lp: 1500 });
}

/** 신호 포착: 짧은 두 번 삑 + 낮은 울림 */
export function contactBlip(c: Ctx, out: AudioNode): void {
  termTone(c, out, 88, 0, 0.07, 0.34);
  termTone(c, out, 88, 0.13, 0.09, 0.38);
  tone(c, out, { f: 104, f2: 82, t: 0.13, dur: 0.45, gain: 0.4, attack: 0.02 });
  tone(c, out, { type: 'triangle', f: 208, f2: 165, t: 0.13, dur: 0.36, gain: 0.12, attack: 0.02 });
}

/** 격납고 발진: 경고음 두 번 → 터빈 시동 → 이륙 굉음이 치솟았다 멀어짐 */
export function scrambleLaunch(c: Ctx, out: AudioNode): void {
  for (const t of [0, 0.19]) {
    tone(c, out, { type: 'square', f: 466, t, dur: 0.14, gain: 0.16, attack: 0.005, lp: 1800 });
    tone(c, out, { type: 'square', f: 622, t, dur: 0.14, gain: 0.1, attack: 0.005, lp: 1800 });
  }
  // 터빈: 낮은 회전음과 가는 휘파람이 함께 올라간다
  tone(c, out, { type: 'sawtooth', f: 55, f2: 170, t: 0.3, dur: 0.95, gain: 0.3, attack: 0.14, lp: 900 });
  tone(c, out, { f: 420, f2: 1900, t: 0.32, dur: 0.95, gain: 0.07, attack: 0.3 });
  // 점화 → 굉음
  const sat = saturator(c, 1.8);
  sat.connect(out);
  tone(c, sat, { f: 78, f2: 42, t: 0.8, dur: 0.5, gain: 0.5, attack: 0.01 });
  exhaust(c, sat, [[0.3, 0.05], [0.78, 0.16], [0.92, 0.55], [1.2, 0.4], [1.58, 0]], [[0.3, 300], [0.78, 700], [0.98, 2600], [1.58, 500]]);
}

/** 지구본 위 비행: 멀리서 낮게 깔리다 끝에 커진다 (정점 약 2.3초, 2.5초에 끝) */
export function interceptApproach(c: Ctx, out: AudioNode): void {
  exhaust(c, out, [[0, 0], [0.35, 0.16], [1.4, 0.24], [2.3, 0.9], [2.5, 0]], [[0, 180], [1.4, 380], [2.3, 1700], [2.5, 900]]);
  const hum = c.createGain();
  curve(hum.gain, [[0, 0], [0.35, 0.05], [1.4, 0.07], [2.3, 0.2], [2.5, 0]]);
  hum.connect(out);
  // 두 엔진이 살짝 어긋나 느리게 맥놀이한다
  for (const f of [92, 94.5]) {
    const osc = c.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, 0);
    osc.frequency.exponentialRampToValueAtTime(f * 1.25, 2.3);
    osc.connect(hum);
    osc.start(0);
    osc.stop(2.52);
  }
}

/** 조준 고정: 떨어진 두 음이 한 음으로 모여 '철컥' 걸리고 낮게 울린다 */
export function interceptEngage(c: Ctx, out: AudioNode): void {
  tone(c, out, { type: 'triangle', f: 440, f2: 587, dur: 0.24, gain: 0.2, attack: 0.02 });
  tone(c, out, { type: 'triangle', f: 880, f2: 587, dur: 0.24, gain: 0.16, attack: 0.02 });
  const t = 0.22;
  noise(c, out, { t, dur: 0.02, gain: 0.3, filter: 'bandpass', f: 2600, q: 2 });
  termTone(c, out, 74, t, 0.4, 0.34);
  tone(c, out, { f: 1175, t, dur: 0.34, gain: 0.07, attack: 0.004 });
  tone(c, out, { f: 98, f2: 58, t, dur: 0.55, gain: 0.6, attack: 0.004 });
}
