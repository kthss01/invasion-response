// 적 생성(시간표 + 예산 + 활성 상한), 추적 이동, 겹침 해소, 접촉 피해.
import { enemySpeedMul } from './abilities';
import type { EnemyKind, RangedKind, SpawnKind, SpawnSegment } from '../content/balance';
import { distSq } from '../core/math';
import { breachPoint, defendSpawnMul } from './defend';
import { bystanderTarget } from './bystanders';
import { vehicleTarget } from './escort';
import { rivalActive, rivalCrowdMul, rivalSpawnPoint } from './rival/beacon';
import { crowdSpeedMul, crowdSteerAngle, giveCrowdRoles, isCrowdFrozen, onCrowdSpawned, updateCrowdRoles } from './crowdRoles';
import { allyTarget } from './garrison';
import { infectorTarget, isGrabbing, updateInfestation } from './infestation';
import { updateControllers } from './controllers';
import { assaultSpeedMul, updateTroopers } from './troopers';
import { breakerTarget, isBreaching, updateBreakers } from './breakers';
import { glidesOnGround, isAirborne, updateGliders } from './gliders';
import { updateRepairDrones } from './machineSupport';
import { targetSoldier } from './genes';
import { hordeCopies, weakenCrowd } from './horde';
import { isPsiHeld } from './psi';
import { hordeEliteMul, softenTouch, weakenHorde } from './shiftHorde';
import { damageSoldier } from './squad';
import { mechTaunt } from './mech';
import type { Enemy, RunState } from './state';
import { pathDirection, pathGoalOf, pickSpawn, sees, settle, tooFar } from './walls';
import { isHeavyContact } from './healthCells';

const scratch: Enemy[] = [];

export function currentSegment(state: RunState): SpawnSegment | null {
  const schedule = state.balance.spawn.schedule;
  for (const seg of schedule) {
    if (state.time >= seg.from && state.time < seg.to) return seg;
  }
  return null;
}

/** 물결 구간의 중심 방향: 시드와 구간 시작 시각의 해시. 난수를 굴리지 않아 다른 구간의 난수열이 그대로다 */
export function waveAngle(state: RunState, seg: SpawnSegment): number {
  let h = (state.seed ^ Math.imul(Math.round(seg.from) + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = (h ^ (h >>> 13)) >>> 0;
  return (h / 4294967296) * Math.PI * 2;
}

/** 분대 중심으로부터 화면 밖 거리의 무작위 위치. 물결 구간(arc)이면 정해진 부채꼴 안에서 고른다. 실내 맵이면 정해진 생성 지점에서 나온다 */
export function spawnPoint(state: RunState, seg?: SpawnSegment): { x: number; y: number } {
  const breach = breachPoint(state); // 기지 방어전은 정해진 침입 지점에서 나온다
  if (breach) return breach;
  if (state.walls) return pickSpawn(state, state.walls);
  const w = state.balance.world;
  const sp = state.balance.spawn;
  let angle: number;
  if (seg?.arc) {
    angle = waveAngle(state, seg) + state.rng.range(-seg.arc / 2, seg.arc / 2);
    // 앞쪽 생성 (위협도 압박): 확률이 0 이면 난수를 더 굴리지 않는다 (기존 작전 결정성 유지)
  } else if (sp.forwardBias > 0 && (state.moveX !== 0 || state.moveY !== 0) && state.rng.next() < sp.forwardBias) {
    angle = Math.atan2(state.moveY, state.moveX) + state.rng.range(-sp.forwardCone, sp.forwardCone);
  } else {
    angle = state.rng.range(0, Math.PI * 2);
  }
  const dist = state.rng.range(w.spawnDistanceMin, w.spawnDistanceMax);
  return {
    x: state.player.x + Math.cos(angle) * dist,
    y: state.player.y + Math.sin(angle) * dist,
  };
}

export function createEnemy(state: RunState, kind: EnemyKind, x: number, y: number): Enemy {
  const s = state.balance.enemies[kind];
  const enemy: Enemy = {
    id: state.nextId++,
    kind,
    x,
    y,
    radius: s.radius,
    hp: s.hp,
    maxHp: s.hp,
    speed: s.speed,
    contactDamage: s.contactDamage,
    xp: s.xp,
    alive: true,
    hitFlash: 0,
    orbitReady: 0,
    brain: null,
    ranged: null,
    elite: null,
    captureHp: 0,
    suppressed: false,
  };
  state.enemies.push(enemy);
  return enemy;
}

function isRangedKind(state: RunState, kind: SpawnKind): kind is RangedKind {
  return kind in state.balance.ranged;
}

/** 원거리 사격 개체 생성. 외형은 baseKind 를 빌리고 수치·행동은 ranged 표를 따른다. */
export function createRangedEnemy(state: RunState, kind: RangedKind, x: number, y: number): Enemy {
  const r = state.balance.ranged[kind];
  const e = createEnemy(state, r.baseKind, x, y);
  e.hp = e.maxHp = r.hp;
  e.speed = r.speed;
  e.contactDamage = r.contactDamage;
  e.xp = r.xp;
  e.radius = r.radius;
  // 첫 조준 시점을 id 로 엇갈리게 해 동시에 쏘지 않게 한다(난수를 쓰지 않음).
  e.ranged = { kind, mode: 'move', timer: -((e.id % 5) * 0.35), dirX: 1, dirY: 0 };
  return e;
}

/** 생성 표의 ID(일반·원거리)로 적을 만든다. */
export function createSpawn(state: RunState, kind: SpawnKind, x: number, y: number): Enemy {
  return isRangedKind(state, kind) ? createRangedEnemy(state, kind, x, y) : createEnemy(state, kind, x, y);
}

export function countNormalAlive(state: RunState): number {
  let n = 0;
  for (const e of state.enemies) if (e.alive && e.kind !== 'boss') n++;
  return n;
}

/** 생성 예산을 누적하고, 상한에 도달하면 생성을 건너뛴다(누적 폭발 방지). */
export function updateSpawning(state: RunState, dt: number): void {
  if (state.sandbox?.spawnPaused) return; // 테스트 모드 적 생성 정지 (결정 40)
  const seg = currentSegment(state);
  if (!seg) return;
  state.spawnBudget += seg.rate * dt * rivalCrowdMul(state) * defendSpawnMul(state);
  if (state.spawnBudget < 1) return;
  let alive = countNormalAlive(state);
  const max = state.balance.spawn.maxActive;
  while (state.spawnBudget >= 1) {
    state.spawnBudget -= 1;
    if (alive >= max) {
      state.stats.spawnSkipped += 1;
      continue;
    }
    let kind = state.rng.weighted<SpawnKind>(seg.weights);
    if (rivalActive(state) && isRangedKind(state, kind)) kind = 'chaser'; // 응답회 작전의 외계 무리는 기본 군중만 (계획 12 의 3.2)
    const from = state.enemies.length;
    const pt = rivalSpawnPoint(state) ?? spawnPoint(state, seg); // 유인 신호기가 있으면 그쪽에서
    const e = createSpawn(state, kind, pt.x, pt.y);
    // 정예 변형: 확률이 0 이면 난수를 굴리지 않는다 (기존 작전의 결정성 유지)
    const chance = state.balance.spawn.eliteChance * hordeEliteMul(state, e);
    if (chance > 0 && state.rng.next() < chance) makeElite(state, e);
    alive++;
    alive += onCrowdSpawned(state, e, max - alive); // 무리장과 무리원 (03 3.6.4)
    if (state.shift) weakenHorde(state, from); // 뱀서 전환: 무리 체력을 낮춘다
    weakenCrowd(state, e);
    // 많은 적 (결정 82): 무리 적은 하나 뽑힐 때 여러 기가 나온다. 정예·무리장은 첫 기만 될 수 있다
    for (let n = hordeCopies(state, kind); n > 1; n--) {
      if (alive >= max) {
        state.stats.spawnSkipped += 1;
        continue;
      }
      const at = spawnPoint(state, seg);
      const h = createSpawn(state, kind, at.x, at.y);
      giveCrowdRoles(h);
      weakenCrowd(state, h);
      alive++;
    }
  }
}

/** 정예 변형 (적 설계 2.8): HP·접촉 피해·크기 배율. 원거리 탄 피해는 ranged.ts 가 variant 로 곱한다 */
export function makeElite(state: RunState, e: Enemy): void {
  const v = state.balance.eliteVariant;
  e.variant = 'elite';
  e.hp = e.maxHp = Math.round(e.maxHp * v.hpMul);
  e.contactDamage = Math.round(e.contactDamage * v.damageMul);
  e.radius = e.radius * v.radiusMul;
}

/** 지휘 개체 등장 (balance.spawn.commanderTimes). 일반 생성 상한과 별개 */
export function updateCommanders(state: RunState): void {
  const times = state.balance.spawn.commanderTimes;
  const dt = state.balance.run.fixedDt;
  while (state.commandersSpawned < times.length && state.tick * dt >= times[state.commandersSpawned]) {
    state.commandersSpawned += 1;
    const c = state.balance.commander;
    const pt = spawnPoint(state);
    const e = createEnemy(state, c.baseKind, pt.x, pt.y);
    e.hp = e.maxHp = c.hp;
    e.speed = c.speed;
    e.contactDamage = c.contactDamage;
    e.radius = c.radius;
    e.commander = true;
    e.elite = { shield: c.shield.max, shieldMax: c.shield.max, regenDelay: c.shield.regenDelay, regenRate: c.shield.regenRate, sinceHit: 0 };
    state.events.push({ type: 'eliteSpawned', x: e.x, y: e.y });
  }
}

/** 적이 노리는 지점: 가장 가까운 활동 중 대원, 없으면 분대 중심 */
export function enemyTarget(state: RunState, e: { x: number; y: number; goal?: string; id?: number }): { x: number; y: number } {
  const g = e.goal === undefined ? undefined : state.walls?.goals.get(e.goal); // 지킬 장치로 가는 적
  if (g) return g;
  const near = targetSoldier(state, e.x, e.y); // 보호색 피부로 숨은 대원은 멀리 본다 (genes.ts)
  const s = mechTaunt(state, e, near) ?? near; // 기갑병이 가까이 있으면 먼저 노린다
  const a = s === near ? allyTarget(state, e, s ? distSq(e.x, e.y, s.x, s.y) : Infinity) : null; // 더 가까이 보이는 아군 방어조
  if (a) return a;
  const v = vehicleTarget(state, e.x, e.y, s ? distSq(e.x, e.y, s.x, s.y) : Infinity); // 호송 차량이 더 가까우면 차량
  return v ?? s ?? state.player;
}

/** 일반 적 추적 이동(가장 가까운 활동 중 대원). 보스는 boss.ts 에서 이동한다. 재배치 거리는 분대 중심 기준 */
export function moveEnemies(state: RunState, dt: number): void {
  const far = state.balance.world.despawnDistance;
  const farSq = far * far;
  updateCrowdRoles(state, dt); // 굳음·무리장 곁 가속 (03 3.6.4)
  updateInfestation(state, dt); // 번식체의 시민 감염·숙주 부화 (03 3.6.4 D)
  updateRepairDrones(state, dt); // 보수 드론 수리·자폭 (03 3.6.4 E, 드론은 여기서 움직인다)
  updateGliders(state, dt); // 강하체 보충·강하 (03 3.6.4, 상승·비행·멈춤 동안은 여기서 움직인다)
  updateControllers(state, dt); // 통제체 보충·정신 교란 (03 3.6.4)
  updateTroopers(state, dt); // 강습체 투척·포효 (03 3.6.4)
  updateBreakers(state, dt); // 돌파체 표적 고정·돌진 (03 5.3, 예고·돌진 동안은 여기서 움직인다)
  for (const e of state.enemies) {
    if (!e.alive) continue;
    if (e.hitFlash > 0) e.hitFlash -= dt;
    if (e.orbitReady > 0) e.orbitReady -= dt;
    if (e.kind === 'boss' || e.suppressed || e.fixed || e.rival || e.drone) continue; // 응답회는 rival/cell.ts, 보수 드론은 machineSupport.ts 가 움직인다. 제압된 포획 대상·구조물은 제자리에 남는다(재배치도 하지 않음)
    if (isCrowdFrozen(e) || !glidesOnGround(e) || isGrabbing(e) || isBreaching(e) || isPsiHeld(e)) continue; // 무리장을 잃고 굳은 무리원, 강하 중인 강하체, 시민을 붙잡은 번식체
    // 너무 멀어진 일반 적은 분대 주변 생성 위치로 옮겨 압력을 유지한다.
    if (state.objective.kind !== 'defend' && tooFar(state, e, farSq)) {
      const pt = spawnPoint(state);
      e.x = pt.x;
      e.y = pt.y;
      continue;
    }
    const t = pathGoalOf(state, e) ?? bystanderTarget(state, e) ?? (e.role === 'infector' ? infectorTarget(state, e) : e.breach ? breakerTarget(state, e) : enemyTarget(state, e)); // 번식체는 시민을, 돌파체는 고정한 대원을 먼저 노린다
    const dx = t.x - e.x;
    const dy = t.y - e.y;
    const d = Math.hypot(dx, dy);
    // 원거리 개체: 조준 중에는 정지, 유지 거리 안으로는 접근하지 않는다.
    let limit = d;
    if (e.ranged) {
      if (e.ranged.mode === 'aim') continue;
      limit = d - state.balance.ranged[e.ranged.kind].holdDistance;
      if (limit <= 0) {
        if (sees(state, e, t)) continue;
        limit = d; // 벽에 가려 쏠 수 없으면 계속 다가간다
      }
    }
    if (d > 1e-6) {
      const step = Math.min(e.speed * enemySpeedMul(state, e) * crowdSpeedMul(state, e) * assaultSpeedMul(state, e) * dt, limit); // 제압 사격 감속·무리장 곁 가속
      const way = pathDirection(state, e, t); // 실내 맵에서 가려 있으면 길을 따라간다
      const turn = way ? 0 : crowdSteerAngle(state, e, d); // 측면 우회는 곧장 보일 때만
      if (way) {
        e.x += way.x * step;
        e.y += way.y * step;
      } else if (turn === 0) {
        e.x += (dx / d) * step;
        e.y += (dy / d) * step;
      } else {
        const c = Math.cos(turn);
        const sn = Math.sin(turn);
        e.x += ((dx * c - dy * sn) / d) * step;
        e.y += ((dx * sn + dy * c) / d) * step;
      }
      if (e.flankSide) e.moveAngle = way ? Math.atan2(way.y, way.x) : Math.atan2(dy, dx) + turn; // 몸 방향 (표시용)
      settle(state, e, dt);
    }
  }
}

/** 공간 해시를 현재 위치로 재구성한다. */
export function rebuildHash(state: RunState): void {
  state.hash.clear();
  for (const e of state.enemies) if (e.alive && !isAirborne(e)) state.hash.insert(e); // 공중 강하체는 맞지도, 밀리지도, 닿지도 않는다
}

/** 적끼리 겹침을 가볍게 밀어낸다. 보스는 밀리지 않는다. */
export function separateEnemies(state: RunState): void {
  const strength = state.balance.world.separationStrength;
  const maxR = state.balance.boss.radius;
  for (const a of state.enemies) {
    if (!a.alive) continue;
    state.hash.query(a.x, a.y, a.radius, scratch, maxR);
    for (const b of scratch) {
      if (b.id <= a.id || !b.alive) continue; // 한 쌍은 한 번만 처리
      const rr = a.radius + b.radius;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dSq = dx * dx + dy * dy;
      if (dSq >= rr * rr) continue;
      let d = Math.sqrt(dSq);
      let nx: number;
      let ny: number;
      if (d < 1e-6) {
        // 완전히 겹친 경우 id 기반 결정적 방향
        const ang = (a.id * 2.399963) % (Math.PI * 2);
        nx = Math.cos(ang);
        ny = Math.sin(ang);
        d = 0;
      } else {
        nx = dx / d;
        ny = dy / d;
      }
      const push = (rr - d) * strength;
      // 보스와 제압된 포획 대상은 밀리지 않는다.
      const aFixed = a.kind === 'boss' || a.suppressed || a.fixed === true;
      const bFixed = b.kind === 'boss' || b.suppressed || b.fixed === true;
      if (aFixed && bFixed) {
        continue;
      } else if (aFixed) {
        b.x += nx * push;
        b.y += ny * push;
      } else if (bFixed) {
        a.x -= nx * push;
        a.y -= ny * push;
      } else {
        a.x -= nx * push * 0.5;
        a.y -= ny * push * 0.5;
        b.x += nx * push * 0.5;
        b.y += ny * push * 0.5;
      }
    }
  }
  if (!state.walls) return;
  for (const e of state.enemies) if (e.alive && !e.fixed) state.walls.grid.pushOut(e, e.radius); // 밀려서 벽에 박힌 몸을 뺀다
}

/** 활동 중인 대원마다, 닿은 적 중 가장 높은 접촉 피해를 1회 적용한다(대원별 무적). */
export function applyContactDamage(state: RunState): void {
  for (const p of state.squad) {
    if (p.state !== 'active' || p.invuln > 0) continue;
    state.hash.query(p.x, p.y, p.radius, scratch, state.balance.boss.radius);
    let maxDamage = 0;
    let hitter: Enemy | null = null;
    let heavy = false;
    for (const e of scratch) {
      if (!e.alive || isCrowdFrozen(e) || isPsiHeld(e)) continue; // 굳은 무리원, 공포·지배에 걸린 적은 접촉 피해가 없다
      const rr = p.radius + e.radius;
      if (distSq(p.x, p.y, e.x, e.y) < rr * rr && e.contactDamage > maxDamage) {
        hitter = e;
        maxDamage = e.contactDamage;
        heavy = isHeavyContact(e);
      }
    }
    if (hitter) softenTouch(state, p, hitter); // 뱀서 전환과 체력 칸을 함께 켠 런
    if (maxDamage > 0) damageSoldier(state, p, maxDamage, false, heavy);
  }
}
