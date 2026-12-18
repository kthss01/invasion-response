// 배경 음악: 코드로 짠 스텝 시퀀서. 모든 곡은 이 저장소에서 새로 만든 단순한 진행이며 원작 음악을 흉내 내지 않는다.
// 미리 보기(lookahead) 스케줄링으로 25ms 마다 앞으로 0.15초 분량만 예약하므로 CPU 부담이 작다.
import { noise, tone } from './synth';

export type TrackId = 'base' | 'combat' | 'boss';

interface Layer {
  /** 16칸 패턴. x = 연주, o = 한 옥타브 위(베이스), . = 쉼 */
  pattern: string;
  /** 이 강도(0~1) 이상일 때만 연주 */
  min: number;
  gain: number;
}

export interface TrackDef {
  bpm: number;
  /** 마디별 화음 (MIDI 음 번호). 첫 음이 근음 */
  chords: number[][];
  pad: { gain: number; cutoff: number };
  bass?: Layer & { octave: number; /** 음 길이(칸 수), 기본 1.6 */ len?: number };
  kick?: Layer;
  snare?: Layer;
  hat?: Layer;
  tom?: Layer;
  /** 화음 구성음을 16분음표로 오르내린다 */
  arp?: Layer & { octave: number; type: OscillatorType };
  /** 확률 연주하는 단말기풍 신호음 (기지 분위기) */
  blips?: { chance: number; gain: number; octave: number };
  /** 마디 첫 박에 짧은 경보음 (보스 변주), 몇 마디마다 */
  alarmEvery?: number;
}

/** [잠정] 곡 정의. 템포·음량은 청취 확인 후 조정한다. */
export const TRACKS: Record<TrackId, TrackDef> = {
  // 기지·지휘소: 느리고 어두운 단조 울림 + 드문 단말기 신호음
  base: {
    bpm: 72,
    chords: [
      [57, 60, 64],
      [53, 57, 60],
      [50, 53, 57],
      [52, 57, 59],
    ],
    pad: { gain: 0.07, cutoff: 900 },
    bass: { pattern: 'x...............', min: 0, gain: 0.16, octave: -24, len: 16 },
    hat: { pattern: '....x.......x...', min: 0, gain: 0.025 },
    blips: { chance: 0.16, gain: 0.05, octave: 24 },
  },
  // 전투: 강도에 따라 층이 쌓이는 긴장 고조 반복
  combat: {
    bpm: 116,
    chords: [
      [50, 53, 57],
      [46, 50, 53],
      [48, 52, 55],
      [45, 49, 52],
    ],
    pad: { gain: 0.05, cutoff: 1100 },
    bass: { pattern: 'x.x.x.x.x.x.xox.', min: 0, gain: 0.16, octave: -12 },
    kick: { pattern: 'x.....x...x.....', min: 0.25, gain: 0.35 },
    hat: { pattern: 'x.x.x.x.x.x.x.x.', min: 0.4, gain: 0.03 },
    snare: { pattern: '....x.......x...', min: 0.55, gain: 0.12 },
    arp: { pattern: 'xxxxxxxxxxxxxxxx', min: 0.75, gain: 0.035, octave: 12, type: 'square' },
  },
  // 보스: 빠르고 어두운 반음 진행, 쉬지 않는 베이스와 경보 변주
  boss: {
    bpm: 132,
    chords: [
      [52, 55, 59],
      [53, 57, 60],
      [52, 55, 59],
      [50, 54, 57],
    ],
    pad: { gain: 0.05, cutoff: 1400 },
    bass: { pattern: 'xxoxxxoxxxoxxxox', min: 0, gain: 0.15, octave: -12 },
    kick: { pattern: 'x..x..x.x..x..x.', min: 0, gain: 0.38 },
    snare: { pattern: '....x.......x..x', min: 0, gain: 0.13 },
    hat: { pattern: 'xxxxxxxxxxxxxxxx', min: 0, gain: 0.022 },
    tom: { pattern: '............x.xx', min: 0.5, gain: 0.25 },
    arp: { pattern: 'x.xxx.xxx.xxx.xx', min: 0.3, gain: 0.03, octave: 12, type: 'sawtooth' },
    alarmEvery: 2,
  },
};

export function midiToHz(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}

/** 패턴 칸이 연주 칸인지 */
export function hit(layer: Layer | undefined, step: number, intensity: number): string | null {
  if (!layer || intensity < layer.min) return null;
  const ch = layer.pattern[step % layer.pattern.length];
  return ch === '.' || ch === undefined ? null : ch;
}

const LOOKAHEAD = 0.15;
const INTERVAL_MS = 25;

export class MusicPlayer {
  private track: TrackId | null = null;
  private pending: TrackId | null | undefined = undefined;
  private step = 0;
  private bar = 0;
  private nextTime = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private intensity = 0;
  private paused = false;
  /** 곡 전환 시 페이드용 */
  private readonly fader: GainNode;

  constructor(
    private readonly c: AudioContext,
    out: AudioNode,
  ) {
    this.fader = c.createGain();
    this.fader.connect(out);
  }

  get current(): TrackId | null {
    return this.pending !== undefined ? this.pending : this.track;
  }

  setIntensity(v: number): void {
    this.intensity = Math.min(1, Math.max(0, v));
  }

  /** 곡 지정. 연주 중이면 다음 마디 경계에서 바꾸고, null 이면 서서히 멈춘다. */
  play(id: TrackId | null): void {
    if (this.current === id) return;
    const now = this.c.currentTime;
    if (this.track === null || this.timer === null) {
      this.pending = undefined;
      this.begin(id, now);
      return;
    }
    if (id === null) {
      this.fadeTo(0, 1.2);
      this.pending = null;
      return;
    }
    this.pending = id;
  }

  private begin(id: TrackId | null, now: number): void {
    this.track = id;
    this.step = 0;
    this.bar = 0;
    if (id === null) {
      this.stopTimer();
      return;
    }
    this.nextTime = now + 0.05;
    this.fader.gain.cancelScheduledValues(now);
    this.fader.gain.setValueAtTime(0.0001, now);
    this.fader.gain.exponentialRampToValueAtTime(1, now + 1.5);
    this.startTimer();
  }

  private fadeTo(v: number, sec: number): void {
    const now = this.c.currentTime;
    const g = this.fader.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(0.0001, g.value), now);
    g.exponentialRampToValueAtTime(Math.max(0.0001, v), now + sec);
  }

  /** 일시정지: 예약을 멈추고 음악을 낮춘다 */
  setPaused(p: boolean): void {
    if (this.paused === p) return;
    this.paused = p;
    if (p) {
      this.fadeTo(0.0001, 0.3);
      this.stopTimer();
    } else if (this.track) {
      this.nextTime = this.c.currentTime + 0.05;
      this.fadeTo(1, 0.6);
      this.startTimer();
    }
  }

  private startTimer(): void {
    if (this.timer !== null || this.paused) return;
    this.timer = setInterval(() => this.schedule(), INTERVAL_MS);
  }

  private stopTimer(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  dispose(): void {
    this.stopTimer();
    this.fader.disconnect();
  }

  private schedule(): void {
    const now = this.c.currentTime;
    // 탭 복귀 등으로 크게 밀렸으면 지금부터 다시 잡는다 (몰아서 연주하지 않음)
    if (this.nextTime < now - 0.2) this.nextTime = now + 0.05;
    while (this.track && this.nextTime < now + LOOKAHEAD) {
      const def = TRACKS[this.track];
      const stepDur = 60 / def.bpm / 4;
      if (this.step === 0 && this.pending !== undefined) {
        const next = this.pending;
        this.pending = undefined;
        if (next === null) {
          this.track = null;
          this.stopTimer();
          return;
        }
        this.track = next;
        this.bar = 0;
        this.fadeTo(1, 0.4);
        continue;
      }
      this.playStep(def, this.nextTime, stepDur);
      this.nextTime += stepDur;
      this.step = (this.step + 1) % 16;
      if (this.step === 0) this.bar++;
    }
  }

  private playStep(def: TrackDef, t: number, stepDur: number): void {
    const c = this.c;
    const out = this.fader;
    const chord = def.chords[this.bar % def.chords.length];
    const root = chord[0];
    const k = this.intensity;
    const s = this.step;

    if (s === 0) {
      // 화음 깔개: 마디 전체를 덮는다
      const barDur = stepDur * 16;
      for (const m of chord) {
        for (const det of [-7, 7]) {
          tone(c, out, { type: 'sawtooth', f: midiToHz(m), t, dur: barDur * 1.05, gain: def.pad.gain, attack: barDur * 0.35, detune: det, lp: def.pad.cutoff });
        }
      }
      if (def.alarmEvery && this.bar % def.alarmEvery === 0) {
        tone(c, out, { type: 'square', f: midiToHz(root + 24), t, dur: stepDur * 3, gain: 0.04, lp: 2200 });
        tone(c, out, { type: 'square', f: midiToHz(root + 25), t: t + stepDur * 3, dur: stepDur * 3, gain: 0.04, lp: 2200 });
      }
    }
    const b = hit(def.bass, s, k);
    if (b && def.bass) {
      const m = root + def.bass.octave + (b === 'o' ? 12 : 0);
      tone(c, out, { type: 'sawtooth', f: midiToHz(m), t, dur: stepDur * (def.bass.len ?? 1.6), gain: def.bass.gain, attack: 0.005, lp: 420 });
    }
    if (hit(def.kick, s, k) && def.kick) tone(c, out, { f: 150, f2: 42, t, dur: 0.22, gain: def.kick.gain });
    if (hit(def.snare, s, k) && def.snare) {
      noise(c, out, { t, dur: 0.14, gain: def.snare.gain, filter: 'bandpass', f: 1900, q: 0.9 });
      tone(c, out, { type: 'triangle', f: 190, f2: 140, t, dur: 0.08, gain: def.snare.gain * 0.8 });
    }
    if (hit(def.hat, s, k) && def.hat) noise(c, out, { t, dur: 0.035, gain: def.hat.gain, filter: 'highpass', f: 7500 });
    if (hit(def.tom, s, k) && def.tom) tone(c, out, { f: 120 - (s % 4) * 12, f2: 70, t, dur: 0.25, gain: def.tom.gain });
    if (hit(def.arp, s, k) && def.arp) {
      // 화음 구성음을 오르내리는 순서 (0,1,2,1 반복)
      const order = [0, 1, 2, 1];
      const m = chord[order[s % 4]] + def.arp.octave + (s >= 8 ? 12 : 0);
      tone(c, out, { type: def.arp.type, f: midiToHz(m), t, dur: stepDur * 0.9, gain: def.arp.gain, lp: 2400 });
    }
    if (def.blips && s % 2 === 0 && Math.random() < def.blips.chance) {
      const pent = [0, 3, 5, 7, 10];
      const m = root + def.blips.octave + pent[Math.floor(Math.random() * pent.length)];
      tone(c, out, { type: 'triangle', f: midiToHz(m), t, dur: 0.12, gain: def.blips.gain });
    }
  }
}
