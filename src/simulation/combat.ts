// 피해 계산, 적 사망 처리, 보상 생성. 사망과 보상은 이 파일 한 곳에서만 처리한다.
import { enemyDamageTakenMul, onSoldierKill } from './abilities';
import { chapterDamageMul, onChapterEnemyKilled } from './chapterThreats';
import { crowdDamageMul, onCrowdDamaged, onCrowdEnemyKilled } from './crowdRoles';
import { onAssaultAllyKilled } from './troopers';
import { breakerDamageMul, onBreakerDamaged } from './breakers';
import { dropLoot } from './loot';
import { rivalDamageTakenMul } from './rival/chief';
import { onShiftKill, shiftBossMul, shiftDamageMul } from './shift';
import type { Enemy, RunState } from './state';

/** 공격력 패시브를 반영한 피해량(정수 반올림) */
export function scaledDamage(state: RunState, base: number): number {
  const bonus = state.balance.passives.might.perLevel * state.passiveLevels.might;
  return Math.round(base * (1 + bonus) * shiftDamageMul(state));
}

/**
 * 적의 안정 ID (docs/design/03-enemies.md 3.3). 코드 내부 종류와 다른 것만 바꾼다:
 * 보스 → invasion_leader, 포획 대상(지휘 개체) → warden, 원거리 개체 → 원거리 종류(spitter 등).
 */
export function enemyStableId(e: Enemy): string {
  if (e.role) return e.role; // 챕터 4~7 역할 (03 안정 ID)
  if (e.kind === 'boss') return 'invasion_leader';
  if (e.captureHp > 0) return 'warden';
  if (e.ranged) return e.ranged.kind;
  return e.kind;
}

/** 포획 대상을 처치하지 않고 제압한다 (체력이 기준 이하로 내려갔거나 제압 충격기를 썼을 때) */
export function suppressTarget(e: Enemy): void {
  e.hp = Math.max(1, e.hp);
  e.suppressed = true;
  e.speed = 0;
  e.contactDamage = 0;
}

/** damageEnemy 의 owner: 수송기 엄호 사격 (결정 99). 대원의 처치가 아니고 전리품과 분대 레벨 조각을 남기지 않는다 */
export const DROPSHIP_GUNNER = -2;

/**
 * 적에게 피해를 준다. 이미 죽은 적은 무시하므로 같은 적이 두 번 사망 처리되지 않는다.
 * @param owner 피해를 준 대원 index (처치 기록·처치 시 재장전 능력). 분대 장치 피해는 -1, 수송기 엄호 사격은 DROPSHIP_GUNNER
 * @returns 이번 피해로 적이 사망했는지 여부
 */
export function damageEnemy(state: RunState, enemy: Enemy, amount: number, owner = -1, explosive = false): boolean {
  if (!enemy.alive || enemy.suppressed || amount <= 0) return false;
  // 부식 탄두·표적 지정 (abilities.ts)
  if (enemy.fx) amount = Math.round(amount * enemyDamageTakenMul(state, enemy, owner));
  if (state.shift && enemy.kind === 'boss') amount = Math.max(1, Math.round(amount * shiftBossMul(state, enemy))); // 뱀서 전환: 보스에게는 레벨 상승이 덜 든다
  // 연결받는 중·흰빛 막 (챕터 4~7)
  if (enemy.ai || enemy.linkCount) {
    amount = Math.round(amount * chapterDamageMul(state, enemy));
    if (amount <= 0) {
      // 흰빛 막에 막힘: 피해 없음, 착탄음·막 연출용 이벤트만
      state.events.push({ type: 'enemyHit', id: enemy.id, kind: enemy.kind, stableId: enemyStableId(enemy), x: enemy.x, y: enemy.y, amount: 0, shielded: true });
      return false;
    }
  }
  if (enemy.rival) amount = Math.max(1, Math.round(amount * rivalDamageTakenMul(enemy))); // 신호기를 켠 수석 응답자
  // 갑주 파괴 전 피해 감소 (03 3.6.4)
  if (enemy.armorBroken === false) amount = Math.max(1, Math.round(amount * crowdDamageMul(state, enemy)));
  if (enemy.breach) amount = Math.max(1, Math.round(amount * breakerDamageMul(state, enemy))); // 돌파체 받는 피해 감소 (03 5.3)
  // 기여 기록: 남은 보호막 + HP 를 넘는 몫은 세지 않는다
  const dealer = owner >= 0 ? state.squad[owner] : undefined;
  if (dealer) dealer.damageDealt += Math.min(amount, Math.max(0, enemy.hp) + (enemy.elite?.shield ?? 0));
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
  if (enemy.armorBroken === false && hpDamage > 0) onCrowdDamaged(state, enemy); // 갑주가 깨지는가
  if (enemy.breach) onBreakerDamaged(state, enemy, owner); // 맞힌 대원으로 표적 고정 (lastAttacker)
  state.events.push({
    type: 'enemyHit',
    id: enemy.id,
    kind: enemy.kind,
    stableId: enemyStableId(enemy),
    x: enemy.x,
    y: enemy.y,
    amount,
    ...(elite ? { elite: true as const } : {}),
    ...(hpDamage <= 0 ? { shielded: true as const } : {}),
  });
  if (hpDamage <= 0) return false;
  // 포획 대상: HP 가 임계값 이하가 되면 처치되지 않고 제압된다(치명타여도 HP 1 이상 유지).
  if (enemy.captureHp > 0 && enemy.hp <= enemy.captureHp) {
    suppressTarget(enemy);
    return false;
  }
  if (enemy.hp > 0) return false;

  enemy.alive = false;
  enemy.hp = 0;
  state.kills += 1;
  // 노획 기록 (MissionReport.loot): 적 안정 ID별 처치 수, 폭발 처치 수(무기 파편 파괴, 결정 20)
  const id = enemyStableId(enemy);
  const log = state.killLog;
  log.killsByEnemy[id] = (log.killsByEnemy[id] ?? 0) + 1;
  if (explosive) log.explosiveKillsByEnemy[id] = (log.explosiveKillsByEnemy[id] ?? 0) + 1;
  const killer = owner >= 0 ? state.squad[owner] : undefined;
  if (killer) {
    killer.kills += 1;
    if (killer.mods.killReload > 0) {
      killer.fireTimer *= 1 - killer.mods.killReload;
      if (killer.reloading) killer.reloadLeft *= 1 - killer.mods.killReload;
    }
    onSoldierKill(state, killer, enemy);
  }
  state.events.push({ type: 'enemyKilled', id: enemy.id, kind: enemy.kind, stableId: id, x: enemy.x, y: enemy.y, explosive, ...(enemy.elite ? { elite: true as const } : {}) });
  // 주재체(2부 연속의 1부)는 작전 보스가 아니다. 근원체가 이어 나온다
  if (enemy.kind === 'boss' && enemy.role !== 'overseer') state.bossDefeated = true;
  if (enemy.role || enemy.link) onChapterEnemyKilled(state, enemy, owner);
  if (enemy.pack) onCrowdEnemyKilled(state, enemy); // 무리장 처치 → 무리가 굳음
  onAssaultAllyKilled(state, enemy); // 곁의 동료가 죽으면 강습체가 포효 (03 3.6.4)
  if (owner === DROPSHIP_GUNNER) return true; // 엄호 사격의 처치는 보상이 없다: 수송기를 오래 세워 두고 재료를 벌 수 없게 한다
  // 경험치 보석 대신 처치 전리품 (결정 26·27). 경험치는 미션 후 메타가 대원별 처치 수로 계산한다.
  dropLoot(state, enemy, explosive);
  if (state.shift) onShiftKill(state, enemy, owner); // 뱀서 전환: 경험치 조각·전술
  return true;
}
