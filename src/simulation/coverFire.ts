// 수송기 엄호 사격 (결정 99, 분대 설계 12.1). 착륙 lead 초 전부터 이륙할 때까지 수송기 기관포가 분대의 길을 연다.
// - 노리는 순서: 분대 중심과 착륙 지점을 잇는 길과 탑승 구역에서 가까운 적, 그중에서도 분대에 가까운 적.
// - 피해는 적 배열에만 준다. 대원·일반인·구조 대상·호송 차량은 적이 아니므로 맞지 않는다.
// - 목표가 걸린 적(보스, 포획 대상, 구조물, 조종실 지휘 개체)은 노리지도, 스치지도 않는다. 목표는 분대가 끝낸다.
// - 처치는 대원의 것이 아니다: 경험치·전리품·분대 레벨 조각이 없다 (combat.ts DROPSHIP_GUNNER).
// 흩어짐 난수는 따로 두어 적 생성·조준·전리품의 난수열을 바꾸지 않는다.
import { COVER_FIRE as CFG } from '../content/coverFire';
import { distSq } from '../core/math';
import { Rng } from '../core/rng';
import { damageEnemy, DROPSHIP_GUNNER } from './combat';
import type { DropshipState } from './dropship';
import { isAirborne } from './gliders';
import { ticksPerSecond, type Enemy, type RunState } from './state';
import { sees } from './walls';

/** 엄호 사격 진행 (표시층은 읽기만 한다) */
export interface CoverFireState {
  startTick: number;
  /** 수송기가 떠 있는 쪽 (1 = 착륙 지점 오른쪽, -1 = 왼쪽): 분대가 오는 쪽의 반대. 그림에만 쓴다 */
  side: 1 | -1;
  /** 쏜 발 수. 짝수·홀수로 왼쪽·오른쪽 포가 번갈아 쏜다 */
  shots: number;
  kills: number;
  /** 이번 연사에서 남은 발 수, 다음 발까지 남은 틱 */
  burstLeft: number;
  cooldown: number;
  rng: Rng;
}

const SEED_SALT = 0x3c6ef372;
const scratch: Enemy[] = [];

/** 엄호 사격이 맞힐 수 있는 적인가 */
export function coverTargetable(state: RunState, e: Enemy): boolean {
  if (!e.alive || e.suppressed || e.fixed || e.kind === 'boss' || e.captureHp > 0 || isAirborne(e)) return false;
  return !(state.objective.kind === 'raid' && state.objective.leader === e);
}

/** 급한 정도 (작을수록 먼저): 분대 → 착륙 지점 길 또는 탑승 구역에서 벗어난 거리 + 분대까지의 거리 일부. 닿지 않으면 Infinity */
function urgency(state: RunState, ship: DropshipState, e: Enemy): number {
  const p = state.player;
  const dx = ship.x - p.x;
  const dy = ship.y - p.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((e.x - p.x) * dx + (e.y - p.y) * dy) / len2)) : 0;
  const lane = Math.sqrt(distSq(e.x, e.y, p.x + dx * t, p.y + dy * t));
  const zone = Math.sqrt(distSq(e.x, e.y, ship.x, ship.y));
  if (zone > CFG.range && lane > CFG.laneReach) return Infinity;
  return Math.max(0, Math.min(lane - CFG.laneHalf, zone - ship.radius)) + CFG.squadWeight * Math.sqrt(distSq(e.x, e.y, p.x, p.y));
}

/** 다음에 쏠 적. 범위 안에 없으면 null. 점수가 같으면 번호가 작은 적 */
export function pickCoverTarget(state: RunState, ship: DropshipState): Enemy | null {
  let best: Enemy | null = null;
  let bestScore = Infinity;
  for (const e of state.enemies) {
    if (!coverTargetable(state, e)) continue;
    const score = urgency(state, ship, e);
    if (score === Infinity || score > bestScore || (score === bestScore && best !== null && e.id > best.id)) continue;
    if (!sees(state, ship, e)) continue; // 실내 맵: 벽 너머는 쏘지 못한다
    best = e;
    bestScore = score;
  }
  return best;
}

function fire(state: RunState, cover: CoverFireState, target: Enemy): void {
  const a = cover.rng.next() * Math.PI * 2;
  const r = CFG.scatter * Math.sqrt(cover.rng.next());
  const x = target.x + Math.cos(a) * r;
  const y = target.y + Math.sin(a) * r;
  state.events.push({ type: 'coverShot', gun: cover.shots % 2 === 0 ? 0 : 1, x, y });
  cover.shots += 1;
  const damage = Math.max(1, Math.round(state.balance.enemies.chaser.hp * CFG.damageMul));
  // 노린 적이 먼저, 그다음 착탄점에 가까운 적부터. 순서를 정해 두어 해시 순서와 무관하게 결정적이다
  const near = state.hash
    .query(x, y, CFG.splash, scratch, state.balance.boss.radius)
    .filter((e) => e !== target && coverTargetable(state, e) && distSq(x, y, e.x, e.y) <= (CFG.splash + e.radius) ** 2 && sees(state, target, e))
    .sort((p, q) => distSq(x, y, p.x, p.y) - distSq(x, y, q.x, q.y) || p.id - q.id)
    .slice(0, CFG.maxHits - 1);
  if (damageEnemy(state, target, damage, DROPSHIP_GUNNER)) cover.kills += 1;
  for (const e of near) if (damageEnemy(state, e, Math.max(1, Math.round(damage * CFG.splashMul)), DROPSHIP_GUNNER)) cover.kills += 1;
}

/** 매 틱 한 번 (dropship.ts). 비행 중 착륙 lead 초 전부터, 착륙해 기다리는 동안 쏜다 */
export function updateCoverFire(state: RunState, ship: DropshipState): void {
  if (ship.phase !== 'inbound' && ship.phase !== 'landed') return;
  const hz = ticksPerSecond(state.balance);
  let cover = ship.cover;
  if (!cover) {
    if (ship.phase === 'inbound' && ship.arriveTick - state.tick > CFG.lead * hz) return;
    cover = ship.cover = { startTick: state.tick, side: state.player.x <= ship.x ? 1 : -1, shots: 0, kills: 0, burstLeft: CFG.burst, cooldown: 0, rng: new Rng((state.seed ^ SEED_SALT) >>> 0) };
    state.events.push({ type: 'coverFireStarted', x: ship.x, y: ship.y });
    const text = '엄호 사격 개시! 착륙 지점까지 길을 연다.';
    state.radio.log.push({ tick: state.tick, text });
    state.events.push({ type: 'radio', text });
  }
  if (cover.cooldown > 0) {
    cover.cooldown -= 1;
    return;
  }
  const target = pickCoverTarget(state, ship);
  if (!target) {
    cover.burstLeft = CFG.burst;
    return;
  }
  fire(state, cover, target);
  cover.burstLeft -= 1;
  const rest = cover.burstLeft <= 0;
  if (rest) cover.burstLeft = CFG.burst;
  cover.cooldown = Math.max(1, Math.round((rest ? CFG.pause : CFG.interval) * hz)) - 1;
}
