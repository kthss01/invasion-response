// 타격감 소리 (결정 52): 사격·착탄·처치·폭발을 "어택(순간 파열) · 몸통(무게) · 저역 충격 · 잔향(공간)" 층으로 겹친다.
// 총기 계열(소총·기관총·산탄총·저격총·기갑 기관포)은 층의 길이·높이·무게로, 무기 단계(재래식·레이저·펄스)는 층마다 음색 계열로 가른다.
// 맞은 대상(살·장갑·기계·보호막)과 처치 크기(일반·대형·정예), 폭발 크기(소·중·대)도 서로 다른 음색으로 낸다.
import { noise, saturator, tone } from './synth';

type Ctx = BaseAudioContext;

export type Tier = 'conventional' | 'laser' | 'pulse';
export type GunClass = 'rifle' | 'mg' | 'shotgun' | 'sniper' | 'cannon';
export type HitMaterial = 'flesh' | 'armor' | 'mech' | 'shield';

/** 변형 번호 → 음높이 배율 (±5% 안쪽) */
export const vp = (v: number): number => 1 + (v - 1) * 0.045;

/** 총기 계열별 층 모양 [잠정] */
interface GunShape {
  /** 어택 길이(초)·높이 배율 */
  crack: number;
  bright: number;
  /** 몸통 길이(초) */
  body: number;
  /** 저역 충격 시작 주파수·길이·세기 */
  subHz: number;
  sub: number;
  subGain: number;
  /** 잔향 길이(초)·세기 */
  tail: number;
  tailGain: number;
  /** 버퍼 길이(초) */
  dur: number;
}

export const GUN_SHAPE: Record<GunClass, GunShape> = {
  rifle: { crack: 0.045, bright: 1, body: 0.11, subHz: 150, sub: 0.1, subGain: 0.75, tail: 0.34, tailGain: 0.16, dur: 0.45 },
  mg: { crack: 0.04, bright: 0.82, body: 0.13, subHz: 112, sub: 0.14, subGain: 0.95, tail: 0.26, tailGain: 0.14, dur: 0.38 },
  shotgun: { crack: 0.07, bright: 0.7, body: 0.28, subHz: 92, sub: 0.22, subGain: 1, tail: 0.55, tailGain: 0.22, dur: 0.72 },
  sniper: { crack: 0.03, bright: 1.3, body: 0.2, subHz: 125, sub: 0.18, subGain: 0.9, tail: 1.05, tailGain: 0.28, dur: 1.2 },
  // 기갑병의 기관포 (18 문서 5절): 기관총보다 어둡고 낮고 굵다. 초당 8~10발이 이어지므로 셋이 겹쳐도 다 들어가게 짧게
  cannon: { crack: 0.05, bright: 0.5, body: 0.14, subHz: 78, sub: 0.15, subGain: 1, tail: 0.13, tailGain: 0.1, dur: 0.23 },
};

/** 어택: 첫 수 ms 의 파열. 단계마다 음색 계열이 다르다 */
function attack(c: Ctx, out: AudioNode, tier: Tier, s: GunShape, p: number, cls: GunClass): void {
  if (tier === 'conventional') {
    const sat = saturator(c, 2.6);
    sat.connect(out);
    noise(c, sat, { dur: s.crack, gain: 0.95, filter: 'bandpass', f: 2600 * s.bright * p, q: 0.7 });
    noise(c, out, { dur: 0.006, gain: 0.5, filter: 'highpass', f: 5000 }); // 날카로운 첫 딸깍
    if (cls === 'sniper') noise(c, out, { dur: 0.03, gain: 0.9, filter: 'highpass', f: 3000 }); // 초음속 파열
    if (cls === 'shotgun') {
      // 산탄: 여러 알이 몇 ms 차로 터진다
      noise(c, sat, { t: 0.004, dur: s.crack * 0.8, gain: 0.6, filter: 'bandpass', f: 1900 * p, q: 0.8 });
      noise(c, sat, { t: 0.009, dur: s.crack * 0.7, gain: 0.5, filter: 'bandpass', f: 3100 * p, q: 0.8 });
    }
  } else if (tier === 'laser') {
    // 레이저: 아주 짧은 고음 처프 + 딸깍 (빛이 튀는 느낌)
    tone(c, out, { type: 'sine', f: 5200 * s.bright * p, f2: 1800 * p, dur: 0.025, gain: 0.32 });
    noise(c, out, { dur: 0.008, gain: 0.35, filter: 'highpass', f: 6500 });
  } else {
    // 펄스: 지직거리는 방전 + 사각파 탁
    noise(c, out, { dur: 0.035, gain: 0.7, filter: 'bandpass', f: 3400 * p, q: 1.1, crackle: 70 * p });
    tone(c, out, { type: 'square', f: 900 * s.bright * p, f2: 260, dur: 0.03, gain: 0.18, lp: 3200 });
  }
}

/** 몸통: 소리의 무게. 단계마다 재질이 다르다 */
function body(c: Ctx, out: AudioNode, tier: Tier, s: GunShape, p: number, cls: GunClass): void {
  if (tier === 'conventional') {
    const sat = saturator(c, 2);
    sat.connect(out);
    noise(c, sat, { dur: s.body, gain: 0.75, filter: 'lowpass', f: (cls === 'cannon' ? 1300 : 2200) * p, f2: 280 });
  } else if (tier === 'laser') {
    const f = cls === 'sniper' ? 2700 : cls === 'shotgun' ? 1400 : cls === 'mg' ? 1300 : cls === 'cannon' ? 700 : 1900;
    tone(c, out, { type: 'sawtooth', f: f * p, f2: f * 0.22 * p, dur: s.body * 1.15, gain: 0.3, lp: 4800 });
    tone(c, out, { type: 'sine', f: f * 2 * p, f2: f * 0.33 * p, dur: s.body * 0.8, gain: 0.14 });
    if (cls === 'shotgun') tone(c, out, { type: 'sawtooth', f: 950 * p, f2: 180, dur: s.body, gain: 0.22, lp: 3000, detune: 12 });
  } else {
    const f = cls === 'sniper' ? 130 : cls === 'shotgun' ? 170 : cls === 'mg' ? 230 : cls === 'cannon' ? 120 : 240;
    tone(c, out, { type: 'square', f: f * p, f2: f * 0.4 * p, dur: s.body * 1.2, gain: 0.2, lp: 2200 });
    noise(c, out, { dur: s.body, gain: 0.32, filter: 'bandpass', f: 1500, q: 1.2, crackle: 45 * p });
  }
}

/** 저역 충격: 묵직함의 핵심. 모든 단계에 깔고 단계마다 세기만 다르게 */
function punch(c: Ctx, out: AudioNode, tier: Tier, s: GunShape, p: number): void {
  const k = tier === 'conventional' ? 1 : tier === 'pulse' ? 0.9 : 0.55;
  tone(c, out, { f: s.subHz * p, f2: 38, dur: s.sub, gain: s.subGain * k, attack: 0.001 });
  if (tier === 'pulse') tone(c, out, { f: 60 * p, f2: 35, dur: s.sub * 1.3, gain: 0.35 });
}

/** 잔향: 공간. 재래식은 주변 반사, 레이저는 맑은 울림, 펄스는 전기 웅웅 */
function tail(c: Ctx, out: AudioNode, tier: Tier, s: GunShape, p: number, cls: GunClass): void {
  if (tier === 'conventional') {
    // 바깥 반사: 조금 늦게, 낮고 어둡게 퍼진다
    noise(c, out, { t: 0.025, dur: s.tail, gain: s.tailGain, filter: 'bandpass', f: 650 * p, f2: 250, q: 0.8, attack: 0.02 });
    if (cls === 'sniper') noise(c, out, { t: 0.16, dur: s.tail * 0.7, gain: s.tailGain * 0.6, filter: 'lowpass', f: 900, f2: 200, attack: 0.03 }); // 먼 메아리
  } else if (tier === 'laser') {
    const f = cls === 'sniper' ? 3100 : 2300;
    tone(c, out, { type: 'sine', f: f * p, dur: s.tail, gain: s.tailGain * 0.35, attack: 0.01 });
    tone(c, out, { type: 'sine', f: f * 1.5 * p, dur: s.tail * 0.7, gain: s.tailGain * 0.2, attack: 0.01, detune: 9 });
  } else {
    tone(c, out, { type: 'sawtooth', f: 55 * p, dur: s.tail, gain: s.tailGain * 0.5, lp: 420, attack: 0.01 });
    noise(c, out, { t: 0.02, dur: s.tail * 0.6, gain: s.tailGain * 0.35, filter: 'bandpass', f: 2400, q: 1.5, crackle: 31 });
  }
}

/** 사격 한 발: 어택 + 몸통 + 저역 + 잔향 */
export function gunShot(c: Ctx, out: AudioNode, cls: GunClass, tier: Tier, v: number): void {
  const s = GUN_SHAPE[cls];
  const p = vp(v);
  attack(c, out, tier, s, p, cls);
  body(c, out, tier, s, p, cls);
  punch(c, out, tier, s, p);
  tail(c, out, tier, s, p, cls);
  if (cls === 'shotgun' && tier === 'conventional') {
    // 펌프 장전음
    noise(c, out, { t: 0.32, dur: 0.025, gain: 0.22, filter: 'bandpass', f: 3200, q: 2 });
    noise(c, out, { t: 0.4, dur: 0.03, gain: 0.26, filter: 'bandpass', f: 2400, q: 2 });
  }
  if (cls === 'cannon') {
    // 굵은 몸통: 작은 스피커에서도 '낮고 굵다'가 남게 저역 충격 위에 150Hz 안팎을 채운다
    tone(c, out, { type: 'triangle', f: 215 * p, f2: 92, dur: 0.12, gain: 0.7 });
    // 큰 노리쇠가 되돌아와 닫힌다: 단계가 달라도 같은 기관포로 들리게 하는 표지
    noise(c, out, { t: 0.055, dur: 0.02, gain: 0.35, filter: 'bandpass', f: 1100 * p, q: 2 });
    tone(c, out, { type: 'triangle', t: 0.055, f: 420 * p, dur: 0.06, gain: 0.25 });
  }
}

// ─── 착탄: 맞은 대상의 재질 ───

/** 살: 질척한 둔탁음 (저역 쿵 + 젖은 잡음) */
function fleshHit(c: Ctx, out: AudioNode, p: number): void {
  tone(c, out, { f: 135 * p, f2: 55, dur: 0.07, gain: 0.55 });
  noise(c, out, { dur: 0.06, gain: 0.5, filter: 'bandpass', f: 900 * p, f2: 380, q: 2.2 });
  noise(c, out, { t: 0.01, dur: 0.05, gain: 0.25, filter: 'lowpass', f: 1600 * p, f2: 500 });
}

/** 장갑: 단단한 금속 판 (높은 공명 둘 + 딸깍) */
function armorHit(c: Ctx, out: AudioNode, p: number): void {
  noise(c, out, { dur: 0.012, gain: 0.55, filter: 'highpass', f: 3500 });
  tone(c, out, { type: 'triangle', f: 2150 * p, dur: 0.11, gain: 0.2 });
  tone(c, out, { type: 'sine', f: 3530 * p, dur: 0.08, gain: 0.12 });
  tone(c, out, { f: 190 * p, f2: 90, dur: 0.05, gain: 0.35 });
}

/** 기계: 둔한 금속통 덜컹 (비화성 부분음) */
function mechHit(c: Ctx, out: AudioNode, p: number): void {
  tone(c, out, { type: 'triangle', f: 780 * p, dur: 0.09, gain: 0.22 });
  tone(c, out, { type: 'triangle', f: 1270 * p, dur: 0.07, gain: 0.15 });
  noise(c, out, { dur: 0.05, gain: 0.4, filter: 'bandpass', f: 1600 * p, q: 1.5 });
  tone(c, out, { f: 160 * p, f2: 80, dur: 0.05, gain: 0.3 });
}

/** 보호막: 에너지 막에 튕기는 지글거림 (위로 쓸리는 대역 잡음 + 맑은 음) */
function shieldHit(c: Ctx, out: AudioNode, p: number): void {
  noise(c, out, { dur: 0.09, gain: 0.45, filter: 'bandpass', f: 1800 * p, f2: 4200 * p, q: 3, crackle: 90 });
  tone(c, out, { type: 'sine', f: 1180 * p, f2: 1500 * p, dur: 0.12, gain: 0.16, attack: 0.005 });
}

export function hitSound(c: Ctx, out: AudioNode, m: HitMaterial, v: number): void {
  const p = vp(v);
  if (m === 'flesh') fleshHit(c, out, p);
  else if (m === 'armor') armorHit(c, out, p);
  else if (m === 'mech') mechHit(c, out, p);
  else shieldHit(c, out, p);
}

// ─── 처치 ───

/** 일반 처치: 짧게 무너지는 소리 (낮아지는 비명형 톱니 + 바스러짐) */
export function killSmall(c: Ctx, out: AudioNode, v: number): void {
  const p = vp(v);
  tone(c, out, { type: 'sawtooth', f: 430 * p, f2: 70, dur: 0.2, gain: 0.3, lp: 1400 });
  noise(c, out, { dur: 0.15, gain: 0.35, filter: 'bandpass', f: 950 * p, f2: 300, q: 2 });
  tone(c, out, { f: 120 * p, f2: 45, dur: 0.12, gain: 0.45 });
  noise(c, out, { t: 0.04, dur: 0.12, gain: 0.12, filter: 'highpass', f: 3000, crackle: 40 }); // 파편
}

/** 대형 처치: 무거운 몸이 쓰러지는 쿵 + 긴 저역 */
export function killBig(c: Ctx, out: AudioNode, v: number): void {
  const p = vp(v);
  tone(c, out, { type: 'sawtooth', f: 260 * p, f2: 36, dur: 0.45, gain: 0.42, lp: 900 });
  tone(c, out, { f: 95 * p, f2: 30, dur: 0.38, gain: 0.85 });
  noise(c, out, { dur: 0.32, gain: 0.38, filter: 'lowpass', f: 1300, f2: 180 });
  noise(c, out, { t: 0.18, dur: 0.25, gain: 0.22, filter: 'lowpass', f: 500, f2: 120 }); // 바닥에 닿는 쿵
}

/** 정예 처치: 대형 처치 + 금속 울림 + 낮은 폭음 (보상감) */
export function killElite(c: Ctx, out: AudioNode, v: number): void {
  killBig(c, out, v);
  const p = vp(v);
  tone(c, out, { type: 'triangle', f: 1660 * p, dur: 0.7, gain: 0.12, attack: 0.004 });
  tone(c, out, { type: 'triangle', f: 2490 * p, dur: 0.5, gain: 0.07, attack: 0.004 });
  tone(c, out, { f: 62, f2: 28, dur: 0.6, gain: 0.7 });
  noise(c, out, { t: 0.05, dur: 0.6, gain: 0.18, filter: 'bandpass', f: 500, f2: 160, q: 0.7 });
}

// ─── 폭발 크기 ───

export type BlastSize = 'small' | 'medium' | 'large';

/** 폭발: 크기에 따라 길이·저역·파편·잔향이 커진다 */
export function blast(c: Ctx, out: AudioNode, size: BlastSize, v: number, t0 = 0): void {
  const p = vp(v);
  const k = size === 'small' ? 0.55 : size === 'medium' ? 1 : 1.5;
  const sat = saturator(c, 3);
  sat.connect(out);
  // 어택: 압력파
  noise(c, sat, { t: t0, dur: 0.05 * k, gain: 1, filter: 'lowpass', f: 5000 * p });
  // 몸통: 쓸려 내려가는 폭풍
  noise(c, sat, { t: t0, dur: 0.9 * k, gain: 0.9, filter: 'lowpass', f: 2400 * p, f2: 110 });
  // 저역 충격
  tone(c, out, { t: t0, f: (size === 'small' ? 120 : 92) * p, f2: 26, dur: 0.6 * k, gain: 1 });
  // 파편
  noise(c, out, { t: t0 + 0.05, dur: 0.45 * k, gain: 0.18 * k, filter: 'highpass', f: 2600, crackle: 23 });
  if (size !== 'small') {
    // 잔향: 멀리 굴러가는 우르릉
    noise(c, out, { t: t0 + 0.12, dur: 1.1 * k, gain: 0.28, filter: 'lowpass', f: 420, f2: 60, attack: 0.08 });
  }
  if (size === 'large') {
    // 2차 폭발과 무너지는 잔해
    noise(c, sat, { t: t0 + 0.35, dur: 0.6, gain: 0.55, filter: 'lowpass', f: 1400, f2: 90 });
    tone(c, out, { t: t0 + 0.35, f: 70, f2: 24, dur: 0.6, gain: 0.7 });
    noise(c, out, { t: t0 + 0.6, dur: 0.9, gain: 0.12, filter: 'bandpass', f: 1800, q: 1, crackle: 17 });
  }
}

export const BLAST_DUR: Record<BlastSize, number> = { small: 0.75, medium: 1.45, large: 2.3 };

/**
 * 폭발 반경 → 크기 [잠정]. 지금 수치(balance.ts): 로켓 일제 사격 85(6발이 연달아 터지므로 소),
 * 수류탄 90·외계 수류탄 약 103(중), 개량으로 커진 로켓·그 이상(105~)은 대.
 */
export const BLAST_EDGES = { medium: 88, large: 105 } as const;
export function blastSize(radius: number | undefined): BlastSize {
  if (radius === undefined) return 'medium';
  if (radius < BLAST_EDGES.medium) return 'small';
  if (radius < BLAST_EDGES.large) return 'medium';
  return 'large';
}
