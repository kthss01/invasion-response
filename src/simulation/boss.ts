// 보스: 300초에 1회 등장, 추적 → 예고(방향 고정) → 돌진 → 추적 FSM.
import { spawnPoint } from './enemies';
import { ticksPerSecond, type Enemy, type RunState } from './state';

export function updateBossSpawn(state: RunState): void {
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
  const p = state.player;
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
        // 예고 시작 시점의 플레이어 방향으로 고정한다. 예고 중 조준 변경 없음.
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

/**
 * 승패 판정. 같은 틱에 플레이어 사망과 보스 격파가 함께 일어나면 패배가 우선한다.
 * 제한 시간 마지막 틱의 보스 격파는 승리로 본다.
 */
export function checkOutcome(state: RunState): void {
  if (state.outcome) return;
  if (state.player.hp <= 0) {
    state.outcome = { result: 'defeat', reason: 'death' };
  } else if (state.bossDefeated) {
    state.outcome = { result: 'victory', reason: 'boss' };
  } else if (state.tick >= Math.round(state.balance.run.timeLimit * ticksPerSecond(state.balance))) {
    state.outcome = { result: 'defeat', reason: 'timeout' };
  }
  if (state.outcome) {
    state.phase = 'ended';
    state.levelUpChoices = [];
    state.events.push({ type: 'runEnded', outcome: state.outcome });
  }
}
