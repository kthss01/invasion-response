// 분대 카드의 체력 칸과 보호막 (설계 docs/design/17-health-cells.md). 칸 규칙이 켜진 런에서 체력 막대 자리를 대신한다.
// 전장 발밑 표시(../cellsView.ts)와 같은 색·모양이고, 탄약 칸보다 키가 크다. 숫자는 카드 설명(title)에만 둔다.
import './cellBar.css';
import { cellText } from '../cellsView';

/** 칸이나 보호막이 바뀌었을 때만 다시 만든다. 바꿨으면 true */
export function renderCellBar(bar: HTMLElement, hp: number, maxHp: number, shield: number): boolean {
  const key = `${hp}/${maxHp}/${shield}`;
  const prev = bar.dataset.cells;
  if (prev === key) return false;
  bar.dataset.cells = key;
  bar.classList.add('sb-cells');
  bar.classList.toggle('last', hp === 1 && maxHp > 1);
  bar.title = cellText({ n: hp, max: maxHp, shield });
  const [oldHp, , oldShield] = (prev ?? key).split('/').map(Number);
  const cells = document.createElement('div');
  cells.className = 'sb-cell-row';
  for (let i = 0; i < maxHp; i++) {
    const n = document.createElement('i');
    if (i < hp) n.className = i >= oldHp ? 'on gain' : 'on';
    else if (i < oldHp) n.className = 'lost';
    cells.append(n);
  }
  const shields = document.createElement('div');
  shields.className = 'sb-shields';
  for (let i = 0; i < Math.max(shield, oldShield); i++) {
    const n = document.createElement('b');
    if (i >= shield) n.className = 'lost';
    else if (i >= oldShield) n.className = 'gain';
    shields.append(n);
  }
  bar.replaceChildren(cells, shields);
  return true;
}
