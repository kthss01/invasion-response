// 기지 단면도 화면의 DOM 부분(상단 요약, 칸 행동 패널, 작업 대기열). 상태 → DOM 순수 함수와 콜백.
// 단면도 그림은 draw.ts 가 캔버스에 그리고, 이 함수는 받은 캔버스를 자리에 끼운다.
import { EXCAVATION, SHAFT_COL, facilityDef, type FacilityId } from '../../content/facilities';
import {
  buildOptions,
  checkDismantle,
  facilityEffects,
  generatorOutput,
  quoteExcavate,
  sameGroupNeighborsOf,
  type BaseJob,
  type BaseQuote,
} from '../../meta/facilities';
import { facilityPicture } from '../art/artView';
import { rushButton } from '../progress/rushButton';
import { cellStatus, dayLabel, facilityName, itemName, shortageText, type BaseBuildUiState, type BaseBuildViewModel } from './model';

export interface BaseBuildCallbacks {
  onSelect(cell: { floor: number; col: number } | null): void;
  onPreview(id: FacilityId | null): void;
  onExcavate(floor: number, col: number): void;
  onBuild(floor: number, col: number, id: FacilityId): void;
  onCancel(jobId: number): void;
  /** 공사를 서둘러 끝낸다 (결정 118) */
  onRush?: (jobId: number) => void;
  onDismantleAsk(on: boolean): void;
  onDismantle(floor: number, col: number): void;
  /** 개발·미리보기 전용 시간 진행. 없으면 버튼을 그리지 않는다(시간은 지구본에서 흐른다) */
  onAdvance?: (days: number) => void;
  onClose?: () => void;
}

type Attrs = Record<string, string>;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string, attrs?: Attrs): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function button(label: string, onClick: () => void, className = '', disabled = false): HTMLButtonElement {
  const b = el('button', className || undefined, label);
  b.type = 'button';
  b.disabled = disabled;
  b.addEventListener('click', onClick);
  return b;
}

function stat(label: string, value: string, tone = ''): HTMLElement {
  const s = el('span', `bb-stat ${tone}`.trim());
  s.append(el('span', 'term-label', label), el('b', undefined, value));
  return s;
}

/** 전력 막대: 공급 대비 소비 */
function powerBar(supply: number, used: number): HTMLElement {
  const wrap = el('div', 'bb-power', undefined, { 'data-power': `${used}/${supply}` });
  const free = supply - used;
  wrap.append(el('span', 'term-label', '전력'));
  const bar = el('div', 'bb-power-bar');
  const total = Math.max(supply, used, 1);
  const fill = el('i', free < 3 ? 'warn' : '');
  fill.style.width = `${Math.round((Math.min(used, supply) / total) * 100)}%`;
  bar.append(fill);
  for (let i = 1; i < total; i++) {
    if (i % 5 !== 0) continue;
    const tick = el('s');
    tick.style.left = `${(i / total) * 100}%`;
    bar.append(tick);
  }
  wrap.append(bar, el('b', free < 0 ? 'tone-danger' : free < 3 ? 'tone-goal' : 'tone-extract', `${used} / ${supply} (여유 ${free})`));
  return wrap;
}

function renderTop(vm: BaseBuildViewModel, cb: BaseBuildCallbacks): HTMLElement {
  const e = facilityEffects(vm.layout);
  const top = el('header', 'bb-top');
  const title = el('div', 'bb-title');
  title.append(el('span', 'term-label', '■ 회선 · 기지 단면도'), el('h2', undefined, '기지 건설'), el('span', 'bb-date', vm.dateLabel ?? dayLabel(vm.layout.day)));
  top.append(title);
  const stats = el('div', 'bb-stats');
  stats.append(
    stat('자금', String(vm.ctx.funds), 'tone-goal'),
    stat('과학자', String(vm.ctx.scientists)),
    stat('기술자', String(vm.ctx.engineers)),
    stat('위성', `${vm.satellitesUsed ?? 0} / ${e.satelliteCapacity}`, 'tone-extract'),
    stat('연구 속도', `×${e.researchMultiplier.toFixed(1)}`, 'tone-shield'),
    stat('제작 환급', `${Math.round(e.workshopRefundRate * 100)}%`),
    stat('유지비/월', String(e.upkeep), 'tone-danger'),
  );
  top.append(stats, powerBar(e.powerSupply, e.powerUsed));
  if (cb.onClose) top.append(button('닫기', () => cb.onClose?.(), 'bb-close'));
  return top;
}

function costLine(q: Pick<BaseQuote, 'funds' | 'items'>, ctx: BaseBuildViewModel['ctx']): HTMLElement {
  const line = el('span', 'bb-cost');
  line.append(el('span', ctx.funds < q.funds ? 'short' : '', `자금 ${q.funds}`));
  for (const [k, v] of Object.entries(q.items)) {
    if (!v) continue;
    const have = ctx.items[k as keyof typeof ctx.items] ?? 0;
    line.append(el('span', have < v ? 'short' : '', `${itemName(k)} ${v}`));
  }
  return line;
}

function shortageList(list: string[]): HTMLElement {
  const ul = el('ul', 'bb-short');
  for (const s of list) ul.append(el('li', undefined, s));
  return ul;
}

function facilityInfo(id: FacilityId): HTMLElement {
  const def = facilityDef(id);
  const box = el('div', 'bb-info');
  box.append(el('p', 'bb-blurb', def.blurb));
  const meta = el('div', 'bb-meta');
  meta.append(
    el('span', def.power >= 0 ? 'tone-extract' : 'tone-danger', `전력 ${def.power >= 0 ? '+' : ''}${def.power}`),
    el('span', undefined, `유지 ${def.upkeep}/월`),
    el('span', undefined, `${def.days}일`),
  );
  box.append(meta);
  return box;
}

function jobLine(job: BaseJob): string {
  const what = job.kind === 'excavate' ? '굴착' : job.kind === 'repair' ? `${job.facility ? facilityName(job.facility) : '시설'} 수리` : facilityName(job.facility!);
  return `${what} · ${job.active ? `${job.daysLeft}일 남음` : '대기'}`;
}

/** 칸 행동 패널 */
function renderPanel(vm: BaseBuildViewModel, ui: BaseBuildUiState, cb: BaseBuildCallbacks): HTMLElement {
  const panel = el('aside', 'bb-panel term-box');
  if (!ui.selected) {
    panel.append(el('span', 'term-label', '■ 칸 정보'));
    panel.append(el('p', 'bb-hint', '단면도에서 칸을 누르면 굴착·건설·철거를 고를 수 있다.'));
    const help = el('ul', 'bb-legend');
    help.append(
      el('li', undefined, '깊은 층일수록 굴착비가 두 배로 오른다 (10 → 80).'),
      el('li', undefined, '같은 시설이 상하좌우로 맞닿으면 연결 통로와 보너스가 생긴다.'),
      el('li', undefined, '주황 균열은 지열 분출 칸이다. 지열 발전실은 여기에만 짓는다.'),
      el('li', undefined, `굴착은 동시에 ${EXCAVATION.maxConcurrent}칸까지, 나머지는 대기열에서 기다린다.`),
    );
    panel.append(help);
    return panel;
  }
  const { floor, col } = ui.selected;
  const st = cellStatus(vm.layout, floor, col);
  const head = el('div', 'bb-panel-head');
  head.append(el('span', 'term-label', `■ B${floor} · ${col === SHAFT_COL ? '승강 통로 열' : `${col + 1}열`}`));
  head.append(button('×', () => cb.onSelect(null), 'bb-x'));
  panel.append(head);
  const tags = el('div', 'bb-tags');
  if (st.thermal) tags.append(el('span', 'chip goal', '지열 분출'));
  panel.append(tags);

  // 진행 중·대기 중 작업
  for (const job of vm.layout.jobs.filter((j) => j.floor === floor && j.col === col)) {
    const row = el('div', 'bb-job-now');
    row.append(el('span', undefined, jobLine(job)));
    row.append(button('취소 (전액 환불)', () => cb.onCancel(job.id), 'bb-cancel', false));
    row.dataset.job = String(job.id);
    panel.append(row);
    const rush = vm.rush?.[`base:${job.id}`];
    if (rush && cb.onRush) panel.append(rushButton(rush, () => cb.onRush?.(job.id)));
  }

  if (st.phase === 'rock') {
    const q = quoteExcavate(vm.layout, vm.ctx, floor, col);
    panel.append(el('h3', undefined, '굴착'));
    const row = el('div', 'bb-action');
    row.append(costLine(q, vm.ctx), el('span', 'bb-days', `${q.days}일`));
    panel.append(row);
    if (q.shortages.length) panel.append(shortageList(q.shortages.map(shortageText)));
    panel.append(button(`굴착 시작`, () => cb.onExcavate(floor, col), 'primary bb-dig', q.shortages.length > 0));
  }

  if (st.phase === 'built') {
    const id = st.facility!;
    panel.append(el('h3', undefined, facilityName(id)));
    panel.append(facilityInfo(id));
    if (st.damaged) {
      // 기지 방어전 손상 [잠정] (13-base-defense 4.2절): 효과·인접 보너스가 꺼지고, 수리하면 그대로 돌아온다
      panel.append(
        el(
          'p',
          'bb-warn bb-damaged tone-danger',
          st.job ? `손상 · 수리 중 ${st.job.active ? `${st.job.daysLeft}일 남음` : '(대기)'}` : '손상 · 효과와 인접 보너스가 꺼졌다. 수리하면 그대로 돌아온다.',
        ),
      );
    }
    const def = facilityDef(id);
    if (def.power > 0) panel.append(el('p', 'bb-note tone-extract', `현재 출력 ${generatorOutput(vm.layout, floor, col)} (인접 보너스 포함)`));
    if (def.adjacency) {
      const n = sameGroupNeighborsOf(vm.layout, floor, col);
      panel.append(el('p', 'bb-note', n > 0 ? `맞닿은 같은 시설 ${n}개` : '맞닿은 같은 시설 없음'));
    }
    const reasons = checkDismantle(vm.layout, floor, col);
    if (!ui.confirmDismantle) {
      if (reasons.length) panel.append(shortageList(reasons.map(shortageText)));
      panel.append(button('철거', () => cb.onDismantleAsk(true), 'bb-dismantle', reasons.length > 0));
    } else {
      panel.append(el('p', 'bb-warn tone-danger', '철거하면 자금·재료는 돌아오지 않고 전력만 회수한다.'));
      const row = el('div', 'bb-confirm');
      row.append(button('철거 확정', () => cb.onDismantle(floor, col), 'bb-dismantle-yes'), button('그만두기', () => cb.onDismantleAsk(false)));
      panel.append(row);
    }
  }

  // 건설 메뉴: 빈 칸, 굴착 중(예약), 통로 칸
  const canPlan = st.phase === 'empty' || ((st.phase === 'digging' || st.phase === 'digWait') && !st.facility);
  if (canPlan) {
    panel.append(el('h3', undefined, st.phase === 'empty' ? '건설' : '건설 예약 (굴착 후 시작)'));
    const list = el('div', 'bb-build-list');
    for (const { def, quote } of buildOptions(vm.layout, vm.ctx, floor, col)) {
      if (def.later && quote.shortages.some((s) => s.kind === 'research')) continue;
      const blocked = quote.shortages.length > 0;
      const item = el('div', `bb-build${blocked ? ' blocked' : ''}`);
      item.dataset.facility = def.id;
      const main = button('', () => !blocked && cb.onBuild(floor, col, def.id), 'bb-build-btn', blocked);
      const text = el('span', 'bb-build-text');
      text.append(el('span', 'bb-build-name', def.name));
      const meta = el('span', 'bb-build-meta');
      meta.append(
        el('span', quote.powerDelta >= 0 ? 'tone-extract' : 'tone-danger', `전력 ${quote.powerDelta >= 0 ? '+' : ''}${quote.powerDelta}`),
        el('span', undefined, `${quote.days}일`),
        el('span', undefined, `유지 ${quote.upkeepDelta}`),
      );
      if (quote.newPairs > 0) meta.append(el('span', 'tone-goal', `인접 +${quote.newPairs}`));
      text.append(meta, costLine(quote, vm.ctx));
      const pic = facilityPicture(def.id);
      if (pic) main.append(pic);
      main.append(text);
      item.append(main);
      if (blocked) item.append(shortageList(quote.shortages.map(shortageText)));
      item.addEventListener('mouseenter', () => cb.onPreview(def.id));
      item.addEventListener('mouseleave', () => cb.onPreview(null));
      main.addEventListener('focus', () => cb.onPreview(def.id));
      main.addEventListener('blur', () => cb.onPreview(null));
      list.append(item);
    }
    panel.append(list);
  }
  return panel;
}

function renderQueue(vm: BaseBuildViewModel, cb: BaseBuildCallbacks): HTMLElement {
  const q = el('footer', 'bb-queue');
  q.append(el('span', 'term-label', `■ 작업 대기열 (${vm.layout.jobs.length})`));
  const list = el('div', 'bb-queue-list');
  if (vm.layout.jobs.length === 0) list.append(el('span', 'bb-empty', '진행 중인 작업이 없다.'));
  for (const job of vm.layout.jobs) {
    const item = button(`B${job.floor} ${job.col === SHAFT_COL ? '통로' : `${job.col + 1}열`} · ${jobLine(job)}`, () => cb.onSelect({ floor: job.floor, col: job.col }), `bb-queue-item${job.active ? ' active' : ''}`);
    item.dataset.queueJob = String(job.id);
    list.append(item);
  }
  q.append(list);
  if (cb.onAdvance) {
    const adv = el('div', 'bb-advance');
    adv.append(el('span', 'term-label', '시간 (개발용)'), button('+1일', () => cb.onAdvance?.(1)), button('+5일', () => cb.onAdvance?.(5)));
    q.append(adv);
  }
  return q;
}

/** 화면 전체 DOM. canvas 는 컨트롤러가 들고 있는 단면도 캔버스다 */
export function renderBaseBuild(vm: BaseBuildViewModel, ui: BaseBuildUiState, cb: BaseBuildCallbacks, canvas: HTMLCanvasElement): HTMLElement {
  const root = el('div', 'bb');
  root.append(renderTop(vm, cb));
  const main = el('div', 'bb-main');
  const wrap = el('div', 'bb-canvas-wrap');
  wrap.append(canvas);
  main.append(wrap, renderPanel(vm, ui, cb));
  root.append(main, renderQueue(vm, cb));
  return root;
}
