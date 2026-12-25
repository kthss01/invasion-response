// 캠페인 패배 화면 (04 3.3 이탈 7곳 → 방위 협약 붕괴): 협약 이사회 전문 + 지구 상황 + 최종 통계 + 추모 명단.
// 단말기 분위기(고정폭·붉은 경보)의 고유 문구로 쓴다. 원작 문구·로고를 옮기지 않는다.
// 뷰 모델은 campaignAdapter 의 campaignToDefeatView 가 만든다. 화면은 읽기 전용이고 버튼 두 개만 있다.
import { audio } from '../../audio';
import type { ClassId, RankIndex, SoldierEnhance } from '../../squad/contract';
import { soldierPortrait } from '../sprites';
import { fallenCard, lostPilotCard } from './fallenParts';
import { artCanvas, drawWorldState } from './homeArt';
import { button, el } from './view';

export interface DefeatRegionView {
  id: string;
  name: string;
  /** 권역 이름 */
  area: string;
  left: boolean;
  /** 0~5 */
  panic: number;
  /** 지도 위 자리 (0~1). 둘 다 있어야 지도에 그린다 */
  mapX?: number;
  mapY?: number;
}

export interface DefeatFallenView {
  /** 초상 얼굴의 시드 (대원 id) */
  id?: string;
  name: string;
  nickname?: string;
  classId: ClassId;
  rank: RankIndex;
  officer: boolean;
  missions: number;
  kills: number;
  /** 전사한 작전 이름 */
  lostIn: string;
  /** 몇 번째 작전이었는가 (1부터) */
  missionNumber: number;
  enhance?: SoldierEnhance;
}

export interface DefeatView {
  /** 캠페인 날짜 (0부터) — "버틴 날" */
  day: number;
  /** 지나간 달 수 */
  months: number;
  missionsFlown: number;
  storyProgress: number;
  storyTotal: number;
  ufosShotDown: number;
  /** 명단 + 추모 명단 대원의 처치 합계 */
  alienKills: number;
  regions: DefeatRegionView[];
  regionsLeft: number;
  regionsLeftLimit: number;
  fallen: DefeatFallenView[];
  interceptorsLost: { name: string; kills: number }[];
  /** 해산 때 남아 있던 대원 수 */
  survivors: number;
}

export interface DefeatCallbacks {
  /** 새 캠페인 시작 */
  restart(): void;
  /** 타이틀로 */
  toTitle(): void;
}

/** 협약 이사회 전문 (고유 문구) — 한 줄씩 단말기 타자 효과로 나타난다 */
export function defeatBriefing(v: Pick<DefeatView, 'regionsLeft' | 'day'>): string[] {
  return [
    '발신: 방위 협약 이사회  /  수신: 대응 본부 지휘관',
    `제목: 협약 효력 정지 통보 (작전 ${v.day}일차)`,
    `협약 회원 지역 ${v.regionsLeft}곳이 지원 철회를 통보했다. 정족수가 무너졌다.`,
    '이사회는 대응 본부의 지휘권과 운영 예산을 오늘부로 회수한다.',
    '기지는 봉인되고, 남은 인원은 각자의 지역으로 귀환한다.',
    '하늘의 감시망은 꺼졌다. 이 전문을 끝으로 회선을 닫는다.',
  ];
}

export function renderDefeat(v: DefeatView, cb: DefeatCallbacks): HTMLElement {
  const root = el('div', 'defeat');

  // 머리: 전문 헤더 + 도장
  const head = el('header', 'defeat-head');
  const titles = el('div');
  titles.append(el('span', 'term-label defeat-kicker', '■ 협약 이사회 긴급 전문 · 보안 등급 최상'), el('h2', undefined, '방위 협약 해체'));
  const stamp = el('div', 'defeat-stamp');
  stamp.append(el('strong', undefined, '작전 종료'), el('span', undefined, `이탈 ${v.regionsLeft} / ${v.regionsLeftLimit}`));
  head.append(titles, stamp);
  root.append(head);

  // 전문 본문: 줄마다 지연을 두고 타자 효과
  const brief = el('div', 'defeat-brief');
  defeatBriefing(v).forEach((line, i) => {
    const p = el('p', 'defeat-line', line);
    p.style.setProperty('--i', String(i));
    brief.append(p);
  });
  brief.append(el('span', 'defeat-cursor', '▌'));
  root.append(brief);

  const grid = el('div', 'defeat-grid');

  // 지구 상황: 권역별 지역 칸 (이탈은 붉게, 잔류는 공포 눈금)
  const board = el('section', 'defeat-board');
  board.append(el('span', 'term-label', '■ 최종 지구 상황'));
  const placed = v.regions.flatMap((r) => (r.mapX !== undefined && r.mapY !== undefined ? [{ mapX: r.mapX, mapY: r.mapY, left: r.left, panic: r.panic }] : []));
  if (placed.length > 0) {
    // 지도 띠: 떠난 지역은 불이 꺼진 어두운 땅
    const band = el('div', 'defeat-map');
    const legend = el('div', 'defeat-legend');
    const key = (tone: string, label: string): void => {
      const k = el('span', 'defeat-key');
      k.append(el('i', tone), label);
      legend.append(k);
    };
    key('stay', `잔류 ${v.regions.length - v.regionsLeft}곳 · 불빛 (주황일수록 공포가 높다)`);
    key('gone', `이탈 ${v.regionsLeft}곳 · 불 꺼진 빗금`);
    band.append(artCanvas('defeat-map-art', 480, 230, (p) => drawWorldState(p, placed, 2), `세계 지도: 이탈 ${v.regionsLeft}곳이 어둡다`), legend);
    board.append(band);
  }
  // 지도가 있으면 지역 칸은 아래에 넓게 편다
  const areaList = el('section', 'defeat-areas');
  const areas = new Map<string, DefeatRegionView[]>();
  for (const r of v.regions) areas.set(r.area, [...(areas.get(r.area) ?? []), r]);
  for (const [area, list] of areas) {
    const row = el('div', 'defeat-area');
    row.append(el('span', 'defeat-area-name', area));
    const cells = el('div', 'defeat-cells');
    for (const r of list) {
      const c = el('div', `defeat-region${r.left ? ' left' : ''}`);
      c.dataset.region = r.id;
      c.append(el('span', 'defeat-region-name', r.name));
      if (r.left) c.append(el('span', 'defeat-region-tag', '이탈'));
      else {
        const pips = el('span', 'defeat-pips', undefined, { 'aria-label': `공포 ${r.panic}` });
        for (let i = 0; i < 5; i++) pips.append(el('i', i < r.panic ? 'on' : undefined));
        c.append(pips);
      }
      cells.append(c);
    }
    row.append(cells);
    (placed.length > 0 ? areaList : board).append(row);
  }
  grid.append(board);

  // 최종 통계
  const stats = el('section', 'defeat-stats');
  stats.append(el('span', 'term-label', '■ 작전 기록'));
  const tiles = el('div', 'defeat-tiles');
  const tile = (label: string, value: string, sub?: string): void => {
    const t = el('div', 'defeat-tile');
    t.append(el('span', 'defeat-tile-label', label), el('strong', undefined, value));
    if (sub) t.append(el('span', 'defeat-tile-sub', sub));
    tiles.append(t);
  };
  tile('버틴 날', `${v.day}일`, `${v.months}개월`);
  tile('치른 작전', `${v.missionsFlown}회`);
  tile('스토리 진행', `${v.storyProgress} / ${v.storyTotal}`);
  tile('격추한 비행체', `${v.ufosShotDown}기`);
  tile('처치한 외계체', `${v.alienKills}`);
  tile('전사자', `${v.fallen.length}명`, `귀환 ${v.survivors}명`);
  stats.append(tiles);
  grid.append(stats);
  root.append(grid);
  if (areaList.childElementCount > 0) root.append(areaList);

  // 추모 명단
  const wall = el('section', 'defeat-memorial');
  wall.append(el('span', 'term-label', '■ 돌아오지 못한 이들'));
  if (v.fallen.length === 0 && v.interceptorsLost.length === 0) wall.append(el('p', 'subtitle', '이 작전에서 잃은 대원은 없다. 모두 집으로 돌아간다.'));
  // 얼굴 한 줄: 흑백 초상 카드
  const faces = el('div', 'defeat-faces');
  for (const f of v.fallen) faces.append(fallenCard('defeat-fallen', { ...f, name: f.nickname ? `${f.name} 「${f.nickname}」` : f.name }, soldierPortrait));
  for (const p of v.interceptorsLost) faces.append(lostPilotCard('defeat-fallen', p));
  if (faces.childElementCount > 0) wall.append(faces);
  root.append(wall);

  const foot = el('footer', 'defeat-foot');
  foot.append(
    el('span', 'defeat-epitaph', '협약은 무너졌지만, 기록은 남는다.'),
    button('새 캠페인', () => cb.restart(), 'primary defeat-restart'),
    button('타이틀로', () => cb.toTitle(), 'defeat-title'),
  );
  root.append(foot);
  return root;
}

export class DefeatScreen {
  private readonly root: HTMLDivElement;
  private cb: DefeatCallbacks | null = null;
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      this.finish('toTitle');
    }
  };

  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'screen base-screen defeat-screen hidden';
    host.append(this.root);
  }

  get visible(): boolean {
    return !this.root.classList.contains('hidden');
  }

  show(view: DefeatView, cb: DefeatCallbacks): void {
    this.cb = cb;
    this.root.replaceChildren(
      renderDefeat(view, {
        restart: () => this.finish('restart'),
        toTitle: () => this.finish('toTitle'),
      }),
    );
    this.root.classList.remove('hidden');
    audio.debrief({ kia: Math.max(1, view.fallen.length) }); // 추모음 (전용 효과음이 생기기 전 과도기)
    document.addEventListener('keydown', this.onKey);
    this.root.scrollTop = 0;
    this.root.querySelector<HTMLButtonElement>('.defeat-title')?.focus({ preventScroll: true });
  }

  hide(): void {
    this.root.classList.add('hidden');
    document.removeEventListener('keydown', this.onKey);
  }

  private finish(which: keyof DefeatCallbacks): void {
    const cb = this.cb;
    this.cb = null;
    this.hide();
    cb?.[which]();
  }
}
