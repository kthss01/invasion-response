// 처치 전리품 (결정 26·27, 분대 설계 4.2, 적 설계 03 3.3): 드롭 → 대원이 지나가며 줍기(확보) → 작전 결과별 회수.
// 지상 작전에서 경험치 보석·레벨업 대신 쓴다. 수치는 balance.loot [잠정].
import type { LootMaterial } from '../content/balance';
import { explosiveDropMultiplier, findEnemyResearch } from '../content/research';
import { Rng } from '../core/rng';
import { distSq } from '../core/math';
import type { MissionReport } from '../squad/contract';
import { hordeLootMul } from './shiftHorde';
import { crowdLootMul } from './horde';
import { lootPull } from './fieldSupply';
import { nearestActiveSoldier } from './squad';
import type { Enemy, RunState } from './state';
import { enemyStableId } from './combat';

/** 기본 3종(MissionReport.materialsGained). 나머지 키는 loot.items 로 보낸다 */
const BASE_MATERIALS = new Set(['sample', 'alloy', 'core']);

/** 전리품 전용 난수 (다른 난수 흐름과 섞이지 않게 시드에서 분리) */
export function createLootRng(seed: number): Rng {
  return new Rng((seed ^ 0xc2b2ae35) >>> 0);
}

function place(state: RunState, x: number, y: number, key: string, amount: number): void {
  if (amount <= 0) return;
  const loot = state.loot;
  let alive = 0;
  for (const d of loot.drops) if (d.alive) alive += 1;
  if (alive >= state.balance.loot.maxField) {
    // 상한: 같은 재료의 가장 오래된 전리품에 더한다(없으면 그래도 새로 놓는다)
    const old = loot.drops.find((d) => d.alive && d.key === key);
    if (old) {
      old.amount += amount;
      return;
    }
  }
  loot.drops.push({ id: loot.nextId++, x, y, key, amount, alive: true, tick: state.tick });
}

/**
 * 적이 처치된 자리에 전리품을 떨어뜨린다. 폭발 처치면 무기 파편만 줄어든다(결정 20, research.ts explosiveDropMultiplier).
 * 같은 자리에 여러 개면 조금씩 벌려 놓는다(난수 없이 순서로).
 */
export function dropLoot(state: RunState, e: Enemy, explosive: boolean): void {
  const id = enemyStableId(e);
  const table = state.balance.loot.table[id];
  let n = 0;
  const at = (): [number, number] => {
    const a = n * 2.4;
    const r = n === 0 ? 0 : 10 + 4 * n;
    n += 1;
    return [e.x + Math.cos(a) * r, e.y + Math.sin(a) * r];
  };
  // 정예 변형은 자원 드롭이 늘어난다 (03 2.8)
  const elite = e.variant === 'elite' ? state.balance.eliteVariant : null;
  if (table) {
    for (const key of Object.keys(table) as LootMaterial[]) {
      const [baseChance, baseAmount] = table[key]!;
      const chance = elite ? Math.min(1, baseChance * elite.dropChanceMul) : baseChance;
      const amount = elite ? Math.round(baseAmount * elite.dropAmountMul) : baseAmount;
      // 개량 공방 "정밀 회수 기법"을 마쳤으면 폭발 손실이 줄어든다 (RunLaunch.campaignMods.salvage, 메타가 채움)
      const salvage = state.launch.campaignMods?.salvage ?? false;
      const p = chance * (explosive ? explosiveDropMultiplier(key, { salvage }) : 1) * hordeLootMul(state, e) * crowdLootMul(e);
      if (p <= 0) continue;
      if (p < 1 && state.lootRng.next() >= p) continue;
      const [x, y] = at();
      place(state, x, y, key, amount);
    }
  }
  // 유해: 해부가 있는 적 종류마다 첫 처치에 1구 (폭발 처치여도 남는다)
  if (!state.loot.specimens[id] && findEnemyResearch(id)?.autopsy) {
    state.loot.specimens[id] = true;
    const [x, y] = at();
    place(state, x, y, `specimen:${id}`, 1);
  }
}

/**
 * 줍기: 끌어오기 반경 안 전리품은 가장 가까운 활동 대원 쪽으로 움직이고, 줍는 거리 안이면 확보된다.
 * @param limit 이번 틱 시작 때 있던 전리품 수. 같은 틱에 떨어진 것은 다음 틱부터 줍는다.
 */
export function updateLoot(state: RunState, dt: number, limit: number): void {
  const { pickupRadius } = state.balance.loot;
  const { radius: magnetRadius, speed: magnetSpeed } = lootPull(state, state.balance.loot.magnetRadius, state.balance.loot.magnetSpeed); // 회수 장비·회수 신호기 (뱀서 전환)
  const pSq = pickupRadius * pickupRadius;
  const mSq = magnetRadius * magnetRadius;
  const drops = state.loot.drops;
  for (let i = 0; i < limit && i < drops.length; i++) {
    const d = drops[i];
    if (!d.alive) continue;
    const s = nearestActiveSoldier(state, d.x, d.y);
    if (!s) return;
    const dSq = distSq(s.x, s.y, d.x, d.y);
    if (dSq <= pSq) {
      d.alive = false;
      state.loot.secured[d.key] = (state.loot.secured[d.key] ?? 0) + d.amount;
      state.events.push({ type: 'lootPicked', item: d.key, amount: d.amount, x: d.x, y: d.y, index: s.index });
      continue;
    }
    if (dSq <= mSq && magnetSpeed > 0) {
      const dist = Math.sqrt(dSq);
      const move = Math.min(dist, magnetSpeed * dt);
      d.x += ((s.x - d.x) / dist) * move;
      d.y += ((s.y - d.y) / dist) * move;
    }
  }
}

/** 현장에 남은 전리품 합계 (재료 키별) */
export function fieldLoot(state: RunState): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of state.loot.drops) if (d.alive) out[d.key] = (out[d.key] ?? 0) + d.amount;
  return out;
}

/**
 * 작전 결과별 회수 (분대 설계 4.2): 성공 = 확보분 + 현장 전부, 철수(시간 초과 포함) = 확보분만, 전멸 = 없음.
 * 기본 3종은 materials(→ materialsGained), 나머지는 items(→ loot.items).
 */
export function recoveredLoot(state: RunState, outcome: MissionReport['outcome']): { materials: Record<string, number>; items: Record<string, number> } {
  const materials: Record<string, number> = {};
  const items: Record<string, number> = {};
  if (outcome === 'failed') return { materials, items };
  const add = (key: string, n: number): void => {
    const bag = BASE_MATERIALS.has(key) ? materials : items;
    bag[key] = (bag[key] ?? 0) + n;
  };
  for (const [k, n] of Object.entries(state.loot.secured)) add(k, n);
  if (outcome === 'success') for (const [k, n] of Object.entries(fieldLoot(state))) add(k, n);
  return { materials, items };
}
