// 파일럿 표시 문구 (결정 47·48): 요격기 선택 창·지휘소 결과 알림·격납고가 같이 쓴다. 순수 함수.
import { PILOT_RANKS, PILOT_SKILL_NAMES, PILOT_STATUS_NAMES } from '../../content/pilots';
import type { PilotDebrief } from '../../meta/pilots';
import type { PilotRecord } from '../../squad/contract';

export function rankName(rank: number): string {
  return PILOT_RANKS[Math.max(0, Math.min(PILOT_RANKS.length - 1, rank))];
}

/** "서리 · 한서윤 (조종)" */
export function pilotTitle(p: PilotRecord): string {
  return `${p.callsign} · ${p.name} (${rankName(p.rank)})`;
}

/** "조준 2 · 기동 1 · 침착 0" */
export function pilotSkillsText(p: PilotRecord): string {
  return `${PILOT_SKILL_NAMES.aim} ${p.skills.aim} · ${PILOT_SKILL_NAMES.maneuver} ${p.skills.maneuver} · ${PILOT_SKILL_NAMES.composure} ${p.skills.composure}`;
}

export function pilotStatusText(p: PilotRecord): string {
  return p.status === 'ready' ? PILOT_STATUS_NAMES.ready : `${PILOT_STATUS_NAMES[p.status]} ${p.restDays}일`;
}

/** 귀환 결과 한 줄: "서리 한서윤 — 경험 +6, 진급 조종 (조준 +1)" / "… — 비상 탈출, 부상 6일" */
export function pilotDebriefText(d: PilotDebrief): string {
  if (d.wounded) return `${d.callsign} ${d.name} — 비상 탈출, 부상 회복 중`;
  const promo = d.rankAfter > d.rankBefore ? `, 진급 ${rankName(d.rankAfter)} (${d.raised.map((k) => `${PILOT_SKILL_NAMES[k]} +1`).join(' · ')})` : '';
  return `${d.callsign} ${d.name} — 경험 +${d.xpGained}${promo}${d.perkReady ? ' · 격납고에서 특기를 고를 수 있다' : ''}`;
}
