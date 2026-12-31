// 이펙트 상한과 밀도. 사용자가 고르는 값(이펙트 강도·움직임 줄이기)은 공용 화면 설정(visualSettings.ts)을 따른다.
// 어느 강도에서도 위험 예고(보스 돌진·사수 조준)는 줄이지 않는다.
import { crowd, thin } from '../shift/crowd';
import { frameLoad, LOAD_FX, type LoadLevel } from '../frameLoad';
import { DEFAULT_VISUAL, FX_SCALE, visualSettings, type FxLevel, type VisualSettings } from '../visualSettings';

/** 강도별 상한 [잠정]. 입자·글자·얼룩·연기는 이 수를 넘지 않는다 */
export interface FxLimits {
  particles: number;
  texts: number;
  decals: number;
  smoke: number;
  /** 입자 생성 배율 */
  density: number;
  /** 섬광 밝기 배율 */
  flash: number;
}

export const FX_LIMITS: Record<FxLevel, Omit<FxLimits, 'flash'>> = {
  low: { particles: 220, texts: 8, decals: 40, smoke: 16, density: FX_SCALE.low },
  normal: { particles: 520, texts: 16, decals: 80, smoke: 44, density: FX_SCALE.normal },
  high: { particles: 700, texts: 20, decals: 100, smoke: 56, density: FX_SCALE.high },
};
export const MAX_PARTICLES = FX_LIMITS.high.particles;

/** 설정 → 상한. 움직임 줄이기는 낮음과 같은 양에 섬광까지 어둡게 한다 */
export function limitsFor(v: Readonly<VisualSettings>): FxLimits {
  return { ...FX_LIMITS[v.reduceMotion ? 'low' : v.fx], flash: v.reduceMotion ? 0.35 : 1 };
}

let cachedFor: Readonly<VisualSettings> | null = null;
let cachedCrowd = 0;
let cached = limitsFor(DEFAULT_VISUAL);
let cachedLoad: LoadLevel = 0;

/** 적이 수백 마리일 때(뱀서 전환, shift/crowd.ts) 줄인 상한. 평소에는 crowd() 가 0 이라 그대로다 */
function thinned(l: FxLimits): FxLimits {
  if (crowd() === 0) return l;
  return {
    particles: Math.round(thin(l.particles, 0.45)),
    texts: Math.round(thin(l.texts, 0.5)),
    decals: Math.round(thin(l.decals, 0.4)),
    smoke: Math.round(thin(l.smoke, 0.7)),
    density: thin(l.density, 0.6),
    flash: thin(l.flash, 0.5),
  };
}

/** 느린 컴퓨터에서 저절로 줄인 상한 (frameLoad.ts) */
export function lightened(l: FxLimits, level: LoadLevel): FxLimits {
  const k = LOAD_FX[level];
  if (k === 1) return l;
  return { ...l, particles: Math.round(l.particles * k), texts: Math.max(4, Math.round(l.texts * k)), decals: Math.round(l.decals * k), smoke: Math.round(l.smoke * k), density: l.density * k };
}

/** 현재 설정의 상한 (설정 객체, 무리 정도, 줄인 단계가 바뀔 때만 다시 만든다) */
export function fxLimits(): Readonly<FxLimits> {
  const v = visualSettings();
  if (v !== cachedFor || crowd() !== cachedCrowd || frameLoad.level !== cachedLoad) {
    cachedFor = v;
    cachedCrowd = crowd();
    cachedLoad = frameLoad.level;
    cached = lightened(thinned(limitsFor(v)), cachedLoad);
  }
  return cached;
}
