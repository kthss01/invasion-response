// 소형 장비 명령 사용 (분대 설계 12.4, 결정 36: XCOM 소형 장비 사용). 자동으로 쓰이지 않고 플레이어 명령으로 쓴다.
// - 횟수 제한은 없고 장비마다 다른 쿨타임으로 다시 쓴다 (결정 94). 규칙은 startCooldown 주석.
// - 투척형(수류탄·투척탄·섬광탄·은폐 연막탄): 지점을 찍어 던진다. 지점이 없으면 autoThrowPoint 가 고른다.
// - 구급 키트: 탐색 거리 안 가장 위급한 아군(쓰러진 대원 > HP 비율 최저)에게 달려가 처치한다.
// - 자기 사용(전투 자극제·제압 충격기·이동 장비·위장 감지기): 즉시.
// - 방패(강타)와 추진 보조 장치(도약)도 즉시. 방패는 버튼을 누르지 않아도 들고 있는 동안 막는다 (shield.ts)
// - 번식 억제제(구름)와 전개 장갑판(엄폐판)도 지점을 찍는다. 효과는 gear.ts 에 있다 (결정 101).
// 사용하는 동안(itemBusy) 그 대원은 사격을 멈춘다. 명령은 commands.ts 큐로 들어와 틱 시작에 적용된다(결정성).
import { distSq } from '../core/math';
import { foundryOn, hasteSquad, reviveSoldier } from './abilities';
import { findItem } from '../content/items';
import { scaledDamage, suppressTarget } from './combat';
import { broodTarget, canScan, deployMist, deployPlate, scanAround, startThrust, updateThrust } from './gear';
import { canRepair, repairMech } from './mech';
import type { Enemy, RunState, Soldier } from './state';
import { shieldSlam, shieldUp, updateShields } from './shield';
import { clearSpot, sees } from './walls';
import { cellsOn, healCells, healSoldier } from './healthCells';

/** 장비 사용 방식 */
export type ItemUseKind = 'throw' | 'medkit' | 'self';

/** 사용할 수 없는 이유 (UI 툴팁·명령 실패 알림) */
export type ItemBlockReason =
  | 'noSlot'
  | 'cooldown'
  | 'down'
  | 'carrying'
  | 'busy'
  | 'teamBusy'
  | 'extracted'
  | 'noTarget'
  /** 방패가 깨졌거나 부상자를 업어 들고 있지 않다 */
  | 'broken'
  | 'interrupted'
  | 'tooFar';

/** 진행 중인 구급 키트 처치 (투척·자기 사용은 즉시라 행동 상태가 없다) */
export interface ItemAction {
  kind: 'medkit';
  slot: number;
  itemId: string;
  /** 치료 대상 대원 index */
  target: number;
  /** move = 달려가는 중, treat = 처치 중 */
  phase: 'move' | 'treat';
  /** 단계 남은 시간(초): move 는 포기까지, treat 는 완료까지 */
  left: number;
  /** 대형 대신 향할 지점 (squad.ts 이동이 읽는다) */
  goalX: number;
  goalY: number;
}

/** 작전 중 쓰는 소형 장비와 사용 방식. 쿨타임이 있는 장비는 모두 여기 있어야 한다 (테스트로 확인) */
export const ITEM_USE: Readonly<Record<string, ItemUseKind>> = {
  grenade: 'throw',
  alien_grenade: 'throw',
  flashbang: 'throw',
  stealth_smoke: 'throw',
  brood_inhibitor: 'throw',
  deploy_plate: 'throw',
  mimic_sensor: 'self',
  medkit: 'medkit',
  combat_stim: 'self',
  stun_device: 'self',
  reflex_stim: 'self',
  thrust_pack: 'self',
  riot_shield: 'self',
  carapace_shield: 'self',
};

/** 폭탄이 분대와 함께 자라는 정도 (balance.items.blast). 분대 레벨 1(뱀서 전환이 꺼진 런 포함)이면 모두 1이다 */
export interface BlastGrowth {
  damage: number;
  radius: number;
  flashRadius: number;
  flashStop: number;
}

export function blastGrowth(state: RunState): BlastGrowth {
  const b = state.balance.items.blast;
  const up = Math.min(state.shift?.level ?? 1, b.maxLevel) - 1;
  return { damage: 1 + b.damagePerLevel * up, radius: 1 + b.radiusPerLevel * up, flashRadius: 1 + b.flashPerLevel * up, flashStop: 1 + b.stopPerLevel * up };
}

/** 지금 던지면 이 장비가 듣는 반경 (조준 표시, 자동 투척, 폭발이 함께 쓴다). 던지는 장비가 아니면 0 */
export function throwRadius(state: RunState, itemId: string): number {
  const it = state.balance.items;
  const g = blastGrowth(state);
  switch (itemId) {
    case 'grenade':
      return state.balance.grenade.radius * g.radius;
    case 'alien_grenade':
      return state.balance.grenade.radius * it.alienGrenadeRadiusMul * g.radius;
    case 'flashbang':
      return it.flashRadius * g.flashRadius;
    case 'stealth_smoke':
      return it.smokeRadius;
    case 'brood_inhibitor':
      return state.balance.gear.mist.radius;
    default:
      return 0;
  }
}

export interface ItemSlot {
  /** 아이템 바 칸 번호 (명령의 slot) */
  slot: number;
  itemId: string;
  kind: ItemUseKind;
}

/**
 * 대원의 아이템 바 칸: 작전 중 쓰는(쿨타임이 있는) 장비만, 장착 순서대로. 조준경·조끼 같은 상시 효과는 칸이 없다.
 * 같은 장비를 두 칸에 들면 쿨타임 하나를 함께 쓰는 대신 더 빨리 찬다 (startCooldown).
 */
export function itemSlots(s: Soldier): ItemSlot[] {
  const out: ItemSlot[] = [];
  for (const id of s.loadout.items) {
    const kind = ITEM_USE[id];
    if (kind && id in s.itemCooldowns) out.push({ slot: out.length, itemId: id, kind });
  }
  return out;
}

/** 쓰러진 대원은 안정화가 필요하고(개량 공방 구급 키트 개량이면 일으켜 세울 수 있다), 서 있는 대원은 다친 만큼 */
function needsMedkit(state: RunState, t: Soldier): boolean {
  if (canRepair(t)) return true; // 쓰러진 기갑병은 일으킬 수 있다
  if (t.state === 'downed' || t.state === 'carried') return !t.stabilized || foundryOn(state, 'foundry:medkit-plus');
  return t.state === 'active' && t.hp < t.maxHp;
}

/** 가장 위급한 아군: 쓰러진(업힌 포함) 대원 중 안정화 안 된 대원(출혈 남은 시간 짧은 순) > 서 있는 대원 HP 비율 최저 */
export function medkitPatient(state: RunState, s: Soldier): Soldier | null {
  const range = state.balance.items.medkitRange;
  let best: Soldier | null = null;
  let bestScore = Infinity;
  for (const t of state.squad) {
    if (!needsMedkit(state, t) || distSq(s.x, s.y, t.x, t.y) > range * range) continue;
    const down = t.state !== 'active';
    // 점수가 낮을수록 위급하다: 안정화 안 된 쓰러짐(0~1000) < 안정화된 쓰러짐 < 서 있는 대원(HP 비율)
    const score = down ? (t.stabilized ? 2000 + t.bleed : t.bleed) : 10000 + t.hp / t.maxHp;
    if (score < bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

/** 투척 사거리 안에서 반경 안에 적이 가장 많은 적 (후보는 앞쪽 일부만 본다: 적 250 마리에서도 판단 비용이 일정하도록) */
export function densestEnemy(state: RunState, s: Soldier, radius = throwRadius(state, 'grenade')): Enemy | null {
  const g = state.balance.grenade;
  const near = state.hash.query(s.x, s.y, g.range, [], state.balance.boss.radius);
  const rangeSq = g.range * g.range;
  let best: Enemy | null = null;
  let bestScore = -1;
  // 후보는 24곳까지만 보되, 앞에서부터가 아니라 고르게 뽑는다 (앞의 것만 보면 한쪽 구석의 드문 무리를 고른다)
  const limit = Math.min(near.length, 24);
  for (let i = 0; i < limit; i++) {
    const c = near[Math.floor((i * near.length) / limit)];
    if (!c.alive || c.suppressed) continue;
    const dc = distSq(s.x, s.y, c.x, c.y);
    if (dc > rangeSq || !sees(state, s, c)) continue;
    let n = 0;
    for (const o of near) if (o.alive && distSq(c.x, c.y, o.x, o.y) <= radius * radius) n++;
    // 너무 가까운 지점(minDistance 안)은 한 칸 낮게 본다 (발밑 투척을 피한다)
    const score = dc < g.minDistance * g.minDistance ? n - 1 : n;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

/**
 * 지점을 찍지 않고 던질 때의 자리. 연막탄은 분대가 선 자리, 섬광탄은 넓은 반경으로 가장 밀집한 곳.
 * 수류탄은 분대가 움직이는데 가는 길이 막혔으면 그 앞에(길 열기), 아니면 가장 밀집한 곳에 던진다.
 */
export function autoThrowPoint(state: RunState, s: Soldier, itemId: string): { x: number; y: number } | null {
  const it = state.balance.items;
  const p = state.player;
  if (itemId === 'stealth_smoke') return state.hash.query(p.x, p.y, it.smokeRadius + it.smokeLoseRange, [], 0).some((e) => e.alive && !e.suppressed) ? { x: p.x, y: p.y } : null;
  if (itemId === 'flashbang') return densestEnemy(state, s, throwRadius(state, itemId));
  if (itemId === 'brood_inhibitor') return broodTarget(state, s) ?? densestEnemy(state, s, state.balance.gear.mist.radius);
  if (itemId === 'deploy_plate') {
    // 무리가 가장 많이 오는 쪽, 분대 바로 앞에 세운다
    const e = densestEnemy(state, s);
    if (!e) return null;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    const k = d < 1e-6 ? 0 : Math.min(state.balance.gear.plate.ahead, d) / d;
    return { x: p.x + (e.x - p.x) * k, y: p.y + (e.y - p.y) * k };
  }
  if (state.moveX !== 0 || state.moveY !== 0) {
    const len = Math.hypot(state.moveX, state.moveY);
    const at = { x: p.x + (state.moveX / len) * it.escapeAhead, y: p.y + (state.moveY / len) * it.escapeAhead };
    const r = throwRadius(state, itemId);
    let n = 0;
    for (const e of state.hash.query(at.x, at.y, r, [], state.balance.boss.radius)) if (e.alive && !e.suppressed && distSq(at.x, at.y, e.x, e.y) <= r * r) n++;
    if (n >= it.escapeCount && sees(state, s, at)) return at;
  }
  return densestEnemy(state, s, throwRadius(state, itemId));
}

/** 제압 충격기로 바로 제압할 수 있는 생포 대상: 거리 안, 체력이 기준 이하 (개량 공방 강화면 기준이 높다) */
export function stunTarget(state: RunState, s: Soldier): Enemy | null {
  const it = state.balance.items;
  const frac = foundryOn(state, 'foundry:stun-plus') ? it.stunHpFracPlus : it.stunHpFrac;
  for (const e of state.enemies) {
    if (!e.alive || e.suppressed || e.captureHp <= 0 || e.hp > e.maxHp * frac) continue;
    if (distSq(s.x, s.y, e.x, e.y) <= it.stunRange * it.stunRange && sees(state, s, e)) return e;
  }
  return null;
}

const SHARED = (id: string): string => findItem(id)?.effect.sharedGroup ?? id;

/**
 * 쿨타임 시작 (결정 94). 투척·자기 사용은 쓴 순간, 구급 키트는 처치를 마친 순간.
 * - 대원마다 따로 돈다. 같은 장비를 두 칸에 든 대원은 쿨타임 하나가 twinCooldownMul 배로 짧다.
 * - sharedCooldown 이 있는 장비는 같은 묶음을 든 분대원 모두가 적어도 그만큼 기다린다.
 */
function startCooldown(state: RunState, s: Soldier, itemId: string): void {
  const fx = findItem(itemId)?.effect;
  const base = fx?.cooldown ?? 0;
  const twin = s.loadout.items.filter((id) => id === itemId).length > 1 ? state.balance.items.twinCooldownMul : 1;
  const plus = itemId === 'stun_device' && foundryOn(state, 'foundry:stun-plus') ? state.balance.items.stunPlusCooldownMul : 1;
  const own = base * twin * plus;
  s.itemCooldowns[itemId] = { left: own, max: own };
  const shared = fx?.sharedCooldown ?? 0;
  if (shared <= 0) return;
  const group = SHARED(itemId);
  for (const o of state.squad) {
    for (const [id, cd] of Object.entries(o.itemCooldowns)) {
      if (SHARED(id) !== group || cd.left >= shared) continue;
      cd.left = shared;
      cd.max = shared;
    }
  }
}

/** 대원 자체가 지금 장비를 쓸 수 있는 상태인가 (칸·대상과 무관한 이유) */
function soldierBlock(s: Soldier): ItemBlockReason | null {
  if (s.state === 'extracted') return 'extracted';
  if (s.state !== 'active') return 'down';
  if (s.carrying >= 0) return 'carrying';
  if (s.itemAction || s.itemBusy > 0) return 'busy';
  return null;
}

/**
 * 지금 이 칸을 쓸 수 없는 이유 (쓸 수 있으면 null). auto 면 자동 대상이 있는지도 본다
 * (투척형은 사거리 안 적, 구급 키트는 치료할 아군). 구급 키트는 auto 와 상관없이 대상이 필요하다.
 */
export function itemBlockReason(state: RunState, s: Soldier, slot: number, auto = false): ItemBlockReason | null {
  const it = itemSlots(s)[slot];
  if (!it) return 'noSlot';
  const b = soldierBlock(s);
  if (b && b !== 'busy') return b;
  if ((s.itemCooldowns[it.itemId]?.left ?? 0) > 0) return 'cooldown';
  if (b) return b;
  if (it.kind === 'medkit') {
    // 처치를 마쳐야 쿨타임이 돌므로, 여럿이 한꺼번에 시작해 공유 대기를 건너뛰지 못하게 한 번에 한 명만 처치한다
    if (state.squad.some((o) => o.itemAction?.itemId === it.itemId)) return 'teamBusy';
    if (!medkitPatient(state, s)) return 'noTarget';
  }
  if ((it.itemId === 'riot_shield' || it.itemId === 'carapace_shield') && !shieldUp(s)) return 'broken';
  if (it.itemId === 'stun_device' && !stunTarget(state, s)) return 'noTarget';
  if (it.itemId === 'mimic_sensor' && !canScan(state, s)) return 'noTarget';
  if (it.kind === 'throw' && auto && !autoThrowPoint(state, s, it.itemId)) return 'noTarget';
  return null;
}

function fail(state: RunState, s: Soldier, slot: number, reason: ItemBlockReason): void {
  state.events.push({ type: 'itemFailed', index: s.index, slot, reason });
}

/** 던지거나 놓을 수 있는 거리 */
export function throwRange(state: RunState, itemId: string): number {
  return itemId === 'deploy_plate' ? state.balance.gear.plate.range : state.balance.grenade.range;
}

/** 투척 지점: 사거리 밖이면 같은 방향의 사거리 끝으로 당긴다 */
function clampThrow(state: RunState, s: Soldier, itemId: string, x: number, y: number): { x: number; y: number } {
  const r = throwRange(state, itemId);
  const dx = x - s.x;
  const dy = y - s.y;
  const d = Math.hypot(dx, dy);
  if (d <= r || d < 1e-6) return { x, y };
  return { x: s.x + (dx / d) * r, y: s.y + (dy / d) * r };
}

function throwItem(state: RunState, s: Soldier, slot: number, itemId: string, at: { x: number; y: number }): void {
  const b = state.balance;
  const g = b.grenade;
  const it = b.items;
  if (itemId === 'brood_inhibitor') deployMist(state, s.index, at.x, at.y);
  else if (itemId === 'deploy_plate') {
    const spot = clearSpot(state, at.x, at.y, 10); // 실내에서는 벽 밖의 빈자리에
    deployPlate(state, s, spot.x, spot.y);
  } else if (itemId === 'stealth_smoke') {
    // 은폐 연막탄: 떨어진 자리에 연막 구름 (연막 안 대원의 원거리 피해 감소, abilities.ts incomingDamageMul)
    state.squadFx.smokes.push({ x: at.x, y: at.y, radius: it.smokeRadius, left: it.smokeDuration, reduction: it.smokeReduction, conceal: true, owner: s.index, got: 0 });
    state.events.push({ type: 'smokeDeployed', x: at.x, y: at.y, radius: it.smokeRadius, duration: it.smokeDuration, conceal: true });
  } else {
    const alien = itemId === 'alien_grenade';
    const flash = itemId === 'flashbang';
    const grow = blastGrowth(state);
    const d = Math.max(1e-6, Math.hypot(at.x - s.x, at.y - s.y));
    state.projectiles.push({
      x: s.x,
      y: s.y,
      vx: ((at.x - s.x) / d) * g.speed,
      vy: ((at.y - s.y) / d) * g.speed,
      radius: 5,
      damage: 0,
      travelLeft: d, // 찍은 지점에 떨어져 터진다 (적을 지나쳐 날아가지 않는다)
      alive: true,
      kind: 'grenade',
      tier: s.tier,
      owner: s.index,
      pierceLeft: 0,
      hitIds: [],
      explode: flash
        ? { radius: throwRadius(state, itemId), damage: 0, flash: true, stopSec: it.flashStop * grow.flashStop, itemId }
        : {
            radius: throwRadius(state, itemId),
            damage: scaledDamage(state, g.damage * b.weaponTiers[s.tier].damageMul * grow.damage * (alien ? it.alienGrenadeDamageMul : 1)),
            push: it.push * (alien ? it.alienGrenadePushMul : 1),
            itemId,
          },
      itemId,
      eliteMul: 1,
      counted: false,
    });
  }
  const len = Math.hypot(at.x - s.x, at.y - s.y) || 1;
  s.faceX = (at.x - s.x) / len;
  s.faceY = (at.y - s.y) / len;
  startCooldown(state, s, itemId);
  s.itemBusy = it.throwBusy;
  s.burstLeft = 0;
  state.events.push({ type: 'itemUsed', index: s.index, itemId, slot, x: s.x, y: s.y, tx: at.x, ty: at.y });
}

/**
 * 소형 장비 사용 명령. 쓸 수 없으면 itemFailed 이벤트만 남긴다.
 * target: 투척 지점(사거리 밖이면 사거리 끝으로). null 이면 자동 대상. 구급 키트·자기 사용은 target 을 쓰지 않는다.
 */
export function useItem(state: RunState, s: Soldier, slot: number, target: { x: number; y: number } | null): boolean {
  const reason = itemBlockReason(state, s, slot, target === null);
  if (reason) {
    fail(state, s, slot, reason);
    return false;
  }
  const it = itemSlots(s)[slot];
  switch (it.kind) {
    case 'throw': {
      const at = target ?? autoThrowPoint(state, s, it.itemId);
      if (!at) return false; // itemBlockReason 이 이미 걸렀다
      throwItem(state, s, slot, it.itemId, clampThrow(state, s, it.itemId, at.x, at.y));
      return true;
    }
    case 'medkit': {
      const t = medkitPatient(state, s);
      if (!t) return false;
      s.itemAction = {
        kind: 'medkit',
        slot,
        itemId: it.itemId,
        target: t.index,
        phase: 'move',
        left: state.balance.items.medkitMoveMax,
        goalX: t.x,
        goalY: t.y,
      };
      updateMedkit(state, s, 0); // 자기 자신·이미 닿은 대상이면 바로 처치 시작
      return true;
    }
    case 'self': {
      const b = state.balance.items;
      let at: { x: number; y: number } = s;
      if (it.itemId === 'stun_device') {
        const e = stunTarget(state, s);
        if (!e) return false;
        suppressTarget(e);
        at = e;
      } else if (it.itemId === 'mimic_sensor') {
        scanAround(state, s);
      } else if (it.itemId === 'riot_shield' || it.itemId === 'carapace_shield') {
        const pushed = shieldSlam(state, s);
        state.events.push({ type: 'itemResult', index: s.index, itemId: it.itemId, x: s.x, y: s.y, pushed });
      } else if (it.itemId === 'thrust_pack') {
        startThrust(state, s);
      } else if (it.itemId === 'combat_stim') {
        s.invuln = Math.max(s.invuln, b.stimInvuln); // 전투 자극제: 자신만 잠시 무적
      } else {
        hasteSquad(state, b.hasteSec, b.reflexSpeedMul); // 반응 촉진제: 분대 전체가 빨라진다
      }
      startCooldown(state, s, it.itemId);
      s.itemBusy = b.throwBusy;
      state.events.push({ type: 'itemUsed', index: s.index, itemId: it.itemId, slot, x: s.x, y: s.y, tx: at.x, ty: at.y });
      return true;
    }
    default:
      return false;
  }
}

function cancel(state: RunState, s: Soldier, reason: ItemBlockReason): void {
  const a = s.itemAction;
  s.itemAction = null;
  if (a) fail(state, s, a.slot, reason);
}

/** 구급 키트 처치 진행: 대상에게 달려가 닿으면 medkitBusy 동안 처치하고, 끝나면 효과를 낸다 */
function updateMedkit(state: RunState, s: Soldier, dt: number): void {
  const a = s.itemAction;
  if (!a) return;
  if (s.state !== 'active') {
    s.itemAction = null; // 쓰러지거나 탔다 (알림 없음: 대원 상태 알림이 따로 있다)
    return;
  }
  if (s.carrying >= 0) return cancel(state, s, 'carrying');
  const t = state.squad[a.target];
  if (!t || !needsMedkit(state, t)) return cancel(state, s, 'noTarget');
  const it = state.balance.items;
  if (a.phase === 'move') {
    a.goalX = t.x;
    a.goalY = t.y;
    const reach = s.radius + t.radius + it.medkitReach;
    if (t === s || distSq(s.x, s.y, t.x, t.y) <= reach * reach) {
      a.phase = 'treat';
      a.left = it.medkitBusy;
      s.itemBusy = it.medkitBusy;
      s.burstLeft = 0;
    } else {
      a.left -= dt;
      if (a.left <= 0) cancel(state, s, 'tooFar');
    }
    return;
  }
  // 처치 중: 제자리에 선다
  a.goalX = s.x;
  a.goalY = s.y;
  a.left -= dt;
  if (a.left > 1e-9) return;
  s.itemAction = null;
  startCooldown(state, s, a.itemId);
  if (t.state === 'active') {
    const healed = cellsOn(state) ? healCells(state, t, state.balance.hpCells.medkitCells) : healSoldier(state, t, t.maxHp * it.medkitHealFrac);
    state.events.push({ type: 'itemResult', index: s.index, itemId: a.itemId, x: t.x, y: t.y, healed: Math.round(healed) });
    state.events.push({ type: 'squadHeal', index: t.index, x: t.x, y: t.y, radius: t.radius * 2 });
  } else {
    if (!t.stabilized) {
      t.stabilized = true;
      state.events.push({ type: 'soldierStabilized', index: t.index });
    }
    // 개량 공방 구급 키트 개량: 안정화와 함께 HP 30% 로 일으킨다. 기갑병은 개량이 없어도 일어난다
    if (!repairMech(state, t) && foundryOn(state, 'foundry:medkit-plus')) reviveSoldier(state, t, t.maxHp * state.balance.foundrySim.medkitReviveFrac);
  }
  state.events.push({ type: 'itemUsed', index: s.index, itemId: a.itemId, slot: a.slot, x: s.x, y: s.y, tx: t.x, ty: t.y });
}

/** 매 틱 장비 사용 진행 (쿨타임·사격 정지 시간 감소, 구급 키트 처치). 명령 적용 직후·분대 이동 전에 부른다 */
export function updateItems(state: RunState, dt: number): void {
  for (const s of state.squad) {
    for (const id in s.itemCooldowns) {
      const cd = s.itemCooldowns[id];
      if (cd.left > 0) cd.left = cd.left - dt < 1e-6 ? 0 : cd.left - dt;
    }
    if (s.itemBusy > 0) s.itemBusy = Math.max(0, s.itemBusy - dt);
    if (s.itemAction) updateMedkit(state, s, dt);
  }
  updateShields(state, dt);
  updateThrust(state, dt);
}
