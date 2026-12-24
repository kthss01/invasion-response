// 보스: 300초에 1회 등장, 추적 → 예고(방향 고정) → 돌진 → 추적 FSM.
import { enemyTarget, spawnPoint } from './enemies';
import { updateChapterBossIfAny, updateChapterBossSpawn } from './chapterThreats';
import { activeCount, finalizeSquad } from './squad';
import { objectiveAchieved } from './objectives';
import { ticksPerSecond, type Enemy, type RunState, type VictoryReason } from './state';
import { wardStopsDash } from './psi';
import { controlSpeedMul } from './crowdControl';
import { pathDirection, shove } from './walls';
import type { ObjectiveKind } from '../content/chapters';

export function updateBossSpawn(state: RunState): void {
  if (updateChapterBossSpawn(state)) return; // 챕터 4~7 보스 행동·2부 근원체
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
  if (updateChapterBossIfAny(state, dt)) return;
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
        const stepLen = Math.min(boss.speed * controlSpeedMul(state, boss) * dt, d); // 섬광탄에 느려진다
        const way = pathDirection(state, boss, p);
        shove(state, boss, (way ? way.x : dx / d) * stepLen, (way ? way.y : dy / d) * stepLen);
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
      const fromX = boss.x;
      const fromY = boss.y;
      shove(state, boss, brain.dirX * stepLen, brain.dirY * stepLen);
      brain.dashLeft -= stepLen;
      if (wardStopsDash(state, boss, fromX, fromY)) brain.dashLeft = 0; // 감응병의 방어 구역
      if (brain.dashLeft <= 1e-6) {
        brain.mode = 'chase';
        brain.timer = 0;
      }
      break;
    }
  }
}

/** 목표 종류별 승리 사유. 새 목표 종류를 추가하면 여기서 컴파일 오류로 누락을 알 수 있다. */
const VICTORY_REASON: Record<ObjectiveKind, VictoryReason> = { survive: 'boss', recover: 'extracted', capture: 'captured', rescue: 'rescued', destroy: 'destroyed', defuse: 'defused', escort: 'delivered', covert: 'covert', defend: 'held', raid: 'raided' };

/**
 * 승패 판정 (설계 6·8·12.1절). 탈출은 수송기(dropship.ts)가 떠난 뒤(phase 'gone') 정한다.
 * - 수송기가 떠남: 탄 대원이 있으면 목표 달성 = 승리, 미달성 = 제한 시간 호출이면 'timeout', 그 밖은 철수('aborted').
 *   아무도 타지 못했으면 전멸('death').
 * - 이륙 연출 중(departing): 결과를 보류한다(구역 밖 대원은 이미 전사·실종 처리).
 * - 그 밖에 활동 대원이 0 이면 전멸('death'). 같은 틱에 전멸과 이륙이 겹치면 dropship.ts 가 먼저 이륙을 정한다.
 * 목표 종류별 달성 조건: 생존 = 지휘체 처치, 회수 = 잔해 전부 회수 + 후송기 도착 시각, 포획 = 제압 후 누적 확보.
 */
export function checkOutcome(state: RunState): void {
  if (state.outcome) return;
  const ship = state.dropship;
  const defend = state.objective.kind === 'defend' ? state.objective : null;
  if (defend?.held) {
    state.outcome = { result: 'victory', reason: 'held' };
    // 막아 내면 출혈 중이던 대원도 살아남는다 (보고에서는 부상)
    for (const s of state.squad) if (s.state === 'downed') s.state = 'carried';
  } else if (defend?.fallen) {
    state.outcome = { result: 'defeat', reason: 'overrun' };
  } else if (ship && ship.phase === 'gone') {
    if (ship.boarded.length === 0) state.outcome = { result: 'defeat', reason: 'death' };
    else if (objectiveAchieved(state)) state.outcome = { result: 'victory', reason: VICTORY_REASON[state.objective.kind] };
    else state.outcome = { result: 'defeat', reason: ship.cause === 'timeout' ? 'timeout' : 'aborted' };
  } else if (ship && ship.phase === 'departing') {
    return;
  } else if (activeCount(state) === 0) {
    state.outcome = { result: 'defeat', reason: 'death' };
  }
  if (state.outcome) finalizeSquad(state, state.outcome.reason === 'death');
  if (state.outcome) {
    state.phase = 'ended';
    state.levelUpChoices = [];
    state.events.push({ type: 'runEnded', outcome: state.outcome });
  }
}
