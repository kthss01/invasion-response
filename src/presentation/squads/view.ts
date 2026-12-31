// 분대 메뉴 (결정 80·90, 16 문서, 18 문서 2~4절): 격납고에 모여 선 분대원 그림 아래에 분대의 정체성 셋(특기, 누적 레벨, 지휘)을 나란히 둔다.
// 순수 렌더 함수이고 행동은 콜백으로만 알린다. 펼친 칸(특기 고르기, 이름·표식, 해체 확인)은 화면 상태 openFolds 에 둔다.
// 화면 글은 전투 중에만 오르는 "분대 레벨"(15 문서)과 분대에 쌓이는 "누적 레벨"을 늘 구별해 쓴다.
import { cellPips, soldierCells } from '../cells/soldierCells';
import './squads.css';
import { COMMAND } from '../../content/commandOrders';
import { RANK_NAMES } from '../../content/content';
import { FATIGUE } from '../../content/fatigue';
import { recordRole } from '../../content/roles';
import { SQUAD_LEVEL_MAX, SQUAD_POINTS, squadLevelProgress } from '../../content/squadLevels';
import { SQUAD_SPECIALTIES, findSquadSpecialty } from '../../content/squadSpecialties';
import { SQUAD_EMBLEMS, SQUAD_ROSTER } from '../../content/squads';
import { SQUAD_SIZE, type SoldierRecord } from '../../squad/contract';
import { isOfficer, type BaseUiState, type BaseViewModel, type SquadView } from '../base/model';
import { jobName } from '../base/mechView';
import { button, classBadge, el, fatigueTag, rankBadge, rosterSubject, type BaseCallbacks, type BaseRenderOptions } from '../base/viewParts';
import { sceneCanvas } from '../stage';
import { squadEmblem } from './emblem';
import { LEVEL_ICONS, squadIcon } from './icons';
import { crewAdvice, defaultSquadId, deployBlockText, levelCells, restText, rotationOf, sceneOrder, squadLeaderOf, squadMembers, squadNameBlock, squadNameOf, squadPerksOf, type SortiePerks } from './model';
import { emblemColor, levelTag, orderWhen, skillRanks, skillWhen, squadCrest } from './perks';
import { memberFigure, squadBackdrop } from './scene';

/** 펼친 칸의 열쇠. 분대마다 따로라 다른 분대로 넘어가면 닫혀 있다 */
const foldKey = (kind: 'spec' | 'edit' | 'disband', squad: SquadView): string => `sq-${kind}:${squad.id}`;
const isOpen = (ui: BaseUiState, key: string): boolean => ui.openFolds?.includes(key) ?? false;

/** 초상과 이름표. 그림 속 대원과 아래 명단이 같은 모양을 쓴다 */
function namePlate(s: SoldierRecord, opts: BaseRenderOptions, note?: string, flags = true): HTMLElement {
  const plate = el('span', 'sq-plate');
  const face = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
  if (face) plate.append(face);
  const text = el('span', 'sq-plate-text');
  const name = el('span', 'sq-name');
  name.append(rankBadge(s.rank), el('strong', undefined, s.name));
  const job = el('span', 'sq-job');
  job.append(classBadge(s.classId, s.enhance), el('span', undefined, RANK_NAMES[s.rank]));
  const cells = soldierCells(s);
  if (cells) job.append(cellPips(cells)); // 체력 칸 규칙이면 지금 장비로 나갈 때의 칸
  text.append(name, job);
  if (note) text.append(el('span', 'sq-note', note));
  if (flags) text.append(...stateFlags(s));
  plate.append(text);
  return plate;
}

/** 쉬는 까닭과 피로. 그림 속 대원은 발치에 띄우고(이름표 높이를 늘리지 않게), 명단 카드는 이름 아래에 적는다 */
function stateFlags(s: SoldierRecord): HTMLElement[] {
  const block = deployBlockText(s);
  const tired = fatigueTag(s);
  return [...(block ? [el('span', 'sq-note tone-risk', block)] : []), ...(tired ? [tired] : [])];
}

interface Lead {
  /** 분대장(장교). 쉬는 중이어도 표시한다 */
  officer: SoldierRecord | null;
  /** 장교가 없을 때 지휘를 대행하는 병장 */
  acting: SoldierRecord | null;
  /** 플레이어가 임명했는가 (아니면 계급이 가장 높은 장교가 저절로 맡았다) */
  named: boolean;
}

function leadOf(vm: BaseViewModel, squad: SquadView, perks: SortiePerks): Lead {
  const officer = squadLeaderOf(vm, squad);
  return { officer, acting: officer ? null : perks.command?.acting ? perks.command.leader : null, named: !!officer && squad.leaderId === officer.id };
}

/** 그림 속 대원 한 명. 그림을 누르면 병영의 대원 창이 열리고, 아래 단추로 분대장에 임명하거나 예비 인원으로 뺀다 */
function memberPlace(s: SoldierRecord, squad: SquadView, lead: Lead, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const leader = s.id === lead.officer?.id;
  const acting = s.id === lead.acting?.id;
  const box = el('div', `sq-member${deployBlockText(s) ? ' is-out' : ''}${leader ? ' is-leader' : ''}${acting ? ' is-acting' : ''}`);
  box.dataset.soldier = s.id;
  const open = button('', () => cb.onShowSoldier?.(s.id), 'sq-open', !cb.onShowSoldier);
  open.title = `${s.name} ${jobName(s)} — 병영의 대원 창을 연다`;
  if (leader) {
    const tag = el('span', `sq-leader-tag${lead.named ? ' is-named' : ''}`, undefined, { title: lead.named ? '임명한 분대장' : '계급이 가장 높은 장교가 저절로 맡았다' });
    tag.append(squadIcon('order', lead.named ? '#0b1119' : '#f2f5f7'), '분대장', el('small', undefined, lead.named ? '임명' : '자동'));
    open.append(tag);
  } else if (acting) {
    const tag = el('span', 'sq-acting-tag', '지휘 대행', { title: '장교가 없어 병장이 지휘를 대행한다' });
    open.append(tag);
  }
  const flags = el('span', 'sq-flags');
  flags.append(...stateFlags(s));
  open.append(memberFigure(s), flags, namePlate(s, opts, restText(s) ?? undefined, false));
  box.append(open, memberActs(s, squad, lead, cb));
  return box;
}

/** 대원 아래의 단추: 분대장으로 임명(장교만), 예비 인원으로 빼기 */
function memberActs(s: SoldierRecord, squad: SquadView, lead: Lead, cb: BaseCallbacks): HTMLElement {
  const leader = s.id === lead.officer?.id;
  const acts = el('div', 'sq-acts');
  // 임명은 장교만. 이미 임명한 분대장에게는 달지 않는다 (되돌리기는 지휘 칸에 있다)
  if (isOfficer(s.rank) && !(leader && lead.named) && cb.onSquadLeader) {
    const b = button('분대장으로', () => cb.onSquadLeader?.(squad.id, s.id), 'sq-lead');
    b.title = leader ? '이 장교를 분대장으로 못 박아 둔다. 더 높은 계급이 들어와도 바뀌지 않는다' : '이 장교를 분대장으로 임명한다. 지휘 명령이 이 장교의 병과를 따른다';
    b.setAttribute('aria-label', `${s.name} 분대장으로 임명`);
    acts.append(b);
  }
  const out = button('예비로 빼기', () => cb.onSquadAssign?.(s.id, null), 'sq-out', !cb.onSquadAssign);
  out.setAttribute('aria-label', `${s.name} 예비로 빼기`);
  acts.append(out);
  return acts;
}

/**
 * 교대조 자리의 대원 한 명: 긴 의자에 앉은 작은 그림 옆에 이름과 상태를 적는다.
 * 쉬는 대원은 피로와 며칠 뒤 회복되는지를, 나갈 수 없는 대원(부상 등)은 그 까닭과 남은 기간을 보인다.
 */
function benchPlace(s: SoldierRecord, squad: SquadView, lead: Lead, cb: BaseCallbacks): HTMLElement {
  const block = deployBlockText(s);
  const leader = s.id === lead.officer?.id;
  const box = el('div', `sq-member is-bench${block ? ' is-out' : ''}${leader ? ' is-leader' : ''}`);
  box.dataset.soldier = s.id;
  const open = button('', () => cb.onShowSoldier?.(s.id), 'sq-open', !cb.onShowSoldier);
  open.title = `${s.name} ${jobName(s)} — 병영의 대원 창을 연다`;
  const seat = el('span', 'sq-seat', undefined, { 'aria-hidden': 'true' });
  seat.append(memberFigure(s));
  const text = el('span', 'sq-plate-text');
  const name = el('span', 'sq-name');
  name.append(rankBadge(s.rank), el('strong', undefined, s.name));
  if (leader) name.append(el('span', 'sq-mini-tag', '분대장', { title: lead.named ? '임명한 분대장' : '계급이 가장 높은 장교가 저절로 맡았다' }));
  const job = el('span', 'sq-job');
  job.append(classBadge(s.classId, s.enhance), el('span', undefined, RANK_NAMES[s.rank]));
  // 상태 한 줄: 못 나가는 까닭 → 피로 단계 → 며칠 뒤 회복. 아무것도 없으면 "쉬는 중"
  const state = el('span', 'sq-state');
  const tired = fatigueTag(s);
  const rest = restText(s);
  if (block) state.append(el('span', 'sq-block', block));
  if (tired) state.append(tired);
  if (rest) state.append(el('span', 'sq-rest', rest));
  if (!block && !tired) state.append(el('span', 'sq-rest is-ready', '쉬는 중 · 바로 나갈 수 있다'));
  text.append(name, job, state);
  open.append(seat, text);
  box.append(open, memberActs(s, squad, lead, cb));
  return box;
}

/** 빈자리 하나 (윤곽). 앞줄은 서 있는 윤곽, 교대조는 작은 윤곽 */
function emptyPlace(text: string): HTMLElement {
  const empty = el('div', 'sq-member is-empty');
  empty.append(el('span', 'sq-ghost', undefined, { 'aria-hidden': 'true' }), el('span', 'sq-empty-text', text));
  return empty;
}

/** 사람이 모자랄 때의 안내와 단추: 예비 인원으로 채우거나 병영으로 간다 */
function crewNote(vm: BaseViewModel, squad: SquadView, cb: BaseCallbacks): HTMLElement | null {
  const advice = crewAdvice(vm, squad);
  if (!advice) return null;
  const box = el('div', `sq-advice is-${advice.tone}`, undefined, { role: 'status' });
  const text = el('p');
  text.append(el('strong', undefined, advice.title), el('span', undefined, advice.text));
  box.append(el('span', 'sq-advice-mark', advice.tone === 'note' ? 'i' : '!', { 'aria-hidden': 'true' }), text);
  if (advice.act === 'fill') {
    const b = button('예비 인원으로 채우기', () => cb.onSquadFill?.(squad.id), 'ui-btn sq-fill-crew', !cb.onSquadFill);
    b.title = '덜 지친 예비 인원부터 이 분대의 빈자리에 배속한다';
    box.append(b);
  } else box.append(button('병영으로 가기', () => cb.onTab('barracks'), 'ui-btn sq-to-barracks'));
  return box;
}

/** 표식 고르기. 다른 분대가 쓰는 표식은 막고 까닭을 적는다 */
function emblemPicker(vm: BaseViewModel, squad: SquadView, cb: BaseCallbacks): HTMLElement {
  const row = el('div', 'sq-emblems', undefined, { role: 'group', 'aria-label': '분대 표식' });
  for (const e of SQUAD_EMBLEMS) {
    const user = vm.squads?.find((q) => q.emblem === e.id && q.id !== squad.id);
    const b = button('', () => cb.onSquadEmblem?.(squad.id, e.id), `sq-emblem-btn${squad.emblem === e.id ? ' on' : ''}`, !!user || !cb.onSquadEmblem);
    b.dataset.emblemPick = e.id;
    b.title = user ? `${e.name} — 쓰는 분대: ${user.name}` : e.name;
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

/** 그림 위의 머리띠: 표식과 이름, 기록 한 줄, 이름·표식 바꾸기와 해체(작은 단추), 출격 준비 */
function banner(vm: BaseViewModel, ui: BaseUiState, squad: SquadView, ready: number, cb: BaseCallbacks): HTMLElement {
  const box = el('header', 'sq-banner');
  const title = el('div', 'sq-title');
  title.append(squadCrest(squad, 'big'), el('h3', undefined, squad.name), el('span', 'ui-num sq-count', `${squad.memberIds.length} / ${squad.capacity}명`));
  const editKey = foldKey('edit', squad);
  const edit = button('이름·표식', () => cb.onFold?.(editKey), `ui-btn ghost sq-edit-btn${isOpen(ui, editKey) ? ' on' : ''}`, !cb.onFold);
  edit.dataset.fold = editKey;
  edit.setAttribute('aria-expanded', String(isOpen(ui, editKey)));
  title.append(edit);
  // 기록 넷은 한 줄로. 전사자 이름은 가리키면 보인다
  const stats = el('dl', 'sq-stats');
  for (const [k, v] of [['출격', squad.sorties], ['성공', squad.successes], ['처치', squad.kills], ['전사', squad.fallen.length]] as const) {
    const cell = el('div');
    cell.append(el('dt', undefined, k), el('dd', 'ui-num', String(v)));
    if (k === '전사' && squad.fallen.length > 0) cell.title = `전사: ${squad.fallen.join(', ')}`;
    stats.append(cell);
  }
  const foot = el('div', 'sq-foot');
  if ((vm.squads?.length ?? 0) > 1 && cb.onSquadDisband) {
    const key = foldKey('disband', squad);
    const del = button('해체', () => cb.onFold?.(key), 'ui-btn ghost sq-disband', squad.memberIds.length > 0 || !cb.onFold);
    del.dataset.fold = key;
    del.title = squad.memberIds.length > 0 ? '대원을 모두 예비로 뺀 뒤 해체할 수 있다. 해체하면 누적 레벨과 기록이 사라진다' : '해체하면 누적 레벨과 기록이 사라진다';
    foot.append(del);
  }
  foot.append(button('이 분대로 출격 준비', () => cb.onSquadLaunch?.(squad.id), 'ui-btn primary sq-launch', ready === 0 || !cb.onSquadLaunch));
  box.append(title, stats, foot);
  return box;
}

/** 해체 확인: 사라지는 것을 먼저 알리고 한 번 더 묻는다 */
function disbandConfirm(squad: SquadView, cb: BaseCallbacks): HTMLElement {
  const p = squadLevelProgress(squad.points);
  const box = el('div', 'sq-confirm', undefined, { role: 'alertdialog', 'aria-label': `${squad.name} 해체 확인` });
  const text = el('p');
  text.append(el('strong', undefined, `분대 해체 — ${squad.name}.`), ` 누적 레벨 ${p.level}(${squad.points}점)과 출격 기록이 사라지고 되돌릴 수 없다.`);
  const yes = button('해체한다', () => cb.onSquadDisband?.(squad.id), 'ui-btn danger sq-disband-yes');
  const no = button('그만둔다', () => cb.onFold?.(foldKey('disband', squad)), 'ui-btn sq-disband-no');
  box.append(text, yes, no);
  return box;
}

/**
 * 분대원이 모인 그림 (19 문서 8절). 앞줄에는 다음에 나가는 대원이 밝고 크게 서고(분대장이 가운데),
 * 그 뒤 긴 의자에는 쉬는 교대조와 나갈 수 없는 대원이 앉는다. 정원까지 남은 빈자리는 윤곽으로 보인다
 */
function squadScene(vm: BaseViewModel, ui: BaseUiState, squad: SquadView, perks: SortiePerks, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const fig = el('figure', 'sq-scene');
  const members = squadMembers(vm, squad);
  const lead = leadOf(vm, squad, perks);
  fig.append(squadBackdrop(), banner(vm, ui, squad, members.filter((s) => !deployBlockText(s)).length, cb));
  if (isOpen(ui, foldKey('edit', squad))) {
    const edit = el('div', 'sq-edit');
    edit.append(renameForm(vm, squad, cb), emblemPicker(vm, squad, cb));
    fig.append(edit);
  }
  if (isOpen(ui, foldKey('disband', squad)) && squad.memberIds.length === 0) fig.append(disbandConfirm(squad, cb));
  // 출격 준비에서 이 분대의 칸을 손봤으면 그 배치를, 아니면 자동 채움이 고를 대원을 "다음 출격"으로 본다
  const planned = ui.squadId === squad.id && ui.slots.some((id) => id !== null && squad.memberIds.includes(id)) ? ui.slots : undefined;
  const rot = rotationOf(vm, squad, planned);
  const seats = Math.max(0, Math.min(vm.squadSize, SQUAD_SIZE.max));
  const gaps = Math.min(squad.capacity - members.length, planned ? planned.slice(0, seats).filter((id) => id === null).length : Math.max(0, seats - rot.going.length));
  // 앞줄: 다음에 나가는 대원. 밝고 크게 선다
  const stage = el('div', 'sq-stage');
  const goingTag = el('span', 'sq-zone-tag is-going');
  goingTag.append(el('i', undefined, undefined, { 'aria-hidden': 'true' }), `다음 출격 ${rot.going.length}명`);
  stage.append(goingTag);
  const line = el('div', 'sq-line', undefined, { role: 'group', 'aria-label': `${squad.name} — 다음에 나가는 대원 ${rot.going.length}명` });
  line.style.setProperty('--seats', String(rot.going.length + gaps));
  line.dataset.seats = String(rot.going.length + gaps);
  for (const s of sceneOrder(rot.going, rot.going.length + gaps, (lead.officer ?? lead.acting)?.id)) line.append(s ? memberPlace(s, squad, lead, cb, opts) : emptyPlace('빈자리'));
  stage.append(line);
  fig.append(stage);
  // 교대조: 뒤쪽 긴 의자. 쉬는 대원, 나갈 수 없는 대원, 남은 빈자리
  const spare = squad.capacity - members.length - gaps;
  const bench = el('div', 'sq-bench');
  const benchHead = el('div', 'sq-bench-head');
  const benchTag = el('span', 'sq-zone-tag is-bench');
  benchTag.append(el('i', undefined, undefined, { 'aria-hidden': 'true' }), `교대조 ${rot.bench.length}명`);
  benchHead.append(benchTag, el('span', 'sq-bench-note', rot.bench.length > 0 ? '쉬면서 차례를 기다린다. 같은 분대원끼리는 누가 나가도 혜택이 그대로다' : '쉬는 대원이 없다'));
  bench.append(benchHead);
  const rows = el('div', 'sq-bench-rows');
  if (rot.bench.length > 0) {
    const g = el('div', 'sq-bench-grid', undefined, { role: 'group', 'aria-label': `쉬는 교대조 ${rot.bench.length}명` });
    for (const s of rot.bench) g.append(benchPlace(s, squad, lead, cb));
    rows.append(g);
  }
  if (rot.out.length > 0) {
    const g = el('div', 'sq-bench-grid is-out', undefined, { role: 'group', 'aria-label': `나갈 수 없는 대원 ${rot.out.length}명` });
    const tag = el('span', 'sq-zone-tag is-out');
    tag.append(el('i', undefined, undefined, { 'aria-hidden': 'true' }), `못 나감 ${rot.out.length}명`);
    g.append(tag);
    for (const s of rot.out) g.append(benchPlace(s, squad, lead, cb));
    rows.append(g);
  }
  if (spare > 0) {
    const g = el('div', 'sq-vacant', undefined, { role: 'group', 'aria-label': `빈자리 ${spare}` });
    for (let i = 0; i < spare; i++) g.append(emptyPlace(''));
    g.append(el('span', 'sq-vacant-text', `빈자리 ${spare}`));
    rows.append(g);
  }
  bench.append(rows);
  const note = crewNote(vm, squad, cb);
  if (note) bench.append(note);
  fig.append(bench);
  // 막 만든 분대: 받은 특기를 알리고 다음에 할 일을 적는다
  const sp = findSquadSpecialty(squad.specialty);
  if (members.length === 0 && squad.sorties === 0 && sp) {
    const fresh = el('p', 'sq-new', undefined, { role: 'status' });
    fresh.append(squadIcon(sp.id, emblemColor(squad), 'big'), el('strong', undefined, `새 분대가 받은 특기: ${sp.name}`), el('span', undefined, `고유 스킬 ${sp.skill.name}. 특기는 아래에서 언제든 무료로 바꾼다. 명단의 대원을 누르면 이 분대에 배속한다.`));
    stage.append(fresh);
  }
  return fig;
}

// ─── 정체성 셋: 특기 · 누적 레벨 · 지휘 ──────────────────────

function panelHead(label: string, ...rest: (HTMLElement | string)[]): HTMLElement {
  const h = el('header', 'sq-panel-head');
  h.append(el('span', 'term-label', `■ ${label}`), ...rest);
  return h;
}

/** 특기: 고유 스킬의 움직이는 장면, 이름과 단계, 언제 나가는지 */
function specialtyPanel(ui: BaseUiState, squad: SquadView, perks: SortiePerks, cb: BaseCallbacks): HTMLElement {
  const box = el('section', 'sq-panel sq-spec');
  const sp = perks.skill.specialty ?? findSquadSpecialty(squad.specialty);
  if (!sp) return box;
  const color = emblemColor(squad);
  const key = foldKey('spec', squad);
  const change = button('특기 바꾸기', () => cb.onFold?.(key), 'ui-btn sq-spec-change', !cb.onFold || !cb.onSquadSpecialty);
  change.dataset.fold = key;
  change.setAttribute('aria-expanded', String(isOpen(ui, key)));
  change.title = '무료이고 언제든 바꿀 수 있다';
  const name = el('strong', 'sq-spec-name');
  name.append(squadIcon(sp.id, color), sp.name);
  box.append(panelHead('특기', name, change));
  box.dataset.specialty = sp.id;
  // 이 화면에서 저절로 움직이는 그림은 이것 하나다 (다른 그림을 가리키는 동안은 그쪽이 움직인다)
  box.append(sceneCanvas(`squad_${sp.id}`, box, { autoplay: true }));
  const skill = el('div', 'sq-skill');
  skill.append(el('strong', undefined, sp.skill.name), skillRanks(sp, perks.skill.rank), el('span', 'sq-when', skillWhen(sp, perks.skill.level)));
  // 이른 단계까지의 효과를 한 줄씩. 아직 열리지 않은 단계는 단계 표시를 가리키면 보인다
  const lines = el('ul', 'sq-rank-lines');
  sp.skill.ranks.slice(0, perks.skill.rank).forEach((t, i) => {
    const li = el('li');
    if (i > 0) li.append(el('i', undefined, i === 1 ? 'Ⅱ' : 'Ⅲ'));
    li.append(t);
    lines.append(li);
  });
  box.append(skill, lines);
  return box;
}

/** 특기 바꾸기: 여섯 장을 한 줄로 펼친다. 가리킨 카드의 장면이 움직이고, 다른 분대가 쓰는 특기는 그 분대 표식과 함께 잠겨 보인다 */
function specialtyPicker(vm: BaseViewModel, squad: SquadView, cb: BaseCallbacks): HTMLElement {
  const box = el('section', 'sq-panel sq-spec-pick');
  const key = foldKey('spec', squad);
  const close = button('닫기', () => cb.onFold?.(key), 'ui-btn ghost sq-spec-close');
  close.dataset.fold = key;
  box.append(panelHead('특기 고르기', el('span', 'sq-spec-free', '무료 · 언제든 바꿀 수 있다 · 분대마다 달라야 한다'), close));
  const grid = el('div', 'sq-spec-grid', undefined, { role: 'group', 'aria-label': `${squad.name} 특기 고르기` });
  for (const sp of SQUAD_SPECIALTIES) {
    const owner = vm.squads?.find((q) => q.specialty === sp.id && q.id !== squad.id);
    const on = squad.specialty === sp.id;
    const card = button('', () => {
      if (owner || on) return;
      cb.onFold?.(key);
      cb.onSquadSpecialty?.(squad.id, sp.id);
    }, `sq-spec-card${on ? ' on' : ''}${owner ? ' is-taken' : ''}`);
    card.dataset.specialty = sp.id;
    card.setAttribute('aria-pressed', String(on));
    // 잠긴 카드도 가리켜 장면을 볼 수 있게 disabled 대신 aria-disabled 를 쓴다
    if (owner) card.setAttribute('aria-disabled', 'true');
    const name = el('strong', 'sq-spec-name');
    name.append(squadIcon(sp.id, emblemColor(owner ?? squad)), sp.name);
    card.append(sceneCanvas(`squad_${sp.id}`, card, { small: true }), name, el('span', 'sq-skill-name', sp.skill.name), el('span', 'sq-when', sp.skill.when), el('span', 'sq-line-text', sp.line));
    if (owner) {
      const who = el('span', 'sq-spec-owner');
      who.append(squadIcon('lock', '#c5d0d8'), squadCrest(owner), `쓰는 분대: ${owner.name}`);
      card.append(who);
    } else if (on) card.append(el('span', 'sq-spec-owner is-own', '지금 특기'));
    grid.append(card);
  }
  box.append(grid);
  return box;
}

/** 누적 레벨: 큰 숫자, 다음까지 막대, 열 칸 띠. 칸을 가리키거나 초점을 주면 그 혜택의 글이 아래에 뜬다 */
function levelPanel(squad: SquadView): HTMLElement {
  const box = el('section', 'sq-panel sq-level');
  const p = squadLevelProgress(squad.points);
  const color = emblemColor(squad);
  box.style.setProperty('--crest', color);
  box.append(panelHead('누적 레벨', el('span', 'sq-panel-note', '작전마다 오른 분대 레벨이 쌓인다')));
  const main = el('div', 'sq-lv-main');
  const num = el('div', 'sq-lv-num ui-num', String(p.level), { 'aria-label': `누적 레벨 ${p.level}` });
  const side = el('div', 'sq-lv-side');
  const bar = el('div', 'sq-lv-bar', undefined, { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(p.frac * 100)), 'aria-label': '다음 누적 레벨까지' });
  const fill = el('i');
  fill.style.width = `${Math.round(p.frac * 100)}%`;
  bar.append(fill);
  side.append(el('span', 'sq-lv-points ui-num', p.to === null ? `${p.points}점 · 최고 레벨` : `${p.points} / ${p.to}점`), bar, el('span', 'sq-lv-next', p.next ? `다음 ${p.next.level} · ${p.next.name}` : '모든 혜택이 열렸다'));
  main.append(num, side);
  const detail = el('p', 'sq-lv-detail', undefined, { 'aria-live': 'polite' });
  const cells = levelCells(squad.points);
  const show = (i: number): void => {
    const c = cells[i];
    const state = c.state === 'open' ? '열림' : c.state === 'next' ? `다음 · ${c.need}점 더` : `잠김 · ${c.need}점 더`;
    detail.replaceChildren(el('strong', undefined, `누적 ${c.def.level} — ${c.def.name}`), el('span', `sq-lv-state is-${c.state}`, state), el('span', undefined, c.def.text));
  };
  const resting = Math.min(p.level, SQUAD_LEVEL_MAX - 1); // 평소에는 다음에 열릴 칸(최고 레벨이면 마지막 칸)을 보인다
  const strip = el('div', 'sq-lv-strip', undefined, { role: 'group', 'aria-label': '누적 레벨 혜택' });
  cells.forEach((c, i) => {
    const look = LEVEL_ICONS[i];
    const b = el('button', `sq-lv-cell is-${c.state}`);
    b.type = 'button';
    b.dataset.level = String(c.def.level);
    b.setAttribute('aria-label', `누적 레벨 ${c.def.level} ${c.def.name}: ${c.def.text} (${c.state === 'open' ? '열림' : `${c.need}점 더`})`);
    const tone = c.state === 'open' ? color : c.state === 'next' ? '#ffd166' : '#55626d';
    b.append(squadIcon(look.icon === 'skill' ? squad.specialty : look.icon, tone));
    const pips = el('span', 'sq-lv-pips');
    for (let k = 0; k < look.tier; k++) pips.append(el('i'));
    b.append(pips, el('span', 'sq-lv-no ui-num', String(c.def.level)));
    b.addEventListener('pointerenter', () => show(i));
    b.addEventListener('focus', () => show(i));
    b.addEventListener('pointerleave', () => show(resting));
    b.addEventListener('blur', () => show(resting));
    strip.append(b);
  });
  show(resting);
  box.append(main, strip, detail, el('p', 'sq-lv-how', `작전 한 번 = 그 작전에서 이른 분대 레벨(최대 ${SQUAD_POINTS.battleMax}) + 성공 ${SQUAD_POINTS.success}점. 줄지 않는다.`));
  return box;
}

/** 지휘: 분대장의 얼굴과 계급, 그 장교가 내리는 명령의 장면과 간격. 장교가 없으면 대행 병장, 병장도 없으면 비어 있는 까닭 */
function commandPanel(vm: BaseViewModel, squad: SquadView, perks: SortiePerks, lead: Lead, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const box = el('section', 'sq-panel sq-cmd');
  const cmd = perks.command;
  const kind = !cmd ? null : cmd.acting ? '지휘 대행' : lead.named && cmd.leader.id === lead.officer?.id ? '분대장 · 임명' : '분대장 · 자동';
  box.append(panelHead('지휘', ...(kind ? [el('span', `ui-tag sq-cmd-kind${cmd?.acting ? ' is-acting' : ''}`, kind)] : [])));
  if (!cmd) {
    const none = el('div', 'sq-cmd-none');
    const members = squadMembers(vm, squad);
    // 병과가 없는 신병은 계급이 올라도 내릴 명령이 없다 (명령은 병과마다 하나)
    const why = members.length === 0 ? '대원이 없다.' : members.every((s) => deployBlockText(s)) ? '출격할 수 있는 대원이 없다.' : perks.rankBonus ? '분대장에게 아직 병과가 없다.' : '병장 이상이 없다.';
    none.append(squadIcon('order', '#55626d', 'big'), el('strong', undefined, '지휘 없음'), el('span', undefined, `${why} 병장은 지휘를 대행하고, 장교(소위부터)는 분대장이 되어 병과에 맞는 명령을 내린다.`));
    box.append(none);
  } else {
    const who = el('div', 'sq-cmd-who');
    const s = cmd.leader;
    const face = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
    if (face) who.append(face);
    const text = el('div', 'sq-cmd-id');
    const name = el('span', 'sq-name');
    name.append(rankBadge(s.rank), el('strong', undefined, s.name));
    // 명령은 직업(기갑 > 감응 > 병과)을 따른다. 감응병은 병과 대신 감응병으로 적어 명령이 왜 감응 쪽인지 알게 한다
    text.append(name, el('span', 'sq-job', `${recordRole(s) === 'psi' ? '감응병' : jobName(s)} · ${RANK_NAMES[s.rank]}`));
    // 얼굴 옆에 그 장교가 내리는 명령의 장면. 이 칸을 가리키면 움직인다
    who.append(text, sceneCanvas(cmd.order.id, box, { small: true }));
    box.append(who);
    const order = el('div', 'sq-order');
    order.dataset.order = cmd.order.id;
    const title = el('div', 'sq-order-name');
    title.append(squadIcon('order', '#f2f5f7'), el('strong', undefined, cmd.order.name), el('span', 'sq-when', orderWhen(cmd)));
    order.append(title, el('span', 'sq-line-text', cmd.order.text));
    if (!cmd.acting && s.rank >= COMMAND.seniorRank) order.append(el('span', 'sq-line-text is-senior', `대위부터: ${cmd.order.senior}`));
    box.append(order);
  }
  // 계급 보너스. E2E 가 읽는 .sq-record .sq-benefit.is-on 을 지킨다
  const benefit = el('div', `sq-benefit ${perks.rankBonus ? 'is-on' : 'is-off'}`);
  benefit.append(el('strong', undefined, perks.rankBonus ? '계급 보너스' : '계급 보너스 없음'), el('span', undefined, perks.rankBonus ? perks.rankBonus.replace(/, /g, ' · ') : cmd?.acting ? '병장의 대행에는 없다. 명령도 드물게 나간다' : '장교(소위부터)가 지휘하면 받는다'));
  box.append(benefit);
  const foot = el('p', 'sq-cmd-foot');
  if (lead.officer && cmd && cmd.leader.id !== lead.officer.id) foot.append(el('span', 'tone-risk', `분대장 ${lead.officer.name}: ${deployBlockText(lead.officer) ?? '출격 불가'}. `));
  if (lead.named && cb.onSquadLeader) {
    const auto = button('자동으로 되돌리기', () => cb.onSquadLeader?.(squad.id, null), 'ui-btn ghost sq-lead-auto');
    auto.title = '계급이 가장 높은 장교가 다시 분대장을 맡는다';
    foot.append(auto);
  } else if (lead.officer) foot.append(el('span', undefined, '계급이 가장 높은 장교가 맡는다. 그림 속 장교의 "분대장으로"로 바꾼다.'));
  if (foot.childNodes.length > 0) box.append(foot);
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
    b.title = full ? `가득 찬 분대: ${squad.name} (${squad.capacity}명)` : `${squad.name}에 배속한다`;
    b.append(namePlate(s, opts, key === 'others' ? (squadNameOf(vm, s.id) ?? undefined) : undefined));
    grid.append(b);
  }
  sec.append(head, grid);
  return sec;
}

/** 분대 전환 단추: 표식, 이름, 특기 그림, 누적 레벨, 인원 */
function squadTab(q: SquadView, on: boolean, cb: BaseCallbacks): HTMLElement {
  const b = button('', () => cb.onViewSquad?.(q.id), `sq-tab${on ? ' on' : ''}`);
  b.dataset.squad = q.id;
  b.setAttribute('aria-pressed', String(on));
  const sp = findSquadSpecialty(q.specialty);
  b.append(squadCrest(q), el('strong', undefined, q.name));
  if (sp) {
    const icon = squadIcon(sp.id, emblemColor(q));
    icon.title = `특기: ${sp.name}`;
    b.append(icon);
  }
  b.append(levelTag(q.points), el('span', 'ui-num', `${q.memberIds.length}/${q.capacity}`));
  return b;
}

export function renderSquads(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const sec = el('section', 'base-section squads');
  const head = el('div', 'base-head sq-head');
  head.append(el('h2', undefined, '분대'));
  sec.append(head);
  const squads = vm.squads ?? [];
  const squad = squads.find((q) => q.id === (ui.viewSquadId ?? ui.squadId)) ?? squads.find((q) => q.id === defaultSquadId(vm));
  if (!squad) {
    sec.append(el('p', 'ui-text', '분대 정보가 없다.'));
    return sec;
  }
  const bar = el('div', 'sq-tabs', undefined, { role: 'group', 'aria-label': '분대 고르기' });
  for (const q of squads) bar.append(squadTab(q, q.id === squad.id, cb));
  const limit = squads.length >= (vm.maxSquads ?? squads.length);
  if (cb.onSquadCreate) {
    const add = button(limit ? `분대는 ${squads.length}개까지` : '+ 분대 만들기', () => cb.onSquadCreate?.(), 'ui-btn ghost sq-create', limit);
    add.title = '새 분대는 아직 아무도 쓰지 않는 특기를 받는다';
    bar.append(add);
  }
  head.append(bar);
  const perks = squadPerksOf(vm, squad);
  const lead = leadOf(vm, squad, perks);
  sec.append(squadScene(vm, ui, squad, perks, cb, opts));
  if (isOpen(ui, foldKey('spec', squad))) sec.append(specialtyPicker(vm, squad, cb));
  else {
    const record = el('div', 'sq-record');
    record.append(specialtyPanel(ui, squad, perks, cb), levelPanel(squad), commandPanel(vm, squad, perks, lead, cb, opts));
    sec.append(record);
  }
  const assigned = new Set(squads.flatMap((q) => q.memberIds));
  const reserve = vm.roster.filter((s) => !assigned.has(s.id));
  const others = vm.roster.filter((s) => assigned.has(s.id) && !squad.memberIds.includes(s.id));
  sec.append(pool(vm, squad, reserve, 'reserve', '예비 인원', `누르면 ${squad.name}에 배속한다`, cb, opts));
  if (others.length > 0) sec.append(pool(vm, squad, others, 'others', '다른 분대', `누르면 옮긴다 → ${squad.name}`, cb, opts));
  sec.append(el('p', 'subtitle sq-fatigue-hint', `한 분대의 대원끼리만 나가면 고유 스킬과 지휘가 켜진다. 다른 분대나 예비 인원이 섞이면 꺼진다. 출격 한 번에 피로가 ${FATIGUE.perSortie} 쌓이고, 쉬는 날마다 ${FATIGUE.recoverPerDay}씩 풀린다.`));
  return sec;
}
