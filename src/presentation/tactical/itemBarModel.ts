// 아이템 바 표시 모델 (분대 설계 12.4). 시뮬레이션 상태 → 대원별 소형 장비 칸. DOM 을 쓰지 않는 순수 함수라 테스트할 수 있다.
import { withCellText } from '../../content/cellText';
import { armorTierOf, type ArmorTier } from '../soldier/armorLook';
import { findItem } from '../../content/items';
import { itemBlockReason, itemSlots, type ItemBlockReason, type ItemUseKind } from '../../simulation/items';
import type { RunState } from '../../simulation/state';
import type { ClassId, RankIndex, WeaponTier } from '../../squad/contract';
import type { EnhancedMarks } from '../enhanced/marks';
import { marksOf } from '../enhanced/sources';
import type { SoldierLife } from '../squadView';

/** 대원당 바에 보이는 최대 칸 수 (단축키: 1~6 첫 칸, Shift+1~6 둘째 칸) */
export const BAR_SLOTS = 2;
/** 한 손으로 누르는 빠른 투척: Q 는 폭발물, E 는 섬광탄·연막탄·억제제·장갑판. 앞에 적은 장비를 먼저 던진다 (결정 94) */
export type QuickKey = 'Q' | 'E';
export const QUICK_ITEMS: Readonly<Record<QuickKey, readonly string[]>> = {
  Q: ['grenade', 'alien_grenade'],
  E: ['flashbang', 'stealth_smoke', 'brood_inhibitor', 'deploy_plate'],
};

/** 단축키가 있는 대원 수 */
export const BAR_HOTKEYS = 6;

export interface ItemBarSlot {
  slot: number;
  itemId: string;
  name: string;
  description: string;
  kind: ItemUseKind;
  /** 재사용까지 남은 초(올림)와 남은 비율 0~1 (칸 위로 돌아가는 가림막). 0 이면 준비됐다 */
  left: number;
  frac: number;
  /** Q·E 를 누르면 지금 이 칸을 던진다 */
  quick: QuickKey | '';
  /** 지금 누르면 쓸 수 있는가 (투척형은 지점을 찍을 수 있으면 true) */
  usable: boolean;
  /** 쓸 수 없는 이유 (툴팁 문구), 쓸 수 있으면 null */
  reason: string | null;
  /** 단축키 표시 ("1", "⇧1"), 없으면 "" */
  key: string;
  /** 구급 키트를 쓰러 가는 중·처치 중 */
  inUse: boolean;
}

export interface ItemBarMember {
  index: number;
  id: string;
  name: string;
  classId: ClassId;
  tier: WeaponTier;
  /** 초상용 계급·방어구 (HUD·병영과 같은 사람으로 보이게, 결정 57) */
  rank: RankIndex;
  armor: ArmorTier;
  /** 강화 병사 표시 (초상) */
  marks?: EnhancedMarks;
  life: SoldierLife;
  /** 단축키 번호 1~6 (없으면 0) */
  hotkey: number;
  slots: ItemBarSlot[];
}

/** 사용 불가 사유 → 툴팁 문구 */
export function reasonText(reason: ItemBlockReason, kind: ItemUseKind, left = 0, itemId = ''): string {
  switch (reason) {
    case 'noSlot':
      return '소형 장비 없음';
    case 'cooldown':
      return left > 0 ? `재사용까지 ${Math.ceil(left)}초` : '재사용 대기 중';
    case 'down':
      return '쓰러져 있어 쓸 수 없음';
    case 'carrying':
      return '부상자를 업고 있어 쓸 수 없음';
    case 'busy':
      return '다른 장비를 쓰는 중';
    case 'teamBusy':
      return '다른 대원이 처치하는 중';
    case 'extracted':
      return '수송기에 탑승함';
    case 'noTarget':
      return kind === 'medkit' ? '치료할 아군이 없음' : itemId === 'mimic_sensor' ? '둘레에 적이 없음' : kind === 'self' ? '제압할 대상이 없음' : '사거리 안에 적이 없음';
    case 'broken':
      return '방패를 들고 있지 않음';
    case 'interrupted':
      return '사용이 끊김';
    case 'tooFar':
      return '대상에게 닿지 못함';
  }
}

/**
 * 빠른 투척이 고를 칸: 준비된 것 중 앞 순서 장비, 같은 장비면 앞 대원. 준비된 것이 없으면 가장 먼저 준비될 칸과 못 쓰는 이유.
 * auto 면 자동 투척할 적이 있는지도 본다. 그런 장비가 없으면 null
 */
export function quickThrow(state: RunState, key: QuickKey, auto: boolean): { index: number; slot: number; reason: ItemBlockReason | null; left: number } | null {
  let best: { index: number; slot: number; reason: ItemBlockReason | null; left: number } | null = null;
  let bestScore = Infinity;
  const ids = QUICK_ITEMS[key];
  for (const s of state.squad) {
    for (const it of itemSlots(s)) {
      const order = ids.indexOf(it.itemId);
      if (order < 0) continue;
      const reason = itemBlockReason(state, s, it.slot, auto);
      const left = s.itemCooldowns[it.itemId]?.left ?? 0;
      const score = reason === null ? order : reason === 'cooldown' ? 100 + left : reason === 'noTarget' || reason === 'busy' ? 50 + order : 10000;
      if (score >= bestScore) continue;
      bestScore = score;
      best = { index: s.index, slot: it.slot, reason, left };
    }
  }
  return best;
}

export function itemBarModel(state: RunState): ItemBarMember[] {
  const next = (['Q', 'E'] as const).map((key) => ({ key, at: quickThrow(state, key, false) }));
  return state.squad.map((s) => {
    const hotkey = s.index < BAR_HOTKEYS ? s.index + 1 : 0;
    const slots = itemSlots(s)
      .slice(0, BAR_SLOTS)
      .map((it): ItemBarSlot => {
        const item = findItem(it.itemId);
        const def = item && withCellText(item, state.launch.hpCells === true);
        const reason = itemBlockReason(state, s, it.slot, false);
        const cd = s.itemCooldowns[it.itemId];
        const inUse = s.itemAction !== null && s.itemAction.slot === it.slot;
        return {
          slot: it.slot,
          itemId: it.itemId,
          name: def?.name ?? it.itemId,
          description: def?.description ?? '',
          kind: it.kind,
          left: Math.ceil(cd?.left ?? 0),
          frac: cd && cd.max > 0 ? cd.left / cd.max : 0,
          quick: next.find((n) => n.at?.index === s.index && n.at.slot === it.slot)?.key ?? '',
          usable: reason === null,
          reason: reason ? reasonText(reason, it.kind, cd?.left, it.itemId) : null,
          key: hotkey ? (it.slot === 0 ? String(hotkey) : `⇧${hotkey}`) : '',
          inUse,
        };
      });
    return { index: s.index, id: s.id, name: s.name, classId: s.classId, tier: s.tier, rank: s.rank, armor: armorTierOf(s.loadout.armor), marks: marksOf(s, state), life: s.state, hotkey, slots };
  });
}

/** 단축키 → (대원 index, 칸). Digit1~6 / Numpad1~6, Shift 면 둘째 칸. 해당 없으면 null */
export function hotkeySlot(code: string, shift: boolean): { index: number; slot: number } | null {
  const m = /^(?:Digit|Numpad)([1-6])$/.exec(code);
  if (!m) return null;
  return { index: Number(m[1]) - 1, slot: shift ? 1 : 0 };
}
