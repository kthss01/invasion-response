// 필드 대원 시트 캔버스 저장소 (결정 57): fieldSoldierArt.ts 의 픽셀 → 캔버스 Grid. 필요할 때 한 번 굽고 재사용한다.
// 같은 대원은 초상과 같은 피부색(soldierLook)으로 그려 병영·출격·HUD·필드에서 같은 사람으로 보인다.
import type { ClassId, WeaponTier } from '../../squad/contract';
import { soldierLook } from '../portrait/soldierLook';
import type { Grid } from '../sprites';
import type { ArmorTier } from './armorLook';
import { BODY_LAYOUTS, FIELD_COLS, fieldSpecKey, renderFieldSoldier, type BodyKind, type FieldSoldierSpec } from './fieldSoldierArt';
import { PIXEL } from '../../content/visuals';
import type { GeneLook } from '../enhanced/marks';
import type { OfficerGrade } from './officerLook';

const MAX_SHEETS = 96;
const sheets = new Map<string, Grid>();
const skins = new Map<string, number>();

/** 검증용 집계 */
export const fieldSheetStats = { built: 0, buildMs: 0 };

export interface FieldSubject {
  id: string;
  classId: ClassId;
  tier: WeaponTier;
  armor?: ArmorTier;
  body?: BodyKind;
  /** 유전자 강화의 작은 표시 */
  gene?: GeneLook;
  /** 장교 차림 (officerLook.ts) */
  officer?: OfficerGrade;
  /** 감응병 (장교일 때 보라 띠) */
  psi?: boolean;
}

function skinOf(id: string): number {
  let v = skins.get(id);
  if (v === undefined) {
    v = soldierLook(id).skin;
    if (skins.size > 256) skins.clear();
    skins.set(id, v);
  }
  return v;
}

export function fieldSpecOf(s: FieldSubject): FieldSoldierSpec {
  return { classId: s.classId, armor: s.armor ?? 0, tier: s.tier, skin: skinOf(s.id), body: s.body ?? 'infantry', gene: s.gene, officer: s.officer, psi: s.psi };
}

/** 대원 시트 (flash = 피격 흰색). 캔버스를 만들 수 없는 환경이면 null */
export function fieldSheet(s: FieldSubject, flash = false): Grid | null {
  const spec = fieldSpecOf(s);
  const key = `${fieldSpecKey(spec)}|${flash ? 1 : 0}`;
  const hit = sheets.get(key);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const t0 = performance.now();
  const px = renderFieldSoldier(spec, flash);
  const canvas = document.createElement('canvas');
  canvas.width = px.width;
  canvas.height = px.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.putImageData(new ImageData(px.data, px.width, px.height), 0, 0);
  const layout = BODY_LAYOUTS[spec.body ?? 'infantry'];
  const grid: Grid = { canvas, cols: FIELD_COLS, rows: 4, cell: px.cell, wu: PIXEL.wuPerPx, baseRadius: layout.baseRadius };
  if (sheets.size >= MAX_SHEETS) sheets.delete(sheets.keys().next().value as string);
  sheets.set(key, grid);
  fieldSheetStats.built++;
  fieldSheetStats.buildMs += performance.now() - t0;
  return grid;
}

if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  (globalThis as unknown as { __slSoldierArt: unknown }).__slSoldierArt = { stats: fieldSheetStats, sheets };
}
