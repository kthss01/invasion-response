// 규칙 개편(18 문서)의 새 소리: 분대 고유 스킬, 지휘 명령, 기갑, 감응, 병과의 새 순간 [잠정].
// 묶음마다 '목소리'를 하나씩 정해, 화면을 보지 않고도 무엇이 벌어졌는지 갈라 들리게 한다.
//  - 분대 스킬: 무전 신호 0.3초('삐빅 삐—')로 시작하고 몸통이 스킬마다 다르다
//  - 지휘 명령: 떨리는 호각 뒤에 명령마다 다른 금관 한두 음
//  - 기갑: 낮은 쿵과 두꺼운 철판 울림
//  - 감응: 살짝 어긋난 두 사인이 느리게 울렁이고 유리가 얹힌다. 외계인의 정신 공격(톱니·지직)과 반대편 음색이다
// 소리 요청에는 '늦게 내기'가 없으므로 늦게 나는 부분은 버퍼 안에 굽는다.
import { metalClick } from './foley';
import { vp } from './impact';
import { bigDrum, brass, midiToHz, snare } from './instruments';
import type { VoicePolicy } from './limiter';
import type { SoundDef } from './sounds';
import { noise, noiseBuffer, saturator, tone } from './synth';

type Ctx = BaseAudioContext;

/** 분대·지휘 신호: 겹치지 않고, 상한에 걸리지 않는다 */
const SIGNAL: VoicePolicy = { maxVoices: 1, minInterval: 0.5, priority: 3 };

/** 고른 크기로 버티다 뚝 끊기는 음 (무전 신호). tone 은 시작하자마자 잦아들어 '삐' 가 되지 않는다 */
function held(c: Ctx, out: AudioNode, o: { type?: OscillatorType; f: number; t: number; dur: number; gain: number }): void {
  const osc = c.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.value = o.f;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, o.t);
  g.gain.exponentialRampToValueAtTime(o.gain, o.t + 0.006);
  g.gain.setValueAtTime(o.gain, o.t + o.dur - 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur);
  osc.connect(g).connect(out);
  osc.start(o.t);
  osc.stop(o.t + o.dur + 0.02);
}

/** 무전기를 지난 소리: 가운데 대역만 남긴다 */
function radio(c: Ctx, out: AudioNode): AudioNode {
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 1500;
  f.Q.value = 0.9;
  f.connect(out);
  return f;
}

/** 포화 왜곡을 거친 출구 (폭발·충격의 거친 몸통) */
function drive(c: Ctx, out: AudioNode, amount: number): AudioNode {
  const sat = saturator(c, amount);
  sat.connect(out);
  return sat;
}

/** 두꺼운 철판: 착탄음의 금속(hit_armor)보다 낮고, 모루(instruments metal)보다 짧게 운다 */
function plate(c: Ctx, out: AudioNode, t: number, gain: number, f: number, ring: number): void {
  for (const [ratio, amp, d] of [
    [1, 1, 1],
    [2.39, 0.6, 0.7],
    [4.16, 0.35, 0.5],
    [7.2, 0.18, 0.3],
  ] as const) {
    tone(c, out, { t, f: f * ratio, dur: ring * d, gain: gain * amp, attack: 0.001 });
  }
  noise(c, out, { t, dur: 0.03, gain: gain * 1.2, filter: 'bandpass', f: 2600, q: 0.9 });
}

/** 감응의 음: beat Hz 어긋난 두 사인이 느리게 울렁인다. f2 가 있으면 함께 미끄러진다 */
function duo(c: Ctx, out: AudioNode, o: { f: number; f2?: number; t?: number; dur: number; gain: number; attack?: number; beat?: number }): void {
  const beat = o.beat ?? 5;
  tone(c, out, o);
  tone(c, out, { ...o, f: o.f + beat, f2: o.f2 === undefined ? undefined : o.f2 + beat });
}

/** 유리잔을 건드린 울림 (감응의 끝음) */
function glass(c: Ctx, out: AudioNode, t: number, f: number, dur: number, gain: number): void {
  tone(c, out, { t, f, dur, gain, attack: 0.002 });
  tone(c, out, { t, f: f * 2.41, dur: dur * 0.6, gain: gain * 0.35, attack: 0.002 });
  tone(c, out, { t, f: f * 4.2, dur: dur * 0.35, gain: gain * 0.12, attack: 0.002 });
}

// ─── 분대 고유 스킬 (18 문서 3절): 이 게임에서 가장 큰 스킬 ───

/** 분대 무전 신호 0.3초: 딸깍, '삐빅 삐—', 잡음 꼬리. 여섯 스킬이 모두 이것으로 시작한다 */
function squadCall(c: Ctx, out: AudioNode): void {
  const r = radio(c, out);
  noise(c, out, { dur: 0.025, gain: 0.3, filter: 'bandpass', f: 2200 });
  noise(c, r, { dur: 0.3, gain: 0.1, attack: 0.02 });
  for (const [m, t, dur] of [
    [84, 0.025, 0.05],
    [84, 0.095, 0.05],
    [91, 0.165, 0.13],
  ] as const) {
    held(c, r, { type: 'square', f: midiToHz(m), t, dur, gain: 0.26 });
  }
  noise(c, out, { t: 0.3, dur: 0.05, gain: 0.12, filter: 'bandpass', f: 2000 });
}

/** 분대 스킬: 몸통에 무전 신호를 얹는다. 덕킹은 신호 동안만 걸어 뒤따르는 포탄·지뢰·일제 사격이 눌리지 않게 한다 */
function squadSkill(dur: number, gain: number, body: (c: Ctx, out: AudioNode) => void): SoundDef {
  return {
    bus: 'sfx',
    dur,
    gain,
    policy: SIGNAL,
    alert: true,
    duck: 0.6,
    hold: 0.35,
    render: (c, out) => {
      body(c, out);
      squadCall(c, out);
    },
  };
}

const SQUAD_SOUNDS = {
  /** 포격 지원: 먼 포성 셋, 이어 떨어지는 포탄의 휘파람. 첫 포탄은 0.6초 뒤에 squad_shell 이 터진다 */
  squad_battery: squadSkill(1.1, 0.36, (c, out) => {
    for (const [t, g] of [
      [0.02, 1],
      [0.16, 0.85],
      [0.3, 0.7],
    ] as const) {
      tone(c, out, { t, f: 88, f2: 34, dur: 0.4, gain: 0.7 * g, attack: 0.008 });
      noise(c, out, { t, dur: 0.35, gain: 0.7 * g, filter: 'lowpass', f: 620, f2: 90, attack: 0.01 });
    }
    for (const [t, f] of [
      [0.24, 1900],
      [0.36, 1620],
      [0.48, 1380],
    ] as const) {
      tone(c, out, { t, f, f2: f * 0.36, dur: 0.5, gain: 0.2, attack: 0.12 });
    }
  }),
  /** 돌파: 땅을 치는 충격, 앞으로 달려 나가는 파동, 파동이 끝에 닿는 두 번째 쿵(그림은 0.3초에 끝까지 간다) */
  squad_breach: squadSkill(1.15, 0.3, (c, out) => {
    const sat = drive(c, out, 2.6);
    noise(c, sat, { dur: 0.22, gain: 0.8, filter: 'lowpass', f: 1500, f2: 120 });
    tone(c, out, { f: 104, f2: 30, dur: 0.4, gain: 0.8 });
    noise(c, out, { t: 0.03, dur: 0.34, gain: 1.5, filter: 'bandpass', f: 240, f2: 2400, q: 1, attack: 0.24 });
    noise(c, sat, { t: 0.32, dur: 0.4, gain: 0.7, filter: 'lowpass', f: 900, f2: 90 });
    tone(c, out, { t: 0.32, f: 84, f2: 25, dur: 0.6, gain: 0.9 });
    noise(c, out, { t: 0.36, dur: 0.7, gain: 0.35, filter: 'bandpass', f: 1900, f2: 700, crackle: 19 }); // 돌 부스러기
  }),
  /** 전술 폭풍: 갈래갈래 튀는 번개와 뒤따르는 우렛소리 */
  squad_storm: squadSkill(1.35, 0.32, (c, out) => {
    noise(c, out, { dur: 0.05, gain: 1, filter: 'highpass', f: 2600 });
    for (let i = 0; i < 6; i++) {
      const t = 0.01 + i * 0.05;
      noise(c, out, { t, dur: 0.13, gain: 1.3, filter: 'bandpass', f: 2600 + ((i * 7) % 5) * 700, q: 1.2, crackle: 58 + i * 17 });
      tone(c, out, { type: 'sawtooth', t, f: 3400 - ((i * 5) % 4) * 380, f2: 240, dur: 0.06, gain: 0.2 });
    }
    tone(c, out, { type: 'sawtooth', f: 100, dur: 0.42, gain: 0.25, lp: 1500 });
    tone(c, out, { f: 78, f2: 30, dur: 0.6, gain: 0.5 });
    noise(c, out, { t: 0.2, dur: 1.1, gain: 1.6, filter: 'lowpass', f: 520, f2: 70, attack: 0.18, loop: true });
  }),
  /** 공병: 지뢰가 땅에 박히는 철컥 일곱 번, 0.5초 뒤 켜지는 신호 두 음 */
  squad_sapper: squadSkill(0.95, 0.38, (c, out) => {
    tone(c, out, { f: 90, f2: 40, dur: 0.35, gain: 0.5 });
    for (let i = 0; i < 7; i++) {
      const t = 0.03 + i * 0.055;
      metalClick(c, out, t, 0.8, { f: 1300 + ((i * 5) % 4) * 190, body: 140, ring: 1.6 });
      noise(c, out, { t, dur: 0.06, gain: 0.5, filter: 'lowpass', f: 650 });
    }
    held(c, out, { type: 'triangle', f: midiToHz(79), t: 0.5, dur: 0.07, gain: 0.26 });
    held(c, out, { type: 'triangle', f: midiToHz(86), t: 0.6, dur: 0.14, gain: 0.26 });
  }),
  /** 급랭: 확 가라앉는 저음, 위로 훑는 찬 바람, 흩어지는 얼음 결정 */
  squad_frost: squadSkill(1.4, 0.27, (c, out) => {
    tone(c, out, { f: 130, f2: 46, dur: 0.45, gain: 0.5 });
    noise(c, out, { dur: 1.1, gain: 1.4, filter: 'bandpass', f: 1300, f2: 6000, q: 1, attack: 0.28, loop: true });
    for (let i = 0; i < 12; i++) tone(c, out, { t: 0.06 + i * 0.05, f: 2100 + ((i * 37) % 11) * 230, dur: 0.35, gain: 0.2, attack: 0.001 });
    tone(c, out, { type: 'triangle', f: 1047, f2: 988, dur: 1.35, gain: 0.3, attack: 0.02 });
    tone(c, out, { type: 'triangle', f: 1568, f2: 1480, t: 0.05, dur: 1.2, gain: 0.2, attack: 0.02 });
  }),
  /** 합동 사격: 함께 노리쇠를 당기고 작은북이 몰아친다. 첫 발(squad_volley)은 0.35초 뒤 */
  squad_drill: squadSkill(0.6, 0.35, (c, out) => {
    tone(c, out, { f: 98, f2: 48, dur: 0.3, gain: 0.45 });
    for (const t of [0, 0.03, 0.065]) metalClick(c, out, t, 0.9, { f: 1700, body: 190, ring: 1.3 });
    for (let i = 0; i < 9; i++) snare(c, out, 0.08 + i * 0.03, 0.12 + i * 0.06);
  }),
  /** 포격 지원의 포탄 한 발. 0.14초마다 6~9발이 떨어지므로 한 발은 짧게, 넷까지 겹친다 */
  squad_shell: {
    bus: 'sfx',
    dur: 0.55,
    gain: 0.36,
    policy: { maxVoices: 4, minInterval: 0.1, priority: 2 },
    variants: 3,
    jitter: { pitch: 0.05, gain: 0.1 },
    duck: 0.25,
    render: (c, out, v) => {
      const p = vp(v);
      const sat = drive(c, out, 2.8);
      noise(c, sat, { dur: 0.04, gain: 0.9, filter: 'lowpass', f: 4200 * p });
      noise(c, sat, { dur: 0.42, gain: 0.8, filter: 'lowpass', f: 1500 * p, f2: 100 });
      tone(c, out, { f: 98 * p, f2: 26, dur: 0.48, gain: 1 });
      noise(c, out, { t: 0.06, dur: 0.4, gain: 0.14, filter: 'highpass', f: 2400, crackle: 21 });
    },
  },
  /** 공병의 지뢰: 밟히는 딸깍 뒤에 짧고 단단하게 터진다 */
  squad_mine: {
    bus: 'sfx',
    dur: 0.42,
    gain: 0.36,
    policy: { maxVoices: 3, minInterval: 0.07, priority: 1 },
    variants: 3,
    jitter: { pitch: 0.05, gain: 0.1 },
    render: (c, out, v) => {
      const p = vp(v);
      const sat = drive(c, out, 2.4);
      metalClick(c, out, 0, 0.6, { f: 2600, body: 0 });
      noise(c, sat, { t: 0.02, dur: 0.18, gain: 0.8, filter: 'lowpass', f: 2600 * p, f2: 180 });
      tone(c, out, { t: 0.02, f: 165 * p, f2: 42, dur: 0.28, gain: 0.9 });
      noise(c, out, { t: 0.07, dur: 0.28, gain: 0.3, filter: 'bandpass', f: 900, f2: 400, crackle: 27 }); // 흙이 흩뿌려진다
    },
  },
  /** 합동 사격의 한 발: 대원 모두의 총소리(soldierFired)를 하나로 묶는 넓은 한 방 */
  squad_volley: {
    bus: 'sfx',
    dur: 0.5,
    gain: 0.4,
    policy: { maxVoices: 2, minInterval: 0.2, priority: 2 },
    duck: 0.2,
    render: (c, out) => {
      const sat = drive(c, out, 2.8);
      for (const [t, f] of [
        [0, 2400],
        [0.007, 1700],
        [0.015, 3000],
      ] as const) {
        noise(c, sat, { t, dur: 0.06, gain: 0.7, filter: 'bandpass', f, q: 0.7 });
      }
      noise(c, sat, { dur: 0.2, gain: 0.7, filter: 'lowpass', f: 1900, f2: 220 });
      tone(c, out, { f: 118, f2: 34, dur: 0.26, gain: 1 });
      snare(c, out, 0, 0.3);
      noise(c, out, { t: 0.03, dur: 0.44, gain: 0.3, filter: 'bandpass', f: 700, f2: 260, attack: 0.02 });
    },
  },
} satisfies Record<string, SoundDef>;

// ─── 지휘 명령과 지휘 승계 (18 문서 4절) ───

/** 호각: 가까운 두 고음이 안의 구슬에 초당 38번 떨린다 */
function whistle(c: Ctx, out: AudioNode, dur: number, gain: number): void {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, 0);
  g.gain.exponentialRampToValueAtTime(gain, 0.015);
  g.gain.setValueAtTime(gain, dur - 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, dur);
  g.connect(out);
  const flutter = c.createGain();
  flutter.gain.value = 0.65;
  flutter.connect(g);
  const lfo = c.createOscillator();
  lfo.type = 'triangle';
  lfo.frequency.value = 38;
  const depth = c.createGain();
  depth.gain.value = 0.35;
  lfo.connect(depth).connect(flutter.gain);
  const bend = c.createGain();
  bend.gain.value = 55;
  lfo.connect(bend);
  for (const [f, amp] of [
    [2180, 0.5],
    [2390, 0.4],
    [4450, 0.08],
  ] as const) {
    const osc = c.createOscillator();
    osc.frequency.setValueAtTime(f * 0.93, 0);
    osc.frequency.exponentialRampToValueAtTime(f, 0.03);
    bend.connect(osc.frequency);
    const a = c.createGain();
    a.gain.value = amp;
    osc.connect(a).connect(flutter);
    osc.start(0);
    osc.stop(dur + 0.02);
  }
  lfo.start(0);
  lfo.stop(dur + 0.02);
  noise(c, out, { dur, gain: gain * 0.25, filter: 'bandpass', f: 3200, q: 1.2, attack: 0.01 }); // 입김
}

/** 명령의 음이 시작하는 시각: 호각이 끝난 바로 뒤 */
const CALL = 0.2;

/** 지휘 명령: 짧은 호각 뒤에 명령마다 다른 한두 음. 작전 곡(다단조)의 음을 쓴다 */
function order(dur: number, notes: (c: Ctx, out: AudioNode) => void): SoundDef {
  return {
    bus: 'sfx',
    dur,
    gain: 0.4,
    policy: SIGNAL,
    alert: true,
    duck: 0.3,
    hold: 0.3,
    render: (c, out) => {
      whistle(c, out, 0.17, 0.3);
      notes(c, out);
    },
  };
}

const COMMAND_SOUNDS = {
  /** 돌격 앞으로: 위로 뛰는 두 음 + 작은북 */
  order_charge: order(0.95, (c, out) => {
    brass(c, out, 67, CALL, 0.09, 0.16, 0.9);
    brass(c, out, 72, CALL + 0.13, 0.32, 0.17, 0.95);
    for (const [t, g] of [
      [0, 0.22],
      [0.065, 0.14],
      [0.13, 0.3],
    ] as const) {
      snare(c, out, CALL + t, g);
    }
  }),
  /** 집중 사격: 같은 음을 짧게 두 번, 노리쇠가 함께 걸린다 */
  order_fire: order(0.75, (c, out) => {
    for (const t of [0, 0.13]) {
      brass(c, out, 72, CALL + t, 0.07, 0.24, 0.8);
      metalClick(c, out, CALL + t, 0.6, { f: 1900, body: 200, ring: 1.2 });
    }
  }),
  /** 표적 지시: 높은 한 음이 버티고 조준이 좁혀지는 틱 셋 */
  order_focus: order(0.9, (c, out) => {
    brass(c, out, 79, CALL, 0.4, 0.16, 0.75);
    for (const t of [0.02, 0.13, 0.2]) metalClick(c, out, CALL + t, 0.35, { f: 3600, body: 0, ring: 0.7 });
  }),
  /** 엄호 전진: 걸음을 맞추듯 같은 음 셋이 한 칸씩 오른다 [잠정] */
  order_advance: order(0.95, (c, out) => {
    for (const [t, n] of [
      [0, 65],
      [0.13, 67],
      [0.26, 70],
    ] as const) {
      brass(c, out, n, CALL + t, 0.1, 0.17, 0.8);
      snare(c, out, CALL + t, 0.16);
    }
  }),
  /** 화력 요청: 높은 음에서 떨어져 큰북으로 끝난다 [잠정] */
  order_barrage: order(1.1, (c, out) => {
    brass(c, out, 77, CALL, 0.09, 0.17, 0.9);
    brass(c, out, 65, CALL + 0.13, 0.36, 0.17, 0.6);
    bigDrum(c, out, CALL + 0.2, 0.32);
  }),
  /** 진지 구축: 낮은 두 음에 철판을 두 번 박는다 [잠정] */
  order_fortify: order(1.1, (c, out) => {
    brass(c, out, 60, CALL, 0.12, 0.16, 0.5);
    brass(c, out, 60, CALL + 0.2, 0.34, 0.16, 0.4);
    plate(c, out, CALL, 0.2, 210, 0.45);
    plate(c, out, CALL + 0.2, 0.26, 180, 0.55);
  }),
  /** 버텨라: 낮고 긴 한 음 + 큰북 */
  order_hold: order(1.1, (c, out) => {
    bigDrum(c, out, CALL, 0.32);
    brass(c, out, 55, CALL, 0.55, 0.13, 0.35);
    brass(c, out, 48, CALL, 0.55, 0.09, 0.3);
  }),
  /** 내 뒤로: 아래로 내려앉는 두 음 + 철판 */
  order_cover: order(1.05, (c, out) => {
    brass(c, out, 72, CALL, 0.1, 0.17, 0.7);
    brass(c, out, 67, CALL + 0.14, 0.34, 0.18, 0.55);
    plate(c, out, CALL + 0.14, 0.28, 170, 0.6);
  }),
  /** 정신 연결: 금관 대신 감응의 울렁이는 두 음이 함께 뜬다 */
  order_link: order(1.15, (c, out) => {
    duo(c, out, { f: midiToHz(75), t: CALL, dur: 0.85, gain: 0.32, attack: 0.08 });
    duo(c, out, { f: midiToHz(82), t: CALL + 0.09, dur: 0.75, gain: 0.27, attack: 0.08 });
    glass(c, out, CALL + 0.09, midiToHz(94), 0.5, 0.16);
  }),
  /** 버텨라가 쓰러질 공격을 막아 냄: 명령의 낮은 음이 짧게 되받아친다. 4초 동안 여러 번 올 수 있어 작고 드물게 */
  order_held: {
    bus: 'sfx',
    dur: 0.5,
    gain: 0.24,
    policy: { maxVoices: 1, minInterval: 0.35, priority: 2 },
    jitter: { pitch: 0.03, gain: 0.08 },
    render: (c, out) => {
      tone(c, out, { f: 92, f2: 44, dur: 0.22, gain: 0.7 });
      brass(c, out, 55, 0.02, 0.12, 0.3, 0.6);
    },
  },
  /** 지휘 공백: 무전이 지직거리다 끊기고 두 음이 내려간다. 앞머리는 같은 순간의 쓰러짐 소리에 내준다 */
  command_lost: {
    bus: 'sfx',
    dur: 1.25,
    gain: 0.5,
    policy: SIGNAL,
    alert: true,
    duck: 0.4,
    hold: 0.5,
    render: (c, out) => {
      const r = radio(c, out);
      for (const [t, dur] of [
        [0, 0.09],
        [0.13, 0.06],
        [0.23, 0.12],
      ] as const) {
        noise(c, r, { t, dur, gain: 0.8, crackle: 47 });
      }
      held(c, r, { type: 'square', f: midiToHz(67), t: 0.5, dur: 0.16, gain: 0.26 });
      held(c, r, { type: 'square', f: midiToHz(60), t: 0.7, dur: 0.42, gain: 0.3 });
      tone(c, out, { f: midiToHz(48), t: 0.7, dur: 0.5, gain: 0.35, attack: 0.02 });
    },
  },
  /** 대행이 지휘를 이어받음: 내려간 두 음을 같은 무전 음색으로 되짚어 올라간다. 호각이 없어 온전한 지휘가 아니다 */
  command_acting: {
    bus: 'sfx',
    dur: 0.65,
    gain: 0.4,
    policy: SIGNAL,
    alert: true,
    duck: 0.2,
    render: (c, out) => {
      const r = radio(c, out);
      noise(c, r, { dur: 0.05, gain: 0.5 });
      held(c, r, { type: 'square', f: midiToHz(60), t: 0.07, dur: 0.13, gain: 0.24 });
      held(c, r, { type: 'square', f: midiToHz(67), t: 0.23, dur: 0.3, gain: 0.26 });
    },
  },
  /** 분대장이 돌아옴: 짧은 호각과 밝은 금관이 두 음을 끝까지 올린다 */
  command_back: {
    bus: 'sfx',
    dur: 1,
    gain: 0.4,
    policy: SIGNAL,
    alert: true,
    duck: 0.3,
    hold: 0.4,
    render: (c, out) => {
      whistle(c, out, 0.09, 0.26);
      brass(c, out, 72, 0.13, 0.12, 0.15, 0.9);
      brass(c, out, 79, 0.29, 0.42, 0.15, 1);
    },
  },
} satisfies Record<string, SoundDef>;

// ─── 기갑병 (18 문서 5절) ───

/** 방사기 반복음 길이(초). 떨림이 이 안에서 정수 번 돌아 이음매가 맞는다 */
const FLAME_LOOP = 1.2;

/** 방사기가 뿜는 불길: 낮은 으르렁과 가운데 대역의 쉬익이 서로 다른 빠르기로 일렁인다 */
function flameBurn(c: Ctx, out: AudioNode): void {
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  src.loop = true;
  for (const [type, f, gain, cycles] of [
    ['lowpass', 420, 0.5, 10],
    ['bandpass', 1100, 0.3, 17],
  ] as const) {
    const band = c.createBiquadFilter();
    band.type = type;
    band.frequency.value = f;
    band.Q.value = 0.7;
    const g = c.createGain();
    g.gain.value = gain;
    const lfo = c.createOscillator();
    lfo.frequency.value = cycles / FLAME_LOOP;
    const depth = c.createGain();
    depth.gain.value = gain * 0.45;
    lfo.connect(depth).connect(g.gain);
    lfo.start(0);
    lfo.stop(FLAME_LOOP);
    src.connect(band).connect(g).connect(out);
  }
  src.start(0);
  src.stop(FLAME_LOOP);
}

const MECH_SOUNDS = {
  /** 걸음: 발판이 땅을 누르고 관절과 유압이 따라온다. 걷는 내내 나므로 아주 작게. 변형 0·1 = 두 발 */
  mech_step: {
    bus: 'sfx',
    dur: 0.2,
    gain: 0.105,
    policy: { maxVoices: 1, minInterval: 0.2, priority: 0 },
    variants: 2,
    jitter: { pitch: 0.04, gain: 0.15 },
    render: (c, out, v) => {
      const p = v ? 0.93 : 1;
      tone(c, out, { f: 118 * p, f2: 46, dur: 0.15, gain: 0.8 });
      noise(c, out, { dur: 0.05, gain: 0.8, filter: 'lowpass', f: 520 * p });
      plate(c, out, 0.012, 0.32, 235 * p, 0.1);
      noise(c, out, { t: 0.06, dur: 0.12, gain: 0.4, filter: 'bandpass', f: 1500 * p, f2: 800, q: 1.6, attack: 0.02 });
    },
  },
  /** 막아서기로 막음: 두꺼운 철판이 받아 낸다. 힘이 모일수록 재생 배율로 음이 오른다 */
  mech_block: {
    bus: 'sfx',
    dur: 0.3,
    gain: 0.2,
    policy: { maxVoices: 2, minInterval: 0.12, priority: 1 },
    jitter: { pitch: 0.015, gain: 0.1 },
    render: (c, out) => {
      tone(c, out, { f: 125, f2: 52, dur: 0.13, gain: 0.8 });
      plate(c, out, 0, 0.55, 310, 0.27);
    },
  },
  /** 내려치기: 치켜드는 유압(0.12초, 그림의 준비 동작) 뒤에 땅이 울린다 */
  mech_slam: {
    bus: 'sfx',
    dur: 1.2,
    gain: 0.3,
    policy: { maxVoices: 2, minInterval: 0.2, priority: 2 },
    duck: 0.4,
    render: (c, out) => {
      const sat = drive(c, out, 2.8);
      noise(c, out, { dur: 0.13, gain: 0.35, filter: 'bandpass', f: 800, f2: 2000, q: 1.5, attack: 0.1 });
      noise(c, sat, { t: 0.12, dur: 0.3, gain: 0.85, filter: 'lowpass', f: 1500, f2: 100 });
      tone(c, out, { t: 0.12, f: 84, f2: 25, dur: 0.7, gain: 1 });
      plate(c, out, 0.12, 0.35, 150, 0.8);
      noise(c, out, { t: 0.2, dur: 0.7, gain: 0.35, filter: 'bandpass', f: 1200, f2: 450, crackle: 21 });
    },
  },
  /** 돌격 주먹의 분사: 0.24초쯤 뒤 mech_punch 가 이어받는다 */
  mech_dash: {
    bus: 'sfx',
    dur: 0.45,
    gain: 0.42,
    policy: { maxVoices: 2, minInterval: 0.2, priority: 1 },
    render: (c, out) => {
      metalClick(c, out, 0, 0.5, { f: 1400, body: 160, ring: 1.4 });
      noise(c, out, { dur: 0.44, gain: 1.5, filter: 'bandpass', f: 320, f2: 2100, q: 0.8, attack: 0.16 });
      tone(c, out, { type: 'sawtooth', f: 82, f2: 165, dur: 0.42, gain: 0.35, lp: 700, attack: 0.14 });
    },
  },
  /** 돌격 주먹이 닿음: 내려치기보다 밝고 짧게, 철판이 앞에서 터진다 */
  mech_punch: {
    bus: 'sfx',
    dur: 0.85,
    gain: 0.25,
    policy: { maxVoices: 2, minInterval: 0.15, priority: 2 },
    duck: 0.3,
    render: (c, out) => {
      const sat = drive(c, out, 3);
      noise(c, sat, { dur: 0.05, gain: 0.9, filter: 'bandpass', f: 2200, q: 0.7 });
      noise(c, sat, { dur: 0.22, gain: 0.85, filter: 'lowpass', f: 2800, f2: 160 });
      tone(c, out, { f: 135, f2: 32, dur: 0.42, gain: 1 });
      plate(c, out, 0.004, 0.8, 245, 0.75);
    },
  },
  /** 방사기에 불이 붙음: 점화 딸깍 뒤 푸확. 이어지는 불길은 mech_flame */
  mech_flame_on: {
    bus: 'sfx',
    dur: 0.5,
    gain: 0.4,
    policy: { maxVoices: 2, minInterval: 0.2, priority: 1 },
    render: (c, out) => {
      metalClick(c, out, 0, 0.5, { f: 3000, body: 0, ring: 0.7 });
      noise(c, out, { t: 0.03, dur: 0.45, gain: 1.6, filter: 'bandpass', f: 260, f2: 1700, q: 0.6, attack: 0.1 });
      tone(c, out, { t: 0.03, f: 110, f2: 55, dur: 0.3, gain: 0.35, attack: 0.03 });
    },
  },
  /** 뿜는 동안 이어지는 불길 (반복음). 끊기면 바람 꼬리를 남긴다 */
  mech_flame: {
    bus: 'sfx',
    dur: FLAME_LOOP,
    gain: 0.26,
    loop: true,
    tail: 'mg_tail',
    policy: { maxVoices: 1, minInterval: 0, priority: 1 },
    render: (c, out) => flameBurn(c, out),
  },
  /** 유탄 발사 '퉁': 0.18초마다 셋. 변형 번호 = 몇 번째 발(점점 높아진다). 터지는 소리는 explosion */
  mech_grenade: {
    bus: 'sfx',
    dur: 0.3,
    gain: 0.4,
    policy: { maxVoices: 3, minInterval: 0.08, priority: 1 },
    variants: 3,
    render: (c, out, v) => {
      const f = [210, 236, 265][v];
      tone(c, out, { f, f2: 80, dur: 0.11, gain: 0.9 });
      noise(c, out, { dur: 0.07, gain: 0.5, filter: 'bandpass', f: 700, q: 1.2 });
      metalClick(c, out, 0.12, 0.35, { f: 1500 + v * 160, body: 170 }); // 탄통이 한 칸 돈다
    },
  },
  /** 수리 안개: 곱게 뿜는 쉬익 속에 수리 장치의 두 음 */
  mech_mist: {
    bus: 'sfx',
    dur: 1.8,
    gain: 0.27,
    policy: { maxVoices: 2, minInterval: 0.3, priority: 1 },
    render: (c, out) => {
      metalClick(c, out, 0, 0.4, { f: 1800, body: 170 });
      noise(c, out, { t: 0.03, dur: 1.7, gain: 0.45, filter: 'bandpass', f: 5200, f2: 2400, q: 0.8, attack: 0.15, loop: true });
      tone(c, out, { type: 'triangle', t: 0.2, f: midiToHz(72), dur: 0.7, gain: 0.16, attack: 0.05 });
      tone(c, out, { type: 'triangle', t: 0.42, f: midiToHz(79), dur: 0.9, gain: 0.16, attack: 0.05 });
    },
  },
  /** 기뢰 다섯을 부채꼴로 박음: 압축 공기가 하나씩 밀어 박는다 */
  mech_mines: {
    bus: 'sfx',
    dur: 0.7,
    gain: 0.28,
    policy: { maxVoices: 2, minInterval: 0.2, priority: 1 },
    render: (c, out) => {
      for (let i = 0; i < 5; i++) {
        const t = i * 0.085;
        noise(c, out, { t, dur: 0.06, gain: 1.2, filter: 'bandpass', f: 2400, f2: 900, q: 1.2 });
        tone(c, out, { t: t + 0.02, f: 118 + i * 6, f2: 55, dur: 0.09, gain: 0.8 });
        metalClick(c, out, t + 0.025, 0.45, { f: 1050 + i * 70, body: 0, ring: 1.5 });
      }
      tone(c, out, { type: 'square', t: 0.5, f: midiToHz(84), dur: 0.1, gain: 0.12, lp: 3000 });
    },
  },
  /** 기뢰가 앞으로 터짐: 한쪽으로 쏘아 내는 파편. 다섯이 이어 터질 수 있어 짧게 */
  mech_mine_blast: {
    bus: 'sfx',
    dur: 0.5,
    gain: 0.36,
    policy: { maxVoices: 3, minInterval: 0.06, priority: 1 },
    jitter: { pitch: 0.06, gain: 0.1 },
    render: (c, out) => {
      const sat = drive(c, out, 2.6);
      noise(c, sat, { dur: 0.16, gain: 0.9, filter: 'lowpass', f: 3600, f2: 260 });
      tone(c, out, { f: 150, f2: 40, dur: 0.24, gain: 0.9 });
      noise(c, out, { t: 0.02, dur: 0.4, gain: 0.7, filter: 'bandpass', f: 3400, f2: 1400, q: 1.4, crackle: 63 });
    },
  },
  /** 방전 전투복: 몸통에서 고리로 퍼지는 전기. 분대의 전술 폭풍보다 낮은 변압기 웅웅이 바탕이다 */
  mech_shock: {
    bus: 'sfx',
    dur: 0.75,
    gain: 0.3,
    policy: { maxVoices: 2, minInterval: 0.2, priority: 1 },
    render: (c, out) => {
      tone(c, out, { type: 'sawtooth', f: 60, dur: 0.7, gain: 0.3, lp: 900, attack: 0.01 });
      tone(c, out, { type: 'square', f: 120, dur: 0.6, gain: 0.25, lp: 1400, attack: 0.01 });
      noise(c, out, { dur: 0.7, gain: 1.8, filter: 'bandpass', f: 1400, f2: 4600, q: 1, crackle: 60, attack: 0.12 }); // 고리가 퍼지며 밝아진다
      noise(c, out, { dur: 0.04, gain: 0.8, filter: 'highpass', f: 3000 });
      plate(c, out, 0, 0.3, 190, 0.25);
    },
  },
} satisfies Record<string, SoundDef>;

// ─── 외계인의 정신 공격 (통제체, 03 3.6.4) ───
// 감응병과 헷갈리지 않게 각진 파형과 지직임을 쓴다 (연결선·보스 연결과 같은 재료). 목소리처럼 들리는 울림은 쓰지 않는다

/** 예고음의 박동이 울리는 때(초). 간격이 좁아지다 1.2초(balance.controller.aimTime)에 명중한다 */
const MIND_BEATS = [0, 0.36, 0.64, 0.85, 1.01, 1.12] as const;

const MIND_SOUNDS = {
  /** 노리는 중: 반음으로 부딪치는 낮은 두 줄이 차오르고, 그 위의 박동이 빨라진다. 끊기면 key 로 멈춘다 */
  mind_aim: {
    bus: 'sfx',
    dur: 1.2,
    gain: 0.46,
    policy: { maxVoices: 1, minInterval: 0.3, priority: 2 },
    render: (c, out) => {
      tone(c, out, { type: 'square', f: 147, f2: 294, dur: 1.18, gain: 0.16, attack: 0.7, lp: 1100 });
      tone(c, out, { type: 'square', f: 156, f2: 311, dur: 1.18, gain: 0.13, attack: 0.7, lp: 1100 });
      noise(c, out, { dur: 1.15, gain: 0.3, filter: 'bandpass', f: 900, f2: 2600, q: 3, crackle: 45, attack: 0.8 });
      MIND_BEATS.forEach((t, i) => {
        tone(c, out, { type: 'square', t, f: 392 + i * 52, f2: 370 + i * 52, dur: 0.1, gain: 0.26 + i * 0.03, attack: 0.004, lp: 2800 });
        tone(c, out, { t, f: 98, f2: 60, dur: 0.12, gain: 0.22 });
      });
    },
  },
  /** 맞음: 각진 음이 두 옥타브 넘게 꺾여 떨어지고 낮은 쿵 뒤에 지직임이 남는다 */
  mind_struck: {
    bus: 'sfx',
    dur: 0.6,
    gain: 0.46,
    policy: { maxVoices: 2, minInterval: 0.2, priority: 2 },
    render: (c, out) => {
      tone(c, out, { type: 'square', f: 988, f2: 147, dur: 0.34, gain: 0.35, attack: 0.003, lp: 2600 });
      tone(c, out, { type: 'square', f: 1047, f2: 156, dur: 0.34, gain: 0.25, attack: 0.003, lp: 2600 });
      tone(c, out, { f: 130, f2: 42, dur: 0.3, gain: 0.8 });
      noise(c, out, { t: 0.05, dur: 0.5, gain: 0.5, filter: 'bandpass', f: 2200, f2: 800, q: 2, crackle: 55 });
    },
  },
  /** 의지로 버팀: 같은 꺾임이 반에서 막히고 단단한 두 음이 올라선다 */
  mind_resisted: {
    bus: 'sfx',
    dur: 0.42,
    gain: 0.46,
    policy: { maxVoices: 2, minInterval: 0.2, priority: 2 },
    render: (c, out) => {
      tone(c, out, { type: 'square', f: 988, f2: 494, dur: 0.1, gain: 0.28, attack: 0.003, lp: 2400 });
      metalClick(c, out, 0.09, 0.4, { f: 1900, body: 300, ring: 1.2 });
      tone(c, out, { type: 'triangle', t: 0.1, f: 392, dur: 0.14, gain: 0.4, attack: 0.005 });
      tone(c, out, { type: 'triangle', t: 0.18, f: 587, dur: 0.22, gain: 0.45, attack: 0.005 });
    },
  },
  /** 예고를 끊어 냄: 차오르던 음이 툭 꺼지며 지직거린다. 분대가 얻은 것이므로 짧고 또렷하게 */
  mind_cancelled: {
    bus: 'sfx',
    dur: 0.34,
    gain: 0.44,
    policy: { maxVoices: 2, minInterval: 0.2, priority: 1 },
    render: (c, out) => {
      noise(c, out, { dur: 0.05, gain: 0.7, filter: 'bandpass', f: 2800, q: 1.5 });
      tone(c, out, { type: 'square', f: 440, f2: 82, dur: 0.26, gain: 0.4, attack: 0.003, lp: 1600 });
      noise(c, out, { t: 0.04, dur: 0.26, gain: 0.45, filter: 'bandpass', f: 1800, f2: 600, q: 2, crackle: 40 });
    },
  },
} satisfies Record<string, SoundDef>;

// ─── 감응병 (18 문서 6절) ───

/** 감응이 나가는 순간의 공통 머리: 유리 한 번과 짧게 부푸는 두 음 */
function psiCall(c: Ctx, out: AudioNode): void {
  glass(c, out, 0, midiToHz(96), 0.24, 0.2);
  duo(c, out, { f: midiToHz(67), dur: 0.24, gain: 0.2, attack: 0.12, beat: 7 });
}

function psi(dur: number, gain: number, body: (c: Ctx, out: AudioNode) => void): SoundDef {
  return {
    bus: 'sfx',
    dur,
    gain,
    policy: { maxVoices: 2, minInterval: 0.2, priority: 2 },
    render: (c, out) => {
      psiCall(c, out);
      body(c, out);
    },
  };
}

/** from 에서 미끄러져 와 at 초에 to 에 붙들리는 음 (지배) */
function settle(c: Ctx, out: AudioNode, from: number, to: number, at: number, dur: number, gain: number): void {
  const osc = c.createOscillator();
  osc.frequency.setValueAtTime(from, 0);
  osc.frequency.exponentialRampToValueAtTime(to, at);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, 0);
  g.gain.exponentialRampToValueAtTime(gain, at * 0.8);
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(0.0001, dur);
  osc.connect(g).connect(out);
  osc.start(0);
  osc.stop(dur + 0.02);
}

/** 유리 조각이 흩어짐 */
function shards(c: Ctx, out: AudioNode, t: number, n: number, gain: number): void {
  for (let i = 0; i < n; i++) glass(c, out, t + i * 0.045, 1500 + ((i * 5) % 7) * 270, 0.32, gain * (1 - i / (n * 1.6)));
}

const PSI_SOUNDS = {
  /** 정신 파열: 무리가 떠오르며 음이 두 옥타브 올라가 허공에서 떤다. 1초 뒤 psi_slam 이 내리꽂는다 */
  psi_rupture: psi(1.1, 0.36, (c, out) => {
    duo(c, out, { t: 0.05, f: 130.8, f2: 523, dur: 0.65, gain: 0.45, attack: 0.42, beat: 6 });
    duo(c, out, { t: 0.08, f: 196, f2: 784, dur: 0.62, gain: 0.35, attack: 0.4, beat: 8 });
    noise(c, out, { t: 0.05, dur: 0.6, gain: 0.6, filter: 'bandpass', f: 300, f2: 2600, q: 1.2, attack: 0.42 });
    duo(c, out, { t: 0.45, f: 523, dur: 0.62, gain: 0.22, attack: 0.2, beat: 12 });
  }),
  /** 떠 있던 무리가 한꺼번에 내리꽂힘 */
  psi_slam: {
    bus: 'sfx',
    dur: 0.95,
    gain: 0.3,
    policy: { maxVoices: 2, minInterval: 0.15, priority: 2 },
    duck: 0.3,
    render: (c, out) => {
      const sat = drive(c, out, 2.2);
      noise(c, sat, { dur: 0.22, gain: 0.8, filter: 'lowpass', f: 1300, f2: 110 });
      tone(c, out, { f: 92, f2: 28, dur: 0.55, gain: 1 });
      duo(c, out, { f: 1046, f2: 196, dur: 0.3, gain: 0.4, attack: 0.004 });
      shards(c, out, 0.03, 7, 0.24);
    },
  },
  /** 용기의 파동: 열린 5도가 차례로 부풀어 대원들을 감싼다. 가장 느리고 따뜻한 울렁임 */
  psi_courage: psi(1.35, 0.32, (c, out) => {
    [60, 67, 72, 79].forEach((m, i) => duo(c, out, { t: 0.06 + i * 0.08, f: midiToHz(m), dur: 1.2 - i * 0.08, gain: 0.3 - i * 0.04, attack: 0.25, beat: 3 }));
    glass(c, out, 0.5, midiToHz(91), 0.7, 0.14);
  }),
  /** 공포의 파동: 반음으로 부딪치는 두 줄이 가라앉고 숨이 빠져나간다 */
  psi_dread: psi(1.25, 0.32, (c, out) => {
    duo(c, out, { t: 0.04, f: 415, f2: 185, dur: 1.15, gain: 0.42, attack: 0.1, beat: 9 });
    duo(c, out, { t: 0.04, f: 440, f2: 196, dur: 1.15, gain: 0.36, attack: 0.1, beat: 13 });
    noise(c, out, { t: 0.05, dur: 1.1, gain: 0.9, filter: 'bandpass', f: 1000, f2: 280, q: 1.4, attack: 0.35, loop: true });
  }),
  /** 염동 방벽: 낮은 웅웅이 깔리고 유리 여섯 음이 돔을 쌓아 올린다 */
  psi_ward: psi(1.5, 0.29, (c, out) => {
    duo(c, out, { f: 131, dur: 1.4, gain: 0.45, attack: 0.3, beat: 4 });
    duo(c, out, { f: 196, dur: 1.3, gain: 0.32, attack: 0.3, beat: 4 });
    [72, 75, 79, 84, 87, 91].forEach((m, i) => glass(c, out, 0.08 + i * 0.07, midiToHz(m), 0.75, 0.26));
  }),
  /** 정신 지배: 흩어져 있던 세 음이 미끄러져 와 0.6초에 한 화음으로 잠긴다 */
  psi_dominate: psi(1.35, 0.3, (c, out) => {
    settle(c, out, 330, 261.6, 0.6, 1.3, 0.34);
    settle(c, out, 311, 392, 0.6, 1.3, 0.3);
    settle(c, out, 740, 523.3, 0.6, 1.3, 0.26);
    metalClick(c, out, 0.6, 0.35, { f: 2400, body: 260, ring: 1.6 }); // 잠기는 순간
    glass(c, out, 0.6, midiToHz(84), 0.7, 0.26);
  }),
  /** 염동 균열: 공간이 빨려 들며 음이 차오르다 0.55초에 터진다 (터지는 이벤트가 없어 여기에 함께 굽는다) */
  psi_rift: psi(1.6, 0.34, (c, out) => {
    duo(c, out, { f: 98, f2: 392, dur: 0.58, gain: 0.45, attack: 0.5, beat: 9 });
    noise(c, out, { dur: 0.58, gain: 0.8, filter: 'bandpass', f: 300, f2: 3400, q: 1, attack: 0.5 });
    const sat = drive(c, out, 2.6);
    noise(c, sat, { t: 0.55, dur: 0.32, gain: 0.85, filter: 'lowpass', f: 2200, f2: 110 });
    tone(c, out, { t: 0.55, f: 100, f2: 27, dur: 0.65, gain: 1 });
    shards(c, out, 0.58, 8, 0.24);
    duo(c, out, { t: 0.6, f: 262, dur: 0.9, gain: 0.2, attack: 0.1 });
  }),
  /** 강한 적이 버팀: 흐린 음이 꺾여 내려앉는 둔한 톡. 무리가 한꺼번에 버텨도 하나만 */
  psi_resist: {
    bus: 'sfx',
    dur: 0.35,
    gain: 0.36,
    policy: { maxVoices: 1, minInterval: 0.5, priority: 1 },
    render: (c, out) => {
      tone(c, out, { type: 'triangle', f: 659, f2: 466, dur: 0.24, gain: 0.45, attack: 0.004 });
      tone(c, out, { f: 230, f2: 120, dur: 0.1, gain: 0.6 });
      noise(c, out, { dur: 0.04, gain: 0.4, filter: 'bandpass', f: 800, q: 1.5 });
    },
  },
  /** 돔이 탄을 막음: 유리를 튕기는 짧은 '팅'. 잦아서 작게, 우선순위도 가장 낮다 */
  psi_block: {
    bus: 'sfx',
    dur: 0.2,
    gain: 0.21,
    policy: { maxVoices: 2, minInterval: 0.12, priority: 0 },
    jitter: { pitch: 0.05, gain: 0.12 },
    render: (c, out) => {
      glass(c, out, 0, 1568, 0.18, 0.4);
      noise(c, out, { dur: 0.02, gain: 0.3, filter: 'highpass', f: 3000 });
    },
  },
  /** 감응이 풀림: 붙들던 음이 스르르 놓인다. 지배가 풀리는 여러 기가 한꺼번에 와도 하나만 */
  psi_release: {
    bus: 'sfx',
    dur: 0.65,
    gain: 0.34,
    policy: { maxVoices: 1, minInterval: 0.5, priority: 1 },
    render: (c, out) => {
      duo(c, out, { f: 659, f2: 247, dur: 0.6, gain: 0.35, attack: 0.05 });
      glass(c, out, 0, midiToHz(88), 0.3, 0.12);
    },
  },
  /** 공포가 옆 무리로 번짐: 숨죽인 두 음이 반음 가까이 부딪치며 떨어진다. 0.25초마다 한 겹씩 퍼지므로 짧고 작게 */
  psi_spread: {
    bus: 'sfx',
    dur: 0.24,
    gain: 0.3,
    policy: { maxVoices: 2, minInterval: 0.15, priority: 0 },
    jitter: { pitch: 0.05, gain: 0.12 },
    render: (c, out) => {
      duo(c, out, { f: 415, f2: 262, dur: 0.22, gain: 0.34, attack: 0.03, beat: 11 });
      noise(c, out, { dur: 0.2, gain: 0.35, filter: 'bandpass', f: 1000, f2: 420, q: 1.6, attack: 0.04 });
    },
  },
  /** 돔의 경계나 용기의 파동이 무리를 밀어냄: 물러서게 하는 부드러운 '웅'. 유리는 얹지 않아 막는 소리(psi_block)와 갈린다 */
  psi_push: {
    bus: 'sfx',
    dur: 0.26,
    gain: 0.19,
    policy: { maxVoices: 1, minInterval: 0.25, priority: 0 },
    jitter: { pitch: 0.04, gain: 0.12 },
    render: (c, out) => {
      duo(c, out, { f: 196, f2: 294, dur: 0.24, gain: 0.5, attack: 0.02, beat: 6 });
      noise(c, out, { dur: 0.2, gain: 0.35, filter: 'bandpass', f: 500, f2: 1300, q: 1.2, attack: 0.05 });
    },
  },
  /** 돔이 버티지 못하고 깨짐: 낮은 웅웅이 꺾이고 유리가 쏟아진다. 때가 되어 걷히면 psi_release 가 난다 */
  psi_ward_break: {
    bus: 'sfx',
    dur: 0.85,
    gain: 0.3,
    policy: { maxVoices: 1, minInterval: 0.3, priority: 2 },
    render: (c, out) => {
      duo(c, out, { f: 262, f2: 98, dur: 0.5, gain: 0.5, attack: 0.004, beat: 9 });
      noise(c, out, { dur: 0.12, gain: 0.5, filter: 'bandpass', f: 1700, f2: 600, q: 0.8 });
      shards(c, out, 0.02, 10, 0.3);
    },
  },
} satisfies Record<string, SoundDef>;

// ─── 병과 스킬의 새 순간 (18 문서 1절) ───
// 능력이 나가는 소리(sounds.ts 의 ability_*)와 총소리 위에 얹히므로 모두 짧고, 장비가 내는 소리로만 만든다

const CLASS_SOUNDS = {
  /** 예비 로켓: 첫 발(rocket_launch) 뒤 발사관이 돌아가고 두 번째가 더 높고 짧게 나간다. 늦게 나는 부분을 버퍼 안에 굽는다 */
  class_rocket: {
    bus: 'sfx',
    dur: 0.5,
    gain: 0.4,
    policy: { maxVoices: 2, minInterval: 0.2, priority: 1 },
    render: (c, out) => {
      metalClick(c, out, 0.1, 0.5, { f: 1500, body: 170, ring: 1.2 });
      tone(c, out, { t: 0.16, f: 165, f2: 62, dur: 0.14, gain: 0.6 });
      noise(c, out, { t: 0.16, dur: 0.32, gain: 0.8, filter: 'bandpass', f: 620, f2: 2300, q: 1.4, attack: 0.03 });
    },
  },
  /** 탄막: 총열 받침이 풀리고 탄띠가 달리기 시작한다. 훑는 2초의 총소리는 기관총이 그대로 낸다 */
  class_sweep: {
    bus: 'sfx',
    dur: 0.55,
    gain: 0.36,
    policy: { maxVoices: 2, minInterval: 0.3, priority: 1 },
    render: (c, out) => {
      metalClick(c, out, 0, 0.8, { f: 1200, body: 150, ring: 1.4 });
      for (let i = 0; i < 6; i++) metalClick(c, out, 0.1 + i * (0.075 - i * 0.004), 0.22 + i * 0.05, { f: 2300 + (i % 2) * 260, body: 0, ring: 0.5 });
      noise(c, out, { t: 0.05, dur: 0.48, gain: 0.7, filter: 'bandpass', f: 380, f2: 1250, q: 1.3, attack: 0.3 });
    },
  },
  /** 경직탄이 맞은 자리 둘레까지 멈춤: 짧게 조여드는 둔한 톡. 저격 분대에서는 1분에 180번도 청하므로 작고 드물게 */
  class_stagger: {
    bus: 'sfx',
    dur: 0.2,
    gain: 0.24,
    policy: { maxVoices: 1, minInterval: 0.6, priority: 0 },
    jitter: { pitch: 0.04, gain: 0.1 },
    render: (c, out) => {
      tone(c, out, { f: 210, f2: 88, dur: 0.12, gain: 0.7 });
      tone(c, out, { type: 'triangle', t: 0.02, f: 980, f2: 730, dur: 0.15, gain: 0.22, attack: 0.004 });
      noise(c, out, { dur: 0.06, gain: 0.4, filter: 'bandpass', f: 1500, f2: 700, q: 1.4 });
    },
  },
  /** 의무병이 보호막을 걺: 주입기가 '칙' 하고 막이 켜진다. 변형 1 = 이중 방호(두 명이 함께 받아 두 번 켜진다) */
  class_ward: {
    bus: 'sfx',
    dur: 0.45,
    gain: 0.34,
    policy: { maxVoices: 2, minInterval: 0.2, priority: 1 },
    variants: 2,
    render: (c, out, v) => {
      noise(c, out, { dur: 0.09, gain: 0.45, filter: 'bandpass', f: 4600, f2: 2600, q: 1.8 });
      for (let i = 0; i <= v; i++) {
        const t = 0.06 + i * 0.12;
        tone(c, out, { type: 'triangle', t, f: midiToHz(76 + i * 5), dur: 0.24, gain: 0.34, attack: 0.012 });
        tone(c, out, { t, f: midiToHz(64 + i * 5), dur: 0.2, gain: 0.3, attack: 0.012 });
      }
    },
  },
} satisfies Record<string, SoundDef>;

export const SKILL_SOUNDS = {
  ...SQUAD_SOUNDS,
  ...COMMAND_SOUNDS,
  ...MECH_SOUNDS,
  ...MIND_SOUNDS,
  ...PSI_SOUNDS,
  ...CLASS_SOUNDS,
} satisfies Record<string, SoundDef>;
