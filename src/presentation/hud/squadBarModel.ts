// 작전 중 분대 초상화 HUD(결정 29, 02-squad-system.md 11.1)의 뷰 모델: 런 상태 → 카드 표시 값.
// 읽기 전용. DOM 을 모르므로 단위 테스트할 수 있다. 작전 중 레벨업은 없으므로(결정 26) "레벨" = 계급.
import { armorTierOf } from '../soldier/armorLook';
import { CLASS_NAMES, CLASS_SHORT, CLASS_WEAPON_NAMES, RANK_NAMES } from '../../content/content';
import { HUD_ABILITY_SLOTS, hudAbilities, type AbilityDef } from '../../content/classes';
import { findItem } from '../../content/items';
import { findPsiAbility, type PsiAbilityDef } from '../../content/psi';
import { MECH_GUN, MECH_GUN_NAME, MECH_NAME, MECH_SHORT } from '../../content/mech';
import { COMMAND_ORDERS, type CommandOrderId } from '../../content/commandOrders';
import { combatRole, type CombatRole } from '../../content/roles';
import { commandingIndex } from '../../simulation/commandOrder';
import { inSuit } from '../../simulation/mech';
import { rankBonus } from '../../simulation/squad';
import type { RunState, Soldier, SoldierState } from '../../simulation/state';
import type { AbilityHudState, ClassId, RankIndex, WeaponTier } from '../../squad/contract';
import { findGun } from '../../content/guns';
import { readAmmo, type AmmoView } from '../squadPoseInput';
import { soldierBuffs, type BuffKind } from '../squadBuffs';
import { cellAbilityText } from '../../content/cellText';
import { cellsOn } from '../../simulation/healthCells';
import { conditionOf, type PortraitSubject } from '../portrait/portrait';
import { marksOf } from '../enhanced/sources';

/** 카드 하나에 보이는 능력 최대 개수 (메타 classes.ts) */
export const MAX_ABILITY_ICONS = HUD_ABILITY_SLOTS;

export interface AbilityIcon {
  id: string;
  /** 자체 픽셀 아이콘 ID (07 문서 9.1, classes.ts AbilityDef.icon) */
  icon: string;
  /** 아이콘 그림이 없을 때 대신 쓰는 글자 (이름 첫 글자) */
  glyph: string;
  name: string;
  description: string;
  kind: 'passive' | 'cooldown' | 'perMission';
  /** 쿨다운 능력이면 준비된 비율 0~1 (1 = 준비), 아니면 null */
  ready: number | null;
  /** 작전당 횟수 능력의 남은 횟수, 아니면 null */
  uses: number | null;
  /** 지속 효과가 켜져 있는 동안 남은 초 (0 = 꺼짐) */
  activeLeft: number;
  /** 쌓이는 능력의 중첩 수 (없으면 0) */
  stacks: number;
  /** 쌓이는 능력의 최대 중첩 (쌓이지 않으면 0). 선봉 10, 가속 사격 3단계 (결정 54) */
  stackMax: number;
}

export interface ItemCount {
  id: string;
  name: string;
  /** 재사용까지 남은 초 (올림). 0 이면 준비됐다 */
  left: number;
}

/** 지휘하는 대원의 카드에 보이는 지휘 명령 (18 문서 4절) */
export interface OrderBadge {
  id: CommandOrderId;
  name: string;
  /** abilityIcons 의 아이콘 ID */
  icon: string;
  /** 언제 나가고 무엇을 하는가 (툴팁) */
  text: string;
  /** 다음 명령이 준비된 비율 0~1. 1 이면 조건이 맞기를 기다린다 */
  ready: number;
  /** 명령이 걸려 있는 동안 남은 비율 0~1 (0 = 걸려 있지 않다) */
  active: number;
  /** 지휘 대행인가 (갈매기가 한 줄이다) */
  acting: boolean;
}

/** 명령마다의 카드 아이콘 (abilityIcons.ts 의 그림) */
const ORDER_ICON: Record<CommandOrderId, string> = { order_charge: 'sprint', order_fire: 'burst', order_focus: 'crosshair', order_hold: 'heart', order_cover: 'shield', order_link: 'brain' };

/** 지금 지휘하는 대원이 내릴 명령과 그 진행. 지휘 명령이 없는 런이면 null */
function orderBadge(state: RunState, s: Soldier): OrderBadge | null {
  const c = state.command;
  if (!c || c.index !== s.index) return null;
  const role = combatRole({ classId: s.classId, mech: inSuit(s), psi: s.psi });
  const def = role && COMMAND_ORDERS[role];
  if (!def) return null;
  return {
    id: def.id,
    name: def.name,
    icon: ORDER_ICON[def.id],
    text: `${def.when}: ${def.text}`,
    ready: c.order ? 0 : readyOf(c.cooldownLeft, c.cooldownMax),
    active: c.order && c.total > 0 ? Math.max(0, Math.min(1, c.left / c.total)) : 0,
    acting: c.acting,
  };
}

export interface SquadBarMember {
  id: string;
  name: string;
  nickname: string | null;
  classId: ClassId;
  className: string;
  classShort: string;
  /** 전투에서 드러나는 직업: 기갑·감응은 병과표의 색이 따로다 (18 문서 0절 9). 신병은 null */
  role: CombatRole | null;
  rank: RankIndex;
  rankName: string;
  officer: boolean;
  tier: WeaponTier;
  weaponName: string;
  life: SoldierState;
  hp: number;
  maxHp: number;
  /** 체력 칸 규칙이 켜진 런의 보호막 수 (hp·maxHp 가 칸 수다). 꺼진 런이면 null */
  shield: number | null;
  leader: boolean;
  /** 지금 지휘하는 대원이면 지휘 보너스 설명 (툴팁), 아니면 null */
  command: string | null;
  /** 지금 지휘하는 대원이면 지휘 명령의 진행, 아니면 null */
  order: OrderBadge | null;
  /** 업힌 대원이면 업은 대원 이름 */
  carrierName: string | null;
  /** 업고 있는 대원 이름 */
  carryingName: string | null;
  /** 쓰러짐·업힘일 때 남은 출혈 초 */
  bleedLeft: number;
  stabilized: boolean;
  /** 슈트를 입은 채 쓰러진 기갑병의 안내 (업을 수 없다: 일으키거나 대원만 빼낸다). 아니면 null */
  mechDown: string | null;
  ammo: AmmoView | null;
  abilities: AbilityIcon[];
  items: ItemCount[];
  kills: number;
  /** 초상 대상: 얼굴 시드(id)·계급장·체력 상태(반창고·피 흘림·쓰러짐)·강화 테두리 */
  portrait: PortraitSubject;
  /** 켜진 강화: 야전 지휘·전투 자극제·사기 진작 (분대 설계 12.10, 시뮬레이션 판정) */
  buffs: BuffKind[];
}

/** 지휘 보너스 설명: 지금 실제로 걸리는 값 (개량 공방 보정과 지휘 대행의 몫까지, squad.ts rankBonus). 소수는 첫째 자리까지 */
function commandText(state: RunState, rank: RankIndex): string | null {
  const acting = state.command?.acting === true;
  const b = rankBonus(state, rank);
  if (!b) return acting ? '지휘 대행: 장교가 아니어서 계급 보너스는 없고 명령만 내린다' : null;
  const n = (v: number): number => Math.round(v * 10) / 10;
  return `${acting ? '지휘 대행' : '분대장 지휘'}: 분대 조준 +${n(b.aim)}, 의지 +${n(b.will)}, 출혈 시간 +${n(b.bleedOutSec)}초 (${acting ? '대행이' : '분대장이'} 활동 중일 때)`;
}

function nicknameOf(s: Soldier): string | null {
  return s.nickname ? s.nickname : null;
}

function readyOf(left: number, total: number): number {
  if (total <= 0) return 1;
  return Math.max(0, Math.min(1, 1 - left / total));
}

/** 시뮬레이션의 능력 실시간 상태 (결정 31, 계약 AbilityHudState). 아직 없으면 빈 배열 */
function abilityStatesOf(s: Soldier): readonly AbilityHudState[] {
  const v = (s as Soldier & { abilityStates?: AbilityHudState[] }).abilityStates;
  return Array.isArray(v) ? v : [];
}

/**
 * 시뮬레이션에 능력 상태가 아직 없을 때의 대체: 병과 보조 행동(중화기 로켓·지원 회복)은 kitTimer 로 쿨다운을 보인다.
 * 병과 1계급 능력(로켓 발사기·의무 장비)과 같은 행동이다.
 */
function kitReady(state: RunState, s: Soldier): number | null {
  const k = state.balance.classKits;
  if (s.classId === 'heavy') return readyOf(s.kitTimer, k.rocket.interval);
  if (s.classId === 'support') return readyOf(s.kitTimer, k.heal.interval * s.mods.healIntervalMul);
  return null;
}

/** 병과 보조 행동 아이콘 (그 행동의 1계급 능력을 아직 갖지 않은 대원용) */
function kitIcon(state: RunState, s: Soldier): AbilityIcon | null {
  const k = state.balance.classKits;
  const ready = kitReady(state, s);
  if (ready === null) return null;
  const heavy = s.classId === 'heavy';
  return {
    id: heavy ? 'kit_rocket' : 'kit_heal',
    icon: heavy ? 'rocket' : 'medic',
    glyph: heavy ? '로' : '치',
    name: heavy ? '로켓' : '분대 회복',
    description: heavy ? `밀집한 적에게 로켓을 쏜다 (${k.rocket.interval}초마다)` : cellsOn(state) ? cellAbilityText('support_medic_kit')!.description : `주변 대원의 HP를 회복한다 (${k.heal.interval}초마다)`,
    kind: 'cooldown',
    ready,
    uses: null,
    activeLeft: 0,
    stacks: 0,
    stackMax: 0,
  };
}

const KIT_ABILITY: Partial<Record<ClassId, string>> = { heavy: 'heavy_rocket_launcher', support: 'support_medic_kit' };

/** 쌓이는 능력의 최대 중첩 (시뮬레이션 abilities.ts 와 같은 값) */
export function stackMaxOf(state: RunState, id: string): number {
  if (id === 'assault_spearhead') return state.balance.abilityFx.spearhead.maxStacks;
  if (id === 'heavy_spin_up') return 3; // 가속 사격 단계 0~3 (abilities.ts: floor(sustain × 3))
  return 0;
}

function iconOf(state: RunState, s: Soldier, a: AbilityDef | PsiAbilityDef, live: AbilityHudState | undefined): AbilityIcon {
  const t = a.trigger;
  const cellText = cellsOn(state) ? cellAbilityText(a.id) : null; // 체력 칸 규칙에서 달라지는 능력 글 (설계 17)
  let ready: number | null = null;
  let uses: number | null = null;
  if (t.kind === 'cooldown') {
    if (live && live.cooldownMax > 0) ready = readyOf(live.cooldownLeft, live.cooldownMax);
    else if (KIT_ABILITY[s.classId] === a.id) ready = kitReady(state, s) ?? 1;
    else ready = 1;
  } else if (t.kind === 'perMission') {
    uses = live?.usesLeft ?? t.uses;
  }
  return {
    id: a.id,
    icon: a.icon,
    glyph: a.name.charAt(0),
    name: cellText?.name ?? a.name,
    description: cellText?.description ?? a.description,
    kind: t.kind,
    ready,
    uses,
    activeLeft: live?.activeLeft ?? 0,
    stacks: live?.stacks ?? 0,
    stackMax: stackMaxOf(state, a.id),
  };
}

/** 능력 아이콘: 메타의 hudAbilities 순서(쿨다운·횟수 먼저, 계급 높은 순 → 패시브)로 최대 4개. 감응병은 감응 능력이 앞에 더 붙는다 */
export function abilityIcons(state: RunState, s: Soldier): AbilityIcon[] {
  const live = abilityStatesOf(s);
  const out: AbilityIcon[] = [];
  for (const id of s.psi?.abilities ?? []) out.push(iconOf(state, s, findPsiAbility(id)!, live.find((x) => x.id === id)));
  const max = MAX_ABILITY_ICONS + out.length;
  const kitId = s.mech ? undefined : KIT_ABILITY[s.classId]; // 기갑병은 병과 보조 행동을 하지 않는다
  if (kitId && !s.abilities.includes(kitId)) {
    const kit = kitIcon(state, s);
    if (kit) out.push(kit);
  }
  for (const a of hudAbilities(s.abilities)) {
    if (out.length >= max) break;
    out.push(iconOf(state, s, a, live.find((x) => x.id === a.id)));
  }
  return out;
}

function itemCounts(s: Soldier): ItemCount[] {
  const out: ItemCount[] = [];
  for (const [id, cd] of Object.entries(s.itemCooldowns)) out.push({ id, name: findItem(id)?.name ?? id, left: Math.ceil(cd.left) });
  return out;
}

/** 지금 일으키는 손이 닿아 있는가: 곁의 의무병(규칙 rescuers 와 같은 거리)이나 덮고 있는 수리 안개 */
function repairing(state: RunState, d: Soldier): boolean {
  const sq = state.balance.squad;
  const reach = sq.stabilizeReach + d.radius - sq.soldierRadius;
  const near = (x: number, y: number, r: number): boolean => (x - d.x) ** 2 + (y - d.y) ** 2 <= r * r;
  if (state.squad.some((s) => s.state === 'active' && s.classId === 'support' && !s.mech && near(s.x, s.y, reach))) return true;
  return (state.mechFx?.mists ?? []).some((z) => z.left > 0 && near(z.x, z.y, z.radius));
}

/** 쓰러진 기갑병: 진행 중인 일(일으키기·빼내기)과 진행률, 아무 일도 없으면 일으킬 수 있는지 */
function mechDownText(state: RunState, s: Soldier): string | null {
  const m = s.mech;
  if (!m || m.lost || s.state !== 'downed') return null;
  if (m.hatch > 0) return `빼내는 중 ${Math.floor(m.hatch * 100)}%`;
  // 일으키다 떠나도 진행은 남는다 (검토 28번): 손이 떠났으면 "중"을 뺀다
  if (m.repair > 0) return `${repairing(state, s) ? '수리 중' : '수리'} ${Math.floor(m.repair * 100)}%`;
  return m.repairsLeft > 0 ? '슈트 멈춤 · 수리 필요' : '슈트 멈춤 · 빼내야 함';
}

/** 감응병의 병과표. 병과는 그대로 남으므로(능력도 함께 쓴다) 풀이에는 둘을 함께 적는다 */
const PSI_NAME = '감응병';
const PSI_SHORT = '감응';

export function squadBarModel(state: RunState): SquadBarMember[] {
  // 지금 지휘하는 대원: 분대장, 쓰러지면 지휘 대행, 이어받는 중이면 -1. 지휘 승계가 없는 런에서는 쓰러져도 분대장의 표식이 남는다
  const leader = commandingIndex(state);
  return state.squad.map((s) => {
    const buffs = soldierBuffs(state, s); // 야전 지휘·전투 자극제·사기 진작 (시뮬레이션 판정, 12.10)
    const carrier = s.carriedBy >= 0 ? state.squad[s.carriedBy] : null;
    const carried = s.carrying >= 0 ? state.squad[s.carrying] : null;
    return {
      id: s.id,
      name: s.name,
      nickname: nicknameOf(s),
      classId: s.classId,
      className: s.mech ? MECH_NAME : s.psi ? `${PSI_NAME} · ${CLASS_NAMES[s.classId]}` : CLASS_NAMES[s.classId],
      classShort: s.mech ? MECH_SHORT : s.psi ? PSI_SHORT : CLASS_SHORT[s.classId],
      role: combatRole({ classId: s.classId, mech: s.mech, psi: s.psi }),
      rank: s.rank,
      rankName: RANK_NAMES[s.rank],
      officer: s.rank >= 4,
      tier: s.tier,
      weaponName: s.gun === MECH_GUN ? MECH_GUN_NAME : (findGun(s.gun)?.name ?? CLASS_WEAPON_NAMES[s.classId]),
      life: s.state,
      hp: s.hp,
      maxHp: s.maxHp,
      shield: s.cells ? s.cells.shield : null,
      leader: s.index === leader,
      command: s.index === leader ? commandText(state, s.rank) : null,
      order: orderBadge(state, s),
      carrierName: carrier ? carrier.name : null,
      carryingName: carried ? carried.name : null,
      bleedLeft: s.state === 'downed' || s.state === 'carried' ? s.bleed : 0,
      stabilized: s.stabilized,
      mechDown: mechDownText(state, s),
      ammo: readAmmo(s, state.balance),
      abilities: abilityIcons(state, s),
      items: itemCounts(s),
      kills: s.kills,
      portrait: { id: s.id, rank: s.rank, condition: conditionOf(s.state, s.hp, s.maxHp), buffed: buffs.length > 0, armor: armorTierOf(s.loadout.armor), marks: marksOf(s, state), ...(state.launch.squad[s.index]?.tired ? { tired: true } : {}) },
      buffs,
    };
  });
}

/** 능력 표시값의 직전 프레임 기록 (발동 감지용) */
export interface AbilitySnapshot {
  ready: number | null;
  uses: number | null;
  activeLeft: number;
  stacks: number;
}

export function snapshotOf(a: AbilityIcon): AbilitySnapshot {
  return { ready: a.ready, uses: a.uses, activeLeft: a.activeLeft, stacks: a.stacks };
}

/** 최대 중첩을 모를 때의 기본값 (선봉) */
const STACK_MAX = 10;

/**
 * 능력 발동 감지: 시뮬레이션 abilityStates 의 변화로 판단한다(이벤트는 HUD 갱신 전에 비워지므로).
 * 쿨다운이 준비 → 다시 돌기 시작, 횟수 감소, 지속 효과 시작, 최대 중첩 도달.
 */
export function detectTrigger(prev: AbilitySnapshot | undefined, cur: AbilityIcon): boolean {
  if (!prev) return false;
  if (prev.ready !== null && cur.ready !== null && prev.ready >= 0.95 && cur.ready < 0.5) return true;
  if (prev.uses !== null && cur.uses !== null && cur.uses < prev.uses) return true;
  if (prev.activeLeft <= 0 && cur.activeLeft > 0) return true;
  // 쌓이는 능력이 최대 중첩에 이르면 발동으로 본다 (선봉 10, 가속 사격 3단계)
  const max = cur.stackMax > 0 ? cur.stackMax : STACK_MAX;
  if (prev.stacks < max && cur.stacks >= max) return true;
  return false;
}
