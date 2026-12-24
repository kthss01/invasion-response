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
/** 단축키가 있는 대원 수 */
export const BAR_HOTKEYS = 6;

export interface ItemBarSlot {
  slot: number;
  itemId: string;
  name: string;
  description: string;
  kind: ItemUseKind;
  uses: number;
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
export function reasonText(reason: ItemBlockReason, kind: ItemUseKind): string {
  switch (reason) {
    case 'noSlot':
      return '소형 장비 없음';
    case 'unsupported':
      return '작전 중 사용이 아직 연결되지 않은 장비 [후속]';
    case 'empty':
      return '남은 횟수 없음';
    case 'down':
      return '쓰러져 있어 쓸 수 없음';
    case 'carrying':
      return '부상자를 업고 있어 쓸 수 없음';
    case 'busy':
      return '다른 장비를 쓰는 중';
    case 'extracted':
      return '수송기에 탑승함';
    case 'noTarget':
      return kind === 'medkit' ? '치료할 아군이 없음' : '사거리 안에 적이 없음';
    case 'interrupted':
      return '사용이 끊김';
    case 'tooFar':
      return '대상에게 닿지 못함';
  }
}

export function itemBarModel(state: RunState): ItemBarMember[] {
  return state.squad.map((s) => {
    const hotkey = s.index < BAR_HOTKEYS ? s.index + 1 : 0;
    const slots = itemSlots(s)
      .slice(0, BAR_SLOTS)
      .map((it): ItemBarSlot => {
        const item = findItem(it.itemId);
        const def = item && withCellText(item, state.launch.hpCells === true);
        const reason = itemBlockReason(state, s, it.slot, false);
        const inUse = s.itemAction !== null && s.itemAction.slot === it.slot;
        return {
          slot: it.slot,
          itemId: it.itemId,
          name: def?.name ?? it.itemId,
          description: def?.description ?? '',
          kind: it.kind,
          uses: s.itemUses[it.itemId] ?? 0,
          usable: reason === null,
          reason: reason ? reasonText(reason, it.kind) : null,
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
