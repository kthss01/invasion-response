// 분대 스킬 "본부 지원" (docs/design/19-modern-squad-combat.md 4절, 결정 108). 수치는 content/squadSpecialties.ts SQUAD_SKILL [잠정].
// RunLaunch.squadPlan 이 있고 뱀서 전환이 켜진 런에서만 state.squadSkill 이 생긴다. 없으면 이 파일의 함수는 아무것도 바꾸지 않는다.
// 준비되면 조건이 맞을 때 저절로 나가고, 플레이어가 먼저 부를 수도 있다 (commands.ts callSupport).
// 난수를 쓰지 않는다 (자리와 표적은 적의 배치에서 정한다). 처치는 대원의 기록에 넣지 않고 run.kills 에만 센다.
import { squadPerks } from '../content/squadLevels';
import { SQUAD_SKILL, findSquadSpecialty, type SquadSkillRank, type SquadSpecialtyId } from '../content/squadSpecialties';
import { distSq } from '../core/math';
import { applyMgSlow } from './abilities';
import { damageEnemy } from './combat';
import { blastPush, isWarded } from './crowdControl';
import { healCells } from './healthCells';
import { crowdAngles, crowdSpots, damageOf, inReach } from './shiftTactics';
import type { Enemy, RunState } from './state';
import { hitsWall, sees } from './walls';

/** 떨어지는 폭탄·포탄·로켓. left 초 뒤 (x, y)에서 터진다. total 은 예고 전체 길이 */
export interface SupportBomb {
  x: number;
  y: number;
  left: number;
  total: number;
  radius: number;
  damage: number;
  push: number;
  src: SupportBlastSource;
}
/** 폭격 띠의 불탄 자리 */
export interface SupportBurn {
  x: number;
  y: number;
  radius: number;
  left: number;
  total: number;
  tick: number;
}
export type SupportBlastSource = 'bomb' | 'shell' | 'drone' | 'rocket' | 'mine' | 'crate';

/** 공중 폭격의 공격기 한 줄: 가운데 (x, y)를 (dirX, dirY) 쪽으로 지난다. t 는 진입부터 지난 시간(초), warn 이 되면 띠의 시작점, warn + pass 면 끝점에 있다 */
export interface SupportPass {
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  length: number;
  lane: number;
  t: number;
}

/** 자폭 드론. rally 가 0 이 될 때까지 분대 둘레로 모이고, 그 뒤 target 으로 파고든다 */
export interface SupportDrone {
  x: number;
  y: number;
  vx: number;
  vy: number;
  slot: number;
  rally: number;
  left: number;
  target: Enemy | null;
}

/** 무장 헬기(실내에서는 기총 드론). t 는 나타난 뒤 지난 시간, end 에 떠나기 시작한다 */
export interface SupportHeli {
  x: number;
  y: number;
  angle: number;
  /** 기수가 향한 방향(rad): 지금 쏘는 표적 */
  aim: number;
  t: number;
  end: number;
  gunLeft: number;
  rocketLeft: number;
}

/** 내려오는 보급 상자. left 가 0 이면 땅에 놓였다. 놓인 뒤 rest 초 동안 남는다 */
export interface SupportCrate {
  x: number;
  y: number;
  left: number;
  total: number;
  rest: number;
}

/** 방어 진지 */
export interface SupportPost {
  x: number;
  y: number;
  /** 다 지을 때까지 남은 시간과 사라질 때까지 남은 시간(초) */
  build: number;
  left: number;
  bags: { x: number; y: number }[];
  mines: { x: number; y: number; slot: number }[];
  guns: { x: number; y: number; aim: number; timer: number; firing: boolean }[];
}

/** 본부 지원 진행 상태 (표시층은 읽기만 한다) */
export interface SquadSkillRun {
  id: SquadSpecialtyId;
  rank: SquadSkillRank;
  /** 다시 준비될 때까지 남은 시간과 전체 시간(초) */
  cooldownLeft: number;
  cooldownMax: number;
  /** 이번 작전에서 나간 횟수와 지원이 쓰러뜨린 수 */
  uses: number;
  kills: number;
  bombs: SupportBomb[];
  burns: SupportBurn[];
  passes: SupportPass[];
  drones: SupportDrone[];
  heli: SupportHeli | null;
  crates: SupportCrate[];
  /** 보급: 장전 없이 쏘는 남은 시간(초) */
  supplyLeft: number;
  post: SupportPost | null;

  // ─── 아래는 규칙 내부용 ───
  /** 준비된 뒤 지난 시간 (holdSec 이 지나야 저절로 나간다) */
  readyFor: number;
  /** 플레이어가 불렀다. 이번 틱에 쓴다 */
  called: boolean;
  /** 준비된 뒤 대원이 다쳤다 (보급) */
  hurt: boolean;
  checkLeft: number;
  /** 드론 떼: 이번에 드론이 고른 적의 id. 버티는 보스 하나에 떼 전체가 몰리지 않게 센다 */
  marked: number[];
  /** 포병: 아직 쏘지 않은 포탄 수와 다음 포탄까지 */
  salvo: { left: number; fired: number; timer: number } | null;
}

export type SquadSkillEvent =
  /** 지원이 나갔다. (x, y) = 분대 중심, (tx, ty) = 향한 곳, radius = 닿는 반경, called = 플레이어가 불렀다 */
  | { type: 'squadSkill'; id: SquadSpecialtyId; rank: SquadSkillRank; x: number; y: number; tx: number; ty: number; radius: number; called: boolean }
  /** 지원의 폭발 */
  | { type: 'squadBlast'; x: number; y: number; radius: number; src: SupportBlastSource }
  /** 헬기·거치대의 기총 한 발: (x, y)에서 (tx, ty)로 */
  | { type: 'squadGun'; from: 'heli' | 'post'; x: number; y: number; tx: number; ty: number }
  /** 보급 상자가 땅에 닿음 (first = 탄창이 차는 첫 상자) */
  | { type: 'squadSupply'; x: number; y: number; first: boolean }
  /** 불렀지만 나가지 못함 (단추를 누른 뒤 그 틱에 사정이 바뀐 때) */
  | { type: 'squadSkillDenied'; reason: SupportBlock };

/** 지금 부를 수 없는 까닭 */
export type SupportBlock = 'cooldown' | 'noEnemy' | 'noSquad';

/** 벽을 따라 갈 수 있는 거리를 재는 걸음 */
const STEP = 12;
const TAU = Math.PI * 2;
/** 놓인 상자가 남아 있는 시간(초) */
const CRATE_REST = 6;

const scratch: Enemy[] = [];

export function createSquadSkill(state: RunState): SquadSkillRun | null {
  const plan = state.launch.squadPlan;
  const def = plan && state.shift?.levels ? findSquadSpecialty(plan.specialty) : undefined;
  if (!plan || !def) return null;
  const perks = squadPerks(plan.level);
  return {
    id: def.id,
    rank: perks.skillRank,
    cooldownLeft: SQUAD_SKILL.firstSec,
    cooldownMax: def.skill.cooldownSec * perks.cooldownMul,
    uses: 0,
    kills: 0,
    bombs: [],
    burns: [],
    passes: [],
    drones: [],
    heli: null,
    crates: [],
    supplyLeft: 0,
    post: null,
    readyFor: 0,
    called: false,
    hurt: false,
    checkLeft: 0,
    marked: [],
    salvo: null,
  };
}

/**
 * 적이 몰린 자리를 많은 순서로 n 곳. 화면 안을 먼저 본다: 큰 지원이 화면 끝이나 전술 바 밑에 떨어지면 플레이어가 보지 못한다.
 * 화면 안에 적이 없으면 range 안의 어디든 겨눈다
 */
function viewSpots(state: RunState, n: number, range: number, radius: number): { x: number; y: number }[] {
  const p = state.player;
  const seen = inReach(state, p.x, p.y, range, []).filter((e) => Math.abs(e.x - p.x) <= SQUAD_SKILL.view.x && Math.abs(e.y - p.y) <= SQUAD_SKILL.view.y);
  if (seen.length === 0) return crowdSpots(state, n, range, radius);
  const spots = seen.map((e) => ({ x: e.x, y: e.y, n: seen.filter((o) => distSq(o.x, o.y, e.x, e.y) <= radius * radius).length })).sort((a, b) => b.n - a.n);
  const out: { x: number; y: number }[] = [];
  for (const { x, y } of spots) if (out.length < n && out.every((o) => distSq(o.x, o.y, x, y) >= (radius * 1.3) ** 2)) out.push({ x, y });
  return out;
}

/** 매 틱 한 번 (능력 뒤, 무기 앞) */
export function updateSquadSkill(state: RunState, dt: number): void {
  const run = state.squadSkill;
  if (!run || dt <= 0 || state.phase !== 'playing') return;
  const r = run.rank - 1;
  updateWork(state, run, r, dt);
  run.cooldownLeft = Math.max(0, run.cooldownLeft - dt);
  const called = run.called;
  run.called = false;
  if (run.cooldownLeft > 0) {
    run.readyFor = 0;
    run.hurt = false; // 준비되기 전에 다친 일은 잊는다
    return;
  }
  run.readyFor += dt;
  run.checkLeft = Math.max(0, run.checkLeft - dt);
  if (!called && (run.readyFor < SQUAD_SKILL.holdSec || run.checkLeft > 0)) return;
  run.checkLeft = SQUAD_SKILL.checkSec;
  if (supportBlock(state) !== null || (!called && !wanted(state, run))) return;
  run.uses += 1;
  run.hurt = false;
  run.readyFor = 0;
  run.cooldownLeft = run.cooldownMax;
  const { x, y } = state.player;
  const at = CAST[run.id](state, run, r);
  state.events.push({ type: 'squadSkill', id: run.id, rank: run.rank, x, y, tx: at.x, ty: at.y, radius: at.radius, called });
}

/** 지금 부를 수 없는 까닭. 부를 수 있으면 null */
export function supportBlock(state: RunState): SupportBlock | null {
  const run = state.squadSkill;
  if (!run || !state.squad.some((s) => s.state === 'active')) return 'noSquad';
  if (run.cooldownLeft > 0) return 'cooldown';
  // 보급과 진지는 적이 없어도 미리 부를 수 있다
  if (run.id === 'frost' || run.id === 'sapper') return null;
  return inReach(state, state.player.x, state.player.y, SQUAD_SKILL.callRange, scratch).length > 0 ? null : 'noEnemy';
}

/** 플레이어가 지원을 부른다 (commands.ts). 이번 틱에 나간다 */
export function callSupport(state: RunState): void {
  if (!state.squadSkill) return;
  const reason = supportBlock(state);
  if (reason) state.events.push({ type: 'squadSkillDenied', reason });
  else state.squadSkill.called = true;
}

/** 저절로 나갈 때인가 */
function wanted(state: RunState, run: SquadSkillRun): boolean {
  const p = state.player;
  if (run.id === 'frost') {
    if (run.hurt) return true;
    let ammo = 0;
    let n = 0;
    for (const s of state.squad) {
      if (s.state !== 'active') continue;
      ammo += s.reloading ? 0 : s.ammo / s.magazine;
      n++;
    }
    return ammo / Math.max(1, n) < SQUAD_SKILL.frost.ammoBelow && inReach(state, p.x, p.y, SQUAD_SKILL.callRange, scratch).length > 0;
  }
  const c = SQUAD_SKILL[run.id];
  const near = inReach(state, p.x, p.y, c.range, scratch);
  return near.length >= c.count || (run.id !== 'sapper' && run.id !== 'breach' && near.some((e) => isChief(e) && !isWarded(e))); // 흰빛 막을 두른 보스에게는 막이 걷힌 뒤에 쓴다
}

/** 보스급: 보스, 지휘 개체, 포획 대상 */
function isChief(e: Enemy): boolean {
  return e.kind === 'boss' || e.elite !== null || e.captureHp > 0;
}

/** (x, y)에서 각도 a 로 벽에 막히지 않고 뻗는 거리 */
function openLength(state: RunState, x: number, y: number, a: number, length: number): number {
  if (!state.walls) return length;
  let len = 0;
  while (len < length && !hitsWall(state, x + Math.cos(a) * (len + STEP), y + Math.sin(a) * (len + STEP))) len += STEP;
  return Math.min(len, length);
}

/** 놓거나 떨어뜨릴 수 있는 자리인가: 벽 속도, 분대에게 가려진 자리도 아니다 */
function open(state: RunState, at: { x: number; y: number }): boolean {
  return !state.walls || (!hitsWall(state, at.x, at.y) && sees(state, state.player, at));
}

interface Aim {
  x: number;
  y: number;
  radius: number;
}

/** 단계는 배열 자리(0~2)로 넘긴다. 돌려주는 값은 향한 곳이다 */
const CAST: Record<SquadSpecialtyId, (state: RunState, run: SquadSkillRun, r: number) => Aim> = { battery: castBattery, breach: castBreach, storm: castStorm, sapper: castSapper, frost: castFrost, drill: castDrill };

/** 지원이 준 피해. 쓰러뜨린 수를 센다 */
function hurt(state: RunState, run: SquadSkillRun, e: Enemy, damage: number, explosive: boolean): void {
  if (damageEnemy(state, e, damage, -1, explosive)) run.kills += 1;
}

function explode(state: RunState, run: SquadSkillRun, x: number, y: number, radius: number, damage: number, push: number, src: SupportBlastSource): void {
  state.events.push({ type: 'squadBlast', x, y, radius, src });
  const amount = damageOf(state, damage);
  for (const e of inReach(state, x, y, radius, [])) {
    hurt(state, run, e, amount, true);
    if (e.alive) blastPush(state, e, x, y, radius, push);
  }
}

/** 이미 나간 지원을 진행한다 */
function updateWork(state: RunState, run: SquadSkillRun, r: number, dt: number): void {
  if (run.salvo) fireSalvo(state, run, run.salvo, r, dt);
  if (run.bombs.length > 0) {
    const landed: SupportBomb[] = [];
    run.bombs = run.bombs.filter((b) => (b.left -= dt) > 0 || (landed.push(b), false));
    for (const b of landed) {
      explode(state, run, b.x, b.y, b.radius, b.damage, b.push, b.src);
      const c = SQUAD_SKILL.storm;
      if (b.src === 'bomb') run.burns.push({ x: b.x, y: b.y, radius: b.radius * c.burnRadius, left: c.burnSec[r], total: c.burnSec[r], tick: c.burnTick });
    }
  }
  if (run.burns.length > 0) updateBurns(state, run, dt);
  if (run.passes.length > 0) {
    const end = SQUAD_SKILL.storm.warn + SQUAD_SKILL.storm.pass * 2.2; // 띠를 지난 뒤 화면 밖까지 마저 날아간다
    run.passes = run.passes.filter((p) => (p.t += dt) < end);
  }
  if (run.drones.length > 0) updateDrones(state, run, r, dt);
  if (run.heli) updateHeli(state, run, run.heli, r, dt);
  if (run.crates.length > 0) updateCrates(state, run, r, dt);
  run.supplyLeft = Math.max(0, run.supplyLeft - dt);
  if (run.post) updatePost(state, run, run.post, dt);
}

// ─── 공중 폭격 ───────────

/** 불탄 자리: 겹친 자리에 선 적도 한 번에 한 몫만 덴다 */
function updateBurns(state: RunState, run: SquadSkillRun, dt: number): void {
  const c = SQUAD_SKILL.storm;
  const damage = damageOf(state, c.burnDps * c.burnTick);
  const hit = new Set<Enemy>();
  for (const b of run.burns) {
    b.left -= dt;
    b.tick -= dt;
    if (b.tick > 0) continue;
    b.tick += c.burnTick;
    for (const e of inReach(state, b.x, b.y, b.radius, scratch)) hit.add(e);
  }
  for (const e of hit) hurt(state, run, e, damage, true);
  run.burns = run.burns.filter((b) => b.left > 0);
}

/**
 * 야외: 적이 가장 몰린 곳을 지나는 띠. 분대에서 바라보는 방향과 직각이라 분대 앞을 가로지른다.
 * 실내: 분대 앞에서 적이 많은 쪽 통로를 따라 뻗는다. 벽에 막힌 자리에는 떨어지지 않는다
 */
function castStorm(state: RunState, run: SquadSkillRun, r: number): Aim {
  const c = SQUAD_SKILL.storm;
  const p = state.player;
  const spot = inReach(state, p.x, p.y, c.range, []).find(isChief) ?? viewSpots(state, 1, c.range, c.radius * 1.5)[0] ?? nearestTo(state, p.x, p.y, SQUAD_SKILL.callRange) ?? { x: p.x + c.near, y: p.y };
  const a = Math.atan2(spot.y - p.y, spot.x - p.x);
  const [ux, uy] = [Math.cos(a), Math.sin(a)];
  const indoor = state.walls !== null;
  // 줄이 늘어도 몰린 곳이 가운데에 오게 앞 줄을 분대 쪽으로 당긴다
  const near = indoor ? 0 : Math.max(c.near, Math.hypot(spot.x - p.x, spot.y - p.y) - ((c.lanes[r] - 1) * c.laneGap) / 2);
  const reach = indoor ? openLength(state, p.x, p.y, a, c.length * 0.7) : 0;
  const start = Math.min(c.indoorGap, reach * 0.4); // 실내: 분대 발밑을 비우고 앞에서 시작한다
  const length = indoor ? reach - start : c.length;
  // 왼쪽 위에서 오른쪽 아래로 읽히게, 가로지르는 방향은 늘 오른쪽(또는 아래쪽)이다
  const flip = -uy < 0 || (uy === 0 && ux < 0) ? -1 : 1;
  const [dirX, dirY] = indoor ? [ux, uy] : [-uy * flip, ux * flip];
  for (let lane = 0; lane < c.lanes[r]; lane++) {
    // 야외의 줄은 분대 앞에서 먼 쪽으로, 실내의 줄은 통로 양옆으로 는다
    const out = indoor ? (lane === 0 ? 0 : lane % 2 ? 1 : -1) * c.laneGap * 0.7 : near + lane * c.laneGap;
    const [ox, oy] = indoor ? [-uy * out + ux * (start + length / 2), ux * out + uy * (start + length / 2)] : [ux * out, uy * out];
    const mid = { x: p.x + ox, y: p.y + oy };
    const wait = lane * 0.16;
    run.passes.push({ ...mid, dirX, dirY, length, lane, t: -wait });
    for (let i = 0; i < c.bombs; i++) {
      const d = ((i + 0.5) / c.bombs - 0.5) * length;
      const at = { x: mid.x + dirX * d, y: mid.y + dirY * d };
      if (!open(state, at)) continue;
      const left = wait + c.warn + (c.pass * (i + 0.5)) / c.bombs;
      run.bombs.push({ ...at, left, total: left, radius: c.radius, damage: c.damage, push: c.push, src: 'bomb' });
    }
  }
  return { x: p.x + ux * near, y: p.y + uy * near, radius: length / 2 };
}

/** (x, y)에서 r 안의 가장 가까운 적 */
function nearestTo(state: RunState, x: number, y: number, r: number): Enemy | null {
  let best: Enemy | null = null;
  let bestSq = Infinity;
  for (const e of inReach(state, x, y, r, scratch)) {
    const d = distSq(x, y, e.x, e.y);
    if (d < bestSq) [best, bestSq] = [e, d];
  }
  return best;
}

// ─── 포병 사격 ───────────

function castBattery(state: RunState, run: SquadSkillRun, r: number): Aim {
  const c = SQUAD_SKILL.battery;
  run.salvo = { left: c.shells[r], fired: 0, timer: 0 };
  const at = viewSpots(state, 1, c.range, c.radius)[0] ?? state.player;
  return { x: at.x, y: at.y, radius: c.radius };
}

/** 포탄마다 그때 가장 몰린 곳을 다시 본다. 겨눌 적이 없으면 나타날 때까지 기다리지 않고 남은 포탄을 거둔다 */
function fireSalvo(state: RunState, run: SquadSkillRun, s: NonNullable<SquadSkillRun['salvo']>, r: number, dt: number): void {
  const c = SQUAD_SKILL.battery;
  s.timer -= dt;
  if (s.timer > 0) return;
  s.timer += c.stagger;
  const spots = viewSpots(state, c.spots[r], SQUAD_SKILL.callRange, c.radius);
  if (spots.length > 0) {
    const i = s.fired;
    const spot = spots[i % spots.length];
    const [px, py] = [state.player.x - spot.x, state.player.y - spot.y];
    const lead = Math.min(0.4, c.lead / (Math.hypot(px, py) || 1));
    const base = { x: spot.x + px * lead, y: spot.y + py * lead };
    // 해바라기 씨 배열로 고르게 빗겨 떨어진다
    const [a, d] = [i * 2.399963, c.scatter * Math.sqrt((i % 6) / 5)];
    const at = { x: base.x + Math.cos(a) * d, y: base.y + Math.sin(a) * d };
    run.bombs.push({ ...(open(state, at) ? at : spot), left: c.warn, total: c.warn, radius: c.radius, damage: c.damage, push: c.push, src: 'shell' });
  }
  s.fired += 1;
  s.left -= 1;
  if (s.left <= 0) run.salvo = null;
}

// ─── 드론 떼 ───────────

/** 적이 적은 쪽(분대의 등 뒤)에서 날아와 분대 둘레에 모였다가 하나씩 파고든다 */
function castDrill(state: RunState, run: SquadSkillRun, r: number): Aim {
  const c = SQUAD_SKILL.drill;
  const p = state.player;
  const [front] = crowdAngles(state, p.x, p.y, c.range, 1);
  const back = (front ?? 0) + Math.PI;
  const from = openLength(state, p.x, p.y, back, state.walls ? c.fromIndoor : c.from);
  const n = c.drones[r];
  run.marked = [];
  for (let slot = 0; slot < n; slot++) {
    const row = Math.floor(slot / 6);
    const side = state.walls ? 0 : ((slot % 6) - 2.5) * 26;
    const d = from + row * (state.walls ? 0 : 34);
    run.drones.push({ x: p.x + Math.cos(back) * d - Math.sin(back) * side, y: p.y + Math.sin(back) * d + Math.cos(back) * side, vx: 0, vy: 0, slot, rally: c.rally + slot * c.gap, left: c.lifeSec, target: null });
  }
  return { x: p.x + Math.cos(front ?? 0) * c.ring, y: p.y + Math.sin(front ?? 0) * c.ring, radius: c.ring };
}

/** 드론이 몇 대까지 몰려도 되는가 */
function droneCap(e: Enemy): number {
  const c = SQUAD_SKILL.drill;
  if (isChief(e)) return c.chiefMax;
  return e.variant === 'elite' || e.kind === 'brute' || e.rival || e.role ? c.eliteMax : 1;
}

/** 드론의 표적: 보스급, 정예와 특수 개체, 무리 순서. 이미 몰린 적은 피하고, 무리에서는 서로 흩어진다 */
function pickDroneTarget(state: RunState, run: SquadSkillRun, d: SupportDrone): Enemy | null {
  const c = SQUAD_SKILL.drill;
  const p = state.player;
  let near = inReach(state, p.x, p.y, c.range, []);
  if (near.length === 0) near = inReach(state, d.x, d.y, c.range, []);
  let best: Enemy | null = null;
  let bestScore = -Infinity;
  for (const e of near) {
    if (isWarded(e) || (state.walls && !sees(state, d, e))) continue;
    const cap = droneCap(e);
    if (run.marked.filter((id) => id === e.id).length >= cap) continue;
    let crowd = 0;
    for (const o of run.drones) {
      if (o === d || !o.target?.alive || o.target === e) continue;
      if (distSq(o.target.x, o.target.y, e.x, e.y) < (c.radius[run.rank - 1] * 1.2) ** 2) crowd++;
    }
    const score = (cap === c.chiefMax ? 2000 : cap > 1 ? 1000 : 0) - crowd * 200 - Math.sqrt(distSq(p.x, p.y, e.x, e.y)) * 0.5;
    if (score > bestScore) [best, bestScore] = [e, score];
  }
  return best;
}

function updateDrones(state: RunState, run: SquadSkillRun, r: number, dt: number): void {
  const c = SQUAD_SKILL.drill;
  const p = state.player;
  const n = c.drones[r];
  run.drones = run.drones.filter((d) => {
    const [x0, y0] = [d.x, d.y];
    if (d.rally > 0) {
      d.rally -= dt;
      // 분대 둘레를 천천히 도는 제자리로 모인다. 벽 속이면 분대 쪽으로 당긴다
      const a = (d.slot / n) * TAU + state.time * 1.6;
      const reach = Math.min(c.ring, openLength(state, p.x, p.y, a, c.ring));
      const k = Math.min(1, dt * 5);
      d.x += (p.x + Math.cos(a) * reach - d.x) * k;
      d.y += (p.y + Math.sin(a) * reach - d.y) * k;
    } else {
      d.left -= dt;
      if (!d.target?.alive || d.target.suppressed) {
        d.target = pickDroneTarget(state, run, d) ?? nearestTo(state, d.x, d.y, c.range);
        if (d.target) run.marked.push(d.target.id);
      }
      if (d.target) {
        const [dx, dy] = [d.target.x - d.x, d.target.y - d.y];
        const len = Math.hypot(dx, dy) || 1;
        const go = Math.min(len, c.speed * dt);
        d.x += (dx / len) * go;
        d.y += (dy / len) * go;
        if (len - go <= d.target.radius + 8) {
          explode(state, run, d.x, d.y, c.radius[r], c.damage, c.push, 'drone');
          return false;
        }
      }
      if (d.left <= 0) {
        explode(state, run, d.x, d.y, c.radius[r], c.damage, c.push, 'drone'); // 표적을 못 찾은 드론은 제자리에서 스스로 터진다
        return false;
      }
    }
    d.vx = (d.x - x0) / dt;
    d.vy = (d.y - y0) / dt;
    return true;
  });
}

// ─── 무장 헬기 엄호 ───────────

function castBreach(state: RunState, run: SquadSkillRun, r: number): Aim {
  const c = SQUAD_SKILL.breach;
  const p = state.player;
  const [front] = crowdAngles(state, p.x, p.y, c.reach, 1);
  const angle = front ?? 0;
  const far = heliOrbit(state, angle) + (state.walls ? 0 : 520);
  run.heli = { x: p.x + Math.cos(angle + Math.PI) * far, y: p.y + Math.sin(angle + Math.PI) * far, angle: angle + Math.PI, aim: angle, t: 0, end: c.arrive + c.sec[r], gunLeft: 0, rocketLeft: 0.4 };
  return { x: p.x, y: p.y, radius: c.reach };
}

/** 분대에서 헬기까지의 거리. 실내에서는 작은 드론이 벽 안쪽에서 돈다 */
function heliOrbit(state: RunState, a: number): number {
  const c = SQUAD_SKILL.breach;
  return state.walls ? openLength(state, state.player.x, state.player.y, a, c.orbitIndoor) : c.orbit;
}

function updateHeli(state: RunState, run: SquadSkillRun, h: SupportHeli, r: number, dt: number): void {
  const c = SQUAD_SKILL.breach;
  const p = state.player;
  h.t += dt;
  if (h.t >= h.end + c.leave) {
    run.heli = null;
    return;
  }
  h.angle += c.spin * dt;
  const leaving = h.t > h.end;
  const orbit = heliOrbit(state, h.angle) + (leaving ? 700 * ((h.t - h.end) / c.leave) ** 2 : 0);
  const k = Math.min(1, dt * (h.t < c.arrive ? 3.2 : 6));
  h.x += (p.x + Math.cos(h.angle) * orbit - h.x) * k;
  h.y += (p.y + Math.sin(h.angle) * orbit - h.y) * k;
  if (h.t < c.arrive || leaving) return;
  h.gunLeft -= dt;
  h.rocketLeft -= dt;
  if (h.gunLeft <= 0) {
    // 분대에 가까운 적부터. 기총 줄마다 다른 적을 쏜다
    const near = inReach(state, p.x, p.y, c.reach, []).sort((a, b) => distSq(p.x, p.y, a.x, a.y) - distSq(p.x, p.y, b.x, b.y) || a.id - b.id);
    h.gunLeft = near.length > 0 ? h.gunLeft + c.gap : 0;
    const damage = damageOf(state, c.damage);
    for (let i = 0; i < c.streams[r] && near.length > 0; i++) {
      // 앞쪽 열둘을 차례로 훑어 한 적에게만 몰리지 않는다
      const t = near[(state.tick * 5 + i * 7) % Math.min(12, near.length)];
      if (i === 0) h.aim = Math.atan2(t.y - h.y, t.x - h.x);
      state.events.push({ type: 'squadGun', from: 'heli', x: h.x, y: h.y, tx: t.x, ty: t.y });
      for (const e of inReach(state, t.x, t.y, c.radius, [])) {
        hurt(state, run, e, damage, false);
        if (e.alive) blastPush(state, e, t.x, t.y, c.radius, c.push);
      }
    }
  }
  if (c.rockets[r] > 0 && h.rocketLeft <= 0) {
    const [at] = crowdSpots(state, 1, c.reach, c.rocketRadius);
    h.rocketLeft = at ? c.rocketGap : 0.25;
    for (let i = 0; at && i < c.rockets[r]; i++) {
      const a = i * 2.399963;
      const d = 52 * Math.sqrt(i / c.rockets[r]);
      const spot = { x: at.x + Math.cos(a) * d, y: at.y + Math.sin(a) * d };
      const left = c.rocketFly + i * 0.07;
      run.bombs.push({ ...(open(state, spot) ? spot : at), left, total: left, radius: c.rocketRadius, damage: c.rocketDamage, push: c.push, src: 'rocket' });
    }
  }
}

// ─── 보급 투하 ───────────

function castFrost(state: RunState, run: SquadSkillRun, r: number): Aim {
  const c = SQUAD_SKILL.frost;
  const p = state.player;
  const n = c.crates[r];
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / n) * TAU;
    const d = openLength(state, p.x, p.y, a, c.ring);
    const total = c.fall + i * 0.25;
    run.crates.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, left: total, total, rest: CRATE_REST });
  }
  return { x: run.crates[0].x, y: run.crates[0].y, radius: c.shock };
}

function updateCrates(state: RunState, run: SquadSkillRun, r: number, dt: number): void {
  const c = SQUAD_SKILL.frost;
  let first = run.crates.every((b) => b.left > 0);
  for (const b of run.crates) {
    if (b.left <= 0) {
      b.rest -= dt;
      continue;
    }
    b.left -= dt;
    if (b.left > 0) continue;
    b.left = 0;
    explode(state, run, b.x, b.y, c.shock, c.damage, c.push, 'crate');
    state.events.push({ type: 'squadSupply', x: b.x, y: b.y, first });
    if (first) openSupply(state, run, r);
    first = false;
  }
  run.crates = run.crates.filter((b) => b.rest > 0);
}

/** 전원의 탄창이 바로 차고, 가장 다친 대원부터 한 칸씩 낫는다 */
function openSupply(state: RunState, run: SquadSkillRun, r: number): void {
  const c = SQUAD_SKILL.frost;
  run.supplyLeft = c.sec[r];
  const men = state.squad.filter((s) => s.state === 'active');
  for (const s of men) {
    s.ammo = s.magazine;
    s.reloading = false;
    s.reloadQueued = false;
    s.reloadLeft = 0;
  }
  const worst = men.filter((s) => s.hp < s.maxHp).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.index - b.index);
  for (const s of worst.slice(0, c.heals[r])) healCells(state, s, 1);
}

// ─── 방어 진지 ───────────

function castSapper(state: RunState, run: SquadSkillRun, r: number): Aim {
  const c = SQUAD_SKILL.sapper;
  const p = state.player;
  const around = (n: number, d: number, turn: number): { x: number; y: number; slot: number }[] =>
    Array.from({ length: n }, (_, slot) => {
      const a = ((slot + turn) / n) * TAU - Math.PI / 2;
      return { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, slot };
    }).filter((at) => open(state, at));
  const [front] = crowdAngles(state, p.x, p.y, c.gunReach, 1);
  run.post = {
    x: p.x,
    y: p.y,
    build: c.build,
    left: c.lifeSec,
    bags: around(c.bags[r], c.bagRing, 0.5).map(({ x, y }) => ({ x, y })),
    mines: around(c.mines[r], c.ring, 0),
    guns: Array.from({ length: c.guns[r] }, (_, i) => {
      const a = (front ?? -Math.PI / 2) + (i / c.guns[r]) * TAU;
      const d = openLength(state, p.x, p.y, a, c.gunRing);
      return { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, aim: a, timer: i * 0.04, firing: false };
    }),
  };
  return { x: p.x, y: p.y, radius: c.ring };
}

function updatePost(state: RunState, run: SquadSkillRun, post: SupportPost, dt: number): void {
  const c = SQUAD_SKILL.sapper;
  if (post.build > 0) {
    post.build = Math.max(0, post.build - dt);
    return;
  }
  post.left -= dt;
  if (post.left <= 0) {
    run.post = null;
    return;
  }
  // 지뢰: 밟히면 터진다
  post.mines = post.mines.filter((m) => {
    if (inReach(state, m.x, m.y, c.trigger, scratch).length === 0) return true;
    explode(state, run, m.x, m.y, c.radius, c.damage, c.push, 'mine');
    return false;
  });
  // 모래주머니: 적탄을 막고, 넘어오는 적을 늦춘다
  for (const shot of state.enemyShots) if (shot.alive && post.bags.some((b) => distSq(b.x, b.y, shot.x, shot.y) < (c.bagRadius + shot.radius) ** 2)) shot.alive = false;
  for (const e of inReach(state, post.x, post.y, c.bagRing + c.bagRadius, scratch)) if (distSq(post.x, post.y, e.x, e.y) > (c.bagRing - c.bagRadius) ** 2) applyMgSlow(e, c.slow);
  // 거치대: 저마다 가까운 적을 쏜다
  const damage = damageOf(state, c.gunDamage);
  for (const g of post.guns) {
    g.timer -= dt;
    if (g.timer > 0) continue;
    const t = nearestTo(state, g.x, g.y, c.gunReach);
    g.firing = t !== null;
    g.timer = t ? g.timer + c.gunGap : 0.1;
    if (!t) continue;
    g.aim = Math.atan2(t.y - g.y, t.x - g.x);
    state.events.push({ type: 'squadGun', from: 'post', x: g.x, y: g.y, tx: t.x, ty: t.y });
    for (const e of inReach(state, t.x, t.y, c.gunRadius, [])) hurt(state, run, e, damage, false);
  }
}

// ─── 다른 규칙이 부르는 것 ───────────

/** 대원의 칸이 닳거나 보호막이 깨졌다 (healthCells.ts, squad.ts) */
export function onSkillHurt(state: RunState): void {
  if (state.squadSkill?.id === 'frost') state.squadSkill.hurt = true;
}

/** 보급: 장전 없이 쏘는 중인가 (weapons.ts shoot) */
export function supplyOn(state: RunState): boolean {
  return (state.squadSkill?.supplyLeft ?? 0) > 0;
}

/** 보급: 발사 간격 배율 (weapons.ts) */
export function supplyCooldownMul(state: RunState): number {
  return supplyOn(state) ? SQUAD_SKILL.frost.cooldownMul : 1;
}

/** 보급 3단계: 탄이 더 뚫는 적 수 (weapons.ts fireAt) */
export function supplyPierce(state: RunState): number {
  return supplyOn(state) ? SQUAD_SKILL.frost.pierce[state.squadSkill!.rank - 1] : 0;
}
