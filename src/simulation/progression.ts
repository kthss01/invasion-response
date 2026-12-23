// XP 수거, 레벨업 큐, 강화 선택지 생성과 적용.
import { xpToNext, type UpgradeId, type WeaponId, type PassiveId } from '../content/balance';
import { distSq } from '../core/math';
import { nearestActiveSoldier } from './squad';
import type { RunState } from './state';
import { cellsOn, giveShield, healSoldier } from './healthCells';

export const ALL_UPGRADES: readonly UpgradeId[] = ['projectile', 'orbit', 'pulse', 'speed', 'maxHp', 'might'];

const WEAPONS: readonly WeaponId[] = ['projectile', 'orbit', 'pulse'];

function isWeaponId(id: UpgradeId): id is WeaponId {
  return (WEAPONS as readonly string[]).includes(id);
}

export function upgradeLevel(state: RunState, id: UpgradeId): number {
  return isWeaponId(id) ? state.weaponLevels[id] : state.passiveLevels[id as PassiveId];
}

export function upgradeMaxLevel(state: RunState, id: UpgradeId): number {
  return isWeaponId(id) ? state.balance.weapons[id].maxLevel : state.balance.passives[id as PassiveId].maxLevel;
}

/** 최대 레벨 미만인 강화 후보 */
export function availableUpgrades(state: RunState): UpgradeId[] {
  return ALL_UPGRADES.filter((id) => upgradeLevel(state, id) < upgradeMaxLevel(state, id));
}

/** XP 를 더하고 임계치를 넘을 때마다 레벨업을 큐에 쌓는다. 초과분은 이월된다. */
export function addXp(state: RunState, amount: number): void {
  state.xp += amount;
  let need = xpToNext(state.level, state.balance);
  while (state.xp >= need) {
    state.xp -= need;
    state.level += 1;
    state.pendingLevelUps += 1;
    state.events.push({ type: 'levelUp', level: state.level });
    need = xpToNext(state.level, state.balance);
  }
}

/** 자석 반경 안의 XP 를 가장 가까운 활동 중 대원 쪽으로 끌어온다. */
export function attractGems(state: RunState, dt: number): void {
  const { magnetRadius, magnetSpeed } = state.balance.player;
  if (magnetRadius <= 0 || magnetSpeed <= 0) return;
  const mSq = magnetRadius * magnetRadius;
  for (const g of state.gems) {
    if (!g.alive) continue;
    const p = nearestActiveSoldier(state, g.x, g.y);
    if (!p) return;
    const dx = p.x - g.x;
    const dy = p.y - g.y;
    const dSq = dx * dx + dy * dy;
    if (dSq > mSq || dSq < 1e-9) continue;
    const d = Math.sqrt(dSq);
    const move = Math.min(d, magnetSpeed * dt);
    g.x += (dx / d) * move;
    g.y += (dy / d) * move;
  }
}

/**
 * 활동 중인 대원 누구든 수거 범위 안이면 XP 아이템을 획득한다(분대 공용 XP).
 * @param limit 이번 틱 시작 시점에 존재하던 아이템 수. 같은 틱에 새로 떨어진 아이템은 다음 틱부터 수거한다.
 */
export function collectGems(state: RunState, limit: number): void {
  const r = state.balance.player.pickupRadius;
  const rSq = r * r;
  for (let i = 0; i < limit && i < state.gems.length; i++) {
    const g = state.gems[i];
    if (!g.alive) continue;
    const p = nearestActiveSoldier(state, g.x, g.y);
    if (p && distSq(p.x, p.y, g.x, g.y) <= rSq) {
      g.alive = false;
      state.events.push({ type: 'xpPicked', value: g.value });
      addXp(state, g.value);
    }
  }
}

/**
 * 대기 중인 레벨업이 있으면 선택 단계로 전환한다.
 * 가능한 강화가 하나도 없으면 회복으로 대체하고 선택 화면 없이 진행한다.
 */
export function openLevelUpIfPending(state: RunState): void {
  if (state.phase !== 'playing' || state.pendingLevelUps <= 0) return;
  const candidates = availableUpgrades(state);
  if (candidates.length === 0) {
    // 활동 중인 대원 모두를 회복한다.
    const heal = state.balance.levelUp.fallbackHeal;
    while (state.pendingLevelUps > 0) {
      let total = 0;
      for (const s of state.squad) {
        if (s.state !== 'active') continue;
        total += healSoldier(state, s, heal);
      }
      state.events.push({ type: 'fallbackHeal', amount: total });
      state.pendingLevelUps -= 1;
    }
    return;
  }
  state.levelUpChoices = state.rng.shuffle(candidates).slice(0, state.balance.levelUp.choices);
  state.phase = 'levelup';
}

/** 강화 효과 적용 */
export function applyUpgrade(state: RunState, id: UpgradeId): void {
  if (isWeaponId(id)) {
    const wasOwned = state.weaponLevels[id] > 0;
    state.weaponLevels[id] += 1;
    if (!wasOwned) state.weaponTimers[id] = 0; // 신규 무기는 즉시 첫 발동
    return;
  }
  state.passiveLevels[id as PassiveId] += 1;
  if (id === 'maxHp') {
    // 살아 있는 모든 대원의 최대 HP, 활동 중인 대원의 현재 HP 증가
    const add = state.balance.passives.maxHp.perLevel;
    for (const s of state.squad) {
      if (s.state === 'dead') continue;
      if (cellsOn(state)) {
        giveShield(state, s); // 체력 칸 규칙: 최대 체력 대신 보호막
        continue;
      }
      s.maxHp += add;
      if (s.state === 'active') s.hp = Math.min(s.maxHp, s.hp + add);
    }
  }
  // speed, might 는 사용 시점에 레벨로 계산한다.
}

/**
 * 선택지 중 index 번째를 고른다. 유효하지 않은 선택이면 false.
 * 남은 레벨업이 있으면 새 선택지를 열고, 없으면 플레이를 재개한다.
 */
export function chooseUpgrade(state: RunState, index: number): boolean {
  if (state.phase !== 'levelup') return false;
  const id = state.levelUpChoices[index];
  if (id === undefined) return false;
  if (upgradeLevel(state, id) >= upgradeMaxLevel(state, id)) return false;
  applyUpgrade(state, id);
  state.pendingLevelUps -= 1;
  state.levelUpChoices = [];
  state.phase = 'playing';
  openLevelUpIfPending(state);
  return true;
}
