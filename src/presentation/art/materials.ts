// 물건 그림의 재질 색. 외계 재질은 외계인 그림(aliens/body.ts), 방어구는 필드 대원(armorLook)과 같은 색을 쓴다.
import type { WeaponTier } from '../../squad/contract';
import { glow, mat, type Material } from '../aliens/raster';
import { ARMOR_PALETTES, type ArmorTier } from '../soldier/armorLook';

export const METAL = mat('#171b21', '#333a44', '#59636f', '#93a0ad');
export const DARK = mat('#0d1014', '#1c2127', '#2f363f', '#525c68');
export const CHROME = mat('#4a525c', '#7d8894', '#b4bec8', '#eef3f7');
export const BRASS = mat('#5a3d12', '#94691f', '#cf9c37', '#f7d984');
export const OLIVE = mat('#262c1b', '#434b30', '#66714a', '#919d6c');
export const KHAKI = mat('#40331f', '#6b5836', '#978056', '#c4ad7e');
export const RUBBER = mat('#101214', '#1e2124', '#303539', '#4b5257');
export const WHITE = mat('#6d7580', '#a5aeb8', '#dce2e8', '#ffffff');
export const REDCROSS = mat('#7c1720', '#a8222d', '#d8333d', '#f0666d');
export const GLASS = mat('#2b4656', '#47697c', '#7ba3b6', '#cfeaf5');
export const CLOTH = mat('#23303a', '#3a4d5a', '#587080', '#83a0b0');
export const ALLOY = mat('#2f2a45', '#564f78', '#8a82b4', '#cfc8f2');
export const CHITIN = mat('#261d30', '#46374f', '#6e5a80', '#a591b8');
export const SOOT = mat('#0c0b0d', '#1d1b20', '#35323a', '#57535f');
export const LEATHER = mat('#2c1a10', '#4d301e', '#77502f', '#a97c50');
export const ORANGE = mat('#6a2c0c', '#a04a16', '#dc7226', '#ffab62');
export const BONE = mat('#6e6450', '#a89c7a', '#d9cfae', '#f3ecd2');

export const G_SAMPLE = glow('#3ff0d2', '#d8fff8');
export const G_PSI = glow('#e070ff', '#ffd6ff');
export const G_TECH = glow('#a88bff', '#e6dcff');
export const G_ACID = glow('#a6ff4d', '#f4ffe0');
export const G_FIRE = glow('#ff9a3a', '#ffe9b8');
export const G_RED = glow('#ff5a4a', '#ffd0c8');
export const G_BLUE = glow('#5fb8ff', '#e2f4ff');
export const G_GREEN = glow('#6cf08a', '#e2ffe8');
export const G_WARM = glow('#ffd166', '#fff6d8');
export const G_GEL = glow('#5a8cff', '#b9d0ff');
export const G_PEARL = glow('#e6f0ff', '#ffffff');

/** 무기 단계: 몸체·덮개·빛 (초상 TIER_ARMOR 와 같은 계열: 올리브 + 노랑 → 흰 몸체 + 빨강 → 남색 + 하늘) */
export const TIER_LOOK: Readonly<Record<WeaponTier, { body: Material; grip: Material; light: Material }>> = {
  conventional: { body: METAL, grip: OLIVE, light: BRASS },
  laser: { body: mat('#5c6470', '#8a93a0', '#c4cad3', '#f4f6f8'), grip: DARK, light: glow('#ff3b30', '#ff7d6c') },
  pulse: { body: mat('#141b28', '#25324a', '#3d5170', '#6f8cb4'), grip: mat('#0c1018', '#182130', '#2a3850', '#48608a'), light: glow('#38a4ff', '#a8dcff') },
};

/** 방어구 단계 색 → 재질 */
export function armorMaterial(tier: ArmorTier): Material {
  const p = ARMOR_PALETTES[tier];
  const n = parseInt(p.shade.slice(1), 16);
  const dark = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(c * 0.55).toString(16).padStart(2, '0')).join('');
  return mat(`#${dark}`, p.shade, p.main, p.hi);
}
