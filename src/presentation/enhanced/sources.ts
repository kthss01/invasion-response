// 강화 병사 그림이 읽는 시뮬레이션 상태의 모양. 이름은 분담 노트에 mech·psi 세션이 적은 그대로다.
// 그림은 이 파일의 함수로만 상태를 읽는다. 필드가 없는 런(강화 병사가 없는 작전)에서는 모두 비어 있다.
import type { WeaponTier } from '../../squad/contract';
import type { MechEvent } from '../../simulation/mech';
import type { PsiEvent } from '../../simulation/psi';
import type { Enemy, GameEvent, RunState, Soldier } from '../../simulation/state';
import type { MechGear, MechLook, MechStage } from './mechBody';
import { geneLookOf, type EnhancedMarks } from './marks';
import type { MechDraw } from './mechView';
import { officerGrade } from '../soldier/officerLook';

export interface MechState {
  suit: MechStage;
  /** 대원만 빼낸 뒤 (슈트 없음, 보통 대원으로 그린다) */
  lost: boolean;
  hatch: number;
  repair: number;
  dash: { dirX: number; dirY: number; left: number; x0?: number; y0?: number } | null;
  flameLeft: number;
  flameX: number;
  flameY: number;
  /** 막아서기로 모은 힘과 가득 찬 양 (어깨 등의 수). 옛 상태에는 없다 */
  charge?: number;
  chargeMax?: number;
}
/** dirX·dirY = 파편이 튈 쪽 (없으면 오른쪽) */
export interface MineState { id: number; x: number; y: number; armLeft: number; left: number; dirX?: number; dirY?: number }
/** healed = 이 안개로 회복한 대원 index (회복 십자를 띄울 때 쓴다) */
export interface MistState { x: number; y: number; radius: number; left: number; healed?: readonly number[] }
export interface WardState { x: number; y: number; radius: number; left: number; max: number; strength: number; strengthMax: number }
export interface EnemyPsi { fearLeft: number; dominateLeft: number; dominateMax: number; by?: number; liftLeft?: number; liftMax?: number }
export interface LiftState { x: number; y: number; radius: number; left: number; max: number; by: number }

export const mechOf = (s: Soldier): MechState | undefined => s.mech;
/** 슈트를 입고 있는가 */
export const inSuit = (s: Soldier): boolean => {
  const m = mechOf(s);
  return !!m && !m.lost;
};
export const mechFieldOf = (state: RunState): { mines: readonly MineState[]; mists: readonly MistState[] } | undefined => state.mechFx;
export const wardsOf = (state: RunState): readonly WardState[] | undefined => state.psi?.wards;
export const enemyPsiOf = (e: Enemy): EnemyPsi | undefined => e.psi;
export const liftsOf = (state: RunState): readonly LiftState[] | undefined => state.psi?.lifts;
export const isPsi = (s: Soldier): boolean => s.psi !== undefined;
export const psiLevelOf = (s: Soldier): number => s.psi?.level ?? 0;

/** 정신 파열로 뜬 높이 (월드 단위) [잠정] */
export const PSI_LIFT_HEIGHT = 30;
/**
 * 정신 파열에 뜬 적의 높이 0~1: 빠르게 떠올라 머물다가, 끝나기 직전에 내리꽂힌다. 떠 있지 않으면 0.
 * 적 그림(aliens/alienView.ts)이 이 값만큼 몸을 올리고 그림자를 바닥에 남긴다.
 */
export function psiLiftOf(e: Enemy): number {
  const p = e.psi;
  if (!p?.liftLeft || !p.liftMax) return 0;
  const k = 1 - p.liftLeft / p.liftMax;
  const up = Math.min(1, k / 0.22);
  return k > 0.86 ? ((1 - k) / 0.14) ** 2 : 1 - (1 - up) * (1 - up);
}
export const steadyOf = (s: Soldier): number => s.steadyLeft ?? 0;

/** 고른 능력 ID → 겉으로 보이는 장비 */
export function gearOf(ids: readonly string[]): MechGear {
  const has = (id: string): boolean => ids.includes(id);
  return {
    arm: has('mech_charge_punch') ? 'fist' : has('mech_flamer') ? 'flamer' : null,
    shoulder: has('mech_grenade') ? 'grenade' : has('mech_repair_mist') ? 'mist' : null,
    back: has('mech_mines') ? 'mine' : has('mech_shock') ? 'shock' : null,
  };
}

export function mechLookOf(s: Soldier): MechLook | null {
  const m = mechOf(s);
  if (!m || m.lost) return null;
  return { stage: m.suit, classId: s.classId, tier: s.tier as WeaponTier, gear: gearOf(s.abilities), officer: officerGrade(s.rank) || undefined };
}

/** 필드 대원과 HUD 초상의 강화 표시. 강화가 없으면 undefined (그림이 지금과 똑같다) */
export function marksOf(s: Soldier, state?: RunState): EnhancedMarks | undefined {
  const genes = state?.launch.squad[s.index]?.genes;
  const m = mechOf(s);
  if (m && !m.lost) return { mech: m.suit };
  const gene = geneLookOf(genes);
  const psi = isPsi(s);
  return psi || gene ? { ...(psi ? { psi } : {}), ...(gene ? { gene } : {}) } : undefined;
}

/** 렌더러에 넘길 기갑병 표시 상태. 슈트가 없으면 undefined */
export function mechDrawOf(s: Soldier): MechDraw | undefined {
  const m = mechOf(s);
  const look = mechLookOf(s);
  if (!m || !look) return undefined;
  return {
    look,
    dash: m.dash ? { x: m.dash.dirX, y: m.dash.dirY } : null,
    flame: m.flameLeft > 0 ? { x: m.flameX, y: m.flameY } : null,
    hatch: m.hatch,
    repair: m.repair,
  };
}

/** 강화 병사 이벤트 (그림이 쓰는 것만) */
export type EnhancedEvent =
  | MechEvent
  | PsiEvent
  | { type: 'abilityTriggered'; index: number; abilityId: string; x: number; y: number };

export const asEnhanced = (ev: GameEvent): EnhancedEvent => ev as unknown as EnhancedEvent;
