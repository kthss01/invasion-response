// 분대 고유 스킬 (docs/design/18-identity-overhaul.md 2절). 수치는 content/squadSpecialties.ts SQUAD_SKILL [잠정].
// RunLaunch.squadPlan 이 있고 뱀서 전환이 켜진 런에서만 state.squadSkill 이 생긴다. 없으면 이 파일의 함수는 아무것도 바꾸지 않는다.
// 스킬마다 나가는 때가 다르다. 난수를 쓰지 않는다 (자리와 표적은 적의 배치에서 정한다). 처치는 대원의 기록에 넣지 않는다 (일제 사격만 대원의 탄이다).
import { squadPerks } from '../content/squadLevels';
import { SQUAD_SKILL, findSquadSpecialty, type SquadSkillRank, type SquadSpecialtyId } from '../content/squadSpecialties';
import { SHIFT } from '../content/survivorShift';
import { distSq } from '../core/math';
import { enemyFx, hasteSquad, weaponRange } from './abilities';
import { damageEnemy } from './combat';
import { isWarded, pushWeight, stunEnemy } from './crowdControl';
import { blast, comboOn, crowdAngles, crowdSpots, damageOf, inReach } from './shiftTactics';
import type { Enemy, RunState } from './state';
import { hitsWall, sees } from './walls';
import { extraShot } from './weapons';

/** 공병의 지뢰 고리에 묻힌 지뢰 */
export interface SquadMine {
  x: number;
  y: number;
  /** 0 이 되면 밟는 적에게 터진다(초) */
  arm: number;
  /** 저절로 사라질 때까지(초) */
  left: number;
  /** 고리에서의 자리 (0 = 위쪽부터 시계 방향) */
  slot: number;
  /** 옆 지뢰가 터져 이어 터지기까지 남은 시간(초). -1 이면 기다리지 않는다 */
  fuse: number;
}

/** 고유 스킬 진행 상태 (표시층은 읽기만 한다) */
export interface SquadSkillRun {
  id: SquadSpecialtyId;
  rank: SquadSkillRank;
  /** 다시 나갈 때까지 남은 시간과 전체 시간(초). 남은 시간이 0 이면 조건이 맞기를 기다린다 */
  cooldownLeft: number;
  cooldownMax: number;
  /** 이번 작전에서 나간 횟수 */
  uses: number;
  /** 바닥에 묻힌 지뢰 고리 (공병) */
  mines: SquadMine[];
  /** 진행 중인 일제 사격 (사격 통제): 겨눈 적, of 번 가운데 쏜 횟수, 다음 사격까지 남은 시간(초). 아니면 null */
  volley: { target: Enemy; shot: number; of: number; timer: number } | null;

  // ─── 아래는 규칙 내부용 ───
  /** 전술을 고르는 레벨에 올랐거나(전격) 대원이 다쳤다(빙결). 다음 판정에서 쓴다 */
  pending: boolean;
  /** 조건을 다시 볼 때까지 남은 시간(초) */
  checkLeft: number;
  /** 일제 사격이 이미 겨눈 적의 id (사격 통제) */
  aimed: number[];
}

export type SquadSkillEvent =
  /** 고유 스킬이 나갔다. (x, y) = 분대 중심, (tx, ty) = 향한 곳(탄막의 끝, 돌파구의 끝, 일제 사격의 표적. 그 밖은 분대 중심), radius = 닿는 반경(없으면 0) */
  | { type: 'squadSkill'; id: SquadSpecialtyId; rank: SquadSkillRank; x: number; y: number; tx: number; ty: number; radius: number }
  /** 돌파구의 쐐기 충격 하나: (x, y)에서 (dirX, dirY) 쪽으로 length 만큼, 폭 width */
  | { type: 'squadWave'; x: number; y: number; dirX: number; dirY: number; length: number; width: number }
  /** 방전 폭풍의 번개 한 줄기 (points = x, y 를 차례로) */
  | { type: 'squadArc'; points: number[] }
  /** 일제 사격 한 번: of 번 가운데 shot 번째(1부터) */
  | { type: 'squadVolley'; tx: number; ty: number; shot: number; of: number };

/** 벽을 따라 갈 수 있는 거리를 재는 걸음 */
const STEP = 12;

const scratch: Enemy[] = [];

export function createSquadSkill(state: RunState): SquadSkillRun | null {
  const plan = state.launch.squadPlan;
  const def = plan && state.shift?.levels ? findSquadSpecialty(plan.specialty) : undefined;
  if (!plan || !def) return null;
  const perks = squadPerks(plan.level);
  const cfg = SQUAD_SKILL[def.id];
  return {
    id: def.id,
    rank: perks.skillRank,
    cooldownLeft: 'firstSec' in cfg ? cfg.firstSec : 0,
    cooldownMax: def.skill.cooldownSec * perks.cooldownMul,
    uses: 0,
    mines: [],
    volley: null,
    pending: false,
    checkLeft: 0,
    aimed: [],
  };
}

/** 매 틱 한 번 (능력 뒤, 무기 앞) */
export function updateSquadSkill(state: RunState, dt: number): void {
  const run = state.squadSkill;
  if (!run || dt <= 0 || state.phase !== 'playing') return;
  const r = run.rank - 1;
  run.cooldownLeft = Math.max(0, run.cooldownLeft - dt);
  run.checkLeft = Math.max(0, run.checkLeft - dt);
  if (run.id === 'battery') lightFires(state, r, dt);
  if (run.mines.length > 0) updateMines(state, run, r, dt);
  if (run.volley) {
    updateVolley(state, run, run.volley, dt);
    return; // 쏘던 사격을 마친 뒤에 다음 표적을 본다. 새 보스급이 나와도 남은 횟수를 버리지 않는다
  }
  if (run.id === 'frost' && run.cooldownLeft > 0) run.pending = false; // 쿨다운 중에 다친 일은 잊는다: 위험한 순간에만 나간다
  const watch = run.id === 'drill' && run.uses > 0; // 첫 발동 뒤로는 쿨다운 중에도 새 보스를 찾는다 (castDrill)
  if ((run.cooldownLeft > 0 && !watch) || run.checkLeft > 0 || !state.squad.some((s) => s.state === 'active')) return;
  run.checkLeft = SQUAD_SKILL.checkSec;
  CAST[run.id](state, run, r);
}

/** 단계는 배열 자리(0~2)로 넘긴다. 조건이 맞지 않으면 아무것도 하지 않는다 */
const CAST: Record<SquadSpecialtyId, (state: RunState, run: SquadSkillRun, r: number) => void> = { battery: castBattery, breach: castBreach, storm: castStorm, sapper: castSapper, frost: castFrost, drill: castDrill };

/** 스킬이 나갔다: 횟수를 세고 쿨다운을 다시 건다 */
function begin(state: RunState, run: SquadSkillRun, tx: number, ty: number, radius: number): void {
  run.uses += 1;
  run.pending = false;
  run.cooldownLeft = run.cooldownMax;
  state.events.push({ type: 'squadSkill', id: run.id, rank: run.rank, x: state.player.x, y: state.player.y, tx, ty, radius });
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

// ─── 이동 탄막 (포병 연락) ───────────

/** 적이 가장 몰린 쪽으로 포탄이 분대 앞에서부터 걸어 나간다. 2단계부터는 왼발 오른발처럼 양옆을 번갈아 밟는다. 적이 적어도 보스가 가까우면 보스 쪽으로 나간다 */
function castBattery(state: RunState, run: SquadSkillRun, r: number): void {
  const c = SQUAD_SKILL.battery;
  const p = state.player;
  const near = inReach(state, p.x, p.y, c.range, []);
  const at = near.length >= c.count ? crowdSpots(state, 1, c.range, c.radius)[0] : near.find(isChief);
  if (!at) return;
  const a = Math.atan2(at.y - p.y, at.x - p.x);
  const dirX = Math.cos(a);
  const dirY = Math.sin(a);
  const open = openLength(state, p.x, p.y, a, c.to);
  begin(state, run, p.x + dirX * open, p.y + dirY * open, c.radius);
  for (let i = 0; i < c.shells[r]; i++) {
    const d = i === 0 ? Math.min(c.from, open) : c.from + ((c.to - c.from) * i) / (c.shells[r] - 1);
    const side = i === 0 ? 0 : c.stride[r] * (i % 2 === 0 ? 1 : -1);
    const spot = { x: p.x + dirX * d - dirY * side, y: p.y + dirY * d + dirX * side };
    if (i > 0 && (hitsWall(state, spot.x, spot.y) || !sees(state, p, spot))) continue; // 벽 너머로는 떨어지지 않는다
    const left = c.delay + i * c.stagger;
    state.shift!.field.shells.push({ ...spot, left, total: left, radius: c.radius, damage: c.damage, src: 'squadShell' });
  }
}

/** 3단계: 포탄이 떨어지는 틱에 그 자리에 불을 남긴다 (포탄은 같은 틱 뒤쪽의 shiftTactics.ts updateShells 가 터뜨린다) */
function lightFires(state: RunState, r: number, dt: number): void {
  const c = SQUAD_SKILL.battery;
  if (c.fireSec[r] <= 0) return;
  const { tickSec } = state.balance.abilityFx.firestorm;
  for (const s of state.shift!.field.shells) {
    if (s.src !== 'squadShell' || s.left - dt > 0) continue;
    state.squadFx.fires.push({ x: s.x, y: s.y, radius: c.radius, left: c.fireSec[r], tickLeft: tickSec, damage: damageOf(state, c.fireDps * tickSec), owner: -1, explosive: false });
  }
}

// ─── 돌파구 (충격 돌파) ───────────

/** 둘러싸이면 가는 쪽의 무리를 갈라 길을 내고 분대가 잠깐 빨라진다. 서 있거나 앞이 벽이면 적이 가장 많은 쪽을 가른다. 3단계면 등 뒤도 가른다 */
function castBreach(state: RunState, run: SquadSkillRun, r: number): void {
  const c = SQUAD_SKILL.breach;
  const p = state.player;
  if (inReach(state, p.x, p.y, c.range, scratch).length < c.count) return;
  const moving = state.moveX !== 0 || state.moveY !== 0;
  let a = Math.atan2(state.moveY, state.moveX);
  if (!moving || openLength(state, p.x, p.y, a, c.range) < c.range) [a] = crowdAngles(state, p.x, p.y, c.length, 1);
  const length = openLength(state, p.x, p.y, a, c.length);
  begin(state, run, p.x + Math.cos(a) * length, p.y + Math.sin(a) * length, 0);
  for (let i = 0; i < c.waves[r]; i++) wedge(state, a + i * Math.PI, r);
  hasteSquad(state, c.hasteSec, c.hasteMul);
}

/** 쐐기 하나: 길이와 폭 안의 적이 가운데 선에서 양옆으로 밀려난다 */
function wedge(state: RunState, a: number, r: number): void {
  const c = SQUAD_SKILL.breach;
  const p = state.player;
  const dirX = Math.cos(a);
  const dirY = Math.sin(a);
  const length = openLength(state, p.x, p.y, a, c.length);
  const width = c.width[r];
  state.events.push({ type: 'squadWave', x: p.x, y: p.y, dirX, dirY, length, width });
  const damage = damageOf(state, c.damage);
  for (const e of inReach(state, p.x, p.y, length, [])) {
    const along = (e.x - p.x) * dirX + (e.y - p.y) * dirY;
    const side = (e.y - p.y) * dirX - (e.x - p.x) * dirY;
    if (along < 0 || Math.abs(side) >= width / 2 + e.radius) continue;
    damageEnemy(state, e, damage);
    if (!e.alive) continue;
    const push = c.push * pushWeight(state, e) * (side > 0 || (side === 0 && e.id % 2 === 0) ? 1 : -1);
    if (push !== 0) {
      const fx = enemyFx(e);
      fx.pushX = -dirY * push;
      fx.pushY = dirX * push;
      fx.pushLeft = state.balance.items.pushSec;
    }
    stunEnemy(state, e, c.stunSec[r]);
  }
}

// ─── 방전 폭풍 (전격) ───────────

/** 활동 중인 대원마다 번개 한 줄기가 뻗어, 차례로 한 번씩 가까운 다음 적에게 옮겨 붙는다. 한 적은 한 번만 맞는다. 닿을 적이 없으면 나타날 때까지 기다린다.
 * 전술을 고를 때만 나가 짧은 대기 시간이 뜻이 없으므로, 정예 분대(누적 레벨 10)는 그 몫만큼 더 번진다 */
function castStorm(state: RunState, run: SquadSkillRun, r: number): void {
  if (!run.pending) return;
  const c = SQUAD_SKILL.storm;
  const targets = Math.round(c.targets[r] / squadPerks(state.launch.squadPlan!.level).cooldownMul);
  const bolts = state.squad.filter((s) => s.state === 'active').map((s) => ({ x: s.x, y: s.y, reach: c.first, points: [s.x, s.y] }));
  const hit = new Set<Enemy>();
  for (let live = bolts; live.length > 0 && hit.size < targets; ) {
    live = live.filter((b) => {
      const e = hit.size < targets ? nearest(state, b.x, b.y, b.reach, hit) : null;
      if (!e) return false;
      hit.add(e);
      b.points.push(e.x, e.y);
      Object.assign(b, { x: e.x, y: e.y, reach: c.hop });
      return true;
    });
  }
  if (hit.size === 0) return;
  begin(state, run, state.player.x, state.player.y, c.first);
  for (const b of bolts) if (b.points.length > 2) state.events.push({ type: 'squadArc', points: b.points });
  const damage = damageOf(state, c.damage);
  for (const e of hit) {
    damageEnemy(state, e, damage);
    stunEnemy(state, e, c.stunSec[r]);
  }
}

/** (x, y)에서 r 안의 가장 가까운 적. skip 에 든 적은 뺀다 */
function nearest(state: RunState, x: number, y: number, r: number, skip: ReadonlySet<Enemy>): Enemy | null {
  let best: Enemy | null = null;
  let bestSq = Infinity;
  for (const e of inReach(state, x, y, r, scratch)) {
    const d = distSq(x, y, e.x, e.y);
    if (d >= bestSq || skip.has(e)) continue;
    best = e;
    bestSq = d;
  }
  return best;
}

// ─── 지뢰 고리 (공병) ───────────

/** 분대 둘레에 지뢰를 고르게 묻는다. 벽에 가린 자리는 건너뛴다. 앞서 묻은 지뢰는 치운다 */
function castSapper(state: RunState, run: SquadSkillRun, r: number): void {
  const c = SQUAD_SKILL.sapper;
  const p = state.player;
  if (inReach(state, p.x, p.y, c.range, scratch).length < c.count) return;
  const mines: SquadMine[] = [];
  for (let slot = 0; slot < c.mines[r]; slot++) {
    const a = (slot / c.mines[r]) * Math.PI * 2 - Math.PI / 2;
    const at = { x: p.x + Math.cos(a) * c.ring, y: p.y + Math.sin(a) * c.ring };
    if (!hitsWall(state, at.x, at.y) && sees(state, p, at)) mines.push({ ...at, arm: c.arm, left: c.lifeSec, slot, fuse: -1 });
  }
  if (mines.length === 0) return;
  run.mines = mines;
  begin(state, run, p.x, p.y, c.ring);
}

/** 켜진 지뢰는 밟히면 터진다. 3단계면 터진 지뢰의 양옆이 차례로 이어 터진다 */
function updateMines(state: RunState, run: SquadSkillRun, r: number, dt: number): void {
  const c = SQUAD_SKILL.sapper;
  const { field } = state.shift!;
  const blown: number[] = [];
  for (const m of run.mines) {
    m.left -= dt;
    if (m.left <= 0) continue;
    if (m.arm > 0) {
      m.arm = Math.max(0, m.arm - dt);
      continue;
    }
    if (m.fuse >= 0 ? (m.fuse -= dt) > 0 : inReach(state, m.x, m.y, c.trigger, scratch).length === 0) continue;
    m.left = 0; // 터졌다. 아래에서 거둔다
    blown.push(m.slot);
    field.sureBlast = comboOn(state.shift!, 'minefield'); // 연쇄 지뢰밭 조합은 이 지뢰에도 걸린다
    blast(state, m.x, m.y, c.radius[r], damageOf(state, c.damage), 'squadMine');
    field.sureBlast = false;
  }
  if (c.chain[r]) {
    const last = c.mines[r] - 1;
    for (const m of run.mines) if (m.fuse < 0 && blown.some((s) => Math.abs(s - m.slot) === 1 || Math.abs(s - m.slot) === last)) m.fuse = c.chainSec;
  }
  run.mines = run.mines.filter((m) => m.left > 0);
}

// ─── 긴급 냉각 (빙결 봉쇄) ───────────

/** 대원이 다친 순간 둘레의 적을 얼린다. 언 적은 멈추고, 닿아도 해치지 않고, 피해를 더 받는다. 보스와 고정된 개체는 멈추지 않고 피해만 더 받는다 */
function castFrost(state: RunState, run: SquadSkillRun, r: number): void {
  if (!run.pending) return;
  run.pending = false;
  const c = SQUAD_SKILL.frost;
  const p = state.player;
  const near = inReach(state, p.x, p.y, c.radius[r], []);
  if (near.length === 0) return; // 멀리서 맞았다: 얼릴 적이 없으면 아낀다
  begin(state, run, p.x, p.y, c.radius[r]);
  for (const e of near) {
    enemyFx(e).frostLeft = c.sec[r];
    stunEnemy(state, e, c.sec[r], true);
  }
}

// ─── 일제 사격 (사격 통제) ───────────

/** 표적의 급: 2 = 보스·지휘 개체·포획 대상, 1 = 정예와 몸이 단단한 특수 개체, 0 = 그 밖 */
function threatOf(e: Enemy): 0 | 1 | 2 {
  if (isChief(e)) return 2;
  return e.variant === 'elite' || e.rival || e.role === 'controller' || e.role === 'trooper' || e.role === 'breaker' ? 1 : 0;
}

/** 쏠 수 있는 대원의 총 가운데 가장 먼 사거리. 쏠 대원이 없으면 0 */
function gunReach(state: RunState): number {
  let reach = 0;
  for (const s of state.squad) if (s.state === 'active' && s.carrying < 0) reach = Math.max(reach, weaponRange(state, s));
  return reach;
}

/**
 * 보스급은 처음 보이는 순간 쿨다운을 기다리지 않고 겨누고, 사거리 안에 있는 동안은 늘 먼저 겨눈다.
 * 그다음은 새로 나타난 정예와 특수 개체, 없으면 적이 많을 때 가장 단단한 적이다
 */
function castDrill(state: RunState, run: SquadSkillRun, r: number): void {
  const c = SQUAD_SKILL.drill;
  const reach = gunReach(state);
  if (reach === 0) return;
  const near = inReach(state, state.player.x, state.player.y, reach, []);
  let target: Enemy | null = null;
  let best = -1;
  for (const e of near) {
    if (isWarded(e)) continue; // 흰빛 막에는 사격이 듣지 않는다. 막이 걷히면 겨눈다
    const fresh = !run.aimed.includes(e.id);
    const threat = threatOf(e);
    if (run.cooldownLeft > 0 && !(threat === 2 && fresh)) continue;
    const rank = threat === 1 && !fresh ? 0 : threat;
    if (rank === 0 && near.length < c.count) continue;
    if (rank < best || (rank === best && target && (e.maxHp < target.maxHp || (e.maxHp === target.maxHp && e.id > target.id)))) continue;
    target = e;
    best = rank;
  }
  if (!target) return;
  run.aimed.push(target.id);
  run.volley = { target, shot: 0, of: c.volleys[r], timer: c.gap };
  begin(state, run, target.x, target.y, 0);
}

/** 활동 중인 대원 모두가 한 표적에 맞춰 쏜다. 표적이 쓰러지면 그 자리에서 가까운 다음 적으로 옮겨 남은 횟수를 마저 쏜다. 쏠 대원이나 적이 없으면 그친다 */
function updateVolley(state: RunState, run: SquadSkillRun, v: NonNullable<SquadSkillRun['volley']>, dt: number): void {
  const c = SQUAD_SKILL.drill;
  if (v.target.alive && isWarded(v.target)) return; // 도중에 막을 두르면 걷힐 때까지 기다린다
  v.timer -= dt;
  if (v.timer > 0) return;
  const reach = gunReach(state);
  let target: Enemy | null = reach > 0 && v.target.alive && !v.target.suppressed ? v.target : null;
  if (!target && reach > 0) {
    let bestSq = Infinity;
    for (const e of inReach(state, state.player.x, state.player.y, reach, scratch)) {
      const d = distSq(v.target.x, v.target.y, e.x, e.y);
      if (d < bestSq && !isWarded(e)) [target, bestSq] = [e, d];
    }
  }
  if (!target) {
    run.volley = null;
    return;
  }
  v.target = target;
  for (const s of state.squad) extraShot(state, s, target, { damageMul: c.damageMul, spreadMul: c.spreadMul, pierce: c.pierce, reach: true });
  v.shot += 1;
  v.timer += c.gap;
  state.events.push({ type: 'squadVolley', tx: v.target.x, ty: v.target.y, shot: v.shot, of: v.of });
  if (v.shot >= v.of) run.volley = null;
}

// ─── 다른 규칙이 부르는 것 ───────────

/** 분대 레벨이 올랐다 (shift.ts). 전술을 고르는 레벨이면 고른 직후 방전 폭풍이 나간다. 쿨다운 중이면 끝날 때까지 하나만 기억한다 */
export function onSkillLevelUp(state: RunState): void {
  if (state.squadSkill?.id === 'storm' && state.shift!.level % SHIFT.level.tacticEvery === 0) call(state.squadSkill);
}

/** 대원의 칸이 닳거나 보호막이 깨졌다 (healthCells.ts, squad.ts) */
export function onSkillHurt(state: RunState): void {
  if (state.squadSkill?.id === 'frost') call(state.squadSkill);
}

/** 다음 틱에 바로 판정하게 한다 */
function call(run: SquadSkillRun): void {
  run.pending = true;
  run.checkLeft = 0;
}

/** 긴급 냉각에 언 적이 받는 피해 배율 (abilities.ts enemyDamageTakenMul) */
export function skillDamageMul(e: Enemy): number {
  return (e.fx?.frostLeft ?? 0) > 0 ? SQUAD_SKILL.frost.damageTaken : 1;
}
