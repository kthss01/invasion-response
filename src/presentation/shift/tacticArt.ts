// 전술 ID → 카드 장면·HUD 아이콘, 진화 ID → 아이콘. 새 전술이 생기면 여기 한 줄과 tacticScenes.ts·sweepScenes.ts 의 장면 하나를 더한다.
import type { ComboId, TacticId } from '../../content/survivorShift';
import { abilityIconCanvas } from '../hud/abilityIcons';
import type { SceneId } from './tacticScenes';

export const TACTIC_ART: Record<TacticId, { scene: SceneId; icon: string }> = {
  // 지원 화기
  barrage: { scene: 'barrage', icon: 'tacShell' },
  seekers: { scene: 'seekers', icon: 'tacSeeker' },
  escortDrone: { scene: 'escortDrone', icon: 'drone' },
  mineTrail: { scene: 'mineTrail', icon: 'tacMine' },
  flameRing: { scene: 'flameRing', icon: 'tacFire' },
  lanceBeam: { scene: 'lanceBeam', icon: 'tacFan' },
  arcBolt: { scene: 'arcBolt', icon: 'tacStrafe' },
  cryoField: { scene: 'cryoField', icon: 'tacGas' },
  shockwave: { scene: 'shockwave', icon: 'counter' },
  gravityWell: { scene: 'gravityWell', icon: 'tacDecoy' },
  jointFire: { scene: 'jointFire', icon: 'tacSnipe' },
  // 강화
  pierce: { scene: 'pierce', icon: 'pierce' },
  fireRate: { scene: 'fireRate', icon: 'tacRate' },
  mobility: { scene: 'mobility', icon: 'tacBoot' },
  recovery: { scene: 'recovery', icon: 'tacMagnet' },
  rapidReload: { scene: 'rapidReload', icon: 'tacMag' },
  chainBlast: { scene: 'chainBlast', icon: 'tacBlast' },
  gearCycle: { scene: 'gearCycle', icon: 'tacGear' },
  fieldAid: { scene: 'fieldAid', icon: 'plate' },
};

/** 진화 아이콘의 ID (abilityIcons.ts): 원래 지원 화기의 그림에 금색을 더한 것 */
export const comboIconId = (id: ComboId): string => `evo-${id}`;

function icon(key: string): HTMLCanvasElement {
  const c = abilityIconCanvas(key) ?? document.createElement('canvas');
  c.className = 'shift-icon';
  return c;
}

export function tacticIcon(id: TacticId): HTMLCanvasElement {
  return icon(TACTIC_ART[id].icon);
}

/** 진화한 지원 화기의 아이콘 */
export function comboIcon(id: ComboId): HTMLCanvasElement {
  return icon(comboIconId(id));
}
