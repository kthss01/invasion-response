// 뱀서 전환: 분대 레벨, 경험치 조각, 전술 (docs/design/15-survivor-shift.md, 결정 79·100).
// RunLaunch.survivorShift 가 있는 런에서만 state.shift 가 생긴다. 없으면 이 파일의 함수는 아무것도 바꾸지 않는다.
// 분대 레벨은 전투마다 1에서 시작하고 런과 함께 사라진다. 대원별 경험치·계급·저장 형식과 섞지 않는다.
// 광역 전술(포격·번개·지뢰 등)과 조합은 shiftTactics.ts 에 있다. 드론과 충격파는 초기 버전의 장치 코드(weapons.ts updateOrbit·updatePulse)를 단계만 올려 다시 쓴다.
import type { Balance } from '../content/balance';
import type { ChapterDef } from '../content/chapters';
import { squadPerks } from '../content/squadLevels';
import { findSquadSpecialty } from '../content/squadSpecialties';
import { COMBO_IDS, COMBOS, combosOf, SHIFT, TACTIC_IDS, TACTIC_MAX_RANK, TACTIC_SLOTS, TACTICS, type ComboId, type TacticId } from '../content/survivorShift';
import { distSq } from '../core/math';
import { Rng } from '../core/rng';
import type { RunLaunch } from '../squad/contract';
import { enemyFx } from './abilities';
import { damageEnemy } from './combat';
import { healShare } from './healthCells';
import { expectedHorde, hordeRateMul, hordeScale } from './shiftHorde';
import { comboOn, createTacticField, updateTactics, type TacticField } from './shiftTactics';
import { nearestActiveSoldier } from './squad';
import { onSkillLevelUp } from './squadSkill';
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
  /** 켜진 조합 (켜진 순서대로) */
  combos: ComboId[];
  /** 분대의 누적 레벨로 들고 시작한 전술 (18 문서 3절). 없으면 null */
  innate: TacticId | null;
  /** 첫 고르기에 반드시 나오는 짝 전술. 첫 고르기가 끝나면 null */
  partner: TacticId | null;
  /** 전술 후보를 다시 뽑을 수 있는 남은 횟수 */
  rerolls: number;
  /** 광역 전술이 전장에 남긴 포탄·지뢰·미사일·덫 (shiftTactics.ts) */
  field: TacticField;

  // ─── 아래는 규칙 내부용 ───
  /** 조각과 레벨을 쓰는가 (비교 측정에서만 끈다) */
  levels: boolean;
  /** 첫 레벨에 필요한 경험치 (작전의 적 수에서 정한다) */
  xpUnit: number;
  /** 무리 생성·체력·접촉 피해 배율. 많은 적을 껐으면 1 */
  hordeRate: number;
  /** 늘리기 전 무리 수 / 늘린 무리 수 (첫 refSec 초의 기댓값). 전리품과 정예 확률에 곱해 총량을 지킨다.
   * 뒤로 갈수록 느는 몫은 넣지 않고 그 시각에 따로 나눈다 (shiftHorde.ts surgeMul). 넣으면 짧은 작전의 재료가 준다 */
  hordeShare: number;
  hordeHp: number;
  hordeDamage: number;
  /** 분대의 평균 무기 단계 피해 배율 */
  power: number;
  /** 머문 자리와 머문 시간(초). 오래 서 있으면 포위된다 (shiftHorde.ts surrounded) */
  stay: { x: number; y: number; sec: number };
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

/** 런의 뱀서 전환 상태. balance 는 shiftBalance 를 거친 값, base 는 거치기 전의 값 */
export function createShift(launch: RunLaunch, balance: Balance, base: Balance, chapter: ChapterDef, seed: number): ShiftRun {
  const opt = launch.survivorShift ?? {};
  const rateMul = hordeRateMul(base, launch, chapter);
  const scale = rateMul > 1 ? hordeScale(launch.threat) : { hpMul: 1, damageMul: 1 };
  const l = SHIFT.level;
  const kind = chapter.objective.kind;
  // Σ(1 + growth × (레벨 − 1)), 레벨 1 → refLevel
  const steps = (l.refSecByKind[kind] === undefined ? l.refLevel : l.refLevelShort) - 1;
  const weight = steps + (l.growth * steps * (steps - 1)) / 2;
  const xpUnit = Math.max(1, (expectedHorde(balance, l.refSecByKind[kind] ?? l.refSec) * l.share) / weight);
  return {
    level: 1,
    xp: 0,
    xpNext: Math.ceil(xpUnit),
    shards: [],
    tactics: Object.fromEntries(TACTIC_IDS.map((id) => [id, 0])) as Record<TacticId, number>,
    choices: [],
    picks: [],
    combos: [],
    innate: null,
    partner: null,
    rerolls: 0,
    field: createTacticField(),
    levels: opt.levels !== false,
    xpUnit,
    hordeRate: rateMul,
    hordeShare: rateMul > 1 ? expectedHorde(balance, l.refSec, rateMul) / Math.max(1, expectedHorde(balance, l.refSec, 0, true) + SHIFT.horde.openBurst) : 1,
    hordeHp: scale.hpMul,
    hordeDamage: scale.damageMul,
    power: launch.squad.reduce((a, s) => a + balance.weaponTiers[s.loadout.weaponTier].damageMul, 0) / Math.max(1, launch.squad.length),
    stay: { x: 0, y: 0, sec: 0 },
    pendingPicks: 0,
    blasts: [],
    blastDepth: 0,
    surge: launch.squad.map(() => 0),
    rng: new Rng((seed ^ SHIFT_SEED_SALT) >>> 0),
    nextShardId: 1,
  };
}

/** 분대의 누적 레벨 혜택: 들고 시작하는 전술, 첫 고르기의 짝 전술, 다시 뽑기 (18 문서 3절). 런을 만든 직후 한 번 */
export function applySquadPlan(state: RunState): void {
  const shift = state.shift;
  const plan = state.launch.squadPlan;
  const def = plan && findSquadSpecialty(plan.specialty);
  if (!shift?.levels || !def) return;
  const perks = squadPerks(plan.level);
  for (let i = 0; i < perks.startRank; i++) gainTactic(state, shift, def.tactic);
  if (perks.startRank > 0) shift.innate = def.tactic;
  if (perks.partnerFirst) shift.partner = def.partner;
  shift.rerolls = perks.rerolls;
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

/** 보스가 받는 피해 배율: 분대 레벨의 피해 상승 가운데 bossShare 만 든다 (combat.ts damageEnemy) */
export function shiftBossMul(state: RunState, e: Enemy): number {
  if (!state.shift || e.kind !== 'boss') return 1;
  const full = shiftDamageMul(state);
  return (1 + (full - 1) * SHIFT.level.bossShare) / full;
}

/** 주무기 발사 간격 배율 */
export function shiftCooldownMul(state: RunState, s: Soldier): number {
  const shift = state.shift;
  if (!shift) return 1;
  const surge = (shift.surge[s.index] > 0 ? rankValue(shift, 'rapidReload', SHIFT.tactics.rapidReload.surgeRate, 0) : 0) + (shift.field.gearSurge > 0 ? SHIFT.tactics.gearCycle.surgeRate : 0);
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
  const chance = shift.field.sureBlast ? 1 : rankValue(shift, 'chainBlast', blast.chance, 0);
  if (chance > 0 && shift.blastDepth < rankValue(shift, 'chainBlast', blast.maxDepth, 0) && shift.rng.next() < chance) shift.blasts.push({ x: e.x, y: e.y, depth: shift.blastDepth + 1 });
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
  const magnet = c.magnet * (1 + SHIFT.level.magnet * boostLevels(shift));
  let picked = false;
  for (const g of shift.shards) {
    if (!g.alive || g.tick === state.tick) continue; // 이번 틱에 떨어진 조각은 다음 틱부터
    const s = nearestActiveSoldier(state, g.x, g.y);
    if (!s) break;
    const d2 = distSq(s.x, s.y, g.x, g.y);
    if (!g.pulled && d2 <= magnet * magnet) g.pulled = true;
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

/** 지금 레벨에서 다음 레벨까지 필요한 경험치 */
function xpFor(shift: ShiftRun): number {
  return Math.ceil(shift.xpUnit * (1 + SHIFT.level.growth * (shift.level - 1)));
}

/** 테스트 모드의 도중 시작: 분대 레벨과 전술을 갖춘 채로 시작한다 (sandbox/scenes.ts) */
export function startShiftAt(state: RunState, level: number, tactics: readonly TacticId[]): void {
  const shift = state.shift;
  if (!shift?.levels) return;
  shift.level = Math.max(1, level);
  shift.xpNext = xpFor(shift);
  for (const id of tactics) gainTactic(state, shift, id);
}

function addShiftXp(state: RunState, shift: ShiftRun, value: number): void {
  shift.xp += value;
  while (shift.xp >= shift.xpNext) {
    shift.xp -= shift.xpNext;
    shift.level += 1;
    shift.xpNext = xpFor(shift);
    state.events.push({ type: 'squadLevelUp', level: shift.level, x: state.player.x, y: state.player.y });
    if (shift.level % SHIFT.level.tacticEvery === 0) shift.pendingPicks += 1;
    healSquad(state, rankValue(shift, 'fieldAid', SHIFT.tactics.fieldAid.healFrac, 0));
    onSkillLevelUp(state); // 전격 특기의 방전 폭풍 (18 문서)
  }
}

/** 전장 응급: 활동 중인 대원을 최대 HP 의 frac 만큼 회복한다 */
function healSquad(state: RunState, frac: number): void {
  if (frac <= 0) return;
  let total = 0;
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    total += healShare(state, s, frac);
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
    state.events.push({ type: 'tacticBlast', x: b.x, y: b.y, radius, src: 'chain' });
    shift.blastDepth = b.depth;
    for (const e of state.hash.query(b.x, b.y, radius, [], state.balance.boss.radius)) {
      const rr = radius + e.radius;
      if (e.alive && distSq(b.x, b.y, e.x, e.y) < rr * rr && sees(state, b, e)) damageEnemy(state, e, damage);
    }
  }
  shift.blastDepth = 0;
}

/** 분대가 한자리에 머문 시간을 잰다. 정한 거리보다 멀어지면 그 자리에서 다시 센다 */
function trackStay(state: RunState, shift: ShiftRun, dt: number): void {
  const { stay } = shift;
  const { radius } = SHIFT.horde.surround;
  if (distSq(stay.x, stay.y, state.player.x, state.player.y) > radius * radius) {
    stay.x = state.player.x;
    stay.y = state.player.y;
    stay.sec = 0;
  } else stay.sec += dt;
}

/** 매 틱 한 번 (무기 뒤, 정리 앞) */
export function updateShift(state: RunState, dt: number): void {
  const shift = state.shift;
  if (!shift) return;
  trackStay(state, shift, dt);
  if (!shift.levels) return;
  for (let i = 0; i < shift.surge.length; i++) if (shift.surge[i] > 0) shift.surge[i] -= dt;
  updateTactics(state, shift, dt);
  updateBlasts(state, shift);
  updateShards(state, shift, dt);
}

// ─── 전술 고르기 ───────────

/** 이 분대에 쓸모가 있는 전술인가 (장비 순환은 대기 시간이 있는 장비를 든 대원이 있어야 한다) */
function useful(state: RunState, id: TacticId): boolean {
  return id !== 'gearCycle' || state.squad.some((s) => Object.keys(s.itemCooldowns).length > 0);
}

/**
 * 후보 뽑기. 전술 종류가 다 찼으면(TACTIC_SLOTS) 가진 전술의 단계만 나온다.
 * 가진 전술과 조합의 짝이 더 잘 나와, 고른 방향으로 빌드가 모인다. 첫 고르기에는 쓸어버리는 전술이 적어도 하나 나온다
 * (분대가 들고 시작한 전술은 고른 것으로 치지 않는다). avoid 는 다른 후보가 모자랄 때만 다시 나온다.
 */
function drawChoices(state: RunState, shift: ShiftRun, avoid: readonly TacticId[] = []): TacticId[] {
  const owned = TACTIC_IDS.filter((id) => shift.tactics[id] > 0);
  const full = owned.length >= TACTIC_SLOTS;
  const w = SHIFT.level.weight;
  const pool = new Map<TacticId, number>();
  for (const id of TACTIC_IDS) {
    if (shift.tactics[id] >= TACTIC_MAX_RANK || (shift.tactics[id] === 0 && (full || !useful(state, id)))) continue;
    const partner = combosOf(id).some((c) => COMBOS[c].pair.some((o) => o !== id && shift.tactics[o] > 0));
    pool.set(id, shift.tactics[id] > 0 ? w.owned : partner ? w.partner : w.fresh);
  }
  const held = avoid.filter((id) => pool.has(id)).map((id) => [id, pool.get(id)!] as const);
  for (const [id] of held) pool.delete(id);
  const out: TacticId[] = [];
  const take = (ids: TacticId[]): void => {
    if (ids.length === 0) return;
    const id = shift.rng.weighted(Object.fromEntries(ids.map((x) => [x, pool.get(x)!])) as Partial<Record<TacticId, number>>);
    pool.delete(id);
    out.push(id);
  };
  if (owned.every((id) => id === shift.innate)) {
    if (shift.partner && pool.has(shift.partner)) take([shift.partner]);
    if (!out.some((id) => TACTICS[id].sweep)) take([...pool.keys()].filter((id) => TACTICS[id].sweep));
  }
  while (out.length < SHIFT.level.choices && pool.size > 0) take([...pool.keys()]);
  if (out.length > 0) for (const [id, weight] of held) pool.set(id, weight); // 새 후보가 하나도 없으면 다시 뽑지 않는다
  while (out.length < SHIFT.level.choices && pool.size > 0) take([...pool.keys()]);
  return shift.rng.shuffle(out);
}

/** 고를 차례면 시뮬레이션을 멈추고 후보를 연다. 틱의 맨 끝(승패 판정 뒤)에 부른다 */
export function openTacticChoice(state: RunState): void {
  const shift = state.shift;
  if (!shift || state.phase !== 'playing' || shift.pendingPicks <= 0) return;
  const choices = drawChoices(state, shift);
  if (choices.length === 0) {
    shift.pendingPicks = 0;
    return;
  }
  shift.choices = choices;
  state.phase = 'levelup';
  state.events.push({ type: 'tacticOffered', level: shift.level, choices: shift.choices.slice() });
}

/** 작전 변경 (누적 레벨 5): 지금 후보를 버리고 다시 뽑는다. 새 후보가 없거나 남은 횟수가 없으면 false 이고 아무것도 바뀌지 않는다 */
export function rerollTactics(state: RunState): boolean {
  const shift = state.shift;
  if (!shift || state.phase !== 'levelup' || shift.rerolls <= 0 || shift.choices.length === 0) return false;
  const choices = drawChoices(state, shift, shift.choices);
  if (choices.length === 0) return false;
  shift.rerolls -= 1;
  shift.choices = choices;
  state.events.push({ type: 'tacticOffered', level: shift.level, choices: choices.slice(), reroll: true });
  return true;
}

/** 전술을 한 단계 올린다 (고르기와 테스트 모드의 후반 상태가 함께 쓴다). 켜진 조합을 돌려준다 */
export function gainTactic(state: RunState, shift: ShiftRun, id: TacticId): ComboId[] {
  const rank = (shift.tactics[id] = Math.min(TACTIC_MAX_RANK, shift.tactics[id] + 1));
  if (id === 'escortDrone') state.weaponLevels.orbit = rank;
  if (id === 'shockwave') {
    state.weaponLevels.pulse = rank;
    if (rank === 1) state.weaponTimers.pulse = 0; // 고르자마자 한 번
  }
  const fresh = COMBO_IDS.filter((c) => !shift.combos.includes(c) && comboOn(shift, c));
  shift.combos.push(...fresh);
  return fresh;
}

/** 후보 중 index 번째를 고른다. 고를 수 없으면 false. 남은 차례가 있으면 새 후보를 열고, 없으면 이어서 싸운다 */
export function chooseTactic(state: RunState, index: number): boolean {
  const shift = state.shift;
  if (!shift || state.phase !== 'levelup') return false;
  const id = shift.choices[index];
  if (id === undefined) return false;
  const combos = gainTactic(state, shift, id);
  const rank = shift.tactics[id];
  shift.picks.push({ tick: state.tick, id, rank });
  shift.pendingPicks -= 1;
  shift.partner = null; // 짝 맞추기는 첫 고르기에만
  shift.choices = [];
  state.phase = 'playing';
  state.events.push({ type: 'tacticPicked', id, rank });
  for (const c of combos) state.events.push({ type: 'tacticCombo', id: c, x: state.player.x, y: state.player.y });
  openTacticChoice(state);
  return true;
}
