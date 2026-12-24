// 파일럿 카드 (결정 89): 격납고와 병영이 같은 카드를 쓴다. 얼굴, 계급장, 다음 계급까지 경험, 상태, 고를 특기 알림.
import './hangar.css';
import './pilotWindow.css';
import { PILOT_RANK_XP } from '../../content/pilots';
import { pendingPerkRanks } from '../../meta';
import type { PilotRecord } from '../../squad/contract';
import { pilotStatusText, rankName } from '../air/pilotText';
import { button, el } from '../base/viewParts';
import { pilotPortraitCanvas } from '../portrait/portrait';
import { pilotRankBadge } from './rankBadge';

/** 다음 계급까지: 지금 계급 구간에서 얼마나 왔는가. 최고 계급이면 next 가 null */
export function rankProgress(p: Pick<PilotRecord, 'rank' | 'xp'>): { next: number | null; left: number; frac: number } {
  const next = PILOT_RANK_XP[p.rank + 1];
  if (next === undefined) return { next: null, left: 0, frac: 1 };
  const from = PILOT_RANK_XP[p.rank] ?? 0;
  return { next, left: Math.max(0, next - p.xp), frac: Math.max(0, Math.min(1, (p.xp - from) / (next - from))) };
}

export function progressText(p: Pick<PilotRecord, 'rank' | 'xp'>): string {
  const r = rankProgress(p);
  return r.next === null ? `최고 계급 · 경험 ${p.xp}` : `${rankName(p.rank + 1)}까지 경험 ${r.left}`;
}

export function xpBar(p: Pick<PilotRecord, 'rank' | 'xp'>): HTMLElement {
  const m = el('span', 'ui-meter pilot-xp');
  const i = el('i');
  i.style.width = `${Math.round(rankProgress(p).frac * 100)}%`;
  m.append(i);
  return m;
}

export const pilotTone = (p: Pick<PilotRecord, 'status'>): string => (p.status === 'ready' ? 'tone-safe' : p.status === 'wounded' ? 'tone-risk' : 'tone-caution');

export function pilotCard(p: PilotRecord, craftName: string | null, onOpen: (id: string) => void, selected = false): HTMLButtonElement {
  const b = button('', () => onOpen(p.id), `hg-pilot${selected ? ' on' : ''}`);
  b.dataset.pilot = p.id;
  const text = el('span', 'hg-pilot-text');
  const name = el('span', 'hg-pilot-name');
  name.append(el('strong', undefined, `${p.callsign} · ${p.name}`), pilotRankBadge(p.rank));
  const line = el('span', 'hg-pilot-line');
  line.append(`${rankName(p.rank)} · ${craftName ?? '배치 없음'} · `, el('span', pilotTone(p), pilotStatusText(p)));
  const waiting = pendingPerkRanks(p).length;
  text.append(name, line, xpBar(p), waiting > 0 ? el('span', 'tone-caution pilot-perk-ready', `고를 특기 ${waiting}개`) : el('span', 'ui-num', progressText(p)));
  b.append(pilotPortraitCanvas({ id: p.id, rank: p.rank, status: p.status }), text);
  return b;
}
