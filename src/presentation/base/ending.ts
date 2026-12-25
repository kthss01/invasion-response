// 캠페인 엔딩 화면 (작업 04, 챕터 7 승리): 본부 전문 + 작전 기록 + 살아남은 대원 + 추모 명단.
// 패배 화면(defeat.ts)과 같은 단말기 문법(전문 타자 효과·기록 타일·명단)을 쓰고 색만 승리 쪽(초록·금색)으로 바꾼다.
// 고유 문구만 쓴다. 원작 문구·로고를 옮기지 않는다. 뷰 모델은 campaignToEndingView 가 만든다(순수 함수, 테스트 가능).
import { audio } from '../../audio';
import { isOfficerRank } from '../../content/classes';
import { RANK_NAMES } from '../../content/content';
import { STORY_CHAPTER_COUNT } from '../../content/missions';
import type { CampaignState } from '../../meta/types';
import { currentMonth } from '../../meta/strategy/state';
import type { ClassId, RankIndex, SoldierEnhance, SoldierRecord, WeaponTier } from '../../squad/contract';
import { recordMarks, type EnhancedMarks } from '../enhanced/marks';
import { armorTierOf, type ArmorTier } from '../soldier/armorLook';
import { soldierPortrait } from '../sprites';
import { memberFigure } from '../squads/scene';
import { fallenCard, lostPilotCard } from './fallenParts';
import { DAWN_H, DAWN_W, artCanvas, drawDawn } from './homeArt';
import './ending.css';
import { button, classBadge, el, type BaseRenderOptions } from './view';

export interface EndingSoldierView {
  /** 초상 고정용 (결정 52: 살아남은 대원은 초상과 함께) */
  id?: string;
  tier?: WeaponTier;
  armor?: ArmorTier;
  /** 강화 표시 (초상) */
  marks?: EnhancedMarks;
  /** 전신 그림용 대원 기록. 있으면 새벽 하늘 아래 함께 선다 */
  record?: SoldierRecord;
  name: string;
  nickname?: string;
  classId: ClassId;
  rank: RankIndex;
  officer: boolean;
  missions: number;
  kills: number;
  wounded: boolean;
}

export interface EndingFallenView {
  /** 초상 얼굴의 시드 (대원 id) */
  id?: string;
  name: string;
  nickname?: string;
  classId: ClassId;
  rank: RankIndex;
  officer: boolean;
  missions: number;
  kills: number;
  lostIn: string;
  missionNumber: number;
  enhance?: SoldierEnhance;
}

export interface EndingView {
  day: number;
  months: number;
  missionsFlown: number;
  storyTotal: number;
  ufosShotDown: number;
  alienKills: number;
  researchDone: number;
  /** 가장 많이 처치한 대원 (살아남은 대원·전사자 모두에서) */
  ace: { name: string; kills: number } | null;
  survivors: EndingSoldierView[];
  fallen: EndingFallenView[];
  interceptorsLost: { name: string; kills: number }[];
}

export interface EndingCallbacks {
  /** 지구본으로 (캠페인은 계속된다: 일반 작전) */
  toBase(): void;
  /** 타이틀로 */
  toTitle(): void;
}

const displayName = (s: { name: string; nickname?: string }): string => (s.nickname ? `${s.name} 「${s.nickname}」` : s.name);

/** 캠페인 상태 → 엔딩 뷰 (명단은 처치 많은 순, 같으면 출격 많은 순) */
export function campaignToEndingView(c: CampaignState): EndingView {
  const survivors: EndingSoldierView[] = c.roster
    .map((s) => ({
      id: s.id,
      tier: s.loadout.weaponTier,
      armor: armorTierOf(s.loadout.armor),
      marks: recordMarks(s.enhance),
      record: s,
      name: s.name,
      ...(s.nickname ? { nickname: s.nickname } : {}),
      classId: s.classId,
      rank: s.rank,
      officer: isOfficerRank(s.rank),
      missions: s.missions,
      kills: s.kills,
      wounded: s.status === 'wounded',
    }))
    .sort((a, b) => b.kills - a.kills || b.missions - a.missions);
  const fallen: EndingFallenView[] = c.memorial.map((m) => ({
    id: m.id,
    name: m.name,
    ...(m.nickname ? { nickname: m.nickname } : {}),
    classId: m.classId,
    rank: m.rank,
    officer: m.officer,
    missions: m.missions,
    kills: m.kills,
    lostIn: m.missionTitle,
    missionNumber: m.missionNumber,
    ...(m.enhance ? { enhance: m.enhance } : {}),
  }));
  let ace: EndingView['ace'] = null;
  for (const s of [...c.roster, ...c.memorial]) if (s.kills > 0 && (!ace || s.kills > ace.kills)) ace = { name: displayName(s), kills: s.kills };
  const kills = (list: readonly { kills: number }[]): number => list.reduce((n, s) => n + s.kills, 0);
  return {
    day: c.day,
    months: currentMonth(c),
    missionsFlown: c.missionsFlown,
    storyTotal: STORY_CHAPTER_COUNT,
    ufosShotDown: c.ufosShotDown,
    alienKills: kills(c.roster) + kills(c.memorial),
    researchDone: c.research.done.length,
    ace,
    survivors,
    fallen,
    interceptorsLost: c.interceptorMemorial.map((p) => ({ name: p.name, kills: p.kills })),
  };
}

/** 본부 전문 (고유 문구) */
export function endingBriefing(v: Pick<EndingView, 'day' | 'fallen'>): string[] {
  return [
    '발신: 대응 본부  /  수신: 방위 협약 이사회, 모든 회원 지역',
    `제목: 근원 소멸 확인 (작전 ${v.day}일차)`,
    '근원체의 신호가 끊겼다. 하늘의 신호가 하나씩 꺼지고 있다.',
    '남은 개체는 흩어져 서로를 부르지 못한다. 침공은 끝났다.',
    v.fallen.length > 0 ? `이 승리는 돌아오지 못한 ${v.fallen.length}명의 것이기도 하다.` : '단 한 명도 잃지 않았다. 기록에 남길 일이다.',
    '대응 본부는 경계 태세를 낮추고 남은 잔당 정리에 들어간다.',
  ];
}

/** 새벽 하늘 아래 한 줄로 설 수 있는 인원 [잠정]. 넘으면 계급 높은 순으로 세우고 나머지는 수로 적는다 */
const LINEUP_MAX = 18;

/** 살아남은 대원이 새벽 하늘 아래 함께 선 그림. 계급이 높을수록 가운데에 선다 */
function dawnLineup(v: EndingView): HTMLElement {
  const band = el('div', 'ending-dawn');
  band.append(artCanvas('ending-sky', DAWN_W, DAWN_H, drawDawn));
  const standing = v.survivors.flatMap((s) => (s.record ? [s.record] : [])).sort((a, b) => b.rank - a.rank);
  const shown = standing.slice(0, LINEUP_MAX);
  // 가운데부터 좌우로 번갈아 세운다
  const order: SoldierRecord[] = [];
  shown.forEach((s, i) => (i % 2 === 0 ? order.push(s) : order.unshift(s)));
  const row = el('div', 'ending-lineup', undefined, { role: 'img', 'aria-label': `새벽 하늘 아래 선 대원 ${standing.length}명` });
  row.style.setProperty('--n', String(Math.max(1, order.length)));
  for (const s of order) {
    const slot = el('span', 'ending-figure');
    slot.append(memberFigure(s));
    row.append(slot);
  }
  band.append(row);
  if (standing.length > shown.length) band.append(el('span', 'ending-more', `외 ${standing.length - shown.length}명`));
  return band;
}

export function renderEnding(v: EndingView, cb: EndingCallbacks, opts: BaseRenderOptions = {}): HTMLElement {
  const root = el('div', 'defeat ending');

  const head = el('header', 'defeat-head');
  const titles = el('div');
  titles.append(el('span', 'term-label defeat-kicker', '■ 대응 본부 전체 전문 · 공개 등급'), el('h2', undefined, '침공 종식'));
  const stamp = el('div', 'defeat-stamp');
  stamp.append(el('strong', undefined, '작전 완수'), el('span', undefined, `스토리 ${v.storyTotal} / ${v.storyTotal}`));
  head.append(titles, stamp);
  root.append(head);
  if (v.survivors.some((s) => s.record)) root.append(dawnLineup(v));

  const brief = el('div', 'defeat-brief');
  endingBriefing(v).forEach((line, i) => {
    const p = el('p', 'defeat-line', line);
    p.style.setProperty('--i', String(i));
    brief.append(p);
  });
  brief.append(el('span', 'defeat-cursor', '▌'));
  root.append(brief);

  const grid = el('div', 'defeat-grid');

  // 살아남은 대원
  const alive = el('section', 'defeat-board ending-survivors');
  alive.append(el('span', 'term-label', `■ 살아남은 대원 ${v.survivors.length}명`));
  if (v.survivors.length === 0) alive.append(el('p', 'subtitle', '기지에 남은 대원이 없다.'));
  // 살아남은 대원 = 초상 카드 (사람 먼저, 결정 52·57). 초상 함수가 없으면 병과 표식만
  const cards = el('div', 'ending-cards');
  for (const s of v.survivors) {
    const r = el('div', `ending-soldier${s.officer ? ' officer' : ''}${s.wounded ? ' wounded' : ''}`);
    const face = s.id && s.tier ? opts.portrait?.(s.classId, s.tier, { id: s.id, rank: s.rank, armor: s.armor, marks: s.marks, condition: s.wounded ? 'wounded' : 'fit' }) : undefined;
    const who = el('div', 'ending-soldier-id');
    const line = el('div', 'ending-soldier-name');
    line.append(classBadge(s.classId, s.record?.enhance), el('strong', undefined, displayName(s)));
    who.append(line, el('span', 'defeat-fallen-rank', RANK_NAMES[s.rank]), el('span', 'defeat-fallen-stat', `작전 ${s.missions} · 처치 ${s.kills}`));
    r.append(face ?? el('span', 'portrait ending-noface'), who, el('span', `ending-status ui-tag ${s.wounded ? 'tone-caution' : 'tone-safe'}`, s.wounded ? '부상 회복 중' : '귀환'));
    cards.append(r);
  }
  alive.append(cards);
  grid.append(alive);

  // 작전 기록
  const stats = el('section', 'defeat-stats');
  stats.append(el('span', 'term-label', '■ 작전 기록'));
  const tiles = el('div', 'defeat-tiles');
  const tile = (label: string, value: string, sub?: string): void => {
    const t = el('div', 'defeat-tile');
    t.append(el('span', 'defeat-tile-label', label), el('strong', undefined, value));
    if (sub) t.append(el('span', 'defeat-tile-sub', sub));
    tiles.append(t);
  };
  tile('걸린 날', `${v.day}일`, `${v.months}개월`);
  tile('치른 작전', `${v.missionsFlown}회`);
  tile('격추한 비행체', `${v.ufosShotDown}기`);
  tile('처치한 외계체', `${v.alienKills}`);
  tile('완료한 연구', `${v.researchDone}건`);
  tile('전사자', `${v.fallen.length}명`, `생존 ${v.survivors.length}명`);
  stats.append(tiles);
  if (v.ace) stats.append(el('p', 'ending-ace', `최다 처치: ${v.ace.name} — ${v.ace.kills}`));
  grid.append(stats);
  root.append(grid);

  // 추모 명단
  const wall = el('section', 'defeat-memorial');
  wall.append(el('span', 'term-label', '■ 돌아오지 못한 이들'));
  if (v.fallen.length === 0 && v.interceptorsLost.length === 0) wall.append(el('p', 'subtitle', '잃은 대원이 없다.'));
  // 추모 얼굴 줄: 흑백 초상 카드
  const faces = el('div', 'defeat-faces');
  for (const f of v.fallen) faces.append(fallenCard('defeat-fallen', { ...f, name: displayName(f) }, opts.portrait));
  for (const p of v.interceptorsLost) faces.append(lostPilotCard('defeat-fallen', p));
  if (faces.childElementCount > 0) wall.append(faces);
  root.append(wall);

  const foot = el('footer', 'defeat-foot');
  foot.append(
    el('span', 'defeat-epitaph', '하늘은 조용해졌다. 기록은 남는다.'),
    button('지구본으로 (일반 작전 계속)', () => cb.toBase(), 'primary ending-base'),
    button('타이틀로', () => cb.toTitle(), 'ending-title'),
  );
  root.append(foot);
  return root;
}

export class EndingScreen {
  private readonly root: HTMLDivElement;
  private cb: EndingCallbacks | null = null;
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      this.finish('toBase');
    }
  };

  constructor(
    host: HTMLElement,
    private readonly options: BaseRenderOptions = { portrait: soldierPortrait },
  ) {
    this.root = document.createElement('div');
    this.root.className = 'screen base-screen defeat-screen ending-screen hidden';
    host.append(this.root);
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  show(view: EndingView, cb: EndingCallbacks): void {
    this.cb = cb;
    this.root.replaceChildren(renderEnding(view, { toBase: () => this.finish('toBase'), toTitle: () => this.finish('toTitle') }, this.options));
    this.root.classList.remove('hidden');
    audio.debrief({ kia: 0 }); // 승리 음 (전용 엔딩 곡이 생기기 전 과도기 — sound 세션 몫)
    document.addEventListener('keydown', this.onKey);
    this.root.scrollTop = 0;
    this.root.querySelector<HTMLButtonElement>('.ending-base')?.focus({ preventScroll: true });
  }

  hide(): void {
    this.root.classList.add('hidden');
    document.removeEventListener('keydown', this.onKey);
  }

  private finish(which: keyof EndingCallbacks): void {
    const cb = this.cb;
    this.cb = null;
    this.hide();
    cb?.[which]();
  }
}
