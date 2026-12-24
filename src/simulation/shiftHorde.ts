// 뱀서 전환의 많은 적 (docs/design/15-survivor-shift.md 3절) [잠정].
// 무리(척후체·추진 척후체)의 생성만 늘리고 체력을 낮춘다. 단단한 적·특수한 적·무리장·정예의 수와 체력은 그대로 둔다.
import type { Balance, SpawnKind, SpawnSegment } from '../content/balance';
import type { ChapterDef } from '../content/chapters';
import { SHIFT, type HordeStep } from '../content/survivorShift';
import type { RunLaunch } from '../squad/contract';
import { cellsOn } from './healthCells';
import type { Enemy, EnemyShot, Projectile, RunState, Soldier } from './state';

const HORDE_KINDS: readonly SpawnKind[] = ['chaser', 'runner'];

/** 위협도에 맞는 배율 (표 사이는 곧게 잇고, 표 밖은 끝 값) */
export function hordeScale(threat: number): Omit<HordeStep, 'threat'> {
  const steps = SHIFT.horde.steps;
  if (threat <= steps[0].threat) return steps[0];
  for (let i = 1; i < steps.length; i++) {
    const a = steps[i - 1];
    const b = steps[i];
    if (threat > b.threat) continue;
    const k = (threat - a.threat) / (b.threat - a.threat);
    const mix = (x: number, y: number): number => x + (y - x) * k;
    return { total: mix(a.total, b.total), hpMul: mix(a.hpMul, b.hpMul), damageMul: mix(a.damageMul, b.damageMul) };
  }
  return steps[steps.length - 1];
}

/**
 * 첫 sec 초 동안 나올 무리의 기대 수. rateMul 을 주면 그 배율로 늘리기 전의 수.
 * flat 이면 뒤로 갈수록 느는 몫(surge)만 빼고 센다.
 * 많은 적만 끈 런에는 캠페인의 무리 배율(결정 82, horde.ts)이 걸리므로 그만큼 곱한다. 많은 적을 켠 런에서는 1이다
 */
export function expectedHorde(b: Balance, sec: number = SHIFT.level.refSec, rateMul = 0, flat = false): number {
  let n = 0;
  for (const seg of b.spawn.schedule) {
    const span = Math.max(0, Math.min(seg.to, sec) - seg.from);
    let total = 0;
    let horde = 0;
    for (const [k, w] of Object.entries(seg.weights) as [SpawnKind, number][]) {
      total += w;
      if (HORDE_KINDS.includes(k)) horde += w;
    }
    if (total > 0) n += (seg.rate * span * horde) / total / (rateMul > 0 ? hordeSegmentMul(seg, rateMul) : flat ? surgeMul(seg.from) : 1);
  }
  return n * b.spawn.horde.count;
}

/** 이 작전의 무리 생성 배율: 총수 목표 ÷ 늘리기 전의 수. base 는 뱀서 전환을 거치지 않은 밸런스 */
export function hordeRateMul(base: Balance, launch: RunLaunch, chapter: ChapterDef): number {
  if (launch.survivorShift?.horde === false) return 1;
  const n = expectedHorde(base);
  const place = launch.interior || chapter.interior ? SHIFT.horde.wallMul : (SHIFT.horde.kindMul[chapter.objective.kind] ?? 1);
  return n > 0 ? Math.max(1, (hordeScale(launch.threat).total * place) / n) : 1;
}

/** 이 런의 분대 무기 단계 피해 배율 평균 (전술 피해의 기준) */
function squadPower(b: Balance, launch: RunLaunch): number {
  return launch.squad.reduce((a, s) => a + b.weaponTiers[s.loadout.weaponTier].damageMul, 0) / Math.max(1, launch.squad.length);
}

/** 이 구간의 무리 생성 배율: 시작 구간은 더 많고, 뒤로 갈수록 다시 는다 (surge) */
export function hordeSegmentMul(seg: { from: number }, rateMul: number): number {
  if (rateMul <= 1) return rateMul;
  if (seg.from < SHIFT.horde.openSec) return rateMul * SHIFT.horde.openMul;
  return rateMul * surgeMul(seg.from);
}

/** 이 시각의 무리가 뒤로 갈수록 느는 배율 (surge) */
export function surgeMul(sec: number): number {
  let mul = 1;
  for (const [at, m] of SHIFT.horde.surge) if (sec >= at) mul = m;
  return mul;
}

/** 배율이 바뀌는 시각에서 구간을 나눈다 */
function splitSchedule(schedule: SpawnSegment[]): SpawnSegment[] {
  let out = schedule;
  for (const at of [SHIFT.horde.openSec, ...SHIFT.horde.surge.map(([t]) => t)]) {
    out = out.flatMap((seg) => (seg.from < at && seg.to > at ? [{ ...seg, to: at }, { ...structuredClone(seg), from: at }] : [seg]));
  }
  return out;
}

/** 뱀서 전환 런의 밸런스 복사본: 생성 표, 상한, 무리장 간격, 드론과 충격파 수치 */
export function shiftBalance(base: Balance, launch: RunLaunch, chapter: ChapterDef): Balance {
  const b = structuredClone(base);
  const rateMul = hordeRateMul(base, launch, chapter);
  if (rateMul > 1) {
    b.spawn.schedule = splitSchedule(b.spawn.schedule);
    for (const seg of b.spawn.schedule) {
      const mul = hordeSegmentMul(seg, rateMul);
      let total = 0;
      let horde = 0;
      for (const [k, w] of Object.entries(seg.weights) as [SpawnKind, number][]) {
        total += w;
        if (HORDE_KINDS.includes(k)) horde += w;
      }
      if (horde <= 0) continue;
      // 무리 몫만 늘린다: 나머지 종류가 1초에 나오는 수는 그대로다
      seg.rate *= (total - horde + horde * mul) / total;
      for (const k of HORDE_KINDS) if (seg.weights[k] !== undefined) seg.weights[k] = seg.weights[k]! * mul;
    }
    b.spawn.maxActive = launch.interior || chapter.interior ? SHIFT.horde.wallCap : SHIFT.horde.cap;
    b.crowdRoles.packs.every = Math.round(b.crowdRoles.packs.every * rateMul); // 무리장 수는 그대로
  }
  if (rateMul > 1 && launch.hpCells) Object.assign(b.breaker, SHIFT.horde.cellBreaker);
  const power = squadPower(b, launch);
  const { escortDrone: d, shockwave: w } = SHIFT.tactics;
  Object.assign(b.weapons.orbit, { blades: d.count.slice(), orbitRadius: d.orbitRadius, bladeRadius: d.bladeRadius, damage: d.count.map(() => d.damage * power), rehitInterval: d.rehit, angularSpeed: d.angularSpeed });
  Object.assign(b.weapons.pulse, { cooldown: w.cooldown, radius: w.radius.slice(), damage: w.radius.map(() => w.damage * power) });
  return b;
}

/** 시작하자마자 나올 적의 수 (생성 예산의 첫 값). 적이 저절로 나오지 않는 작전과 벽이 있는 전장은 0 */
export function openingBudget(launch: RunLaunch, balance: Balance, walls: boolean): number {
  const first = balance.spawn.schedule[0];
  return launch.survivorShift?.horde === false || walls || !first || first.from > 0 || first.rate <= 0 ? 0 : SHIFT.horde.openBurst;
}

/** 정예 변형 확률 배율: 무리는 수가 는 만큼 낮춰 정예 수를 그대로 둔다 */
export function hordeEliteMul(state: RunState, e: Enemy): number {
  return state.shift && state.shift.hordeRate > 1 && isHordeKind(e) ? state.shift.hordeShare / surgeMul(state.time) : 1;
}

function isHordeKind(e: Enemy): boolean {
  return (e.kind === 'chaser' || e.kind === 'runner') && !e.ranged && !e.role;
}

/** 방금 생성 표에서 나온 적들(state.enemies 의 from 번째부터)의 체력과 접촉 피해를 낮춘다. 정예와 무리장은 그대로 */
export function weakenHorde(state: RunState, from: number): void {
  const shift = state.shift;
  if (!shift || shift.hordeRate <= 1) return;
  for (let i = from; i < state.enemies.length; i++) {
    const e = state.enemies[i];
    if (!isHordeKind(e) || e.variant === 'elite' || e.pack?.leaderId === e.id) continue;
    e.hp = e.maxHp = Math.max(1, Math.round(e.maxHp * shift.hordeHp));
    e.contactDamage = Math.max(1, Math.round(e.contactDamage * shift.hordeDamage));
    e.horde = true;
  }
}

/** 전리품 확률 배율: 늘어난 무리는 수가 는 만큼 낮춰 작전 하나의 총량을 지킨다 */
export function hordeLootMul(state: RunState, e: Enemy): number {
  return e.horde && state.shift ? state.shift.hordeShare / (state.shift.hordeRate > 1 ? surgeMul(state.time) : 1) : 1;
}

/** 탄이 방금 쓰러뜨린 무리를 지나가는가. 지나가면 관통 수를 쓰지 않는다 */
export function hordePassThrough(state: RunState, pr: Projectile, hit: Enemy): boolean {
  if (!state.shift || state.shift.hordeRate <= 1 || hit.alive || !hit.horde) return false;
  const used = pr.passed ?? 0;
  if (used >= SHIFT.horde.passThrough) return false;
  pr.passed = used + 1;
  return true;
}

/** 몸에 닿을 때 쌓이는 막기: 남은 칸이 적을수록 크다. 위협도 사이는 곧게 잇고 표 밖은 끝 값 */
export function touchGuard(threat: number, cells: number, horde: boolean): number {
  const rows = SHIFT.horde.cellGuard;
  const i = Math.max(1, rows.findIndex((r, n) => n > 0 && (threat <= r.threat || n === rows.length - 1)));
  const [a, b] = [rows[i - 1], rows[i]];
  const k = Math.min(1, Math.max(0, (threat - a.threat) / (b.threat - a.threat)));
  const at = (t: typeof a): number => (horde ? t.horde : t.other)[Math.min(3, Math.max(1, cells)) - 1];
  return at(a) + (at(b) - at(a)) * k;
}

/** 챕터의 탄 막기 (chapters.ts shotGuard). 탄이 칸을 깎기 직전에 부른다. 보스의 탄과 응답회의 탄은 그대로 */
export function softenShot(state: RunState, s: Soldier, shot: EnemyShot): void {
  const guard = state.chapter.shotGuard;
  if (!guard || !state.shift || state.shift.hordeRate <= 1 || !s.cells || !cellsOn(state) || shot.source || s.invuln > 0) return;
  s.cells.guard += guard[Math.min(3, Math.max(1, s.hp)) - 1] * surroundMul(state);
}

/** 포위됐을 때 접촉과 탄의 막기 배율 */
function surroundMul(state: RunState): number {
  return surrounded(state) ? SHIFT.horde.surround.guardMul : 1;
}

/** 포위: 후반 작전에서 한자리에 오래 서 있어 무리의 접촉을 덜 막는 상태인가 (표시층도 읽는다) */
export function surrounded(state: RunState): boolean {
  const c = SHIFT.horde.surround;
  const { shift } = state;
  return !!shift && shift.hordeRate > 1 && cellsOn(state) && state.launch.threat >= c.threat && !state.dropship && !state.bossRelief?.suppressed && shift.stay.sec > c.sec;
}

/** 체력 칸 규칙과 함께 켠 런: 몸에 닿은 피해는 가끔만 칸을 깎는다 (접촉 피해를 주기 직전에 부른다). 보스는 그대로 */
export function softenTouch(state: RunState, s: Soldier, e: Enemy): void {
  if (!state.shift || state.shift.hordeRate <= 1 || !s.cells || !cellsOn(state) || e.kind === 'boss') return;
  s.cells.guard += touchGuard(state.launch.threat, s.hp, e.horde === true) * surroundMul(state);
}
