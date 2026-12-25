// 대원 강화(버프) 표시 판정 (결정 45, 분대 설계 12.10 "강화가 켜진 대원은 초상화와 발밑에 작은 표시").
// 판정은 모두 시뮬레이션 상태를 읽는다: 야전 지휘 = inFieldCommand, 방호 자극제 = inCombatStim,
// 사기 진작 = squadFx.moraleLeft > 0 (활동 중 대원에게만). 표시 전용이며 상태를 바꾸지 않는다.
import { inCombatStim, inFieldCommand } from '../simulation/abilities';
import type { RunState, Soldier } from '../simulation/state';

export type BuffKind = 'command' | 'stim' | 'morale';

/** 강화 종류별 이름·설명·표시 색 (초상 배지·발밑 표시 공용) */
export const BUFF_INFO: Record<BuffKind, { name: string; description: string; color: string }> = {
  command: { name: '야전 지휘', description: '의무병 근처: 연사·조준 증가', color: '#6cf08a' },
  stim: { name: '방호 자극제', description: '연사 증가·장전 단축', color: '#ffb547' }, // 캠페인(체력 칸 규칙)의 이름 (content/cellText.ts)
  morale: { name: '사기 진작', description: '동료가 쓰러지거나 1칸만 남음: 피해 증가·받는 피해 감소', color: '#ffd166' },
};

export const BUFF_ORDER: readonly BuffKind[] = ['command', 'stim', 'morale'];

/** 이 대원에게 지금 켜진 강화 (표시 순서 고정) */
export function soldierBuffs(state: RunState, s: Soldier): BuffKind[] {
  if (s.state !== 'active') return [];
  const out: BuffKind[] = [];
  if (inFieldCommand(state, s)) out.push('command');
  if (inCombatStim(state, s)) out.push('stim');
  if (state.squadFx.moraleLeft > 0) out.push('morale');
  return out;
}
