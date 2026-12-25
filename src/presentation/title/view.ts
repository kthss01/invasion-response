// 타이틀 화면: "뷰 모델 + 화면 선택 상태 → DOM" 순수 렌더 함수. 행동은 콜백으로만 알린다.
// 구성: 어두운 상황판 배경(캔버스, 주입) + 조직 표장 + 게임 이름(카툰식 굵은 외곽선 글자) + 지휘 단말기 메뉴.
// 원작 타이틀·로고·글꼴·메뉴 배치는 쓰지 않는다.
import { GRID_COLS, GRID_ROWS } from '../command/geo';
import { EMBLEM } from '../command/icons';
import { pixelImg } from '../command/pixel';
import { artCanvas, drawWorldState } from '../base/homeArt';
import { soldierPortrait } from '../sprites';
import type { CampaignSetupView } from './setup';
import { AREA_ICONS, AREA_SCENE_H, AREA_SCENE_W, DIFF_H, DIFF_W, MAP_CELL, drawAreaScene, drawDifficulty, drawSetupMap, hasAreaScene } from './setupArt';
import { titleMenu, type TitleMenuId, type TitleSettings, type TitleUiState, type TitleViewModel } from './model';

export interface TitleCallbacks {
  onMenu(id: TitleMenuId): void;
  /** 새 캠페인 확인 (저장 덮어쓰기 경고 뒤) */
  onConfirmNew(): void;
  onBack(): void;
  onSettings(patch: Partial<TitleSettings>): void;
  /** 시작 설정 (결정 49) */
  onSetupArea?(areaId: string): void;
  onSetupDifficulty?(difficulty: 'normal' | 'hard'): void;
  onStartCampaign?(): void;
}

type Attrs = Record<string, string>;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string, attrs?: Attrs): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function button(label: string, onClick: () => void, className = ''): HTMLButtonElement {
  const b = el('button', className || undefined, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** 부팅 문구 (지휘 단말기 접속 연출). 줄마다 CSS 지연으로 차례로 나타난다 */
export const BOOT_LINES = ['지휘 회선 접속 ........ 확인', '암호 키 교환 .......... 완료', '협약 지역 감시망 ...... 15 / 15', '위성 궤도 상태 ........ 정상', '외계 신호 ............. 탐지 중'];

/** 부팅 문구 한 줄이 나타나는 시각(초). 화면 컨트롤러가 단말기 타자음을 같은 시각에 낸다 */
export function bootLineDelay(i: number): number {
  return 0.15 + i * 0.25;
}

/** 기밀 등급 띠 문구 [잠정, 장식] */
const CLASSIFIED = '1급 기밀 · 방위 협약 지휘 회선 전용 · 무단 열람·복제 금지';

function brand(vm: TitleViewModel): HTMLElement {
  const b = el('div', 'title-brand');
  const mark = el('div', 'title-mark');
  // 기밀 도장: 카툰식 굵은 외곽선 + 살짝 기울임 (장식)
  mark.append(pixelImg('emblem', EMBLEM, 7, 'title-emblem', `${vm.orgName} 표장`), el('span', 'title-stamp', '기밀', { 'aria-hidden': 'true' }));
  b.append(mark);
  const words = el('div', 'title-words');
  words.append(el('span', 'title-org term-label', `■ ${vm.orgName}`), el('h1', 'title-name', vm.gameTitle), el('p', 'title-tagline', vm.tagline));
  b.append(words);
  return b;
}

function menuPanel(vm: TitleViewModel, cb: TitleCallbacks): HTMLElement {
  const panel = el('nav', 'title-menu', undefined, { 'aria-label': '시작 메뉴' });
  panel.dataset.term = '■ 지휘 단말기 · 명령 선택';
  for (const item of titleMenu(vm)) {
    const b = button('', () => cb.onMenu(item.id), `menu-btn${item.primary ? ' primary' : ''}${item.separate ? ' separate' : ''}`);
    b.dataset.menu = item.id;
    b.append(el('span', 'menu-caret', '▶'), el('b', undefined, item.label), el('small', undefined, item.desc));
    panel.append(b);
  }
  return panel;
}

function saveCard(vm: TitleViewModel): HTMLElement | null {
  const save = vm.save;
  if (!save) return null;
  const card = el('div', 'title-save');
  // 지휘 대원 초상: 누구의 기록인지 얼굴로 먼저 알린다
  if (save.leader) {
    const who = el('div', 'save-leader');
    who.append(soldierPortrait(save.leader.classId, save.leader.tier, { id: save.leader.id, rank: save.leader.rank }), el('span', 'save-leader-name', save.leader.label));
    card.append(who);
  }
  const text = el('div', 'save-text');
  text.append(el('span', 'term-label', '■ 마지막 작전 기록'), el('b', undefined, save.when), el('span', undefined, save.detail));
  if (save.status) text.append(el('small', undefined, save.status));
  card.append(text);
  // 지역 상태: 떠난 지역은 어둡게
  const regions = save.regions;
  if (regions && regions.length > 0) {
    const stay = regions.filter((r) => !r.left).length;
    const world = el('div', 'save-world');
    world.append(
      artCanvas('save-map', Math.ceil(GRID_COLS / 2), Math.ceil(GRID_ROWS / 2), (g) => drawWorldState(g, regions, 1, 2)),
      el('span', 'save-world-count', `협약 지역 ${stay} / ${regions.length}`),
    );
    card.append(world);
  }
  return card;
}

function subPanel(term: string, title: string, cb: TitleCallbacks, className: string): { panel: HTMLElement; body: HTMLElement } {
  const panel = el('section', `title-sub ${className}`, undefined, { role: 'dialog', 'aria-label': title });
  panel.dataset.term = term;
  const body = el('div', 'sub-body');
  const back = button('뒤로 (Esc)', () => cb.onBack(), 'sub-back');
  back.dataset.sfx = 'ui_back';
  panel.append(el('h2', undefined, title), body, back);
  return { panel, body };
}

function slider(label: string, value: number, onChange: (v: number) => void, key: string): HTMLElement {
  const row = el('label', 'set-row');
  const input = el('input', 'set-range', undefined, { type: 'range', min: '0', max: '100', step: '5', 'data-setting': key });
  input.value = String(value);
  const out = el('output', 'set-value', String(value));
  input.addEventListener('input', () => {
    out.textContent = input.value;
  });
  input.addEventListener('change', () => onChange(Number(input.value)));
  row.append(el('span', undefined, label), input, out);
  return row;
}

function toggle(label: string, on: boolean, onChange: (v: boolean) => void, key: string): HTMLElement {
  const b = button('', () => onChange(!on), `set-toggle${on ? ' on' : ''}`);
  b.dataset.setting = key;
  b.setAttribute('aria-pressed', String(on));
  b.append(el('span', undefined, label), el('i', 'toggle-knob'), el('b', undefined, on ? '켬' : '끔'));
  return b;
}

function settingsPanel(vm: TitleViewModel, cb: TitleCallbacks): HTMLElement {
  const { panel, body } = subPanel('■ 단말기 설정', '설정', cb, 'title-settings');
  const s = vm.settings;
  body.append(
    slider('전체 음량', s.masterVolume, (v) => cb.onSettings({ masterVolume: v }), 'masterVolume'),
    slider('배경 음악', s.musicVolume, (v) => cb.onSettings({ musicVolume: v }), 'musicVolume'),
    slider('효과음', s.sfxVolume, (v) => cb.onSettings({ sfxVolume: v }), 'sfxVolume'),
    toggle('화면 흔들림', s.screenShake, (v) => cb.onSettings({ screenShake: v }), 'screenShake'),
    toggle('움직임 줄이기', s.reducedMotion, (v) => cb.onSettings({ reducedMotion: v }), 'reducedMotion'),
    el('p', 'sub-note', '음량은 사운드 설정과 같다(오른쪽 아래 소리 버튼, M 키 전체 음소거). 화면 흔들림·움직임 줄이기는 작전 일시정지 창의 화면 설정과 같은 값이다.'),
  );
  return panel;
}

function creditsPanel(vm: TitleViewModel, cb: TitleCallbacks): HTMLElement {
  const { panel, body } = subPanel('■ 기록 보관소 · 제작진', '제작진', cb, 'title-credits');
  for (const sec of vm.credits) {
    const s = el('div', 'credit-sec');
    s.append(el('h3', 'term-label', sec.title));
    for (const line of sec.lines) s.append(el('p', undefined, line));
    body.append(s);
  }
  return panel;
}

function confirmNewPanel(vm: TitleViewModel, cb: TitleCallbacks): HTMLElement {
  const { panel, body } = subPanel('■ 경고 · 기록 덮어쓰기', '새 캠페인을 시작할까요?', cb, 'title-confirm');
  body.append(el('p', undefined, `${vm.save?.when ?? ''} 기록이 새 캠페인으로 바뀝니다. 되돌릴 수 없습니다.`));
  const go = button('새 캠페인 시작', () => cb.onConfirmNew(), 'confirm-new danger');
  body.append(go);
  return panel;
}

/** 시작 설정의 작은 지도: 고른 권역은 금색 테, 본부 도시는 켜진 불빛 */
function setupMap(setup: CampaignSetupView, areaId: string, hqRegionId: string): HTMLCanvasElement {
  return artCanvas('setup-map', GRID_COLS * MAP_CELL, GRID_ROWS * MAP_CELL, (g) => drawSetupMap(g, setup, areaId, hqRegionId));
}

/** 새 캠페인 시작 설정 (결정 49): 시작 권역(본부 위치)·난이도 */
function setupPanel(vm: TitleViewModel, ui: TitleUiState, cb: TitleCallbacks): HTMLElement {
  const setup = vm.setup!;
  const areaId = ui.setupArea ?? setup.defaultArea;
  const difficulty = ui.setupDifficulty ?? setup.defaultDifficulty;
  const area = setup.areas.find((a) => a.id === areaId) ?? setup.areas[0];
  const { panel, body } = subPanel('■ 작전 개시 · 새 캠페인', '본부를 세울 권역', cb, 'title-setup');
  const top = el('div', 'setup-top');
  const mapBox = el('div', 'setup-map-box');
  mapBox.append(setupMap(setup, area.id, area.hqRegionId), el('span', 'setup-hq', `본부: ${area.hqRegionName}`));
  const info = el('div', 'setup-info');
  info.append(el('span', 'term-label', `■ 권역 보너스 · ${area.bonusName}`), el('b', undefined, area.bonusDesc), el('small', undefined, `협약 지역: ${area.regionNames.join(' · ')}`));
  // 고른 권역의 보너스를 보여 주는 그림 한 장 (도트 104×56, 화면 2배)
  if (hasAreaScene(area.id)) info.append(artCanvas('setup-scene', AREA_SCENE_W, AREA_SCENE_H, (g) => drawAreaScene(g, area.id)));
  top.append(mapBox, info);
  body.append(top);
  const grid = el('div', 'setup-areas', undefined, { role: 'radiogroup', 'aria-label': '시작 권역' });
  for (const a of setup.areas) {
    const on = a.id === area.id;
    const b = button('', () => cb.onSetupArea?.(a.id), `setup-area${on ? ' selected' : ''}`);
    b.dataset.area = a.id;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(on));
    const text = el('span', 'setup-text');
    text.append(el('b', undefined, a.name), el('small', undefined, a.bonusName));
    const art = AREA_ICONS[a.id];
    if (art) b.append(pixelImg(`area-${a.id}`, art, 2, 'setup-icon'));
    b.append(text);
    grid.append(b);
  }
  body.append(grid);
  const diffs = el('div', 'setup-diffs', undefined, { role: 'radiogroup', 'aria-label': '난이도' });
  for (const d of setup.difficulties) {
    const on = d.id === difficulty;
    const b = button('', () => cb.onSetupDifficulty?.(d.id), `setup-diff diff-${d.id}${on ? ' selected' : ''}`);
    b.dataset.difficulty = d.id;
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(on));
    const text = el('span', 'setup-text');
    text.append(el('b', undefined, d.label), el('small', undefined, d.desc));
    // 적의 수와 덩치가 다른 도안 (색만으로 나누지 않는다)
    b.append(text, artCanvas('setup-foes', DIFF_W, DIFF_H, (g) => drawDifficulty(g, d.id)));
    diffs.append(b);
  }
  body.append(el('span', 'term-label setup-sub', '■ 난이도'), diffs);
  if (vm.save) body.append(el('p', 'setup-warn', `${vm.save.when} 기록이 새 캠페인으로 바뀝니다. 되돌릴 수 없습니다.`));
  const go = button('', () => cb.onStartCampaign?.(), `setup-start${vm.save ? ' danger' : ''}`);
  go.append(el('span', undefined, vm.save ? '기록을 덮어쓰고 작전 개시' : '작전 개시'), el('small', undefined, `${area.name} · ${setup.difficulties.find((d) => d.id === difficulty)?.label ?? ''}`));
  body.append(go);
  return panel;
}

export function renderTitle(vm: TitleViewModel, ui: TitleUiState, cb: TitleCallbacks, backdrop: HTMLCanvasElement): HTMLElement {
  const root = el('div', `title${vm.settings.reducedMotion ? ' still' : ''}`);
  const boot = el('div', 'title-boot', undefined, { 'aria-hidden': 'true' });
  BOOT_LINES.forEach((line, i) => {
    const p = el('p', undefined, line);
    p.style.animationDelay = `${bootLineDelay(i)}s`;
    boot.append(p);
  });
  // 마지막 줄: 명령 대기 프롬프트와 깜박이는 커서
  const prompt = el('p', 'boot-prompt');
  prompt.style.animationDelay = `${bootLineDelay(BOOT_LINES.length)}s`;
  prompt.append(el('span', undefined, '> 명령 대기'), el('i', 'boot-cursor'));
  boot.append(prompt);
  const band = (cls: string): HTMLElement => {
    const b = el('div', `title-classified ${cls}`, undefined, { 'aria-hidden': 'true' });
    b.append(el('span', undefined, `■ ${CLASSIFIED} ■`));
    return b;
  };
  const corners = el('div', 'title-corners', undefined, { 'aria-hidden': 'true' });
  for (const c of ['tl', 'tr', 'bl', 'br']) corners.append(el('i', c));
  const main = el('div', 'title-main');
  const left = el('div', 'title-left');
  left.append(brand(vm), menuPanel(vm, cb));
  const save = saveCard(vm);
  if (save) left.append(save);
  main.append(left);
  const foot = el('footer', 'title-foot');
  foot.append(
    el('span', undefined, `${vm.version}`),
    el('span', undefined, '비공식 팬 프로젝트 · 전략 게임 장르의 시스템에서 영감 · 원작의 이름·아트·UI·로고는 쓰지 않음'),
    el('span', 'keys', '↑↓ 선택 · Enter 결정 · Esc 뒤로'),
  );
  root.append(backdrop, el('div', 'title-vignette'), corners, band('top'), boot, main, foot);
  if (ui.panel !== 'menu') {
    const shade = el('div', 'title-shade');
    shade.append(
      ui.panel === 'settings'
        ? settingsPanel(vm, cb)
        : ui.panel === 'credits'
          ? creditsPanel(vm, cb)
          : ui.panel === 'setup' && vm.setup
            ? setupPanel(vm, ui, cb)
            : confirmNewPanel(vm, cb),
    );
    root.append(shade);
  }
  return root;
}
