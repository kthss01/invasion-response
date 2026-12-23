// 방어구 단계 겉모습 (결정 57, docs/design/10-art-direction.md): 필드 대원·초상이 같은 색표를 쓴다.
// 기본 방탄복(천 조끼) → 강화 방호복(강철 판) → 외계 합금 장갑(보랏빛 합금, 큰 견갑) → 최상위(짙은 합금 + 청록 결정 이음매).
// 색만이 아니라 모양도 단계마다 커진다(견갑 폭, 목 보호대, 허벅지 판). 색 값은 [잠정].
import { DEFAULT_ARMOR } from '../../content/items';

/** 0 기본 · 1 강화 · 2 합금 · 3 최상위 */
export type ArmorTier = 0 | 1 | 2 | 3;

const ARMOR_TIER_BY_ID: Readonly<Record<string, ArmorTier>> = {
  armor_basic: 0,
  armor_reinforced: 1,
  armor_alloy: 2,
  armor_top: 3,
};

/** 방어구 아이템 ID → 겉모습 단계 (모르는 ID·없음 = 기본) */
export function armorTierOf(itemId: string | null | undefined): ArmorTier {
  return ARMOR_TIER_BY_ID[itemId ?? DEFAULT_ARMOR] ?? 0;
}

export interface ArmorPalette {
  main: string;
  shade: string;
  hi: string;
  /** 이음매 발광 (최상위만) */
  glow: string | null;
}

export const ARMOR_PALETTES: Readonly<Record<ArmorTier, ArmorPalette>> = {
  0: { main: '#55603f', shade: '#3a432b', hi: '#727e57', glow: null },
  1: { main: '#7a8490', shade: '#4d5560', hi: '#aab3be', glow: null },
  2: { main: '#6d6585', shade: '#433d59', hi: '#9c94bb', glow: null },
  3: { main: '#3a4258', shade: '#252b3b', hi: '#66739a', glow: '#7ff7e0' },
};
