// 대원 총기 수치: 총기(결정 35) × 사격 방식(결정 38)을 합친 발사 수치.
// 계열 기본 총(돌격소총·펌프 산탄총·경기관총·저격총)은 balance.squadWeapons 의 계열 키(rifle·shotgun·mg·sniperRifle)를 쓰고,
// 나머지 총은 자기 키를 쓴다. 기본 방식이면 계열 수치 객체를 그대로 돌려준다(복사 없음 — 기존 동작·해시 유지).
import type { Balance, FireModeMods, SquadWeaponKind, SquadWeaponStats } from '../content/balance';
import { findGun } from '../content/guns';
import { MECH_GUN } from '../content/mech';
import type { FireMode, GunFamily, GunId } from '../squad/contract';

/** 총기 계열 → 표시·탄 종류 (= 계열 기본 총의 수치 키) */
const FAMILY_KIND: Readonly<Record<GunFamily, SquadWeaponKind>> = {
  rifle: 'rifle',
  shotgun: 'shotgun',
  mg: 'mg',
  sniper: 'sniperRifle',
};

/** 총기의 표시·탄 종류 (모르는 총은 소총) */
export function gunKind(gun: GunId): SquadWeaponKind {
  if (gun === MECH_GUN) return 'mg'; // 기갑병 기관포의 표시·탄 종류
  const def = findGun(gun);
  return def ? FAMILY_KIND[def.family] : 'rifle';
}

/** 총기의 계열 (모르는 총은 소총) */
export function gunFamily(gun: GunId): GunFamily {
  if (gun === MECH_GUN) return 'mg';
  return findGun(gun)?.family ?? 'rifle';
}

/** 총기 기본 수치 (사격 방식 보정 전) */
export function baseGunStats(balance: Balance, gun: GunId): SquadWeaponStats {
  return balance.squadWeapons[gun] ?? balance.squadWeapons[gunKind(gun)];
}

/** 사격 방식 보정 (기본 방식이거나 표에 없으면 null) */
export function fireModeMods(balance: Balance, gun: GunId, mode: FireMode): FireModeMods | null {
  return balance.gunModes[gun]?.[mode] ?? null;
}

// 합친 수치 캐시: 기본 수치 객체 → (보정 객체 → 합친 수치). 밸런스는 런 중에 바뀌지 않는다는 전제다.
const cache = new WeakMap<SquadWeaponStats, WeakMap<FireModeMods, SquadWeaponStats>>();

/** 기본 수치에 사격 방식 보정을 적용한다 */
export function applyFireMode(w: SquadWeaponStats, m: FireModeMods): SquadWeaponStats {
  let inner = cache.get(w);
  if (!inner) {
    inner = new WeakMap();
    cache.set(w, inner);
  }
  const hit = inner.get(m);
  if (hit) return hit;
  const out: SquadWeaponStats = {
    ...w,
    damage: w.damage * (m.damageMul ?? 1),
    cooldown: w.cooldown * (m.cooldownMul ?? 1),
    spread: w.spread * (m.spreadMul ?? 1),
    range: w.range * (m.rangeMul ?? 1),
    pierce: Math.max(0, w.pierce + (m.pierce ?? 0)),
    burst: m.burst ?? w.burst,
    burstInterval: m.burstInterval ?? w.burstInterval,
    pellets: m.pellets ?? w.pellets,
    cone: m.cone ?? w.cone,
  };
  if (m.burstSpreadStep !== undefined) out.burstSpreadStep = m.burstSpreadStep;
  if (m.heatRiseMul !== undefined) out.heatRiseMul = m.heatRiseMul;
  if (m.aimTime !== undefined) out.aimTime = m.aimTime;
  if (m.noSpin) delete out.spinUp;
  inner.set(m, out);
  return out;
}

/** 총기 × 사격 방식 발사 수치 */
export function gunModeStats(balance: Balance, gun: GunId, mode: FireMode): SquadWeaponStats {
  const w = baseGunStats(balance, gun);
  const m = fireModeMods(balance, gun, mode);
  return m ? applyFireMode(w, m) : w;
}
