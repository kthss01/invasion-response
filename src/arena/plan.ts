// 기지 방어전의 배치 데이터 (docs/design/13-base-defense.md 2절). 벽과 문은 실내 맵(interior/layout.ts)이 맡고,
// 여기에는 방 이름, 지킬 장치, 침입 지점만 담는다. 좌표는 모두 월드 단위, 분대는 (0, 0)에서 시작한다.
import type { FacilityId } from '../content/facilities';
import type { GarrisonGroupDef } from '../content/garrison';
import type { InteriorLayout } from '../interior/layout';

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** hall = 승강 통로, dug = 굴착만 된 빈 방 */
export type RoomKind = 'hall' | 'hangar' | 'command' | 'facility' | 'dug';

export interface DefenseRoom extends Rect {
  kind: RoomKind;
  name: string;
  facility?: FacilityId;
}

/** 지킬 장치. act = 이 막에 적이 노린다 (0부터) */
export interface DefenseDevice {
  id: string;
  room: number;
  x: number;
  y: number;
  name: string;
  /** 잃으면 함락되는 장치 (지휘실) */
  key: boolean;
  act: number;
}

/** 침입 지점. 막이 시작하고 delay 초 뒤에 열린다. (dirX, dirY) = 방 안쪽 방향 */
export interface DefenseBreach {
  room: number;
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  act: number;
  delay: number;
}

/** 싸움의 틀: room = 방 하나 90초, base = 기지 3막 (content/baseDefense.ts) */
export type DefenseScenario = 'room' | 'base';

export interface DefensePlan {
  scenario: DefenseScenario;
  rooms: DefenseRoom[];
  devices: DefenseDevice[];
  breaches: DefenseBreach[];
  /** 격벽으로 막아 둔 방 (표시용, 들어갈 수 없다) */
  sealed: DefenseRoom[];
  /** 스스로 싸우는 아군 방어조 (결정 83). 없으면 분대만 싸운다 */
  garrison?: readonly GarrisonGroupDef[];
  /** 대군: 약한 무리 적이 훨씬 많이 나온다 (결정 83) */
  horde?: boolean;
}

/** 출격 입력에 함께 담는 실내 맵과 방어 배치 */
export interface DefenseMap {
  interior: InteriorLayout;
  defense: DefensePlan;
}

/** (x, y)가 있는 방 번호. 문이나 벽이면 -1 */
export function roomAt(p: DefensePlan, x: number, y: number): number {
  return p.rooms.findIndex((r) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
}
