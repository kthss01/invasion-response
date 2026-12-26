// 저장 형식 18 → 19: 병과가 네 종에서 일곱 종으로 늘었다 (19 문서 2.2). 잃는 것은 없다: 계급, 경험치, 기록, 유전자, 슈트는 그대로다.
// - 로켓 갈래를 더 많이 고른 중화기병은 로켓병(rocketeer)이 되고, 나머지는 기관총병(heavy)으로 남는다
// - 새 병과의 같은 계급표에 없는 능력은 빼고, 그 계급을 공짜로 다시 고른다 (격리하지 않는다)
// - 새 병과가 들 수 없는 총은 같은 무기 단계의 병과 기본 총이 된다
import { findAbility } from '../content/classes';
import { GUN_CRAFT_COST, findGun, gunAllowed, gunItemId, isGunId } from '../content/guns';
import type { ClassId, WeaponTier } from '../squad/contract';
import { CLASS_DEFAULT_GUN } from '../squad/contract';

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 형식 18의 중화기병이 2~6계급에서 고르던 두 갈래. 지금 표가 바뀌어도 옛 저장을 같은 뜻으로 읽게 얼려 둔다 */
const V18_ROCKET_LINE = new Set(['heavy_wide_blast', 'heavy_extra_rocket', 'heavy_corrode', 'heavy_shockwave', 'heavy_barrage']);
const V18_GUN_LINE = new Set(['heavy_spin_up', 'heavy_pinning_fire', 'heavy_ammo_belt', 'heavy_suppress', 'heavy_braced']);
/** 형식 18에는 있었고 19에서 사라진 능력 */
const V18_REMOVED = new Set([
  'assault_breach_fire', 'assault_dash', 'assault_hit_and_run', 'assault_quick_recover',
  'sniper_far_sight', 'sniper_priority', 'sniper_steady_hand',
  'support_ammo_share', 'support_field_command', 'support_morale', 'support_quick_care', 'support_shelter', 'support_target_share',
]);

function classOf(s: Json, abilities: readonly unknown[]): unknown {
  if (s.classId !== 'heavy') return s.classId;
  const picks = (line: ReadonlySet<string>): number => abilities.filter((a) => typeof a === 'string' && line.has(a)).length;
  return picks(V18_ROCKET_LINE) > picks(V18_GUN_LINE) ? 'rocketeer' : 'heavy';
}

/** 새 병과의 표에 있는 능력만 남긴다. 옮겨 간 능력 둘이 같은 계급에서 만나면 먼저 고른 것이 남는다. 처음 보는 ID 는 검증 단계가 격리하도록 둔다 */
function keptAbilities(abilities: readonly unknown[], classId: unknown, rank: number): unknown[] {
  const ranks = new Set<number>();
  return abilities.filter((id) => {
    if (typeof id !== 'string' || V18_REMOVED.has(id)) return false;
    const def = findAbility(id);
    if (!def) return true;
    if (def.classId !== classId || def.rank > rank || ranks.has(def.rank)) return false;
    ranks.add(def.rank);
    return true;
  });
}

function migrateSoldier(s: unknown, stock: (id: string) => void): unknown {
  if (!isObj(s) || !Array.isArray(s.abilities)) return s;
  const classId = classOf(s, s.abilities);
  const out: Json = { ...s, classId, abilities: keptAbilities(s.abilities, classId, typeof s.rank === 'number' ? s.rank : 0) };
  const lo = s.loadout;
  if (!isObj(lo) || !isGunId(lo.gun) || typeof classId !== 'string' || !(classId in CLASS_DEFAULT_GUN) || gunAllowed(lo.gun, classId as ClassId)) return out;
  const tier = (lo.weaponTier ?? 'conventional') as WeaponTier;
  // 재래식 기본 총은 누구에게나 있으므로 바꿔 끼우면 만든 총을 잃는다: 만들어 든 재래식 총은 창고로 돌려준다
  if (tier === 'conventional' && !findGun(lo.gun)?.standard) stock(gunItemId(lo.gun, tier));
  return { ...out, loadout: { ...lo, gun: CLASS_DEFAULT_GUN[classId as ClassId] } };
}

export function migrateClassesV19(c: Json): Json {
  const inventory: Json = isObj(c.inventory) ? { ...c.inventory } : {};
  const materials: Json = isObj(c.materials) ? { ...c.materials } : {};
  const num = (v: unknown): number => (typeof v === 'number' ? v : 0);
  const roster = Array.isArray(c.roster) ? c.roster.map((s) => migrateSoldier(s, (id) => (inventory[id] = num(inventory[id]) + 1))) : c.roster;
  // 재래식 카빈은 이제 무한 지급이다: 만들어 둔 재고는 제작 비용을 재료로 돌려준다
  const carbine = gunItemId('carbine', 'conventional');
  const spare = num(inventory[carbine]);
  delete inventory[carbine];
  if (spare > 0) for (const [m, v] of Object.entries(GUN_CRAFT_COST.conventional)) materials[m] = num(materials[m]) + (v ?? 0) * spare;
  return { ...c, roster, inventory, materials };
}
