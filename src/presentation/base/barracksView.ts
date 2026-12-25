// 기지 병영 화면 (결정 57): 선택을 기다리는 대원, 얼굴이 먼저 보이는 명단, 대원 상세, 병과 선택, 진급, 추모 명단.
// 순수 렌더 함수이고 행동은 콜백으로만 알린다.
import { cellPips, guardText, soldierCells } from '../cells/soldierCells';
import { CLASS_NAMES, RANK_NAMES, weaponName } from '../../content/content';
import { CLASS_WEAPON_KIND } from '../../content/visuals';
import type { SoldierRecord } from '../../squad/contract';
import { barracksSwitch, renderPilotBarracks } from './pilotBarracks';
import { gunStatsText, isDeployable, isOfficer, rankProgress, soldierGunName, weaponStatText, type BaseUiState, type BaseViewModel, type ClassChoiceView, type PromotionView, type RecruitmentView } from './model';
import { fatigueStage, fatigueText } from '../../content/fatigue';
import { squadNameOf } from '../squads/model';
import { type BaseCallbacks, type BaseRenderOptions, rosterSubject, el, button, classBadge, fatigueTag, rankBadge, tacticsBlock } from './viewParts';
import { facilityHead, groupHead, meter } from './facilityParts';
import { mechPanel } from './mechPanel';
import { jobName, suitMissing } from './mechView';
import { psiDetail } from './psiLabView';

const needsClass = (vm: BaseViewModel, s: SoldierRecord): boolean => vm.classChoice?.pending.includes(s.id) ?? false;
const promotionOf = (vm: BaseViewModel, s: SoldierRecord): PromotionView | undefined => vm.promotions.find((p) => p.soldierId === s.id);

function statusTag(vm: BaseViewModel, s: SoldierRecord): HTMLElement {
  const job = vm.enhance?.soldiers[s.id]?.job;
  if (s.status === 'enhancing') return el('span', 'soldier-status tone-caution', job ? `강화 중 · ${job.paused ? '시설이 없어 멈춤' : `${job.daysLeft}일 남음`}` : '강화 작업 중');
  if (s.status === 'ready' && suitMissing(s)) return el('span', 'soldier-status tone-risk', '슈트 없음');
  return isDeployable(s) ? el('span', 'soldier-status tone-safe', '출격 가능') : el('span', 'soldier-status tone-risk', `부상 · ${s.woundMissions}작전 뒤 복귀`);
}

/** 선택을 기다리는 대원 띠: 병과 선택 먼저, 그다음 진급 */
function pendingStrip(vm: BaseViewModel, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement | null {
  const list = vm.roster.filter((s) => needsClass(vm, s) || promotionOf(vm, s)).sort((a, b) => Number(needsClass(vm, b)) - Number(needsClass(vm, a)));
  // 감응 단계가 올라 능력을 고를 대원 (강화 병사 09 6절): 강화 창의 감응 탭으로 바로 간다
  const psi = cb.onOpenEnhance ? (vm.enhance?.psi?.gifted.filter((g) => g.choices.length > 0) ?? []) : [];
  if (list.length + psi.length === 0) return null;
  const box = el('div', 'pending-strip');
  box.append(el('strong', 'pending-title', `선택을 기다리는 대원 ${new Set([...list, ...psi.map((g) => g.soldier)].map((s) => s.id)).size}명`));
  for (const g of psi) {
    const go = button('', () => cb.onOpenEnhance?.(g.soldier.id, 'psi'), 'pending-go');
    go.dataset.pendingPsi = g.soldier.id;
    const face = opts.portrait?.(g.soldier.classId, g.soldier.loadout.weaponTier, rosterSubject(g.soldier));
    if (face) go.append(face);
    const t = el('span', 'pending-text');
    t.append(el('b', undefined, g.soldier.name), el('span', undefined, `감응 ${g.choices[0].level}단계 — 능력을 고른다`));
    go.append(t);
    box.append(go);
  }
  for (const s of list) {
    const promo = promotionOf(vm, s);
    const cls = needsClass(vm, s);
    // 진급은 스킬 트리로 바로, 병과 선택은 아래 상세의 병과 카드로
    const go = button('', () => (!cls && cb.onOpenSkillTree && s.classId !== 'rookie' ? cb.onOpenSkillTree(s.id) : cb.onSelectSoldier(s.id)), 'pending-go');
    go.dataset.pending = s.id;
    const face = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
    if (face) go.append(face);
    const t = el('span', 'pending-text');
    t.append(el('b', undefined, s.name), el('span', undefined, cls ? '병과를 고른다' : `${promo ? RANK_NAMES[promo.rank] : ''} 진급 — 능력을 고른다`));
    go.append(t);
    box.append(go);
  }
  return box;
}

function soldierRow(vm: BaseViewModel, s: SoldierRecord, selected: boolean, cb: BaseCallbacks, opts: BaseRenderOptions = {}): HTMLElement {
  const cls = needsClass(vm, s);
  const promo = promotionOf(vm, s) !== undefined;
  const row = button('', () => cb.onSelectSoldier(s.id), `soldier-row${selected ? ' selected' : ''}${isDeployable(s) ? '' : ' wounded'}${cls || promo ? ' pending' : ''}`);
  row.dataset.soldier = s.id;
  row.setAttribute('aria-pressed', String(selected));
  // 얼굴이 맨 앞 (결정 52·57): 64px 캔버스를 그대로 보여 픽셀이 고르다
  const face = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
  if (face) face.classList.add('row-portrait');
  const text = el('span', 'soldier-text');
  const name = el('span', 'soldier-line');
  name.append(rankBadge(s.rank), el('span', 'soldier-name', s.name));
  if (cls) name.append(el('span', 'ui-tag tone-caution class-pending', '병과 선택'));
  else if (promo) name.append(el('span', 'ui-tag tone-caution promo-pending', '진급'));
  const job = el('span', 'soldier-line soldier-job');
  job.append(classBadge(s.classId, s.enhance), el('span', undefined, `${jobName(s)} · ${RANK_NAMES[s.rank]}`), el('span', 'soldier-aim', `조준 ${s.aim}`));
  const state = el('span', 'soldier-line soldier-state');
  state.append(statusTag(vm, s));
  const squad = squadNameOf(vm, s.id);
  if (squad) state.append(el('span', 'soldier-squad', squad));
  const tired = fatigueTag(s);
  if (tired) state.append(tired);
  text.append(name, job, state);
  row.append(face ?? el('span', 'row-portrait'), text);
  return row;
}

function gearName(vm: BaseViewModel, id: string): string {
  return vm.armors.find((a) => a.id === id)?.name ?? vm.items.find((i) => i.id === id)?.name ?? id;
}

function promotionPanel(p: PromotionView, s: SoldierRecord, cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'promotion term-box');
  box.append(el('span', 'term-label', `진급 — ${RANK_NAMES[p.rank]}`));
  if (p.newClass) box.append(el('p', 'promo-class', `병과 배정: ${CLASS_NAMES[p.newClass]}`));
  box.append(el('p', 'subtitle', `${p.aimGain > 0 ? `조준 +${p.aimGain}. ` : ''}두 능력 중 하나를 고르세요 (되돌릴 수 없음).`));
  const choices = el('div', 'promo-choices');
  for (const c of p.choices) {
    const b = button('', () => cb.onPromote(s.id, c.id), 'promo-choice');
    b.dataset.ability = c.id;
    b.append(el('strong', undefined, c.name), el('span', undefined, c.desc));
    choices.append(b);
  }
  box.append(choices);
  return box;
}

function soldierDetail(vm: BaseViewModel, s: SoldierRecord, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const d = el('div', 'soldier-detail panel-lite');
  const head = el('div', 'detail-head');
  const portrait = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
  if (portrait) head.append(portrait);
  const title = el('div', 'detail-title');
  const job = el('span', 'soldier-line soldier-job');
  job.append(rankBadge(s.rank), classBadge(s.classId, s.enhance), el('span', undefined, `${jobName(s)} · ${RANK_NAMES[s.rank]}`));
  const prog = rankProgress(vm, s);
  title.append(
    el('h3', undefined, s.nickname ? `${s.name} 「${s.nickname}」` : s.name),
    job,
    statusTag(vm, s),
    ...(vm.squads ? [el('span', 'detail-squad', `소속 ${squadNameOf(vm, s.id)} · 피로 ${s.fatigue ?? 0} (${fatigueStage(s.fatigue).name} — ${fatigueText(fatigueStage(s.fatigue))})`)] : []),
    el('span', 'detail-xp', prog.next === null ? '최고 계급' : s.xp >= prog.next ? `진급 경험치를 채웠다 (${s.xp} / ${prog.next})` : `다음 계급까지 경험치 ${Math.max(0, prog.next - s.xp)} (${s.xp} / ${prog.next})`),
    meter(prog.ratio),
  );
  head.append(title);
  d.append(head);
  // 장비 창 (결정 67): 얼굴 바로 아래에 두어 스크롤하지 않고 찾는다. 출격 준비의 "장비" 버튼과 같은 창이다
  const isMech = s.enhance?.mech !== undefined; // 기갑병은 병과 장비와 병과 능력을 쓰지 않는다
  if (cb.onOpenLoadout && !isMech) {
    const open = button('장비 바꾸기 (E)', () => cb.onOpenLoadout?.(s.id), 'ui-btn open-loadout');
    open.dataset.loadout = s.id;
    d.append(open);
  }
  // 강화 창 (강화 병사 09): 강화를 알게 된 뒤에만 보인다
  if (cb.onOpenEnhance && vm.enhance) {
    const enhance = button('강화 (R)', () => cb.onOpenEnhance?.(s.id), 'ui-btn open-enhance');
    enhance.dataset.enhance = s.id;
    d.append(enhance);
  }
  const p = promotionOf(vm, s);
  const treeButton = (): HTMLElement | null =>
    cb.onOpenSkillTree && s.classId !== 'rookie' ? button(p ? '능력 고르기 — 스킬 트리' : '스킬 트리 보기', () => cb.onOpenSkillTree?.(s.id), `ui-btn ${p ? 'primary ' : ''}open-skilltree`) : null;
  // 진급 대기는 능력치보다 먼저 (결정 57)
  if (p) {
    const panel = promotionPanel(p, s, cb);
    const tree = treeButton();
    if (tree) panel.append(tree);
    d.append(panel);
  }
  // 병과 선택이 남았으면 능력치보다 먼저 보인다 (결정 37)
  if (vm.classChoice?.pending.includes(s.id) && cb.onChooseClass) d.append(classChoicePanel(vm.classChoice, s, ui, cb));
  const stats = el('dl', 'stat-grid');
  // 체력 칸 규칙이면 지금 장비로 나갈 때의 칸과 보호막을 보인다. 방어(%)는 아래 한 줄에 풀어 적는다
  const cells = soldierCells(s);
  const rows: [string, string | HTMLElement][] = [
    ['조준', String(s.aim)],
    ['체력', cells ? cellPips({ ...cells, shield: 0 }) : String(s.maxHp)],
    ['기동', String(s.mobility)],
    ['의지', String(s.will)],
    cells ? ['보호막', cells.shield > 0 ? cellPips({ cells: 0, shield: cells.shield }) : '없음'] : ['방어', `${s.defense}%`],
    ['명중률', s.shotsFired > 0 ? `${Math.round((s.shotsHit / s.shotsFired) * 100)}%` : '—'],
    ['작전', String(s.missions)],
    ['처치', String(s.kills)],
  ];
  for (const [k, v] of rows) {
    const cell = el('div');
    const dd = el('dd');
    dd.append(v);
    cell.append(el('dt', undefined, k), dd);
    stats.append(cell);
  }
  d.append(stats);
  const guard = cells ? guardText(s) : null;
  if (guard) d.append(el('p', 'subtitle cell-guard', `방어 ${s.defense}%: ${guard}`));
  // 기갑병의 슈트와 능력. 개조하기 전의 화면은 강화 창(presentation/enhance)의 기갑 탭에 있다
  if (isMech) {
    const mech = mechPanel(vm, s.id, cb);
    if (mech) d.append(mech);
    return d;
  }
  // 감응병의 단계와 감응 능력 (그림은 psiLabView 가 그린다)
  const psi = psiDetail(vm, s.id);
  if (psi) d.append(psi);
  const ab = el('div', 'abilities');
  ab.append(el('span', 'term-label', '능력'));
  // 스킬 트리 (결정 54): 진급 대기면 위 진급 칸의 주 버튼, 아니면 여기 보조 버튼. 신병은 병과 선택 칸의 미리보기를 쓴다
  const tree = p ? null : treeButton();
  if (tree) ab.append(tree);
  if (s.abilities.length === 0) ab.append(el('p', 'subtitle', '아직 없음'));
  for (const id of s.abilities) {
    const a = vm.abilities[id];
    const item = el('div', 'ability');
    item.append(el('strong', undefined, a?.name ?? id), el('span', undefined, a?.desc ?? ''));
    ab.append(item);
  }
  d.append(ab);
  const lo = el('div', 'loadout-view');
  lo.append(el('span', 'term-label', '장비'));
  const cur = vm.gunOptions?.[s.id]?.find((o) => o.equipped);
  const ws = cur ? gunStatsText(cur.stats, cur.perShell) : weaponStatText(vm.weaponStats?.[CLASS_WEAPON_KIND[s.classId]]);
  lo.append(el('div', undefined, `주무기: ${vm.gunOptions ? soldierGunName(s) : weaponName(s.classId, s.loadout.weaponTier)}`));
  if (ws) lo.append(el('div', 'term-label weapon-stat', ws));
  lo.append(el('div', undefined, `방어구: ${gearName(vm, s.loadout.armor)}`));
  lo.append(el('div', undefined, `소형 장비: ${s.loadout.items.length ? s.loadout.items.map((i) => gearName(vm, i)).join(', ') : '없음'}`));
  d.append(lo);
  d.append(tacticsBlock(s, cb));
  return d;
}

/** 병과 선택 (결정 37): 네 병과 카드(특성·일병 능력·총기·추천) → 확인 단계 → chooseClass */
function classChoicePanel(view: ClassChoiceView, s: SoldierRecord, ui: BaseUiState, cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'class-choice term-box');
  box.append(el('span', 'term-label', '병과 선택 — 일병 진급'));
  box.append(el('p', 'subtitle', '신병이 첫 진급 경험치를 채웠다. 병과를 고르면 일병이 되고, 병과 특성·첫 능력·병과 총을 받는다.'));
  const cards = el('div', 'class-cards');
  for (const o of view.options) {
    const picked = ui.classPick === o.classId;
    const b = button('', () => cb.onPickClass?.(picked ? null : o.classId), `class-card${picked ? ' picked' : ''}`);
    b.dataset.class = o.classId;
    const head = el('div', 'class-card-head');
    head.append(classBadge(o.classId), el('strong', undefined, CLASS_NAMES[o.classId]));
    if (o.recommended) head.append(el('span', 'chip goal', '부족'));
    b.append(head, el('span', 'class-card-trait', o.trait));
    for (const a of o.abilities) b.append(el('span', 'class-card-ability', `첫 능력: ${a.name}`), el('span', 'class-card-desc', a.desc));
    b.append(el('span', 'class-card-guns', `총기: ${o.guns.join(' · ')}`));
    cards.append(b);
  }
  box.append(cards);
  // 병과별 스킬 트리 미리보기 (결정 54): 카드가 버튼이라 그 안에 넣지 않고 아래 줄에 둔다
  if (cb.onOpenSkillTree) {
    const pv = el('div', 'class-preview-row');
    pv.append(el('span', 'term-label', '스킬 트리 미리보기'));
    for (const o of view.options) {
      const b = button(`${CLASS_NAMES[o.classId]} 트리`, () => cb.onOpenSkillTree?.(s.id, o.classId), 'ui-btn ghost class-preview-tree');
      b.dataset.class = o.classId;
      pv.append(b);
    }
    box.append(pv);
  }
  const pick = view.options.find((o) => o.classId === ui.classPick);
  if (pick) {
    const confirm = el('div', 'class-confirm');
    confirm.append(
      el('span', 'tone-danger', `${s.name}을(를) ${CLASS_NAMES[pick.classId]}(으)로 확정합니다. 되돌릴 수 없습니다.`),
      button('취소', () => cb.onPickClass?.(null), 'class-cancel'),
      button(`${CLASS_NAMES[pick.classId]} 확정`, () => cb.onChooseClass?.(s.id, pick.classId), 'primary class-confirm-btn'),
    );
    box.append(confirm);
  }
  return box;
}

/** 느린 일반 모집 (결정 84): 신청 단추 또는 남은 날 */
function recruitControl(r: RecruitmentView, cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'recruit-control');
  if (r.daysLeft !== null) {
    box.append(el('span', 'ui-tag tone-ally recruit-wait', r.daysLeft > 0 ? `신병 모집 중 — ${r.daysLeft}일 뒤 도착` : '신병이 명단에 자리가 나기를 기다린다'));
    return box;
  }
  const b = button(`일반 모집 신청 — ${r.days}일 · ${r.costText}`, () => cb.onRequestRecruit?.(), 'ui-btn recruit-request', r.block !== null || !cb.onRequestRecruit);
  b.title = r.block ?? '평범한 신병 한 명이 온다. 구조한 사람은 바로 합류하고 적성과 경험이 있다';
  if (r.block) box.append(el('span', 'subtitle recruit-block', r.block));
  box.append(b);
  return box;
}

export function renderBarracks(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const sec = el('section', 'base-section barracks');
  const ready = vm.roster.filter(isDeployable).length;
  const wounded = vm.roster.filter((s) => s.status === 'wounded').length;
  const waiting = vm.roster.filter((s) => needsClass(vm, s) || promotionOf(vm, s)).length;
  sec.append(
    facilityHead(
      'barracks',
      '병영',
      '전사한 대원은 경험치와 계급을 모두 잃고 돌아오지 않는다.',
      [{ ground: 'barracks', name: '병영' }],
      [
        { label: '출격 가능', value: `${ready} / ${vm.roster.length}명`, tone: ready < vm.squadSize ? 'risk' : undefined },
        { label: '부상', value: `${wounded}명`, tone: wounded > 0 ? 'risk' : undefined },
        { label: '선택 대기', value: `${waiting}명`, tone: waiting > 0 ? 'caution' : undefined },
      ],
    ),
  );
  // 파일럿도 대원이다 (결정 89): 지상 대원과 섞지 않고 구역을 나눠 보인다
  const pilots = ui.barracksView === 'pilots' && vm.hangarCampaign !== undefined;
  const zone = barracksSwitch(vm, pilots, cb);
  if (zone) sec.append(zone);
  if (pilots) {
    sec.append(renderPilotBarracks(vm, cb));
    return sec;
  }
  const tools = el('div', 'barracks-tools');
  // 신병은 구조 작전에서 구한 사람 가운데 뽑는다 (결정 50). 창 자체는 rescue.ts
  const rescued = vm.rescue.candidates.length;
  const request = vm.rescue.request;
  tools.append(button(`구조한 사람들 (${rescued})`, () => cb.onOpenRescue(), `ui-btn open-rescue${rescued > 0 ? ' primary' : ''}`));
  if (request) tools.append(button('구조 요청 출격 준비', () => cb.onPrepareMission(request.id), 'ui-btn rescue-request'));
  tools.append(button(ui.showMemorial ? '명단 보기' : `추모 명단 (${vm.memorial.length})`, () => cb.onToggleMemorial(), 'ui-btn ghost memorial-toggle'));
  const hint = el('div', 'barracks-recruit');
  hint.append(el('p', 'subtitle barracks-recruit-hint', request ? `「${request.title}」 — 신병은 구조 작전에서 구한 사람 가운데 뽑는다` : '신병은 구조 작전에서 구한 사람 가운데 뽑는다. 다음 구조 요청을 기다리는 중'));
  const recruit = vm.recruitment ? recruitControl(vm.recruitment, cb) : null;
  if (recruit) hint.append(recruit);
  if (!ui.showMemorial) {
    const strip = pendingStrip(vm, cb, opts);
    if (strip) sec.append(strip);
  }
  if (ui.showMemorial) {
    sec.append(tools);
    const wall = el('div', 'memorial');
    wall.append(el('span', 'term-label', '■ 추모 명단'));
    if (vm.memorial.length === 0) wall.append(el('p', 'subtitle', '아직 잃은 대원이 없습니다.'));
    for (const m of vm.memorial) {
      const r = el('div', `memorial-row${isOfficer(m.rank) ? ' officer' : ''}`);
      r.append(
        classBadge(m.classId),
        el('strong', undefined, m.name),
        el('span', undefined, RANK_NAMES[m.rank]),
        el('span', undefined, `작전 ${m.missions} · 처치 ${m.kills}`),
        el('span', 'tone-danger', `전사: ${m.lostIn}`),
        ...(isOfficer(m.rank) ? [el('span', 'chip goal', '장교')] : []),
      );
      wall.append(r);
    }
    sec.append(wall);
    return sec;
  }
  const sel = vm.roster.find((s) => s.id === ui.soldierId) ?? vm.roster[0];
  // 병과 카드 네 장은 자리가 더 필요하다
  const split = el('div', `barracks-split${sel && needsClass(vm, sel) ? ' choosing' : ''}`);
  const left = el('div');
  const listHead = groupHead('명단', `${vm.roster.length}명`);
  listHead.append(tools);
  const list = el('div', 'roster');
  for (const s of vm.roster) list.append(soldierRow(vm, s, s.id === sel?.id, cb, opts));
  left.append(listHead, hint, list);
  split.append(left);
  if (sel) split.append(soldierDetail(vm, sel, ui, cb, opts));
  sec.append(split);
  return sec;
}
