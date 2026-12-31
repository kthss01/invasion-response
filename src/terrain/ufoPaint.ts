// 비행체 등급별 색 (19 문서 12절): 땅에 떨어진 선체와 조각, 선체 안 바닥과 벽이 함께 쓴다.
// 공중전 모선(presentation/air/ufoArt.ts STYLE)의 껍질·테두리·불빛과 같은 계열이라 하늘에서 본 그 비행체로 읽힌다.
import type { UfoClass } from '../squad/contract';

export interface UfoPaint {
  /** 껍질: 그늘, 바탕, 밝은 면 */
  dark: number;
  hull: number;
  light: number;
  /** 테두리·날개 장식 */
  trim: number;
  /** 남은 불빛과 핵 */
  glow: number;
}

export const UFO_PAINT: Readonly<Record<UfoClass, UfoPaint>> = {
  scoutSmall: { dark: 0x241a33, hull: 0x42345c, light: 0x6d5a8e, trim: 0x9a3b86, glow: 0x9be35a },
  scoutLarge: { dark: 0x212649, hull: 0x384071, light: 0x5c669e, trim: 0x9a3b86, glow: 0x9be35a },
  abductor: { dark: 0x19303f, hull: 0x2c4f60, light: 0x4b7a8a, trim: 0x7d8c99, glow: 0x5ec8ff },
  transport: { dark: 0x38291a, hull: 0x5c452b, light: 0x8a6c44, trim: 0xb38446, glow: 0xffb84e },
  warship: { dark: 0x2d1821, hull: 0x4b2a34, light: 0x754550, trim: 0xa5343f, glow: 0xff8a5c },
  command: { dark: 0x1f1736, hull: 0x352857, light: 0x574583, trim: 0x9038c8, glow: 0xff5dc8 },
  hunter: { dark: 0x202f1d, hull: 0x374d30, light: 0x587549, trim: 0x7c8a3a, glow: 0xe8ff5c },
};
