// 분대와 피로도의 저장 검증 (저장 형식 17). 어긋난 배속은 풀어 예비 인원으로 돌리고, 분대가 하나도 없으면 첫 분대를 만든다.
import { FATIGUE } from '../content/fatigue';
import { RECRUITMENT } from '../content/recruitment';
import { SQUAD_ROSTER, defaultSquadName, findSquadEmblem } from '../content/squads';
import { cleanSquadName, foundingSquads, freeEmblem } from './squads';
import type { CampaignState, RecruitOrder, SquadRecord } from './types';

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0);
const strings = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))] : []);

/** 피로 0~100. 없거나 0이면 필드를 두지 않는다 */
export function validateFatigue(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(FATIGUE.max, Math.round(v)) : undefined;
}

/** 진행 중인 일반 모집. 읽을 수 없으면 없는 것으로 본다 */
export function validateRecruitOrder(v: unknown): RecruitOrder | null {
  if (!isObj(v)) return null;
  const days = count(v.days) || RECRUITMENT.days;
  return { days, daysLeft: Math.min(days, count(v.daysLeft)) };
}

/** 명단을 읽은 뒤에 부른다 */
export function validateSquads(c: CampaignState, squads: unknown, nextSerial: unknown, repaired: string[]): void {
  const taken = new Set<string>();
  const out: SquadRecord[] = [];
  for (const raw of Array.isArray(squads) ? squads : []) {
    if (!isObj(raw) || typeof raw.id !== 'string' || out.some((q) => q.id === raw.id) || out.length >= SQUAD_ROSTER.maxSquads) {
      repaired.push('읽을 수 없는 분대를 버리고 대원을 예비 인원으로 돌림');
      continue;
    }
    const listed = strings(raw.memberIds);
    const memberIds = listed.filter((id) => !taken.has(id) && c.roster.some((s) => s.id === id)).slice(0, SQUAD_ROSTER.capacity);
    for (const id of memberIds) taken.add(id);
    const typed = typeof raw.name === 'string' ? [...cleanSquadName(raw.name)].slice(0, SQUAD_ROSTER.nameMax).join('') : '';
    const name = typed && !out.some((q) => q.name === typed) ? typed : `${defaultSquadName(out.length + 1)} (${raw.id})`;
    if (memberIds.length !== listed.length) repaired.push(`${name}의 맞지 않는 배속 ${listed.length - memberIds.length}건을 풀어 줌`);
    const sorties = count(raw.sorties);
    // 표식이 없거나 겹치면 남은 표식을 준다
    const mark = findSquadEmblem(raw.emblem)?.id;
    const emblem = mark && !out.some((q) => q.emblem === mark) ? mark : freeEmblem(out);
    out.push({ id: raw.id, name, emblem, memberIds, sorties, successes: Math.min(sorties, count(raw.successes)), kills: count(raw.kills), fallenIds: strings(raw.fallenIds) });
  }
  if (out.length === 0) {
    repaired.push('분대가 없어 지금 명단으로 첫 분대를 만듦');
    Object.assign(c, foundingSquads(c.roster));
    return;
  }
  c.squads = out;
  // 일련번호는 남은 분대 번호보다 커야 한다 (ID 가 겹치지 않게)
  const used = out.map((q) => Number(/^q(\d+)$/.exec(q.id)?.[1] ?? 0));
  c.nextSquadSerial = Math.max(count(nextSerial), 1 + Math.max(...used));
}
