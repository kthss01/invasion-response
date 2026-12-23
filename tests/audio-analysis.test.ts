// 소리 측정 함수 (결정 52): 알려진 신호로 LUFS·대역·반복 주기·경보 들림 정도가 맞게 나오는지
import { describe, expect, it } from 'vitest';
import { bandShares, integratedLufs, measure, peakDb, prominenceDb, repetition, rmsDb } from '../src/audio/analysis';
import { SCENES, seeded } from '../src/audio/lab/scenes';
import { HANDLED_EVENTS } from '../src/audio/eventMap';
import { AIR_HANDLED_EVENTS } from '../src/audio/airMap';

const SR = 48000;
const sine = (f: number, amp: number, sec: number): Float32Array => {
  const x = new Float32Array(Math.round(SR * sec));
  for (let i = 0; i < x.length; i++) x[i] = amp * Math.sin((2 * Math.PI * f * i) / SR);
  return x;
};

describe('소리 측정 (analysis)', () => {
  it('1kHz 사인파: 최대 0dBFS 모노는 약 −3 LUFS, −20dBFS 는 약 −23 LUFS (BS.1770)', () => {
    expect(integratedLufs([sine(1000, 1, 3)], SR)).toBeCloseTo(-3.0, 0);
    expect(integratedLufs([sine(1000, 0.1, 3)], SR)).toBeCloseTo(-23.0, 0);
    expect(peakDb(sine(1000, 0.5, 0.1))).toBeCloseTo(-6.02, 1);
    expect(rmsDb(sine(1000, 1, 1))).toBeCloseTo(-3.01, 1);
  });

  it('대역 분포: 60Hz 는 저저역, 3kHz 는 존재감 대역에 몰린다', () => {
    const low = bandShares(sine(60, 0.5, 1), SR);
    expect(low.sub).toBeGreaterThan(0.8);
    const pres = bandShares(sine(3000, 0.5, 1), SR);
    expect(pres.presence).toBeGreaterThan(0.8);
  });

  it('반복 주기: 6초마다 같은 모양이면 6초, 반복이 없으면 null', () => {
    const rng = seeded(3);
    // 0.5초 조각 12개의 세기가 제각각인 6초 동기
    const amps = Array.from({ length: 12 }, () => 0.05 + rng());
    const motif = new Float32Array(SR * 6);
    for (let i = 0; i < motif.length; i++) motif[i] = (rng() - 0.5) * amps[Math.floor(i / (SR * 0.5))];
    const looped = new Float32Array(SR * 30);
    for (let i = 0; i < looped.length; i++) looped[i] = motif[i % motif.length];
    const r = repetition(looped, SR);
    expect(r.period).toBeCloseTo(6, 0);
    expect(r.corr).toBeGreaterThan(0.9);
    const noise = new Float32Array(SR * 30);
    for (let i = 0; i < noise.length; i++) noise[i] = (rng() - 0.5) * (0.2 + 0.8 * rng() * rng());
    expect(repetition(noise, SR).period).toBeNull();
  });

  it('경보 들림: 배경과 같은 크기를 더하면 약 0dB(K 가중으로 2kHz 가 +3dB 쯤), 10분의 1 이면 약 −20dB', () => {
    const bg = sine(500, 0.3, 2);
    const loud = bg.map((v, i) => v + 0.3 * Math.sin((2 * Math.PI * 2000 * i) / SR));
    const quiet = bg.map((v, i) => v + 0.03 * Math.sin((2 * Math.PI * 2000 * i) / SR));
    const [l] = prominenceDb(loud, bg, SR, [[0.5, 1.5]]);
    const [q] = prominenceDb(quiet, bg, SR, [[0.5, 1.5]]);
    expect(Math.abs(l)).toBeLessThan(4);
    expect(q).toBeLessThan(l - 15);
  });

  it('measure 는 모든 항목을 낸다', () => {
    const m = measure([sine(440, 0.2, 2), sine(440, 0.2, 2)], SR, { repetition: false });
    expect(Object.values(m.bands).reduce((s, v) => s + v, 0)).toBeCloseTo(1, 3);
    expect(m.lufs).toBeLessThan(0);
  });
});

describe('측정 장면 대본', () => {
  it('모든 장면이 끝까지 프레임을 만들고, 쓰는 이벤트는 연출이 아는 것이다', () => {
    for (const s of SCENES) {
      const rng = seeded(1);
      const seen = new Set<string>();
      for (let f = 0; f < s.seconds * 60; f++) {
        const fr = s.frame(f / 60, 1 / 60, rng, true);
        for (const e of fr.run?.events ?? []) seen.add(`run:${e.type}`);
        for (const e of fr.air?.events ?? []) seen.add(`air:${e.type}`);
      }
      for (const k of seen) {
        const [kind, type] = k.split(':');
        expect(kind === 'run' ? HANDLED_EVENTS : AIR_HANDLED_EVENTS, `${s.id} ${type}`).toContain(type);
      }
      for (const [t] of s.alerts) expect(t).toBeLessThan(s.seconds);
    }
  });
});
