// 환경음 (결정 52): 장소마다 깔리는 배경 소리(바람·화재·기계 웅웅)와 가끔 들리는 먼 사건(사이렌·금속 삐걱·외계 맥동).
// 모두 코드로 합성한다. 바닥 소리는 끊김 없이 도는 노드로, 먼 사건은 결정적인 난수로 시각을 정해 미리 예약한다.
// 장소 ID 는 전장 지형(battlefield-art, terrain/places.ts)의 장소 이름을 받아 다섯 갈래로 묶는다 [잠정]:
// suburb·downtown → city, industrial·research → industrial, crash·debris → crash, forest·farmland → wild, outpost·nest·source → alien. 기지(base)·지휘소(command)는 화면 모드로 정한다.
import { noiseBuffer, noise, tone } from './synth';

type Ctx = BaseAudioContext;

export type SiteId = 'city' | 'industrial' | 'wild' | 'crash' | 'alien' | 'base' | 'command';
export const SITES: readonly SiteId[] = ['city', 'industrial', 'wild', 'crash', 'alien', 'base', 'command'];

/** 장소 이름 별칭 (전장 지형 쪽 ID 가 달라도 받는다) [잠정] */
const ALIAS: Record<string, SiteId> = {
  city: 'city',
  urban: 'city',
  town: 'city',
  suburb: 'city',
  downtown: 'city',
  forest: 'wild',
  farmland: 'wild',
  farm: 'wild',
  industrial: 'industrial',
  factory: 'industrial',
  research: 'industrial',
  wild: 'wild',
  outpost: 'alien',
  nest: 'alien',
  source: 'alien',
  crash: 'crash',
  crashsite: 'crash',
  wreck: 'crash',
  debris: 'crash',
  ufo: 'crash',
  alien: 'alien',
  facility: 'alien',
  base: 'base',
  hangar: 'base',
  command: 'command',
};

export function siteOf(id: string | null | undefined): SiteId | null {
  if (!id) return null;
  const k = id.toLowerCase().replace(/[^a-z]/g, '');
  if (ALIAS[k]) return ALIAS[k];
  for (const [a, s] of Object.entries(ALIAS)) if (k.includes(a)) return s;
  return null;
}

/** 바닥 소리: 반복 잡음 → 필터 → 느린 흔들림 음량 */
interface BedDef {
  filter: BiquadFilterType;
  f: number;
  q?: number;
  gain: number;
  /** 음량 흔들림 주기(초)·깊이(0~1) */
  lfo?: [number, number];
}

/** 지속음 (웅웅) */
interface HumDef {
  f: number;
  gain: number;
  type?: OscillatorType;
  detune?: number;
}

/** 가끔 들리는 먼 사건 */
interface EventDef {
  /** 평균 간격(초), 실제 간격은 0.5~1.5배 */
  every: number;
  play: (c: Ctx, out: AudioNode, t: number, r: () => number) => void;
}

interface SiteDef {
  beds: readonly BedDef[];
  hums: readonly HumDef[];
  events: readonly EventDef[];
}

/** 장소별 구성 [잠정]. 음량은 전투 소리 아래 −30dB 안팎에 깔리도록 작게 */
export const SITE_DEFS: Record<SiteId, SiteDef> = {
  // 도시: 빈 거리의 바람, 먼 사이렌, 무너지는 잔해
  city: {
    beds: [
      { filter: 'lowpass', f: 450, gain: 0.05, lfo: [11, 0.5] },
      { filter: 'bandpass', f: 1800, q: 0.7, gain: 0.008, lfo: [7, 0.6] },
    ],
    hums: [{ f: 55, gain: 0.012 }],
    events: [
      {
        every: 18,
        play: (c, out, t, r) => {
          // 먼 사이렌: 오르내리는 음, 고역을 깎아 멀리
          const f = 560 + r() * 80;
          for (let i = 0; i < 3; i++) tone(c, out, { type: 'triangle', f, f2: f * 1.45, t: t + i * 1.4, dur: 1.4, gain: 0.012, attack: 0.6, lp: 1600 });
        },
      },
      {
        every: 9,
        play: (c, out, t, r) => {
          // 잔해가 무너지는 달그락
          for (let i = 0; i < 5; i++) noise(c, out, { t: t + i * (0.06 + r() * 0.1), dur: 0.08, gain: 0.03, filter: 'bandpass', f: 900 + r() * 1500, q: 2 });
          noise(c, out, { t, dur: 1.2, gain: 0.025, filter: 'lowpass', f: 300, f2: 90, attack: 0.1 });
        },
      },
    ],
  },
  // 산업 구역·연구 단지: 멈추지 않은 기계의 낮은 웅웅, 증기 쉬익, 바람에 삐걱이는 금속, 먼 쇠 부딪힘
  industrial: {
    beds: [
      { filter: 'lowpass', f: 260, gain: 0.04, lfo: [10, 0.3] },
      { filter: 'bandpass', f: 2400, q: 1.5, gain: 0.004, lfo: [6, 0.8] },
    ],
    hums: [
      { f: 50, gain: 0.016, type: 'triangle' },
      { f: 100, gain: 0.006 },
      { f: 151, gain: 0.003, detune: 8 },
    ],
    events: [
      {
        every: 8,
        play: (c, out, t, r) => {
          // 바람에 삐걱이는 철판
          const f = 210 + r() * 90;
          tone(c, out, { type: 'sawtooth', f, f2: f * 1.15, t, dur: 0.9, gain: 0.01, attack: 0.25, lp: 900 });
          tone(c, out, { type: 'sine', f: f * 3.1, f2: f * 3.4, t, dur: 0.8, gain: 0.004, attack: 0.25 });
        },
      },
      {
        every: 13,
        play: (c, out, t) => noise(c, out, { t, dur: 1.6, gain: 0.025, filter: 'highpass', f: 3000, f2: 5000, attack: 0.15 }), // 증기 쉬익
      },
      {
        every: 10,
        play: (c, out, t, r) => {
          // 먼 쇠 부딪힘 (울림이 남는다)
          noise(c, out, { t, dur: 0.05, gain: 0.04, filter: 'bandpass', f: 1300 + r() * 600, q: 6 });
          tone(c, out, { f: 640 + r() * 200, t, dur: 0.7, gain: 0.006 });
        },
      },
    ],
  },
  // 숲·농지: 나뭇잎 바람, 풀벌레, 가끔 새·먼 개 짖음 대신 낮은 새 울음
  wild: {
    beds: [
      { filter: 'bandpass', f: 1200, q: 0.5, gain: 0.02, lfo: [8, 0.7] },
      { filter: 'lowpass', f: 300, gain: 0.03, lfo: [13, 0.4] },
    ],
    hums: [],
    events: [
      {
        every: 2.5,
        play: (c, out, t, r) => {
          // 풀벌레: 빠르게 떠는 높은 음 몇 번
          const f = 4200 + r() * 1200;
          for (let i = 0; i < 6; i++) tone(c, out, { f, t: t + i * 0.045, dur: 0.025, gain: 0.004 });
        },
      },
      {
        every: 12,
        play: (c, out, t, r) => {
          // 새 울음 두 번 (내려오는 휘파람)
          const f = 1900 + r() * 600;
          tone(c, out, { f, f2: f * 0.7, t, dur: 0.18, gain: 0.008 });
          tone(c, out, { f: f * 1.05, f2: f * 0.72, t: t + 0.26, dur: 0.2, gain: 0.007 });
        },
      },
    ],
  },
  // 추락지: 타닥거리는 불, 식어 가며 삐걱이는 선체, 튀는 불꽃
  crash: {
    beds: [
      { filter: 'highpass', f: 2500, gain: 0.012, lfo: [3, 0.6] },
      { filter: 'lowpass', f: 350, gain: 0.04, lfo: [9, 0.4] },
    ],
    hums: [{ f: 48, gain: 0.01, type: 'triangle' }],
    events: [
      {
        every: 1.2,
        play: (c, out, t, r) => noise(c, out, { t, dur: 0.03 + r() * 0.04, gain: 0.03 + r() * 0.03, filter: 'bandpass', f: 1800 + r() * 2500, q: 3 }), // 불 타닥
      },
      {
        every: 10,
        play: (c, out, t, r) => {
          // 금속 삐걱: 느리게 미끄러지는 낮은 음
          const f = 150 + r() * 60;
          tone(c, out, { type: 'sawtooth', f, f2: f * 0.82, t, dur: 1.6, gain: 0.014, attack: 0.3, lp: 700 });
          tone(c, out, { type: 'sine', f: f * 2.3, f2: f * 1.9, t, dur: 1.4, gain: 0.006, attack: 0.3 });
        },
      },
      {
        every: 7,
        play: (c, out, t, r) => {
          // 전기 불꽃
          for (let i = 0; i < 4; i++) noise(c, out, { t: t + i * 0.05 * r(), dur: 0.025, gain: 0.025, filter: 'highpass', f: 5000, crackle: 80 });
        },
      },
    ],
  },
  // 외계 시설: 맥놀이 웅웅, 높게 떠는 휘파람, 가끔 오르는 외계 맥동
  alien: {
    beds: [{ filter: 'bandpass', f: 700, q: 3, gain: 0.012, lfo: [5, 0.7] }],
    hums: [
      { f: 73, gain: 0.02 },
      { f: 73.6, gain: 0.02 },
      { f: 146.5, gain: 0.008, type: 'triangle' },
      { f: 2210, gain: 0.0025, detune: 12 },
    ],
    events: [
      {
        every: 6,
        play: (c, out, t, r) => {
          // 외계 맥동: 오르는 사각파 처프 셋
          const f = 300 + r() * 200;
          for (let i = 0; i < 3; i++) tone(c, out, { type: 'square', f: f * (1 + i * 0.25), f2: f * (1.6 + i * 0.25), t: t + i * 0.18, dur: 0.16, gain: 0.006, lp: 1800 });
        },
      },
      {
        every: 14,
        play: (c, out, t) => tone(c, out, { f: 41, f2: 36, t, dur: 2.5, gain: 0.05, attack: 0.8 }), // 깊은 진동
      },
    ],
  },
  // 기지: 환기 장치, 전기 웅웅, 먼 기계 소리, 가끔 문 열리는 쉬익
  base: {
    beds: [{ filter: 'bandpass', f: 320, q: 0.8, gain: 0.03, lfo: [13, 0.15] }],
    hums: [
      { f: 60, gain: 0.01 },
      { f: 120, gain: 0.005 },
    ],
    events: [
      {
        every: 11,
        play: (c, out, t, r) => {
          // 먼 기계 쿵·철컥
          tone(c, out, { f: 90 + r() * 30, f2: 50, t, dur: 0.25, gain: 0.03 });
          noise(c, out, { t: t + 0.05, dur: 0.06, gain: 0.02, filter: 'bandpass', f: 1400, q: 2 });
        },
      },
      {
        every: 23,
        play: (c, out, t) => noise(c, out, { t, dur: 0.9, gain: 0.02, filter: 'bandpass', f: 2200, f2: 900, q: 1, attack: 0.1 }), // 문 쉬익
      },
    ],
  },
  // 지휘소: 방 공기, 단말기 신호음, 먼 무전 웅얼거림
  command: {
    beds: [{ filter: 'lowpass', f: 900, gain: 0.018, lfo: [17, 0.2] }],
    hums: [{ f: 120, gain: 0.004 }],
    events: [
      {
        every: 4,
        play: (c, out, t, r) => {
          // 단말기 신호음 (D 단조 5음 안)
          const pent = [74, 77, 79, 81, 84];
          const n = 1 + Math.floor(r() * 3);
          for (let i = 0; i < n; i++) {
            const m = pent[Math.floor(r() * pent.length)];
            tone(c, out, { type: 'sine', f: 440 * Math.pow(2, (m + 12 - 69) / 12), t: t + i * 0.09, dur: 0.06, gain: 0.006 });
          }
        },
      },
      {
        every: 9,
        play: (c, out, t, r) => {
          // 먼 무전 웅얼거림: 말소리 박자의 대역 잡음
          const syl = 4 + Math.floor(r() * 5);
          for (let i = 0; i < syl; i++) noise(c, out, { t: t + i * (0.11 + r() * 0.08), dur: 0.09, gain: 0.012, filter: 'bandpass', f: 900 + r() * 700, q: 4 });
        },
      },
    ],
  },
};

const LOOKAHEAD = 0.5;
const FADE = 1.5;

interface Active {
  site: SiteId;
  gain: GainNode;
  stoppers: (() => void)[];
  next: number[];
}

/** 장소 환경음 재생기. 음악과 같은 방식으로 앞으로 0.5초 분량의 먼 사건만 예약한다 */
export class AmbiencePlayer {
  private active: Active | null = null;
  private seed = 0x51ce;
  private timer: ReturnType<typeof setInterval> | null = null;
  private paused = false;

  constructor(
    private readonly c: BaseAudioContext,
    private readonly out: AudioNode,
    private readonly manual = false,
  ) {}

  get site(): SiteId | null {
    return this.active?.site ?? null;
  }

  private rand = (): number => {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 0x100000000;
  };

  setSite(site: SiteId | null): void {
    if ((this.active?.site ?? null) === site) return;
    const now = this.c.currentTime;
    if (this.active) {
      const old = this.active;
      old.gain.gain.cancelScheduledValues(now);
      old.gain.gain.setTargetAtTime(0, now, FADE / 4);
      for (const stop of old.stoppers) stop();
      this.active = null;
    }
    if (site) this.active = this.start(site, now);
    this.syncTimer();
  }

  setPaused(p: boolean): void {
    if (this.paused === p) return;
    this.paused = p;
    const a = this.active;
    if (a) {
      const now = this.c.currentTime;
      a.gain.gain.cancelScheduledValues(now);
      a.gain.gain.setTargetAtTime(p ? 0 : 1, now, 0.2);
      if (!p) a.next = a.next.map(() => now + 0.5);
    }
    this.syncTimer();
  }

  private syncTimer(): void {
    const want = !this.manual && this.active !== null && !this.paused;
    if (want && this.timer === null) this.timer = setInterval(() => this.tick(), 100);
    if (!want && this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private start(site: SiteId, now: number): Active {
    const c = this.c;
    const def = SITE_DEFS[site];
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.setTargetAtTime(1, now, FADE / 3);
    gain.connect(this.out);
    const stoppers: (() => void)[] = [];
    const end = now + FADE * 2;
    for (const b of def.beds) {
      const src = c.createBufferSource();
      src.buffer = noiseBuffer(c);
      src.loop = true;
      const f = c.createBiquadFilter();
      f.type = b.filter;
      f.frequency.value = b.f;
      if (b.q) f.Q.value = b.q;
      const g = c.createGain();
      g.gain.value = b.gain;
      src.connect(f).connect(g).connect(gain);
      if (b.lfo) {
        // 바람처럼 느리게 부풀었다 가라앉는다
        const lfo = c.createOscillator();
        lfo.frequency.value = 1 / b.lfo[0];
        const depth = c.createGain();
        depth.gain.value = b.gain * b.lfo[1];
        lfo.connect(depth).connect(g.gain);
        lfo.start(now);
        stoppers.push(() => lfo.stop(end));
      }
      src.start(now, this.rand());
      stoppers.push(() => src.stop(end));
    }
    for (const h of def.hums) {
      const o = c.createOscillator();
      o.type = h.type ?? 'sine';
      o.frequency.value = h.f;
      if (h.detune) o.detune.value = h.detune;
      const g = c.createGain();
      g.gain.value = h.gain;
      o.connect(g).connect(gain);
      o.start(now);
      stoppers.push(() => o.stop(end));
    }
    return { site, gain, stoppers, next: def.events.map((e) => now + e.every * (0.2 + this.rand() * 0.6)) };
  }

  /** 먼 사건 예약 (타이머 또는 수동) */
  tick(): void {
    const a = this.active;
    if (!a || this.paused) return;
    const now = this.c.currentTime;
    const def = SITE_DEFS[a.site];
    def.events.forEach((e, i) => {
      if (a.next[i] < now - 1) a.next[i] = now + 0.1; // 탭 복귀 등으로 밀렸으면 몰아서 내지 않는다
      while (a.next[i] < now + LOOKAHEAD) {
        e.play(this.c, a.gain, Math.max(now, a.next[i]), this.rand);
        a.next[i] += e.every * (0.5 + this.rand());
      }
    });
  }

  dispose(): void {
    this.setSite(null);
  }
}
