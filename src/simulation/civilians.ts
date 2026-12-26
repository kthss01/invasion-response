// 구조 대상 시민 (19 문서 7절, 결정 116) [잠정]: 따라오기, 몸 낮추기, 다치기와 죽음, 탑승.
// 언제 발견되고 성공인지는 objectives.ts 의 updateRescue 가 정한다. 난수를 쓰지 않는다.
// - 분대가 걸어온 길을 한 줄로 따라온다. 분대가 지나온 길이라 벽을 돌아온다. 분대가 멈추면 대원들 사이로 모인다.
// - 적의 접촉, 탄, 폭발에 맞으면 한 칸씩 닳고, 다 닳으면 쓰러져 죽는다. 한동안 맞지 않으면 한 칸 회복한다. 아군의 공격은 적만 보므로 맞지 않는다.
// - 숨어서 기다리는 시민은 다치지 않는다 (번식체의 감염만 예외, infestation.ts).
import { CIVILIANS as CFG } from '../content/civilians';
import { distSq } from '../core/math';
import { isBlinded, isShoved } from './crowdControl';
import { isCrowdFrozen } from './crowdRoles';
import { pushAway } from './healthCells';
import type { Civilian, RescueObjectiveState } from './objectives';
import { isPsiHeld } from './psi';
import { squadSpeed } from './squad';
import { ticksPerSecond, type Enemy, type EnemyShot, type Hazard, type RunState } from './state';

/** 보이는 자세. hit·fall·board 는 poseTime 으로 진행을 잰다 */
export type CivilianPose = 'idle' | 'wave' | 'run' | 'sneak' | 'cower' | 'hit' | 'fall' | 'board';

/** 지나온 길에 점을 찍는 간격과 남기는 수 */
const TRAIL_STEP = 10;
const TRAIL_MAX = 48;
/** 이만큼 한꺼번에 옮겨지면(순간 이동) 길을 새로 시작한다 */
const TRAIL_JUMP = 160;

const near: Enemy[] = [];
const way = { x: 0, y: 0 };

/** 옷과 얼굴 번호. 목표 난수열을 건드리지 않게 시드로 정해진 자리에서 뽑는다 */
function lookAt(x: number, y: number): number {
  let h = Math.imul(Math.round(x) ^ 0x51ed270b, 0x9e3779b1) ^ Math.imul(Math.round(y) + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) & 1023;
}

export function newCivilian(x: number, y: number, hp: number): Civilian {
  return { x, y, hp, maxHp: hp, state: 'waiting', invuln: 0, slot: 0, freeTicks: 0, look: lookAt(x, y), dirX: 0, dirY: 1, pose: 'idle', poseTime: 0, low: 0, calm: 0 };
}

function setPose(c: Civilian, pose: CivilianPose): void {
  if (c.pose === pose) return;
  c.pose = pose;
  c.poseTime = 0;
}

function radio(state: RunState, text: string): void {
  state.radio.log.push({ tick: state.tick, text });
  state.events.push({ type: 'radio', text });
}

/** 닿으면 다치는 적인가 (대원의 접촉 판정과 같은 조건, enemies.ts applyContactDamage) */
function dangerous(e: Enemy): boolean {
  return e.alive && !e.suppressed && e.contactDamage > 0 && !isCrowdFrozen(e) && !isPsiHeld(e) && !isShoved(e) && !isBlinded(e);
}

function enemyWithin(state: RunState, c: Civilian, r: number): boolean {
  state.hash.query(c.x, c.y, r, near);
  return near.some((e) => dangerous(e) && distSq(c.x, c.y, e.x, e.y) < r * r);
}

/** 시민을 잃었다: 쓰러짐과 무전. infected 면 그 자리에 숙주가 생겨 몸이 남지 않는다 */
export function loseCivilian(state: RunState, c: Civilian, infected = false): void {
  c.state = 'dead';
  c.hp = 0;
  if (infected) c.infected = true;
  setPose(c, 'fall');
  const o = state.objective;
  const alive = o.kind === 'rescue' ? o.civilians.filter((x) => x.state !== 'dead').length : 0;
  state.events.push({ type: 'civilianLost', x: c.x, y: c.y, alive });
  radio(state, `${infected ? '시민이 붙잡혀 감염됐다.' : '시민이 쓰러졌다… 숨이 없다.'} 남은 시민 ${alive}명.`);
}

/** 한 번 맞았다. 다쳤으면 true. 기다리거나 이미 탄 사람, 방금 맞은 사람은 다치지 않는다 */
export function hurtCivilian(state: RunState, c: Civilian): boolean {
  if (c.state !== 'following' || c.invuln > 0) return false;
  c.hp -= 1;
  c.calm = 0;
  c.invuln = CFG.invuln;
  pushAway(state, c, 1, CFG.push); // 붙은 적을 밀어내 분대가 구할 틈을 준다
  if (c.hp <= 0) {
    loseCivilian(state, c);
    return true;
  }
  c.pose = 'hit';
  c.poseTime = 0;
  state.events.push({ type: 'civilianHurt', x: c.x, y: c.y, hp: c.hp });
  const o = state.objective;
  if (o.kind === 'rescue' && state.tick >= o.warnTick) {
    o.warnTick = state.tick + Math.round(CFG.warnGap * ticksPerSecond(state.balance));
    radio(state, '시민이 다쳤다! 한 번 더 맞으면 위험하다.');
  }
  return true;
}

function following(state: RunState): Civilian[] {
  const o = state.objective;
  return o.kind === 'rescue' ? o.civilians.filter((c) => c.state === 'following') : [];
}

/** 적 탄이 시민에게 맞았는가 (ranged.ts). 맞으면 탄은 사라진다 */
export function shotHitsCivilian(state: RunState, s: EnemyShot): boolean {
  if (state.objective.kind !== 'rescue') return false;
  for (const c of following(state)) {
    const r = (c.low > 0 ? CFG.lowShotRadius : CFG.shotRadius) + s.radius;
    if (distSq(s.x, s.y, c.x, c.y) < r * r) {
      hurtCivilian(state, c);
      return true;
    }
  }
  return false;
}

/** 적의 폭발이 시민을 덮쳤는가 (chapterThreats.ts 의 예고 구역) */
export function blastCivilians(state: RunState, h: Pick<Hazard, 'x' | 'y' | 'radius' | 'inner' | 'damage'>): void {
  if (h.damage <= 0) return;
  for (const c of following(state)) {
    const d = distSq(c.x, c.y, h.x, h.y);
    if (d <= h.radius * h.radius && d >= h.inner * h.inner) hurtCivilian(state, c);
  }
}

/** 분대가 지나온 길을 적는다. 앞이 최근이다 */
export function recordTrail(state: RunState, obj: RescueObjectiveState): void {
  const { x, y } = state.player;
  const last = obj.trail[0];
  if (last && distSq(last.x, last.y, x, y) > TRAIL_JUMP * TRAIL_JUMP) obj.trail.length = 0;
  if (obj.trail.length === 0 || distSq(obj.trail[0].x, obj.trail[0].y, x, y) >= TRAIL_STEP * TRAIL_STEP) {
    obj.trail.unshift({ x, y });
    if (obj.trail.length > TRAIL_MAX) obj.trail.pop();
  }
  obj.still = state.moveX === 0 && state.moveY === 0 ? obj.still + state.balance.run.fixedDt : 0;
}

/** 지나온 길에서 분대 중심으로부터 back 만큼 뒤의 자리 */
function trailPoint(state: RunState, obj: RescueObjectiveState, back: number): { x: number; y: number } {
  let px = state.player.x;
  let py = state.player.y;
  let left = back;
  for (const t of obj.trail) {
    const d = Math.hypot(t.x - px, t.y - py);
    if (d >= left) return { x: px + ((t.x - px) * left) / d, y: py + ((t.y - py) * left) / d };
    left -= d;
    px = t.x;
    py = t.y;
  }
  return { x: px, y: py };
}

/** 줄의 k 번째 사람이 갈 자리 */
function placeOf(state: RunState, obj: RescueObjectiveState, k: number): { x: number; y: number } {
  if (obj.still < CFG.gatherAfter) return trailPoint(state, obj, CFG.lineFirst + k * CFG.lineGap);
  const a = Math.PI / 4 + (k % 4) * (Math.PI / 2) + (k >= 4 ? Math.PI / 4 : 0);
  const r = k < 4 ? CFG.gatherRadius : CFG.gatherOuter;
  return { x: state.player.x + Math.cos(a) * r, y: state.player.y + Math.sin(a) * r };
}

/** 가려는 자리를 가까운 적의 반대쪽으로 조금 옮긴다 */
function dodged(state: RunState, c: Civilian, t: { x: number; y: number }): { x: number; y: number } {
  if (c.low <= 0) return t;
  state.hash.query(c.x, c.y, CFG.dodgeRadius, near);
  let fx = 0;
  let fy = 0;
  for (const e of near) {
    const dx = c.x - e.x;
    const dy = c.y - e.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-6 || d > CFG.dodgeRadius || !dangerous(e)) continue;
    fx += (dx / d) * (1 - d / CFG.dodgeRadius);
    fy += (dy / d) * (1 - d / CFG.dodgeRadius);
  }
  const f = Math.hypot(fx, fy);
  if (f < 1e-6) return t;
  const k = (CFG.dodge * Math.min(1, f)) / f;
  return { x: t.x + fx * k, y: t.y + fy * k };
}

/** 기다리는 사람: 분대를 보면 손을 흔들고, 적이 가까우면 웅크린다 */
export function idleCivilian(state: RunState, c: Civilian): void {
  const dx = state.player.x - c.x;
  const dy = state.player.y - c.y;
  const d = Math.hypot(dx, dy);
  if (d > 1e-6 && d < CFG.waveRadius) {
    c.dirX = dx / d;
    c.dirY = dy / d;
  }
  if ((state.tick + c.look) % 10 !== 0) return;
  if (enemyWithin(state, c, CFG.hideRadius)) setPose(c, 'cower');
  else setPose(c, d < CFG.waveRadius ? 'wave' : 'idle');
}

/** 따라오는 사람들을 한 틱 옮긴다. ship 에 있는 사람은 램프로 뛴다 */
export function moveFollowers(state: RunState, obj: RescueObjectiveState, boards: (c: Civilian) => boolean): void {
  const dt = state.balance.run.fixedDt;
  const pace = squadSpeed(state);
  const sprint = Math.max(CFG.sprintMin, pace * CFG.sprintMul);
  const line = obj.civilians.filter((c) => c.state === 'following').sort((a, b) => a.slot - b.slot);
  line.forEach((c, k) => {
    // 한동안 맞지 않으면 숨을 고르고 한 칸 회복한다
    if (c.hp < c.maxHp && (c.calm += dt) >= CFG.recover) {
      c.hp += 1;
      c.calm = 0;
    }
    if ((state.tick + c.look) % 6 === 0 && enemyWithin(state, c, CFG.lowRadius)) c.low = CFG.lowHold;
    else c.low = Math.max(0, c.low - dt);
    const toShip = boards(c);
    const t = toShip ? state.dropship! : dodged(state, c, placeOf(state, obj, k));
    let dx = t.x - c.x;
    let dy = t.y - c.y;
    const dist = Math.hypot(dx, dy);
    const behind = toShip || dist > CFG.behind;
    const speed = behind ? sprint : pace * 1.05;
    const move = Math.min(speed * dt, dist);
    if (dist > 1e-6) {
      dx /= dist;
      dy /= dist;
      // 실내 맵에서 벽에 가렸으면 분대로 가는 길을 따라 돌아온다
      const w = state.walls;
      if (w && !w.grid.clearWide(c.x, c.y, t.x, t.y, CFG.radius) && w.squadField.direction(c.x, c.y, way)) {
        dx = way.x;
        dy = way.y;
      }
      c.x += dx * move;
      c.y += dy * move;
    }
    const moving = move > pace * dt * 0.25;
    if (moving) {
      c.dirX = dx;
      c.dirY = dy;
    }
    if (c.pose === 'hit' && c.poseTime < CFG.hitTime) return;
    if (moving) setPose(c, c.low > 0 && !behind ? 'sneak' : 'run');
    else setPose(c, c.low > 0 ? 'cower' : 'idle');
  });
  // 서로 겹치지 않게 밀어낸다
  for (let i = 0; i < line.length; i++) {
    for (let j = i + 1; j < line.length; j++) {
      const a = line[i];
      const b = line[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d >= CFG.apart) continue;
      const push = Math.min(1.5, (CFG.apart - d) / 2);
      const ux = d > 1e-6 ? dx / d : Math.cos(j * 2.4);
      const uy = d > 1e-6 ? dy / d : Math.sin(j * 2.4);
      a.x -= ux * push;
      a.y -= uy * push;
      b.x += ux * push;
      b.y += uy * push;
    }
  }
  if (state.walls) for (const c of line) state.walls.grid.pushOut(c, CFG.radius);
}

/** 적에게 닿은 사람을 다치게 한다 */
export function touchFollowers(state: RunState): void {
  for (const c of following(state)) {
    if (c.invuln > 0) continue;
    state.hash.query(c.x, c.y, CFG.radius, near, state.balance.boss.radius);
    if (near.some((e) => dangerous(e) && distSq(c.x, c.y, e.x, e.y) < (CFG.radius + e.radius) ** 2)) hurtCivilian(state, c);
  }
}
