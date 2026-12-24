// 지구본 왼쪽 "본부" 칸의 내용 (결정 93): 본부 알림 · 다음에 할 일 · 위기·주의. 예전 지휘실 첫 화면 요약(결정 52)을 옮겨 왔다.
// 캠페인만 읽는 순수 함수다. 시간이 흐르는 동안에도 불리므로 기지 뷰 모델 전체를 만들지 않는다.
// 진행 중인 작업은 지구본의 '예정' 목록, 대기 중인 작전은 '작전' 목록이 맡는다(같은 정보를 두 번 보이지 않는다).
import { THREAT } from '../content/missions';
import { findResearch } from '../content/research';
import { DEFECTION, STRATEGY_REGIONS } from '../content/strategy';
import {
  campaignComplete,
  listResearch,
  pendingAbilityChoices,
  pendingAbilityRanks,
  pendingClassChoices,
  pendingPerkRanks,
  pendingPsiLevels,
  resourceShortages,
  type CampaignState,
  type ResourceShortage,
} from '../meta';
import { regionsLeft } from '../meta/strategy';
import { isDeployable } from '../presentation/base/model';
import type { HqItemView, HqView } from '../presentation/command/model';

/** 귀환·이어하기 뒤 지구본에 남겨 두는 본부 알림. 저장하지 않는다 */
export interface HqBriefing {
  notices: string[];
  /** 방금 끝난 연구 ID: 그림과 함께 보이고, 누르면 연구실에서 보고서를 연다 */
  finishedResearch: readonly string[];
  /** 알림을 받은 날. 날이 바뀌면 지난 알림으로 보고 지운다 */
  day: number;
}

/** 다음에 할 일: 급한 순서 */
export function hqTodos(c: CampaignState): HqItemView[] {
  const out: HqItemView[] = [];
  const classes = pendingClassChoices(c).length;
  if (classes > 0) out.push({ id: 'class', text: `병과를 고를 신병 ${classes}명`, detail: '병과를 정하면 일병으로 진급한다', go: 'barracks' });
  const promotions = c.roster.filter((s) => pendingAbilityRanks(s).length > 0 && pendingAbilityChoices(s).length > 1).length;
  if (promotions > 0) out.push({ id: 'promotion', text: `능력 선택 대기 ${promotions}명`, detail: '진급한 대원의 새 능력을 고른다', go: 'barracks' });
  const psi = c.roster.filter((s) => pendingPsiLevels(s).length > 0).length;
  if (psi > 0) out.push({ id: 'psi', text: `감응 능력 선택 대기 ${psi}명`, detail: '단계가 오른 감응병의 새 능력을 고른다', go: 'barracks' });
  const perks = c.pilots.filter((p) => pendingPerkRanks(p).length > 0).length;
  if (perks > 0) out.push({ id: 'pilot-perk', text: `특기를 고를 파일럿 ${perks}명`, detail: '진급한 파일럿의 비행 특기를 고른다', go: 'hangar' });
  const rescued = c.rescue.candidates.length;
  if (rescued > 0) out.push({ id: 'rescue', text: `구조한 사람 ${rescued}명이 답을 기다린다`, detail: '대원으로 영입하거나 집으로 돌려보낸다', go: 'barracks' });
  if (c.research.active === null && listResearch(c).some((r) => r.status === 'available')) {
    out.push({ id: 'research', text: '연구가 멈춰 있다', detail: '시작할 수 있는 연구가 있다', go: 'lab' });
  }
  return out;
}

/** 공포 5(월말 이탈 위험)·4 지역. 이탈한 수는 위쪽 띠에 늘 있으므로 패배가 가까울 때만 한 줄 더 쓴다 */
function strategyRisks(c: CampaignState): HqItemView[] {
  const out: HqItemView[] = [];
  const left = regionsLeft(c.strategy);
  if (left >= DEFECTION.loseAt - 2) out.push({ id: 'defection', tone: 'risk', text: `협약 이탈 ${left} / ${DEFECTION.loseAt}개 지역 — ${DEFECTION.loseAt}개면 패배` });
  for (const r of c.strategy.regions) {
    if (r.left || r.panic < 4) continue;
    const name = STRATEGY_REGIONS.find((d) => d.id === r.id)?.name ?? r.id;
    out.push({
      id: `panic:${r.id}`,
      tone: r.panic >= 5 || r.neglected ? 'risk' : 'caution',
      text: `${name} 공포 ${r.panic} / 5${r.panic >= 5 ? ' — 월말에 이탈할 수 있다' : ''}`,
      regionId: r.id,
    });
  }
  return out;
}

/** 부족 자원 (결정 51): 무엇이 얼마나 모자라고 어디서 얻는지. 스토리 관문이 걸린 것은 위기, 나머지는 주의 */
function shortageRisks(shortages: readonly ResourceShortage[], max = 3): HqItemView[] {
  return shortages.slice(0, max).map((s) => {
    const what = s.blocking[0];
    const src = s.sources
      .slice(0, 2)
      .map((x) => `${x.label}${x.amount ? ` +${x.amount}` : ''}`)
      .join(' · ');
    return {
      id: `short:${s.key}`,
      shortage: true,
      tone: s.story ? 'risk' : 'caution',
      text: `${s.name} ${s.shortBy} 부족 (보유 ${s.have})${what ? ` — ${s.story ? '스토리: ' : ''}${what.name}` : ''}`,
      ...(src ? { detail: `얻는 곳: ${src}` } : {}),
      ...(s.sources[0]?.kind === 'mission' ? { go: 'ops' as const } : {}),
    };
  });
}

/** 위기·주의: 위기(빨강)가 먼저 */
export function hqAlerts(c: CampaignState, shortages: readonly ResourceShortage[] = resourceShortages(c)): HqItemView[] {
  const out = [...strategyRisks(c), ...shortageRisks(shortages)];
  if (c.threat >= Math.ceil(THREAT.display * 0.7)) out.push({ id: 'threat', tone: 'risk', text: `위협도 ${c.threat} / ${THREAT.display} — 외계체가 거세다` });
  const ready = c.roster.filter(isDeployable).length;
  if (ready < Math.min(c.squadSize, 4)) out.push({ id: 'roster', tone: ready === 0 ? 'risk' : 'caution', text: `출격 가능 대원 ${ready}명 — 분대 ${c.squadSize}칸`, go: 'barracks' });
  return out.sort((a, b) => (a.tone === b.tone ? 0 : a.tone === 'risk' ? -1 : 1));
}

export function hqView(c: CampaignState, briefing: HqBriefing | null = null, shortages?: readonly ResourceShortage[]): HqView {
  return {
    notices: [...(briefing?.notices ?? []), ...(campaignComplete(c) ? ['모든 스토리 작전을 마쳤습니다. 캠페인 승리! 일반 작전은 계속할 수 있습니다.'] : [])],
    finished: (briefing?.finishedResearch ?? []).map((id) => ({ id, name: findResearch(id)?.name ?? id })),
    todos: hqTodos(c),
    alerts: hqAlerts(c, shortages),
  };
}
