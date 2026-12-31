// 대원 장비 표시 모델 (결정 67): 병영과 출격 준비가 함께 쓰는 선택지·막힌 이유·바꾸기 전후 수치. DOM 을 쓰지 않는다.
// 장착할 수 있는지는 메타 equipBlock 하나가 정한다(어댑터가 SoldierLoadoutView 로 넘긴다). 여기서는 판정하지 않는다.
import { soldierCells } from '../cells/soldierCells';
import { CLASS_NAMES } from '../../content/content';
import { BALANCE } from '../../content/balance';
import { DEFAULT_ARMOR, findItem } from '../../content/items';
import { GUN_TRAITS, findGun, gunItemId, gunTraits, type GunDef, type GunTrait } from '../../content/guns';
import { effectiveStats } from '../../meta';
import { squadGunStats } from '../../simulation/gunStats';
import type { SoldierRecord, WeaponTier } from '../../squad/contract';
import { gearAvailable, gunOptionBlocked, soldierGun, type BaseViewModel, type EquipChange, type LoadoutOption, type SoldierLoadoutView } from '../base/model';

export type LoadoutSlot = 'weapon' | 'armor' | 'item';
export const LOADOUT_SLOTS: readonly LoadoutSlot[] = ['weapon', 'armor', 'item'];
export const LOADOUT_SLOT_NAMES: Readonly<Record<LoadoutSlot, string>> = { weapon: '주무기', armor: '방어구', item: '소형 장비' };

/** 대원의 장비 선택지. 어댑터가 만든 것이 없으면(목업) 재고 표시에서 만든다 */
export function loadoutOf(vm: BaseViewModel, s: SoldierRecord): SoldierLoadoutView {
  return vm.loadouts?.[s.id] ?? mockLoadout(vm, s);
}

function mockLoadout(vm: BaseViewModel, s: SoldierRecord): SoldierLoadoutView {
  const gear = (id: string, name: string, desc: string, owned: number | null, equipped: boolean, change: EquipChange): LoadoutOption => {
    const left = owned === null ? null : Math.max(0, gearAvailable(vm, id, s.id));
    return { key: id, name, desc, stock: left, equipped, block: !equipped && left === 0 ? '재고 없음' : null, change };
  };
  const cur = s.loadout.items[0] ?? null;
  return {
    locked: null,
    weapon: (vm.gunOptions?.[s.id] ?? []).map((o) => ({
      key: `${o.gun}:${o.tier}`,
      name: o.name,
      desc: o.desc,
      stock: o.stock,
      equipped: o.equipped,
      block: gunOptionBlocked(o) ? (o.unlocked ? '재고 없음' : '연구 필요') : null,
      change: { slot: 'weapon', gun: o.gun, tier: o.tier },
    })),
    armor: vm.armors.map((a) => gear(a.id, a.name, a.desc, a.owned, s.loadout.armor === a.id, { slot: 'armor', id: a.id })),
    item: [
      emptyItemOption(cur === null),
      ...vm.items.map((g) => gear(g.id, g.name, g.desc, g.owned, cur === g.id, { slot: 'item', index: 0, id: g.id })),
    ],
    returnable: [],
  };
}

/** 소형 장비 칸을 비우는 선택지 */
export function emptyItemOption(equipped: boolean): LoadoutOption {
  return { key: '', name: '비움', desc: '소형 장비를 들지 않는다', stock: null, equipped, block: null, change: { slot: 'item', index: 0, id: null } };
}

/** 선택 칸(select) 한 줄 문구: 이름 (막힌 이유 또는 여유 수) */
export function optionLabel(o: LoadoutOption): string {
  if (o.block) return `${o.name} (${o.block})`;
  return o.stock === null || o.equipped ? o.name : `${o.name} (여유 ${o.stock})`;
}

/** 장비 카드 아래 줄 문구 */
export function optionState(o: LoadoutOption): string {
  if (o.equipped) return '장착 중';
  if (o.key === '' && !o.block) return '쓰던 것을 창고로';
  if (o.block) return o.block;
  return o.stock === null ? '기본 지급' : `여유 ${o.stock}`;
}

/** 선택지의 품목 그림 ID (결정 68의 공용 그림). 빈 칸은 null */
export function optionArtId(o: LoadoutOption): string | null {
  return o.change.slot === 'weapon' && o.change.gun ? gunItemId(o.change.gun, o.change.tier) : o.key || null;
}

/** 초점을 둔 선택지의 설명. 칸이 좁아 잘린 이유도 여기서 다 읽는다 */
export function optionDetail(o: LoadoutOption): string {
  return !o.equipped && o.block ? `${o.desc} — ${o.block}` : o.desc;
}

/** 지금 장착한 선택지 */
export function equippedOption(view: SoldierLoadoutView, slot: LoadoutSlot): LoadoutOption | undefined {
  return view[slot].find((o) => o.equipped);
}

/** 이 선택을 했을 때의 대원 (표시용 복사본) */
export function previewSoldier(s: SoldierRecord, change: EquipChange): SoldierRecord {
  const loadout = { ...s.loadout, items: s.loadout.items.slice() };
  switch (change.slot) {
    case 'weapon':
      loadout.gun = change.gun ?? soldierGun(s);
      loadout.weaponTier = change.tier;
      break;
    case 'armor':
      loadout.armor = change.id || DEFAULT_ARMOR;
      break;
    case 'item':
      if (change.id === null) loadout.items.splice(change.index, 1);
      else loadout.items[change.index] = change.id;
      break;
  }
  return { ...s, loadout };
}

export type StatKey = 'damage' | 'interval' | 'spread' | 'range' | 'magazine' | 'reload' | 'pierce' | 'maxHp' | 'defense' | 'shield' | 'mobility' | 'aim' | 'will';

export interface LoadoutStat {
  key: StatKey;
  label: string;
  /** 표시 문구 (단위 포함) */
  text: string;
  /** 비교용 값 */
  value: number;
  /** 클수록 나은가 */
  higherBetter: boolean;
}

const round = (v: number, d = 0): number => Math.round(v * 10 ** d) / 10 ** d;

/**
 * 장비로 정해지는 수치: 총기 × 단계, 방어구·소형 장비 효과. 작전 시뮬레이션(createSoldier·weapons)과 같은 표를 읽는다.
 * 능력과 개량 공방 효과는 넣지 않는다(화면에 그렇게 적는다).
 */
export function loadoutStats(s: SoldierRecord): LoadoutStat[] {
  const w = squadGunStats(BALANCE, soldierGun(s));
  const tier = BALANCE.weaponTiers[s.loadout.weaponTier];
  const eff = effectiveStats(s);
  const cells = soldierCells(s);
  let rangeMul = 1;
  let magazineMul = 1;
  for (const id of s.loadout.items) {
    rangeMul *= findItem(id)?.effect.rangeMul ?? 1;
    magazineMul *= findItem(id)?.effect.magazineMul ?? 1;
  }
  const damage = round(w.damage * tier.damageMul, 1);
  const interval = round(w.cooldown * tier.cooldownMul, 2);
  const magazine = Math.max(1, Math.round(w.magazine * magazineMul));
  const range = round(w.range * rangeMul);
  // 퍼짐: 조준 0 기준 흩어짐(rad)에 (1 − 조준/100) 을 곱한 값 → 도
  const spread = round(((w.spread * (1 - Math.min(100, eff.aim) / 100)) * 180) / Math.PI, 1);
  return [
    { key: 'damage', label: '피해', text: `${damage}${w.pellets > 1 ? `×${w.pellets}` : ''}`, value: damage * w.pellets, higherBetter: true },
    { key: 'interval', label: '간격', text: `${interval}초${w.burst > 1 ? ` ${w.burst}발` : ''}`, value: interval / Math.max(1, w.burst), higherBetter: false },
    { key: 'spread', label: '퍼짐', text: `${spread}°`, value: spread, higherBetter: false },
    { key: 'range', label: '사거리', text: String(range), value: range, higherBetter: true },
    { key: 'magazine', label: '탄창', text: `${magazine}발`, value: magazine, higherBetter: true },
    { key: 'reload', label: w.reloadPerRound ? '장전(발당)' : '장전', text: `${w.reloadTime}초`, value: w.reloadPerRound ? w.reloadTime * magazine : w.reloadTime, higherBetter: false },
    { key: 'pierce', label: '관통', text: String(w.pierce), value: w.pierce, higherBetter: true },
    // 체력 칸 규칙이면 방어구는 피해를 줄이지 않고 칸과 보호막을 준다
    ...(cells
      ? [
          { key: 'maxHp' as const, label: '체력', text: `${cells.cells}칸`, value: cells.cells, higherBetter: true },
          { key: 'shield' as const, label: '보호막', text: String(cells.shield), value: cells.shield, higherBetter: true },
        ]
      : [
          { key: 'maxHp' as const, label: '체력', text: String(eff.maxHp), value: eff.maxHp, higherBetter: true },
          { key: 'defense' as const, label: '방어', text: `${eff.defense}%`, value: eff.defense, higherBetter: true },
        ]),
    { key: 'mobility', label: '기동', text: String(eff.mobility), value: eff.mobility, higherBetter: true },
    { key: 'aim', label: '조준', text: String(eff.aim), value: eff.aim, higherBetter: true },
    { key: 'will', label: '의지', text: String(eff.will), value: eff.will, higherBetter: true },
  ];
}

export interface LoadoutStatDiff extends LoadoutStat {
  /** 바꾼 뒤 문구. 같으면 null */
  next: string | null;
  delta: 'up' | 'down' | null;
}

/** 지금 수치와 바꾼 뒤 수치를 나란히. 문구가 같으면 바뀌지 않은 것으로 본다 */
export function diffStats(from: SoldierRecord, to: SoldierRecord): LoadoutStatDiff[] {
  const after = loadoutStats(to);
  return loadoutStats(from).map((a, i) => {
    const b = after[i];
    if (a.text === b.text && a.label === b.label) return { ...a, next: null, delta: null };
    const same = Math.abs(a.value - b.value) < 1e-9;
    return { ...a, label: b.label, next: b.text, delta: same ? null : b.value > a.value === a.higherBetter ? 'up' : 'down' };
  });
}

/** 바뀐 수치만 한 줄로. 예: "피해 7 → 9.1 · 간격 1초 3발 → 0.9초 3발" */
export function changeText(from: SoldierRecord, to: SoldierRecord): string {
  return diffStats(from, to)
    .filter((d) => d.next !== null)
    .map((d) => `${d.label} ${d.text} → ${d.next}`)
    .join(' · ');
}

/** 창 머리의 상태 안내: 무엇이 되고 안 되는지 */
export function statusNote(s: SoldierRecord, view: SoldierLoadoutView): { tone: 'risk' | 'caution' | 'safe'; text: string } {
  if (view.locked) return { tone: 'risk', text: view.locked };
  if (s.status === 'wounded') return { tone: 'caution', text: `부상 — ${s.woundMissions}작전 뒤 복귀. 장비는 지금 바꿀 수 있다` };
  if (s.status === 'enhancing') return { tone: 'caution', text: '강화 작업 중 — 끝나야 출격한다. 장비는 지금 바꿀 수 있다' };
  return { tone: 'safe', text: '출격 가능' };
}

/** 병과 이름과 총 제한 설명 (고를 수 있는 총만 목록에 나온다) */
export function classNote(s: SoldierRecord): string {
  return `${CLASS_NAMES[s.classId]}이 쓸 수 있는 총만 나온다`;
}

/** 주무기 선택지를 총마다 한 묶음으로 (카드 하나 = 총 하나, 그 안의 단추 = 단계). 순서는 선택지 순서 그대로 */
export interface GunGroup {
  gun: GunDef;
  options: LoadoutOption[];
  /** 이 총을 들고 있다 */
  equipped: boolean;
}

export function gunGroups(s: SoldierRecord, options: readonly LoadoutOption[]): GunGroup[] {
  const out: GunGroup[] = [];
  for (const o of options) {
    if (o.change.slot !== 'weapon') continue;
    const gun = findGun(o.change.gun ?? soldierGun(s));
    if (!gun) continue;
    let group = out.find((x) => x.gun.id === gun.id);
    if (!group) out.push((group = { gun, options: [], equipped: false }));
    group.options.push(o);
    if (o.equipped) group.equipped = true;
  }
  return out;
}

/** 카드(총)를 가리켰을 때 미리 볼 선택지: 장착한 것 → 지금과 같은 단계 → 첫 선택지 */
export function groupOption(s: SoldierRecord, group: GunGroup): LoadoutOption | undefined {
  return group.options.find((o) => o.equipped) ?? group.options.find((o) => o.change.slot === 'weapon' && o.change.tier === s.loadout.weaponTier) ?? group.options[0];
}

/** 선택지의 단계 (주무기 선택지가 아니면 null) */
export function optionTier(o: LoadoutOption): WeaponTier | null {
  return o.change.slot === 'weapon' ? o.change.tier : null;
}

export interface GunTraitDiff {
  id: GunTrait;
  name: string;
  help: string;
  /** 지금 든 총의 막대 길이 0~1 */
  now: number;
  /** 가리킨 총의 막대 길이. 가리킨 것이 없거나 같은 총이면 now 와 같다 */
  next: number;
  delta: 'up' | 'down' | null;
}

/** 막대 길이가 이만큼은 달라야 늘었다·줄었다고 적는다 */
const TRAIT_EPS = 0.01;

/** 지금 든 총과 가리킨 총(to)의 다섯 가지 막대 (19 문서 3절). to 가 없으면 지금 총만 */
export function gunTraitDiff(from: SoldierRecord, to: SoldierRecord | null): GunTraitDiff[] {
  const a = gunTraits(soldierGun(from), from.loadout.weaponTier);
  const b = to ? gunTraits(soldierGun(to), to.loadout.weaponTier) : a;
  return GUN_TRAITS.map((t) => {
    const d = b[t.id] - a[t.id];
    return { ...t, now: a[t.id], next: b[t.id], delta: Math.abs(d) < TRAIT_EPS ? null : d > 0 ? 'up' : 'down' };
  });
}
