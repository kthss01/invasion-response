// 테스트 모드 화면 공용 DOM 도우미 (작은 폼 부품). 그리기만 하고 상태는 갖지 않는다.

type Attrs = Record<string, string>;

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string, attrs?: Attrs): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

/** 버튼. 마우스로 눌러도 초점을 가져가지 않는다(런 중 Space·WASD 가 버튼으로 새지 않게) */
export function button(label: string, onClick: () => void, className = '', attrs?: Attrs): HTMLButtonElement {
  const b = el('button', className || undefined, label, attrs);
  b.type = 'button';
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', onClick);
  return b;
}

/** 이름표 + 선택 상자 한 줄. field 는 검증 스크립트가 찾는 data-field 값 */
export function select<T extends string | number>(
  label: string,
  value: T,
  options: readonly (readonly [T, string])[],
  onChange: (v: T) => void,
  field: string,
  disabled = false,
): HTMLElement {
  const row = el('label', 'sbx-row');
  const s = el('select', 'sbx-select', undefined, { 'data-field': field });
  options.forEach(([v, text], i) => {
    const o = el('option', undefined, text, { value: String(i) });
    if (v === value) o.selected = true;
    s.append(o);
  });
  s.disabled = disabled;
  s.addEventListener('change', () => onChange(options[Number(s.value)][0]));
  row.append(el('span', 'sbx-label', label), s);
  return row;
}

/** 켜기/끄기 버튼 */
export function toggle(label: string, on: boolean, onChange: (v: boolean) => void, field: string): HTMLButtonElement {
  const b = button('', () => onChange(!on), `sbx-toggle${on ? ' on' : ''}`, { 'data-field': field, 'aria-pressed': String(on) });
  b.append(el('span', undefined, label), el('b', undefined, on ? '켬' : '끔'));
  return b;
}

/** 숫자 입력 한 줄 (바뀐 뒤 확정될 때만 알린다) */
export function numberInput(label: string, value: number, min: number, max: number, onChange: (v: number) => void, field: string): HTMLElement {
  const row = el('label', 'sbx-row');
  const input = el('input', 'sbx-number', undefined, { type: 'number', min: String(min), max: String(max), step: '1', 'data-field': field });
  input.value = String(value);
  input.addEventListener('change', () => onChange(Number(input.value)));
  row.append(el('span', 'sbx-label', label), input);
  return row;
}

/** 범위 슬라이더 한 줄 (놓을 때 알린다) */
export function range(label: string, value: number, min: number, max: number, onChange: (v: number) => void, field: string): HTMLElement {
  const row = el('label', 'sbx-row');
  const input = el('input', 'sbx-range', undefined, { type: 'range', min: String(min), max: String(max), step: '1', 'data-field': field });
  input.value = String(value);
  const out = el('output', 'sbx-out', String(value));
  input.addEventListener('input', () => (out.textContent = input.value));
  input.addEventListener('change', () => onChange(Number(input.value)));
  row.append(el('span', 'sbx-label', label), input, out);
  return row;
}

/** 단말기 패널 (제목 띠 + 본문) */
export function section(term: string, className = ''): { root: HTMLElement; body: HTMLElement } {
  const root = el('section', `sbx-section ${className}`.trim());
  root.append(el('h3', 'sbx-term', term));
  const body = el('div', 'sbx-section-body');
  root.append(body);
  return { root, body };
}
