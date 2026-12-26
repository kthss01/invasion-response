// 기지 연구실 화면 (결정 57·68): 왼쪽은 그림이 붙은 연구 목록, 오른쪽은 고른 연구의 큰 그림과 끝나면 열리는 것·재료·선행 연구.
// 순수 렌더 함수이고 행동은 콜백으로만 알린다.
import { MATERIAL_NAMES, WEAPON_TIER_NAMES, itemName } from '../../content/content';
import { itemPicture, researchPicture } from '../art/artView';
import { costChips, facilityHead, fold, groupHead, guideCard, meter, needList, opensList, picLine, shortKeys, sourceList } from './facilityParts';
import { canAfford, costEntries, type BaseUiState, type BaseViewModel, type ResearchPrereqView, type ResearchView, type StoryGateView } from './model';
import { type BaseCallbacks, button, el, rushFor } from './viewParts';
import { WING_RESEARCH, type CampaignState } from '../../meta';
import { wingSeatViews } from '../hangar/model';
import { wingSeats } from '../hangar/wingSeats';

/** 목록과 상세가 함께 쓰는 연구실 상태 */
interface LabState {
  vm: BaseViewModel;
  busy: boolean;
  canQueue: boolean;
  queueFull: boolean;
  picked: ResearchView | undefined;
}

/** 이만큼 끝내기 전에는 안내를 펼쳐 둔다 */
const GUIDE_UNTIL = 3;

const isQueued = (r: ResearchView): boolean => r.queuePos !== undefined || (r.note?.startsWith('대기열') ?? false);
const affordable = (vm: BaseViewModel, r: ResearchView): boolean => r.blocked !== true && canAfford(vm.materials, r.cost);

/** 스토리에 바로 필요한 것 → 그 앞 연구 → 나머지. 같은 급이면 시작할 수 있는 것 먼저 */
function researchSort(vm: BaseViewModel, list: readonly ResearchView[]): ResearchView[] {
  const weight = (r: ResearchView): number => (r.story === 'gate' ? 0 : r.story === 'path' ? 2 : 4) + (affordable(vm, r) ? 0 : 1);
  return [...list].sort((a, b) => weight(a) - weight(b));
}

function storyTag(r: ResearchView): HTMLElement | null {
  if (!r.story || r.state === 'done') return null;
  return el('span', 'ui-tag tone-caution', r.story === 'gate' ? '스토리 필수' : '스토리로 가는 길');
}

function unlockLine(r: ResearchView): HTMLElement | null {
  if (!r.unlocks || r.unlocks.length === 0) return null;
  const line = el('span', 'research-unlocks');
  line.append(el('b', undefined, r.state === 'done' ? '열림' : '끝나면'), ` ${r.unlocks.join(' · ')}`);
  return line;
}

/** 이름과 한 줄: 끝나면 열리는 것이 있으면 그것만, 없으면 설명. 긴 설명은 오른쪽 상세에 있다 */
function researchInfo(r: ResearchView): HTMLElement {
  const info = el('div', 'research-info');
  const name = el('strong', undefined, r.name);
  const tag = storyTag(r);
  if (tag) name.append(tag);
  info.append(name, unlockLine(r) ?? el('span', 'subtitle', r.desc));
  return info;
}

/** 목록 한 줄의 공통 틀: 누르면 오른쪽 상세로 고른다 */
function pickableRow(r: ResearchView, className: string, picked: boolean, cb: BaseCallbacks): HTMLElement {
  const row = el('div', `research-row ${className}${picked ? ' picked' : ''}`, undefined, { tabindex: '0', 'aria-current': String(picked) });
  row.dataset.research = r.id;
  row.addEventListener('click', () => cb.onPickResearch?.(r.id));
  row.addEventListener('keydown', (e) => {
    if (e.target !== row || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    cb.onPickResearch?.(r.id);
  });
  const pic = researchPicture(r.art ?? r.id, { masked: r.masked });
  // 그림이 없어도 글 줄이 밀리지 않게 자리를 지킨다
  row.append(pic ?? el('span', 'research-nopic'));
  return row;
}

function costOf(vm: BaseViewModel, r: ResearchView): HTMLElement | null {
  if (costEntries(r.cost).length === 0 && !r.costItems?.length) return null;
  return costChips(r.cost, vm.materials, r.costItems, vm.shortages);
}

/** 시작 단추: 진행 중이면 대기열로 */
function startButton(r: ResearchView, lab: LabState, className: string, cb: BaseCallbacks): HTMLButtonElement {
  const queued = isQueued(r);
  const label = !lab.busy ? '연구 시작' : queued ? '먼저 연구' : lab.canQueue ? '대기열에 추가' : '연구 시작';
  const disabled = !affordable(lab.vm, r) || (lab.busy && !queued && (!lab.canQueue || lab.queueFull));
  const b = button(label, () => cb.onResearch(r.id), className, disabled);
  b.addEventListener('click', (e) => e.stopPropagation());
  return b;
}

/** 왜 못 시작하는지 (시작할 수 있으면 null) */
function blockText(r: ResearchView, lab: LabState): string | null {
  if (!affordable(lab.vm, r)) return '재료가 모자라다';
  if (lab.busy && !lab.canQueue) return '지금 연구가 끝나야 시작할 수 있다';
  if (lab.busy && !isQueued(r) && lab.queueFull) return '대기열이 가득 찼다';
  return null;
}

/** 시작하거나 대기열에 넣을 수 있는 연구 한 줄 */
function openRow(r: ResearchView, lab: LabState, cb: BaseCallbacks): HTMLElement {
  const ok = affordable(lab.vm, r);
  const row = pickableRow(r, `state-available${r.story ? ' story' : ''}${ok ? ' ready' : ''}`, r === lab.picked, cb);
  const info = researchInfo(r);
  if (r.note && !isQueued(r) && r.note !== '재료 부족') info.append(el('span', 'research-note', r.note));
  const why = blockText(r, lab);
  if (why) info.append(el('span', `research-note${ok ? '' : ' tone-risk'}`, why));
  const go = el('div', 'research-go');
  const cost = costOf(lab.vm, r);
  if (cost) go.append(cost);
  go.append(el('span', 'research-days', r.days === null ? '인력 없음' : r.days !== undefined ? `${r.days}일` : ''), startButton(r, lab, 'ui-btn', cb));
  row.append(info, go);
  return row;
}

function quietRow(r: ResearchView, lab: LabState, cb: BaseCallbacks): HTMLElement {
  const row = pickableRow(r, `state-${r.state}${r.story && r.state !== 'done' ? ' story' : ''}`, r === lab.picked, cb);
  row.append(researchInfo(r), el('span', 'research-note', r.state === 'done' ? '완료' : (r.note ?? '조건 미충족')));
  return row;
}

const leftText = (r: ResearchView): string => (r.days === null ? '멈춤' : r.days !== undefined ? `${r.days}일 남음` : `${Math.round((r.progress ?? 0) * 100)}%`);

function activeCard(r: ResearchView, lab: LabState, queue: readonly ResearchView[], cb: BaseCallbacks): HTMLElement {
  const card = pickableRow(r, `state-active${r.story ? ' story' : ''}`, r === lab.picked, cb);
  const body = el('div', 'research-body');
  const top = el('div', 'research-now');
  top.append(researchInfo(r), el('b', 'research-left', leftText(r)));
  body.append(top, meter(r.progress ?? 0));
  if (r.days === null) body.append(el('span', 'research-note tone-risk', '연구 인력이 없어 멈춰 있다 — 과학자를 늘리거나 연구동을 지어야 한다'));
  if (queue.length > 0) body.append(el('span', 'research-note', `이어서: ${queue.map((q, i) => `${i + 1}. ${q.name}`).join('  ')}`));
  const rush = rushFor(lab.vm, cb, `research:${r.id}`);
  if (rush) body.append(rush);
  card.append(body);
  return card;
}

// ---------- 고른 연구 ----------

function costList(vm: BaseViewModel, r: ResearchView): HTMLElement | null {
  const rows: [string, string, number, number | undefined][] = [
    ...costEntries(r.cost).map(([m, n]): [string, string, number, number] => [m, MATERIAL_NAMES[m], n, vm.materials[m]]),
    ...(r.costItems ?? []).map(([k, n]): [string, string, number, number | undefined] => [k, itemName(k), n, r.itemHave?.[k]]),
  ];
  if (rows.length === 0) return null;
  const box = el('div', 'research-sec research-costs');
  box.append(el('b', undefined, '드는 재료'));
  const ul = el('ul');
  for (const [key, name, need, have] of rows) {
    const text = el('span', undefined, name);
    text.append(el('b', undefined, have === undefined ? ` ${need}` : ` ${Math.min(have, need)} / ${need}`));
    ul.append(picLine(itemPicture(key, { size: 'icon' }), text, have !== undefined && have < need ? 'short' : ''));
  }
  box.append(ul);
  const src = sourceList(vm, shortKeys(vm, r.cost, r.costItems), 1);
  if (src) box.append(src);
  return box;
}

/** 앞뒤로 이어진 연구. 목록에 있는 연구면 눌러서 옮겨 간다 */
function linkList(title: string, className: string, links: readonly ResearchPrereqView[], lab: LabState, cb: BaseCallbacks, mark: boolean): HTMLElement | null {
  if (links.length === 0) return null;
  const box = el('div', `research-sec research-links ${className}`);
  const ul = el('ul');
  for (const p of links) {
    const text = el('span', undefined, mark ? `${p.done ? '✓' : '✗'} ${p.name}` : p.name);
    if (p.any) text.append(el('small', undefined, '이 가운데 하나면 된다'));
    const li = el('li', mark ? (p.done ? 'met' : 'unmet') : undefined);
    const pic = researchPicture(p.id, { masked: p.masked }) ?? el('span', 'research-dot');
    if (cb.onPickResearch && lab.vm.research.some((r) => r.id === p.id)) {
      const b = button('', () => cb.onPickResearch?.(p.id), 'research-link');
      b.dataset.link = p.id;
      b.append(pic, text);
      li.append(b);
    } else li.append(pic, text);
    ul.append(li);
  }
  box.append(el('b', undefined, title), ul);
  return box;
}

/** 비행체 기술 분석의 카드에 편대 자리를 그림으로 보인다 (19 문서 8절). 무엇이 열리는지, 지금 몇 기까지 나가는지 */
function wingCard(c: CampaignState, cb: BaseCallbacks): HTMLElement {
  const seats = wingSeatViews(c);
  const box = el('div', 'research-wing');
  box.append(el('b', 'ui-label', `편대 자리 ${seats.filter((s) => s.open).length} / ${seats.length}`), wingSeats(seats, { size: 'small' }), button('격납고에서 편대 짜기', () => cb.onTab('hangar'), 'ui-btn research-wing-go'));
  return box;
}

/** 고른 연구: 큰 그림 → 설명(끝났으면 보고서) → 시작 → 재료 → 열리는 것 → 다음 연구 */
function detailCard(r: ResearchView, lab: LabState, cb: BaseCallbacks): HTMLElement {
  const card = el('div', 'ui-card research-detail');
  card.dataset.detail = r.id;
  const pic = researchPicture(r.art ?? r.id, { size: 'hero', masked: r.masked, label: true });
  if (pic) card.append(pic);
  const state = r.state === 'done' ? '끝난 연구' : r.state === 'active' ? `진행 중 · ${leftText(r)}` : r.state === 'locked' ? '잠김' : isQueued(r) ? (r.queuePos !== undefined ? `대기열 ${r.queuePos}번` : '대기열') : r.days ? `${r.days}일 걸린다` : '시작 가능';
  const title = el('h3', 'ui-title', r.name);
  card.append(el('span', 'ui-label', r.kindName ? `${r.kindName} · ${state}` : state), title);
  if (r.masked) card.append(el('p', 'research-note', '아직 만나지 못한 적이라 형태만 보인다.'));
  if (r.report && r.report.length > 0) {
    const rep = el('div', 'research-report');
    for (const t of r.report) rep.append(el('p', undefined, t));
    card.append(rep);
  } else {
    const find = el('p', 'ui-text research-find');
    find.append(el('b', undefined, '알아내는 것 '), r.desc);
    card.append(find);
  }
  // 시작 단추는 목록보다 위에: 여는 것이 많아도 첫 화면에서 바로 누를 수 있다
  if (r.state === 'available') {
    card.append(startButton(r, lab, 'ui-btn primary research-start', cb));
    const why = blockText(r, lab);
    if (why) card.append(el('p', 'research-note', why));
  }
  for (const part of [
    r.state === 'locked' ? linkList('먼저 끝내야 할 연구', 'research-prereqs', r.prereqs ?? [], lab, cb, true) : null,
    r.state === 'done' ? null : costList(lab.vm, r),
    opensList(r.state === 'done' ? '이 연구로 열린 것' : '끝나면 열리는 것', r.unlockItems ?? []),
    r.id === WING_RESEARCH && lab.vm.hangarCampaign ? wingCard(lab.vm.hangarCampaign, cb) : null,
    linkList('다음에 이어지는 연구', 'research-next', r.next ?? [], lab, cb, false),
  ]) if (part) card.append(part);
  return card;
}

/** 연구실에서 하는 일 세 단계. 처음 몇 건을 끝내기 전에는 펼쳐 두고 그다음에는 접는다 */
function guideStrip(): HTMLElement {
  const ol = el('ol', 'lab-guide');
  const steps: [HTMLElement | null, string, string][] = [
    [itemPicture('specimen:chaser'), '재료를 가져온다', '작전에서 적 유해·포로·파편을 회수한다.'],
    [researchPicture('analysis:fragments'), '연구를 고른다', '한 번에 하나씩, 시간이 흐르면 끝난다.'],
    [itemPicture('armor_reinforced'), '만들고 짓는다', '열린 장비는 정비소에서, 시설은 기지 건설에서 만든다.'],
  ];
  for (const [pic, title, text] of steps) {
    const li = el('li');
    const t = el('div');
    t.append(el('strong', undefined, title), el('span', undefined, text));
    if (pic) li.append(pic);
    li.append(t);
    ol.append(li);
  }
  return ol;
}

function storyGateCard(gate: StoryGateView, cb: BaseCallbacks): HTMLElement {
  const left = gate.needs.filter((n) => !n.met);
  const card = el('div', `ui-card research-gate${left.length === 0 ? ' is-safe' : ''}`);
  card.append(el('span', 'ui-label', `다음 스토리 — ${gate.chapter}장`), el('h3', 'ui-title', gate.title));
  if (gate.needs.length > 0) card.append(needList(gate.needs));
  card.append(el('p', 'fac-dim', left.length === 0 ? '조건을 모두 채웠다. 작전실에서 출격할 수 있다.' : `남은 조건 ${left.length}개`));
  if (left.some((n) => n.kind === 'item')) card.append(button('정비소로', () => cb.onTab('engineering'), 'ui-btn gate-engineering'));
  if (left.some((n) => n.kind === 'facility') && cb.onOpenBuild) card.append(button('기지 건설로', () => cb.onOpenBuild?.(), 'ui-btn gate-build'));
  if (left.length === 0) card.append(button('작전실로', () => cb.onTab('ops'), 'ui-btn gate-missions'));
  return card;
}

export function renderLab(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks): HTMLElement {
  const sec = el('section', 'base-section lab');
  const active = vm.research.find((r) => r.state === 'active');
  const busy = active !== undefined;
  const open = vm.research.filter((r) => r.state === 'available');
  const queue = open.filter(isQueued).sort((a, b) => (a.queuePos ?? 0) - (b.queuePos ?? 0));
  const queueFull = vm.researchQueueMax !== undefined && queue.length >= vm.researchQueueMax;
  const sorted = researchSort(vm, open.filter((r) => !isQueued(r)));
  const ready = sorted.filter((r) => affordable(vm, r));
  const done = vm.research.filter((r) => r.state === 'done');
  const locked = researchSort(vm, vm.research.filter((r) => r.state === 'locked'));

  sec.append(
    facilityHead(
      'lab',
      '연구실',
      '외계 기술을 분석해 무기·장비·시설을 연다. 연구는 한 번에 하나씩, 시간이 흐르면 진행된다.',
      [{ facility: 'lab', built: true, name: '연구동' }],
      [
        { label: '무기 단계', value: vm.unlockedTiers.map((t) => WEAPON_TIER_NAMES[t]).join(' · ') },
        { label: '끝낸 연구', value: `${done.length}건` },
        ...(vm.researchQueueMax !== undefined ? [{ label: '대기열', value: `${queue.length} / ${vm.researchQueueMax}` }] : []),
      ],
      { research: busy && active.days !== null },
    ),
  );

  // 정비소와 같은 모양의 한 줄 안내
  const intro = el('p', 'subtitle eng-guide');
  intro.append(el('b', undefined, '여기서 하는 일 '), '작전에서 가져온 것을 분석해 새 무기·장비·시설을 연다. 하나를 골라 시작해 두면 시간이 흐르며 끝난다.');
  sec.querySelector('.fac-title .subtitle')?.replaceWith(intro);
  if (done.length < GUIDE_UNTIL) sec.append(guideStrip());
  else sec.append(fold('lab-guide', '연구가 진행되는 순서', ui, cb, [guideStrip()]));

  // 고르지 않았으면 지금 하는 연구, 없으면 바로 시작할 수 있는 첫 연구
  const picked = vm.research.find((r) => r.id === ui.researchId) ?? active ?? ready[0] ?? sorted[0] ?? locked[0] ?? done[0];
  const lab: LabState = { vm, busy, canQueue: vm.researchQueueMax !== undefined, queueFull, picked };

  const split = el('div', 'fac-split');
  const main = el('div', 'research-list');
  if (active) main.append(groupHead('지금 하는 연구'), activeCard(active, lab, queue, cb));
  else if (ready.length > 0) main.append(guideCard('key', '연구실이 비어 있다', '아래에서 하나를 골라 시작한다. 시간이 흐르는 동안 놀리지 않는 것이 좋다.'));
  else if (open.length > 0) main.append(guideCard('alert', '재료가 모자라 시작할 연구가 없다', '작전에 나가 재료를 모은다.', { label: '작전실로', run: () => cb.onTab('ops') }));
  if (queue.length > 0) {
    main.append(groupHead('대기열', '차례가 오면 저절로 시작하고 그때 재료를 낸다'));
    for (const r of queue) main.append(openRow(r, lab, cb));
  }
  if (sorted.length > 0) {
    main.append(groupHead(busy ? '다음에 할 수 있는 연구' : ready.length > 0 ? '지금 시작할 수 있는 연구' : '재료를 모으면 시작할 수 있는 연구', `${sorted.length}건 가운데 ${ready.length}건은 재료가 있다`));
    for (const r of sorted) main.append(openRow(r, lab, cb));
  }
  if (locked.length > 0) main.append(fold('lab-locked', `아직 잠긴 연구 ${locked.length}건`, ui, cb, locked.map((r) => quietRow(r, lab, cb))));
  if (done.length > 0) main.append(fold('lab-done', `끝낸 연구 ${done.length}건`, ui, cb, done.map((r) => quietRow(r, lab, cb))));
  split.append(main);
  const side = el('div', 'fac-side');
  if (picked) side.append(detailCard(picked, lab, cb));
  if (vm.storyGate) side.append(storyGateCard(vm.storyGate, cb));
  // 스토리에 필요한데 아직 잠긴 연구: 무엇이 앞을 막는지
  const blocked = locked.filter((r) => r.story);
  if (blocked.length > 0) {
    const c = el('div', 'ui-card is-quiet research-path');
    c.append(el('span', 'ui-label', '스토리에 필요하지만 잠긴 연구'));
    for (const r of blocked) {
      const p = el('div');
      p.append(el('strong', undefined, r.name), el('span', 'fac-dim', r.note ?? ''));
      c.append(p);
    }
    side.append(c);
  }
  if (side.childElementCount > 0) split.append(side);
  else split.classList.add('single');
  sec.append(split);
  return sec;
}
