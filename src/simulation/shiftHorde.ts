// 뱀서 전환의 많은 적 (docs/design/15-survivor-shift.md 3절) [잠정].
// 무리(척후체·추진 척후체)의 생성만 늘리고 체력을 낮춘다. 단단한 적·특수한 적·무리장·정예의 수와 체력은 그대로 둔다.
import type { Balance, SpawnKind } from '../content/balance';
import type { ChapterDef } from '../content/chapters';
import { SHIFT, type HordeStep } from '../content/survivorShift';
import type { RunLaunch } from '../squad/contract';
import type { Enemy, RunState } from './state';

const HORDE_KINDS: readonly SpawnKind[] = ['chaser', 'runner'];

/** 위협도에 맞는 배율 (표 사이는 곧게 잇고, 표 밖은 끝 값) */
export function hordeScale(threat: number): Omit<HordeStep, 'threat'> {
  const steps = SHIFT.horde.steps;
  if (threat <= steps[0].threat) return steps[0];
  for (let i = 1; i < steps.length; i++) {
    const a = steps[i - 1];
    const b = steps[i];
    if (threat > b.threat) continue;
    const k = (threat - a.threat) / (b.threat - a.threat);
    const mix = (x: number, y: number): number => x + (y - x) * k;
    return { rateMul: mix(a.rateMul, b.rateMul), hpMul: mix(a.hpMul, b.hpMul), damageMul: mix(a.damageMul, b.damageMul) };
  }
  return steps[steps.length - 1];
}

/** 이 런의 분대 무기 단계 피해 배율 평균 (전술 피해의 기준) */
function squadPower(b: Balance, launch: RunLaunch): number {
  return launch.squad.reduce((a, s) => a + b.weaponTiers[s.loadout.weaponTier].damageMul, 0) / Math.max(1, launch.squad.length);
}

/** 뱀서 전환 런의 밸런스 복사본: 생성 표, 상한, 무리장 간격, 드론과 충격파 수치 */
export function shiftBalance(base: Balance, launch: RunLaunch, chapter: ChapterDef): Balance {
  const b = structuredClone(base);
  if (launch.survivorShift?.horde !== false) {
    const { rateMul } = hordeScale(launch.threat);
    for (const seg of b.spawn.schedule) {
      let total = 0;
      let horde = 0;
      for (const [k, w] of Object.entries(seg.weights) as [SpawnKind, number][]) {
        total += w;
        if (HORDE_KINDS.includes(k)) horde += w;
      }
      if (horde <= 0) continue;
      // 무리 몫만 늘린다: 나머지 종류가 1초에 나오는 수는 그대로다
      seg.rate *= (total - horde + horde * rateMul) / total;
      for (const k of HORDE_KINDS) if (seg.weights[k] !== undefined) seg.weights[k] = seg.weights[k]! * rateMul;
    }
    b.spawn.maxActive = launch.interior || chapter.interior ? SHIFT.horde.wallCap : SHIFT.horde.cap;
    b.crowdRoles.packs.every = Math.round(b.crowdRoles.packs.every * rateMul); // 무리장 수는 그대로
  }
  const power = squadPower(b, launch);
  const { escortDrone: d, shockwave: w } = SHIFT.tactics;
  Object.assign(b.weapons.orbit, { blades: d.count.slice(), orbitRadius: d.orbitRadius, bladeRadius: d.bladeRadius, damage: d.count.map(() => d.damage * power), rehitInterval: d.rehit, angularSpeed: d.angularSpeed });
  Object.assign(b.weapons.pulse, { cooldown: w.cooldown, radius: w.radius.slice(), damage: w.radius.map(() => w.damage * power) });
  return b;
}

/** 정예 변형 확률 배율: 무리는 수가 는 만큼 낮춰 정예 수를 그대로 둔다 */
export function hordeEliteMul(state: RunState, e: Enemy): number {
  return state.shift && state.shift.hordeRate > 1 && isHordeKind(e) ? 1 / state.shift.hordeRate : 1;
}

function isHordeKind(e: Enemy): boolean {
  return (e.kind === 'chaser' || e.kind === 'runner') && !e.ranged && !e.role;
}

/** 방금 생성 표에서 나온 적들(state.enemies 의 from 번째부터)의 체력과 접촉 피해를 낮춘다. 정예와 무리장은 그대로 */
export function weakenHorde(state: RunState, from: number): void {
  const shift = state.shift;
  if (!shift || shift.hordeRate <= 1) return;
  for (let i = from; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (!isHordeKind(e) || e.variant === 'elite' || e.pack?.leaderId === e.id) continue;
    e.hp = e.maxHp = Math.max(1, Math.round(e.maxHp * shift.hordeHp));
    e.contactDamage = Math.max(1, Math.round(e.contactDamage * shift.hordeDamage));
    e.horde = true;
  }
}

/** 전리품 확률 배율: 늘어난 무리는 수가 는 만큼 낮춰 작전 하나의 총량을 지킨다 */
export function hordeLootMul(state: RunState, e: Enemy): number {
  return e.horde && state.shift ? 1 / state.shift.hordeRate : 1;
}
