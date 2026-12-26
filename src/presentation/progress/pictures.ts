// 진행 상황의 기체 그림: 격납고와 같은 모형을 작게 굽는다. 제작 중인 기체는 등급만 알므로 기본 무장으로 그린다.
import type { InterceptorRecord } from '../../squad/contract';
import { craftLook } from '../hangar/model';
import { craftCanvas } from '../hangar/stage';

export function craftPicture(craft: InterceptorRecord | string): HTMLCanvasElement {
  const look = typeof craft === 'string' ? { hullType: craft, weapon: 'air-cannon' } : craftLook(craft, {});
  return craftCanvas(look, 'small', 2, 'progress-craft-pic');
}
