// 이펙트 상한과 밀도. 사용자가 고르는 값(이펙트 강도·움직임 줄이기)은 공용 화면 설정(visualSettings.ts)을 따른다.
// 어느 강도에서도 위험 예고(보스 돌진·사수 조준)는 줄이지 않는다.
import { FX_SCALE, visualSettings, type FxLevel, type VisualSettings } from '../visualSettings';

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
let cached = limitsFor({ fx: 'normal', shake: 'normal', reduceMotion: false });

/** 현재 설정의 상한 (설정 객체가 바뀔 때만 다시 만든다) */
export function fxLimits(): Readonly<FxLimits> {
  const v = visualSettings();
  if (v !== cachedFor) {
    cachedFor = v;
    cached = limitsFor(v);
  }
  return cached;
}
