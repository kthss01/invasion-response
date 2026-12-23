// 사운드 설정(버스별 음량·음소거). 브라우저 저장소 접근은 audioStorage() 한 곳에서만 한다.

export type BusId = 'master' | 'sfx' | 'music' | 'ui';

export const BUS_IDS: readonly BusId[] = ['master', 'sfx', 'music', 'ui'];

export interface AudioSettings {
  /** 버스별 음량 0~1 */
  volume: Record<BusId, number>;
  /** 버스별 음소거 */
  muted: Record<BusId, boolean>;
  /** 대원 음성(장전 외침 음성 합성, 결정 46) 켜기. 결정 73 부터 기본으로 끈다 */
  voice: boolean;
  /** 대원 음성 설정을 읽은 기준 판 (VOICE_REV). 이보다 오래된 저장값의 '켬'은 한 번 끈다 */
  voiceRev: number;
}

/**
 * 결정 73: 브라우저 시스템 목소리가 게임과 어울리지 않아 기본으로 끈다.
 * 이 판보다 앞서 저장된 설정은 음성이 켜져 있었어도 한 번 끈 것으로 읽는다. 그 뒤 사용자가 다시 켜면 그 값을 따른다.
 */
export const VOICE_REV = 2;

/** 기본값 [잠정]: 반복 사격이 귀에 거슬리지 않도록 효과음과 음악을 조금 낮춘다 */
export const DEFAULT_SETTINGS: AudioSettings = {
  volume: { master: 0.8, sfx: 0.7, music: 0.45, ui: 0.6 },
  muted: { master: false, sfx: false, music: false, ui: false },
  voice: false,
  voiceRev: VOICE_REV,
};

const STORAGE_KEY = 'survivors-lab.audio.v1';

/** 저장소 어댑터. 테스트나 저장소가 막힌 환경에서는 null 을 돌려준다. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** localStorage 접근은 이 함수 하나로 모은다. 사생활 보호 모드 등에서 예외가 나면 저장 없이 동작한다. */
export function audioStorage(): KeyValueStore | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
}

function clamp01(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
}

/** 저장된 값이 손상되었거나 일부만 있어도 기본값으로 채워 안전하게 읽는다. */
export function parseSettings(raw: string | null): AudioSettings {
  const out: AudioSettings = {
    volume: { ...DEFAULT_SETTINGS.volume },
    muted: { ...DEFAULT_SETTINGS.muted },
    voice: DEFAULT_SETTINGS.voice,
    voiceRev: VOICE_REV,
  };
  if (!raw) return out;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!data || typeof data !== 'object') return out;
  const d = data as { volume?: Record<string, unknown>; muted?: Record<string, unknown>; voice?: unknown; voiceRev?: unknown };
  // 옛 판(voiceRev 없음·1)에 저장된 음성 '켬'은 따르지 않는다 (결정 73, 한 번 끄기)
  if (typeof d.voice === 'boolean' && d.voiceRev === VOICE_REV) out.voice = d.voice;
  for (const id of BUS_IDS) {
    out.volume[id] = clamp01(d.volume?.[id], out.volume[id]);
    const m = d.muted?.[id];
    if (typeof m === 'boolean') out.muted[id] = m;
  }
  return out;
}

export function loadSettings(store: KeyValueStore | null = audioStorage()): AudioSettings {
  try {
    return parseSettings(store?.getItem(STORAGE_KEY) ?? null);
  } catch {
    return parseSettings(null);
  }
}

export function saveSettings(settings: AudioSettings, store: KeyValueStore | null = audioStorage()): void {
  try {
    store?.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // 저장 공간 부족·차단 시에는 이번 세션에만 적용한다
  }
}

/** 버스의 실제 출력 배율 (음소거 반영). master 는 별도로 곱한다. */
export function effectiveGain(settings: AudioSettings, bus: BusId): number {
  return settings.muted[bus] ? 0 : settings.volume[bus];
}
