// 군중 역할 행동 (docs/design/03-enemies.md 3.6.4, 개정 3·결정 58) [잠정].
// 무리장과 굳음: 잿빛 척후체가 무리로 나오고, 무리장을 잡으면 무리가 잠깐 굳는다.
// enemies.ts·combat.ts·weapons.ts 는 이 파일의 함수만 부른다. 난수를 쓰지 않는다(같은 시드 결정성, 기존 난수열 유지).
import { distSq } from '../core/math';
import { createEnemy } from './enemies';
import type { Enemy, RunState } from './state';

/** 무리장인가 (저격 우선 조준·표시) */
export function isPackLeader(e: Enemy): boolean {
  return e.pack !== undefined && e.pack.leaderId === e.id;
}

/** 굳은 무리원인가: 이동·접촉 피해를 하지 않는다 */
export function isCrowdFrozen(e: Enemy): boolean {
  return e.pack !== undefined && e.pack.frozen > 0;
}

/** 이 작전의 무리장 시작 시각(초). 꺼져 있으면 null */
export function packStartTime(state: RunState): number | null {
  const c = state.chapter.packs;
  if (c === false) return null;
  return c?.from ?? state.balance.crowdRoles.packs.from;
}

function aliveLeaders(state: RunState): number {
  let n = 0;
  for (const e of state.enemies) if (e.alive && isPackLeader(e)) n++;
  return n;
}

/**
 * 일반 생성 직후 부른다. 조건이 맞으면 방금 나온 잿빛 척후체를 무리장으로 바꾸고 무리원을 곁에 세운다.
 * 무리원 수만큼 생성 예산을 미리 써서(빚) 총 적 수는 그대로 둔다.
 * @param room 일반 적 상한까지 남은 자리
 * @returns 더 만든 무리원 수
 */
export function onCrowdSpawned(state: RunState, e: Enemy, room: number): number {
  if (e.kind !== 'chaser' || e.ranged || e.role || e.variant === 'elite') return 0;
  const from = packStartTime(state);
  if (from === null || state.time < from) return 0;
  const crowd = (state.crowd ??= { chaserSpawns: 0 });
  crowd.chaserSpawns += 1;
  const cfg = state.balance.crowdRoles.packs;
  if (crowd.chaserSpawns % cfg.every !== 0) return 0;
  const span = cfg.sizeMax - cfg.sizeMin + 1;
  const members = Math.min(room, cfg.sizeMin + (e.id % span) - 1);
  if (members < 1 || aliveLeaders(state) >= cfg.maxLeaders) return 0;
  // 무리장: HP·크기 배율. 안정 ID 는 chaser 그대로 (03 3.6.4)
  e.hp = e.maxHp = Math.round(e.maxHp * cfg.leaderHpMul);
  e.radius *= cfg.leaderRadiusMul;
  e.pack = { leaderId: e.id, frozen: 0, boosted: false };
  // 무리원: 무리장 둘레에 id 로 정한 각도로 세운다
  const base = (e.id * 2.399963) % (Math.PI * 2);
  for (let i = 0; i < members; i++) {
    const a = base + (i * Math.PI * 2) / members;
    const m = createEnemy(state, 'chaser', e.x + Math.cos(a) * cfg.spacing, e.y + Math.sin(a) * cfg.spacing);
    m.pack = { leaderId: e.id, frozen: 0, boosted: false };
  }
  state.spawnBudget -= members;
  state.events.push({ type: 'packSpawned', id: e.id, x: e.x, y: e.y, members });
  return members;
}

const leaders = new Map<number, Enemy>();

/** 매 틱 이동 전에 부른다: 굳음 시간을 줄이고, 무리장 곁의 무리원에 가속을 건다 */
export function updateCrowdRoles(state: RunState, dt: number): void {
  if (!state.crowd) return; // 무리가 한 번도 나오지 않았다
  const cfg = state.balance.crowdRoles.packs;
  const auraSq = cfg.auraRadius * cfg.auraRadius;
  leaders.clear();
  for (const e of state.enemies) if (e.alive && isPackLeader(e)) leaders.set(e.id, e);
  for (const e of state.enemies) {
    const p = e.pack;
    if (!e.alive || !p) continue;
    if (p.frozen > 0) p.frozen = Math.max(0, p.frozen - dt);
    if (p.leaderId === e.id || p.leaderId < 0) {
      p.boosted = false;
      continue;
    }
    const leader = leaders.get(p.leaderId);
    if (!leader) {
      p.leaderId = -1; // 무리장이 처치 외의 이유로 사라졌다: 조용히 해산
      p.boosted = false;
      continue;
    }
    p.boosted = distSq(leader.x, leader.y, e.x, e.y) <= auraSq;
  }
}

/** 이동 속도 배율: 굳으면 0, 무리장 곁이면 가속 */
export function crowdSpeedMul(state: RunState, e: Enemy): number {
  const p = e.pack;
  if (!p) return 1;
  if (p.frozen > 0) return 0;
  return p.boosted ? state.balance.crowdRoles.packs.auraSpeedMul : 1;
}

/** 처치 직후 부른다 (combat.ts): 무리장이면 살아 있는 무리원을 굳히고 무리를 해산한다 */
export function onCrowdEnemyKilled(state: RunState, e: Enemy): void {
  if (!isPackLeader(e)) return;
  const t = state.balance.crowdRoles.packs.freezeTime;
  let n = 0;
  for (const m of state.enemies) {
    const p = m.pack;
    if (!m.alive || !p || p.leaderId !== e.id) continue;
    p.leaderId = -1;
    p.frozen = t;
    p.boosted = false;
    n++;
  }
  state.events.push({ type: 'packBroken', id: e.id, x: e.x, y: e.y, members: n });
}
