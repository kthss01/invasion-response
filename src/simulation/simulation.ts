// 고정 스텝 시뮬레이션의 진입점. 시스템 실행 순서를 이 파일 한 곳에서 관리한다.
import { normalizeInput } from '../core/math';
import {
  applyContactDamage,
  countNormalAlive,
  moveEnemies,
  rebuildHash,
  separateEnemies,
  updateSpawning,
} from './enemies';
import { collectGems, openLevelUpIfPending } from './progression';
import type { RunState } from './state';
import { updateWeapons } from './weapons';

/** 이동 입력 설정 (대각선은 길이 1로 보정) */
export function setMoveInput(state: RunState, x: number, y: number): void {
  const v = normalizeInput(x, y);
  state.moveX = v.x;
  state.moveY = v.y;
}

export function playerSpeed(state: RunState): number {
  const b = state.balance;
  return b.player.speed * (1 + b.passives.speed.perLevel * state.passiveLevels.speed);
}

function updatePlayer(state: RunState, dt: number): void {
  const p = state.player;
  if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
  if (state.moveX === 0 && state.moveY === 0) return;
  const speed = playerSpeed(state);
  p.x += state.moveX * speed * dt;
  p.y += state.moveY * speed * dt;
  p.faceX = state.moveX;
  p.faceY = state.moveY;
}

function compact(state: RunState): void {
  state.enemies = state.enemies.filter((e) => e.alive);
  state.projectiles = state.projectiles.filter((p) => p.alive);
  state.gems = state.gems.filter((g) => g.alive);
}

/**
 * 시뮬레이션을 dt 초 진행한다. 'playing' 단계에서만 진행되며,
 * 레벨업 선택 중이거나 종료된 런은 시간·적·무기·충돌이 모두 멈춘다.
 */
export function step(state: RunState, dt: number): void {
  if (state.phase !== 'playing') return;
  state.time += dt;
  const gemsAtStart = state.gems.length; // 이번 틱에 새로 떨어진 XP 는 다음 틱부터 수거

  updatePlayer(state, dt);
  updateSpawning(state, dt);
  moveEnemies(state, dt);
  rebuildHash(state);
  separateEnemies(state);
  rebuildHash(state);
  updateWeapons(state, dt);
  applyContactDamage(state);
  collectGems(state, gemsAtStart);
  compact(state);

  const alive = countNormalAlive(state);
  if (alive > state.stats.peakEnemies) state.stats.peakEnemies = alive;

  openLevelUpIfPending(state);
}
