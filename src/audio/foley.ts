// 총기 조작음 부품 (결정 73): 장전 소리를 '잡음 한 번'이 아니라 실제 동작의 짜임으로 만든다.
// 원작 소리 파일을 쓰거나 옮기지 않았다. 동작 순서(멈치 → 빼기 → 끼우기 → 노리쇠)와 시점(content/reloadCues.ts)만 참고한다.
//
// 금속 딸깍 하나 = 아주 짧은 고역 잡음(맞닿는 순간) + 비조화 금속 공명 2~3개(짧게 울림) + 총몸의 낮은 '툭'.
// 미끄러짐 = 거칠게 떨리는 대역 잡음이 위·아래로 쓸린다 (탄창이 홈을 따라 미끄러짐, 노리쇠 스프링).
// 손에 든 물건의 가까운 소리라 잔향 대신 7·13ms 짧은 반사 두 개로 '손 안의 공간'을 준다.
// t 는 그 동작이 '걸리는' 순간이다. 단계 소리(장전 단계 이벤트마다 한 번)는 t = 0 이라 그보다 앞선 쓸림은 뺀다.
import { noise, tone } from './synth';

type Ctx = BaseAudioContext;

export interface ClickOpts {
  /** 금속 공명 바탕 주파수 (작은 부품일수록 높다) */
  f?: number;
  /** 총몸 '툭' 주파수 (0 이면 없음) */
  body?: number;
  /** 공명 길이 배율 (무거운 부품일수록 길다) */
  ring?: number;
  /** 맞닿는 순간의 밝기 (고역 잡음 차단 주파수) */
  edge?: number;
}

/** 금속 딸깍: 멈치·끼움·노리쇠 전진 등 모든 '걸리는' 순간의 바탕 */
export function metalClick(c: Ctx, out: AudioNode, t: number, gain: number, o: ClickOpts = {}): void {
  const f = o.f ?? 2400;
  const ring = o.ring ?? 1;
  // 맞닿음
  noise(c, out, { t, dur: 0.006, gain: gain * 0.6, filter: 'highpass', f: o.edge ?? 4500 });
  noise(c, out, { t, dur: 0.018, gain: gain * 0.5, filter: 'bandpass', f: f * 1.3, q: 1.5 });
  // 금속 공명 (비조화 배음, 위로 갈수록 짧게)
  for (const [ratio, amp, d] of [
    [1, 0.35, 0.05],
    [2.32, 0.22, 0.03],
    [3.91, 0.12, 0.02],
  ] as const) {
    tone(c, out, { f: f * ratio, t, dur: d * ring, gain: gain * amp, attack: 0.001 });
  }
  if (o.body !== 0) tone(c, out, { f: o.body ?? 210, f2: (o.body ?? 210) * 0.8, t, dur: 0.05 * ring, gain: gain * 0.45, attack: 0.001 });
}

/** 미끄러짐·쓸림: 거친 대역 잡음이 f0 → f1 로 쓸린다 */
export function slide(c: Ctx, out: AudioNode, t: number, dur: number, gain: number, f0: number, f1: number, rough = 90): void {
  noise(c, out, { t, dur, gain, filter: 'bandpass', f: f0, f2: f1, q: 2.2, attack: dur * 0.3, crackle: rough });
}

/** 탄창 안 탄이 흔들리는 짤랑 (작은 딸깍 몇 개) */
export function rattle(c: Ctx, out: AudioNode, t: number, gain: number, n = 3, f = 3600): void {
  for (let i = 0; i < n; i++) {
    const at = t + i * 0.017 + (i % 2) * 0.006;
    noise(c, out, { t: at, dur: 0.008, gain: gain * (1 - i * 0.2), filter: 'bandpass', f: f * (1 + (i % 3) * 0.13), q: 6 });
  }
}

/** 손 안의 공간: 원음을 7ms·13ms 뒤에 작게 두 번 (짧은 반사) */
export function handRoom(c: Ctx, out: AudioNode): AudioNode {
  const input = c.createGain();
  input.connect(out);
  for (const [delay, g] of [
    [0.007, 0.22],
    [0.013, 0.12],
  ] as const) {
    const d = c.createDelay(0.05);
    d.delayTime.value = delay;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3500;
    const gg = c.createGain();
    gg.gain.value = g;
    input.connect(d).connect(lp).connect(gg).connect(out);
  }
  return input;
}

/** 탄창 멈치 누름: 작고 높은 딸깍 */
export function magRelease(c: Ctx, out: AudioNode, t: number, gain: number): void {
  metalClick(c, out, t, gain * 0.55, { f: 3200, body: 0, ring: 0.6 });
}

/** 탄창 빠짐: 홈을 따라 미끄러져 나오고, 안의 탄이 짤랑 */
export function magOut(c: Ctx, out: AudioNode, t: number, gain: number, heavy = 1): void {
  slide(c, out, t, 0.11 * heavy, gain * 0.35, 1500, 700);
  rattle(c, out, t + 0.08 * heavy, gain * 0.3, 3, 3300);
  tone(c, out, { f: 420 / heavy, t: t + 0.02, dur: 0.06, gain: gain * 0.12 }); // 빈 탄창 몸통
}

/** 새 탄창 끼움: 짧게 밀려 들어가다 '딸깍' 걸리고 총몸이 '툭' */
export function magIn(c: Ctx, out: AudioNode, t: number, gain: number, heavy = 1): void {
  if (t >= 0.07 * heavy) slide(c, out, t - 0.07 * heavy, 0.07 * heavy, gain * 0.25, 900, 1700, 70);
  metalClick(c, out, t, gain, { f: 1700 / heavy, body: 190 / heavy, ring: heavy });
  rattle(c, out, t + 0.01, gain * 0.15, 2, 3800);
}

/** 노리쇠·장전 손잡이 당김: 스프링이 눌리며 쓸려 올라가고 끝에서 걸림 */
export function boltBack(c: Ctx, out: AudioNode, t: number, gain: number, len = 0.09): void {
  slide(c, out, t, len, gain * 0.4, 1800, 3200, 120);
  metalClick(c, out, t + len, gain * 0.6, { f: 2900, body: 0, ring: 0.7 });
}

/** 노리쇠 전진: 스프링이 탁 밀어 닫히는 묵직한 쇳소리 */
export function boltForward(c: Ctx, out: AudioNode, t: number, gain: number, heavy = 1): void {
  if (t >= 0.035) slide(c, out, t - 0.035, 0.035, gain * 0.3, 3000, 1600, 150);
  metalClick(c, out, t, gain * 1.1, { f: 2100 / heavy, body: 240 / heavy, ring: 1.3 * heavy, edge: 3800 });
}

/** 산탄 한 발 밀어 넣기 시작: 엄지로 탄피를 관 탄창에 밀어 넣는 쓸림 */
export function shellSlide(c: Ctx, out: AudioNode, t: number, gain: number, pitch = 1): void {
  noise(c, out, { t, dur: 0.012, gain: gain * 0.3, filter: 'bandpass', f: 2400 * pitch, q: 2 }); // 탄피가 입구에 닿음
  slide(c, out, t, 0.09, gain * 0.3, 1100 * pitch, 1600 * pitch, 60);
}

/** 산탄 한 발이 다 들어감: 탄피 밑동이 멈춤쇠에 걸리는 딸깍 */
export function shellSeat(c: Ctx, out: AudioNode, t: number, gain: number, pitch = 1): void {
  noise(c, out, { t, dur: 0.02, gain: gain * 0.55, filter: 'bandpass', f: 1300 * pitch, q: 2.5 }); // 탄피 밑동
  metalClick(c, out, t + 0.005, gain * 0.5, { f: 2600 * pitch, body: 330 * pitch, ring: 0.6 }); // 멈춤쇠
}

/** 기관총 덮개 열기·닫기 (닫기가 더 묵직하다) */
export function coverHinge(c: Ctx, out: AudioNode, t: number, gain: number, close: boolean): void {
  if (close) {
    metalClick(c, out, t, gain * 1.15, { f: 1200, body: 150, ring: 1.6, edge: 3500 });
    tone(c, out, { f: 95, t, dur: 0.12, gain: gain * 0.25 });
  } else {
    slide(c, out, t, 0.05, gain * 0.25, 900, 1500, 40); // 경첩 삐걱
    metalClick(c, out, t + 0.05, gain * 0.6, { f: 1500, body: 170, ring: 1.1 });
  }
}

/** 탄띠 고리가 차르르 걸리는 소리: 작은 금속 고리 딸깍이 촘촘히 */
export function beltLinks(c: Ctx, out: AudioNode, t: number, dur: number, gain: number): void {
  const n = Math.max(4, Math.round(dur / 0.07));
  for (let i = 0; i < n; i++) {
    const at = t + (i * dur) / n + (i % 3) * 0.008;
    const g = gain * (0.6 + 0.4 * ((i * 7) % 5) / 4);
    noise(c, out, { t: at, dur: 0.01, gain: g, filter: 'bandpass', f: 4200 + ((i * 13) % 7) * 180, q: 5 });
    tone(c, out, { f: 3100 + ((i * 5) % 4) * 240, t: at, dur: 0.025, gain: g * 0.25 });
  }
}
