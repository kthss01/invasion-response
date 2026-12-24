// 적 떼 속의 보스전 (결정 98, docs/design/15-survivor-shift.md 8.6절) [잠정].
// 뱀서 전환으로 무리를 늘린 런에서만 작동한다. 처음 하는 사람도 보스를 쓰러뜨리거나 지휘 개체를 무력화할 수 있게 한다.
// - 조준: 분대의 일부는 무리가 붙어 있어도 보스를 겨누고, 그 탄은 무리를 다치게 하며 지나가 보스에 닿는다.
// - 충격파: 보호막이 깨지거나, 체력이 정한 단계까지 깎이거나, 무력화·처치하면 둘레의 무리가 밀려나 잠깐 멈춘다.
// - 물러남: 보스가 살아 있거나 확보하는 동안 새로 오는 무리가 줄어든다. 이미 와 있는 무리는 그대로다.
// 난수를 쓰지 않는다. 단단한 적, 특수한 적, 정예에는 걸지 않는다.
import { SHIFT } from '../content/survivorShift';
import type { SpawnKind } from '../content/balance';
import { distSq } from '../core/math';
import { enemyFx } from './abilities';
import { blastPush } from './crowdControl';
import { squadGunStats } from './gunStats';
import type { Enemy, HordeShockCause, RunState, Soldier } from './state';

export interface BossReliefState {
  /** 지금 상대하는 보스. 2부 작전에서 보스가 바뀌면 단계를 처음부터 센다 */
  boss: Enemy;
  /** 충격파를 낸 체력 단계 수 */
  marks: number;
  shieldBroken: boolean;
  suppressed: boolean;
  /** 확보 중 다음 충격파까지 남은 틱 */
  holdLeft: number;
  /** 걸러 낸 무리의 소수 몫 */
  thin: number;
  over: boolean;
}

const cfg = SHIFT.horde.boss;

function hordeOn(state: RunState): boolean {
  return state.shift !== undefined && state.shift.hordeRate > 1;
}

/** 지금 쓰러뜨리거나 확보해야 하는 보스·지휘 개체. 많은 적을 켜지 않은 런이면 늘 null */
export function reliefBoss(state: RunState): Enemy | null {
  if (!hordeOn(state)) return null;
  const o = state.objective;
  if (o.kind === 'capture') return o.target?.alive && !o.captured ? o.target : null;
  return state.boss?.alive ? state.boss : null;
}

/** 이 대원이 무리를 무시하고 겨눌 보스 (없으면 null). 사거리가 긴 대원부터 맡고, 나머지는 둘레를 지킨다 */
export function reliefTarget(state: RunState, s: Soldier): Enemy | null {
  if (cfg.focusShare <= 0) return null;
  const boss = reliefBoss(state);
  if (!boss || boss.suppressed || (boss.ai?.wardLeft ?? 0) > 0) return null; // 흰빛 막에는 사격이 듣지 않는다
  const range = squadGunStats(state.balance, s.gun).range;
  let men = 0;
  let before = 0;
  for (const m of state.squad) {
    if (m.state !== 'active' || m.carrying >= 0) continue;
    men++;
    const r = squadGunStats(state.balance, m.gun).range;
    if (r > range || (r === range && m.index < s.index)) before++;
  }
  return before < Math.ceil(men * cfg.focusShare) ? boss : null;
}

/** 이 표적에게 쏘는 탄이 무리를 지나가는가 */
export function reliefThrough(state: RunState, target: Enemy): boolean {
  return cfg.through && reliefBoss(state) === target;
}

/** 새로 나올 무리 하나를 거를 차례인가. 거르는 비율만큼 고르게 뺀다 */
export function reliefThins(state: RunState, kind: SpawnKind): boolean {
  if (kind !== 'chaser' && kind !== 'runner') return false;
  const r = state.bossRelief;
  if (!r || r.over || !reliefBoss(state)) return false;
  r.thin += 1 - (r.suppressed ? cfg.holdSpawnMul : cfg.spawnMul);
  if (r.thin < 1) return false;
  r.thin -= 1;
  return true;
}

/** 둘레의 무리를 밀어내고 멈춘다. 멈춘 동안에는 닿아도 해치지 않는다 */
function shock(state: RunState, x: number, y: number, radius: number, push: number, stop: number, cause: HordeShockCause): void {
  if (radius <= 0) return;
  for (const e of state.enemies) {
    if (!e.alive || !e.horde || distSq(x, y, e.x, e.y) > (radius + e.radius) ** 2) continue;
    blastPush(state, e, x, y, radius, push);
    const fx = enemyFx(e);
    fx.stunLeft = Math.max(fx.stunLeft ?? 0, stop);
    fx.blindLeft = Math.max(fx.blindLeft ?? 0, stop);
  }
  state.events.push({ type: 'hordeShock', x, y, radius, cause });
}

/** 매 틱 한 번 (목표 진행 뒤): 단계를 넘었는지 보고 충격파를 낸다 */
export function updateBossRelief(state: RunState): void {
  if (!hordeOn(state)) return;
  const now = reliefBoss(state);
  let r = state.bossRelief;
  if (now && (!r || r.boss !== now)) r = state.bossRelief = { boss: now, marks: 0, shieldBroken: false, suppressed: false, holdLeft: 0, thin: 0, over: false };
  if (!r || r.over) return;
  const b = r.boss;
  const wave = (cause: HordeShockCause): void => shock(state, b.x, b.y, cfg.shock.radius, cfg.shock.push, cfg.shock.stopSec, cause);
  if (!now) {
    r.over = true;
    if (!b.alive) wave('killed'); // 확보를 마쳤을 때는 무력화의 충격파로 충분하다
    return;
  }
  if (b.suppressed) {
    if (!r.suppressed) {
      r.suppressed = true;
      r.holdLeft = Math.round(cfg.hold.every / state.balance.run.fixedDt);
      wave('suppressed');
    } else if (--r.holdLeft <= 0) {
      r.holdLeft = Math.round(cfg.hold.every / state.balance.run.fixedDt);
      shock(state, b.x, b.y, cfg.hold.radius, cfg.hold.push, cfg.hold.stopSec, 'hold');
    }
    return;
  }
  if (b.elite && b.elite.shieldMax > 0 && b.elite.shield <= 0 && !r.shieldBroken) {
    r.shieldBroken = true;
    wave('shield');
  }
  // 한 번에 여러 단계를 넘겨도 충격파는 한 번이다
  const marks = cfg.marks.filter((m) => b.hp <= b.maxHp * m).length;
  if (marks > r.marks) {
    r.marks = marks;
    wave('wound');
  }
}
