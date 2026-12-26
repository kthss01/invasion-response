// 기지 병영 화면 (결정 57): 선택을 기다리는 대원, 얼굴이 먼저 보이는 명단, 대원 상세, 병과 선택, 진급, 추모 명단.
// 고르는 것(병과, 진급 능력)은 명단 위의 띠에 그림으로 크게 놓고, 대원 상세는 능력 장면과 장비 그림으로 읽힌다 (18 문서 7절).
// 순수 렌더 함수이고 행동은 콜백으로만 알린다.
import './barracks.css';
import { withJosa } from '../../core/josa';
import { cellPips, guardText, soldierCells } from '../cells/soldierCells';
import { classLines } from '../../content/cellText';
import { abilityOptions, findAbility, isOfficerRank, type CombatClassId } from '../../content/classes';
import { CLASS_NAMES, RANK_NAMES, weaponName } from '../../content/content';
import { gunItemId } from '../../content/guns';
import { lineMastery } from '../../content/lineMastery';
import { CLASS_WEAPON_KIND } from '../../content/visuals';
import { classGuns } from '../../meta/equipment';
import { CLASS_DEFAULT_GUN, type SoldierRecord } from '../../squad/contract';
import { itemPicture } from '../art/artView';
import { abilityIconCanvas } from '../hud/abilityIcons';
import { abilityDetail, skillTreeModel, triggerText, type SkillTreeModel } from '../skilltree/model';
import { memberFigure } from '../squads/scene';
import { sceneCanvas } from '../stage';
import { barracksSwitch, renderPilotBarracks } from './pilotBarracks';
import { gunStatsText, isDeployable, rankProgress, soldierGun, soldierGunName, weaponStatText, type AbilityView, type BaseUiState, type BaseViewModel, type ClassChoiceView, type PromotionView, type RecruitmentView } from './model';
import { fatigueStage, fatigueText } from '../../content/fatigue';
import { squadNameOf } from '../squads/model';
import { type BaseCallbacks, type BaseRenderOptions, rosterSubject, el, button, classBadge, fatigueTag, rankBadge, tacticsBlock } from './viewParts';
import { facilityHead, groupHead, meter } from './facilityParts';
import { fallenCard } from './fallenParts';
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

/** 갈래 전문화 칭호 표식 (18 문서 1.2): 별 수가 단계다. 기갑병은 병과 능력을 쓰지 않으므로 없다 */
function masteryTag(s: SoldierRecord): HTMLElement | null {
  if (s.enhance?.mech) return null;
  const m = lineMastery(s.classId, s.abilities);
  if (!m || m.stage === 0) return null;
  const tag = el('span', `mastery-tag line-${m.line}`, undefined, { title: m.def.stages.slice(0, m.stage).join(' · ') });
  tag.append(el('i', undefined, '★'.repeat(m.stage)), m.def.title);
  return tag;
}

/** 능력 장면 한 장. 칸이 좁으면 가운데를 자르고, big 이면 칸이 넉넉할 때 두 배로 보인다. host 를 가리키면 움직인다 */
function scenePic(id: string, host?: HTMLElement, big = false): HTMLElement {
  const box = el('span', `bk-scene${big ? ' big' : ''}`);
  box.append(sceneCanvas(id, host, big ? {} : { small: true }));
  return box;
}

function abilityIcon(id: string): HTMLElement {
  const wrap = el('span', 'bk-icon');
  const c = abilityIconCanvas(findAbility(id)?.icon ?? id);
  if (c) wrap.append(c);
  return wrap;
}

/** 명단 카드: 얼굴 → 계급장·이름·칭호 → 병과·계급 → 소속 분대·상태. 글은 세 줄이다 */
function soldierRow(vm: BaseViewModel, s: SoldierRecord, selected: boolean, cb: BaseCallbacks, opts: BaseRenderOptions = {}): HTMLElement {
  const cls = needsClass(vm, s);
  const promo = promotionOf(vm, s) !== undefined;
  const officer = isOfficerRank(s.rank);
  const row = button('', () => cb.onSelectSoldier(s.id), `soldier-row${selected ? ' selected' : ''}${isDeployable(s) ? '' : ' wounded'}${cls || promo ? ' pending' : ''}${officer ? ' is-officer' : ''}`);
  row.dataset.soldier = s.id;
  row.setAttribute('aria-pressed', String(selected));
  // 얼굴이 맨 앞 (결정 52·57): 64px 캔버스를 그대로 보여 픽셀이 고르다
  const face = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
  if (face) face.classList.add('row-portrait');
  const text = el('span', 'soldier-text');
  const name = el('span', 'soldier-line');
  name.append(rankBadge(s.rank), el('span', 'soldier-name', s.name));
  const title = masteryTag(s);
  if (title) name.append(title);
  if (cls) name.append(el('span', 'ui-tag tone-caution class-pending', '병과 선택'));
  else if (promo) name.append(el('span', 'ui-tag tone-caution promo-pending', '진급'));
  const job = el('span', 'soldier-line soldier-job');
  // 기갑·감응 병과표는 이름까지 말하므로 계급만 적는다 (칸이 좁아 계급이 잘린다)
  const named = s.enhance?.mech || s.enhance?.psi?.gifted;
  job.append(classBadge(s.classId, s.enhance), el('span', 'soldier-rank-name', named ? RANK_NAMES[s.rank] : `${jobName(s)} · ${RANK_NAMES[s.rank]}`));
  const state = el('span', 'soldier-state');
  const tired = fatigueTag(s);
  if (tired) state.append(tired);
  // 지친 대원은 피로 표식이 상태를 대신한다 (출격은 할 수 있다)
  if (!(isDeployable(s) && fatigueStage(s.fatigue).id !== 'fresh')) state.append(statusTag(vm, s));
  // 셋째 줄: 소속 분대와 상태. 이름 줄에 두면 전문화 칭호에 밀려 분대 이름이 '강…'으로 잘렸다 (얼굴이 64px 라 세 줄이 들어간다)
  const unit = el('span', 'soldier-line soldier-unit');
  const squad = squadNameOf(vm, s.id);
  if (squad) unit.append(el('span', 'soldier-squad', squad));
  unit.append(state);
  text.append(name, job, unit);
  row.append(face ?? el('span', 'row-portrait'), text);
  return row;
}

function gearName(vm: BaseViewModel, id: string): string {
  return vm.armors.find((a) => a.id === id)?.name ?? vm.items.find((i) => i.id === id)?.name ?? id;
}

/** 장비 한 점: 그림 + 이름 */
function gearPic(artId: string, name: string, size: 'wide' | 'thumb'): HTMLElement {
  const fig = el('figure', `bk-gear-item ${size}`);
  const pic = itemPicture(artId, { size });
  fig.append(pic ?? el('span', 'bk-gear-blank'), el('figcaption', undefined, name));
  return fig;
}

/** 고르기 전에 살펴보는 능력 한 장: 큰 장면, 이름, 갈래, 언제, 바뀌는 수치 */
function promoCard(model: SkillTreeModel, s: SoldierRecord, c: AbilityView): HTMLButtonElement {
  const b = button('', () => undefined, 'promo-choice');
  b.dataset.ability = c.id;
  const d = abilityDetail(model, s, c.id);
  const info = el('span', 'promo-info');
  const head = el('span', 'promo-head');
  head.append(abilityIcon(c.id), el('strong', undefined, c.name));
  if (d && d.ability.line !== undefined) head.append(el('span', `promo-line line-${d.ability.line}`, d.lineName));
  info.append(head, el('span', 'promo-desc', c.desc));
  if (d) {
    info.append(el('span', 'promo-when', d.trigger));
    const nums = el('span', 'promo-nums');
    for (const ch of d.changes.slice(0, 2)) {
      const n = el('span', 'promo-num');
      const v = el('span', 'ui-num');
      v.append(`${ch.from} → `, el('b', undefined, ch.to));
      n.append(el('i', undefined, ch.label), v);
      nums.append(n);
    }
    if (nums.childElementCount) info.append(nums);
    if (d.mastery) info.append(el('span', `promo-mastery${d.mastery.gain ? ' is-gain' : ''}`, d.mastery.text));
  }
  b.append(scenePic(c.id, b, true), info);
  return b;
}

/** 진급 띠: 두 능력을 큰 장면으로 나란히 놓고, 하나를 누르면 확인 줄이 뜬다 (스킬 트리와 같은 두 단계) */
function promotionPanel(p: PromotionView, s: SoldierRecord, cb: BaseCallbacks): HTMLElement {
  const box = el('div', 'promotion ui-card is-key');
  box.dataset.promotion = s.id;
  const head = el('div', 'choice-head');
  head.append(rankBadge(p.rank), el('strong', undefined, `${s.name} — ${RANK_NAMES[p.rank]} 진급`), el('span', 'choice-sub', '두 능력 중 하나를 고른다. 되돌릴 수 없다.'));
  if (p.newClass) head.append(el('span', 'promo-class', `병과 배정: ${CLASS_NAMES[p.newClass]}`));
  if (cb.onOpenSkillTree) head.append(button('스킬 트리에서 고르기', () => cb.onOpenSkillTree?.(s.id), 'ui-btn open-skilltree'));
  const model = skillTreeModel(s);
  const choices = el('div', 'promo-choices');
  const confirm = el('div', 'promo-confirm');
  confirm.hidden = true;
  const cards = model ? p.choices.map((c) => promoCard(model, s, c)) : [];
  const pick = (i: number | null): void => {
    cards.forEach((b, k) => {
      b.classList.toggle('picked', k === i);
      b.setAttribute('aria-pressed', String(k === i));
    });
    confirm.hidden = i === null;
    if (i === null) return;
    const [mine, other] = [p.choices[i], p.choices[1 - i]];
    const ok = button('확정', () => cb.onPromote(s.id, mine.id), 'ui-btn primary promo-confirm-btn');
    confirm.replaceChildren(
      el('span', 'tone-danger', `${withJosa(mine.name, '을')} 고릅니다. ${withJosa(other.name, '은')} 고를 수 없게 됩니다. 되돌릴 수 없습니다.`),
      button('취소', () => pick(null), 'ui-btn ghost promo-cancel'),
      ok,
    );
    ok.focus({ preventScroll: true });
  };
  cards.forEach((b, i) => b.addEventListener('click', () => pick(b.classList.contains('picked') ? null : i)));
  choices.append(...cards);
  box.append(head, choices, confirm);
  return box;
}

/** 배운 능력: 작은 장면 타일 (그림, 이름, 언제 나가는지). 가리키면 움직인다 */
function abilityTiles(vm: BaseViewModel, s: SoldierRecord): HTMLElement {
  const grid = el('div', 'bk-abilities');
  for (const id of s.abilities) {
    const a = vm.abilities[id];
    const def = findAbility(id);
    const item = el('div', 'ability', undefined, { tabindex: '0' });
    item.dataset.ability = id;
    if (a?.desc) item.title = a.desc;
    const cap = el('span', 'ability-cap');
    cap.append(abilityIcon(id), el('strong', undefined, a?.name ?? id));
    item.append(scenePic(id, item), cap);
    if (def) item.append(el('span', 'ability-when', triggerText(def)));
    grid.append(item);
  }
  return grid;
}

function soldierDetail(vm: BaseViewModel, s: SoldierRecord, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const d = el('div', 'soldier-detail panel-lite');
  const head = el('div', 'detail-head');
  const portrait = opts.portrait?.(s.classId, s.loadout.weaponTier, rosterSubject(s));
  if (portrait) head.append(portrait);
  const title = el('div', 'detail-title');
  const job = el('span', 'soldier-line soldier-job');
  job.append(rankBadge(s.rank), classBadge(s.classId, s.enhance), el('span', undefined, `${jobName(s)} · ${RANK_NAMES[s.rank]}`));
  const mastery = masteryTag(s);
  if (mastery) job.append(mastery);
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
  // 장비 창 (결정 67)과 강화 창 (강화 병사 09): 얼굴 바로 아래에 두어 스크롤하지 않고 찾는다
  const isMech = s.enhance?.mech !== undefined; // 기갑병은 병과 장비와 병과 능력을 쓰지 않는다
  const tools = el('div', 'detail-tools');
  if (cb.onOpenLoadout && !isMech) {
    const open = button('장비 바꾸기 (E)', () => cb.onOpenLoadout?.(s.id), 'ui-btn open-loadout');
    open.dataset.loadout = s.id;
    tools.append(open);
  }
  if (cb.onOpenEnhance && vm.enhance) {
    const enhance = button('강화 (R)', () => cb.onOpenEnhance?.(s.id), 'ui-btn open-enhance');
    enhance.dataset.enhance = s.id;
    tools.append(enhance);
  }
  if (tools.childElementCount) d.append(tools);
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
  const abHead = el('div', 'bk-head');
  abHead.append(el('span', 'term-label', '능력'));
  // 스킬 트리 (결정 54): 진급 대기면 위 진급 띠에 단추가 있다. 신병은 병과 카드의 미리보기를 쓴다
  if (!promotionOf(vm, s) && cb.onOpenSkillTree && s.classId !== 'rookie') abHead.append(button('스킬 트리 보기', () => cb.onOpenSkillTree?.(s.id), 'ui-btn open-skilltree'));
  ab.append(abHead);
  const m = lineMastery(s.classId, s.abilities);
  if (m && m.stage > 0) {
    const row = el('p', `bk-mastery line-${m.line}`);
    row.append(el('b', undefined, `${'★'.repeat(m.stage)} ${m.def.title} ${m.stage}단계`), el('span', undefined, m.def.stages.slice(0, m.stage).join(' · ')));
    ab.append(row);
  }
  if (s.abilities.length === 0) ab.append(el('p', 'subtitle', '아직 없음'));
  else ab.append(abilityTiles(vm, s));
  d.append(ab);
  const lo = el('div', 'loadout-view');
  lo.append(el('span', 'term-label', '장비'));
  const gear = el('div', 'bk-gear');
  gear.append(
    gearPic(gunItemId(soldierGun(s), s.loadout.weaponTier), vm.gunOptions ? soldierGunName(s) : weaponName(s.classId, s.loadout.weaponTier), 'wide'),
    gearPic(s.loadout.armor, gearName(vm, s.loadout.armor), 'thumb'),
    ...s.loadout.items.map((i) => gearPic(i, gearName(vm, i), 'thumb')),
  );
  if (s.loadout.items.length === 0) gear.append(el('span', 'bk-gear-none', '소형 장비 없음'));
  lo.append(gear);
  const cur = vm.gunOptions?.[s.id]?.find((o) => o.equipped);
  const ws = cur ? gunStatsText(cur.stats, cur.perShell) : weaponStatText(vm.weaponStats?.[CLASS_WEAPON_KIND[s.classId]]);
  if (ws) lo.append(el('div', 'term-label weapon-stat', ws));
  d.append(lo);
  d.append(tacticsBlock(s, cb));
  return d;
}

/** 병과의 역할 한 줄 [잠정] */
const CLASS_ROLE: Record<CombatClassId, string> = {
  assault: '다가온 무리를 산탄으로 쓸어내고 밀어낸다',
  infantry: '쉬지 않고 쏘며 분대의 화력을 받친다',
  rocketeer: '몰린 무리와 큰 적을 폭발로 지운다',
  heavy: '탄막으로 앞을 막고 무리를 느리게 한다',
  sniper: '멀리 있는 강한 적을 한 발에 잡는다',
  support: '드론을 날려 대원을 고치고 싸운다',
  engineer: '포탑과 폭약을 놓아 자리를 만든다',
};

/** 이 대원이 그 병과가 된 모습: 얼굴은 그대로, 차림과 총은 병과의 것 */
function asClass(s: SoldierRecord, classId: CombatClassId): SoldierRecord {
  return { ...s, classId, rank: Math.max(1, s.rank) as SoldierRecord['rank'], status: 'ready', fatigue: 0, loadout: { ...s.loadout, gun: CLASS_DEFAULT_GUN[classId] } };
}

/** 두 갈래가 무엇인지: 갈래마다 대위 능력의 장면 한 장과 이름, 한 줄 */
function classLinesView(classId: CombatClassId): HTMLElement {
  const lines = classLines(classId);
  const box = el('div', 'class-lines');
  for (const line of [0, 1] as const) {
    const top = abilityOptions(classId, 6).find((a) => a.line === line);
    const fig = el('figure', `class-line line-${line}`);
    if (top) fig.append(scenePic(top.id, fig));
    const cap = el('figcaption');
    cap.append(el('b', undefined, `${lines.names[line]} 갈래`), el('span', undefined, lines.notes[line]));
    fig.append(cap);
    box.append(fig);
  }
  return box;
}

/** 병과 선택 띠 (결정 37): 네 병과 카드(전신·역할·총·첫 능력 장면) → 확인 줄(두 갈래 장면) → chooseClass */
function classChoicePanel(view: ClassChoiceView, s: SoldierRecord, ui: BaseUiState, cb: BaseCallbacks, opts: BaseRenderOptions): HTMLElement {
  const box = el('div', 'class-choice ui-card is-key');
  const head = el('div', 'choice-head');
  head.append(el('strong', undefined, `${s.name} — 병과 선택`), el('span', 'choice-sub', '고르면 일병이 되고 병과의 총과 첫 능력을 받는다. 되돌릴 수 없다.'));
  box.append(head);
  const cards = el('div', 'class-cards');
  for (const o of view.options) {
    const picked = ui.classPick === o.classId;
    const col = el('div', 'class-col');
    const b = button('', () => cb.onPickClass?.(picked ? null : o.classId), `class-card${picked ? ' picked' : ''}`);
    b.dataset.class = o.classId;
    b.setAttribute('aria-pressed', String(picked));
    const top = el('span', 'class-card-head');
    top.append(classBadge(o.classId), el('strong', undefined, CLASS_NAMES[o.classId]));
    if (o.recommended) top.append(el('span', 'chip goal', '부족'));
    const body = el('span', 'class-card-body');
    const me = asClass(s, o.classId);
    const who = el('span', 'class-card-who');
    const face = opts.portrait?.(o.classId, s.loadout.weaponTier, rosterSubject(me));
    if (face) who.append(face);
    who.append(memberFigure(me));
    const guns = el('span', 'class-card-gunpics');
    // 병과 기본 총은 크게, 나머지는 그 아래에 작게
    const own = classGuns(o.classId);
    const more = el('span', 'class-card-moreguns');
    for (const g of [CLASS_DEFAULT_GUN[o.classId], ...own.filter((x) => x !== CLASS_DEFAULT_GUN[o.classId])]) {
      const pic = itemPicture(gunItemId(g, 'conventional'), { size: 'wide' });
      if (pic) (guns.childElementCount === 0 ? guns : more).append(pic);
    }
    if (more.childElementCount) guns.append(more);
    body.append(who, guns);
    b.append(top, el('span', 'class-card-role', CLASS_ROLE[o.classId]), body, el('span', 'class-card-trait', o.trait), el('span', 'class-card-guns', `총기: ${o.guns.join(' · ')}`));
    const abil = el('span', 'class-card-abilities');
    for (const a of o.abilities) {
      const one = el('span', 'class-card-first');
      one.title = a.desc;
      const def = findAbility(a.id);
      one.append(scenePic(a.id, one), el('span', 'class-card-ability', `첫 능력: ${a.name}`));
      if (def) one.append(el('span', 'class-card-when', triggerText(def)));
      abil.append(one);
    }
    b.append(abil);
    col.append(b);
    // 병과별 스킬 트리 미리보기 (결정 54): 카드가 단추라 그 안에 넣지 않고 바로 아래에 둔다
    if (cb.onOpenSkillTree) {
      const pv = button('스킬 트리 미리보기', () => cb.onOpenSkillTree?.(s.id, o.classId), 'ui-btn ghost class-preview-tree');
      pv.dataset.class = o.classId;
      pv.setAttribute('aria-label', `${CLASS_NAMES[o.classId]} 스킬 트리 미리보기`);
      col.append(pv);
    }
    cards.append(col);
  }
  box.append(cards);
  const pick = view.options.find((o) => o.classId === ui.classPick);
  if (pick) {
    const confirm = el('div', 'class-confirm');
    confirm.dataset.class = pick.classId;
    const act = el('div', 'class-confirm-act');
    act.append(
      el('span', 'tone-danger', `${withJosa(s.name, '을')} ${withJosa(CLASS_NAMES[pick.classId], '으로')} 확정합니다. 되돌릴 수 없습니다.`),
      button('취소', () => cb.onPickClass?.(null), 'ui-btn ghost class-cancel'),
      button(`${CLASS_NAMES[pick.classId]} 확정`, () => cb.onChooseClass?.(s.id, pick.classId), 'ui-btn primary class-confirm-btn'),
    );
    confirm.append(classLinesView(pick.classId), act);
    box.append(confirm);
  }
  return box;
}

/** 마지막으로 보인 띠 (대원|고른 병과). 같은 띠를 다시 그릴 때는 화면을 옮기지 않는다 */
let shownChoice = '';

/** 다른 대원을 고르거나 병과 카드를 눌러 띠가 바뀌면, 명단을 내려 보고 있었더라도 띠(확인 줄)가 화면에 들어오게 한다 */
function showChoice(band: HTMLElement | null, key: string): void {
  const k = band ? key : '';
  if (k === shownChoice) return;
  shownChoice = k;
  if (!band) return;
  requestAnimationFrame(() => {
    const target = band.querySelector('.class-confirm') ?? band;
    if (target.isConnected) target.scrollIntoView({ block: 'nearest' });
  });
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
    else wall.append(el('p', 'subtitle memorial-count', `돌아오지 못한 대원 ${vm.memorial.length}명`));
    // 초상 카드 격자: 한 번에 12명쯤 보이고 나머지는 스크롤
    const grid = el('div', 'memorial-grid');
    for (const m of vm.memorial) grid.append(fallenCard('memorial-row', m, opts.portrait));
    if (vm.memorial.length > 0) wall.append(grid);
    sec.append(wall);
    return sec;
  }
  const sel = vm.roster.find((s) => s.id === ui.soldierId) ?? vm.roster[0];
  // 고른 대원이 정할 것이 있으면 명단 위에 넓게 놓는다: 병과 선택이 먼저(결정 37), 그다음 진급(결정 57)
  const promo = sel ? promotionOf(vm, sel) : undefined;
  const band = !sel ? null : needsClass(vm, sel) && vm.classChoice && cb.onChooseClass ? classChoicePanel(vm.classChoice, sel, ui, cb, opts) : promo ? promotionPanel(promo, sel, cb) : null;
  if (band) sec.append(band);
  showChoice(band, `${sel?.id}|${ui.classPick ?? ''}`);
  const split = el('div', 'barracks-split');
  const left = el('div');
  const listHead = groupHead('명단', `${vm.roster.length}명`);
  listHead.append(tools);
  const list = el('div', 'roster');
  for (const s of vm.roster) list.append(soldierRow(vm, s, s.id === sel?.id, cb, opts));
  left.append(listHead, hint, list);
  split.append(left);
  if (sel) split.append(soldierDetail(vm, sel, cb, opts));
  sec.append(split);
  return sec;
}
