// 전술 ID → 카드 장면·HUD 아이콘. 새 전술이 생기면 여기 한 줄과 tacticScenes.ts·sweepScenes.ts 의 장면 하나를 더한다.
import type { TacticId } from '../../content/survivorShift';
import { abilityIconCanvas } from '../hud/abilityIcons';
import type { SceneId } from './tacticScenes';

export const TACTIC_ART: Record<TacticId, { scene: SceneId; icon: string }> = {
  pierce: { scene: 'pierce', icon: 'pierce' },
  chainBlast: { scene: 'chain', icon: 'blast' },
  escortDrone: { scene: 'drone', icon: 'drone' },
  shockwave: { scene: 'shockwave', icon: 'counter' },
  rapidReload: { scene: 'reload', icon: 'swift' },
  fieldAid: { scene: 'aid', icon: 'medic' },
  barrage: { scene: 'barrage', icon: 'tacShell' },
  flameRing: { scene: 'flame', icon: 'tacFlame' },
  arcBolt: { scene: 'arc', icon: 'tacArc' },
  lanceBeam: { scene: 'lance', icon: 'tacLance' },
  mineTrail: { scene: 'mines', icon: 'tacMine' },
  seekers: { scene: 'seekers', icon: 'tacSeeker' },
  cryoField: { scene: 'cryo', icon: 'tacCryo' },
  gravityWell: { scene: 'well', icon: 'tacWell' },
  jointFire: { scene: 'joint', icon: 'tacJoint' },
  gearCycle: { scene: 'gear', icon: 'tacGear' },
};

export function tacticIcon(id: TacticId): HTMLCanvasElement {
  const c = abilityIconCanvas(TACTIC_ART[id].icon) ?? document.createElement('canvas');
  c.className = 'shift-icon';
  return c;
}
