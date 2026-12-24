// 많은 적 (결정 82, docs/design/08-level-design.md 3.4) [잠정].
// 무리 적(잿빛 척후체·추진 척후체)만 수를 늘리고 하나하나를 약하게 한다. 생성 일정은 그대로 두고, 무리 적이 하나 뽑힐 때마다 여러 기를 내보낸다.
// 그래서 갑주·사수·역할 적·정예·무리장의 수와 "일반 적 몇 기를 대신한다"는 예산 규칙은 바뀌지 않는다.
// 뱀서 전환의 많은 적(shiftHorde.ts)은 자기 배율을 쓰므로 이 배율과 겹치지 않는다. 뱀서 전환에서 많은 적만 끄면 캠페인과 같은 이 배율을 쓴다.
// 배율은 출격 때 launch.ts 가 balance.missionScale.horde 에서 정해 balance.spawn.horde 에 적는다. count 가 1 이면 이 파일은 아무것도 바꾸지 않는다.
import type { Balance, SpawnKind } from '../content/balance';
import type { ChapterDef } from '../content/chapters';
import type { RunLaunch } from '../squad/contract';
import { rivalActive } from './rival/beacon';
import { shiftEnabled } from './shift';
import type { Enemy, RunState } from './state';

export interface HordeScale {
  /** 무리 적이 하나 뽑힐 때 실제로 나오는 수 (평균) */
  count: number;
  /** 무리 적 한 기의 HP·접촉 피해 배율 */
  hp: number;
  damage: number;
}

/** 이 출격의 무리 배율. 기지 방어전·비밀 작전·뱀서 전환·위협도 0(도구와 테스트의 기준 출격)은 null */
export function resolveHorde(balance: Balance, launch: RunLaunch, chapter: ChapterDef): (HordeScale & { maxActive: number }) | null {
  if (launch.threat <= 0 || launch.defense || (shiftEnabled(launch, chapter.objective.kind) && launch.survivorShift?.horde !== false) || chapter.objective.kind === 'covert' || chapter.objective.kind === 'defend') return null;
  const cfg = balance.missionScale.horde;
  if (launch.interior || chapter.interior) return cfg.indoor;
  const steps = cfg.byThreat;
  const t = launch.threat;
  let i = 0;
  while (i < steps.length - 1 && t >= steps[i + 1].threat) i++;
  const a = steps[i];
  const b = steps[Math.min(i + 1, steps.length - 1)];
  const p = b.threat > a.threat ? Math.min(1, Math.max(0, (t - a.threat) / (b.threat - a.threat))) : 0;
  const mix = (x: number, y: number): number => x + (y - x) * p;
  const tune = cfg.byChapter[launch.mission.chapterId ?? ''];
  const share = (cfg.kindShare[launch.mission.kind] ?? 1) * (tune?.share ?? 1);
  return { count: 1 + (mix(a.count, b.count) - 1) * share, hp: mix(a.hp, b.hp) * (tune?.hp ?? 1), damage: mix(a.damage, b.damage) * (tune?.damage ?? 1), maxActive: cfg.maxActive };
}

/** 지금 무리 배율이 걸려 있는가. 응답회가 나오는 테스트 모드 런에는 걸지 않는다 */
function active(state: RunState): boolean {
  return state.balance.spawn.horde.count > 1 && !rivalActive(state);
}

/** 이 종류의 생성 하나가 몇 기인가 (소수 몫은 모아 두었다가 한 기로 낸다. 난수를 쓰지 않는다) */
export function hordeCopies(state: RunState, kind: SpawnKind): number {
  if (!active(state) || !state.balance.missionScale.crowdKinds.includes(kind)) return 1;
  const total = (state.hordeCarry ?? 0) + state.balance.spawn.horde.count;
  const n = Math.floor(total + 1e-9);
  state.hordeCarry = total - n;
  return n;
}

/** 구조물·지휘 개체·경보가 한 번에 부르는 수 */
export function hordeBatch(state: RunState, kind: SpawnKind, count: number): number {
  let n = 0;
  for (let i = 0; i < count; i++) n += hordeCopies(state, kind);
  return n;
}

/** 무리장이 데려오는 무리원 하나가 쓰는 생성 예산. 예산 하나가 여러 기이므로 그만큼 적게 쓴다 */
export function hordeUnitCost(state: RunState): number {
  return active(state) ? 1 / state.balance.spawn.horde.count : 1;
}

/** 평범한 무리 적이면 약하게 만든다. 정예·무리장·역할 적·원거리 적은 그대로 둔다 */
export function weakenCrowd(state: RunState, e: Enemy): void {
  if (!active(state) || e.horde || e.variant === 'elite' || e.ranged || e.role || e.pack?.leaderId === e.id) return;
  if (!state.balance.missionScale.crowdKinds.includes(e.kind as SpawnKind)) return;
  const h = state.balance.spawn.horde;
  e.hp = e.maxHp = Math.max(1, Math.round(e.maxHp * h.hp));
  e.contactDamage = Math.max(1, Math.round(e.contactDamage * h.damage));
  e.horde = true;
}

/** 처치 전리품 확률 배율: 수가 는 만큼 낮춰 작전 하나의 재료 기대량을 지킨다 */
export function crowdLootMul(state: RunState, e: Enemy): number {
  return e.horde ? 1 / state.balance.spawn.horde.count : 1;
}
