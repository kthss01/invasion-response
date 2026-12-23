// 뱀서 전환: 분대 레벨, 경험치 조각, 전술 (docs/design/15-survivor-shift.md, 결정 79).
// RunLaunch.survivorShift 가 있는 런에서만 state.shift 가 생긴다. 없으면 이 파일의 함수는 아무것도 바꾸지 않는다.
// 분대 레벨은 전투마다 1에서 시작하고 런과 함께 사라진다. 대원별 경험치·계급·저장 형식과 섞지 않는다.
// 드론과 충격파는 초기 버전의 장치 코드(weapons.ts updateOrbit·updatePulse)를 단계만 올려 다시 쓴다.
import type { Balance, SpawnKind } from '../content/balance';
import { SHIFT, TACTIC_IDS, TACTIC_MAX_RANK, type TacticId } from '../content/survivorShift';
import { distSq } from '../core/math';
import { Rng } from '../core/rng';
import type { RunLaunch } from '../squad/contract';
import { enemyFx } from './abilities';
import { damageEnemy } from './combat';
import { hordeScale } from './shiftHorde';
import { nearestActiveSoldier } from './squad';
import type { Enemy, RunState, Soldier } from './state';
import { sees, shove } from './walls';

/** 바닥에 떨어진 경험치 조각 */
export interface ShiftShard {
  id: number;
  x: number;
  y: number;
  /** 담긴 경험치. 합쳐진 조각은 1보다 크다 */
  value: number;
  alive: boolean;
  /** 떨어진 틱 (표시 연출용) */
  tick: number;
  /** 끌려오는 중 */
  pulled: boolean;
}

/** 뱀서 전환 진행 상태 (표시층은 읽기만 한다) */
export interface ShiftRun {
  /** 분대 레벨 (1부터) */
  level: number;
  /** 이번 레벨에서 모은 경험치와 다음 레벨까지 필요한 경험치 */
  xp: number;
  xpNext: number;
  shards: ShiftShard[];
  /** 전술별 단계 (0 = 없음, 최대 TACTIC_MAX_RANK) */
  tactics: Record<TacticId, number>;
  /** 고르는 중인 전술 (state.phase === 'levelup' 일 때만 1~3개, 아니면 빈 배열) */
  choices: TacticId[];
  /** 고른 기록 (순서대로) */
  picks: { tick: number; id: TacticId; rank: number }[];

  // ─── 아래는 규칙 내부용 ───
  /** 조각과 레벨을 쓰는가 (비교 측정에서만 끈다) */
  levels: boolean;
  /** 첫 레벨에 필요한 경험치 (작전의 적 수에서 정한다) */
  xpUnit: number;
  /** 무리 생성·체력·접촉 피해 배율. 많은 적을 껐으면 1 */
  hordeRate: number;
  hordeHp: number;
  hordeDamage: number;
  /** 분대의 평균 무기 단계 피해 배율 */
  power: number;
  /** 아직 고르지 않은 전술 횟수 */
  pendingPicks: number;
  /** 터질 차례를 기다리는 연쇄 폭발. depth = 폭발이 이어진 횟수 */
  blasts: { x: number; y: number; depth: number }[];
  /** 지금 처리 중인 폭발의 depth (0 = 폭발이 아닌 처치) */
  blastDepth: number;
  /** 급속 장전 3단계: 대원 index 별 연사 증가 남은 시간 */
  surge: number[];
  /** 조각·전술 전용 난수 (전투 난수열과 분리) */
  rng: Rng;
  nextShardId: number;
}

const SHIFT_SEED_SALT = 0x5bd1e995;

/** 이 출격에 뱀서 전환을 적용하는가. 기지 방어전과 비밀 작전(인간 적)에는 적용하지 않는다 */
export function shiftEnabled(launch: RunLaunch, objectiveKind?: string): boolean {
  return launch.survivorShift !== undefined && !launch.defense && objectiveKind !== 'defend' && objectiveKind !== 'covert';
}

/** 첫 refSec 초 동안 생성 표에서 나올 무리의 기대 수 */
function expectedHorde(b: Balance): number {
  let n = 0;
  for (const seg of b.spawn.schedule) {
    const sec = Math.max(0, Math.min(seg.to, SHIFT.level.refSec) - seg.from);
    let total = 0;
    let horde = 0;
    for (const [k, w] of Object.entries(seg.weights) as [SpawnKind, number][]) {
      total += w;
      if (k === 'chaser' || k === 'runner') horde += w;
    }
    if (total > 0) n += (seg.rate * sec * horde) / total;
  }
  return n;
}

/** 런의 뱀서 전환 상태. balance 는 shiftBalance 를 거친 값이다 */
export function createShift(launch: RunLaunch, balance: Balance, seed: number): ShiftRun {
  const opt = launch.survivorShift ?? {};
  const scale = opt.horde === false ? { rateMul: 1, hpMul: 1, damageMul: 1 } : hordeScale(launch.threat);
  const l = SHIFT.level;
  // Σ(1 + growth × (레벨 − 1)), 레벨 1 → refLevel
  const steps = l.refLevel - 1;
  const weight = steps + (l.growth * steps * (steps - 1)) / 2;
  const xpUnit = Math.max(1, (expectedHorde(balance) * l.share) / weight);
  return {
    level: 1,
    xp: 0,
    xpNext: Math.ceil(xpUnit),
    shards: [],
    tactics: { pierce: 0, chainBlast: 0, escortDrone: 0, shockwave: 0, rapidReload: 0, fieldAid: 0 },
    choices: [],
    picks: [],
    levels: opt.levels !== false,
    xpUnit,
    hordeRate: scale.rateMul,
    hordeHp: scale.hpMul,
    hordeDamage: scale.damageMul,
    power: launch.squad.reduce((a, s) => a + balance.weaponTiers[s.loadout.weaponTier].damageMul, 0) / Math.max(1, launch.squad.length),
    pendingPicks: 0,
    blasts: [],
    blastDepth: 0,
    surge: launch.squad.map(() => 0),
    rng: new Rng((seed ^ SHIFT_SEED_SALT) >>> 0),
    nextShardId: 1,
  };
}

// ─── 기존 시뮬레이션이 부르는 배율 (꺼져 있으면 모두 1 또는 0) ───────────

function boostLevels(shift: ShiftRun): number {
  return Math.min(shift.level, SHIFT.level.maxBoostLevel) - 1;
}

/** 전술의 지금 단계 값. 없으면 fallback */
function rankValue(shift: ShiftRun, id: TacticId, values: readonly number[], fallback: number): number {
  const r = shift.tactics[id];
  return r > 0 ? values[r - 1] : fallback;
}

/** 분대가 주는 피해 배율 (combat.ts scaledDamage) */
export function shiftDamageMul(state: RunState): number {
  return state.shift ? 1 + SHIFT.level.damage * boostLevels(state.shift) : 1;
}

/** 주무기 발사 간격 배율 */
export function shiftCooldownMul(state: RunState, s: Soldier): number {
  const shift = state.shift;
  if (!shift) return 1;
  const surge = shift.surge[s.index] > 0 ? rankValue(shift, 'rapidReload', SHIFT.tactics.rapidReload.surgeRate, 0) : 0;
  return 1 / (1 + SHIFT.level.fireRate * boostLevels(shift) + surge);
}

/** 장전 시간 배율 */
export function shiftReloadMul(state: RunState): number {
  const shift = state.shift;
  if (!shift) return 1;
  return (1 - SHIFT.level.reload * boostLevels(shift)) * rankValue(shift, 'rapidReload', SHIFT.tactics.rapidReload.reloadMul, 1);
}

/** 분대 이동 배율 */
export function shiftMoveMul(state: RunState): number {
  return state.shift ? 1 + SHIFT.level.move * boostLevels(state.shift) : 1;
}

/** 관통탄: 주무기 탄이 더 뚫는 적 수 */
export function shiftPierce(state: RunState): number {
  return state.shift ? rankValue(state.shift, 'pierce', SHIFT.tactics.pierce.extra, 0) : 0;
}

/** 전장 응급 3단계: 출혈이 흐르는 빠르기 */
export function shiftBleedMul(state: RunState): number {
  return state.shift ? rankValue(state.shift, 'fieldAid', SHIFT.tactics.fieldAid.bleedMul, 1) : 1;
}

/** 장전을 마쳤다: 급속 장전 3단계면 잠깐 빠르게 쏜다 */
export function onShiftReloaded(state: RunState, s: Soldier): void {
  if (state.shift && state.shift.tactics.rapidReload >= 3) state.shift.surge[s.index] = SHIFT.tactics.rapidReload.surgeSec;
}

/** 충격파에 맞은 적: 밀어내고, 3단계면 잠깐 멈춘다. 보스·구조물·지휘 개체는 밀리지 않는다 */
export function onShiftPulse(state: RunState, e: Enemy): void {
  const shift = state.shift;
  if (!shift || !e.alive || e.kind === 'boss' || e.fixed || e.suppressed || e.elite || e.breach) return;
  const cfg = SHIFT.tactics.shockwave;
  const dx = e.x - state.player.x;
  const dy = e.y - state.player.y;
  const d = Math.hypot(dx, dy) || 1;
  shove(state, e, (dx / d) * cfg.push, (dy / d) * cfg.push);
  const stun = rankValue(shift, 'shockwave', cfg.stunSec, 0);
  if (stun > 0) enemyFx(e).stunLeft = Math.max(enemyFx(e).stunLeft ?? 0, stun);
}

// ─── 처치 → 조각 → 레벨 ───────────

/** 적이 처치된 직후 (combat.ts). 조각을 떨어뜨리고 처치 때 도는 전술을 굴린다 */
export function onShiftKill(state: RunState, e: Enemy, owner: number): void {
  const shift = state.shift;
  if (!shift?.levels) return;
  if (e.xp > 0) dropShard(state, shift, e.x, e.y, e.xp * (e.variant === 'elite' ? 3 : 1));
  const blast = SHIFT.tactics.chainBlast;
  const chance = rankValue(shift, 'chainBlast', blast.chance, 0);
  if (chance > 0 && shift.blastDepth < blast.maxDepth && shift.rng.next() < chance) shift.blasts.push({ x: e.x, y: e.y, depth: shift.blastDepth + 1 });
  const killer = owner >= 0 ? state.squad[owner] : undefined;
  const refund = rankValue(shift, 'rapidReload', SHIFT.tactics.rapidReload.refundChance, 0);
  if (killer && refund > 0 && !killer.reloading && killer.ammo < killer.magazine && shift.rng.next() < refund) killer.ammo += 1;
}

function dropShard(state: RunState, shift: ShiftRun, x: number, y: number, value: number): void {
  // 상한이면 분대에서 가장 먼 조각을 거두어 새 조각에 합친다. 총량은 그대로고, 두고 온 조각이 자리를 차지하지 않는다
  let alive = 0;
  let far: ShiftShard | null = null;
  let farSq = -1;
  if (shift.shards.length >= SHIFT.shard.maxField) {
    for (const s of shift.shards) {
      if (!s.alive) continue;
      alive++;
      const d = distSq(s.x, s.y, state.player.x, state.player.y);
      if (d > farSq) {
        farSq = d;
        far = s;
      }
    }
  }
  if (far && alive >= SHIFT.shard.maxField) {
    far.alive = false;
    value += far.value;
  }
  shift.shards.push({ id: shift.nextShardId++, x, y, value, alive: true, tick: state.tick, pulled: false });
}

/** 조각을 끌어오고 줍는다. 한번 끌려오기 시작한 조각은 분대가 멀어져도 따라온다 */
function updateShards(state: RunState, shift: ShiftRun, dt: number): void {
  const c = SHIFT.shard;
  let picked = false;
  for (const g of shift.shards) {
    if (!g.alive || g.tick === state.tick) continue; // 이번 틱에 떨어진 조각은 다음 틱부터
    const s = nearestActiveSoldier(state, g.x, g.y);
    if (!s) break;
    const d2 = distSq(s.x, s.y, g.x, g.y);
    if (!g.pulled && d2 <= c.magnet * c.magnet) g.pulled = true;
    if (!g.pulled) continue;
    const d = Math.sqrt(d2);
    const move = c.speed * dt;
    if (d - move <= c.pickup) {
      g.alive = false;
      picked = true;
      state.events.push({ type: 'shardPicked', x: g.x, y: g.y, value: g.value, index: s.index });
      addShiftXp(state, shift, g.value);
      continue;
    }
    g.x += ((s.x - g.x) / d) * move;
    g.y += ((s.y - g.y) / d) * move;
  }
  if (picked || shift.shards.length > c.maxField) shift.shards = shift.shards.filter((g) => g.alive);
}

function addShiftXp(state: RunState, shift: ShiftRun, value: number): void {
  shift.xp += value;
  while (shift.xp >= shift.xpNext) {
    shift.xp -= shift.xpNext;
    shift.level += 1;
    shift.xpNext = Math.ceil(shift.xpUnit * (1 + SHIFT.level.growth * (shift.level - 1)));
    state.events.push({ type: 'squadLevelUp', level: shift.level, x: state.player.x, y: state.player.y });
    if (shift.level % SHIFT.level.tacticEvery === 0) shift.pendingPicks += 1;
    healSquad(state, rankValue(shift, 'fieldAid', SHIFT.tactics.fieldAid.healFrac, 0));
  }
}

/** 전장 응급: 활동 중인 대원을 최대 HP 의 frac 만큼 회복한다 */
function healSquad(state: RunState, frac: number): void {
  if (frac <= 0) return;
  let total = 0;
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    const before = s.hp;
    s.hp = Math.min(s.maxHp, s.hp + s.maxHp * frac);
    total += s.hp - before;
  }
  if (total > 0) state.events.push({ type: 'tacticHeal', x: state.player.x, y: state.player.y, amount: Math.round(total) });
}

/** 연쇄 폭발: 한 틱에 정한 수만 터뜨리고 나머지는 다음 틱으로 미룬다. 무기 파편 손실은 없다 (작전당 재료를 지킨다) */
function updateBlasts(state: RunState, shift: ShiftRun): void {
  if (shift.blasts.length === 0) return;
  const cfg = SHIFT.tactics.chainBlast;
  const radius = rankValue(shift, 'chainBlast', cfg.radius, cfg.radius[0]);
  const damage = Math.round(cfg.damage * shift.power * shiftDamageMul(state));
  for (const b of shift.blasts.splice(0, cfg.maxPerTick)) {
    state.events.push({ type: 'tacticBlast', x: b.x, y: b.y, radius });
    shift.blastDepth = b.depth;
    for (const e of state.hash.query(b.x, b.y, radius, [], state.balance.boss.radius)) {
      const rr = radius + e.radius;
      if (e.alive && distSq(b.x, b.y, e.x, e.y) < rr * rr && sees(state, b, e)) damageEnemy(state, e, damage);
    }
  }
  shift.blastDepth = 0;
}

/** 매 틱 한 번 (무기 뒤, 정리 앞) */
export function updateShift(state: RunState, dt: number): void {
  const shift = state.shift;
  if (!shift?.levels) return;
  for (let i = 0; i < shift.surge.length; i++) if (shift.surge[i] > 0) shift.surge[i] -= dt;
  updateBlasts(state, shift);
  updateShards(state, shift, dt);
}

// ─── 전술 고르기 ───────────

/** 고를 차례면 시뮬레이션을 멈추고 후보를 연다. 틱의 맨 끝(승패 판정 뒤)에 부른다 */
export function openTacticChoice(state: RunState): void {
  const shift = state.shift;
  if (!shift || state.phase !== 'playing' || shift.pendingPicks <= 0) return;
  const open = TACTIC_IDS.filter((id) => shift.tactics[id] < TACTIC_MAX_RANK);
  if (open.length === 0) {
    shift.pendingPicks = 0;
    return;
  }
  shift.choices = shift.rng.shuffle(open).slice(0, SHIFT.level.choices);
  state.phase = 'levelup';
  state.events.push({ type: 'tacticOffered', level: shift.level, choices: shift.choices.slice() });
}

/** 후보 중 index 번째를 고른다. 고를 수 없으면 false. 남은 차례가 있으면 새 후보를 열고, 없으면 이어서 싸운다 */
export function chooseTactic(state: RunState, index: number): boolean {
  const shift = state.shift;
  if (!shift || state.phase !== 'levelup') return false;
  const id = shift.choices[index];
  if (id === undefined) return false;
  const rank = (shift.tactics[id] += 1);
  shift.picks.push({ tick: state.tick, id, rank });
  if (id === 'escortDrone') state.weaponLevels.orbit = rank;
  if (id === 'shockwave') {
    state.weaponLevels.pulse = rank;
    if (rank === 1) state.weaponTimers.pulse = 0; // 고르자마자 한 번
  }
  shift.pendingPicks -= 1;
  shift.choices = [];
  state.phase = 'playing';
  state.events.push({ type: 'tacticPicked', id, rank });
  openTacticChoice(state);
  return true;
}
