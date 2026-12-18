// 보스: 300초에 1회 등장, 추적 → 예고(방향 고정) → 돌진 → 추적 FSM.
import { enemyTarget, spawnPoint } from './enemies';
import { activeCount, finalizeSquad } from './squad';
import { objectiveAchieved, squadAtExtraction } from './objectives';
import { ticksPerSecond, type Enemy, type RunState, type VictoryReason } from './state';
import type { ObjectiveKind } from '../content/chapters';

export function updateBossSpawn(state: RunState): void {
  if (!state.chapter.boss.enabled) return;
  if (state.bossSpawned || state.tick < Math.round(state.balance.run.bossTime * ticksPerSecond(state.balance))) return;
  const b = state.balance.boss;
  const pt = spawnPoint(state);
  const boss: Enemy = {
    id: state.nextId++,
    kind: 'boss',
    x: pt.x,
    y: pt.y,
    radius: b.radius,
    hp: b.hp,
    maxHp: b.hp,
    speed: b.speed,
    contactDamage: b.contactDamage,
    xp: 0,
    alive: true,
    hitFlash: 0,
    orbitReady: 0,
    brain: { mode: 'chase', timer: 0, dirX: 1, dirY: 0, dashLeft: 0 },
    ranged: null,
    elite: null,
    captureHp: 0,
    suppressed: false,
  };
  // 보스는 일반 적 상한과 별도 슬롯이다.
  state.enemies.push(boss);
  state.boss = boss;
  state.bossSpawned = true;
  state.events.push({ type: 'bossSpawned' });
}

export function updateBoss(state: RunState, dt: number): void {
  const boss = state.boss;
  if (!boss || !boss.alive || !boss.brain) return;
  const cfg = state.balance.boss;
  const brain = boss.brain;
  const p = enemyTarget(state, boss); // 가장 가까운 활동 중 대원
  brain.timer += dt;

  switch (brain.mode) {
    case 'chase': {
      const dx = p.x - boss.x;
      const dy = p.y - boss.y;
      const d = Math.hypot(dx, dy);
      if (d > 1e-6) {
        const stepLen = Math.min(boss.speed * dt, d);
        boss.x += (dx / d) * stepLen;
        boss.y += (dy / d) * stepLen;
      }
      if (brain.timer >= cfg.dashInterval) {
        // 예고 시작 시점의 대상 방향으로 고정한다. 예고 중 조준 변경 없음.
        const len = d > 1e-6 ? d : 1;
        brain.dirX = d > 1e-6 ? dx / len : 1;
        brain.dirY = d > 1e-6 ? dy / len : 0;
        brain.mode = 'telegraph';
        brain.timer = 0;
        state.events.push({ type: 'bossTelegraph' });
      }
      break;
    }
    case 'telegraph':
      // 예고 중에는 정지
      if (brain.timer >= cfg.telegraphTime) {
        brain.mode = 'dash';
        brain.timer = 0;
        brain.dashLeft = cfg.dashDistance;
        state.events.push({ type: 'bossDash' });
      }
      break;
    case 'dash': {
      const stepLen = Math.min(cfg.dashSpeed * dt, brain.dashLeft);
      boss.x += brain.dirX * stepLen;
      boss.y += brain.dirY * stepLen;
      brain.dashLeft -= stepLen;
      if (brain.dashLeft <= 1e-6) {
        brain.mode = 'chase';
        brain.timer = 0;
      }
      break;
    }
  }
}

/** 목표 종류별 승리 사유. 새 목표 종류를 추가하면 여기서 컴파일 오류로 누락을 알 수 있다. */
const VICTORY_REASON: Record<ObjectiveKind, VictoryReason> = { survive: 'boss', recover: 'extracted', capture: 'captured' };

/**
 * 승패 판정 (설계 6·8절). 같은 틱에 전멸과 탈출이 함께 일어나면 전멸(패배)이 우선한다.
 * - 전멸: 활동 대원 0 → 패배('death')
 * - 탈출: 후송 지점이 열린 뒤 분대 중심이 반경 안 → 목표를 달성했으면 승리, 철수로 연 지점이면 패배('aborted')
 * - 제한 시간: 목표 달성 전에 시간이 다하면 패배('timeout', 생존 대원은 강제 후송). 목표를 달성한 뒤에는 시간 제한 없이 탈출을 기다린다.
 * 목표 종류별 달성 조건: 생존 = 지휘체 처치, 회수 = 잔해 전부 회수 + 후송기 도착, 포획 = 제압 후 누적 확보.
 */
export function checkOutcome(state: RunState): void {
  if (state.outcome) return;
  if (activeCount(state) === 0) {
    state.outcome = { result: 'defeat', reason: 'death' };
  } else if (squadAtExtraction(state)) {
    state.outcome = objectiveAchieved(state)
      ? { result: 'victory', reason: VICTORY_REASON[state.objective.kind] }
      : { result: 'defeat', reason: 'aborted' };
  } else if (!objectiveAchieved(state) && state.tick >= Math.round(state.balance.run.timeLimit * ticksPerSecond(state.balance))) {
    state.outcome = { result: 'defeat', reason: 'timeout' };
  }
  if (state.outcome) finalizeSquad(state, state.outcome.reason === 'death');
  if (state.outcome) {
    state.phase = 'ended';
    state.levelUpChoices = [];
    state.events.push({ type: 'runEnded', outcome: state.outcome });
  }
}
