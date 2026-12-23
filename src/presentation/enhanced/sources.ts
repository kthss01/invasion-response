// 강화 병사 그림이 읽는 시뮬레이션 상태의 모양. 이름은 분담 노트에 mech·psi 세션이 적은 그대로다.
// 그림은 이 파일의 함수로만 상태를 읽는다. 필드가 없는 런(강화 병사가 없는 작전)에서는 모두 비어 있다.
import type { WeaponTier } from '../../squad/contract';
import type { Enemy, GameEvent, RunState, Soldier } from '../../simulation/state';
import type { MechGear, MechLook, MechStage } from './mechBody';
import type { GelCanView } from './gelCan';
import { geneLookOf, type EnhancedMarks } from './marks';
import type { MechDraw } from './mechView';

export interface MechState {
  suit: MechStage;
  /** 대원만 빼낸 뒤 (슈트 없음, 보통 대원으로 그린다) */
  lost: boolean;
  hatch: number;
  repair: number;
  dash: { dirX: number; dirY: number; left: number } | null;
  flameLeft: number;
  flameX: number;
  flameY: number;
}
export interface MineState { id: number; x: number; y: number; armLeft: number; left: number }
export interface MistState { x: number; y: number; radius: number; left: number }
export interface WardState { x: number; y: number; radius: number; left: number; max: number; strength: number; strengthMax: number }
export interface EnemyPsi { fearLeft: number; dominateLeft: number; dominateMax: number }

export const mechOf = (s: Soldier): MechState | undefined => (s as { mech?: MechState }).mech;
/** 슈트를 입고 있는가 */
export const inSuit = (s: Soldier): boolean => {
  const m = mechOf(s);
  return !!m && !m.lost;
};
export const mechFieldOf = (state: RunState): { mines: readonly MineState[]; mists: readonly MistState[] } | undefined => (state as { mechFx?: { mines: MineState[]; mists: MistState[] } }).mechFx;
export const wardsOf = (state: RunState): readonly WardState[] | undefined => (state as { psi?: { wards: WardState[] } }).psi?.wards;
/** 작전에 놓인 공생 겔 통. 규칙이 이 모양으로 state.gelCans 를 넣으면 바로 그려진다 (분담 노트의 제안) [잠정] */
export const gelCansOf = (state: RunState): readonly GelCanView[] | undefined => (state as { gelCans?: GelCanView[] }).gelCans;
export const enemyPsiOf = (e: Enemy): EnemyPsi | undefined => (e as { psi?: EnemyPsi }).psi;
export const isPsi = (s: Soldier): boolean => (s as { psi?: unknown }).psi !== undefined;
export const steadyOf = (s: Soldier): number => (s as { steadyLeft?: number }).steadyLeft ?? 0;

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
  return { stage: m.suit, classId: s.classId, tier: s.tier as WeaponTier, gear: gearOf(s.abilities) };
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
  | { type: 'mechPunch'; index: number; x: number; y: number; radius: number }
  | { type: 'mechMineLaid'; index: number; x: number; y: number }
  | { type: 'mechMist'; index: number; x: number; y: number; radius: number; duration: number }
  | { type: 'mechShock'; index: number; x: number; y: number; radius: number }
  | { type: 'mechRepaired'; index: number; x: number; y: number }
  | { type: 'mechEjected'; index: number; by: number; x: number; y: number }
  | { type: 'psiCast'; index: number; abilityId: string; x: number; y: number; tx: number; ty: number; radius: number }
  | { type: 'psiResisted'; id: number; x: number; y: number }
  | { type: 'psiEnded'; id: number; x: number; y: number; kind: 'fear' | 'dominate' }
  | { type: 'psiWardBlocked'; x: number; y: number; dash: boolean }
  | { type: 'psiWardEnded'; x: number; y: number; radius: number; broken: boolean }
  | { type: 'abilityTriggered'; index: number; abilityId: string; x: number; y: number };

export const asEnhanced = (ev: GameEvent): EnhancedEvent => ev as unknown as EnhancedEvent;
