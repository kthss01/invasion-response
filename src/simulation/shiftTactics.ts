// 뱀서 전환의 광역 전술 (docs/design/15-survivor-shift.md 9절, 결정 100): 포격, 불줄기, 번개, 광선, 지뢰, 미사일, 냉각, 덫, 합동 사격, 장비 순환과 조합.
// 상태는 state.shift.field 에만 두고, 난수를 쓰지 않는다 (자리와 표적은 적의 배치에서 정한다). 같은 시드는 같은 결과다.
// 피해에는 분대의 평균 무기 단계와 분대 레벨을 곱한다. 처치는 대원의 기록에 넣지 않는다 (owner −1).
import { COMBOS, SHIFT, type ComboId, type TacticId } from '../content/survivorShift';
import { distSq } from '../core/math';
import { enemyFx } from './abilities';
import { damageEnemy } from './combat';
import { pushWeight } from './crowdControl';
import { isAirborne } from './gliders';
import { shiftDamageMul, type ShiftRun } from './shift';
import type { Enemy, RunState, TacticBlastSource } from './state';
import { hitsWall, sees, shove } from './walls';
import { orbitBladePositions } from './weapons';

const T = SHIFT.tactics;
const C = SHIFT.combos;

/** 떨어지는 중인 포탄. left 초 뒤에 터진다 */
export interface TacticShell { x: number; y: number; left: number; total: number; radius: number; damage: number; src: TacticBlastSource }
/** 바닥의 지뢰. arm 이 0 이 되면 밟는 적에게 터진다 */
export interface TacticMine { x: number; y: number; arm: number }
/** 날아가는 추적 미사일 */
export interface TacticMissile { x: number; y: number; vx: number; vy: number; left: number; target: Enemy | null }
/** 적을 끌어모으는 덫 */
export interface TacticWell { x: number; y: number; left: number }
/** 화염 파동(조합)이 남긴 불탄 땅 */
export interface TacticBurn { x: number; y: number; radius: number; left: number; tick: number }

/** 광역 전술이 전장에 남긴 것 (표시층은 읽기만 한다) */
export interface TacticField {
  timers: Partial<Record<TacticId | ComboId, number>>;
  shells: TacticShell[];
  mines: TacticMine[];
  missiles: TacticMissile[];
  wells: TacticWell[];
  burns: TacticBurn[];
  /** 불줄기의 각도(라디안)와 다음 피해까지 남은 시간 */
  flameAngle: number;
  flameTick: number;
  /** 지뢰에 쓰러진 적은 반드시 터진다 (연쇄 지뢰밭). 피해를 주는 동안만 켠다 */
  sureBlast: boolean;
  /** 장비 순환: 지난 틱의 대기 시간 합과, 장비를 쓴 뒤 연사가 오르는 남은 시간 */
  gearSum: number;
  gearSurge: number;
}

export function createTacticField(): TacticField {
  return { timers: {}, shells: [], mines: [], missiles: [], wells: [], burns: [], flameAngle: 0, flameTick: 0, sureBlast: false, gearSum: 0, gearSurge: 0 };
}

const MAX_MISSILES = 48;
const MAX_BURNS = 3;
/** 적이 몰린 곳을 찾을 때 살피는 후보 수 */
const CLUSTER_SAMPLES = 24;
const BEAM_BINS = 24;
/** 쏠 적이 없으면 이만큼 뒤에 다시 본다 (초) */
const RETRY = 0.25;

const scratch: Enemy[] = [];

/** 조합이 켜져 있는가 */
export function comboOn(shift: ShiftRun, id: ComboId): boolean {
  const [a, b] = COMBOS[id].pair;
  return shift.tactics[a] >= SHIFT.comboRank && shift.tactics[b] >= SHIFT.comboRank;
}

export function damageOf(state: RunState, base: number): number {
  return Math.max(1, Math.round(base * state.shift!.power * shiftDamageMul(state)));
}

/** 전술의 시간이 찼는가. 찼으면 0 에 머물고, 쏜 쪽이 timers 를 다시 채운다 */
function due(f: TacticField, id: TacticId | ComboId, dt: number): boolean {
  const t = (f.timers[id] ?? 0) - dt;
  f.timers[id] = Math.max(0, t);
  return t <= 1e-9;
}

/** 반경 안의 맞힐 수 있는 적 (해시에는 공중의 강하체가 없다) */
export function inReach(state: RunState, x: number, y: number, r: number, out: Enemy[]): Enemy[] {
  state.hash.query(x, y, r, out, state.balance.boss.radius);
  let w = 0;
  for (const e of out) {
    const rr = r + e.radius;
    if (e.alive && !e.suppressed && distSq(x, y, e.x, e.y) < rr * rr && sees(state, { x, y }, e)) out[w++] = e;
  }
  out.length = w;
  return out;
}

export function blast(state: RunState, x: number, y: number, radius: number, damage: number, src: TacticBlastSource): void {
  state.events.push({ type: 'tacticBlast', x, y, radius, src });
  for (const e of inReach(state, x, y, radius, [])) damageEnemy(state, e, damage);
}

/** 분대에서 range 안에 적이 많이 몰린 자리 n 곳. 서로 겹치지 않는 자리부터 고르고, 모자라면 남은 후보로 채운다 */
export function crowdSpots(state: RunState, n: number, range: number, radius: number): { x: number; y: number }[] {
  const p = state.player;
  const near = inReach(state, p.x, p.y, range, []);
  if (near.length === 0) return [];
  const stride = Math.max(1, Math.floor(near.length / CLUSTER_SAMPLES));
  const spots: { x: number; y: number; n: number }[] = [];
  for (let i = 0; i < near.length; i += stride) spots.push({ x: near[i].x, y: near[i].y, n: inReach(state, near[i].x, near[i].y, radius, scratch).length });
  spots.sort((a, b) => b.n - a.n);
  const gap = (radius * 1.3) ** 2;
  const out: { x: number; y: number }[] = [];
  const rest: { x: number; y: number }[] = [];
  for (const s of spots) {
    if (out.length >= n) break;
    if (out.every((o) => distSq(o.x, o.y, s.x, s.y) >= gap)) out.push(s);
    else rest.push(s);
  }
  for (let i = 0; out.length < n && i < rest.length; i++) out.push(rest[i]);
  return out.map(({ x, y }) => ({ x, y }));
}

/** 번개: 가까운 적부터 옮겨 붙는다. 맞은 적이 없으면 false */
function strike(state: RunState, x: number, y: number, first: number, jumps: number, damage: number, skip: Set<number>): boolean {
  const points = [x, y];
  let from = { x, y };
  let reach = first;
  for (let i = 0; i < jumps; i++) {
    let best: Enemy | null = null;
    let bestSq = Infinity;
    for (const e of inReach(state, from.x, from.y, reach, scratch)) {
      const d = distSq(from.x, from.y, e.x, e.y);
      if (skip.has(e.id) || d >= bestSq) continue;
      best = e;
      bestSq = d;
    }
    if (!best) break;
    skip.add(best.id);
    points.push(best.x, best.y);
    from = { x: best.x, y: best.y };
    reach = T.arcBolt.hop;
    damageEnemy(state, best, damage);
  }
  if (points.length <= 2) return false;
  state.events.push({ type: 'tacticArc', points });
  return true;
}

/** 광선: (x, y)에서 각도 a 로 곧게. 벽 앞에서 멈춘다 */
function beam(state: RunState, x: number, y: number, a: number, length: number, half: number, damage: number): void {
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  let len = length;
  if (state.walls) for (len = 0; len < length && !hitsWall(state, x + dx * (len + 12), y + dy * (len + 12)); ) len += 12;
  state.events.push({ type: 'tacticBeam', x, y, x2: x + dx * len, y2: y + dy * len, width: half * 2 });
  for (const e of state.enemies) {
    if (!e.alive || e.suppressed || isAirborne(e)) continue;
    const along = (e.x - x) * dx + (e.y - y) * dy;
    if (along < -e.radius || along > len + e.radius) continue;
    if (Math.abs((e.x - x) * dy - (e.y - y) * dx) < half + e.radius) damageEnemy(state, e, damage);
  }
}

/** 적이 가장 많은 방향 n 곳 (서로 떨어진 방향) */
export function crowdAngles(state: RunState, x: number, y: number, length: number, n: number): number[] {
  const bins = new Array<number>(BEAM_BINS).fill(0);
  let any = false;
  for (const e of state.enemies) {
    if (!e.alive || e.suppressed || isAirborne(e) || distSq(x, y, e.x, e.y) > length * length || !sees(state, { x, y }, e)) continue;
    any = true;
    bins[Math.floor((Math.atan2(e.y - y, e.x - x) / (Math.PI * 2) + 1) * BEAM_BINS) % BEAM_BINS] += 1;
  }
  if (!any) return [];
  const order = bins.map((v, i) => ({ i, v: v + (bins[(i + 1) % BEAM_BINS] + bins[(i + BEAM_BINS - 1) % BEAM_BINS]) / 2 })).sort((a, b) => b.v - a.v || a.i - b.i);
  const picked: number[] = [];
  for (const o of order) {
    if (picked.length >= n) break;
    if (picked.every((p) => Math.min(Math.abs(p - o.i), BEAM_BINS - Math.abs(p - o.i)) >= 4)) picked.push(o.i);
  }
  return picked.map((i) => ((i + 0.5) / BEAM_BINS) * Math.PI * 2);
}

// ─── 전술별 ───────────

function updateBarrage(state: RunState, shift: ShiftRun, r: number, dt: number): void {
  const f = shift.field;
  if (!due(f, 'barrage', dt)) return;
  const c = T.barrage;
  const spots = crowdSpots(state, c.count[r] + (comboOn(shift, 'saturation') ? C.saturation.extra : 0), c.range, c.radius[r]);
  f.timers.barrage = spots.length > 0 ? c.cooldown : RETRY;
  if (spots.length === 0) return;
  state.events.push({ type: 'tacticLaunch', id: 'barrage', x: state.player.x, y: state.player.y });
  spots.forEach((s, i) => f.shells.push({ ...s, left: c.delay + i * c.stagger, total: c.delay + i * c.stagger, radius: c.radius[r], damage: c.damage, src: 'shell' }));
}

function updateShells(state: RunState, f: TacticField, dt: number): void {
  if (f.shells.length === 0) return;
  const landed: TacticShell[] = [];
  f.shells = f.shells.filter((s) => (s.left -= dt) > 0 || (landed.push(s), false));
  for (const s of landed) blast(state, s.x, s.y, s.radius, damageOf(state, s.damage), s.src);
}

function updateFlames(state: RunState, f: TacticField, r: number, dt: number): void {
  const c = T.flameRing;
  f.flameAngle += c.angularSpeed * dt;
  if (f.flameAngle >= Math.PI * 2) {
    f.flameAngle -= Math.PI * 2;
    state.events.push({ type: 'tacticLaunch', id: 'flameRing', x: state.player.x, y: state.player.y }); // 한 바퀴마다 (소리용)
  }
  f.flameTick -= dt;
  if (f.flameTick > 1e-9) return;
  f.flameTick += c.tick;
  if (f.flameTick < 0) f.flameTick = 0;
  const p = state.player;
  const damage = damageOf(state, c.damage);
  const near = inReach(state, p.x, p.y, c.length[r], []);
  for (let i = 0; i < c.arms[r]; i++) {
    const a = f.flameAngle + (i * Math.PI * 2) / c.arms[r];
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    for (const e of near) {
      const along = (e.x - p.x) * dx + (e.y - p.y) * dy;
      if (along < c.from - e.radius || along > c.length[r] + e.radius) continue;
      if (Math.abs((e.x - p.x) * dy - (e.y - p.y) * dx) < c.width + e.radius) damageEnemy(state, e, damage);
    }
  }
}

function updateArcs(state: RunState, f: TacticField, r: number, dt: number): void {
  if (!due(f, 'arcBolt', dt)) return;
  const c = T.arcBolt;
  const damage = damageOf(state, c.damage);
  const skip = new Set<number>();
  let struck = false;
  // 갈래마다 다른 대원에게서 나간다
  const from = state.squad.filter((s) => s.state === 'active');
  for (let i = 0; i < c.strikes[r]; i++) {
    const s = from[(Math.floor(state.time) + i * 2) % Math.max(1, from.length)] ?? state.player;
    struck = strike(state, s.x, s.y, c.first, c.jumps[r], damage, skip) || struck;
  }
  f.timers.arcBolt = struck ? c.cooldown[r] : RETRY;
}

function updateLance(state: RunState, shift: ShiftRun, r: number, dt: number): void {
  const f = shift.field;
  if (!due(f, 'lanceBeam', dt)) return;
  const c = T.lanceBeam;
  const p = state.player;
  const angles = crowdAngles(state, p.x, p.y, c.length, c.beams[r]);
  f.timers.lanceBeam = angles.length > 0 ? c.cooldown * (comboOn(shift, 'prism') ? C.prism.cooldownMul : 1) : RETRY;
  for (const a of angles) beam(state, p.x, p.y, a, c.length, c.width[r], damageOf(state, c.damage));
}

function updateMines(state: RunState, shift: ShiftRun, r: number, dt: number): void {
  const f = shift.field;
  const c = T.mineTrail;
  const p = state.player;
  if (due(f, 'mineTrail', dt) && f.mines.every((m) => distSq(m.x, m.y, p.x, p.y) >= c.spacing * c.spacing)) {
    f.timers.mineTrail = c.interval[r];
    if (f.mines.length >= c.max[r]) f.mines.shift(); // 가장 오래된 지뢰를 거둔다
    f.mines.push({ x: p.x, y: p.y, arm: c.arm });
  }
  let blown = 0;
  const damage = damageOf(state, c.damage);
  for (const m of f.mines) {
    if (m.arm > 0) {
      m.arm -= dt;
      continue;
    }
    if (inReach(state, m.x, m.y, c.trigger, scratch).length === 0) continue;
    m.arm = Infinity; // 터진 표시. 아래에서 거둔다
    blown++;
    f.sureBlast = comboOn(shift, 'minefield');
    blast(state, m.x, m.y, c.radius[r], damage, 'mine');
    f.sureBlast = false;
  }
  if (blown > 0) f.mines = f.mines.filter((m) => m.arm !== Infinity);
}

function launchSeekers(state: RunState, shift: ShiftRun, r: number, dt: number): void {
  const f = shift.field;
  if (!due(f, 'seekers', dt)) return;
  const c = T.seekers;
  const p = state.player;
  const near = inReach(state, p.x, p.y, c.range, []);
  f.timers.seekers = near.length > 0 ? c.cooldown : RETRY;
  if (near.length === 0) return;
  const n = c.count[r] + (comboOn(shift, 'saturation') ? C.saturation.extra : 0);
  state.events.push({ type: 'tacticLaunch', id: 'seekers', x: p.x, y: p.y });
  for (let i = 0; i < n && f.missiles.length < MAX_MISSILES; i++) {
    const a = (i / n) * Math.PI * 2 + 0.4;
    f.missiles.push({ x: p.x, y: p.y, vx: Math.cos(a) * c.speed * 0.6, vy: Math.sin(a) * c.speed * 0.6, left: c.life, target: near[Math.floor((i * near.length) / n)] });
  }
}

function updateMissiles(state: RunState, f: TacticField, r: number, dt: number): void {
  if (f.missiles.length === 0) return;
  const c = T.seekers;
  const damage = damageOf(state, c.damage);
  f.missiles = f.missiles.filter((m) => {
    m.left -= dt;
    if (!m.target?.alive || m.target.suppressed) {
      m.target = null;
      let bestSq = Infinity;
      for (const e of inReach(state, m.x, m.y, 200, scratch)) {
        const d = distSq(m.x, m.y, e.x, e.y);
        if (d < bestSq) [m.target, bestSq] = [e, d];
      }
    }
    if (m.target) {
      const d = Math.hypot(m.target.x - m.x, m.target.y - m.y) || 1;
      const k = Math.min(1, c.turn * dt);
      m.vx += (((m.target.x - m.x) / d) * c.speed - m.vx) * k;
      m.vy += (((m.target.y - m.y) / d) * c.speed - m.vy) * k;
    }
    m.x += m.vx * dt;
    m.y += m.vy * dt;
    const wall = hitsWall(state, m.x, m.y);
    if (m.left > 0 && !wall && inReach(state, m.x, m.y, 6, scratch).length === 0) return true;
    if (!wall) blast(state, m.x, m.y, c.radius[r], damage, 'missile');
    return false;
  });
}

/** 냉각 장막: 6틱마다 분대 둘레의 적에게 냉기를 다시 건다 */
function updateCryo(state: RunState, r: number): void {
  if (state.tick % 6 !== 0) return;
  const c = T.cryoField;
  for (const e of inReach(state, state.player.x, state.player.y, c.radius[r], scratch)) {
    const fx = enemyFx(e);
    fx.chillUntil = state.tick + 8;
    fx.chillSlow = c.slow[r];
    fx.chillDamage = c.damageTaken[r];
  }
}

function openWells(state: RunState, f: TacticField, r: number, dt: number): void {
  if (!due(f, 'gravityWell', dt)) return;
  const c = T.gravityWell;
  const spots = crowdSpots(state, c.count[r], c.range, c.radius[r]);
  f.timers.gravityWell = spots.length > 0 ? c.cooldown : RETRY;
  for (const s of spots) {
    f.wells.push({ ...s, left: c.sec });
    state.events.push({ type: 'tacticLaunch', id: 'gravityWell', x: s.x, y: s.y });
  }
}

function updateWells(state: RunState, shift: ShiftRun, r: number, dt: number): void {
  const f = shift.field;
  if (f.wells.length === 0) return;
  const c = T.gravityWell;
  const frozen = comboOn(shift, 'absoluteZero');
  const burst: TacticWell[] = [];
  f.wells = f.wells.filter((w) => {
    w.left -= dt;
    for (const e of inReach(state, w.x, w.y, c.radius[r], [])) {
      const weight = pushWeight(state, e);
      if (weight <= 0) continue;
      const d = Math.hypot(w.x - e.x, w.y - e.y);
      const move = Math.min(d, c.pull * weight * dt);
      if (d > 1) shove(state, e, ((w.x - e.x) / d) * move, ((w.y - e.y) / d) * move);
      if (frozen) enemyFx(e).stunLeft = Math.max(enemyFx(e).stunLeft ?? 0, 0.2);
    }
    if (w.left > 0) return true;
    burst.push(w);
    return false;
  });
  for (const w of burst) blast(state, w.x, w.y, c.burst[r], damageOf(state, c.damage * (frozen ? C.absoluteZero.burstMul : 1)), 'well');
}

/** 합동 사격: 대원마다 병과에 맞는 한 발. 여럿이 함께 쏘므로 한 번에 한 무리씩 나누어 맡는다 */
function updateJointFire(state: RunState, shift: ShiftRun, r: number, dt: number): void {
  const f = shift.field;
  if (!due(f, 'jointFire', dt)) return;
  const c = T.jointFire;
  const damage = damageOf(state, c.damage[r]);
  const shooters = state.squad.filter((s) => s.state === 'active' && s.carrying < 0);
  const skip = new Set<number>();
  let fired = false;
  const spots = crowdSpots(state, shooters.length, T.barrage.range, c.shell);
  shooters.forEach((s, i) => {
    if (s.classId === 'heavy' || s.classId === 'rocketeer' || s.mech) {
      const at = spots[i % Math.max(1, spots.length)];
      if (!at) return;
      f.shells.push({ ...at, left: 0.35, total: 0.35, radius: c.shell, damage: c.damage[r], src: 'drill' });
    } else if (s.classId === 'sniper') {
      const [a] = crowdAngles(state, s.x, s.y, c.beam, 1);
      if (a === undefined) return;
      beam(state, s.x, s.y, a, c.beam, c.beamWidth, damage);
    } else if (s.classId === 'support') {
      if (!strike(state, s.x, s.y, c.reach, c.jumps, damage, skip)) return;
    } else {
      let best: Enemy | null = null;
      let bestSq = Infinity;
      for (const e of inReach(state, s.x, s.y, c.reach, scratch)) {
        const d = distSq(s.x, s.y, e.x, e.y);
        if (d < bestSq) [best, bestSq] = [e, d];
      }
      if (!best) return;
      blast(state, best.x, best.y, c.blast, damage, 'drill');
    }
    fired = true;
  });
  f.timers.jointFire = fired ? c.cooldown[r] * (comboOn(shift, 'drillLine') ? C.drillLine.cooldownMul : 1) : RETRY;
}

/** 장비 순환: 대기 시간을 더 채우고, 3단계면 장비를 쓴 순간을 찾아 연사를 올린다 */
function updateGear(state: RunState, f: TacticField, r: number, dt: number): void {
  let sum = 0;
  for (const s of state.squad) for (const id in s.itemCooldowns) {
    const cd = s.itemCooldowns[id];
    if (cd.left > 0) cd.left = Math.max(0, cd.left - T.gearCycle.extra[r] * dt);
    sum += cd.left;
  }
  if (r >= 2 && sum > f.gearSum + 0.5) f.gearSurge = T.gearCycle.surgeSec;
  f.gearSum = sum;
}

function updateBurns(state: RunState, f: TacticField, dt: number): void {
  if (f.burns.length === 0) return;
  for (const b of f.burns) {
    b.left -= dt;
    b.tick -= dt;
    if (b.tick > 0) continue;
    b.tick += C.firestorm.tick;
    const damage = damageOf(state, C.firestorm.damage);
    for (const e of inReach(state, b.x, b.y, b.radius, [])) damageEnemy(state, e, damage);
  }
  f.burns = f.burns.filter((b) => b.left > 0);
}

/** 충격파가 나갔다 (weapons.ts): 화염 파동 조합이면 그 자리에 불을 남긴다 */
export function onShiftPulseFired(state: RunState, x: number, y: number, radius: number): void {
  const shift = state.shift;
  if (!shift || !comboOn(shift, 'firestorm')) return;
  const { burns } = shift.field;
  if (burns.length >= MAX_BURNS) burns.shift();
  burns.push({ x, y, radius, left: C.firestorm.sec, tick: 0 });
}

/** 매 틱 한 번 (무기 뒤, 연쇄 폭발 앞) */
export function updateTactics(state: RunState, shift: ShiftRun, dt: number): void {
  const f = shift.field;
  const rank = (id: TacticId): number => shift.tactics[id] - 1; // 배열 자리. −1 = 없음
  if (f.gearSurge > 0) f.gearSurge -= dt;
  if (rank('cryoField') >= 0) updateCryo(state, rank('cryoField'));
  if (rank('barrage') >= 0) updateBarrage(state, shift, rank('barrage'), dt);
  if (rank('flameRing') >= 0) updateFlames(state, f, rank('flameRing'), dt);
  if (rank('arcBolt') >= 0) updateArcs(state, f, rank('arcBolt'), dt);
  if (rank('lanceBeam') >= 0) updateLance(state, shift, rank('lanceBeam'), dt);
  if (rank('mineTrail') >= 0) updateMines(state, shift, rank('mineTrail'), dt);
  if (rank('seekers') >= 0) {
    launchSeekers(state, shift, rank('seekers'), dt);
    updateMissiles(state, f, rank('seekers'), dt);
  }
  if (rank('gravityWell') >= 0) {
    openWells(state, f, rank('gravityWell'), dt);
    updateWells(state, shift, rank('gravityWell'), dt);
  }
  if (rank('jointFire') >= 0) updateJointFire(state, shift, rank('jointFire'), dt);
  if (rank('gearCycle') >= 0) updateGear(state, f, rank('gearCycle'), dt);
  if (comboOn(shift, 'stormDrone') && due(f, 'stormDrone', dt)) {
    f.timers.stormDrone = C.stormDrone.cooldown;
    const skip = new Set<number>();
    const damage = damageOf(state, C.stormDrone.damage);
    for (const d of orbitBladePositions(state)) strike(state, d.x, d.y, T.arcBolt.hop, C.stormDrone.jumps, damage, skip);
  }
  updateShells(state, f, dt);
  updateBurns(state, f, dt);
}
