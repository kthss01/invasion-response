// 기지 방어전 시험용 표본 기지 (결정 65). 테스트 모드는 캠페인 저장을 읽지 않으므로(결정 40) 실제 기지 대신
// 같은 형식(BaseLayout)으로 지은 기지 3종을 쓴다. 캠페인에 붙일 때는 이 자리에 플레이어의 기지가 들어간다.
import { baseArena, singleRoomArena } from '../arena/baseArena';
import type { DefenseMap } from '../arena/plan';
import type { FacilityId } from '../content/facilities';
import { cellAt, newBaseLayout, type BaseLayout } from '../meta/facilities';

export type SandboxBaseId = 'small' | 'normal' | 'deep';
export type SandboxDefendId = 'room' | SandboxBaseId;

export const SANDBOX_DEFENDS: readonly SandboxDefendId[] = ['room', 'small', 'normal', 'deep'];

export const SANDBOX_DEFEND_NAMES: Readonly<Record<SandboxDefendId, string>> = {
  room: '기지 방어 · 방 하나 90초',
  small: '기지 방어 · 작은 기지 (지하 1층)',
  normal: '기지 방어 · 보통 기지 (지하 2층)',
  deep: '기지 방어 · 깊은 기지 (지하 4층)',
};

/** 새 기지(1층: 발전실 2, 위성 관제소)에 더 지은 시설. null = 굴착만 */
const BUILT: Readonly<Record<SandboxBaseId, readonly (readonly [floor: number, col: number, id: FacilityId | null])[]>> = {
  small: [[1, 4, 'lab'], [1, 5, 'workshop']],
  normal: [[1, 4, 'lab'], [1, 5, 'lab'], [1, 6, 'workshop'], [2, 3, 'lift'], [2, 2, 'workshop'], [2, 1, 'power'], [2, 4, 'containment'], [2, 5, 'foundry'], [2, 6, null]],
  deep: [
    [1, 4, 'lab'], [1, 5, 'lab'], [1, 6, 'workshop'],
    [2, 3, 'lift'], [2, 2, 'workshop'], [2, 1, 'power'], [2, 0, 'uplink'], [2, 4, 'containment'], [2, 5, 'foundry'], [2, 6, 'power'],
    [3, 3, 'lift'], [3, 2, 'officer-school'], [3, 1, 'power'], [3, 4, 'signal-decoder'], [3, 5, null],
    [4, 3, 'lift'], [4, 2, 'psi-lab'], [4, 4, 'gate-chamber'], [4, 5, 'power'],
  ],
};

export function sandboxBase(id: SandboxBaseId): BaseLayout {
  const base = newBaseLayout(1);
  for (const [floor, col, facility] of BUILT[id]) {
    const c = cellAt(base, floor, col)!;
    c.excavated = true;
    if (facility) c.facility = facility;
  }
  return base;
}

export function sandboxArena(id: SandboxDefendId, seed: number): DefenseMap {
  return id === 'room' ? singleRoomArena() : baseArena(sandboxBase(id), seed);
}
