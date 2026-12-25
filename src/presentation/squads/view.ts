// 분대 메뉴 (결정 80·90, 16 문서): 격납고에 모여 선 분대원 그림에서 배속하고 뺀다. 이름, 출격 기록, 분대 혜택을 함께 보인다.
// 순수 렌더 함수이고 행동은 콜백으로만 알린다. 전투 중에만 오르는 "분대 레벨"(15 문서)과는 다른 화면이다.
import { cellPips, soldierCells } from '../cells/soldierCells';
import './squads.css';
import { CLASS_NAMES, RANK_NAMES } from '../../content/content';
import { FATIGUE } from '../../content/fatigue';
import { SQUAD_EMBLEMS, SQUAD_ROSTER } from '../../content/squads';
import { squadBenefit } from '../../meta/squads';
import type { SoldierRecord } from '../../squad/contract';
import type { BaseUiState, BaseViewModel, SquadView } from '../base/model';
import { button, classBadge, el, fatigueTag, rankBadge, rosterSubject, sectionHead, type BaseCallbacks, type BaseRenderOptions } from '../base/viewParts';
import { squadEmblem } from './emblem';
import { benefitText, defaultSquadId, deployBlockText, sceneOrder, squadLeaderOf, squadMembers, squadNameBlock, squadNameOf } from './model';
import { memberFigure, squadBackdrop } from './scene';

/** 초상과 이름표. 그림 속 대원과 아래 명단이 같은 모양을 쓴다 */
function namePlate(s: SoldierRecord, opts: BaseRenderOptions, note?: string): HTMLElement {
  const plate = el('span', 'sq-plate');
  const face = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
  if (face) plate.append(face);
  const text = el('span', 'sq-plate-text');
  const name = el('span', 'sq-name');
  name.append(rankBadge(s.rank), el('strong', undefined, s.name));
  const job = el('span', 'sq-job');
  job.append(classBadge(s.classId, s.enhance), el('span', undefined, RANK_NAMES[s.rank]));
  const cells = soldierCells(s);
  text.append(name, job);
  if (cells) text.append(cellPips(cells)); // 체력 칸 규칙이면 지금 장비로 나갈 때의 칸. 이름표가 좁아 따로 한 줄을 쓴다
  if (note) text.append(el('span', 'sq-note', note));
  const block = deployBlockText(s);
  if (block) text.append(el('span', 'sq-note tone-risk', block));
  const tired = fatigueTag(s);
  if (tired) text.append(tired);
  plate.append(text);
  return plate;
}

/** 그림 속 대원 한 명. 그림을 누르면 병영의 대원 창이 열리고, 아래 단추로 예비 인원으로 뺀다 */
function memberPlace(s: SoldierRecord, leader: boolean, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const box = el('div', `sq-member${deployBlockText(s) ? ' is-out' : ''}${leader ? ' is-leader' : ''}`);
  box.dataset.soldier = s.id;
  const open = button('', () => cb.onShowSoldier?.(s.id), 'sq-open', !cb.onShowSoldier);
  open.title = `${s.name} ${CLASS_NAMES[s.classId]} — 병영의 대원 창을 연다`;
  if (leader) open.append(el('span', 'sq-leader-tag', '분대장'));
  open.append(memberFigure(s), namePlate(s, opts));
  const out = button('예비로 빼기', () => cb.onSquadAssign?.(s.id, null), 'sq-out', !cb.onSquadAssign);
  out.setAttribute('aria-label', `${s.name} 예비로 빼기`);
  box.append(open, out);
  return box;
}

/** 분대원이 모여 선 그림. 분대장이 가운데 서고, 정원까지 빈자리는 윤곽으로 보인다 */
function squadScene(vm: BaseViewModel, squad: SquadView, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const fig = el('figure', 'sq-scene');
  const line = el('div', 'sq-line', undefined, { role: 'group', 'aria-label': `${squad.name} 대원` });
  const leader = squadLeaderOf(vm, squad)?.id;
  for (const s of sceneOrder(squadMembers(vm, squad), squad.capacity, leader)) {
    if (s) {
      line.append(memberPlace(s, s.id === leader, cb, opts));
      continue;
    }
    const empty = el('div', 'sq-member is-empty');
    empty.append(el('span', 'sq-ghost', undefined, { 'aria-hidden': 'true' }), el('span', 'sq-empty-text', '빈자리'));
    line.append(empty);
  }
  fig.append(squadBackdrop(), line);
  return fig;
}

/** 표식 고르기. 다른 분대가 쓰는 표식은 막고 까닭을 적는다 */
function emblemPicker(vm: BaseViewModel, squad: SquadView, cb: BaseCallbacks): HTMLElement {
  const row = el('div', 'sq-emblems', undefined, { role: 'group', 'aria-label': '분대 표식' });
  for (const e of SQUAD_EMBLEMS) {
    const user = vm.squads?.find((q) => q.emblem === e.id && q.id !== squad.id);
    const b = button('', () => cb.onSquadEmblem?.(squad.id, e.id), `sq-emblem-btn${squad.emblem === e.id ? ' on' : ''}`, !!user || !cb.onSquadEmblem);
    b.dataset.emblemPick = e.id;
    b.title = user ? `${e.name} — ${user.name}이(가) 쓰는 표식` : e.name;
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', String(squad.emblem === e.id));
    b.append(squadEmblem(e.id));
    row.append(b);
  }
  return row;
}

function renameForm(vm: BaseViewModel, squad: SquadView, cb: BaseCallbacks): HTMLElement {
  const form = el('form', 'sq-rename');
  const id = 'sq-name-input';
  const input = el('input', 'sq-name-input', undefined, { id, type: 'text', maxlength: String(SQUAD_ROSTER.nameMax * 2), autocomplete: 'off' });
  input.value = squad.name;
  const msg = el('span', 'sq-rename-msg', undefined, { role: 'status' });
  const save = el('button', 'ui-btn', '이름 바꾸기');
  save.type = 'submit';
  save.disabled = !cb.onSquadRename;
  form.append(el('label', 'ui-label', '분대 이름', { for: id }), input, save, msg);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const block = squadNameBlock(vm.squads ?? [], squad.id, input.value);
    msg.textContent = block ?? '';
    if (!block) cb.onSquadRename?.(squad.id, input.value);
  });
  return form;
}

function recordPanel(vm: BaseViewModel, squad: SquadView, cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'sq-record');
  box.append(renameForm(vm, squad, cb), emblemPicker(vm, squad, cb));
  const members = squadMembers(vm, squad);
  // 소속 대원만 나갈 때의 혜택. 부상 중인 장교는 함께 나가지 못하므로 뺀다
  const b = benefitText(vm, squadBenefit(vm.squads ?? [], members.filter((s) => !deployBlockText(s))));
  const benefit = el('div', `sq-benefit ${b.on ? 'is-on' : 'is-off'}`);
  benefit.append(el('strong', undefined, b.title), el('span', undefined, b.detail));
  box.append(benefit);
  const stats = el('dl', 'sq-stats');
  for (const [k, v] of [['출격', `${squad.sorties}회`], ['성공', `${squad.successes}회`], ['처치', String(squad.kills)], ['전사', `${squad.fallen.length}명`]] as const) {
    const cell = el('div');
    cell.append(el('dt', undefined, k), el('dd', undefined, v));
    stats.append(cell);
  }
  box.append(stats);
  if (squad.fallen.length > 0) box.append(el('p', 'sq-fallen', `전사: ${squad.fallen.join(', ')}`));
  const foot = el('div', 'sq-foot');
  const ready = members.filter((s) => !deployBlockText(s)).length;
  foot.append(button('이 분대로 출격 준비', () => cb.onSquadLaunch?.(squad.id), 'ui-btn primary sq-launch', ready === 0 || !cb.onSquadLaunch));
  if ((vm.squads?.length ?? 0) > 1 && cb.onSquadDisband) {
    const del = button('해체', () => cb.onSquadDisband?.(squad.id), 'ui-btn ghost sq-disband', members.length > 0);
    del.title = members.length > 0 ? '대원을 모두 예비로 뺀 뒤 해체할 수 있다' : '이 분대의 출격 기록도 사라진다';
    foot.append(del);
  }
  box.append(foot);
  return box;
}

/** 아래 명단: 예비 인원과 다른 분대의 대원. 누르면 지금 보는 분대로 배속한다 */
function pool(vm: BaseViewModel, squad: SquadView, list: readonly SoldierRecord[], key: string, title: string, hint: string, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const sec = el('section', 'sq-pool');
  sec.dataset.pool = key;
  const head = el('header');
  head.append(el('h3', undefined, title), el('span', 'subtitle', `${list.length}명${list.length > 0 ? ` — ${hint}` : ''}`));
  const grid = el('div', 'sq-pool-grid');
  const full = squad.memberIds.length >= squad.capacity;
  for (const s of list) {
    const b = button('', () => cb.onSquadAssign?.(s.id, squad.id), 'sq-card', full || !cb.onSquadAssign);
    b.dataset.soldier = s.id;
    b.title = full ? `${squad.name}이(가) 가득 찼다 (${squad.capacity}명)` : `${squad.name}에 배속한다`;
    b.append(namePlate(s, opts, key === 'others' ? (squadNameOf(vm, s.id) ?? undefined) : undefined));
    grid.append(b);
  }
  sec.append(head, grid);
  return sec;
}

export function renderSquads(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const sec = el('section', 'base-section squads');
  sec.append(sectionHead('분대', '배속한 대원끼리 나가고 장교가 함께 가면 분대 혜택을 받는다. 다른 대원이 섞이면 받지 못한다.'));
  const squads = vm.squads ?? [];
  const squad = squads.find((q) => q.id === (ui.viewSquadId ?? ui.squadId)) ?? squads.find((q) => q.id === defaultSquadId(vm));
  if (!squad) {
    sec.append(el('p', 'ui-text', '분대 정보가 없다.'));
    return sec;
  }
  const bar = el('div', 'sq-tabs', undefined, { role: 'group', 'aria-label': '분대 고르기' });
  for (const q of squads) {
    const b = button('', () => cb.onViewSquad?.(q.id), `sq-tab${q.id === squad.id ? ' on' : ''}`);
    b.dataset.squad = q.id;
    b.setAttribute('aria-pressed', String(q.id === squad.id));
    b.append(squadEmblem(q.emblem), el('strong', undefined, q.name), el('span', 'ui-num', `${q.memberIds.length} / ${q.capacity}명`));
    bar.append(b);
  }
  const limit = squads.length >= (vm.maxSquads ?? squads.length);
  if (cb.onSquadCreate) {
    const add = button(limit ? `분대는 ${squads.length}개까지` : '+ 분대 만들기', () => cb.onSquadCreate?.(), 'ui-btn ghost sq-create', limit);
    bar.append(add);
  }
  const top = el('div', 'sq-top');
  top.append(squadScene(vm, squad, cb, opts), recordPanel(vm, squad, cb));
  const assigned = new Set(squads.flatMap((q) => q.memberIds));
  const reserve = vm.roster.filter((s) => !assigned.has(s.id));
  const others = vm.roster.filter((s) => assigned.has(s.id) && !squad.memberIds.includes(s.id));
  sec.append(bar, top, pool(vm, squad, reserve, 'reserve', '예비 인원', `누르면 ${squad.name}에 배속한다`, cb, opts));
  if (others.length > 0) sec.append(pool(vm, squad, others, 'others', '다른 분대', `누르면 ${squad.name}(으)로 옮긴다`, cb, opts));
  sec.append(el('p', 'subtitle sq-fatigue-hint', `출격 한 번에 피로가 ${FATIGUE.perSortie} 쌓이고, 쉬는 날마다 ${FATIGUE.recoverPerDay}씩 풀린다. 지친 대원도 출격할 수 있다.`));
  return sec;
}
