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
import { attractGems, collectGems, openLevelUpIfPending } from './progression';
import { checkOutcome, updateBoss, updateBossSpawn } from './boss';
import { updateObjective, updateObjectiveSpawn, updateRadio } from './objectives';
import { updateEnemyShots, updateRangedEnemies } from './ranged';
import { ticksPerSecond, type RunState } from './state';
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
  state.enemyShots = state.enemyShots.filter((s) => s.alive);
  state.gems = state.gems.filter((g) => g.alive);
}

/**
 * 시뮬레이션을 고정 1틱(1/60초) 진행한다. 'playing' 단계에서만 진행되며,
 * 레벨업 선택 중이거나 종료된 런은 시간·적·무기·충돌이 모두 멈춘다.
 *
 * 처리 순서: 시간 → 무전 → 플레이어 이동 → 일반 적 생성 → 보스 생성 → 목표 개체 생성 → 적·보스 이동
 * → 원거리 조준·발사 → 공간 해시 → 겹침 해소 → 무기·발사체 → 접촉 피해 → 적 탄 → XP 수거 → 목표 진행
 * → 정리 → 승패 판정 → 레벨업 선택
 */
export function step(state: RunState): void {
  if (state.phase !== 'playing') return;
  const dt = state.balance.run.fixedDt;
  state.tick += 1;
  state.time = state.tick / ticksPerSecond(state.balance);
  const gemsAtStart = state.gems.length; // 이번 틱에 새로 떨어진 XP 는 다음 틱부터 수거

  updateRadio(state);
  updatePlayer(state, dt);
  updateSpawning(state, dt);
  updateBossSpawn(state);
  updateObjectiveSpawn(state);
  moveEnemies(state, dt);
  updateBoss(state, dt);
  updateRangedEnemies(state, dt);
  rebuildHash(state);
  separateEnemies(state);
  rebuildHash(state);
  updateWeapons(state, dt);
  applyContactDamage(state);
  updateEnemyShots(state, dt);
  attractGems(state, dt);
  collectGems(state, gemsAtStart);
  updateObjective(state);
  compact(state);

  const alive = countNormalAlive(state);
  if (alive > state.stats.peakEnemies) state.stats.peakEnemies = alive;

  // 종료 판정이 레벨업보다 우선한다. 종료된 런은 선택 창을 열지 않는다.
  checkOutcome(state);
  openLevelUpIfPending(state);
}
