// 전사자 카드: 병영 추모 명단, 패배 화면, 엔딩 화면이 함께 쓴다.
// 초상은 흑백(CSS)이고 어두운 액자에 넣는다. 장교는 은색·금색 액자와 '장교' 글자로 함께 알린다.
import { RANK_NAMES } from '../../content/content';
import type { ClassId, RankIndex, SoldierEnhance } from '../../squad/contract';
import { recordMarks } from '../enhanced/marks';
import { pixelImg } from '../command/pixel';
import { isOfficer } from './model';
import { NAV_ICONS } from './navIcons';
import { classBadge, el, rankBadge, type BaseRenderOptions } from './viewParts';

export interface FallenCardData {
  /** 초상 얼굴의 시드. 없으면 빈 액자 */
  id?: string;
  /** 표시 이름 (별명 포함) */
  name: string;
  classId: ClassId;
  rank: RankIndex;
  missions: number;
  kills: number;
  /** 전사한 작전 이름 */
  lostIn: string;
  /** 몇 번째 작전이었는가 (1부터) */
  missionNumber?: number;
  /** 기갑병·감응병이었으면 병과표와 얼굴에 나온다 */
  enhance?: SoldierEnhance;
}

function card(className: string, face: HTMLElement | null, name: HTMLElement, lines: readonly HTMLElement[]): HTMLElement {
  const root = el('div', `${className} fallen-card`);
  const frame = el('span', 'fallen-face');
  if (face) frame.append(face);
  const id = el('div', 'fallen-id');
  id.append(name, ...lines);
  root.append(frame, id);
  return root;
}

/** 전사한 대원 한 명. className 은 화면마다 쓰는 줄 이름(memorial-row, defeat-fallen)이다 */
export function fallenCard(className: string, f: FallenCardData, portrait: BaseRenderOptions['portrait']): HTMLElement {
  const officer = isOfficer(f.rank);
  const face = f.id ? (portrait?.(f.classId, 'conventional', { id: f.id, rank: f.rank, marks: recordMarks(f.enhance) }) ?? null) : null;
  const name = el('div', 'fallen-name');
  name.append(rankBadge(f.rank), el('strong', undefined, f.name));
  const job = el('div', 'fallen-job');
  job.append(classBadge(f.classId, f.enhance), el('span', 'fallen-rank', RANK_NAMES[f.rank]));
  if (officer) job.append(el('span', 'fallen-officer', '장교'));
  // 액자: 소위·중위는 은색, 대위·소령은 금색 [잠정]
  return card(`${className}${officer ? ' officer' : ''}${f.rank >= 6 ? ' senior' : ''}`, face, name, [
    job,
    el('span', 'fallen-stat', `작전 ${f.missions} · 처치 ${f.kills}`),
    el('span', 'fallen-lost', `전사: ${f.missionNumber ? `#${f.missionNumber} ` : ''}${f.lostIn}`),
  ]);
}

/** 잃은 요격기 한 기: 얼굴 자리에 요격기 그림 */
export function lostPilotCard(className: string, p: { name: string; kills: number }): HTMLElement {
  const name = el('div', 'fallen-name');
  name.append(el('strong', undefined, p.name));
  return card(`${className} pilot`, pixelImg('nav-hangar-4', NAV_ICONS.hangar, 4, 'fallen-jet'), name, [
    el('span', 'fallen-rank', '요격기'),
    el('span', 'fallen-stat', `격추 ${p.kills}`),
    el('span', 'fallen-lost', '공중전 손실'),
  ]);
}
