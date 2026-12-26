// 전술이 일한 순간을 HUD 의 전술 칸에 알린다 (검토 C10).
// 이벤트는 HUD 를 고치기 전에 비워지므로, 전장 효과(shiftFx.ts)가 적어 두고 분대 레벨 칸(shiftHud.ts)이 꺼내 간다.
import type { TacticId } from '../../content/survivorShift';
import type { GameEvent, TacticBlastSource } from '../../simulation/state';

const BLAST: Partial<Record<TacticBlastSource, TacticId>> = { chain: 'mineTrail', shell: 'barrage', mine: 'mineTrail', missile: 'seekers', well: 'gravityWell', fire: 'flameRing', droneShell: 'escortDrone' };

const fired = new Set<TacticId>();

export function noteTacticFired(ev: GameEvent): void {
  let id: TacticId | undefined;
  if (ev.type === 'tacticLaunch') id = ev.id;
  else if (ev.type === 'tacticBlast') id = BLAST[ev.src];
  else if (ev.type === 'tacticStrafe') id = 'arcBolt';
  else if (ev.type === 'tacticFan') id = 'lanceBeam';
  else if (ev.type === 'tacticBeam') id = 'jointFire';
  else if (ev.type === 'droneShot') id = 'escortDrone';
  else if (ev.type === 'pulse') id = 'shockwave';
  else if (ev.type === 'tacticHeal') id = 'fieldAid';
  if (id) fired.add(id);
}

/** 지난번에 꺼낸 뒤로 일한 전술. 꺼내면 비워진다 */
export function takeTacticFired(): TacticId[] {
  if (fired.size === 0) return [];
  const out = [...fired];
  fired.clear();
  return out;
}
