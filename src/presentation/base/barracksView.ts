// 기지 병영 화면: 명단, 대원 상세, 병과 선택, 진급, 추모 명단. 순수 렌더 함수이고 행동은 콜백으로만 알린다.
import { CLASS_NAMES, RANK_NAMES, weaponName } from '../../content/content';
import { CLASS_WEAPON_KIND } from '../../content/visuals';
import type { SoldierRecord } from '../../squad/contract';
import { gunStatsText, isDeployable, isOfficer, rankProgress, soldierGunName, weaponStatText, type BaseUiState, type BaseViewModel, type ClassChoiceView, type PromotionView } from './model';
import { type BaseCallbacks, type BaseRenderOptions, rosterSubject, el, button, classBadge, rankBadge, sectionHead, tacticsBlock } from './viewParts';

function soldierRow(vm: BaseViewModel, s: SoldierRecord, selected: boolean, cb: BaseCallbacks, opts: BaseRenderOptions = {}): HTMLElement {
  const row = button('', () => cb.onSelectSoldier(s.id), `soldier-row${selected ? ' selected' : ''}${isDeployable(s) ? '' : ' wounded'}`);
  row.dataset.soldier = s.id;
  const promo = vm.promotions.some((p) => p.soldierId === s.id);
  const pickClass = vm.classChoice?.pending.includes(s.id) ?? false;
  // 초상이 맨 앞 (결정 52): 64px 그림을 32px 로 줄여 픽셀이 고르게 보인다
  const face = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
  if (face) face.classList.add('row-portrait');
  row.append(
    face ?? el('span', 'row-portrait'),
    classBadge(s.classId),
    rankBadge(s.rank),
    el('span', 'soldier-name', s.name),
    el('span', 'soldier-rank', RANK_NAMES[s.rank]),
    el('span', 'soldier-aim', `조준 ${s.aim}`),
    el('span', `soldier-status ${isDeployable(s) ? 'tone-extract' : 'tone-danger'}`, isDeployable(s) ? '대기' : `부상 ${s.woundMissions}작전`),
  );
  row.append(pickClass ? el('span', 'chip goal class-pending', '병과 선택') : promo ? el('span', 'chip goal', '진급') : el('span'));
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
  const title = el('div');
  title.append(
    el('span', 'term-label', `${CLASS_NAMES[s.classId]} · ${RANK_NAMES[s.rank]}`),
    el('h3', undefined, s.nickname ? `${s.name} 「${s.nickname}」` : s.name),
  );
  head.append(title, classBadge(s.classId));
  d.append(head);
  const prog = rankProgress(vm, s);
  const xp = el('div', 'xp-line');
  xp.append(el('span', 'term-label', prog.next === null ? '최고 계급' : `경험치 ${s.xp} / ${prog.next}`));
  const bar = el('div', 'mini-bar');
  const fill = el('div', 'mini-fill');
  fill.style.width = `${prog.ratio * 100}%`;
  bar.append(fill);
  xp.append(bar);
  d.append(xp);
  // 병과 선택이 남았으면 능력치보다 먼저 보인다 (결정 37)
  if (vm.classChoice?.pending.includes(s.id) && cb.onChooseClass) d.append(classChoicePanel(vm.classChoice, s, ui, cb));
  const stats = el('dl', 'stats compact');
  const rows: [string, string][] = [
    ['조준', String(s.aim)],
    ['체력', String(s.maxHp)],
    ['기동', String(s.mobility)],
    ['의지', String(s.will)],
    ['방어', `${s.defense}%`],
    ['명중률', s.shotsFired > 0 ? `${Math.round((s.shotsHit / s.shotsFired) * 100)}%` : '—'],
    ['작전', String(s.missions)],
    ['처치', String(s.kills)],
    ['상태', isDeployable(s) ? '출격 가능' : `부상 (${s.woundMissions}작전 후 복귀)`],
  ];
  for (const [k, v] of rows) stats.append(el('dt', undefined, k), el('dd', undefined, v));
  d.append(stats);
  const ab = el('div', 'abilities');
  ab.append(el('span', 'term-label', '능력'));
  // 스킬 트리 (결정 54): 진급 대기면 주 버튼으로, 아니면 보조 버튼으로 연다. 신병은 병과 선택 칸의 미리보기를 쓴다
  if (cb.onOpenSkillTree && s.classId !== 'rookie') {
    const pending = vm.promotions.some((x) => x.soldierId === s.id);
    ab.append(button(pending ? '능력 고르기 — 스킬 트리' : '스킬 트리 보기', () => cb.onOpenSkillTree?.(s.id), `ui-btn ${pending ? 'primary ' : ''}open-skilltree`));
  }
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
  const p = vm.promotions.find((x) => x.soldierId === s.id);
  if (p) d.append(promotionPanel(p, s, cb));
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

export function renderBarracks(vm: BaseViewModel, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const sec = el('section', 'base-section barracks');
  sec.append(sectionHead('병영', `명단 ${vm.roster.length}명 · 전사한 대원은 경험치와 계급을 모두 잃는다`));
  const tools = el('div', 'barracks-tools');
  // 신병은 구조 작전에서 구한 사람 가운데 뽑는다 (결정 50). 창 자체는 rescue.ts
  const waiting = vm.rescue.candidates.length;
  const request = vm.rescue.request;
  tools.append(button(`구조한 사람들 (${waiting})`, () => cb.onOpenRescue(), `ui-btn open-rescue${waiting > 0 ? ' primary' : ''}`));
  if (request) tools.append(button('구조 요청 출격 준비', () => cb.onPrepareMission(request.id), 'ui-btn rescue-request'));
  tools.append(button(ui.showMemorial ? '명단 보기' : `추모 명단 (${vm.memorial.length})`, () => cb.onToggleMemorial(), 'memorial-toggle'));
  tools.append(
    el('span', 'subtitle barracks-recruit-hint', request ? `「${request.title}」 — 신병은 구조 작전에서 구한 사람 가운데 뽑는다` : '신병은 구조 작전에서 구한 사람 가운데 뽑는다. 다음 구조 요청을 기다리는 중'),
  );
  sec.append(tools);
  if (ui.showMemorial) {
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
  const split = el('div', 'barracks-split');
  const list = el('div', 'roster');
  for (const s of vm.roster) list.append(soldierRow(vm, s, s.id === ui.soldierId, cb, opts));
  split.append(list);
  const sel = vm.roster.find((s) => s.id === ui.soldierId) ?? vm.roster[0];
  if (sel) split.append(soldierDetail(vm, sel, ui, cb, opts));
  sec.append(split);
  return sec;
}
