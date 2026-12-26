// 뱀서 전환의 지원 화기 11종과 진화 (docs/design/19-modern-squad-combat.md 5.1절, 결정 100·113).
// 상태는 state.shift.field 에만 두고, 난수를 쓰지 않는다 (자리와 표적은 적의 배치에서 정한다). 같은 시드는 같은 결과다.
// 피해에는 분대의 평균 무기 단계, 분대 레벨, 철갑탄을 곱한다. 폭발 범위는 고폭 장약, 쏘는 간격은 화력 통제망이 바꾼다. 처치는 대원의 기록에 넣지 않는다 (owner −1).
// 충격 수류탄은 초기 버전의 충격파 코드(weapons.ts updatePulse)를 다시 쓴다.
import { COMBOS, SHIFT, TACTIC_MAX_RANK, type ComboId, type TacticId } from '../content/survivorShift';
import { distSq } from '../core/math';
import { enemyFx } from './abilities';
import { damageEnemy } from './combat';
import { pushWeight } from './crowdControl';
import { isAirborne } from './gliders';
import { rankValue, shiftDamageMul, type ShiftRun } from './shift';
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
/** 적을 불러 모으는 미끼. radius = 불러 모으는 거리, burst = 터지는 반경 */
export interface TacticWell { x: number; y: number; left: number; radius: number; burst: number }
/** 불탄 땅: 소이탄이 떨어진 자리와 화염 저지선이 남긴 길(trail) */
export interface TacticBurn { x: number; y: number; radius: number; left: number; total: number; tick: number; damage: number; trail?: true }
/** 최루 연막의 구름 */
export interface TacticCloud { x: number; y: number; radius: number; left: number; total: number; tick: number; stun: number }
/** 기총 소사 한 줄: (x, y)에서 (dx, dy) 쪽으로 length 만큼. done = 지금까지 훑은 거리. 음수면 그만큼 뒤에 들어온다 */
export interface TacticRun { x: number; y: number; dx: number; dy: number; length: number; half: number; done: number }

/** 지원 화기가 전장에 남긴 것 (표시층은 읽기만 한다) */
export interface TacticField {
  timers: Partial<Record<TacticId | ComboId, number>>;
  shells: TacticShell[];
  mines: TacticMine[];
  missiles: TacticMissile[];
  wells: TacticWell[];
  burns: TacticBurn[];
  clouds: TacticCloud[];
  runs: TacticRun[];
  /** 드론마다 다음 한 발까지 남은 시간 */
  droneTimers: number[];
  /** 연속 발사대가 다음에 쏠 방향(라디안) */
  swarmAngle: number;
  /** 화염 저지선이 마지막으로 불을 남긴 자리 */
  trailX: number;
  trailY: number;
  /** 지뢰에 쓰러진 적은 반드시 터진다 (연쇄 지뢰밭). 피해를 주는 동안만 켠다 */
  sureBlast: boolean;
}

export function createTacticField(): TacticField {
  return { timers: {}, shells: [], mines: [], missiles: [], wells: [], burns: [], clouds: [], runs: [], droneTimers: [0, 0, 0], swarmAngle: 0, trailX: Infinity, trailY: Infinity, sureBlast: false };
}

const MAX_MISSILES = 48;
const MAX_BURNS = 24;
/** 적이 몰린 곳을 찾을 때 살피는 후보 수 */
const CLUSTER_SAMPLES = 24;
const BEAM_BINS = 24;
/** 쏠 적이 없으면 이만큼 뒤에 다시 본다 (초) */
const RETRY = 0.25;

const scratch: Enemy[] = [];

/** 진화했는가: 지원 화기가 최고 단계이고 짝 강화를 가졌다 */
export function comboOn(shift: ShiftRun, id: ComboId): boolean {
  const [weapon, boost] = COMBOS[id].pair;
  return shift.tactics[weapon] >= TACTIC_MAX_RANK && shift.tactics[boost] >= SHIFT.boostRank;
}

/** 폭발 범위 배율 (고폭 장약) */
export function blastMul(shift: ShiftRun): number {
  return 1 + rankValue(shift, 'chainBlast', T.chainBlast.radius, 0);
}

/** 지원 화기가 다시 나갈 때까지의 시간 (화력 통제망) */
function wait(shift: ShiftRun, sec: number): number {
  return sec * rankValue(shift, 'gearCycle', T.gearCycle.cooldownMul, 1);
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
  const all = comboOn(shift, 'saturation');
  const radius = c.radius[r] * blastMul(shift);
  const stagger = all ? C.saturation.stagger : c.stagger;
  const spots = crowdSpots(state, c.count[r] * (all ? C.saturation.countMul : 1), c.range, radius);
  f.timers.barrage = spots.length > 0 ? wait(shift, c.cooldown) : RETRY;
  if (spots.length === 0) return;
  state.events.push({ type: 'tacticLaunch', id: 'barrage', x: state.player.x, y: state.player.y });
  spots.forEach((s, i) => f.shells.push({ ...s, left: c.delay + i * stagger, total: c.delay + i * stagger, radius, damage: c.damage, src: 'shell' }));
}

function updateShells(state: RunState, f: TacticField, dt: number): void {
  if (f.shells.length === 0) return;
  const landed: TacticShell[] = [];
  f.shells = f.shells.filter((s) => (s.left -= dt) > 0 || (landed.push(s), false));
  for (const s of landed) {
    if (s.src === 'fire') {
      const r = Math.max(0, state.shift!.tactics.flameRing - 1);
      state.events.push({ type: 'tacticBlast', x: s.x, y: s.y, radius: s.radius, src: 'fire' });
      addBurn(f, s.x, s.y, s.radius, T.flameRing.sec[r], s.damage);
    } else blast(state, s.x, s.y, s.radius, damageOf(state, s.damage), s.src);
  }
}

function addBurn(f: TacticField, x: number, y: number, radius: number, sec: number, damage: number, trail?: true): void {
  if (f.burns.length >= MAX_BURNS) f.burns.shift();
  f.burns.push({ x, y, radius, left: sec, total: sec, tick: 0, damage, ...(trail ? { trail } : {}) });
}

/** 소이탄: 몰린 자리에 던져 바닥을 태운다. 화염 저지선이면 지나온 길에도 불을 남긴다 */
function updateFire(state: RunState, shift: ShiftRun, r: number, dt: number): void {
  const f = shift.field;
  const c = T.flameRing;
  const p = state.player;
  if (comboOn(shift, 'firestorm')) {
    const t = C.firestorm;
    if (!Number.isFinite(f.trailX)) [f.trailX, f.trailY] = [p.x, p.y];
    if (distSq(p.x, p.y, f.trailX, f.trailY) >= t.spacing * t.spacing) {
      addBurn(f, f.trailX, f.trailY, t.radius, t.sec, c.damage, true); // 지금 선 곳이 아니라 방금 떠난 자리가 탄다
      [f.trailX, f.trailY] = [p.x, p.y];
    }
  }
  if (!due(f, 'flameRing', dt)) return;
  const radius = c.radius[r] * blastMul(shift);
  const spots = crowdSpots(state, c.count[r], c.range, radius);
  f.timers.flameRing = spots.length > 0 ? wait(shift, c.cooldown) : RETRY;
  if (spots.length === 0) return;
  state.events.push({ type: 'tacticLaunch', id: 'flameRing', x: p.x, y: p.y });
  spots.forEach((s, i) => f.shells.push({ ...s, left: c.delay + i * 0.1, total: c.delay + i * 0.1, radius, damage: c.damage, src: 'fire' }));
}

/** 불탄 땅: tick 초마다 위에 선 적에게 피해 */
function updateBurns(state: RunState, f: TacticField, dt: number): void {
  if (f.burns.length === 0) return;
  for (const b of f.burns) {
    b.left -= dt;
    b.tick -= dt;
    if (b.tick > 0) continue;
    b.tick += T.flameRing.tick;
    const damage = damageOf(state, b.damage);
    for (const e of inReach(state, b.x, b.y, b.radius, [])) damageEnemy(state, e, damage);
  }
  f.burns = f.burns.filter((b) => b.left > 0);
}

/** 무장 드론: 드론마다 가까운 적에게 기총을 쏜다. 자리는 weapons.ts orbitBladePositions */
function updateDrones(state: RunState, shift: ShiftRun, dt: number): void {
  const f = shift.field;
  const c = T.escortDrone;
  const burst = comboOn(shift, 'stormDrone');
  orbitBladePositions(state).forEach((d, i) => {
    f.droneTimers[i] -= dt;
    if (f.droneTimers[i] > 0) return;
    let best: Enemy | null = null;
    let bestSq = Infinity;
    for (const e of inReach(state, d.x, d.y, c.range, scratch)) {
      const q = distSq(d.x, d.y, e.x, e.y);
      if (q < bestSq) [best, bestSq] = [e, q];
    }
    f.droneTimers[i] = best ? wait(shift, c.interval) : RETRY;
    if (!best) return;
    state.events.push({ type: 'droneShot', x: d.x, y: d.y, x2: best.x, y2: best.y, drone: i });
    if (burst) blast(state, best.x, best.y, C.stormDrone.radius * blastMul(shift), damageOf(state, c.damage * C.stormDrone.damageMul), 'droneShell');
    else damageEnemy(state, best, damageOf(state, c.damage));
  });
}

/** 기총 소사: 적이 가장 몰린 자리를 지나는 띠. 무리는 분대를 둘러싸므로 분대를 스쳐 지나는 방향으로 난다 */
function callStrafe(state: RunState, shift: ShiftRun, r: number, dt: number): void {
  const f = shift.field;
  if (!due(f, 'arcBolt', dt)) return;
  const c = T.arcBolt;
  const half = (c.width[r] / 2) * blastMul(shift);
  const [spot] = crowdSpots(state, 1, c.range, half * 2);
  f.timers.arcBolt = spot ? wait(shift, c.cooldown[r]) : RETRY;
  if (!spot) return;
  const p = state.player;
  const cross = comboOn(shift, 'crossStrafe') ? C.crossStrafe.angles : 1;
  const base = Math.atan2(spot.y - p.y, spot.x - p.x) + Math.PI / 2;
  for (let k = 0; k < cross; k++) {
    const a = base + (k * Math.PI) / cross;
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    for (let i = 0; i < c.lines[r]; i++) {
      const off = (i - (c.lines[r] - 1) / 2) * c.gap;
      const run: TacticRun = { x: spot.x - dx * (c.length / 2) - dy * off, y: spot.y - dy * (c.length / 2) + dx * off, dx, dy, length: c.length, half, done: -c.speed * (0.35 + k * 0.3 + i * 0.12) };
      f.runs.push(run);
      state.events.push({ type: 'tacticStrafe', x: run.x, y: run.y, dirX: dx, dirY: dy, length: c.length, width: half * 2, delay: -run.done / c.speed, sec: c.length / c.speed });
    }
  }
}

function updateStrafe(state: RunState, f: TacticField, dt: number): void {
  if (f.runs.length === 0) return;
  const c = T.arcBolt;
  const damage = damageOf(state, c.damage);
  for (const run of f.runs) {
    const from = run.done;
    run.done += c.speed * dt;
    if (run.done <= 0) continue;
    for (const e of state.enemies) {
      if (!e.alive || e.suppressed || isAirborne(e)) continue;
      const along = (e.x - run.x) * run.dx + (e.y - run.y) * run.dy;
      if (along < from || along >= run.done || along > run.length) continue; // 앞선 틱에 지나간 적은 다시 맞지 않는다
      if (Math.abs((e.x - run.x) * run.dy - (e.y - run.y) * run.dx) >= run.half + e.radius) continue;
      if (state.walls && !sees(state, state.player, e)) continue; // 실내에서는 분대가 보는 곳까지만
      damageEnemy(state, e, damage);
    }
  }
  f.runs = f.runs.filter((run) => run.done < run.length);
}

/** 지향성 폭약: 부채꼴 안의 적을 한꺼번에 맞히고 밀어낸다 */
function fireFan(state: RunState, shift: ShiftRun, r: number, dt: number): void {
  const f = shift.field;
  if (!due(f, 'lanceBeam', dt)) return;
  const c = T.lanceBeam;
  const p = state.player;
  const full = comboOn(shift, 'prism');
  const length = (full ? C.prism.length : c.length) * blastMul(shift);
  const [angle] = crowdAngles(state, p.x, p.y, length, 1);
  f.timers.lanceBeam = angle !== undefined ? wait(shift, c.cooldown) : RETRY;
  if (angle === undefined) return;
  const fans = full ? [angle] : Array.from({ length: c.fans[r] }, (_, i) => angle + i * Math.PI);
  const half = full ? Math.PI : c.half[r];
  const damage = damageOf(state, c.damage);
  for (const a of fans) state.events.push({ type: 'tacticFan', x: p.x, y: p.y, angle: a, half, length });
  for (const e of inReach(state, p.x, p.y, length, [])) {
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.hypot(dx, dy) || 1;
    if (!full && !fans.some((a) => (dx * Math.cos(a) + dy * Math.sin(a)) / d >= Math.cos(half))) continue;
    damageEnemy(state, e, damage);
    const w = e.alive ? pushWeight(state, e) : 0;
    if (w > 0) shove(state, e, (dx / d) * c.push * w, (dy / d) * c.push * w);
  }
}

function updateMines(state: RunState, shift: ShiftRun, r: number, dt: number): void {
  const f = shift.field;
  const c = T.mineTrail;
  const p = state.player;
  if (due(f, 'mineTrail', dt) && f.mines.every((m) => distSq(m.x, m.y, p.x, p.y) >= c.spacing * c.spacing)) {
    f.timers.mineTrail = wait(shift, c.interval[r]);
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
    blast(state, m.x, m.y, c.radius[r] * blastMul(shift), damage, 'mine');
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
  const stream = comboOn(shift, 'swarm');
  f.timers.seekers = near.length > 0 ? (stream ? C.swarm.interval : wait(shift, c.cooldown)) : RETRY;
  if (near.length === 0) return;
  const n = stream ? 1 : c.count[r];
  state.events.push({ type: 'tacticLaunch', id: 'seekers', x: p.x, y: p.y });
  for (let i = 0; i < n && f.missiles.length < MAX_MISSILES; i++) {
    if (stream) f.swarmAngle = (f.swarmAngle + 2.4) % (Math.PI * 2);
    const a = stream ? f.swarmAngle : (i / n) * Math.PI * 2 + 0.4;
    const pick = stream ? Math.floor((f.swarmAngle / (Math.PI * 2)) * near.length) : Math.floor((i * near.length) / n);
    f.missiles.push({ x: p.x, y: p.y, vx: Math.cos(a) * c.speed * 0.6, vy: Math.sin(a) * c.speed * 0.6, left: c.life, target: near[Math.min(near.length - 1, pick)] });
  }
}

function updateMissiles(state: RunState, shift: ShiftRun, r: number, dt: number): void {
  const f = shift.field;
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
    if (!wall) blast(state, m.x, m.y, c.radius[r] * blastMul(shift), damage, 'missile');
    return false;
  });
}

/** 최루 연막: 다가오는 무리 앞에 구름을 깐다. 구름 안의 적은 느려지고 더 다친다 */
function updateSmoke(state: RunState, shift: ShiftRun, r: number, dt: number): void {
  const f = shift.field;
  const c = T.cryoField;
  const always = comboOn(shift, 'absoluteZero');
  if (due(f, 'cryoField', dt)) {
    const radius = c.radius[r] * blastMul(shift);
    const spots = crowdSpots(state, c.count[r], c.range, radius);
    f.timers.cryoField = spots.length > 0 ? wait(shift, c.cooldown * (always ? C.absoluteZero.cooldownMul : 1)) : RETRY;
    const sec = c.sec * (always ? C.absoluteZero.secMul : 1);
    for (const s of spots) {
      f.clouds.push({ ...s, radius, left: sec, total: sec, tick: 0, stun: 0 });
      state.events.push({ type: 'tacticLaunch', id: 'cryoField', x: s.x, y: s.y });
    }
  }
  if (f.clouds.length === 0) return;
  const damage = damageOf(state, c.damage);
  for (const k of f.clouds) {
    k.left -= dt;
    k.tick -= dt;
    k.stun -= dt;
    const hit = k.tick <= 0;
    const stop = always && k.stun <= 0;
    if (hit) k.tick += c.tick;
    if (stop) k.stun += C.absoluteZero.stunEvery;
    if (!hit && !stop && state.tick % 6 !== 0) continue;
    for (const e of inReach(state, k.x, k.y, k.radius, [])) {
      const fx = enemyFx(e);
      fx.chillUntil = state.tick + 8;
      fx.chillSlow = c.slow[r];
      fx.chillDamage = c.damageTaken[r];
      if (stop && pushWeight(state, e) > 0) fx.stunLeft = Math.max(fx.stunLeft ?? 0, C.absoluteZero.stunSec);
      if (hit) damageEnemy(state, e, damage);
    }
  }
  f.clouds = f.clouds.filter((k) => k.left > 0);
}

/** 미끼 신호기: 던진 자리로 적이 몰려든 뒤 터진다 */
function openWells(state: RunState, shift: ShiftRun, r: number, dt: number): void {
  const f = shift.field;
  if (!due(f, 'gravityWell', dt)) return;
  const c = T.gravityWell;
  const big = comboOn(shift, 'decoy');
  const radius = c.radius[r] * (big ? C.decoy.radiusMul : 1);
  const spots = crowdSpots(state, c.count[r], c.range, c.radius[r]);
  f.timers.gravityWell = spots.length > 0 ? wait(shift, c.cooldown) : RETRY;
  for (const s of spots) {
    f.wells.push({ ...s, left: c.sec, radius, burst: c.burst[r] * blastMul(shift) });
    state.events.push({ type: 'tacticLaunch', id: 'gravityWell', x: s.x, y: s.y });
  }
}

function updateWells(state: RunState, shift: ShiftRun, dt: number): void {
  const f = shift.field;
  if (f.wells.length === 0) return;
  const c = T.gravityWell;
  const burst: TacticWell[] = [];
  f.wells = f.wells.filter((w) => {
    w.left -= dt;
    for (const e of inReach(state, w.x, w.y, w.radius, [])) {
      const weight = pushWeight(state, e);
      if (weight <= 0) continue;
      const d = Math.hypot(w.x - e.x, w.y - e.y);
      const move = Math.min(d, c.pull * weight * dt);
      if (d > 1) shove(state, e, ((w.x - e.x) / d) * move, ((w.y - e.y) / d) * move);
    }
    if (w.left > 0) return true;
    burst.push(w);
    return false;
  });
  const damage = damageOf(state, c.damage * (comboOn(shift, 'decoy') ? C.decoy.burstMul : 1));
  for (const w of burst) blast(state, w.x, w.y, w.burst, damage, 'well');
}

/** 저격 지원: 체력이 가장 많은 적부터 한 발씩. 관통 저격이면 그 줄에 선 적을 모두 뚫는다 */
function updateSnipers(state: RunState, shift: ShiftRun, r: number, dt: number): void {
  const f = shift.field;
  if (!due(f, 'jointFire', dt)) return;
  const c = T.jointFire;
  const p = state.player;
  const near = inReach(state, p.x, p.y, c.range, []);
  f.timers.jointFire = near.length > 0 ? wait(shift, c.cooldown[r]) : RETRY;
  if (near.length === 0) return;
  const damage = damageOf(state, c.damage);
  const through = comboOn(shift, 'drillLine');
  near.sort((a, b) => b.hp - a.hp || a.id - b.id);
  near.slice(0, c.shots[r]).forEach((e, i) => {
    // 분대 뒤쪽 멀리서 날아와 표적을 지난다. 발마다 조금씩 다른 곳에서 온다
    const a = Math.atan2(e.y - p.y, e.x - p.x) + (i - 1) * 0.12;
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    const [x, y] = [e.x - dx * c.reach, e.y - dy * c.reach];
    const end = through ? c.reach * 2 : c.reach;
    state.events.push({ type: 'tacticBeam', x, y, x2: x + dx * end, y2: y + dy * end, width: through ? C.drillLine.width : 5, tx: e.x, ty: e.y });
    if (!through) {
      if (e.alive) damageEnemy(state, e, damage);
      return;
    }
    for (const o of state.enemies) {
      if (!o.alive || o.suppressed || isAirborne(o)) continue;
      const along = (o.x - x) * dx + (o.y - y) * dy;
      if (along < 0 || along > end || Math.abs((o.x - x) * dy - (o.y - y) * dx) >= C.drillLine.width / 2 + o.radius) continue;
      if (sees(state, p, o)) damageEnemy(state, o, damage);
    }
  });
}

/** 화력 통제망: 소형 장비의 대기 시간도 더 채운다 */
function updateGear(state: RunState, r: number, dt: number): void {
  for (const s of state.squad) for (const id in s.itemCooldowns) {
    const cd = s.itemCooldowns[id];
    if (cd.left > 0) cd.left = Math.max(0, cd.left - T.gearCycle.extra[r] * dt);
  }
}

/** 충격 수류탄이 나갔다 (weapons.ts). 방호 폭압이면 반경 안의 적 탄을 지운다 */
export function onShiftPulseFired(state: RunState, x: number, y: number, radius: number): void {
  const shift = state.shift;
  if (!shift) return;
  state.weaponTimers.pulse = wait(shift, state.weaponTimers.pulse);
  if (!comboOn(shift, 'bulwark')) return;
  for (const shot of state.enemyShots) if (shot.alive && distSq(shot.x, shot.y, x, y) <= radius * radius) shot.alive = false;
}

/** 드론 수와 충격 수류탄의 범위·피해를 지금의 단계에 맞춘다 (weapons.ts 가 이 런의 밸런스에서 읽는다). 단계가 바뀔 때 부른다 */
export function fitDevices(state: RunState, shift: ShiftRun): void {
  const strong = comboOn(shift, 'bulwark');
  const c = T.shockwave;
  state.balance.weapons.pulse.radius = c.radius.map((r) => r * blastMul(shift) * (strong ? C.bulwark.radiusMul : 1));
  state.balance.weapons.pulse.damage = c.radius.map(() => c.damage * shift.power * (strong ? C.bulwark.damageMul : 1));
  state.weaponLevels.orbit = shift.tactics.escortDrone;
  state.weaponLevels.pulse = shift.tactics.shockwave;
}

/** 매 틱 한 번 (무기 뒤, 지뢰의 이어 터짐 앞) */
export function updateTactics(state: RunState, shift: ShiftRun, dt: number): void {
  const f = shift.field;
  const rank = (id: TacticId): number => shift.tactics[id] - 1; // 배열 자리. −1 = 없음
  if (rank('cryoField') >= 0) updateSmoke(state, shift, rank('cryoField'), dt);
  if (rank('barrage') >= 0) updateBarrage(state, shift, rank('barrage'), dt);
  if (rank('flameRing') >= 0) updateFire(state, shift, rank('flameRing'), dt);
  if (rank('arcBolt') >= 0) callStrafe(state, shift, rank('arcBolt'), dt);
  if (rank('lanceBeam') >= 0) fireFan(state, shift, rank('lanceBeam'), dt);
  if (rank('mineTrail') >= 0) updateMines(state, shift, rank('mineTrail'), dt);
  if (rank('seekers') >= 0) {
    launchSeekers(state, shift, rank('seekers'), dt);
    updateMissiles(state, shift, rank('seekers'), dt);
  }
  if (rank('gravityWell') >= 0) {
    openWells(state, shift, rank('gravityWell'), dt);
    updateWells(state, shift, dt);
  }
  if (rank('jointFire') >= 0) updateSnipers(state, shift, rank('jointFire'), dt);
  if (rank('escortDrone') >= 0) updateDrones(state, shift, dt);
  if (rank('gearCycle') >= 0) updateGear(state, rank('gearCycle'), dt);
  updateStrafe(state, f, dt);
  updateShells(state, f, dt);
  updateBurns(state, f, dt);
}
