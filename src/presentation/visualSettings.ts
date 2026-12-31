// 화면 연출 설정 (결정 52 공용 규칙): 이펙트 강도·화면 흔들림·움직임 줄이기.
// 연출만 바꾸고 시뮬레이션 판정에는 쓰지 않는다. 지상 전투 이펙트(combat-fx)·렌더러·HUD 가 같은 값을 읽는다.
// 설정 창은 일시정지 화면에 있다 (ui.ts). 저장은 localStorage 'sl-visual' 하나.

export type FxLevel = 'low' | 'normal' | 'high';
export type ShakeLevel = 'off' | 'low' | 'normal';

export interface VisualSettings {
  /** 이펙트 강도: 파편·섬광·잔상 양 */
  fx: FxLevel;
  /** 화면 흔들림 */
  shake: ShakeLevel;
  /** 움직임 줄이기: 깜박임·화면 번쩍임·반복 애니메이션을 약하게. 경고 정보는 숨기지 않는다 */
  reduceMotion: boolean;
  /** 느려지면 그림 해상도와 효과 양을 저절로 줄인다 (frameLoad.ts) */
  autoQuality: boolean;
}

export const DEFAULT_VISUAL: VisualSettings = { fx: 'normal', shake: 'normal', reduceMotion: false, autoQuality: true };

/** 이펙트 양 배율 (입자 수·섬광 밝기에 곱한다) */
export const FX_SCALE: Record<FxLevel, number> = { low: 0.5, normal: 1, high: 1.35 };
/** 화면 흔들림 배율 */
export const SHAKE_SCALE: Record<ShakeLevel, number> = { off: 0, low: 0.45, normal: 1 };

export const FX_LEVEL_NAMES: Record<FxLevel, string> = { low: '낮음', normal: '보통', high: '높음' };
export const SHAKE_LEVEL_NAMES: Record<ShakeLevel, string> = { off: '끔', low: '약하게', normal: '보통' };

const KEY = 'sl-visual';
type Listener = (v: VisualSettings) => void;
const listeners = new Set<Listener>();
let current: VisualSettings | null = null;

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** 저장값 정리: 모르는 값은 기본값으로 */
export function normalizeVisual(raw: unknown): VisualSettings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof VisualSettings, unknown>>;
  const fx = o.fx === 'low' || o.fx === 'normal' || o.fx === 'high' ? o.fx : DEFAULT_VISUAL.fx;
  const shake = o.shake === 'off' || o.shake === 'low' || o.shake === 'normal' ? o.shake : DEFAULT_VISUAL.shake;
  return { fx, shake, reduceMotion: o.reduceMotion === true, autoQuality: o.autoQuality !== false };
}

/** 운영체제의 "동작 줄이기" 설정 (prefers-reduced-motion) */
function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** 움직임 줄이기를 고른 적이 없으면 운영체제 설정을 기본값으로 채운다 */
export function withMotionDefault(raw: unknown, prefersReduced: boolean): unknown {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return typeof o.reduceMotion === 'boolean' ? o : { ...o, reduceMotion: prefersReduced };
}

export function visualSettings(): VisualSettings {
  if (!current) {
    let raw: unknown;
    try {
      raw = JSON.parse(storage()?.getItem(KEY) ?? 'null');
    } catch {
      raw = null;
    }
    current = normalizeVisual(withMotionDefault(raw, prefersReducedMotion()));
  }
  return current;
}

export function setVisualSettings(patch: Partial<VisualSettings>): VisualSettings {
  current = normalizeVisual({ ...visualSettings(), ...patch });
  try {
    storage()?.setItem(KEY, JSON.stringify(current));
  } catch {
    // 저장 실패(사생활 보호 모드 등)는 무시하고 이번 실행에만 적용한다
  }
  for (const l of listeners) l(current);
  return current;
}

/** 설정이 바뀔 때 알림. 해제 함수를 돌려준다 */
export function onVisualSettings(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** 이펙트 양 배율 (움직임 줄이기면 낮음과 같게) */
export function fxScale(): number {
  const v = visualSettings();
  return v.reduceMotion ? Math.min(FX_SCALE[v.fx], FX_SCALE.low) : FX_SCALE[v.fx];
}

/** 화면 흔들림 배율 (움직임 줄이기면 끔) */
export function shakeScale(): number {
  const v = visualSettings();
  return v.reduceMotion ? 0 : SHAKE_SCALE[v.shake];
}
