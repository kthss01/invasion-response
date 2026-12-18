// 피해 계산, 적 사망 처리, 보상 생성. 사망과 보상은 이 파일 한 곳에서만 처리한다.
import type { Enemy, RunState } from './state';

/** 공격력 패시브를 반영한 피해량(정수 반올림) */
export function scaledDamage(state: RunState, base: number): number {
  const bonus = state.balance.passives.might.perLevel * state.passiveLevels.might;
  return Math.round(base * (1 + bonus));
}

/**
 * 적에게 피해를 준다. 이미 죽은 적은 무시하므로 같은 적이 두 번 사망 처리되지 않는다.
 * @param owner 피해를 준 대원 index (처치 기록·처치 시 재장전 능력). 분대 장치 피해는 -1
 * @returns 이번 피해로 적이 사망했는지 여부
 */
export function damageEnemy(state: RunState, enemy: Enemy, amount: number, owner = -1): boolean {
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
  const killer = owner >= 0 ? state.squad[owner] : undefined;
  if (killer) {
    killer.kills += 1;
    if (killer.mods.killReload > 0) {
      killer.fireTimer *= 1 - killer.mods.killReload;
      if (killer.reloading) killer.reloadTimer *= 1 - killer.mods.killReload;
    }
  }
  state.events.push({ type: 'enemyKilled', kind: enemy.kind, x: enemy.x, y: enemy.y });
  if (enemy.kind === 'boss') {
    state.bossDefeated = true;
  } else if (enemy.xp > 0) {
    state.gems.push({ x: enemy.x, y: enemy.y, value: enemy.xp, alive: true });
  }
  return true;
}
