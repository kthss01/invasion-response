// 피해 계산, 적 사망 처리, 보상 생성. 사망과 보상은 이 파일 한 곳에서만 처리한다.
import type { Enemy, RunState } from './state';

/** 공격력 패시브를 반영한 피해량(정수 반올림) */
export function scaledDamage(state: RunState, base: number): number {
  const bonus = state.balance.passives.might.perLevel * state.passiveLevels.might;
  return Math.round(base * (1 + bonus));
}

/**
 * 적에게 피해를 준다. 이미 죽은 적은 무시하므로 같은 적이 두 번 사망 처리되지 않는다.
 * @returns 이번 피해로 적이 사망했는지 여부
 */
export function damageEnemy(state: RunState, enemy: Enemy, amount: number): boolean {
  if (!enemy.alive || enemy.suppressed || amount <= 0) return false;
  // 엘리트 보호막이 먼저 흡수하고, 남은 피해만 HP 로 넘어간다.
  let hpDamage = amount;
  const elite = enemy.elite;
  if (elite) {
    elite.sinceHit = 0;
    if (elite.shield > 0) {
      const absorbed = Math.min(elite.shield, amount);
      elite.shield -= absorbed;
      hpDamage -= absorbed;
      if (elite.shield <= 0) state.events.push({ type: 'shieldBroken', x: enemy.x, y: enemy.y });
    }
  }
  enemy.hp -= hpDamage;
  enemy.hitFlash = 0.1;
  state.events.push({ type: 'enemyHit', x: enemy.x, y: enemy.y, amount });
  if (hpDamage <= 0) return false;
  // 포획 대상: HP 가 임계값 이하가 되면 처치되지 않고 제압된다(치명타여도 HP 1 이상 유지).
  if (enemy.captureHp > 0 && enemy.hp <= enemy.captureHp) {
    enemy.hp = Math.max(1, enemy.hp);
    enemy.suppressed = true;
    enemy.speed = 0;
    enemy.contactDamage = 0;
    return false;
  }
  if (enemy.hp > 0) return false;

  enemy.alive = false;
  enemy.hp = 0;
  state.kills += 1;
  state.events.push({ type: 'enemyKilled', kind: enemy.kind, x: enemy.x, y: enemy.y });
  if (enemy.kind === 'boss') {
    state.bossDefeated = true;
  } else if (enemy.xp > 0) {
    state.gems.push({ x: enemy.x, y: enemy.y, value: enemy.xp, alive: true });
  }
  return true;
}

/** 플레이어 접촉 피해. 무적 중이면 무시한다. */
export function damagePlayer(state: RunState, amount: number): void {
  const p = state.player;
  if (amount <= 0 || p.invuln > 0 || p.hp <= 0) return;
  p.hp = Math.max(0, p.hp - amount);
  p.invuln = state.balance.player.invulnTime;
  state.stats.damageTaken += amount;
  state.events.push({ type: 'playerHurt', amount });
}
