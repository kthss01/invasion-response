// 피해 판정: 요격정·보스에 피해를 주고, 처치·격추를 처리한다.
import { AIR_RUN } from '../content/airWaves';
import type { AirState, Escort } from './state';

/** 요격정 피해. 처치하면 에너지를 떨어뜨리고 추격 거리를 올린다 */
export function damageEscort(state: AirState, e: Escort, amount: number): void {
  if (!e.alive || state.outcome) return;
  const dmg = Math.max(1, Math.round(amount));
  e.hp -= dmg;
  e.hitFlash = 0.1;
  state.events.push({ type: 'escortHit', x: e.x, y: e.y, amount: dmg });
  if (e.hp <= 0) killEscort(state, e, true);
}

/** 요격정 제거. reward 면 처치 보상(에너지·추격 거리·처치 수)을 준다 */
export function killEscort(state: AirState, e: Escort, reward: boolean): void {
  if (!e.alive) return;
  e.alive = false;
  state.events.push({ type: 'escortKilled', kind: e.kind, x: e.x, y: e.y });
  if (!reward) return;
  state.stats.escortKills += 1;
  if (state.stage !== 'intercept') state.pursuit = Math.min(1, state.pursuit + AIR_RUN.pursuitPerKill);
  if (state.shards.length < AIR_RUN.maxGems) {
    state.shards.push({ x: e.x, y: e.y, value: e.xp * state.ufo.xpScale, life: AIR_RUN.gemLife, alive: true });
  } else {
    // 상한이면 가장 오래된 조각에 값을 더한다 (에너지 손실 없음)
    state.shards[0].value += e.xp * state.ufo.xpScale;
  }
}

/** 보스 피해. 방패정이 살아 있으면 막힌다. weapon 은 마지막 일격 판정용 */
export function damageBoss(state: AirState, amount: number, weapon: string): void {
  const b = state.boss;
  if (!b || !b.alive || b.dyingLeft >= 0 || b.escapeLeft >= 0 || state.outcome) return;
  if (b.shielded) {
    // 막힘 표시는 같은 틱에 여러 번 넣지 않는다
    const last = state.events[state.events.length - 1];
    if (!last || last.type !== 'bossShieldBlocked') state.events.push({ type: 'bossShieldBlocked', x: b.x, y: b.y });
    return;
  }
  const dmg = Math.max(1, Math.round(amount * (1 - state.ufo.bossDamageReduction)));
  b.hp = Math.max(0, b.hp - dmg);
  b.hitFlash = 0.08;
  state.stats.lastBossHitBy = weapon;
  state.events.push({ type: 'bossHit', x: b.x, y: b.y, amount: dmg });
  if (b.hp <= 0) {
    b.dyingLeft = AIR_RUN.bossDeathTime;
    b.attack = null;
    state.events.push({ type: 'bossDestroyed', x: b.x, y: b.y });
    state.events.push({ type: 'explosion', x: b.x, y: b.y, radius: b.radius * 2, source: 'boss' });
    state.outcome = 'shotDown';
    state.endingLeft = AIR_RUN.bossDeathTime;
  }
}
