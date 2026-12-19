// 대원 음성 (분대 설계 12.11, 결정 46) [잠정]: 장전 외침이 뜰 때 브라우저 내장 음성 합성(Web Speech API)으로 실제 목소리를 낸다.
// 외부 음성 파일은 쓰지 않는다. 음성 합성 소리는 Web Audio 그래프를 지나지 않으므로, 무전 느낌은 앞뒤에 얹는 무전 잡음으로 낸다.
// - 동시 음성 1개, 대원당 간격은 장전 외침과 같다(SHOUT_REPEAT_GAP).
// - 한국어 음성이 없으면 영어 음성으로 같은 뜻의 짧은 영어 외침을 낸다("리로드!" 를 영어로 말하는 셈). 음성이 하나도 없으면 무전 잡음만.
// - 사용자 입력으로 소리가 풀린 뒤(AudioContext running)에만 말한다(브라우저 자동 재생 정책).

/** speechSynthesis 에서 쓰는 부분만 (테스트에서 가짜로 바꾼다) */
export interface SpeechLike {
  speak(u: UtteranceLike): void;
  cancel(): void;
  getVoices(): readonly VoiceLike[];
  addEventListener?(type: 'voiceschanged', fn: () => void): void;
}

export interface VoiceLike {
  readonly name: string;
  readonly lang: string;
  readonly localService?: boolean;
}

/** SpeechSynthesisUtterance 에서 쓰는 부분만 */
export interface UtteranceLike {
  text: string;
  lang: string;
  voice: VoiceLike | null;
  pitch: number;
  rate: number;
  volume: number;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

export interface VoiceDeps {
  /** 음성 합성. 지원하지 않는 브라우저면 null */
  synth: SpeechLike | null;
  makeUtterance: ((text: string) => UtteranceLike) | null;
  /** 초 단위 현재 시각 */
  now(): number;
  /** 무전 잡음 등 효과음 재생 */
  play(id: 'radio_open' | 'radio_close'): void;
  /** 음성 음량 0~1 (전체 × 효과음, 음소거면 0) */
  volume(): number;
  /** 소리가 풀렸는가 (첫 사용자 입력 뒤) */
  unlocked(): boolean;
  /** 대원 음성 설정 */
  enabled(): boolean;
  /** 대원당 다시 말하기까지 최소 간격(초) */
  repeatGap(): number;
}

/** 말하기 결과: spoken = 음성, radioOnly = 음성 대신 무전 잡음만(음성 꺼짐·미지원), skipped = 제한에 걸려 아무것도 내지 않음 */
export type SayResult = 'spoken' | 'radioOnly' | 'skipped';

/** 한국어 음성이 없을 때 쓸 영어 외침. 모르는 문구는 "Reloading!" */
export const ENGLISH_LINES: Readonly<Record<string, string>> = {
  '리로드!': 'Reload!',
  '장전!': 'Reloading!',
  '장전.': 'Reloading.',
  '재장전!': 'Reloading!',
  '탄창 교체!': 'Changing mag!',
  '탄창 비었다!': "I'm empty!",
  '재장전, 엄호 바람!': 'Reloading, cover me!',
  '장전 중!': 'Loading!',
  '산탄 넣는다!': 'Loading shells!',
  '장전, 잠깐만!': 'Reloading, hold on!',
  '탄띠 교체!': 'Changing belt!',
  '탄띠 간다, 엄호!': 'Belt change, cover me!',
  '기관총 장전!': 'Reloading the gun!',
  '탄창 교체, 조준 유지.': 'Changing mag, stay on target.',
  '엄호한다!': 'Covering!',
};

/** 음성 한 번이 끝났다는 신호가 오지 않을 때(일부 브라우저 버그) 이 시간이 지나면 다음 음성을 허용한다 */
const BUSY_TIMEOUT = 3;

/** 대원 index → 0~1 두 값 (목소리 높낮이·속도) */
export function voiceTraits(index: number): { pitch: number; rate: number } {
  let h = Math.imul(index + 1, 0x9e3779b1) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  const a = (h & 0xffff) / 0xffff;
  const b = (h >>> 16) / 0xffff;
  // 높낮이 0.75~1.25, 속도 1.05~1.35 (외침이라 조금 빠르게)
  return { pitch: 0.75 + a * 0.5, rate: 1.05 + b * 0.3 };
}

export class SquadVoice {
  private busyUntil = -Infinity;
  private readonly lastBy = new Map<number, number>();
  private voices: readonly VoiceLike[] = [];

  constructor(private readonly deps: VoiceDeps) {
    const s = deps.synth;
    if (s) {
      this.refresh();
      s.addEventListener?.('voiceschanged', () => this.refresh());
    }
  }

  private refresh(): void {
    try {
      this.voices = this.deps.synth?.getVoices() ?? [];
    } catch {
      this.voices = [];
    }
  }

  /** 음성 합성을 쓸 수 있는가 (지원 + 음성이 하나라도 있음) */
  get supported(): boolean {
    if (!this.deps.synth || !this.deps.makeUtterance) return false;
    if (this.voices.length === 0) this.refresh();
    return this.voices.length > 0;
  }

  /** 지금 음성이 외침을 맡는가 (설정 켜짐 + 지원). 아니면 무전 잡음이 대신한다 */
  get active(): boolean {
    return this.deps.enabled() && this.supported;
  }

  /** 대원 index 에게 맞는 음성: 한국어 우선, 없으면 영어 */
  pick(index: number): { voice: VoiceLike; korean: boolean } | null {
    const ko = this.voices.filter((v) => v.lang.toLowerCase().startsWith('ko'));
    if (ko.length) return { voice: ko[index % ko.length], korean: true };
    const en = this.voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
    if (en.length) return { voice: en[index % en.length], korean: false };
    return null;
  }

  /** 장전 외침을 말한다 (외침 말풍선이 뜬 순간 한 번) */
  say(index: number, text: string): SayResult {
    if (!this.active) return 'radioOnly';
    const d = this.deps;
    if (!d.unlocked()) return 'skipped';
    const vol = d.volume();
    if (vol <= 0) return 'skipped';
    const now = d.now();
    // 동시 음성 1개
    if (now < this.busyUntil) return 'skipped';
    const last = this.lastBy.get(index);
    if (last !== undefined && now - last < d.repeatGap() && now >= last) return 'skipped';
    const picked = this.pick(index);
    if (!picked || !d.synth || !d.makeUtterance) return 'radioOnly';

    const line = picked.korean ? text : (ENGLISH_LINES[text] ?? 'Reloading!');
    const u = d.makeUtterance(line);
    const traits = voiceTraits(index);
    u.lang = picked.voice.lang;
    u.voice = picked.voice;
    u.pitch = traits.pitch;
    u.rate = traits.rate;
    u.volume = Math.min(1, vol);
    const done = (): void => {
      if (this.busyUntil === -Infinity) return;
      this.busyUntil = -Infinity;
      d.play('radio_close');
    };
    u.onend = done;
    u.onerror = done;
    this.busyUntil = now + BUSY_TIMEOUT;
    this.lastBy.set(index, now);
    d.play('radio_open');
    try {
      d.synth.speak(u);
    } catch {
      this.busyUntil = -Infinity;
      return 'radioOnly';
    }
    return 'spoken';
  }

  /** 일시정지·화면 숨김·음성 끔: 말하던 음성을 끊는다 */
  silence(): void {
    if (this.busyUntil === -Infinity) return;
    this.busyUntil = -Infinity;
    try {
      this.deps.synth?.cancel();
    } catch {
      // 무시
    }
  }

  /** 런이 바뀌면 대원 간격 기록을 지운다 */
  reset(): void {
    this.lastBy.clear();
    this.silence();
  }
}

/** 브라우저 음성 합성 연결 (없으면 null) */
export function browserSpeech(): Pick<VoiceDeps, 'synth' | 'makeUtterance'> {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      return { synth: null, makeUtterance: null };
    }
    const synth = window.speechSynthesis as unknown as SpeechLike;
    return {
      synth,
      makeUtterance: (text) => new SpeechSynthesisUtterance(text) as unknown as UtteranceLike,
    };
  } catch {
    return { synth: null, makeUtterance: null };
  }
}
