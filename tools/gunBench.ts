// 총 비교 측정 (19 문서 3절): 같은 병과 네 명이 같은 총만 들고, 능력·보조 행동 없이 정해진 상황을 겪는다.
// 총의 성질만 견주려는 것이라 실제 작전의 난이도와는 다르다. 실행: node scripts/run-sim.mjs tools/guns.sim.ts
import { BALANCE, type Balance } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { findGun } from '../src/content/guns';
import { distSq } from '../src/core/math';
import { createEnemy } from '../src/simulation/enemies';
import { storyLaunch } from '../src/simulation/launch';
import { step } from '../src/simulation/simulation';
import { createRunState, type Enemy, type RunState } from '../src/simulation/state';
import type { DeployedSoldier, GunId } from '../src/squad/contract';

/**
 * swarm 많은 약한 무리(서서) · armor 단단한 적 여럿(서서) · big 체력이 아주 많은 정예 하나(서서) · line 한 줄로 오는 무리(서서) ·
 * walk 약한 무리 속을 돌며(걸으면서) · close 빠르게 붙는 튼튼한 무리(서서, 얼마나 붙는지를 본다)
 */
export type Situation = 'swarm' | 'armor' | 'big' | 'line' | 'walk' | 'close';
export const SITUATIONS: readonly Situation[] = ['swarm', 'armor', 'big', 'line', 'walk', 'close'];
/** 뱀서 전환의 약한 무리에 맞춘 체력 범위 (재래식 기준). 한 값으로 두면 몇 발에 쓰러지는지의 문턱이 결과를 정해 버린다 */
const WEAK_HP = [4, 13] as const;

export interface BenchResult {
  /** 초당 처치. big 은 초당 피해 */
  score: number;
  /** 100 안에 붙은 적의 평균 수 */
  near: number;
  /** 분대 이동 속도 평균 */
  speed: number;
}

const DT = BALANCE.run.fixedDt;
const MEN = 4;

function squad(gun: GunId): DeployedSoldier[] {
  const classId = findGun(gun)!.classes[0];
  return Array.from({ length: MEN }, (_, i) => ({
    id: `bench-${i}`, name: '측정', classId, rank: 0, aim: 60, maxHp: 1e9, mobility: BALANCE.squad.speed, will: 50, defense: 0, abilities: [],
    loadout: { weaponTier: 'conventional', armor: 'armor_basic', items: [], gun },
  }));
}

/** 분대를 둘러싼 자리에 적을 채운다. 각도는 순번으로 정해 총마다 같다 */
function fill(s: RunState, sit: Situation, alive: number, n: number): void {
  const p = s.player;
  const want = sit === 'big' ? 1 : sit === 'armor' ? 14 : sit === 'line' ? 24 : sit === 'close' ? 30 : 120;
  for (let i = alive; i < want; i++) {
    const k = n + i;
    if (sit === 'big') {
      const e = createEnemy(s, 'brute', p.x + 230, p.y);
      e.hp = e.maxHp = 1e9;
      e.variant = 'elite';
      return;
    }
    if (sit === 'line') {
      createEnemy(s, 'chaser', p.x + 420 + (i % 24) * 26, p.y + ((k % 3) - 1) * 7);
      continue;
    }
    const a = k * 2.39996;
    const r = sit === 'walk' ? 200 + ((k * 37) % 200) : 430 + ((k * 37) % 90);
    const e = createEnemy(s, sit === 'armor' ? 'brute' : sit === 'close' ? 'runner' : 'chaser', p.x + Math.cos(a) * r, p.y + Math.sin(a) * r);
    if (sit === 'swarm' || sit === 'walk') e.hp = e.maxHp = WEAK_HP[0] + (k % (WEAK_HP[1] - WEAK_HP[0] + 1));
    if (sit === 'close') e.hp = e.maxHp = 40;
  }
}

export function benchGun(gun: GunId, sit: Situation, sec = 40, mutate?: (b: Balance) => void): BenchResult {
  const b = structuredClone(BALANCE);
  for (const seg of b.spawn.schedule) seg.rate = 0;
  if (sit === 'big') b.enemies.brute.speed = 0;
  mutate?.(b);
  const s = createRunState(7, b, storyLaunch(CHAPTERS[0], 7, squad(gun)), CHAPTERS[0]);
  s.cover = null;
  let spawned = 0;
  let nearSum = 0;
  let walked = 0;
  const ticks = Math.round(sec / DT);
  let big: Enemy | null = null;
  const start = s.kills;
  for (let i = 0; i < ticks; i++) {
    for (const m of s.squad) {
      m.kitTimer = 1e9; // 병과 보조 행동(로켓, 치료)은 쓰지 않는다
      m.hp = m.maxHp;
    }
    s.enemies = s.enemies.filter((e) => e.alive && distSq(e.x, e.y, s.player.x, s.player.y) < 900 * 900);
    const alive = s.enemies.length;
    fill(s, sit, alive, spawned);
    spawned += Math.max(0, s.enemies.length - alive);
    if (sit === 'big') big ??= s.enemies[0];
    if (sit === 'walk') {
      // 큰 원을 그리며 물러난다
      const a = (i * DT) / 2.4;
      s.moveX = Math.cos(a);
      s.moveY = Math.sin(a);
    }
    const { x, y } = s.player;
    step(s);
    s.events.length = 0;
    walked += Math.hypot(s.player.x - x, s.player.y - y);
    if (s.phase === 'levelup') s.phase = 'playing';
    for (const e of s.enemies) if (e.alive && distSq(e.x, e.y, s.player.x, s.player.y) < 100 * 100) nearSum++;
  }
  return { score: (big ? 1e9 - big.hp : s.kills - start) / sec, near: nearSum / ticks, speed: walked / sec };
}
