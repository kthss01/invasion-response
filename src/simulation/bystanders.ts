// 전장의 일반인 규칙 (결정 85) [잠정]. RunLaunch.bystanders 가 켜진 런에만 state.bystanders 가 생긴다.
// 분위기 역할이라 보상도 불이익도 없다. 구해야 하는 시민은 objectives.ts 가 맡는다.
// - 적을 보면 달아나고, 일부는 엄폐물 뒤에 웅크리고, 달아나다 넘어진다. 적에게 두 번 닿으면 쓰러진다.
// - 대원이 곁에 오면 용기를 얻어 적이 적은 쪽으로 뛴다. 화면 밖으로 나가면 대피한 것이다.
// - 기본 군중의 일부만 잠깐 일반인을 쫓는다. 탄은 일반인을 맞히지도, 일반인에게 막히지도 않는다.
// 난수와 번호를 따로 써서 적 생성·조준·전리품의 난수열과 적 번호를 바꾸지 않는다.
import { BYSTANDER_PLACES, BYSTANDERS as CFG } from '../content/bystanders';
import { distSq } from '../core/math';
import { Rng } from '../core/rng';
import { placeForMission } from '../terrain/places';
import { LOW_COVER } from './cover';
import { isCrowdFrozen } from './crowdRoles';
import { isPsiHeld } from './psi';
import { nearestActiveSoldier } from './squad';
import type { Enemy, RunState } from './state';

/** run 달림 · cower 웅크림 · trip 넘어짐 · lost 쓰러짐(잠시 뒤 사라진다) */
export type BystanderMode = 'run' | 'cower' | 'trip' | 'lost';

export interface Bystander {
  id: number;
  x: number;
  y: number;
  /** 옷·머리 모양 번호 (표시용, 0 이상 정수) */
  look: number;
  mode: BystanderMode;
  /** 이 모드에 들어온 뒤 지난 시간(초, 표시용). trip·lost 는 이 시간으로 끝난다 */
  modeTime: number;
  dirX: number;
  dirY: number;
  /** 대원 곁에서 용기를 얻었다: 화면 밖까지 뛴다 */
  brave: boolean;
  /** 엄폐물 뒤에 숨는 사람인가 (아니면 분대 쪽으로 온다) */
  hider: boolean;
  /** 숨을 자리. 아직 찾지 않았으면 없다. 가까운 엄폐물이 없으면 그때 서 있던 자리다 */
  hide?: { x: number; y: number };
  /** 적이 멀어져도 계속 뛰는 남은 시간 */
  linger: number;
  /** 움직이기 시작할 때까지 (시작할 때 한꺼번에 뛰지 않게) */
  delay: number;
  /** 한 번 붙잡혔다. 다시 닿으면 쓰러진다 */
  hurt: boolean;
  /** 다시 닿아도 되는 남은 시간 */
  grace: number;
  /** 화면 안에 들어온 적이 있다. 이런 사람만 센다 */
  seen: boolean;
  age: number;
}

export interface BystanderRun {
  rng: Rng;
  people: Bystander[];
  /** 한 번에 나타나는 수, 남은 횟수, 다음까지(초) */
  waveSize: number;
  wavesLeft: number;
  waveIn: number;
  nextId: number;
  /** 전장을 빠져나간 사람과 쓰러진 사람 */
  escaped: number;
  lost: number;
  /** 일반인을 쫓는 적: 적 번호 → 쫓는 사람과 남은 시간(초) */
  hunts: Map<number, { person: Bystander; left: number }>;
  /** 이미 한 번 쫓은 적 번호 */
  spent: Set<number>;
}

const SEED_SALT = 0x6a09e667;
/** 판단과 쫓는 적 고르기의 간격(틱) */
const THINK_EVERY = 8;
const HUNT_EVERY = 12;
/** 달아날 방향 후보 수와 적을 살피는 거리 */
const HEADINGS = 12;
const SCOUT = 460;

const near: Enemy[] = [];
const crowding = new Array<number>(HEADINGS).fill(0);

/** 이 런에 일반인이 나오는가: 켜져 있고, 사람이 있을 만한 야외 장소이고, 기지 방어전·비밀 작전이 아니다 */
export function bystandersAllowed(state: RunState): boolean {
  const l = state.launch;
  if (!l.bystanders || l.defense || state.walls || state.objective.kind === 'covert' || state.objective.kind === 'defend') return false;
  return BYSTANDER_PLACES[placeForMission(l.mission, state.seed)] !== 'none';
}

/** 런을 만들 때 한 번: 분대 곁과 앞쪽에 사람을 둔다. 나오지 않는 런이면 undefined */
export function createBystanders(state: RunState): BystanderRun | undefined {
  if (!bystandersAllowed(state)) return undefined;
  const density = BYSTANDER_PLACES[placeForMission(state.launch.mission, state.seed)];
  if (density === 'none') return undefined;
  const count = CFG.count[density];
  const rng = new Rng((state.seed ^ SEED_SALT) >>> 0);
  const run: BystanderRun = {
    rng,
    people: [],
    waveSize: count.wave,
    wavesLeft: CFG.waves,
    waveIn: rng.range(...CFG.firstWave),
    nextId: 1,
    escaped: 0,
    lost: 0,
    hunts: new Map(),
    spent: new Set(),
  };
  // 앞쪽: 화면이 가로로 넓으므로 왼쪽이나 오른쪽
  const ahead = rng.next() < 0.5 ? 0 : Math.PI;
  const nearby = Math.ceil(count.start * 0.4);
  for (let i = 0; i < count.start; i++) {
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 6; tries++) {
      const a = i < nearby ? ((i + rng.range(0.1, 0.9)) / nearby) * Math.PI * 2 : ahead + rng.range(-0.55, 0.55);
      const d = i < nearby ? rng.range(...CFG.startNear) : rng.range(...CFG.startAhead);
      x = state.player.x + Math.cos(a) * d;
      y = state.player.y + Math.sin(a) * d;
      if (!occupied(state, x, y)) break;
    }
    const p = addPerson(run, x, y);
    p.mode = 'cower';
    p.delay = rng.range(0.6, 4);
    p.seen = true;
  }
  return run;
}

function addPerson(run: BystanderRun, x: number, y: number): Bystander {
  const p: Bystander = {
    id: run.nextId++,
    x,
    y,
    look: Math.floor(run.rng.next() * 1024),
    mode: 'run',
    modeTime: 0,
    dirX: 0,
    dirY: 1,
    brave: false,
    hider: run.rng.next() < CFG.hiderShare,
    linger: 0,
    delay: 0,
    hurt: false,
    grace: 0,
    seen: false,
    age: 0,
  };
  run.people.push(p);
  return p;
}

/** 건물이나 물체 위인가 (시작 자리를 고를 때만 본다. 이동은 분대·적과 같이 막히지 않는다) */
function occupied(state: RunState, x: number, y: number): boolean {
  for (const s of state.cover?.scene.obstacles(x - 1, y - 1, x + 1, y + 1) ?? []) {
    const c = Math.cos(s.angle);
    const n = Math.sin(s.angle);
    const dx = x - s.x;
    const dy = y - s.y;
    if (Math.abs(dx * c + dy * n) <= s.w / 2 + CFG.radius && Math.abs(dy * c - dx * n) <= s.h / 2 + CFG.radius) return true;
  }
  return false;
}

/** 가장 가까운 낮은 엄폐물의 뒤쪽 자리. (ux, uy) = 적에게서 멀어지는 쪽 */
function findHide(state: RunState, p: Bystander, ux: number, uy: number): { x: number; y: number } | null {
  const r = CFG.hideReach;
  let best: { x: number; y: number } | null = null;
  let bestSq = r * r;
  for (const s of state.cover?.scene.obstacles(p.x - r, p.y - r, p.x + r, p.y + r) ?? []) {
    if (!LOW_COVER.has(s.kind)) continue;
    const d = distSq(p.x, p.y, s.x, s.y);
    if (d >= bestSq) continue;
    const c = Math.cos(s.angle);
    const n = Math.sin(s.angle);
    const out = (Math.abs(ux * c + uy * n) * s.w) / 2 + (Math.abs(uy * c - ux * n) * s.h) / 2 + CFG.radius + 2;
    bestSq = d;
    best = { x: s.x + ux * out, y: s.y + uy * out };
  }
  return best;
}

function setMode(p: Bystander, mode: BystanderMode): void {
  if (p.mode === mode) return;
  p.mode = mode;
  p.modeTime = 0;
}

/** 위협이 되는 적인가: 굳었거나 공포·지배에 걸렸거나 제압된 적은 겁내지 않는다 */
function dangerous(e: Enemy): boolean {
  return e.alive && !e.suppressed && e.contactDamage > 0 && !isCrowdFrozen(e) && !isPsiHeld(e);
}

function head(p: Bystander, x: number, y: number): void {
  const d = Math.hypot(x, y);
  if (d < 1e-6) return;
  p.dirX = x / d;
  p.dirY = y / d;
}

/** 적이 가장 적은 쪽. 분대에서 바깥으로 나가는 쪽과 지금 뛰던 쪽을 조금 더 좋아한다 */
function safeHeading(state: RunState, p: Bystander): void {
  crowding.fill(0);
  state.hash.query(p.x, p.y, SCOUT, near);
  for (const e of near) {
    if (!dangerous(e)) continue;
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.hypot(dx, dy);
    if (d > SCOUT || d < 1e-6) continue;
    const w = 1.2 - d / SCOUT;
    for (let k = 0; k < HEADINGS; k++) {
      const a = (k / HEADINGS) * Math.PI * 2;
      const cos = (Math.cos(a) * dx + Math.sin(a) * dy) / d;
      if (cos > 0.5) crowding[k] += w * cos;
    }
  }
  const ox = p.x - state.player.x;
  const oy = p.y - state.player.y;
  const od = Math.max(1, Math.hypot(ox, oy));
  let best = -Infinity;
  let bx = p.dirX;
  let by = p.dirY;
  for (let k = 0; k < HEADINGS; k++) {
    const cx = Math.cos((k / HEADINGS) * Math.PI * 2);
    const cy = Math.sin((k / HEADINGS) * Math.PI * 2);
    const score = -crowding[k] + 0.8 * ((cx * ox + cy * oy) / od) + 0.5 * (cx * p.dirX + cy * p.dirY);
    if (score > best) {
      best = score;
      bx = cx;
      by = cy;
    }
  }
  head(p, bx, by);
}

/** 무엇을 할지 정한다 (THINK_EVERY 틱마다) */
function think(state: RunState, run: BystanderRun, p: Bystander, dt: number): void {
  // 둘레의 적: 멀어지는 방향과 가장 가까운 거리
  state.hash.query(p.x, p.y, CFG.fearRadius, near);
  let fx = 0;
  let fy = 0;
  let closest = Infinity;
  for (const e of near) {
    if (!dangerous(e)) continue;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const d = Math.max(1, Math.hypot(dx, dy));
    if (d > CFG.fearRadius) continue;
    const w = (1 - d / CFG.fearRadius) ** 2;
    fx += (dx / d) * w;
    fy += (dy / d) * w;
    if (d < closest) closest = d;
  }
  const s = nearestActiveSoldier(state, p.x, p.y);
  if (!p.brave && p.delay <= 0 && s && distSq(p.x, p.y, s.x, s.y) < CFG.braveRadius * CFG.braveRadius) p.brave = true;
  if (p.brave) {
    safeHeading(state, p);
    // 코앞의 적은 비켜 간다
    if (closest < CFG.boltRadius) head(p, p.dirX + fx * 1.5, p.dirY + fy * 1.5);
    setMode(p, 'run');
    return;
  }
  if (closest <= CFG.fearRadius) {
    p.delay = 0;
    if (p.hider && closest > CFG.boltRadius) {
      goHide(state, p, fx, fy);
      return;
    }
    if (closest <= CFG.boltRadius) p.hider = false; // 들켰다: 더 숨지 않고 달아난다
    const flee = Math.max(1e-6, Math.hypot(fx, fy));
    let tx = 0;
    let ty = 0;
    if (s) {
      const d = Math.max(1, Math.hypot(s.x - p.x, s.y - p.y));
      tx = (s.x - p.x) / d;
      ty = (s.y - p.y) / d;
    }
    head(p, fx / flee + p.dirX * 0.4 + tx * 0.45, fy / flee + p.dirY * 0.4 + ty * 0.45);
    p.linger = CFG.linger;
    setMode(p, 'run');
    if (run.rng.next() < CFG.tripPerSec * dt) setMode(p, 'trip');
    return;
  }
  if (p.linger > 0) return;
  if (p.delay > 0) {
    setMode(p, 'cower');
    return;
  }
  if (p.hider) {
    goHide(state, p, state.player.x - p.x, state.player.y - p.y);
    return;
  }
  if (s) head(p, s.x - p.x, s.y - p.y); // 분대를 보고 달려온다
  else safeHeading(state, p);
  setMode(p, 'run');
}

/** 숨을 자리로 가서 웅크린다. 가까운 엄폐물이 없으면 겁에 질려 그 자리에 웅크린다 */
function goHide(state: RunState, p: Bystander, ux: number, uy: number): void {
  if (!p.hide) {
    const d = Math.max(1e-6, Math.hypot(ux, uy));
    p.hide = findHide(state, p, ux / d, uy / d) ?? { x: p.x, y: p.y };
  }
  const dx = p.hide.x - p.x;
  const dy = p.hide.y - p.y;
  if (dx * dx + dy * dy < 12 * 12) setMode(p, 'cower');
  else {
    head(p, dx, dy);
    setMode(p, 'run');
  }
}

/** 다음 무리가 들어올 쪽: 화면 가장자리 밖의 적 하나가 있는 쪽 (쫓기며 들어온다). 없으면 분대가 가는 쪽, 멈춰 있으면 아무 쪽 */
function waveAngle(state: RunState, run: BystanderRun): number {
  const { x, y } = state.player;
  const chasing = state.enemies.filter((e) => {
    const d = distSq(x, y, e.x, e.y);
    return dangerous(e) && d > CFG.chasedFrom[0] ** 2 && d < CFG.chasedFrom[1] ** 2;
  });
  if (chasing.length > 0) {
    const e = chasing[Math.floor(run.rng.next() * chasing.length)];
    return Math.atan2(e.y - y, e.x - x);
  }
  if (state.moveX !== 0 || state.moveY !== 0) return Math.atan2(state.moveY, state.moveX) + run.rng.range(-0.7, 0.7);
  return run.rng.range(0, Math.PI * 2);
}

/** 화면 밖에서 한 무리가 뛰어 들어온다 */
function spawnWave(state: RunState, run: BystanderRun): void {
  const w = state.balance.world;
  const hw = w.viewWidth / 2 + CFG.exitMargin;
  const hh = w.viewHeight / 2 + CFG.exitMargin;
  const a = waveAngle(state, run);
  const c = Math.cos(a);
  const s = Math.sin(a);
  const edge = Math.min(hw / Math.max(1e-6, Math.abs(c)), hh / Math.max(1e-6, Math.abs(s)));
  for (let i = 0; i < run.waveSize; i++) {
    const out = edge + run.rng.range(10, 90);
    const side = run.rng.range(-60, 60);
    const p = addPerson(run, state.player.x + c * out - s * side, state.player.y + s * out + c * side);
    head(p, -c, -s);
    p.linger = run.rng.range(2, 4); // 화면 안으로 들어온 뒤에 숨을지 정한다
  }
}

/** 쫓는 적을 고른다: 기본 군중의 일부만, 대원보다 일반인이 가까울 때 */
function pickHunters(state: RunState, run: BystanderRun): void {
  const alive = new Set<number>();
  for (const e of state.enemies) if (e.alive && e.kind !== 'boss') alive.add(e.id);
  for (const id of run.hunts.keys()) if (!alive.has(id)) run.hunts.delete(id);
  const cap = Math.min(CFG.maxHunters, Math.max(1, Math.floor(alive.size * CFG.hunterShare)));
  if (run.hunts.size >= cap) return;
  const load = new Map<Bystander, number>();
  for (const h of run.hunts.values()) load.set(h.person, (load.get(h.person) ?? 0) + 1);
  for (const e of state.enemies) {
    if (e.id % CFG.hunterEvery !== 0 || !canHunt(e) || run.spent.has(e.id) || run.hunts.has(e.id)) continue;
    let best: Bystander | null = null;
    let bestSq = CFG.seekRadius * CFG.seekRadius;
    for (const p of run.people) {
      if (p.mode === 'lost' || (load.get(p) ?? 0) >= CFG.perPerson) continue;
      const d = distSq(e.x, e.y, p.x, p.y);
      if (d < bestSq) {
        bestSq = d;
        best = p;
      }
    }
    if (!best) continue;
    const s = nearestActiveSoldier(state, e.x, e.y);
    if (s && distSq(e.x, e.y, s.x, s.y) <= bestSq) continue;
    run.hunts.set(e.id, { person: best, left: CFG.huntTime });
    run.spent.add(e.id);
    load.set(best, (load.get(best) ?? 0) + 1);
    if (run.hunts.size >= cap) return;
  }
}

/** 특별한 행동이 없는 기본 군중만 (사수·무리장·지휘 개체·역할이 있는 적은 늘 분대를 노린다) */
function canHunt(e: Enemy): boolean {
  return (e.kind === 'chaser' || e.kind === 'runner') && dangerous(e) && !e.ranged && !e.elite && !e.role && !e.pack && !e.rival && !e.breach && !e.assault && !e.mind && !e.glide && e.goal === undefined;
}

/** 이 적이 지금 쫓는 일반인 (enemies.ts 이동). 없으면 null */
export function bystanderTarget(state: RunState, e: Enemy): { x: number; y: number } | null {
  const hunts = state.bystanders?.hunts;
  return hunts && hunts.size > 0 ? (hunts.get(e.id)?.person ?? null) : null;
}

/** 이번 틱에 위험한 적과 닿았는가 */
function touched(state: RunState, p: Bystander): boolean {
  state.hash.query(p.x, p.y, CFG.radius, near, state.balance.boss.radius);
  for (const e of near) {
    const rr = e.radius + CFG.radius;
    if (dangerous(e) && distSq(p.x, p.y, e.x, e.y) < rr * rr) return true;
  }
  return false;
}

/** 매 틱: 적 이동과 공간 해시 뒤에 부른다. 꺼진 런에서는 아무것도 하지 않는다 */
export function updateBystanders(state: RunState, dt: number): void {
  const run = state.bystanders;
  if (!run) return;
  for (const [id, h] of run.hunts) {
    h.left -= dt;
    if (h.left <= 0 || h.person.mode === 'lost') run.hunts.delete(id);
  }
  if (run.wavesLeft > 0 && !state.dropship) {
    run.waveIn -= dt;
    if (run.waveIn <= 0 && run.people.length + run.waveSize <= CFG.maxAlive) {
      spawnWave(state, run);
      run.wavesLeft -= 1;
      run.waveIn = run.rng.range(...CFG.waveGap);
    }
  }
  if (run.people.length === 0) return;
  const hw = state.balance.world.viewWidth / 2;
  const hh = state.balance.world.viewHeight / 2;
  let removed = false;
  for (const p of run.people) {
    p.age += dt;
    p.modeTime += dt;
    if (p.mode === 'lost') {
      removed ||= p.modeTime >= CFG.lostTime;
      continue;
    }
    if (p.grace > 0) p.grace -= dt;
    if (p.linger > 0) p.linger -= dt;
    if (p.delay > 0) p.delay -= dt;
    if (p.mode === 'trip') {
      if (p.modeTime >= CFG.tripTime) setMode(p, 'run');
    } else if ((state.tick + p.id) % THINK_EVERY === 0) think(state, run, p, dt * THINK_EVERY);
    if (p.mode === 'run') {
      const v = p.brave ? CFG.braveSpeed : CFG.speed;
      p.x += p.dirX * v * dt;
      p.y += p.dirY * v * dt;
    }
    if (p.grace <= 0 && touched(state, p)) {
      if (p.hurt) {
        setMode(p, 'lost');
        run.lost += 1;
        continue;
      }
      p.hurt = true;
      p.grace = CFG.graceTime;
      p.hider = false;
      p.mode = 'trip';
      p.modeTime = 0;
    }
    const dx = Math.abs(p.x - state.player.x);
    const dy = Math.abs(p.y - state.player.y);
    if (!p.seen) {
      if (dx < hw && dy < hh) p.seen = true;
      else if (p.age > 14) removed = true;
    } else if (p.brave ? dx > hw + CFG.exitMargin || dy > hh + CFG.exitMargin : dx * dx + dy * dy > CFG.farAway * CFG.farAway) {
      run.escaped += 1;
      p.age = Infinity; // 빠져나갔다
      removed = true;
    }
  }
  if (removed) run.people = run.people.filter((p) => (p.mode === 'lost' ? p.modeTime < CFG.lostTime : p.age !== Infinity && (p.seen || p.age <= 14)));
  if (state.tick % HUNT_EVERY === 0) {
    for (const [id, h] of run.hunts) if (!run.people.includes(h.person)) run.hunts.delete(id);
    pickHunters(state, run);
  }
}
