// 작전 중 분대 초상화 HUD(결정 29, 02-squad-system.md 11.1)의 뷰 모델: 런 상태 → 카드 표시 값.
// 읽기 전용. DOM 을 모르므로 단위 테스트할 수 있다. 작전 중 레벨업은 없으므로(결정 26) "레벨" = 계급.
import { CLASS_NAMES, CLASS_SHORT, CLASS_WEAPON_NAMES, RANK_NAMES } from '../../content/content';
import { findAbility } from '../../content/classes';
import { findItem } from '../../content/items';
import type { RunState, Soldier, SoldierState } from '../../simulation/state';
import type { ClassId, RankIndex, WeaponTier } from '../../squad/contract';
import { readAmmo, type AmmoView } from '../squadPoseInput';

/** 카드 하나에 보이는 능력 최대 개수 */
export const MAX_ABILITY_ICONS = 4;

export interface AbilityIcon {
  id: string;
  /** 아이콘 글자 (아이콘 그림이 생기기 전 임시: 이름 첫 글자) */
  glyph: string;
  name: string;
  description: string;
  /** 쿨다운이 있는 능력이면 준비된 비율 0~1 (1 = 준비), 수동(지속) 능력이면 null */
  ready: number | null;
}

export interface ItemCount {
  id: string;
  name: string;
  uses: number;
}

export interface SquadBarMember {
  id: string;
  name: string;
  nickname: string | null;
  classId: ClassId;
  className: string;
  classShort: string;
  rank: RankIndex;
  rankName: string;
  officer: boolean;
  tier: WeaponTier;
  weaponName: string;
  life: SoldierState;
  hp: number;
  maxHp: number;
  leader: boolean;
  /** 업힌 대원이면 업은 대원 이름 */
  carrierName: string | null;
  /** 업고 있는 대원 이름 */
  carryingName: string | null;
  /** 쓰러짐·업힘일 때 남은 출혈 초 */
  bleedLeft: number;
  stabilized: boolean;
  ammo: AmmoView | null;
  abilities: AbilityIcon[];
  items: ItemCount[];
  kills: number;
}

/** 분대장: 계급이 가장 높은 활동 가능 대원(동률이면 출격 순서가 앞선 대원) — app/squadDraw.ts 와 같은 규칙 */
export function leaderIndex(squad: readonly Soldier[]): number {
  let best = -1;
  for (const m of squad) {
    if (m.state === 'dead' || m.state === 'extracted') continue;
    if (best < 0 || m.rank > squad[best].rank) best = m.index;
  }
  return best;
}

function nicknameOf(s: Soldier): string | null {
  const n = (s as Soldier & { nickname?: string }).nickname;
  return typeof n === 'string' && n.length > 0 ? n : null;
}

/** 병과 보조 행동(쿨다운): 중화기병 로켓, 지원병 회복 */
function kitIcon(state: RunState, s: Soldier): AbilityIcon | null {
  const k = state.balance.classKits;
  if (s.classId === 'heavy') {
    const total = k.rocket.interval;
    return { id: 'kit_rocket', glyph: '로', name: '로켓', description: `밀집한 적에게 로켓을 쏜다 (재사용 ${total}초)`, ready: readyOf(s.kitTimer, total) };
  }
  if (s.classId === 'support') {
    const total = k.heal.interval * s.mods.healIntervalMul;
    return { id: 'kit_heal', glyph: '치', name: '분대 회복', description: `주변 대원의 HP를 회복한다 (재사용 ${Math.round(total * 10) / 10}초)`, ready: readyOf(s.kitTimer, total) };
  }
  return null;
}

function readyOf(left: number, total: number): number {
  if (total <= 0) return 1;
  return Math.max(0, Math.min(1, 1 - left / total));
}

/** 능력 아이콘: 쿨다운 행동이 먼저, 나머지는 높은 계급 능력부터 최대 4개 */
export function abilityIcons(state: RunState, s: Soldier): AbilityIcon[] {
  const out: AbilityIcon[] = [];
  const kit = kitIcon(state, s);
  if (kit) out.push(kit);
  const defs = s.abilities
    .map((id) => findAbility(id))
    .filter((a): a is NonNullable<typeof a> => !!a)
    .sort((a, b) => b.rank - a.rank);
  for (const a of defs) {
    if (out.length >= MAX_ABILITY_ICONS) break;
    out.push({ id: a.id, glyph: a.name.charAt(0), name: a.name, description: a.description, ready: null });
  }
  return out;
}

function itemCounts(s: Soldier): ItemCount[] {
  const out: ItemCount[] = [];
  for (const [id, uses] of Object.entries(s.itemUses)) out.push({ id, name: findItem(id)?.name ?? id, uses });
  return out;
}

export function squadBarModel(state: RunState): SquadBarMember[] {
  const leader = leaderIndex(state.squad);
  return state.squad.map((s) => {
    const carrier = s.carriedBy >= 0 ? state.squad[s.carriedBy] : null;
    const carried = s.carrying >= 0 ? state.squad[s.carrying] : null;
    return {
      id: s.id,
      name: s.name,
      nickname: nicknameOf(s),
      classId: s.classId,
      className: CLASS_NAMES[s.classId],
      classShort: CLASS_SHORT[s.classId],
      rank: s.rank,
      rankName: RANK_NAMES[s.rank],
      officer: s.rank >= 4,
      tier: s.tier,
      weaponName: CLASS_WEAPON_NAMES[s.classId],
      life: s.state,
      hp: s.hp,
      maxHp: s.maxHp,
      leader: s.index === leader,
      carrierName: carrier ? carrier.name : null,
      carryingName: carried ? carried.name : null,
      bleedLeft: s.state === 'downed' || s.state === 'carried' ? s.bleed : 0,
      stabilized: s.stabilized,
      ammo: readAmmo(s),
      abilities: abilityIcons(state, s),
      items: itemCounts(s),
      kills: s.kills,
    };
  });
}
