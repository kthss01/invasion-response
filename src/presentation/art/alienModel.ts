// 적 ID → 그림용 외계인 모형. 작전에서 만나는 것과 같은 몸(aliens/catalog.ts)을 쓴다.
import type { Pose, Trim } from '../aliens/body';
import type { LookId } from '../aliens/bake';
import { LOOKS } from '../aliens/catalog';
import type { Model } from './paint';

/** 적 설계 ID 가 외형 ID 와 다른 것 */
const LOOK_OF: Readonly<Record<string, { look: LookId; trim?: Trim }>> = {
  invasion_leader: { look: 'boss' },
  elite_trooper: { look: 'trooper', trim: { elite: true } },
};

export function alienLook(enemyId: string): { look: LookId; trim: Trim } | null {
  if (Object.hasOwn(LOOK_OF, enemyId)) return { look: LOOK_OF[enemyId].look, trim: LOOK_OF[enemyId].trim ?? {} };
  return Object.hasOwn(LOOKS, enemyId) ? { look: enemyId as LookId, trim: {} } : null;
}

/** stand = 앞을 보고 섬, float = 표본 수조에 떠 있음, lie = 해부대에 누움 */
export type AlienPose = 'stand' | 'float' | 'lie';

const POSES: Readonly<Record<AlienPose, { pose: Pose; yaw: number }>> = {
  stand: { pose: { name: 'move', k: 0.25 }, yaw: 1.2 },
  float: { pose: { name: 'hurt', k: 1 }, yaw: 1.05 },
  lie: { pose: { name: 'die', k: 1 }, yaw: 0.35 },
};

export function alienModel(enemyId: string, pose: AlienPose): Model {
  const a = alienLook(enemyId);
  if (!a) throw new Error(`외형을 모르는 적: ${enemyId}`);
  const p = POSES[pose];
  return (g) => g.at([0, 0, 0], { yaw: p.yaw }, () => LOOKS[a.look].draw(g, p.pose, a.trim));
}

/** 살이 아니라 기계인 적: 해부 대신 분해대에 올린다 */
export const MACHINES: ReadonlySet<string> = new Set(['repair_drone', 'unfolder', 'walker']);
