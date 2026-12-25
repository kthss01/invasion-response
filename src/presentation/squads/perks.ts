// 분대가 들고 나가는 것 셋(고유 스킬, 지휘 명령, 계급 보너스)을 그리는 조각 (18 문서 2~4절).
// 분대 화면의 단추와 출격 준비의 혜택 줄이 같은 조각을 써서 두 화면의 표시가 어긋나지 않는다. 판정은 model.ts 의 sortiePerks 하나다.
import { COMMAND } from '../../content/commandOrders';
import { CLASS_SHORT, RANK_NAMES } from '../../content/content';
import { MECH_SHORT } from '../../content/mech';
import { recordRole } from '../../content/roles';
import { squadLevel, squadPerks } from '../../content/squadLevels';
import type { SquadSkillRank, SquadSpecialtyDef } from '../../content/squadSpecialties';
import { findSquadEmblem } from '../../content/squads';
import { squadBenefit } from '../../meta/squads';
import type { SoldierRecord } from '../../squad/contract';
import type { BaseViewModel, SquadView } from '../base/model';
import { el, rankBadge } from '../base/viewParts';
import { sceneCanvas } from '../stage';
import { squadEmblem } from './emblem';
import { squadIcon } from './icons';
import { benefitText, commandTiming, skillCooldownSec, sortiePerks, type SortiePerks } from './model';

type SquadVm = Pick<BaseViewModel, 'squads' | 'roster' | 'squadSize'>;

const RANK_MARKS = ['Ⅰ', 'Ⅱ', 'Ⅲ'] as const;

/** 분대 표식의 색. 특기 그림과 누적 레벨 띠가 이 색을 쓴다 */
export function emblemColor(squad: Pick<SquadView, 'emblem'> | undefined): string {
  return findSquadEmblem(squad?.emblem)?.color ?? '#9fb0bd';
}

/** 표식 한 칸. 정예 분대(누적 레벨 10)는 표식 색 테두리를 두른다 */
export function squadCrest(squad: Pick<SquadView, 'emblem' | 'points'>, className = ''): HTMLElement {
  const elite = squadPerks(squadLevel(squad.points)).elite;
  const box = el('span', `sq-crest${elite ? ' is-elite' : ''}${className ? ` ${className}` : ''}`);
  box.style.setProperty('--crest', emblemColor(squad));
  if (elite) box.title = '정예 분대';
  box.append(squadEmblem(squad.emblem));
  return box;
}

/** 누적 레벨 표시. 전투 중의 "분대 레벨"과 헷갈리지 않게 늘 "누적"을 붙인다 */
export function levelTag(points: number): HTMLElement {
  const level = squadLevel(points);
  const tag = el('span', 'sq-lv-tag', undefined, { title: `누적 레벨 ${level}` });
  tag.append('누적 ', el('b', 'ui-num', String(level)));
  return tag;
}

/** 고유 스킬 단계 Ⅰ·Ⅱ·Ⅲ. 이른 단계까지 밝다 */
export function skillRanks(specialty: SquadSpecialtyDef, rank: SquadSkillRank): HTMLElement {
  const box = el('span', 'sq-ranks', undefined, { role: 'img', 'aria-label': `${rank}단계` });
  RANK_MARKS.forEach((m, i) => {
    const on = i < rank;
    box.append(el('i', on ? 'on' : undefined, m, { title: `${m} ${specialty.skill.ranks[i]}${on ? '' : ` — 누적 레벨 ${i === 1 ? 4 : 7}에서 열린다`}` }));
  });
  return box;
}

/** 지휘하는 사람 한 줄: "배정우 중위" 또는 "허주원 병장 대행" */
export function commanderText(cmd: NonNullable<SortiePerks['command']>): string {
  return `${cmd.leader.name} ${RANK_NAMES[cmd.leader.rank]}${cmd.acting ? ' 대행' : ''}`;
}

/** 직업 한 글자 표식의 글: 기갑 > 감응 > 병과 */
export function roleShort(s: SoldierRecord): string {
  const role = recordRole(s);
  return role === 'mech' ? MECH_SHORT : role === 'psi' ? '감응' : CLASS_SHORT[s.classId];
}

/** 고유 스킬의 조건 한 줄 */
export function skillWhen(specialty: SquadSpecialtyDef, level: number): string {
  return `${specialty.skill.when} · 대기 ${skillCooldownSec(specialty, level)}초`;
}

/** 지휘 명령의 조건 한 줄 */
export function orderWhen(cmd: NonNullable<SortiePerks['command']>): string {
  const t = commandTiming(cmd);
  return `${cmd.order.when} · 약 ${t.everySec}초마다 ${t.forSec}초 동안`;
}

// ─── 출격 준비의 혜택 줄 ─────────────────────────────────

/** 가리키거나 초점을 주면 뜨는 설명 칸. 장면이 있으면 그 단추를 가리키는 동안 움직인다 */
function pop(host: HTMLElement, sceneId: string | null, title: string, lines: readonly string[]): HTMLElement {
  const box = el('span', 'pk-pop', undefined, { role: 'tooltip' });
  if (sceneId) box.append(sceneCanvas(sceneId, host));
  box.append(el('strong', undefined, title));
  for (const t of lines) box.append(el('span', undefined, t));
  return box;
}

/**
 * 혜택 단추 하나: 그림과 글(body), 가리키면 뜨는 설명 칸.
 * on 켜졌다 · off 다른 대원이 섞여 꺼졌다(빗금과 "꺼짐") · none 이 분대에는 처음부터 없다(흐리게)
 */
function chip(kind: string, state: 'on' | 'off' | 'none', body: (HTMLElement | string)[], popOf: (host: HTMLElement) => HTMLElement): HTMLElement {
  const c = el('span', `pk-chip is-${state}`, undefined, { tabindex: '0', 'data-perk': kind });
  c.append(...body);
  if (state === 'off') c.append(el('span', 'pk-off', '꺼짐'));
  c.append(popOf(c));
  return c;
}

/**
 * 출격 준비의 혜택 줄: 켜진 것 셋을 단추로 보인다. 다른 대원이 섞이면 그 분대가 잃는 것을 빗금으로 보인다.
 * E2E 가 읽는 .launch-leader.sq-benefit(.is-on) 과 "분대 혜택 없음" 글을 지킨다
 */
export function sortieStrip(vm: SquadVm, slots: readonly (string | null)[]): HTMLElement {
  const members = slots.flatMap((id) => vm.roster.find((s) => s.id === id) ?? []);
  const benefit = squadBenefit(vm.squads ?? [], members);
  const now = sortiePerks(vm, members);
  const squad = vm.squads?.find((q) => q.id === benefit.squadId);
  // 섞였을 때는 그 분대의 대원만 나갔다면 켜졌을 것을 빗금으로 보인다
  const shown = now.skill.on ? now : sortiePerks(vm, members.filter((s) => squad?.memberIds.includes(s.id)));
  const on = now.skill.on;
  const box = el('div', `launch-leader sq-benefit ${on ? 'is-on' : 'is-off'}`);
  box.append(el('strong', 'pk-title', on ? '분대 혜택 받음' : '분대 혜택 없음'));
  const color = emblemColor(squad);
  const sp = shown.skill.specialty;
  if (sp && squad) {
    const skill = shown.skill;
    const cmd = shown.command;
    const bonus = shown.rankBonus;
    box.append(
      chip('skill', on ? 'on' : 'off', [squadIcon(sp.id, color), el('span', 'pk-label', sp.skill.name), skillRanks(sp, skill.rank)], (c) =>
        pop(c, `squad_${sp.id}`, `${sp.name} — ${sp.skill.name}`, [skillWhen(sp, skill.level), sp.skill.ranks.slice(0, skill.rank).join('. '), `${squad.name} 대원끼리만 나가면 켜진다`]),
      ),
      cmd
        ? chip('command', on ? 'on' : 'off', [squadIcon('order', '#f2f5f7'), el('span', 'pk-label', cmd.order.name), el('span', 'pk-sub', commanderText(cmd))], (c) =>
            pop(c, cmd.order.id, `${cmd.order.name} — ${commanderText(cmd)}`, [orderWhen(cmd), cmd.order.text, ...(cmd.acting ? ['장교가 없어 병장이 대행한다. 명령이 드물게 나간다'] : cmd.leader.rank >= COMMAND.seniorRank ? [`대위부터: ${cmd.order.senior}`] : [])]),
          )
        : chip('command', on ? 'none' : 'off', [squadIcon('order', '#55626d'), el('span', 'pk-label', '지휘 없음')], (c) => pop(c, null, '지휘 없음', ['병장 이상이 함께 나가면 병과에 맞는 명령을 내린다'])),
      bonus && cmd
        ? chip('rank', on ? 'on' : 'off', [rankBadge(cmd.leader.rank), el('span', 'pk-label', on ? bonus.replace(/, /g, ' · ') : '계급 보너스')], (c) => pop(c, null, `계급 보너스 — ${RANK_NAMES[cmd.leader.rank]}`, [bonus, '분대장이 서 있는 동안 분대 모두가 받는다']))
        : chip('rank', on ? 'none' : 'off', [el('span', 'pk-label', '계급 보너스 없음')], (c) => pop(c, null, '계급 보너스 없음', ['장교(소위부터)가 분대장으로 나가면 받는다'])),
    );
  }
  if (!on) box.append(el('span', 'pk-why', benefitText(vm, benefit).detail));
  return box;
}
