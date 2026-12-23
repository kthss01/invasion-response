// 첫 격추 관문(G1)이 막히지 않게 하는 보장 정찰선 (결정 51의 6). 공중전 하루 진행(advanceAirDay)이 일정 접촉 다음에 부른다.
import { FIRST_SCOUT } from '../../content/strategy';
import { UFO_CONTACTS } from '../../content/ufos';
import type { CampaignState, UfoContactState } from '../types';

/**
 * 1장을 끝냈고 아직 격추가 없으며 지금 요격할 수 있는 접촉이 없으면 본부 지역에 작은 정찰선을 띄운다(복사본에만).
 * 착륙 목적이 아니고 늘 탐지된다. 놓치거나 이탈하면 접촉 창 + retryDays 일 뒤 다시 나온다. 띄운 접촉을 돌려준다.
 */
export function ensureFirstScout(c: CampaignState): UfoContactState | null {
  const s = c.strategy;
  if (s.lost || c.ufosShotDown > 0 || c.storyProgress < FIRST_SCOUT.afterStory || c.day < s.firstScoutRetryDay) return null;
  if (c.contacts.some((k) => k.endsDay >= c.day && k.detected !== false)) return null;
  const contact: UfoContactState = {
    id: `ufo_g1_${c.day}`,
    ufoClass: FIRST_SCOUT.ufoClass,
    bossHpFrac: 1,
    detectedDay: c.day,
    endsDay: c.day + UFO_CONTACTS.windowDays,
    engaged: false,
    regionId: s.hqRegion,
    detected: true,
    purpose: 'scout',
  };
  c.contacts.push(contact);
  s.firstScoutRetryDay = c.day + UFO_CONTACTS.windowDays + FIRST_SCOUT.retryDays;
  return contact;
}
