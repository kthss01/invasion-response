// 피해 판정: 작은 비행체·모선(부위 포함)에 피해를 주고, 처치·부위 파괴·격추를 처리한다.
import { AIR_RUN, BOSS_PARTS } from '../content/airWaves';
import { beginCrash, fallKind } from './crash';
import { orderDamageMul } from './orders';
import { perkEscortMul, perkPartMul } from './perks';
import { hangarPos, partTargetable, turretPos } from './parts';
import type { AirState, Boss, Craft, Escort } from './state';

/** 무장별 피해 집계 (균형 측정·결과 요약) */
function tally(state: AirState, weapon: string) {
  return (state.stats.byWeapon[weapon] ??= { escort: 0, boss: 0, overkill: 0 });
}

/** 작은 비행체 피해. owner 는 전과를 기록할 기체 */
export function damageEscort(state: AirState, e: Escort, amount: number, owner: Craft | null = null, weapon = ''): void {
  if (!e.alive || (state.outcome && state.outcome !== 'lost')) return;
  const dmg = Math.max(1, Math.round(amount * orderDamageMul(state, owner, 'escort') * perkEscortMul(owner)));
  const dealt = Math.min(dmg, e.hp);
  const t = tally(state, weapon);
  t.escort += dealt;
  t.overkill += dmg - dealt;
  if (owner) owner.stats.escortDamage += dealt;
  e.hp -= dmg;
  e.hitFlash = 0.1;
  state.events.push({ type: 'escortHit', x: e.x, y: e.y, amount: dmg });
  if (e.hp <= 0) killEscort(state, e, true, owner);
}

/** 작은 비행체 제거. reward 면 처치 수에 센다 (귀환 후 파일럿 경험이 된다, 결정 47) */
export function killEscort(state: AirState, e: Escort, reward: boolean, owner: Craft | null = null): void {
  if (!e.alive) return;
  e.alive = false;
  state.events.push({ type: 'escortKilled', kind: e.kind, x: e.x, y: e.y });
  if (!reward) return;
  state.stats.escortKills += 1;
  if (owner) owner.stats.escortKills += 1;
}

/** 모선이 지금 피해를 받을 수 있는가 (보호막은 따로 본다) */
function bossOpen(state: AirState, b: Boss): boolean {
  // 마지막 기체를 잃은 바로 그 틱의 명중은 인정한다: 모선 격추와 동시에 일어나면 격추다 (4.15)
  return b.alive && b.dyingLeft < 0 && b.escapeLeft < 0 && (!state.outcome || state.outcome === 'lost');
}

/** 부위 피해. 부서지면 유폭으로 본체도 피해를 받는다. 돌려주는 값은 유폭 피해 */
function damagePart(state: AirState, b: Boss, index: number, amount: number): number {
  const p = b.parts[index];
  if (!partTargetable(b, index)) return 0;
  p.hp -= Math.max(1, Math.round(amount));
  p.hitFlash = 0.1;
  if (p.hp > 0) return 0;
  p.hp = 0;
  p.alive = false;
  state.stats.partsDestroyed += 1;
  const pos = p.kind === 'turret' ? turretPos(b, p.index, state.ufo.turrets.count) : hangarPos(b, p.index);
  state.events.push({ type: 'partDestroyed', part: p.kind, x: pos.x, y: pos.y });
  return b.maxHp * BOSS_PARTS.blastFrac;
}

/**
 * 모선 피해. 방패정이 살아 있으면 막힌다. weapon 은 마지막 일격 판정용.
 * part ≥ 0 이면 그 부위에도 피해가 간다: aimed(부위를 겨눔)면 부위 전체 + 본체 절반,
 * 아니면(본체를 맞히다 스침) 본체 전체 + 부위 절반이다.
 */
export function damageBoss(state: AirState, amount: number, weapon: string, owner: Craft | null = null, part = -1, aimed = false): void {
  const b = state.boss;
  if (!b || !bossOpen(state, b)) return;
  if (b.shielded) {
    // 막힘 표시는 같은 틱에 여러 번 넣지 않는다
    const last = state.events[state.events.length - 1];
    if (!last || last.type !== 'bossShieldBlocked') state.events.push({ type: 'bossShieldBlocked', x: b.x, y: b.y });
    return;
  }
  amount *= orderDamageMul(state, owner, 'boss');
  let core = amount * (1 - state.ufo.bossDamageReduction);
  if (part >= 0) {
    const blast = damagePart(state, b, part, (aimed ? amount : amount * BOSS_PARTS.strayFrac) * perkPartMul(owner));
    if (aimed) core *= BOSS_PARTS.coreFrac;
    core += blast;
  }
  const dmg = Math.max(1, Math.round(core));
  const dealt = Math.min(dmg, b.hp);
  tally(state, weapon).boss += dealt;
  if (owner) owner.stats.bossDamage += dealt;
  b.hp = Math.max(0, b.hp - dmg);
  b.hitFlash = 0.08;
  state.stats.lastBossHitBy = weapon;
  state.events.push({ type: 'bossHit', x: b.x, y: b.y, amount: dmg });
  if (b.hp <= 0) {
    const fall = fallKind(state);
    b.fall = fall;
    b.dyingLeft = AIR_RUN.bossDeathTime;
    b.attack = null;
    state.events.push({ type: 'bossDestroyed', x: b.x, y: b.y, fall });
    state.events.push({ type: 'explosion', x: b.x, y: b.y, radius: b.radius * 2, source: 'boss' });
    state.outcome = 'shotDown';
    state.endingLeft = AIR_RUN.bossDeathTime;
    beginCrash(state);
  }
}
