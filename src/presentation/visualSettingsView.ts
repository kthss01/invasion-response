// 화면 설정 칸 (일시정지 창): 이펙트 강도·화면 흔들림·움직임 줄이기. 값은 visualSettings.ts 가 저장한다.
import {
  FX_LEVEL_NAMES,
  SHAKE_LEVEL_NAMES,
  onVisualSettings,
  setVisualSettings,
  visualSettings,
  type FxLevel,
  type ShakeLevel,
  type VisualSettings,
} from './visualSettings';

function segment<T extends string>(label: string, names: Record<T, string>, get: (v: VisualSettings) => T, set: (value: T) => void): HTMLElement {
  const row = document.createElement('div');
  row.className = 'vs-row';
  const name = document.createElement('span');
  name.className = 'vs-name';
  name.textContent = label;
  const group = document.createElement('div');
  group.className = 'vs-seg';
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-label', label);
  const buttons = (Object.keys(names) as T[]).map((value) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = names[value];
    b.dataset.value = value;
    b.setAttribute('role', 'radio');
    b.tabIndex = -1; // 일시정지 중 Enter 가 실수로 설정을 바꾸지 않게 (마우스·클릭 조작)
    b.addEventListener('click', () => set(value));
    group.append(b);
    return b;
  });
  const sync = (v: VisualSettings) => {
    for (const b of buttons) {
      const on = b.dataset.value === get(v);
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    }
  };
  sync(visualSettings());
  onVisualSettings(sync);
  row.append(name, group);
  return row;
}

function check(label: string, key: 'reduceMotion' | 'autoQuality'): HTMLElement {
  const row = document.createElement('label');
  row.className = 'vs-row vs-check';
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.dataset.setting = key;
  cb.tabIndex = -1;
  cb.checked = visualSettings()[key];
  cb.addEventListener('change', () => setVisualSettings({ [key]: cb.checked }));
  onVisualSettings((v) => (cb.checked = v[key]));
  const t = document.createElement('span');
  t.textContent = label;
  row.append(cb, t);
  return row;
}

/** 일시정지 창 아래에 붙는 화면 설정 칸 */
export function visualSettingsPanel(): HTMLElement {
  const box = document.createElement('div');
  box.className = 'visual-settings';
  const head = document.createElement('span');
  head.className = 'ui-label';
  head.textContent = '화면 설정';
  box.append(
    head,
    segment<FxLevel>('이펙트', FX_LEVEL_NAMES, (v) => v.fx, (fx) => setVisualSettings({ fx })),
    segment<ShakeLevel>('화면 흔들림', SHAKE_LEVEL_NAMES, (v) => v.shake, (shake) => setVisualSettings({ shake })),
  );
  box.append(
    check('움직임 줄이기 (번쩍임·흔들림 약하게, 경고는 그대로)', 'reduceMotion'),
    check('느려지면 자동으로 가볍게 (그림 선명도와 효과 양)', 'autoQuality'),
  );
  return box;
}
