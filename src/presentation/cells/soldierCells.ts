// 기지 화면의 대원 체력 칸 (설계 17). 출격 데이터(메타 toDeployed: 피로·기갑병 포함)를 전투와 같은 계산(content/cellFit.ts)에 넣는다.
// 캠페인에서 칸 규칙이 꺼져 있으면(content/campaignRules.ts) 모두 null 을 돌려주고, 화면은 지금까지의 수치를 보인다.
import './cellPips.css';
import { BALANCE } from '../../content/balance';
import { bodyCellCount, cellFit } from '../../content/cellFit';
import { cellRules, everyNth } from '../../content/cellText';
import { toDeployed } from '../../meta';
import type { SoldierRecord } from '../../squad/contract';
import { cellText } from '../cellsView';

export interface SoldierCellsView {
  cells: number;
  shield: number;
}

function fit(s: SoldierRecord): SoldierCellsView {
  const d = toDeployed(s);
  return cellFit(BALANCE.hpCells, { maxHp: d.maxHp, gear: d.mech ? [] : [d.loadout.armor, ...d.loadout.items], suit: d.mech?.suit });
}

/** 지금 출격하면 갖는 칸과 보호막. 첫 스토리 작전의 덤(ease)은 작전마다 달라 넣지 않는다 */
export function soldierCells(s: SoldierRecord): SoldierCellsView | null {
  return cellRules() ? fit(s) : null;
}

/** 저장된 최대 체력만으로 본 칸 (장비가 없는 구조 후보) */
export function bodyCellsText(maxHp: number): string {
  return `${bodyCellCount(BALANCE.hpCells, maxHp)}칸`;
}

/** 방어(%)가 칸 규칙에서 하는 일. 방어가 없으면 null. 기갑병은 슈트의 방어를 더한다 */
export function guardText(s: SoldierRecord): string | null {
  const suit = s.enhance?.mech?.suit;
  const cut = s.defense / 100 + (suit ? BALANCE.mech.suits[suit as 1 | 2 | 3].armor : 0);
  return cut > 0 ? `맞을 공격을 ${everyNth(cut)} 막는다` : null;
}

/** 칸 그림: 초록 칸, 흰 보호막, 칸 수. 색과 모양은 전투 카드(hud/cellBar.css)와 같다 */
export function cellPips(v: SoldierCellsView): HTMLElement {
  const root = document.createElement('span');
  root.className = 'cell-pips';
  root.setAttribute('role', 'img');
  root.title = cellText({ n: v.cells, max: v.cells, shield: v.shield });
  root.setAttribute('aria-label', root.title);
  for (let i = 0; i < v.cells; i++) root.append(document.createElement('i'));
  for (let i = 0; i < v.shield; i++) root.append(document.createElement('b'));
  return root;
}
