// 장면 모음. 묶음별 파일(scenes/<묶음>.ts)에서 모아 id 로 찾는다.
import type { SceneArt, SceneGroup } from '../stage';
import { SCENE_GROUPS } from '../stage';
import { ASSAULT_SCENES } from './assault';
import { COMMAND_SCENES } from './command';
import { ENGINEER_SCENES } from './engineer';
import { GEAR_SCENES } from './gear';
import { HEAVY_SCENES } from './heavy';
import { INFANTRY_SCENES } from './infantry';
import { MASTERY_SCENES } from './mastery';
import { MECH_SCENES } from './mech';
import { PSI_SCENES } from './psi';
import { ROCKETEER_SCENES } from './rocketeer';
import { SNIPER_SCENES } from './sniper';
import { SQUAD_SCENES } from './squad';
import { SUPPORT_SCENES } from './support';
import { TRAINING_SCENES } from './training';

export const SCENES_BY_GROUP: Readonly<Record<SceneGroup, readonly SceneArt[]>> = {
  assault: ASSAULT_SCENES,
  infantry: INFANTRY_SCENES,
  rocketeer: ROCKETEER_SCENES,
  heavy: HEAVY_SCENES,
  sniper: SNIPER_SCENES,
  support: SUPPORT_SCENES,
  engineer: ENGINEER_SCENES,
  mech: MECH_SCENES,
  psi: PSI_SCENES,
  squad: SQUAD_SCENES,
  command: COMMAND_SCENES,
  training: TRAINING_SCENES,
  mastery: MASTERY_SCENES,
  gear: GEAR_SCENES,
};

const BY_ID = new Map<string, SceneArt>(SCENE_GROUPS.flatMap((g) => SCENES_BY_GROUP[g]).map((a) => [a.id, a]));

/** 그려 둔 장면의 id (묶음 순서) */
export const SCENE_IDS: readonly string[] = [...BY_ID.keys()];

/** id 의 장면. 아직 그리지 않았으면 undefined */
export function findScene(id: string): SceneArt | undefined {
  return BY_ID.get(id);
}
