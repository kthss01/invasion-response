// 효과음·UI음 정의. 모두 코드 합성이며 OfflineAudioContext 로 한 번 구워 버퍼로 재생한다.
// 원작 효과음을 흉내 내지 않는다: 일반적인 합성 기법(잡음 폭발, 주파수 미끄러짐, 종소리 배음)만 쓴다.
// 수치(길이·음량·제한)는 모두 [잠정]이며 사람이 들어 보고 조정한다(작업 일지의 청취 확인 목록).
import { COVER_FIRE } from '../content/coverFire';
import { BELT_FEED, PUMP_TIME, RELOAD_CUES as CUE, type ReloadCueId } from '../content/reloadCues';
import { beltLinks, boltBack, boltForward, coverHinge, handRoom, magIn, magOut, magRelease, metalClick, shellSeat, shellSlide, slide } from './foley';
import type { VoicePolicy } from './limiter';
import { contactBlip, interceptApproach, interceptEngage, scanSweep, scrambleLaunch, signalLost } from './scramble';
import { SKILL_SOUNDS } from './skills';
import { bell, noise, noiseBuffer, saturator, tone } from './synth';
import { BLAST_DUR, GUN_SHAPE, blast, gunShot, hitSound, killBig, killElite, killSmall, vp, type BlastSize, type GunClass, type HitMaterial, type Tier } from './impact';
import { bigDrum, blip, brass, drone, midiToHz, pad, reverb, stab, termChord, termTone, timpani } from './instruments';

type Ctx = BaseAudioContext;

/** 효과음 버스. 짧은 테마(승리·패배·월간 보고)는 음악 버스로 나간다 */
export type SfxBus = 'sfx' | 'ui' | 'music';

export interface SoundDef {
  bus: SfxBus;
  /** 버퍼 길이(초) */
  dur: number;
  /** 재생 음량 배율 */
  gain: number;
  policy: VoicePolicy;
  /** 미리 구울 변형 수 (같은 소리 반복 시 귀 피로 감소) */
  variants?: number;
  /** true 면 반복 재생용 버퍼 (부스트 연소음 등, 엔진 sustain) */
  loop?: boolean;
  /** 반복음이 갱신 없이 끝날 때 남길 꼬리 소리 ID (없으면 꼬리 없음) */
  tail?: string;
  /** 되풀이할 때마다 흔드는 폭 (재생 배율 ±pitch, 음량 ±gain 비율) */
  jitter?: { readonly pitch: number; readonly gain: number };
  /** 울릴 때 음악을 잠깐 낮추는 깊이 0~1 (1 = 약 −6dB). 큰 폭발·무전·경보. 총소리에는 쓰지 않는다 */
  duck?: number;
  /**
   * 경보(결정 52 믹싱): 전투 효과음 묶음을 거치지 않고 효과음 음량으로 곧장 나가며,
   * 울리는 동안 전투 효과음(사격·착탄·폭발)과 음악을 잠깐 낮춰 많은 소리 속에서도 들리게 한다.
   */
  alert?: boolean;
  /** 덕킹을 붙드는 시간(초). 없으면 길이의 70%(경보)·50%(duck 만). 긴 신호가 뒤따르는 전투음까지 누르지 않게 줄일 때 쓴다 */
  hold?: number;
  /** v = 변형 번호. out 은 t=0 부터 그린다 */
  render: (c: Ctx, out: AudioNode, v: number) => void;
}

const REPEAT: VoicePolicy = { maxVoices: 4, minInterval: 0.035, priority: 0 };
const BUSY: VoicePolicy = { maxVoices: 3, minInterval: 0.05, priority: 0 };
const NORMAL: VoicePolicy = { maxVoices: 3, minInterval: 0.04, priority: 1 };
const IMPORTANT: VoicePolicy = { maxVoices: 2, minInterval: 0.1, priority: 2 };
const CRITICAL: VoicePolicy = { maxVoices: 3, minInterval: 0.05, priority: 3 };
const UI: VoicePolicy = { maxVoices: 4, minInterval: 0.02, priority: 2 };
/** 분대 전체에서 동시에 울리는 장전음 수 [잠정]. 6명이 함께 장전해도 이 이상 겹치지 않는다 */
export const RELOAD_GROUP_MAX = 3;
/** 전리품 줍기: 연속 줍기는 간격이 짧으므로 최소 간격을 작게 둔다 */
const LOOT: VoicePolicy = { maxVoices: 3, minInterval: 0.03, priority: 1 };
/** 장전: 대원마다 겹칠 수 있으나 분대 전체(최대 6명)를 넘지 않는다 */
const RELOAD: VoicePolicy = { maxVoices: 2, minInterval: 0.1, priority: 1, group: 'reload', groupMax: RELOAD_GROUP_MAX };
/** 산탄 한 발: 짧지만 분대 여럿이 동시에 넣으면 따닥거리므로 같은 묶음 안에서 센다 */
const SHELL: VoicePolicy = { maxVoices: 2, minInterval: 0.08, priority: 1, group: 'reload', groupMax: RELOAD_GROUP_MAX + 1 };

/** 변형 번호 → 음높이 배율 (±5% 안쪽) */
// vp(변형 → 음높이 배율)는 impact.ts 에서 가져온다

// ─── 무기 단계별 사격음 ───

// Tier 는 impact.ts

/** 화약: 날카로운 파열 + 몸통 잡음 + 저역 충격 */
function gunpowder(c: Ctx, out: AudioNode, t: number, k: { crack: number; body: number; thump: number; low: number; p: number }): void {
  const sat = saturator(c, 2.2);
  sat.connect(out);
  noise(c, sat, { t, dur: k.crack, gain: 0.9, filter: 'bandpass', f: 2600 * k.p, q: 0.7 });
  noise(c, sat, { t, dur: k.body, gain: 0.7, filter: 'lowpass', f: 2200 * k.p, f2: 300 });
  tone(c, out, { t, f: k.low * k.p, f2: 40, dur: k.thump, gain: 0.8 });
}

/**
 * 부스트 연소 반복 버퍼: 포락 없이 고른 크기로 굽는다.
 * 잡음은 1초 버퍼를 반복하므로 이음매가 거의 들리지 않고, 음은 dur 안에 정수 주기(50·75Hz × 1.2초)라 위상이 맞는다.
 */
function boostBurn(c: Ctx, out: AudioNode, dur: number): void {
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  src.loop = true;
  const low = c.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.value = 600;
  const lowG = c.createGain();
  lowG.gain.value = 0.3;
  const band = c.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1800;
  band.Q.value = 0.7;
  const bandG = c.createGain();
  bandG.gain.value = 0.08;
  src.connect(low).connect(lowG).connect(out);
  src.connect(band).connect(bandG).connect(out);
  src.start(0);
  src.stop(dur);
  for (const [type, f, gain] of [['sawtooth', 50, 0.05], ['sine', 75, 0.12]] as const) {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = f;
    const g = c.createGain();
    g.gain.value = gain;
    o.connect(g).connect(out);
    o.start(0);
    o.stop(dur);
  }
}

/** 같은 소리를 되풀이할 때 흔드는 폭: 높낮이 ±3%, 세기 ±12% (약 ±1dB) [잠정] */
const SHOT_JITTER = { pitch: 0.03, gain: 0.12 } as const;
const HIT_JITTER = { pitch: 0.05, gain: 0.15 } as const;

/** 사격음 (결정 52): 어택·몸통·저역·잔향 층 (impact.ts gunShot) */
function gun(cls: GunClass, tier: Tier, gain: number, policy: VoicePolicy, variants: number): SoundDef {
  return {
    bus: 'sfx',
    dur: GUN_SHAPE[cls].dur,
    gain,
    policy,
    variants,
    jitter: SHOT_JITTER,
    render: (c, out, v) => gunShot(c, out, cls, tier, v),
  };
}
const rifle = (tier: Tier): SoundDef => gun('rifle', tier, 0.3, REPEAT, 3);
const shotgun = (tier: Tier): SoundDef => gun('shotgun', tier, 0.38, BUSY, 2);
const sniper = (tier: Tier): SoundDef => gun('sniper', tier, 0.45, IMPORTANT, 2);
/**
 * 기관총 한 발 (결정 44 이후): 예열로 연사 간격이 0.4초 → 0.125초로 빨라지므로 사격 이벤트마다 한 발씩 낸다.
 * 소총보다 낮고 묵직하게, 잔향은 짧게(연사가 뭉개지지 않게).
 */
const mgShot = (tier: Tier): SoundDef => gun('mg', tier, 0.28, { maxVoices: 4, minInterval: 0.035, priority: 1 }, 3);

/** 기갑병의 기관포 (18 문서 5절). 0.12초마다 한 발이 이어지므로 셋까지만 겹친다 */
const mechCannon = (tier: Tier): SoundDef => gun('cannon', tier, 0.22, { maxVoices: 3, minInterval: 0.05, priority: 1 }, 3);

/** 착탄 (결정 52): 맞은 대상의 재질 */
function hitDef(m: HitMaterial, gain: number): SoundDef {
  return {
    bus: 'sfx',
    dur: m === 'shield' ? 0.16 : 0.13,
    gain,
    policy: { maxVoices: 4, minInterval: 0.03, priority: 0 },
    variants: 3,
    jitter: HIT_JITTER,
    render: (c, out, v) => hitSound(c, out, m, v),
  };
}

function blastDef(size: BlastSize, gain: number, priority: VoicePolicy['priority']): SoundDef {
  return {
    bus: 'sfx',
    dur: BLAST_DUR[size],
    gain,
    policy: { maxVoices: size === 'small' ? 3 : 2, minInterval: size === 'small' ? 0.05 : 0.08, priority },
    variants: 2,
    jitter: { pitch: 0.04, gain: 0.1 },
    duck: size === 'small' ? 0 : size === 'medium' ? 0.35 : 0.6,
    render: (c, out, v) => blast(c, out, size, v),
  };
}

/** 수송기 기관포 (결정 99): 발사 간격은 content/coverFire.ts 를 따르고, 반복 한 바퀴는 6발이다 */
const CANNON_RATE = 1 / COVER_FIRE.interval;
const CANNON_ROUNDS = 6;
const CANNON_LOOP = CANNON_ROUNDS / CANNON_RATE;
/** 기관포 한 발: 대원 총소리보다 낮고 두껍다. 다음 발 전에 끝난다 */
function cannonRound(c: Ctx, out: AudioNode, t: number, p: number): void {
  const sat = saturator(c, 2.4);
  sat.connect(out);
  noise(c, sat, { t, dur: 0.02, gain: 0.7, filter: 'bandpass', f: 1500 * p, q: 0.8 });
  noise(c, sat, { t, dur: 0.055, gain: 0.7, filter: 'lowpass', f: 1300 * p, f2: 220 });
  tone(c, out, { t, f: 105 * p, f2: 42, dur: 0.06, gain: 0.85, attack: 0.001 });
}

/** 사격 소리 ID 접두어별 무기 */
export const WEAPON_SOUND = {
  rifle: 'fire_rifle',
  shotgun: 'fire_shotgun',
  sniperRifle: 'fire_sniper',
  mg: 'fire_mg',
} as const;

// ─── 전체 정의 ───

// ─── 장전 단계 소리 (결정 73) ───
type CueStep = 'release' | 'out' | 'in' | 'rack' | 'ready';
const CUE_STEP_ORDER: readonly CueStep[] = ['release', 'out', 'in', 'rack', 'ready'];
/** 단계 하나를 그린다. t = 그 단계가 일어나는 시각 (단계 소리는 0, 통째 소리는 시간표 시각) */
type StepRender = (c: Ctx, o: AudioNode, t: number) => void;
const span = (k: ReloadCueId): number => CUE[k].ready - CUE[k].rack;

/** 탄창을 통째로 가는 총의 단계별 소리. 짜임은 foley.ts, 시점은 content/reloadCues.ts */
const CUE_STEPS: Readonly<Record<ReloadCueId, Readonly<Record<CueStep, StepRender>>>> = {
  mag: {
    release: (c, o, t) => magRelease(c, o, t, 0.5),
    out: (c, o, t) => magOut(c, o, t, 0.5),
    in: (c, o, t) => magIn(c, o, t, 0.75),
    rack: (c, o, t) => boltBack(c, o, t, 0.55, Math.min(0.08, span('mag') - 0.01)),
    ready: (c, o, t) => boltForward(c, o, t, 0.8),
  },
  // 저격총: 무거운 탄창 + 볼트 (손잡이 올림 → 뒤로 → 앞으로 → 내림 '철컥')
  sniper: {
    release: (c, o, t) => magRelease(c, o, t, 0.45),
    out: (c, o, t) => magOut(c, o, t, 0.5, 1.3),
    in: (c, o, t) => magIn(c, o, t, 0.8, 1.3),
    rack: (c, o, t) => {
      const d = span('sniper');
      metalClick(c, o, t, 0.45, { f: 2600, body: 0, ring: 0.7 });
      slide(c, o, t + 0.03, d * 0.3, 0.3, 1600, 2600, 110);
      slide(c, o, t + d * 0.45, d * 0.3, 0.3, 2600, 1500, 140);
      metalClick(c, o, t + d * 0.78, 0.5, { f: 2000, body: 200, ring: 1 });
    },
    ready: (c, o, t) => boltForward(c, o, t, 0.85, 1.25),
  },
  // 기관총: release = 덮개 열기, out = 헌 탄통, in = 덮개 닫기
  belt: {
    release: (c, o, t) => coverHinge(c, o, t, 0.6, false),
    out: (c, o, t) => magOut(c, o, t, 0.55, 1.6),
    in: (c, o, t) => coverHinge(c, o, t, 0.85, true),
    rack: (c, o, t) => boltBack(c, o, t, 0.6, Math.min(0.12, span('belt') - 0.02)),
    ready: (c, o, t) => boltForward(c, o, t, 0.85, 1.35),
  },
  // 전지: rack = 충전 시작, ready = 충전 끝
  cell: {
    release: (c, o, t) => metalClick(c, o, t, 0.4, { f: 3400, body: 0, ring: 0.5 }),
    out: (c, o, t) => {
      noise(c, o, { t, dur: 0.16, gain: 0.25, filter: 'bandpass', f: 3200, f2: 900, q: 1.3 }); // 압축 공기
      tone(c, o, { f: 900, f2: 300, t, dur: 0.16, gain: 0.07 });
    },
    in: (c, o, t) => {
      magIn(c, o, t, 0.6, 0.8);
      tone(c, o, { type: 'square', f: 1800, t: t + 0.03, dur: 0.03, gain: 0.05, lp: 4000 }); // 접점 신호
    },
    rack: (c, o, t) => {
      const d = span('cell');
      tone(c, o, { type: 'sawtooth', f: 220, f2: 1100, t, dur: d, gain: 0.06, attack: 0.05, lp: 2500 });
      tone(c, o, { f: 440, f2: 2200, t, dur: d, gain: 0.08, attack: 0.05 });
    },
    ready: (c, o, t) => {
      tone(c, o, { f: 1760, t, dur: 0.12, gain: 0.1 });
      tone(c, o, { f: 2637, t: t + 0.05, dur: 0.1, gain: 0.06 });
    },
  },
};
/** 기관총 탄띠 걸기 (feed 단계, BELT_FEED 구간 내내) */
const beltFeed: StepRender = (c, o, t) => beltLinks(c, o, t, BELT_FEED.to - BELT_FEED.from, 0.3);

/** 단계 소리 길이 (꼬리 포함). 노리쇠·충전은 다음 단계까지 이어진다 */
function cueStepDur(k: ReloadCueId, step: CueStep): number {
  if (step === 'rack') return k === 'sniper' || k === 'cell' ? span(k) + 0.1 : 0.25;
  return { release: 0.15, out: 0.3, in: 0.2, ready: 0.25 }[step];
}

/** 장전 단계 소리: 짧아서 대원 여럿이 함께 장전해도 묶음 안에서 금방 자리를 비운다 */
const STEP: VoicePolicy = { maxVoices: 3, minInterval: 0.05, priority: 1, group: 'reload', groupMax: RELOAD_GROUP_MAX + 1 };

function cueStep(k: ReloadCueId, step: CueStep, gain: number): SoundDef {
  return { bus: 'sfx', dur: cueStepDur(k, step), gain, policy: STEP, render: (c, out) => CUE_STEPS[k][step](c, handRoom(c, out), 0) };
}

/** 통째 장전음: 단계 소리를 시간표 시각에 이어 붙인다 */
function wholeCue(k: ReloadCueId, gain: number): SoundDef {
  return {
    bus: 'sfx',
    dur: CUE[k].dur,
    gain,
    policy: RELOAD,
    render: (c, out) => {
      const o = handRoom(c, out);
      for (const step of CUE_STEP_ORDER) CUE_STEPS[k][step](c, o, CUE[k][step]);
      if (k === 'belt') beltFeed(c, o, BELT_FEED.from);
    },
  };
}

export const SOUNDS = {
  // 사격 (무기 4종 × 단계 3)
  fire_rifle_conventional: rifle('conventional'),
  fire_rifle_laser: rifle('laser'),
  fire_rifle_pulse: rifle('pulse'),
  fire_shotgun_conventional: shotgun('conventional'),
  fire_shotgun_laser: shotgun('laser'),
  fire_shotgun_pulse: shotgun('pulse'),
  fire_sniper_conventional: sniper('conventional'),
  fire_sniper_laser: sniper('laser'),
  fire_sniper_pulse: sniper('pulse'),
  fire_mg_conventional: mgShot('conventional'),
  fire_mg_laser: mgShot('laser'),
  fire_mg_pulse: mgShot('pulse'),
  fire_cannon_conventional: mechCannon('conventional'),
  fire_cannon_laser: mechCannon('laser'),
  fire_cannon_pulse: mechCannon('pulse'),
  /** 이어지던 소리가 끊길 때 남는 바람 꼬리 (기갑병의 방사기) */
  mg_tail: {
    bus: 'sfx',
    dur: 0.4,
    gain: 0.3,
    policy: BUSY,
    render: (c, out) => noise(c, out, { dur: 0.35, gain: 0.25, filter: 'bandpass', f: 650, attack: 0.01 }),
  },
  rocket_launch: {
    bus: 'sfx',
    dur: 0.6,
    gain: 0.5,
    // 일제 포격은 0.25초마다 한 발이라 3발까지 겹친다
    policy: { maxVoices: 3, minInterval: 0.1, priority: 2 },
    render: (c, out) => {
      noise(c, out, { dur: 0.55, gain: 0.6, filter: 'bandpass', f: 350, f2: 1600, q: 1.5, attack: 0.03 });
      tone(c, out, { f: 120, f2: 45, dur: 0.18, gain: 0.7 });
    },
  },
  /** 폭발 크기 3단 (결정 52): 반경으로 고른다 (impact.ts blastSize) */
  explosion_small: blastDef('small', 0.45, 1),
  /** 뱀서 전환: 연쇄 폭발 (결정 79). 쉴 새 없이 터지므로 폭발음이 아니라 작은 '퍽'으로, 덕킹 없이 [잠정] */
  chain_pop: {
    bus: 'sfx',
    dur: 0.18,
    gain: 0.3,
    policy: { maxVoices: 2, minInterval: 0.1, priority: 0 },
    variants: 3,
    jitter: { pitch: 0.06, gain: 0.12 },
    render: (c, out, v) => {
      noise(c, out, { dur: 0.12, gain: 0.4, filter: 'lowpass', f: 1900 * vp(v), f2: 260 });
      tone(c, out, { f: 190 * vp(v), f2: 62, dur: 0.14, gain: 0.45 });
    },
  },
  // 광역 전술 (뱀서 전환, 결정 100) [잠정]: 자주 울리므로 짧고 작게, 동시에 두 개까지만
  /** 박격포·지향성 폭약·미끼·폭격이 터짐: 이어 터지는 소리보다 낮고 무겁다 */
  tactic_shell: {
    bus: 'sfx',
    dur: 0.34,
    gain: 0.36,
    policy: { maxVoices: 2, minInterval: 0.12, priority: 0 },
    variants: 3,
    jitter: { pitch: 0.06, gain: 0.12 },
    render: (c, out, v) => {
      noise(c, out, { dur: 0.26, gain: 0.45, filter: 'lowpass', f: 1200 * vp(v), f2: 140 });
      tone(c, out, { f: 120 * vp(v), f2: 38, dur: 0.28, gain: 0.6 });
    },
  },
  /** 박격포 지원: 짧은 무전 두 마디 뒤로 내려오는 휘파람 */
  tactic_call: {
    bus: 'sfx',
    dur: 0.75,
    gain: 0.26,
    policy: { maxVoices: 1, minInterval: 0.5, priority: 1 },
    render: (c, out) => {
      for (const t of [0, 0.09]) tone(c, out, { type: 'square', f: 880, t, dur: 0.05, gain: 0.12, lp: 2400 });
      tone(c, out, { f: 1500, f2: 420, t: 0.18, dur: 0.52, gain: 0.22, attack: 0.05 });
    },
  },
  /** 유도 미사일 발사: 짧은 분사 */
  tactic_launch: {
    bus: 'sfx',
    dur: 0.36,
    gain: 0.3,
    policy: { maxVoices: 1, minInterval: 0.4, priority: 1 },
    render: (c, out) => {
      noise(c, out, { dur: 0.3, gain: 0.4, filter: 'bandpass', f: 700, f2: 2600, q: 0.8 });
      tone(c, out, { f: 210, f2: 90, dur: 0.12, gain: 0.35 });
    },
  },
  /** 미끼 신호기: 땅에 꽂히는 소리 뒤로 높아지는 신호음 세 번 */
  tactic_well: {
    bus: 'sfx',
    dur: 0.7,
    gain: 0.3,
    policy: { maxVoices: 1, minInterval: 0.5, priority: 1 },
    render: (c, out) => {
      tone(c, out, { f: 160, f2: 60, dur: 0.1, gain: 0.5 });
      [660, 780, 920].forEach((f, i) => tone(c, out, { type: 'square', f, t: 0.14 + i * 0.16, dur: 0.09, gain: 0.13, lp: 2600 }));
    },
  },
  /** 기총 소사: 빠르게 이어지는 기관포와 지나가는 엔진 */
  tactic_arc: {
    bus: 'sfx',
    dur: 0.75,
    gain: 0.3,
    policy: { maxVoices: 1, minInterval: 0.3, priority: 1 },
    variants: 2,
    jitter: { pitch: 0.05, gain: 0.1 },
    render: (c, out, v) => {
      noise(c, out, { dur: 0.7, gain: 0.2, filter: 'bandpass', f: 900 * vp(v), f2: 260, q: 0.8, attack: 0.12 });
      for (let i = 0; i < 9; i++) noise(c, out, { t: 0.06 + i * 0.055, dur: 0.045, gain: 0.42, filter: 'lowpass', f: 1900 * vp(v), f2: 420 });
      tone(c, out, { type: 'sawtooth', f: 150 * vp(v), f2: 80, dur: 0.6, gain: 0.14, attack: 0.08, lp: 700 });
    },
  },
  /** 저격 지원: 멀리서 오는 한 발과 늦게 따라오는 메아리 */
  tactic_beam: {
    bus: 'sfx',
    dur: 0.5,
    gain: 0.34,
    policy: { maxVoices: 1, minInterval: 0.2, priority: 1 },
    render: (c, out) => {
      noise(c, out, { dur: 0.05, gain: 0.55, filter: 'highpass', f: 2400 });
      tone(c, out, { f: 190, f2: 50, dur: 0.16, gain: 0.5 });
      noise(c, out, { t: 0.1, dur: 0.38, gain: 0.16, filter: 'lowpass', f: 1300, f2: 260 });
    },
  },
  /** 소이탄이 떨어져 불이 붙음: 확 번지는 불길 */
  tactic_flame: {
    bus: 'sfx',
    dur: 0.7,
    gain: 0.24,
    policy: { maxVoices: 1, minInterval: 0.4, priority: 0 },
    jitter: { pitch: 0.08, gain: 0.1 },
    render: (c, out) => noise(c, out, { dur: 0.65, gain: 0.45, filter: 'lowpass', f: 1500, f2: 320, attack: 0.05 }),
  },
  /** 최루 연막: 통이 튀고 가스가 새는 소리 */
  tactic_smoke: {
    bus: 'sfx',
    dur: 0.8,
    gain: 0.2,
    policy: { maxVoices: 1, minInterval: 0.6, priority: 0 },
    render: (c, out) => {
      tone(c, out, { type: 'triangle', f: 1150, f2: 760, dur: 0.05, gain: 0.3 });
      noise(c, out, { t: 0.06, dur: 0.7, gain: 0.35, filter: 'bandpass', f: 3000, f2: 1500, q: 0.7, attack: 0.08 });
    },
  },
  // 맵에서 줍는 물건 (19 문서 5.2절) [잠정]
  /** 군용 물건이 부서짐: 판자가 쪼개지는 소리 */
  supply_break: {
    bus: 'sfx',
    dur: 0.22,
    gain: 0.34,
    policy: { maxVoices: 2, minInterval: 0.1, priority: 1 },
    jitter: { pitch: 0.08, gain: 0.1 },
    render: (c, out) => {
      for (const t of [0, 0.05, 0.09]) noise(c, out, { t, dur: 0.07, gain: 0.4, filter: 'bandpass', f: 1300 - t * 6000, q: 1.4 });
      tone(c, out, { f: 170, f2: 80, dur: 0.12, gain: 0.4 });
    },
  },
  /** 물건을 주움: 걸쇠가 풀리고 올라가는 두 음 */
  supply_pick: {
    bus: 'sfx',
    dur: 0.42,
    gain: 0.36,
    policy: { maxVoices: 1, minInterval: 0.1, priority: 2 },
    render: (c, out) => {
      noise(c, out, { dur: 0.04, gain: 0.4, filter: 'highpass', f: 2600 });
      tone(c, out, { type: 'triangle', f: 587, t: 0.04, dur: 0.14, gain: 0.32 });
      tone(c, out, { type: 'triangle', f: 880, t: 0.15, dur: 0.24, gain: 0.32 });
    },
  },
  /** 회수 신호기: 온 맵의 조각이 빨려 오는 동안 올라가는 소리 */
  supply_rush: {
    bus: 'sfx',
    dur: 1.1,
    gain: 0.36,
    policy: { maxVoices: 1, minInterval: 0.5, priority: 2 },
    render: (c, out) => {
      noise(c, out, { dur: 1, gain: 0.26, filter: 'bandpass', f: 380, f2: 3000, q: 1.1, attack: 0.25 });
      tone(c, out, { type: 'triangle', f: 262, f2: 1046, dur: 0.95, gain: 0.24, attack: 0.12 });
      tone(c, out, { type: 'triangle', f: 1568, t: 0.86, dur: 0.22, gain: 0.16 });
    },
  },
  /** 폭격 요청: 무전 한마디 뒤로 폭격기가 낮게 지나간다 */
  supply_strike: {
    bus: 'sfx',
    dur: 1.9,
    gain: 0.4,
    policy: { maxVoices: 1, minInterval: 1, priority: 2 },
    render: (c, out) => {
      for (const t of [0, 0.1]) tone(c, out, { type: 'square', f: 760, t, dur: 0.06, gain: 0.12, lp: 2200 });
      tone(c, out, { type: 'sawtooth', f: 88, f2: 62, t: 0.15, dur: 1.65, gain: 0.34, attack: 0.5, lp: 420 });
      noise(c, out, { t: 0.15, dur: 1.65, gain: 0.3, filter: 'lowpass', f: 900, f2: 240, attack: 0.5 });
    },
  },
  /** 보급 상자를 떨어뜨리겠다는 무전 */
  supply_call: {
    bus: 'sfx',
    dur: 0.6,
    gain: 0.28,
    policy: { maxVoices: 1, minInterval: 1, priority: 2 },
    render: (c, out) => {
      [740, 740, 988].forEach((f, i) => tone(c, out, { type: 'square', f, t: i * 0.12, dur: i === 2 ? 0.2 : 0.07, gain: 0.13, lp: 2600 }));
      noise(c, out, { dur: 0.5, gain: 0.06, filter: 'bandpass', f: 1800, q: 1 });
    },
  },
  /** 보급 상자가 땅에 닿음 */
  supply_land: {
    bus: 'sfx',
    dur: 0.35,
    gain: 0.4,
    policy: { maxVoices: 1, minInterval: 0.2, priority: 1 },
    render: (c, out) => {
      tone(c, out, { f: 130, f2: 42, dur: 0.24, gain: 0.6 });
      noise(c, out, { dur: 0.3, gain: 0.3, filter: 'lowpass', f: 900, f2: 200 });
    },
  },
  /** 보급 상자가 열림: 걸쇠 두 번 뒤로 활짝 열리는 화음 */
  supply_open: {
    bus: 'sfx',
    dur: 1.2,
    gain: 0.44,
    policy: CRITICAL,
    render: (c, out) => {
      for (const t of [0, 0.08]) noise(c, out, { t, dur: 0.05, gain: 0.4, filter: 'bandpass', f: 1900, q: 2 });
      [392, 523, 659, 784].forEach((f, i) => tone(c, out, { type: 'triangle', f, t: 0.16 + i * 0.07, dur: 0.85 - i * 0.07, gain: 0.2, attack: 0.01 }));
      tone(c, out, { f: 1568, t: 0.42, dur: 0.6, gain: 0.07 });
    },
  },
  /** 지원 화기가 진화함: 두 음이 겹쳐 하나로 모이는 화음 */
  tactic_combo: {
    bus: 'sfx',
    dur: 1,
    gain: 0.44,
    policy: CRITICAL,
    render: (c, out) => {
      tone(c, out, { type: 'triangle', f: 330, f2: 523, dur: 0.24, gain: 0.25 });
      tone(c, out, { type: 'triangle', f: 988, f2: 784, dur: 0.24, gain: 0.2 });
      for (const f of [262, 523, 784, 1046]) tone(c, out, { type: 'triangle', f, t: 0.22, dur: 0.7, gain: 0.17, attack: 0.01 });
      tone(c, out, { f: 2093, t: 0.26, dur: 0.5, gain: 0.05 });
    },
  },
  explosion: blastDef('medium', 0.55, 2),
  explosion_large: blastDef('large', 0.65, 2),

  // 피격·처치
  /** 착탄: 기본(살). 재질별은 hit_* (결정 52) */
  hit: hitDef('flesh', 0.32),
  hit_armor: hitDef('armor', 0.3),
  hit_mech: hitDef('mech', 0.3),
  hit_shield: hitDef('shield', 0.28),
  enemy_death: {
    bus: 'sfx',
    dur: 0.28,
    gain: 0.4,
    policy: { maxVoices: 4, minInterval: 0.04, priority: 0 },
    variants: 3,
    jitter: HIT_JITTER,
    render: (c, out, v) => killSmall(c, out, v),
  },
  enemy_death_big: {
    bus: 'sfx',
    dur: 0.6,
    gain: 0.55,
    policy: NORMAL,
    variants: 2,
    jitter: SHOT_JITTER,
    render: (c, out, v) => killBig(c, out, v),
  },
  /** 정예 처치 (결정 52): 대형 처치 + 금속 울림 + 낮은 폭음 */
  enemy_death_elite: {
    bus: 'sfx',
    dur: 0.9,
    gain: 0.62,
    policy: IMPORTANT,
    variants: 2,
    duck: 0.25,
    render: (c, out, v) => killElite(c, out, v),
  },
  boss_death: {
    bus: 'sfx',
    dur: 2.4,
    gain: 0.85,
    policy: CRITICAL,
    render: (c, out) => {
      const sat = saturator(c, 3);
      sat.connect(out);
      noise(c, sat, { dur: 1.8, gain: 1, filter: 'lowpass', f: 1800, f2: 80 });
      tone(c, out, { type: 'sawtooth', f: 180, f2: 30, dur: 2.2, gain: 0.45, lp: 700, attack: 0.05 });
      tone(c, out, { f: 70, f2: 22, dur: 1.4, gain: 1 });
      noise(c, out, { t: 0.4, dur: 0.9, gain: 0.5, filter: 'lowpass', f: 900, f2: 100 }); // 2차 폭발
    },
  },
  shield_break: {
    bus: 'sfx',
    dur: 0.45,
    gain: 0.5,
    policy: IMPORTANT,
    render: (c, out) => {
      noise(c, out, { dur: 0.22, gain: 0.5, filter: 'highpass', f: 4200 });
      tone(c, out, { f: 2500, dur: 0.35, gain: 0.2 });
      tone(c, out, { f: 3700, dur: 0.3, gain: 0.15 });
      tone(c, out, { type: 'square', f: 600, f2: 120, dur: 0.2, gain: 0.15, lp: 2000 });
    },
  },

  // 적 행동
  enemy_aim: {
    bus: 'sfx',
    dur: 0.4,
    gain: 0.3,
    policy: { maxVoices: 2, minInterval: 0.12, priority: 1 },
    render: (c, out) => {
      tone(c, out, { f: 620, f2: 1500, dur: 0.36, gain: 0.25, attack: 0.08 });
      tone(c, out, { type: 'square', f: 310, f2: 750, dur: 0.36, gain: 0.08, attack: 0.08, lp: 1800 });
    },
  },
  enemy_shot: {
    bus: 'sfx',
    dur: 0.2,
    gain: 0.35,
    policy: { maxVoices: 3, minInterval: 0.06, priority: 1 },
    variants: 2,
    render: (c, out, v) => {
      const p = vp(v);
      tone(c, out, { type: 'square', f: 950 * p, f2: 210, dur: 0.16, gain: 0.25, lp: 2200 });
      tone(c, out, { f: 1600 * p, f2: 320, dur: 0.1, gain: 0.2 });
    },
  },
  boss_spawn: {
    bus: 'sfx',
    alert: true,
    dur: 2.6,
    gain: 0.9,
    policy: CRITICAL,
    render: (c, out) => {
      // 반음 부딪히는 낮은 경적 + 먼 굉음
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(180, 0);
      lp.frequency.linearRampToValueAtTime(1000, 0.9);
      lp.frequency.linearRampToValueAtTime(260, 2.4);
      lp.connect(out);
      tone(c, lp, { type: 'sawtooth', f: 55, dur: 2.4, gain: 0.5, attack: 0.4 });
      tone(c, lp, { type: 'sawtooth', f: 58.3, dur: 2.4, gain: 0.45, attack: 0.4 });
      tone(c, lp, { type: 'sawtooth', f: 82.4, dur: 2.2, gain: 0.3, attack: 0.6 });
      tone(c, out, { f: 40, dur: 2.0, gain: 0.6, attack: 0.3 });
      noise(c, out, { dur: 1.6, gain: 0.3, filter: 'lowpass', f: 400, f2: 80, attack: 0.2 });
    },
  },
  boss_telegraph: {
    bus: 'sfx',
    alert: true,
    dur: 0.9,
    gain: 0.9,
    policy: IMPORTANT,
    render: (c, out) => {
      for (let i = 0; i < 2; i++) tone(c, out, { type: 'square', f: 420, f2: 950, t: i * 0.4, dur: 0.34, gain: 0.25, lp: 2600, attack: 0.03 });
    },
  },
  boss_dash: {
    bus: 'sfx',
    dur: 0.6,
    gain: 0.55,
    policy: IMPORTANT,
    render: (c, out) => {
      noise(c, out, { dur: 0.55, gain: 0.6, filter: 'bandpass', f: 300, f2: 2200, q: 1.2, attack: 0.05 });
      tone(c, out, { type: 'sawtooth', f: 75, f2: 55, dur: 0.5, gain: 0.35, lp: 500 });
    },
  },
  elite_spawn: {
    bus: 'sfx',
    alert: true,
    dur: 0.8,
    gain: 0.85,
    policy: IMPORTANT,
    render: (c, out) => {
      for (let i = 0; i < 3; i++) {
        tone(c, out, { f: 520, t: i * 0.24, dur: 0.11, gain: 0.25 });
        tone(c, out, { f: 740, t: i * 0.24 + 0.12, dur: 0.11, gain: 0.25 });
      }
    },
  },
  elite_suppressed: {
    bus: 'sfx',
    dur: 0.6,
    gain: 0.5,
    policy: IMPORTANT,
    render: (c, out) => {
      tone(c, out, { type: 'sawtooth', f: 900, f2: 90, dur: 0.55, gain: 0.3, lp: 1800 });
      noise(c, out, { dur: 0.4, gain: 0.25, filter: 'bandpass', f: 2600, crackle: 30 });
    },
  },
  elite_summon: {
    bus: 'sfx',
    dur: 0.6,
    gain: 0.45,
    policy: IMPORTANT,
    render: (c, out) => {
      tone(c, out, { type: 'sawtooth', f: 110, f2: 880, dur: 0.5, gain: 0.3, lp: 1500, attack: 0.05 });
      noise(c, out, { dur: 0.5, gain: 0.25, filter: 'bandpass', f: 300, f2: 3000, q: 4, attack: 0.05 });
    },
  },

  // 분대
  soldier_hurt: {
    bus: 'sfx',
    dur: 0.2,
    gain: 0.5,
    policy: { maxVoices: 2, minInterval: 0.08, priority: 1 },
    variants: 3,
    render: (c, out, v) => {
      const p = vp(v);
      tone(c, out, { f: 150 * p, f2: 60, dur: 0.12, gain: 0.7 });
      noise(c, out, { dur: 0.08, gain: 0.35, filter: 'lowpass', f: 900 });
      tone(c, out, { type: 'sawtooth', f: 190 * p, f2: 120, dur: 0.13, gain: 0.15, lp: 700 });
    },
  },
  soldier_downed: {
    bus: 'sfx',
    alert: true,
    dur: 0.75,
    gain: 0.75,
    policy: CRITICAL,
    render: (c, out) => {
      tone(c, out, { f: 105, f2: 38, dur: 0.3, gain: 0.8 });
      noise(c, out, { dur: 0.2, gain: 0.35, filter: 'lowpass', f: 700 });
      tone(c, out, { type: 'square', f: 880, t: 0.18, dur: 0.14, gain: 0.2, lp: 2600 });
      tone(c, out, { type: 'square', f: 660, t: 0.36, dur: 0.22, gain: 0.2, lp: 2600 });
    },
  },
  /** 출혈 경고 박동 (남은 시간이 충분할 때) */
  bleed_tick: {
    bus: 'sfx',
    dur: 0.3,
    gain: 0.4,
    policy: { maxVoices: 2, minInterval: 0.15, priority: 2 },
    render: (c, out) => {
      tone(c, out, { f: 70, dur: 0.09, gain: 0.7 });
      tone(c, out, { f: 62, t: 0.14, dur: 0.11, gain: 0.55 });
      tone(c, out, { f: 1000, dur: 0.06, gain: 0.1 });
    },
  },
  /** 출혈 경고 박동 (위급: 남은 시간이 짧을 때) */
  bleed_tick_urgent: {
    bus: 'sfx',
    dur: 0.25,
    gain: 0.5,
    policy: { maxVoices: 2, minInterval: 0.1, priority: 3 },
    render: (c, out) => {
      tone(c, out, { f: 75, dur: 0.08, gain: 0.8 });
      tone(c, out, { f: 66, t: 0.1, dur: 0.09, gain: 0.6 });
      tone(c, out, { type: 'square', f: 1400, dur: 0.07, gain: 0.12, lp: 3000 });
    },
  },
  carry: {
    bus: 'sfx',
    dur: 0.35,
    gain: 0.5,
    policy: IMPORTANT,
    render: (c, out) => {
      noise(c, out, { dur: 0.16, gain: 0.3, filter: 'bandpass', f: 1300, attack: 0.03 }); // 옷 스치는 소리
      noise(c, out, { t: 0.13, dur: 0.02, gain: 0.35, filter: 'highpass', f: 2500 }); // 장비 고리
      tone(c, out, { type: 'sawtooth', f: 160, f2: 130, t: 0.05, dur: 0.18, gain: 0.12, lp: 600 });
      tone(c, out, { f: 520, t: 0.18, dur: 0.12, gain: 0.12 });
      tone(c, out, { f: 780, t: 0.24, dur: 0.1, gain: 0.1 });
    },
  },
  drop: {
    bus: 'sfx',
    dur: 0.35,
    gain: 0.5,
    policy: IMPORTANT,
    render: (c, out) => {
      tone(c, out, { f: 120, f2: 45, dur: 0.22, gain: 0.7 });
      noise(c, out, { dur: 0.15, gain: 0.3, filter: 'bandpass', f: 1000 });
      tone(c, out, { f: 780, t: 0.1, dur: 0.1, gain: 0.1 });
      tone(c, out, { f: 520, t: 0.18, dur: 0.12, gain: 0.1 });
    },
  },
  stabilized: {
    bus: 'sfx',
    dur: 0.5,
    gain: 0.4,
    policy: IMPORTANT,
    render: (c, out) => {
      tone(c, out, { f: 1046, dur: 0.16, gain: 0.25 });
      tone(c, out, { f: 1318, t: 0.14, dur: 0.3, gain: 0.25 });
    },
  },
  squad_heal: {
    bus: 'sfx',
    dur: 0.7,
    gain: 0.35,
    policy: IMPORTANT,
    render: (c, out) => {
      [523, 659, 784, 1046].forEach((f, i) => tone(c, out, { f, t: i * 0.06, dur: 0.45, gain: 0.14, attack: 0.02 }));
      noise(c, out, { dur: 0.5, gain: 0.06, filter: 'highpass', f: 7000, attack: 0.1 });
    },
  },
  kia: {
    bus: 'sfx',
    alert: true,
    dur: 2.2,
    gain: 0.6,
    policy: CRITICAL,
    render: (c, out) => {
      tone(c, out, { f: 1000, dur: 0.08, gain: 0.12 });
      tone(c, out, { f: 1000, t: 0.25, dur: 0.08, gain: 0.12 });
      tone(c, out, { f: 1000, t: 0.5, dur: 1.4, gain: 0.1, attack: 0.005 }); // 평탄선
      tone(c, out, { f: 110, t: 0.4, dur: 1.7, gain: 0.25, attack: 0.3 });
      tone(c, out, { f: 130.8, t: 0.4, dur: 1.7, gain: 0.2, attack: 0.3 });
    },
  },

  // 능력 발동 (결정 31, 07). 사격·회복·폭발 소리는 기존 이벤트가 내므로 여기서는 '능력이 켜졌다'는 덧소리만 낸다
  /** 정밀 사수: 강화 한 발에 얹는 유리 같은 고음 + 낮은 울림 */
  ability_focus: {
    bus: 'sfx',
    dur: 0.4,
    gain: 0.3,
    policy: { maxVoices: 2, minInterval: 0.2, priority: 1 },
    render: (c, out) => {
      tone(c, out, { f: 2637, dur: 0.3, gain: 0.12, attack: 0.002 });
      tone(c, out, { f: 3951, t: 0.01, dur: 0.18, gain: 0.05 });
      tone(c, out, { f: 90, f2: 45, dur: 0.25, gain: 0.3, attack: 0.003 });
    },
  },
  /** 근접 경계: 몸을 돌려 쏘는 짧은 휙 소리 */
  ability_snap: {
    bus: 'sfx',
    dur: 0.2,
    gain: 0.28,
    policy: { maxVoices: 2, minInterval: 0.15, priority: 1 },
    render: (c, out) => {
      noise(c, out, { dur: 0.14, gain: 0.3, filter: 'bandpass', f: 3200, f2: 800, q: 2, attack: 0.02 });
      tone(c, out, { type: 'square', f: 1800, t: 0.005, dur: 0.02, gain: 0.05, lp: 4000 });
    },
  },
  /** 연쇄 저격: 짧은 금속 튕김. 연쇄가 이어지면 음이 오른다 */
  ability_chain: {
    bus: 'sfx',
    dur: 0.2,
    gain: 0.22,
    variants: 3,
    policy: { maxVoices: 2, minInterval: 0.07, priority: 1 },
    render: (c, out, v) => {
      tone(c, out, { type: 'triangle', f: 1760 * vp(v), f2: 2350 * vp(v), dur: 0.14, gain: 0.18 });
      noise(c, out, { dur: 0.03, gain: 0.12, filter: 'highpass', f: 5000 });
    },
  },
  /** 표적 지정: 조준 고정 두 음 */
  ability_mark: {
    bus: 'sfx',
    dur: 0.5,
    gain: 0.32,
    policy: IMPORTANT,
    render: (c, out) => {
      tone(c, out, { type: 'square', f: 1568, dur: 0.07, gain: 0.14, lp: 4000 });
      tone(c, out, { type: 'square', f: 2093, t: 0.1, dur: 0.07, gain: 0.14, lp: 4000 });
      tone(c, out, { f: 2093, t: 0.17, dur: 0.3, gain: 0.16 });
    },
  },
  /** 돌입·선봉: 짧게 힘이 차오르는 소리 (선봉은 재생 배율로 음을 올린다) */
  ability_surge: {
    bus: 'sfx',
    dur: 0.6,
    gain: 0.36,
    policy: { maxVoices: 2, minInterval: 0.3, priority: 1 },
    render: (c, out) => {
      tone(c, out, { type: 'sawtooth', f: 110, f2: 330, dur: 0.5, gain: 0.14, lp: 1400, attack: 0.25 });
      tone(c, out, { f: 220, f2: 660, dur: 0.5, gain: 0.12, attack: 0.25 });
      noise(c, out, { dur: 0.45, gain: 0.08, filter: 'highpass', f: 2000, f2: 6000, attack: 0.3 });
    },
  },
  /** 버티기: 심장 두 번 + 금속 울림. 작전당 1회라 크게 */
  ability_hold: {
    bus: 'sfx',
    dur: 1.4,
    gain: 0.55,
    policy: CRITICAL,
    render: (c, out) => {
      tone(c, out, { f: 70, f2: 45, dur: 0.18, gain: 0.45, attack: 0.005 });
      tone(c, out, { f: 70, f2: 45, t: 0.28, dur: 0.22, gain: 0.4, attack: 0.005 });
      bell(c, out, 392, 0.05, 1.2, 0.12);
      tone(c, out, { f: 196, t: 0.3, dur: 1.0, gain: 0.12, attack: 0.15 });
      tone(c, out, { f: 293.66, t: 0.3, dur: 1.0, gain: 0.08, attack: 0.15 });
    },
  },
  /** 일제 포격: 발사대 고정음 + 조준 경보 상승. 로켓 6발 발사음은 각 soldierFired(rocket) 가 낸다 (740c130) */
  ability_barrage: {
    bus: 'sfx',
    dur: 0.7,
    gain: 0.5,
    policy: IMPORTANT,
    render: (c, out) => {
      noise(c, out, { dur: 0.08, gain: 0.4, filter: 'lowpass', f: 900 });
      tone(c, out, { type: 'square', f: 140, dur: 0.06, gain: 0.1, lp: 800 });
      noise(c, out, { t: 0.12, dur: 0.06, gain: 0.3, filter: 'bandpass', f: 1200, q: 2 });
      tone(c, out, { type: 'sawtooth', f: 330, f2: 880, t: 0.15, dur: 0.45, gain: 0.1, lp: 2500, attack: 0.05 });
      tone(c, out, { type: 'square', f: 880, t: 0.55, dur: 0.1, gain: 0.06, lp: 3000 });
    },
  },
  // ─── 결정 54 병과 능력 (8f52c3b) ───
  /** 반격 충격: 맞는 순간 몸에서 터지는 충격파 (쿵 + 바깥으로 퍼지는 바람) */
  ability_counter: {
    bus: 'sfx',
    dur: 0.55,
    gain: 0.45,
    jitter: { pitch: 0.04, gain: 0.1 },
    policy: { maxVoices: 2, minInterval: 0.3, priority: 2 },
    render: (c, out) => {
      tone(c, out, { f: 120, f2: 40, dur: 0.25, gain: 0.5, attack: 0.003 });
      noise(c, out, { dur: 0.35, gain: 0.3, filter: 'bandpass', f: 400, f2: 2200, q: 1, attack: 0.01 });
      tone(c, out, { type: 'square', f: 220, f2: 110, dur: 0.12, gain: 0.06, lp: 1200 });
    },
  },
  /** 질주 (재빠른 몸놀림·치고 빠지기): 짧은 발 구름 + 몸이 빠지는 휙. 처치마다 올 수 있어 작고 드물게 */
  ability_dash: {
    bus: 'sfx',
    dur: 0.3,
    gain: 0.26,
    jitter: { pitch: 0.05, gain: 0.12 },
    policy: { maxVoices: 1, minInterval: 0.9, priority: 1 },
    render: (c, out) => {
      noise(c, out, { dur: 0.04, gain: 0.25, filter: 'lowpass', f: 600 });
      noise(c, out, { t: 0.03, dur: 0.22, gain: 0.18, filter: 'bandpass', f: 900, f2: 3200, q: 1.4, attack: 0.06 });
    },
  },
  /** 투지: 근접 처치마다 오는 작은 회복 — 심장 한 번 + 가는 상승음. 가장 자주 오므로 가장 작게 */
  ability_grit: {
    bus: 'sfx',
    dur: 0.3,
    gain: 0.18,
    jitter: { pitch: 0.03, gain: 0.1 },
    policy: { maxVoices: 1, minInterval: 1.2, priority: 0 },
    render: (c, out) => {
      tone(c, out, { f: 75, f2: 50, dur: 0.12, gain: 0.35, attack: 0.004 });
      tone(c, out, { type: 'triangle', f: 660, f2: 990, t: 0.05, dur: 0.2, gain: 0.07, attack: 0.03 });
    },
  },
  /** 광란 돌격: 돌입이 늘어날 때 — 거칠게 끓어오르는 톱니 상승 (돌입 ability_surge 보다 낮고 더럽게) */
  ability_frenzy: {
    bus: 'sfx',
    dur: 0.5,
    gain: 0.32,
    jitter: { pitch: 0.03, gain: 0.1 },
    policy: { maxVoices: 1, minInterval: 0.6, priority: 1 },
    render: (c, out) => {
      tone(c, out, { type: 'sawtooth', f: 82, f2: 165, dur: 0.4, gain: 0.16, lp: 1100, attack: 0.08 });
      tone(c, out, { type: 'sawtooth', f: 83.5, f2: 168, dur: 0.4, gain: 0.12, lp: 1100, attack: 0.08 });
      noise(c, out, { dur: 0.35, gain: 0.1, filter: 'bandpass', f: 700, q: 2, attack: 0.1, crackle: 40 });
    },
  },
  /** 가속 사격 최대: 모터가 꼭대기에 닿는 울림 + 걸쇠 철컥 */
  ability_spinup: {
    bus: 'sfx',
    dur: 0.5,
    gain: 0.3,
    policy: { maxVoices: 1, minInterval: 1, priority: 1 },
    render: (c, out) => {
      tone(c, out, { type: 'sawtooth', f: 300, f2: 620, dur: 0.28, gain: 0.08, lp: 2500, attack: 0.05 });
      tone(c, out, { type: 'square', f: 620, t: 0.26, dur: 0.18, gain: 0.05, lp: 3000 });
      noise(c, out, { t: 0.26, dur: 0.03, gain: 0.3, filter: 'bandpass', f: 2600, q: 3 });
    },
  },
  /** 급소 사격 한 발 처치: 둔탁한 타격 + 금속 종 한 번 (치명타 소리보다 낮고 짧게 끊긴다) */
  ability_execute: {
    bus: 'sfx',
    dur: 0.7,
    gain: 0.4,
    jitter: { pitch: 0.03, gain: 0.08 },
    policy: { maxVoices: 2, minInterval: 0.25, priority: 2 },
    render: (c, out) => {
      tone(c, out, { f: 95, f2: 45, dur: 0.15, gain: 0.45, attack: 0.002 });
      noise(c, out, { dur: 0.05, gain: 0.3, filter: 'lowpass', f: 1800 });
      bell(c, out, 587.33, 0.04, 0.55, 0.08);
      tone(c, out, { f: 293.66, t: 0.04, dur: 0.45, gain: 0.05, attack: 0.01 });
    },
  },
  /** 매핑에 없는 능력: 부드러운 알림 */
  ability_generic: {
    bus: 'sfx',
    dur: 0.4,
    gain: 0.28,
    policy: { maxVoices: 2, minInterval: 0.2, priority: 1 },
    render: (c, out) => {
      tone(c, out, { type: 'triangle', f: 880, dur: 0.15, gain: 0.14 });
      tone(c, out, { type: 'triangle', f: 1318.5, t: 0.1, dur: 0.25, gain: 0.12 });
    },
  },
  /** 쓰러진 대원이 일어남 (재기·생명선): 올라가는 화음 */
  revive: {
    bus: 'sfx',
    dur: 1.1,
    gain: 0.5,
    policy: CRITICAL,
    render: (c, out) => {
      [392, 523.25, 659.25, 783.99].forEach((f, i) => tone(c, out, { f, t: i * 0.07, dur: 0.6, gain: 0.12, attack: 0.02 }));
      tone(c, out, { f: 200, f2: 600, dur: 0.45, gain: 0.12, attack: 0.2 });
      bell(c, out, 1046.5, 0.32, 0.7, 0.08);
    },
  },
  /** 연막: 통 터지는 소리 + 연기 쉬익 */
  smoke_pop: {
    bus: 'sfx',
    dur: 1.6,
    gain: 0.45,
    policy: IMPORTANT,
    render: (c, out) => {
      tone(c, out, { f: 180, f2: 60, dur: 0.08, gain: 0.35, attack: 0.002 });
      noise(c, out, { dur: 0.05, gain: 0.3, filter: 'bandpass', f: 1500, q: 1 });
      noise(c, out, { t: 0.05, dur: 1.45, gain: 0.2, filter: 'bandpass', f: 4000, f2: 1500, q: 0.7, attack: 0.12 });
    },
  },

  // 수송기 탈출 (결정 33, e57a766)
  /** 수송기 출발: 멀리서 다가오는 엔진 소리 */
  dropship_inbound: {
    bus: 'sfx',
    alert: true,
    dur: 2.6,
    gain: 0.6,
    policy: IMPORTANT,
    render: (c, out) => {
      noise(c, out, { dur: 2.5, gain: 0.45, filter: 'bandpass', f: 180, f2: 500, q: 1.2, attack: 1.6 });
      tone(c, out, { type: 'sawtooth', f: 55, f2: 75, dur: 2.5, gain: 0.16, lp: 400, attack: 1.6 });
    },
  },
  /** 착륙: 엔진이 내려앉고 착지 충격, 램프가 유압으로 열린다 */
  dropship_land: {
    bus: 'sfx',
    alert: true,
    dur: 2.4,
    gain: 0.7,
    policy: CRITICAL,
    render: (c, out) => {
      noise(c, out, { dur: 1.0, gain: 0.35, filter: 'bandpass', f: 900, f2: 250, q: 1.2, attack: 0.1 });
      tone(c, out, { type: 'sawtooth', f: 120, f2: 55, dur: 1.0, gain: 0.14, lp: 600, attack: 0.1 });
      tone(c, out, { f: 70, f2: 40, t: 0.85, dur: 0.3, gain: 0.5, attack: 0.005 });
      noise(c, out, { t: 0.85, dur: 0.15, gain: 0.3, filter: 'lowpass', f: 500 });
      noise(c, out, { t: 1.1, dur: 1.0, gain: 0.14, filter: 'highpass', f: 2500, attack: 0.05 });
      tone(c, out, { type: 'square', f: 90, f2: 75, t: 1.1, dur: 1.0, gain: 0.05, lp: 500 });
      tone(c, out, { f: 60, t: 2.05, dur: 0.25, gain: 0.3, attack: 0.005 });
    },
  },
  /** 엄호 사격 (결정 99): 머리 위 기관포 연사 한 바퀴(6발). 발마다 틈 안에서 끝나 반복 이음매가 튀지 않는다 */
  dropship_cannon: {
    bus: 'sfx',
    dur: CANNON_LOOP,
    gain: 0.34,
    loop: true,
    tail: 'dropship_cannon_tail',
    policy: { maxVoices: 1, minInterval: 0, priority: 2 },
    render: (c, out) => {
      for (let i = 0; i < CANNON_ROUNDS; i++) cannonRound(c, out, i / CANNON_RATE, 1 + ((i * 5) % 3 - 1) * 0.04);
    },
  },
  /** 연사가 끊길 때: 마지막 한 발의 메아리와 땅에 쏟아지는 탄피 */
  dropship_cannon_tail: {
    bus: 'sfx',
    dur: 0.8,
    gain: 0.3,
    policy: { maxVoices: 2, minInterval: 0.2, priority: 1 },
    render: (c, out) => {
      cannonRound(c, out, 0, 0.96);
      noise(c, out, { t: 0.03, dur: 0.6, gain: 0.3, filter: 'lowpass', f: 700, f2: 120, attack: 0.02 });
      [0.18, 0.27, 0.33, 0.46].forEach((t, i) => tone(c, out, { type: 'triangle', f: 3100 + i * 370, t, dur: 0.07, gain: 0.05, attack: 0.001 }));
    },
  },
  /** 탑승: 금속 램프 발걸음 */
  board_step: {
    bus: 'sfx',
    dur: 0.3,
    gain: 0.35,
    variants: 3,
    policy: NORMAL,
    render: (c, out, v) => {
      tone(c, out, { type: 'triangle', f: 320 * vp(v), dur: 0.12, gain: 0.18, attack: 0.002 });
      tone(c, out, { f: 1250 * vp(v), dur: 0.15, gain: 0.05 });
      noise(c, out, { dur: 0.05, gain: 0.2, filter: 'bandpass', f: 2200, q: 1 });
      tone(c, out, { type: 'triangle', f: 300 * vp(v), t: 0.14, dur: 0.1, gain: 0.12, attack: 0.002 });
    },
  },

  // 소형 장비 (결정 36)
  /** 섬광탄: 마른 폭음 뒤에 귀가 먹먹한 높은 울림 */
  flash_bang: {
    bus: 'sfx',
    dur: 1.3,
    gain: 0.5,
    policy: IMPORTANT,
    render: (c, out) => {
      noise(c, out, { dur: 0.09, gain: 0.7, filter: 'highpass', f: 1200 });
      tone(c, out, { f: 220, f2: 50, dur: 0.14, gain: 0.5, attack: 0.001 });
      tone(c, out, { f: 3150, dur: 1.2, gain: 0.05, attack: 0.03 });
      tone(c, out, { f: 3190, dur: 1.0, gain: 0.04, attack: 0.03 });
    },
  },
  /** 장비 준비됨: 짧고 맑은 두 음 */
  item_ready: {
    bus: 'ui',
    dur: 0.25,
    gain: 0.22,
    policy: NORMAL,
    render: (c, out) => {
      tone(c, out, { type: 'triangle', f: 880, dur: 0.08, gain: 0.25, attack: 0.003 });
      tone(c, out, { type: 'triangle', f: 1320, t: 0.07, dur: 0.16, gain: 0.25, attack: 0.003 });
    },
  },
  /** 투척: 핀 딸깍 + 휙 */
  item_throw: {
    bus: 'sfx',
    dur: 0.4,
    gain: 0.35,
    policy: NORMAL,
    render: (c, out) => {
      tone(c, out, { type: 'square', f: 2400, dur: 0.015, gain: 0.06, lp: 5000 });
      noise(c, out, { dur: 0.02, gain: 0.15, filter: 'highpass', f: 4000 });
      noise(c, out, { t: 0.08, dur: 0.28, gain: 0.25, filter: 'bandpass', f: 700, f2: 2400, q: 1.5, attack: 0.08 });
    },
  },
  /** 전투 자극제: 주사 압축음 + 심장 박동이 빨라진다 */
  item_stim: {
    bus: 'sfx',
    dur: 0.9,
    gain: 0.4,
    policy: IMPORTANT,
    render: (c, out) => {
      noise(c, out, { dur: 0.12, gain: 0.3, filter: 'bandpass', f: 5000, f2: 2500, q: 2 });
      tone(c, out, { f: 65, f2: 45, t: 0.2, dur: 0.14, gain: 0.35, attack: 0.005 });
      tone(c, out, { f: 65, f2: 45, t: 0.42, dur: 0.12, gain: 0.35, attack: 0.005 });
      tone(c, out, { f: 65, f2: 45, t: 0.6, dur: 0.1, gain: 0.35, attack: 0.005 });
      tone(c, out, { f: 440, f2: 880, t: 0.2, dur: 0.6, gain: 0.05, attack: 0.3 });
    },
  },
  /** 장전 외침에 붙는 짧은 무전 잡음 (말은 표현층 말풍선) */
  reload_radio: {
    bus: 'sfx',
    alert: true,
    dur: 0.32,
    gain: 0.5,
    variants: 3,
    policy: { maxVoices: 2, minInterval: 0.12, priority: 0 },
    render: (c, out, v) => {
      noise(c, out, { dur: 0.05, gain: 0.3, filter: 'bandpass', f: 1800 * vp(v), q: 1.5 });
      noise(c, out, { t: 0.05, dur: 0.2, gain: 0.08, filter: 'bandpass', f: 1400, q: 2, crackle: 0.5 });
      noise(c, out, { t: 0.26, dur: 0.04, gain: 0.25, filter: 'bandpass', f: 2200, q: 1.5 });
    },
  },

  /** 대원 음성 앞: 송신 버튼 딸깍 + 짧은 잡음 */
  radio_open: {
    bus: 'sfx',
    alert: true,
    dur: 0.16,
    gain: 0.4,
    policy: { maxVoices: 1, minInterval: 0.1, priority: 1 },
    render: (c, out) => {
      tone(c, out, { type: 'square', f: 1600, dur: 0.012, gain: 0.08, lp: 4000 });
      noise(c, out, { t: 0.01, dur: 0.12, gain: 0.22, filter: 'bandpass', f: 1700, q: 1.4, crackle: 0.4 });
    },
  },
  /** 대원 음성 뒤: 송신 끝 잡음 꼬리 + 낮은 확인음 */
  radio_close: {
    bus: 'sfx',
    dur: 0.24,
    gain: 0.36,
    policy: { maxVoices: 1, minInterval: 0.1, priority: 1 },
    render: (c, out) => {
      noise(c, out, { dur: 0.16, gain: 0.25, filter: 'bandpass', f: 2200, f2: 900, q: 1.2 });
      tone(c, out, { type: 'square', f: 1100, t: 0.15, dur: 0.05, gain: 0.05, lp: 3000 });
    },
  },

  // 작전 목표·후송
  extraction_open: {
    bus: 'sfx',
    alert: true,
    dur: 1.0,
    gain: 0.8,
    policy: CRITICAL,
    render: (c, out) => {
      noise(c, out, { dur: 0.06, gain: 0.3, filter: 'bandpass', f: 2000 });
      tone(c, out, { f: 600, f2: 1200, t: 0.08, dur: 0.28, gain: 0.25 });
      tone(c, out, { f: 600, f2: 1200, t: 0.45, dur: 0.28, gain: 0.25 });
      tone(c, out, { type: 'triangle', f: 1200, t: 0.78, dur: 0.2, gain: 0.2 });
    },
  },
  /** 후송 완료: 수송기 엔진이 올라가며 이륙 */
  extraction_complete: {
    bus: 'sfx',
    dur: 2.0,
    gain: 0.55,
    policy: CRITICAL,
    render: (c, out) => {
      noise(c, out, { dur: 1.8, gain: 0.35, filter: 'bandpass', f: 200, f2: 1400, q: 1.5, attack: 0.5 });
      tone(c, out, { type: 'sawtooth', f: 60, f2: 140, dur: 1.8, gain: 0.18, lp: 600, attack: 0.4 });
      tone(c, out, { f: 587.33, t: 0.9, dur: 0.9, gain: 0.12, attack: 0.05 });
      tone(c, out, { f: 880, t: 1.05, dur: 0.9, gain: 0.1, attack: 0.05 });
    },
  },
  debris: {
    bus: 'sfx',
    dur: 0.3,
    gain: 0.4,
    policy: NORMAL,
    render: (c, out) => {
      tone(c, out, { f: 2200, dur: 0.18, gain: 0.18 });
      tone(c, out, { f: 3300, t: 0.03, dur: 0.15, gain: 0.12 });
    },
  },
  radio: {
    bus: 'sfx',
    alert: true,
    dur: 0.2,
    gain: 0.6,
    policy: { maxVoices: 1, minInterval: 0.3, priority: 2 },
    render: (c, out) => {
      noise(c, out, { dur: 0.06, gain: 0.35, filter: 'bandpass', f: 1800, q: 1 });
      tone(c, out, { type: 'square', f: 1400, t: 0.07, dur: 0.05, gain: 0.08, lp: 2500 });
    },
  },
  xp_pickup: {
    bus: 'sfx',
    dur: 0.08,
    gain: 0.22,
    policy: { maxVoices: 3, minInterval: 0.03, priority: 0 },
    variants: 5,
    render: (c, out, v) => {
      // 5음 음계를 따라 올라가 연속 수집이 맑게 이어진다
      const step = [0, 2, 4, 7, 9][v] ?? 0;
      const f = 1046 * Math.pow(2, step / 12);
      tone(c, out, { type: 'triangle', f, f2: f * 1.25, dur: 0.06, gain: 0.25 });
    },
  },
  level_up: {
    bus: 'sfx',
    dur: 0.8,
    gain: 0.45,
    policy: CRITICAL,
    render: (c, out) => {
      [523, 659, 784, 1046].forEach((f, i) => tone(c, out, { type: 'square', f, t: i * 0.07, dur: 0.22, gain: 0.16, lp: 3200 }));
      tone(c, out, { f: 2093, t: 0.28, dur: 0.4, gain: 0.08 });
    },
  },
  /** 뱀서 전환: 전술을 고르는 레벨 (결정 79). level_up 보다 한 단계 크게, 낮은 받침음 위로 화음이 쌓여 머문다 [잠정] */
  level_up_tactic: {
    bus: 'sfx',
    dur: 1.2,
    gain: 0.5,
    duck: 0.3,
    policy: CRITICAL,
    render: (c, out) => {
      tone(c, out, { type: 'triangle', f: 131, dur: 0.9, gain: 0.3, attack: 0.01 });
      tone(c, out, { f: 98, f2: 65, dur: 0.3, gain: 0.35, attack: 0.004 });
      [392, 523, 659, 784].forEach((f, i) => tone(c, out, { type: 'square', f, t: i * 0.08, dur: 0.24, gain: 0.16, lp: 3200 }));
      for (const f of [523, 784, 1046]) tone(c, out, { type: 'triangle', f, t: 0.32, dur: 0.8, gain: 0.16, attack: 0.015 });
      tone(c, out, { f: 2093, t: 0.34, dur: 0.6, gain: 0.06 });
    },
  },
  card_select: {
    bus: 'ui',
    dur: 0.25,
    gain: 0.5,
    policy: UI,
    render: (c, out) => {
      tone(c, out, { type: 'square', f: 660, dur: 0.06, gain: 0.18, lp: 3000 });
      tone(c, out, { type: 'square', f: 990, t: 0.05, dur: 0.12, gain: 0.18, lp: 3000 });
    },
  },
  pulse_wave: {
    bus: 'sfx',
    dur: 0.4,
    gain: 0.45,
    policy: NORMAL,
    render: (c, out) => {
      tone(c, out, { f: 130, f2: 40, dur: 0.32, gain: 0.7 });
      noise(c, out, { dur: 0.25, gain: 0.25, filter: 'lowpass', f: 700, f2: 150 });
    },
  },
  /** 저격총 치명타 (결정 44, 분대 설계 12.9 '전용 소리'): 둔탁한 관통 충격 + 유리 깨지는 듯한 고음 + 짧은 울림 */
  crit_hit: {
    bus: 'sfx',
    dur: 0.6,
    gain: 0.5,
    policy: { maxVoices: 2, minInterval: 0.08, priority: 2 },
    render: (c, out) => {
      tone(c, out, { f: 160, f2: 50, dur: 0.18, gain: 0.55, attack: 0.002 });
      noise(c, out, { dur: 0.06, gain: 0.45, filter: 'bandpass', f: 1800, q: 0.8 });
      noise(c, out, { t: 0.01, dur: 0.14, gain: 0.25, filter: 'highpass', f: 6000 });
      tone(c, out, { type: 'triangle', f: 2793, t: 0.02, dur: 0.45, gain: 0.12, attack: 0.002 });
      tone(c, out, { type: 'triangle', f: 3729, t: 0.03, dur: 0.3, gain: 0.07, attack: 0.002 });
    },
  },

  // 짧은 테마 (배경음 2차, 작업 일지 14차): 음악 버스로 나가 음악 음량 설정을 따른다. 자체 작곡 [잠정]
  /** 승리: 단조에서 출발해 장조 화음으로 끝나는 금관 팡파르 + 팀파니 */
  victory: {
    bus: 'music',
    dur: 4.6,
    gain: 0.8,
    policy: CRITICAL,
    render: (c, out) => {
      const hall = c.createGain();
      hall.connect(out);
      hall.connect(reverb(c, out, 2.2, 0.35));
      pad(c, hall, [50, 53, 57], 0, 1.4, 0.05, 1200);
      pad(c, hall, [46, 50, 53, 58], 1.3, 0.8, 0.05, 1400);
      pad(c, hall, [50, 54, 57, 62], 2.0, 2.5, 0.06, 1800);
      for (const [t, m, d] of [
        [0, 69, 0.18],
        [0.2, 69, 0.18],
        [0.4, 74, 0.85],
        [1.35, 72, 0.3],
        [1.7, 74, 0.3],
        [2.05, 78, 1.9],
      ] as const) {
        brass(c, hall, m, t, d, 0.11, 0.75);
      }
      stab(c, hall, [38, 45, 50], 2.05, 1.6, 0.12, 0.5);
      timpani(c, hall, 38, 1.35, 0.16, 0.65);
      timpani(c, hall, 38, 2.05, 0.3);
    },
  },
  /** 패배: 멀리서 낮게 내려가는 금관, 단조 화음, 북 두 번 */
  defeat: {
    bus: 'music',
    dur: 6.8,
    gain: 0.8,
    policy: CRITICAL,
    render: (c, out) => {
      const hall = c.createGain();
      hall.connect(out);
      hall.connect(reverb(c, out, 2.6, 0.45));
      pad(c, hall, [50, 53, 57], 0, 1.9, 0.05, 700);
      pad(c, hall, [43, 50, 55, 58], 1.8, 1.1, 0.05, 650);
      pad(c, hall, [45, 52, 57, 61], 2.8, 2.7, 0.05, 600);
      for (const [t, m, d] of [
        [0, 62, 0.95],
        [1.0, 60, 0.85],
        [1.9, 58, 0.85],
        [2.8, 57, 2.2],
      ] as const) {
        brass(c, hall, m, t, d, 0.1, 0.12);
      }
      bigDrum(c, hall, 0, 0.3);
      bigDrum(c, hall, 2.8, 0.25);
      drone(c, hall, 38, 0, 4.8, 0.08);
    },
  },
  /** 월간 보고: 단말기 신호 세 번 뒤 먼 금관 세 음 (끝을 이끔음에 두어 '보고가 이어진다'는 느낌) */
  theme_report: {
    bus: 'music',
    dur: 3.6,
    gain: 0.8,
    policy: IMPORTANT,
    render: (c, out) => {
      const hall = c.createGain();
      hall.connect(out);
      hall.connect(reverb(c, out, 2.2, 0.4));
      [0, 0.12, 0.24].forEach((t, i) => blip(c, hall, 86 + i * 2, t, 0.05));
      pad(c, hall, [50, 57, 64], 0.2, 3.2, 0.05, 900);
      brass(c, hall, 69, 0.45, 0.45, 0.09, 0.3);
      brass(c, hall, 74, 0.95, 0.45, 0.09, 0.3);
      brass(c, hall, 73, 1.45, 1.6, 0.09, 0.3);
      timpani(c, hall, 38, 0.45, 0.12);
    },
  },

  /**
   * 이륙 해소 테마 (결정 52): 탑승 마감의 긴장을 풀어 준다. C단조 작전 곡 위에서 C장조로 끝나는 금관 + 팀파니 한 번.
   */
  theme_takeoff: {
    bus: 'music',
    dur: 4.4,
    gain: 0.75,
    policy: IMPORTANT,
    render: (c, out) => {
      const hall = c.createGain();
      hall.connect(out);
      hall.connect(reverb(c, out, 2.6, 0.45));
      timpani(c, hall, 36, 0, 0.14);
      pad(c, hall, [48, 55, 60, 64], 0.05, 4, 0.05, 1400);
      brass(c, hall, 67, 0.1, 0.5, 0.08, 0.5);
      brass(c, hall, 72, 0.6, 0.5, 0.09, 0.55);
      brass(c, hall, 76, 1.1, 2.4, 0.1, 0.6);
      brass(c, hall, 60, 1.1, 2.4, 0.06, 0.3);
    },
  },
  /** 챕터 보스 연결 (linker 등): 전기 아크가 이어지는 지직임 + 위로 떠는 음 */
  boss_link: {
    bus: 'sfx',
    dur: 0.8,
    gain: 0.4,
    jitter: { pitch: 0.04, gain: 0.1 },
    policy: { maxVoices: 2, minInterval: 0.25, priority: 2 },
    render: (c, out) => {
      noise(c, out, { dur: 0.7, gain: 0.2, filter: 'bandpass', f: 2600, q: 3, crackle: 60, attack: 0.05 });
      tone(c, out, { type: 'square', f: 220, f2: 440, dur: 0.6, gain: 0.05, lp: 2000, attack: 0.1 });
      tone(c, out, { f: 880, f2: 1320, dur: 0.5, gain: 0.04, attack: 0.1, detune: 14 });
    },
  },
  /** 연결선 생김: 낮게 이어지는 웅 + 위로 붙는 가는 음 (연결체가 자주 걸므로 작고 드물게) */
  link_formed: {
    bus: 'sfx',
    dur: 0.45,
    gain: 0.22,
    jitter: { pitch: 0.04, gain: 0.1 },
    policy: { maxVoices: 1, minInterval: 0.4, priority: 1 },
    render: (c, out) => {
      tone(c, out, { type: 'square', f: 180, f2: 270, dur: 0.35, gain: 0.04, lp: 1500, attack: 0.08 });
      tone(c, out, { f: 1100, f2: 1650, dur: 0.3, gain: 0.03, attack: 0.1, detune: 10 });
      noise(c, out, { dur: 0.3, gain: 0.06, filter: 'bandpass', f: 2400, q: 4, crackle: 50, attack: 0.05 });
    },
  },
  /** 연결선 끊김: 튀는 전기 + 내려가는 음 (분대가 끊어 낸 보상 소리) */
  link_broken: {
    bus: 'sfx',
    dur: 0.4,
    gain: 0.34,
    jitter: { pitch: 0.05, gain: 0.1 },
    policy: { maxVoices: 2, minInterval: 0.15, priority: 1 },
    render: (c, out) => {
      noise(c, out, { dur: 0.06, gain: 0.4, filter: 'bandpass', f: 3000, q: 2, crackle: 80 });
      tone(c, out, { type: 'square', f: 900, f2: 220, dur: 0.25, gain: 0.05, lp: 2500 });
      tone(c, out, { f: 1650, f2: 600, dur: 0.2, gain: 0.03 });
    },
  },
  /** 챕터 보스 파동 (pulse·ring): 낮은 쿵 + 퍼져 나가는 쓸림 */
  boss_pulse: {
    bus: 'sfx',
    duck: 0.3,
    dur: 1.0,
    gain: 0.5,
    jitter: { pitch: 0.03, gain: 0.08 },
    policy: { maxVoices: 2, minInterval: 0.2, priority: 2 },
    render: (c, out) => {
      tone(c, out, { f: 90, f2: 35, dur: 0.5, gain: 0.5, attack: 0.005 });
      noise(c, out, { dur: 0.9, gain: 0.25, filter: 'bandpass', f: 300, f2: 2400, q: 1.2, attack: 0.02 });
      tone(c, out, { type: 'triangle', f: 330, f2: 165, dur: 0.6, gain: 0.08 });
    },
  },
  /** 보스 단계 전환 (결정 52): 거꾸로 빨려 드는 상승 + 낮은 금관 일격 + 팀파니 */
  boss_phase: {
    bus: 'sfx',
    alert: true,
    duck: 0.7,
    dur: 2.0,
    gain: 0.6,
    policy: CRITICAL,
    render: (c, out) => {
      noise(c, out, { dur: 0.7, gain: 0.35, filter: 'bandpass', f: 300, f2: 3500, q: 1.4, attack: 0.65 });
      const hall = c.createGain();
      hall.connect(out);
      hall.connect(reverb(c, out, 1.6, 0.35));
      stab(c, hall, [40, 47, 52, 53], 0.7, 0.9, 0.16, 0.7);
      timpani(c, hall, 40, 0.7, 0.2);
      tone(c, out, { t: 0.7, f: 82, f2: 30, dur: 0.8, gain: 0.7 });
    },
  },

  // ─── 전리품(연구·제작 재료) 줍기 (결정 27). 연속 줍기 음높이는 재생 배율로 올린다 ───
  loot_sample: {
    bus: 'sfx',
    dur: 0.2,
    gain: 0.3,
    policy: LOOT,
    render: (c, out) => {
      tone(c, out, { f: 520, f2: 880, dur: 0.09, gain: 0.25 }); // 말랑한 시료
      noise(c, out, { dur: 0.06, gain: 0.12, filter: 'bandpass', f: 1400, q: 3 });
      tone(c, out, { type: 'triangle', f: 1318, t: 0.06, dur: 0.12, gain: 0.12 });
    },
  },
  loot_alloy: {
    bus: 'sfx',
    dur: 0.3,
    gain: 0.3,
    policy: LOOT,
    render: (c, out) => {
      // 비조화 배음의 금속 부딪힘
      tone(c, out, { f: 1760, dur: 0.22, gain: 0.16 });
      tone(c, out, { f: 2710, dur: 0.16, gain: 0.1 });
      tone(c, out, { f: 4230, dur: 0.08, gain: 0.06 });
      noise(c, out, { dur: 0.015, gain: 0.2, filter: 'highpass', f: 3000 });
    },
  },
  loot_fragment: {
    bus: 'sfx',
    dur: 0.18,
    gain: 0.3,
    policy: LOOT,
    render: (c, out) => {
      noise(c, out, { dur: 0.04, gain: 0.25, filter: 'bandpass', f: 3500, q: 2 });
      tone(c, out, { f: 2400, dur: 0.1, gain: 0.12 });
      tone(c, out, { f: 3100, t: 0.04, dur: 0.08, gain: 0.08 });
    },
  },
  loot_core: {
    bus: 'sfx',
    dur: 0.25,
    gain: 0.3,
    policy: LOOT,
    render: (c, out) => {
      tone(c, out, { type: 'square', f: 880, f2: 1760, dur: 0.08, gain: 0.12, lp: 3500 }); // 전자 부품 신호
      tone(c, out, { type: 'square', f: 1760, t: 0.09, dur: 0.05, gain: 0.1, lp: 3500 });
      tone(c, out, { type: 'square', f: 2349, t: 0.15, dur: 0.06, gain: 0.08, lp: 3500 });
    },
  },
  loot_rare: {
    bus: 'sfx',
    dur: 0.7,
    gain: 0.35,
    policy: LOOT,
    render: (c, out) => {
      bell(c, out, 1568, 0, 0.6, 0.12); // 공명 결정
      bell(c, out, 2093, 0.07, 0.5, 0.08);
      noise(c, out, { dur: 0.4, gain: 0.05, filter: 'highpass', f: 7000, attack: 0.05 });
    },
  },
  loot_specimen: {
    bus: 'sfx',
    dur: 0.3,
    gain: 0.35,
    policy: LOOT,
    render: (c, out) => {
      tone(c, out, { f: 170, f2: 90, dur: 0.15, gain: 0.4 }); // 묵직한 유해 수습
      noise(c, out, { dur: 0.12, gain: 0.18, filter: 'lowpass', f: 700 });
      tone(c, out, { type: 'triangle', f: 784, t: 0.1, dur: 0.16, gain: 0.12 });
    },
  },
  loot_heavy: {
    bus: 'sfx',
    dur: 0.5,
    gain: 0.4,
    policy: LOOT,
    render: (c, out) => {
      noise(c, out, { dur: 0.06, gain: 0.35, filter: 'bandpass', f: 800, q: 4 }); // 노획 무기·노획물
      tone(c, out, { f: 330, dur: 0.3, gain: 0.15 });
      tone(c, out, { f: 870, dur: 0.2, gain: 0.08 });
      bell(c, out, 1046, 0.12, 0.35, 0.1);
      bell(c, out, 1568, 0.2, 0.3, 0.08);
    },
  },

  // ─── 장전 (결정 28 → 결정 73) ───
  // 게임에서는 장전 단계 이벤트(presentation/soldier/reloadSteps.ts)마다 단계 소리 하나를 낸다 (eventMap.reloadStepSound).
  // 통째 소리(reload_mag 등)는 같은 단계 소리를 시간표 시각에 이어 붙인 것: 실험실 듣기와 단계 이벤트가 없는 곳에서 쓴다.
  reload_mag: wholeCue('mag', 0.26),
  reload_mag_release: cueStep('mag', 'release', 0.26),
  reload_mag_out: cueStep('mag', 'out', 0.26),
  reload_mag_in: cueStep('mag', 'in', 0.26),
  reload_mag_rack: cueStep('mag', 'rack', 0.26),
  reload_mag_ready: cueStep('mag', 'ready', 0.26),
  reload_sniper: wholeCue('sniper', 0.26),
  reload_sniper_release: cueStep('sniper', 'release', 0.26),
  reload_sniper_out: cueStep('sniper', 'out', 0.26),
  reload_sniper_in: cueStep('sniper', 'in', 0.26),
  reload_sniper_rack: cueStep('sniper', 'rack', 0.26),
  reload_sniper_ready: cueStep('sniper', 'ready', 0.26),
  /** 기관총 탄띠: 덮개 열기 → 헌 탄통 → 탄띠 걸기(차르르) → 덮개 닫기(쾅) → 장전 손잡이. 3.5초 */
  reload_belt: wholeCue('belt', 0.26),
  reload_belt_release: cueStep('belt', 'release', 0.26),
  reload_belt_out: cueStep('belt', 'out', 0.26),
  reload_belt_feed: {
    bus: 'sfx',
    dur: BELT_FEED.to - BELT_FEED.from + 0.05,
    gain: 0.26,
    policy: STEP,
    render: (c, out) => beltFeed(c, handRoom(c, out), 0),
  },
  reload_belt_in: cueStep('belt', 'in', 0.26),
  reload_belt_rack: cueStep('belt', 'rack', 0.26),
  reload_belt_ready: cueStep('belt', 'ready', 0.26),
  /** 에너지 무기(레이저·펄스): 잠금쇠 → 전지 배출(압축 공기) → 새 전지 딸깍 + 접점 신호 → 충전 상승음 → 준비 신호 */
  reload_cell: wholeCue('cell', 0.3),
  reload_cell_release: cueStep('cell', 'release', 0.3),
  reload_cell_out: cueStep('cell', 'out', 0.3),
  reload_cell_in: cueStep('cell', 'in', 0.3),
  reload_cell_rack: cueStep('cell', 'rack', 0.3),
  reload_cell_ready: cueStep('cell', 'ready', 0.3),
  /** 산탄 한 발 밀어 넣기 시작 (push 단계) */
  reload_shell_push: {
    bus: 'sfx',
    dur: 0.12,
    gain: 0.4,
    policy: SHELL,
    variants: 3,
    render: (c, out, v) => shellSlide(c, handRoom(c, out), 0, 0.7, vp(v)),
  },
  /** 산탄 한 발이 다 들어감 (shell 단계): 멈춤쇠에 걸리는 딸깍 */
  reload_shell: {
    bus: 'sfx',
    dur: 0.15,
    gain: 0.4,
    policy: SHELL,
    variants: 3,
    render: (c, out, v) => shellSeat(c, handRoom(c, out), 0, 0.7, vp(v)),
  },
  /** 산탄총 장전 끝: 펌프를 당겨(쓸림·딸깍) PUMP_TIME 뒤에 밀어 닫는다(철컥) */
  reload_pump: {
    bus: 'sfx',
    dur: PUMP_TIME + 0.15,
    gain: 0.24,
    policy: RELOAD,
    render: (c, out) => {
      const o = handRoom(c, out);
      slide(c, o, 0, 0.09, 0.45, 1300, 2300, 130);
      metalClick(c, o, 0.09, 0.6, { f: 2200, body: 180, ring: 0.9 });
      slide(c, o, PUMP_TIME - 0.08, 0.08, 0.4, 2300, 1200, 150);
      boltForward(c, o, PUMP_TIME, 0.9, 1.15);
    },
  },
  /** 빈 격발 (재래식): 탄창이 비었을 때 공이가 헛치는 딸깍 */
  dry_fire: {
    bus: 'sfx',
    dur: 0.08,
    gain: 0.45,
    policy: { maxVoices: 2, minInterval: 0.08, priority: 1 },
    variants: 2,
    render: (c, out, v) => {
      noise(c, out, { dur: 0.012, gain: 0.5, filter: 'highpass', f: 3800 * vp(v) });
      tone(c, out, { type: 'triangle', f: 2900 * vp(v), dur: 0.02, gain: 0.15 });
      noise(c, out, { t: 0.02, dur: 0.02, gain: 0.15, filter: 'bandpass', f: 1800, q: 3 });
    },
  },
  /** 빈 격발 (레이저·펄스): 전지가 비어 짧게 꺼지는 소리 */
  dry_fire_cell: {
    bus: 'sfx',
    dur: 0.15,
    gain: 0.4,
    policy: { maxVoices: 2, minInterval: 0.08, priority: 1 },
    render: (c, out) => {
      tone(c, out, { type: 'square', f: 420, f2: 160, dur: 0.1, gain: 0.12, lp: 1600 });
      noise(c, out, { dur: 0.012, gain: 0.3, filter: 'highpass', f: 3500 });
    },
  },
  /** 에너지 산탄총의 한 발 충전: 작은 전지 딸깍 + 짧은 충전음 */
  reload_cell_shell: {
    bus: 'sfx',
    dur: 0.2,
    gain: 0.4,
    policy: SHELL,
    render: (c, out) => {
      const o = handRoom(c, out);
      metalClick(c, o, 0, 0.45, { f: 3000, body: 300, ring: 0.5 });
      tone(c, o, { f: 600, f2: 1500, t: 0.02, dur: 0.12, gain: 0.1 });
    },
  },

  // ─── 요격 공중전 (비행기 뱀서) ───
  air_missile: {
    bus: 'sfx',
    dur: 0.45,
    gain: 0.4,
    policy: { maxVoices: 3, minInterval: 0.06, priority: 0 },
    variants: 2,
    render: (c, out, v) => {
      noise(c, out, { dur: 0.4, gain: 0.45, filter: 'bandpass', f: 600 * vp(v), f2: 2600, q: 1.4, attack: 0.02 });
      tone(c, out, { f: 210 * vp(v), f2: 110, dur: 0.12, gain: 0.35 });
    },
  },
  air_cannon: {
    bus: 'sfx',
    dur: 0.18,
    gain: 0.4,
    policy: REPEAT,
    variants: 3,
    render: (c, out, v) => gunpowder(c, out, 0, { crack: 0.03, body: 0.06, thump: 0.05, low: 220, p: vp(v) }),
  },
  air_disruptor: {
    bus: 'sfx',
    dur: 0.35,
    gain: 0.4,
    policy: BUSY,
    render: (c, out) => {
      tone(c, out, { type: 'square', f: 140, f2: 420, dur: 0.3, gain: 0.15, lp: 1800 });
      noise(c, out, { dur: 0.3, gain: 0.3, filter: 'bandpass', f: 1200, f2: 3600, q: 2, crackle: 34 });
    },
  },
  air_kill: {
    bus: 'sfx',
    dur: 0.5,
    gain: 0.5,
    policy: { maxVoices: 4, minInterval: 0.04, priority: 0 },
    variants: 3,
    render: (c, out, v) => {
      const sat = saturator(c, 2.5);
      sat.connect(out);
      noise(c, sat, { dur: 0.42, gain: 0.8, filter: 'lowpass', f: 2200 * vp(v), f2: 180 });
      tone(c, out, { f: 130 * vp(v), f2: 40, dur: 0.3, gain: 0.6 });
    },
  },
  craft_hit: {
    bus: 'sfx',
    dur: 0.35,
    gain: 0.5,
    policy: { maxVoices: 2, minInterval: 0.08, priority: 1 },
    variants: 2,
    render: (c, out, v) => {
      noise(c, out, { dur: 0.1, gain: 0.4, filter: 'bandpass', f: 1200 * vp(v), q: 4 }); // 기체 외판 타격
      tone(c, out, { f: 520 * vp(v), dur: 0.25, gain: 0.15 });
      tone(c, out, { f: 1340 * vp(v), dur: 0.18, gain: 0.08 });
    },
  },
  hull_warning: {
    bus: 'sfx',
    alert: true,
    dur: 0.8,
    gain: 0.85,
    policy: CRITICAL,
    render: (c, out) => {
      for (let i = 0; i < 3; i++) tone(c, out, { type: 'square', f: 1050, t: i * 0.22, dur: 0.12, gain: 0.16, lp: 3000 });
    },
  },
  stage_change: {
    bus: 'sfx',
    dur: 0.9,
    gain: 0.45,
    policy: IMPORTANT,
    render: (c, out) => {
      noise(c, out, { dur: 0.06, gain: 0.3, filter: 'bandpass', f: 1800 });
      tone(c, out, { type: 'sawtooth', f: 180, f2: 720, t: 0.08, dur: 0.7, gain: 0.14, lp: 2000, attack: 0.1 });
    },
  },
  swarm_warning: {
    bus: 'sfx',
    alert: true,
    dur: 0.9,
    gain: 0.85,
    policy: IMPORTANT,
    render: (c, out) => {
      for (let i = 0; i < 2; i++) {
        tone(c, out, { type: 'square', f: 330, t: i * 0.4, dur: 0.18, gain: 0.16, lp: 1600 });
        tone(c, out, { type: 'square', f: 311, t: i * 0.4 + 0.19, dur: 0.18, gain: 0.16, lp: 1600 });
      }
    },
  },
  shield_block: {
    bus: 'sfx',
    dur: 0.2,
    gain: 0.3,
    policy: { maxVoices: 2, minInterval: 0.06, priority: 0 },
    render: (c, out) => {
      tone(c, out, { f: 1800, dur: 0.15, gain: 0.15 });
      tone(c, out, { f: 2700, dur: 0.08, gain: 0.08 });
    },
  },
  mine_armed: {
    bus: 'sfx',
    dur: 0.3,
    gain: 0.35,
    policy: NORMAL,
    render: (c, out) => {
      tone(c, out, { f: 2000, dur: 0.05, gain: 0.12 });
      tone(c, out, { f: 2000, t: 0.12, dur: 0.05, gain: 0.12 });
    },
  },
  module_use: {
    bus: 'sfx',
    dur: 0.4,
    gain: 0.4,
    policy: IMPORTANT,
    render: (c, out) => {
      noise(c, out, { dur: 0.02, gain: 0.25, filter: 'highpass', f: 3000 });
      tone(c, out, { f: 400, f2: 1600, t: 0.02, dur: 0.3, gain: 0.12, attack: 0.03 });
    },
  },
  chaff: {
    bus: 'sfx',
    dur: 0.5,
    gain: 0.4,
    policy: IMPORTANT,
    render: (c, out) => {
      noise(c, out, { dur: 0.1, gain: 0.35, filter: 'lowpass', f: 1500 }); // 발사 퍽
      noise(c, out, { t: 0.05, dur: 0.4, gain: 0.15, filter: 'highpass', f: 5000, crackle: 40 }); // 흩어지는 은박
    },
  },

  // ─── 모선 추락 (결정 48, 공중전 2c9799d) ───
  /** 추락: 거대한 선체가 낮아지며 신음하고, 바람이 거세지며, 작은 폭발이 이어진다. 지면 충돌(약 3.1초)에서 끊긴다 */
  mothership_fall: {
    bus: 'sfx',
    duck: 0.4,
    dur: 3.6,
    gain: 0.6,
    policy: CRITICAL,
    render: (c, out) => {
      tone(c, out, { type: 'sawtooth', f: 150, f2: 38, dur: 3.5, gain: 0.12, lp: 700, attack: 0.2 });
      tone(c, out, { type: 'sawtooth', f: 152, f2: 39, dur: 3.5, gain: 0.1, lp: 700, attack: 0.2 });
      noise(c, out, { dur: 3.5, gain: 0.3, filter: 'bandpass', f: 400, f2: 1800, q: 0.9, attack: 2.4 });
      [0.5, 1.1, 1.6, 2.2, 2.7].forEach((t, i) => {
        noise(c, out, { t, dur: 0.3, gain: 0.35, filter: 'lowpass', f: 1600 - i * 150, f2: 150 });
        tone(c, out, { t, f: 110 - i * 8, f2: 40, dur: 0.25, gain: 0.3 });
      });
    },
  },
  /** 지면 충돌: 가장 큰 폭발 + 길게 남는 땅울림 + 쏟아지는 파편. 음악을 크게 누른다 */
  mothership_impact: {
    bus: 'sfx',
    duck: 1,
    dur: 4.5,
    gain: 0.9,
    policy: CRITICAL,
    render: (c, out) => {
      blast(c, out, 'large', 0);
      blast(c, out, 'large', 2, 0.25);
      tone(c, out, { f: 48, f2: 24, dur: 3.2, gain: 0.7, attack: 0.02 });
      noise(c, out, { dur: 4.2, gain: 0.45, filter: 'lowpass', f: 260, f2: 50, attack: 0.05 });
      noise(c, out, { t: 0.4, dur: 2.2, gain: 0.1, filter: 'bandpass', f: 2200, q: 0.8, crackle: 25 });
    },
  },

  // ─── 공중전 무장·편대 (결정 56, 881d195) ───
  /** 미사일 고정: 빨라지는 탐색 삑삑이가 하나의 높은 음으로 붙는다 (편대장 기체의 계기 소리라 단말기 음색 계열) */
  missile_lock: {
    bus: 'sfx',
    dur: 0.55,
    gain: 0.34,
    policy: { maxVoices: 1, minInterval: 0.3, priority: 2 },
    render: (c, out) => {
      [0, 0.1, 0.18, 0.24].forEach((t) => termTone(c, out, 93, t, 0.04, 0.3));
      termTone(c, out, 98, 0.29, 0.22, 0.34);
    },
  },
  /** 미사일 명중 (소형·중형): 날카로운 균열 + 작은 불덩이. 대형 착탄은 explosion(source: missile)이 따로 낸다 */
  missile_hit: {
    bus: 'sfx',
    dur: 0.6,
    gain: 0.42,
    jitter: { pitch: 0.05, gain: 0.12 },
    policy: { maxVoices: 3, minInterval: 0.05, priority: 1 },
    render: (c, out) => {
      noise(c, out, { dur: 0.04, gain: 0.6, filter: 'highpass', f: 1800 });
      noise(c, out, { t: 0.01, dur: 0.45, gain: 0.4, filter: 'lowpass', f: 2200, f2: 180 });
      tone(c, out, { f: 140, f2: 45, dur: 0.25, gain: 0.4 });
    },
  },
  /** 모선 부위 파괴 (포탑·출격구): 금속이 찢기는 신음 + 큰 폭발. 음악을 잠깐 누른다 */
  part_destroyed: {
    bus: 'sfx',
    duck: 0.6,
    dur: 2.4,
    gain: 0.6,
    policy: IMPORTANT,
    render: (c, out) => {
      blast(c, out, 'large', 0);
      tone(c, out, { type: 'sawtooth', f: 160, f2: 70, t: 0.15, dur: 1.2, gain: 0.08, lp: 900, attack: 0.1 });
      noise(c, out, { t: 0.2, dur: 0.9, gain: 0.12, filter: 'bandpass', f: 1100, f2: 500, q: 3 });
    },
  },
  /** 적 미사일 경보: 빠르고 높은 경고 삑삑이 (선체 경고보다 급하고 높게). 경보 경로 */
  enemy_missile_warn: {
    bus: 'sfx',
    alert: true,
    dur: 0.7,
    gain: 0.55,
    policy: { maxVoices: 1, minInterval: 0.6, priority: 3 },
    render: (c, out) => {
      for (let i = 0; i < 6; i++) tone(c, out, { type: 'square', f: i % 2 ? 1760 : 1320, t: i * 0.1, dur: 0.07, gain: 0.12, lp: 4500 });
    },
  },
  /** 적 미사일 발사: 낮고 거친 점화 + 쉬익 (우리 미사일보다 낮고 더럽게) */
  enemy_missile_fired: {
    bus: 'sfx',
    dur: 0.6,
    gain: 0.4,
    jitter: { pitch: 0.04, gain: 0.1 },
    policy: { maxVoices: 2, minInterval: 0.12, priority: 1 },
    render: (c, out) => {
      noise(c, out, { dur: 0.08, gain: 0.4, filter: 'lowpass', f: 900 });
      noise(c, out, { t: 0.03, dur: 0.5, gain: 0.3, filter: 'bandpass', f: 380, f2: 1500, q: 1.2, attack: 0.04, crackle: 30 });
      tone(c, out, { type: 'square', f: 196, f2: 233, dur: 0.3, gain: 0.04, lp: 1200 });
    },
  },
  /** 적 미사일 격추: 공중에서 튀는 작은 퍽 + 파편 */
  enemy_missile_down: {
    bus: 'sfx',
    dur: 0.4,
    gain: 0.36,
    jitter: { pitch: 0.06, gain: 0.12 },
    policy: { maxVoices: 2, minInterval: 0.05, priority: 1 },
    render: (c, out) => {
      noise(c, out, { dur: 0.05, gain: 0.5, filter: 'bandpass', f: 1400, q: 1 });
      noise(c, out, { t: 0.03, dur: 0.3, gain: 0.15, filter: 'highpass', f: 3500, crackle: 30 });
      tone(c, out, { f: 300, f2: 120, dur: 0.12, gain: 0.15 });
    },
  },
  /** 유인탄: 퍽퍽퍽 세 번 + 타오르는 쉬익 */
  flare: {
    bus: 'sfx',
    dur: 0.8,
    gain: 0.4,
    policy: { maxVoices: 2, minInterval: 0.15, priority: 2 },
    render: (c, out) => {
      for (let i = 0; i < 3; i++) noise(c, out, { t: i * 0.07, dur: 0.05, gain: 0.35, filter: 'bandpass', f: 1100 + i * 250, q: 1.5 });
      noise(c, out, { t: 0.1, dur: 0.65, gain: 0.12, filter: 'highpass', f: 3000, f2: 6000, attack: 0.05 });
    },
  },
  /** 편대 명령: 무전 딸깍 + 단말기 확인 두 음 (명령마다 음이 다르다: variant 0 집중 · 1 호위 · 2 방어) */
  wing_order: {
    bus: 'sfx',
    dur: 0.35,
    gain: 0.4,
    variants: 3,
    policy: { maxVoices: 1, minInterval: 0.1, priority: 2 },
    render: (c, out, v) => {
      noise(c, out, { dur: 0.06, gain: 0.18, filter: 'bandpass', f: 1700, q: 1.4, crackle: 0.4 });
      const [a, b] = [[86, 93], [81, 86], [77, 74]][v % 3];
      termTone(c, out, a, 0.06, 0.07, 0.3);
      termTone(c, out, b, 0.14, 0.12, 0.3);
    },
  },
  /** 편대장 인계: 끊긴 무전 잡음 → 새 편대장 송신 시작 두 음 (경보 경로, 편대장 격추 뒤라 크게) */
  lead_changed: {
    bus: 'sfx',
    alert: true,
    dur: 1.0,
    gain: 0.5,
    policy: CRITICAL,
    render: (c, out) => {
      noise(c, out, { dur: 0.35, gain: 0.25, filter: 'bandpass', f: 1500, q: 1, crackle: 0.6 });
      tone(c, out, { type: 'square', f: 1600, t: 0.4, dur: 0.012, gain: 0.08, lp: 4000 });
      termTone(c, out, 74, 0.45, 0.12, 0.34);
      termTone(c, out, 81, 0.6, 0.25, 0.34);
    },
  },

  // ─── 화면(지휘 단말기) ───
  // 모선 (결정 41, 공중전 0d8d988)
  /** 기체 추락 (결정 47·48 추락 연출): 엔진 비명이 낮아지며 떨어지다 땅에 부딪혀 터진다 */
  craft_crash: {
    bus: 'sfx',
    alert: true,
    duck: 0.7,
    dur: 3.7,
    gain: 0.7,
    policy: CRITICAL,
    render: (c, out) => {
      tone(c, out, { type: 'sawtooth', f: 900, f2: 180, dur: 1.4, gain: 0.12, lp: 2500, attack: 0.05 });
      noise(c, out, { dur: 1.4, gain: 0.25, filter: 'bandpass', f: 2400, f2: 500, q: 1.2, attack: 0.3 });
      blast(c, out, 'large', 1, 1.3);
    },
  },

  // 조종 (결정 42, 공중전 51423f0)
  /** 회피 기동: 짧은 휙 (바람이 높게 쓸고 지나간다). 재사용 2.6초라 자주 나므로 작고 짧게 */
  air_roll: {
    bus: 'sfx',
    dur: 0.4,
    gain: 0.4,
    variants: 2,
    policy: { maxVoices: 1, minInterval: 0.2, priority: 2 },
    render: (c, out, v) => {
      noise(c, out, { dur: 0.32, gain: 0.35, filter: 'bandpass', f: 700 * vp(v), f2: 3200 * vp(v), q: 2.2, attack: 0.05 });
      noise(c, out, { t: 0.08, dur: 0.24, gain: 0.18, filter: 'bandpass', f: 3000, f2: 900, q: 1.5, attack: 0.04 });
    },
  },
  /** 부스트 점화: 쿵 하고 불붙는 소리 + 위로 쓸리는 바람 */
  boost_ignite: {
    bus: 'sfx',
    dur: 0.6,
    gain: 0.42,
    policy: { maxVoices: 1, minInterval: 0.15, priority: 2 },
    render: (c, out) => {
      tone(c, out, { f: 70, f2: 45, dur: 0.25, gain: 0.5, attack: 0.005 });
      noise(c, out, { dur: 0.5, gain: 0.35, filter: 'lowpass', f: 400, f2: 2200, attack: 0.02 });
      tone(c, out, { type: 'sawtooth', f: 90, f2: 150, dur: 0.45, gain: 0.06, lp: 900, attack: 0.03 });
    },
  },
  /** 부스트 연소 (Shift 를 누르는 동안 반복): 낮은 웅웅 + 거친 바람. 이음매가 튀지 않게 고른 크기로 굽는다 */
  boost_burn: {
    bus: 'sfx',
    dur: 1.2,
    gain: 0.22,
    loop: true,
    tail: 'boost_off',
    policy: { maxVoices: 1, minInterval: 0, priority: 1 },
    render: (c, out) => boostBurn(c, out, 1.2),
  },
  /** 부스트 끝: 바람이 잦아든다 */
  boost_off: {
    bus: 'sfx',
    dur: 0.5,
    gain: 0.25,
    policy: { maxVoices: 1, minInterval: 0.15, priority: 0 },
    render: (c, out) => noise(c, out, { dur: 0.45, gain: 0.25, filter: 'lowpass', f: 900, f2: 250, attack: 0.005 }),
  },

  /** 출격구 열림: 무거운 걸쇠 + 유압 쉬익 (0.9초 뒤 발진 예고) */
  hangar_open: {
    bus: 'sfx',
    dur: 0.9,
    gain: 0.45,
    policy: { maxVoices: 2, minInterval: 0.5, priority: 2 },
    render: (c, out) => {
      tone(c, out, { type: 'square', f: 90, f2: 70, dur: 0.12, gain: 0.12, lp: 600 });
      noise(c, out, { dur: 0.1, gain: 0.35, filter: 'lowpass', f: 700 });
      noise(c, out, { t: 0.1, dur: 0.7, gain: 0.16, filter: 'bandpass', f: 3000, f2: 1200, q: 0.8, attack: 0.08 });
      tone(c, out, { f: 330, f2: 220, t: 0.15, dur: 0.6, gain: 0.06, attack: 0.1 });
    },
  },
  /** 발진: 작은 비행체가 튀어 나가는 바람 소리 (종류별로 재생 배율) */
  hangar_launch: {
    bus: 'sfx',
    dur: 0.6,
    gain: 0.4,
    policy: { maxVoices: 2, minInterval: 0.25, priority: 1 },
    render: (c, out) => {
      noise(c, out, { dur: 0.5, gain: 0.3, filter: 'bandpass', f: 500, f2: 2600, q: 1.2, attack: 0.03 });
      tone(c, out, { type: 'sawtooth', f: 180, f2: 420, dur: 0.4, gain: 0.07, lp: 1500, attack: 0.03 });
    },
  },
  /** 선체 포탑 한 발: 둔탁한 포성. 2~4문 연사라 동시 2개·최소 간격으로 묶는다 */
  turret_fire: {
    bus: 'sfx',
    dur: 0.3,
    gain: 0.32,
    variants: 3,
    policy: { maxVoices: 2, minInterval: 0.1, priority: 0 },
    render: (c, out, v) => {
      tone(c, out, { f: 140 * vp(v), f2: 55, dur: 0.18, gain: 0.45, attack: 0.002 });
      noise(c, out, { dur: 0.12, gain: 0.3, filter: 'bandpass', f: 900 * vp(v), q: 1 });
    },
  },
  /** 지상 자동 포탑, 어깨 포탑, 드론의 한 발: 짧고 마른 딱 소리. 쉬지 않고 나므로 작게, 조금만 겹친다 */
  bot_shot: {
    bus: 'sfx',
    dur: 0.07,
    gain: 0.16,
    variants: 3,
    policy: { maxVoices: 2, minInterval: 0.09, priority: 0 },
    render: (c, out, v) => {
      noise(c, out, { dur: 0.03, gain: 0.3, filter: 'bandpass', f: 2400 * vp(v), q: 1.4 });
      tone(c, out, { type: 'triangle', f: 620 * vp(v), f2: 240, dur: 0.05, gain: 0.2, attack: 0.001 });
    },
  },
  /** 방패정 전개: 올라가는 막 울림 */
  shield_deploy: {
    bus: 'sfx',
    dur: 1.0,
    gain: 0.4,
    policy: IMPORTANT,
    render: (c, out) => {
      tone(c, out, { f: 220, f2: 660, dur: 0.8, gain: 0.12, attack: 0.3 });
      tone(c, out, { type: 'triangle', f: 330, f2: 990, dur: 0.8, gain: 0.07, attack: 0.3, detune: 7 });
      noise(c, out, { dur: 0.8, gain: 0.06, filter: 'highpass', f: 5000, attack: 0.3 });
    },
  },

  // ─── 단말기 계열 (결정 52): 기지·지휘소·격납고의 버튼·완료·진급·구조를 한 음색(termTone)으로 묶는다 ───
  // 음은 D 단조 5음 (D5=74 F5=77 G5=79 A5=81 C6=84 D6=86 F6=89 A6=93). 지휘소 곡(D 단조)과 어울린다.
  ui_click: {
    bus: 'ui',
    dur: 0.06,
    gain: 0.5,
    policy: UI,
    variants: 2,
    render: (c, out, v) => {
      termTone(c, out, v === 0 ? 86 : 84, 0, 0.028, 0.32);
      noise(c, out, { dur: 0.008, gain: 0.12, filter: 'highpass', f: 4000 });
    },
  },
  ui_tab: {
    bus: 'ui',
    dur: 0.14,
    gain: 0.5,
    policy: UI,
    render: (c, out) => {
      termTone(c, out, 81, 0, 0.035, 0.3);
      termTone(c, out, 86, 0.05, 0.06, 0.3);
    },
  },
  ui_type: {
    bus: 'ui',
    dur: 0.03,
    gain: 0.35,
    policy: { maxVoices: 3, minInterval: 0.025, priority: 1 },
    variants: 4,
    render: (c, out, v) => {
      noise(c, out, { dur: 0.01, gain: 0.2, filter: 'highpass', f: 2800 + v * 400 });
      termTone(c, out, [93, 91, 89, 96][v % 4], 0, 0.01, 0.12);
    },
  },
  ui_confirm: {
    bus: 'ui',
    dur: 0.24,
    gain: 0.5,
    policy: UI,
    render: (c, out) => {
      termTone(c, out, 86, 0, 0.06, 0.32);
      termTone(c, out, 93, 0.065, 0.14, 0.32);
    },
  },
  ui_back: {
    bus: 'ui',
    dur: 0.22,
    gain: 0.5,
    policy: UI,
    render: (c, out) => {
      termTone(c, out, 93, 0, 0.06, 0.28);
      termTone(c, out, 86, 0.065, 0.11, 0.28);
    },
  },
  ui_error: {
    bus: 'ui',
    dur: 0.36,
    gain: 0.5,
    policy: UI,
    render: (c, out) => {
      // 같은 단말기 목소리를 낮게, 반음 부딪힘으로
      termTone(c, out, 62, 0, 0.12, 0.4);
      termTone(c, out, 61, 0.16, 0.15, 0.4);
    },
  },
  /** 외계 비행체 탐지 경보: 단말기 목소리로 오르내리는 경보 + 낮은 맥박 (전투음이 없는 지휘소에서도 앞에 나오게) */
  alarm_ufo: {
    bus: 'ui',
    alert: true,
    dur: 1.7,
    gain: 0.7,
    policy: CRITICAL,
    render: (c, out) => {
      for (let i = 0; i < 4; i++) {
        const t = i * 0.38;
        termTone(c, out, 81, t, 0.17, 0.42);
        termTone(c, out, 84, t + 0.19, 0.17, 0.42);
        tone(c, out, { f: 73, f2: 55, t, dur: 0.3, gain: 0.25 });
      }
    },
  },
  // ─── 지휘소 요격 연출 (결정 88, scramble.ts) [잠정]. 화면이 audio.cue(id) 로 부른다 ───
  /** 레이더 빔 한 바퀴마다 (약 2.4초). 오래 되풀이되므로 클릭음보다 작게 */
  scan_sweep: { bus: 'ui', dur: 0.2, gain: 0.09, policy: { maxVoices: 1, minInterval: 0.5, priority: 0 }, render: scanSweep },
  /** 비행체가 레이더에 처음 걸림. 바로 뒤에 alarm_ufo 가 이어진다 */
  contact_blip: { bus: 'ui', dur: 0.6, gain: 0.5, policy: { maxVoices: 1, minInterval: 0.3, priority: 2 }, render: contactBlip },
  /** 격납고 발진. 편대가 여럿이어도 한 번 */
  scramble: { bus: 'sfx', dur: 1.6, gain: 0.3, duck: 0.5, policy: { maxVoices: 1, minInterval: 0.5, priority: 2 }, render: scrambleLaunch },
  /** 지구본 위 비행 2.5초 */
  intercept_approach: { bus: 'sfx', dur: 2.5, gain: 0.25, policy: { maxVoices: 1, minInterval: 0.5, priority: 2 }, render: interceptApproach },
  /** 비행체와 만나는 순간. 바로 뒤에 공중전 음악이 시작된다 */
  intercept_engage: { bus: 'sfx', dur: 0.8, gain: 0.5, duck: 0.4, policy: { maxVoices: 1, minInterval: 0.3, priority: 2 }, render: interceptEngage },
  /** 귀환 장면에서 요격기를 잃음. 공중전의 craft_crash 보다 훨씬 작고 짧다 */
  signal_lost: { bus: 'sfx', dur: 0.75, gain: 0.6, duck: 0.3, policy: { maxVoices: 1, minInterval: 0.3, priority: 2 }, render: signalLost },
  /** 미션 발생 알림 */
  alarm_mission: {
    bus: 'ui',
    alert: true,
    dur: 0.8,
    gain: 0.6,
    policy: CRITICAL,
    render: (c, out) => {
      for (let i = 0; i < 3; i++) termTone(c, out, 86, i * 0.12, 0.07, 0.36);
      termTone(c, out, 93, 0.38, 0.3, 0.36);
    },
  },
  /** 월말 보고 수신 (전신 인자음 + 단말기 화음) */
  alarm_report: {
    bus: 'ui',
    alert: true,
    dur: 1.3,
    gain: 0.55,
    policy: CRITICAL,
    render: (c, out) => {
      for (let i = 0; i < 12; i++) noise(c, out, { t: i * 0.04 + (i % 3) * 0.006, dur: 0.015, gain: 0.2, filter: 'highpass', f: 2500 });
      termTone(c, out, 81, 0.55, 0.12, 0.3);
      termChord(c, out, [74, 81, 86], 0.68, 0.55, 0.12);
    },
  },
  /** 연구 완료: 단말기 4음 오름 + 맑은 끝 울림 */
  research_done: {
    bus: 'ui',
    alert: true,
    dur: 1.4,
    gain: 0.6,
    policy: CRITICAL,
    render: (c, out) => {
      [74, 77, 81, 86].forEach((m, i) => termTone(c, out, m, i * 0.09, 0.1, 0.3));
      termChord(c, out, [81, 86], 0.36, 0.9, 0.12);
      bell(c, out, midiToHz(98), 0.36, 0.8, 0.05);
    },
  },
  /** 건설·제작 완료: 쇠붙이 부딪힘 + 단말기 두 음 + 끝 울림 */
  build_done: {
    bus: 'ui',
    alert: true,
    dur: 1.3,
    gain: 0.6,
    policy: CRITICAL,
    render: (c, out) => {
      noise(c, out, { dur: 0.08, gain: 0.4, filter: 'bandpass', f: 900, q: 5 });
      tone(c, out, { f: 140, f2: 70, dur: 0.2, gain: 0.25 });
      termTone(c, out, 81, 0.25, 0.09, 0.3);
      termTone(c, out, 86, 0.35, 0.12, 0.3);
      termChord(c, out, [74, 81, 86], 0.47, 0.75, 0.11);
    },
  },
  /** 진급: 단말기 5음 오름 + 따뜻한 금관 화음 */
  promotion: {
    bus: 'ui',
    alert: true,
    dur: 1.8,
    gain: 0.6,
    policy: CRITICAL,
    render: (c, out) => {
      [74, 77, 81, 84, 86].forEach((m, i) => termTone(c, out, m, i * 0.08, 0.09, 0.28));
      stab(c, out, [62, 69, 74, 77], 0.42, 1.2, 0.11, 0.55);
      termChord(c, out, [86, 93], 0.42, 1.1, 0.1);
    },
  },
  /** 구조 성공 (결정 50 대비): 단말기 계열의 밝은 장조 끝 (D 장조 3화음) */
  rescue: {
    bus: 'ui',
    alert: true,
    dur: 1.6,
    gain: 0.6,
    policy: CRITICAL,
    render: (c, out) => {
      [74, 78, 81].forEach((m, i) => termTone(c, out, m, i * 0.11, 0.12, 0.3));
      termChord(c, out, [74, 78, 81, 86], 0.36, 1.1, 0.12);
      bell(c, out, midiToHz(90), 0.36, 0.9, 0.05);
    },
  },
  /** 전사자 추모: 낮은 종 한 번과 단조 울림 */
  memorial: {
    bus: 'ui',
    dur: 3.2,
    gain: 0.5,
    policy: CRITICAL,
    render: (c, out) => {
      bell(c, out, 196, 0, 3.0, 0.25);
      tone(c, out, { f: 98, dur: 2.8, gain: 0.15, attack: 0.4 });
      tone(c, out, { f: 116.54, dur: 2.8, gain: 0.12, attack: 0.4 });
    },
  },
  // 규칙 개편의 새 소리 (분대 스킬·지휘 명령·기갑·감응·병과): skills.ts
  ...SKILL_SOUNDS,
} satisfies Record<string, SoundDef>;

export type SoundId = keyof typeof SOUNDS;

export function isSoundId(id: string): id is SoundId {
  return Object.prototype.hasOwnProperty.call(SOUNDS, id);
}

/** UI 소리를 먼저 굽는다 (첫 클릭 반응이 빨라지도록) */
export const RENDER_ORDER: SoundId[] = (Object.keys(SOUNDS) as SoundId[]).sort(
  (a, b) => (SOUNDS[a].bus === 'ui' ? 0 : 1) - (SOUNDS[b].bus === 'ui' ? 0 : 1),
);
