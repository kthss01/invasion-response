// 사건 카드의 그림: 머리의 장면 띠, 머리 옆의 물건·시설·대원 그림, 납치 지역 카드의 현장 그림, 말하는 사람의 얼굴.
// 카드 틀(eventCard.ts)은 여기서 만든 조각을 끼우기만 한다. 그릴 것이 없으면 null 을 돌려주고 카드는 예전처럼 글만 보인다.
import './eventHero.css';
import { resultArtCanvas, type ResultArtKind } from '../air/resultArt';
import { facilityPicture, itemPicture } from '../art/artView';
import { speakerPortrait } from '../portrait/speakerPortrait';
import { contactCanvas, contactNote } from './contactScene';
import { eventArt } from './eventArt';
import type { AlertView, CommandAlertType, CommandViewModel } from './model';
import { el } from './parts';

/** 그림을 얻는 곳. 소유자(캠페인 흐름)가 넘긴다. 없으면 그 그림은 빠진다 */
export interface HeroSources {
  /** 작전 현장 그림 (작전 씨앗으로 굽는다). 모르는 작전이면 null */
  missionScene?(missionId: string, className?: string): HTMLElement | null;
  /** 대원 초상. 명단에 없으면 null */
  soldierFace?(soldierId: string): HTMLElement | null;
}

/** 작전 하나가 걸린 카드: targetId 가 그 작전이다 */
const MISSION_CARDS: ReadonlySet<CommandAlertType> = new Set(['terror', 'councilMission', 'storyMission', 'resourceMission', 'rescueMission', 'ufoLanded']);
/** 격추한 비행체의 지상 상황: 통째로 떨어진 곳과 조각이 흩어진 곳을 그림으로 먼저 가른다 */
const SITE_ART: Partial<Record<CommandAlertType, { kind: ResultArtKind; label: string }>> = {
  crashSite: { kind: 'crashSite', label: '고랑 끝에 박혀 연기를 올리는 선체' },
  debrisSite: { kind: 'debrisField', label: '들판에 길게 흩어진 선체 조각' },
  landingSite: { kind: 'landingSite', label: '숲 사이에 온전하게 내려앉아 불을 켠 선체' },
};
/** 지나간 일: 그림을 어둡게 깐다 */
const PAST_CARDS: ReadonlySet<CommandAlertType> = new Set(['missionAftermath', 'missionLost', 'incidentResult']);

function band(kind: string, pics: HTMLElement | HTMLElement[], note?: string): HTMLElement {
  const hero = el('div', `ev-hero is-${kind}`);
  const frame = el('div', 'ev-hero-pic');
  frame.append(...(Array.isArray(pics) ? pics : [pics]));
  hero.append(frame);
  if (note) hero.append(el('span', 'ev-hero-note contact-note', note));
  return hero;
}

/**
 * 카드 머리의 장면 띠. 카드 폭을 다 쓰고, 제목(.ev-head)을 아래쪽 어두운 부분에 겹쳐 얹는다.
 * 작전 카드 = 그 작전의 현장, 작전 이후·놓친 곳 = 같은 현장을 어둡게, 비행체 탐지 = 밤하늘의 기체, 격추한 자리 = 추락지나 조각밭, 상황 사건·이야기 = 장면 그림.
 */
export function heroBand(alert: AlertView, vm: CommandViewModel, src: HeroSources): HTMLElement | null {
  const past = PAST_CARDS.has(alert.type);
  if (alert.type === 'ufoDetected') {
    const c = vm.contacts.find((x) => x.id === alert.targetId);
    if (!c) return null;
    const known = c.identified !== false;
    // 넓은 그림과 좁은 그림을 함께 넣고, 낮은 화면에서는 좁은 것만 제목 오른쪽에 보인다 (eventHero.css)
    return band(known ? 'contact' : 'contact unknown', [contactCanvas(c.ufoClass, known), contactCanvas(c.ufoClass, known, 'narrow')], contactNote(c));
  }
  const site = SITE_ART[alert.type];
  if (site) return band('site', resultArtCanvas(site.kind, 640, site.label, 96));
  if (alert.art) {
    const pic = eventArt(alert.art);
    if (pic) {
      pic.classList.add('ev-art');
      return band(past ? 'art past' : 'art', pic);
    }
  }
  const missionId = alert.sceneId ?? (MISSION_CARDS.has(alert.type) ? alert.targetId : undefined);
  const scene = missionId ? src.missionScene?.(missionId, 'ev-scene') : null;
  if (!scene) return null;
  return band(past ? `scene past${alert.type === 'missionLost' ? ' lost' : ''}` : 'scene', scene);
}

/** 납치 지역 카드 위의 현장 그림 */
export function missionThumb(missionId: string, src: HeroSources): HTMLElement | null {
  return src.missionScene?.(missionId, 'ev-mission-scene') ?? null;
}

/** 한 카드에 늘어놓는 그림 수 (넘치면 "+n") */
const PICS_MAX = 4;

function pic(key: string, src: HeroSources): HTMLElement | null {
  const at = key.indexOf(':');
  const kind = key.slice(0, at);
  const id = key.slice(at + 1);
  if (kind === 'item') return itemPicture(id, { size: 'large' });
  if (kind === 'facility') return facilityPicture(id);
  if (kind === 'soldier') return src.soldierFace?.(id) ?? null;
  return null;
}

/** 머리 오른쪽의 그림: 만든 물건, 다 지은 시설, 돌아온 대원. 글이 그림을 끼고 흐른다 */
export function heroPics(alert: AlertView, src: HeroSources): HTMLElement | null {
  const keys = alert.pics ?? [];
  const pics = keys.slice(0, PICS_MAX).flatMap((k) => {
    const p = pic(k, src);
    if (!p) return [];
    const tile = el('span', `ev-pic is-${k.slice(0, k.indexOf(':'))}`);
    tile.append(p);
    return [tile];
  });
  if (pics.length === 0) return null;
  const box = el('div', `ev-pics n${pics.length}`);
  box.append(...pics);
  if (keys.length > PICS_MAX) box.append(el('span', 'ev-pic-more', `+${keys.length - PICS_MAX}`));
  return box;
}

/** 기지 사람의 한마디: 왼쪽에 얼굴(64px), 오른쪽 위에 직책, 그 아래에 말 */
export function voiceBox(voice: NonNullable<AlertView['voice']>): HTMLElement {
  const q = el('div', `ev-voice${voice.id ? ' has-face' : ''}`);
  if (voice.id) q.append(speakerPortrait(voice.id, 64));
  const text = el('div', 'ev-voice-text');
  text.append(el('b', undefined, voice.who), el('span', undefined, `“${voice.line}”`));
  q.append(text);
  return q;
}
