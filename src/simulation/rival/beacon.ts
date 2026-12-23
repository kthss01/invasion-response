// 유인 신호기와 외계 무리 (계획 12 의 3.2). 켜진 신호기만큼 무리가 그 방향에서 온다. 신호기가 없는 런은 비율만 줄인다.
import { COVERT } from '../../content/covertMissions';
import { RIVAL } from '../../content/rival';
import { createEnemy } from '../enemies';
import type { RunState } from '../state';
import { radioOnce, type RivalRun } from './cell';

export interface RivalBeacon {
  x: number;
  y: number;
  on: boolean;
  /** 부술 수 있는 신호기의 적 id. -1 이면 해킹으로만 끈다 (비밀 작전) */
  enemyId: number;
}

/** 응답회의 사람과 신호기에 곱하는 체력 배율 */
export function rivalHpMul(state: RunState): number {
  return Math.pow(state.balance.spawn.objectiveHpMul, RIVAL.hpExp);
}

/** 이 런에 응답회가 나오는가: 테스트 모드에서 켰거나 비밀 작전이다 */
export function rivalActive(state: RunState): boolean {
  return state.sandbox?.rivalCrowd !== undefined || state.objective.kind === 'covert';
}

/** 일반 적 생성 속도 배율. 응답회가 없는 런은 1 */
export function rivalCrowdMul(state: RunState): number {
  if (!rivalActive(state)) return 1;
  const o = state.objective;
  const base = state.sandbox?.rivalCrowd ?? (o.kind === 'covert' ? COVERT.crowd[o.mode] : 1);
  const run = state.rival;
  if (!run) return base;
  if (run.hackLeft > 0) return 0;
  const surge = run.surge ? RIVAL.chief.crowdMul : 1;
  if (run.beacons.length === 0) return base * surge;
  let on = 0;
  for (const b of run.beacons) if (b.on) on++;
  // 수석 응답자의 신호기는 바깥 신호기가 꺼져도 무리를 부른다
  return run.surge ? base * surge : (base * on) / run.beacons.length;
}

/** 무리가 나올 자리: 켜진 신호기 하나를 골라 그쪽 화면 밖. 신호기가 없으면 null (평소 규칙) */
export function rivalSpawnPoint(state: RunState): { x: number; y: number } | null {
  const run = state.rival;
  if (!run || run.beacons.length === 0) return null;
  const on = run.beacons.filter((b) => b.on);
  if (on.length === 0) return null;
  const b = on[Math.min(on.length - 1, Math.floor(run.rng.next() * on.length))];
  const a = Math.atan2(b.y - state.player.y, b.x - state.player.x) + run.rng.range(-RIVAL.beacon.spread, RIVAL.beacon.spread);
  const d = run.rng.range(state.balance.world.spawnDistanceMin, state.balance.world.spawnDistanceMax);
  return { x: state.player.x + Math.cos(a) * d, y: state.player.y + Math.sin(a) * d };
}

/** 신호기를 세운다. 분대 둘레를 고르게 나눈 방향에 하나씩 */
export function placeBeacons(state: RunState, run: RivalRun, n: number, breakable: boolean): void {
  const base = run.rng.range(0, Math.PI * 2);
  for (let i = 0; i < n; i++) {
    const a = base + ((i + run.rng.range(-0.2, 0.2)) * Math.PI * 2) / n;
    const d = run.rng.range(RIVAL.beacon.distMin, RIVAL.beacon.distMax);
    addBeacon(state, run, state.player.x + Math.cos(a) * d, state.player.y + Math.sin(a) * d, breakable);
  }
}

export function addBeacon(state: RunState, run: RivalRun, x: number, y: number, breakable: boolean): RivalBeacon {
  const b: RivalBeacon = { x, y, on: true, enemyId: -1 };
  if (breakable) {
    const e = createEnemy(state, 'brute', x, y);
    e.role = 'rival_beacon';
    e.fixed = true;
    e.hp = e.maxHp = Math.round(RIVAL.beacon.hp * rivalHpMul(state));
    e.speed = 0;
    e.contactDamage = 0;
    e.radius = RIVAL.beacon.radius;
    e.xp = 0;
    b.enemyId = e.id;
  }
  run.beacons.push(b);
  return b;
}

/** 부서진 신호기를 끈다 */
export function updateBeacons(state: RunState, run: RivalRun): void {
  for (const b of run.beacons) {
    if (!b.on || b.enemyId < 0 || state.enemies.some((e) => e.id === b.enemyId && e.alive)) continue;
    b.on = false;
    run.stats.beacons += 1;
    radioOnce(state, run.beacons.some((o) => o.on) ? RIVAL.radio.beaconDown : RIVAL.radio.beaconsClear);
  }
}
