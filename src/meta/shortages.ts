// 부족 자원 안내 데이터 (결정 51의 4): 기지와 브리핑이 "무엇이 얼마나 모자라고 어디서 얻는지"를 보여 줄 재료.
// 화면은 alien-theme-dev(기지)·command-center(브리핑)가 붙인다. 순수 함수이고 캠페인을 바꾸지 않는다.
import { itemName } from '../content/content';
import { findFacility } from '../content/facilities';
import { findItem } from '../content/items';
import { RESOURCE_MISSION } from '../content/strategy';
import { CRASH_SITES, DEBRIS_FIELDS } from '../content/ufos';
import type { MissionOffer, ResourceBag } from '../squad/contract';
import { bagCount } from './campaign';
import { nowHour } from './clock';
import { craftableItems } from './equipment';
import { missionExtraRewards, nextStoryMission } from './missions';
import { listResearch } from './research';
import { fundingPreview } from './strategy/report';
import type { CampaignState } from './types';

/** 이 재료를 기다리는 것 */
export interface ShortageNeed {
  kind: 'research' | 'craft' | 'facility';
  /** 연구 ID, 장비 ID 또는 시설 ID (facility: 다음 스토리 관문이 요구하는 시설의 건설 재료·자금) */
  id: string;
  name: string;
  /** 이 재료가 얼마나 필요한가 */
  need: number;
  /** 다음 스토리 관문에 걸린 것 */
  story: boolean;
}

/** 이 재료를 얻는 곳 */
export interface ResourceSource {
  /**
   * mission = 지금 지도에 있는 작전(missionId·amount·hoursLeft 있음), monthly = 다음 월간 보고 지원금,
   * resourceMission = 자원 미션 종류, crash = 추락지·착륙지·잔해 지대, field = 작전 현장 노획, missionType = 작전 종류 일반 보상
   */
  kind: 'mission' | 'monthly' | 'resourceMission' | 'crash' | 'field' | 'missionType';
  label: string;
  missionId?: string;
  /** 얻는 양(알 때만) */
  amount?: number;
  /** 작전 시한까지 남은 시간 (시한 없는 작전·일반 안내는 없음) */
  hoursLeft?: number | null;
}

/** 모자란 재료 하나 */
export interface ResourceShortage {
  /** 재료 키 (sample·alloy·core·fragment·rare·specimen:<적>·craft:<부품>…) */
  key: string;
  name: string;
  have: number;
  /** 막힌 것 가운데 하나를 여는 데 더 필요한 가장 적은 양 */
  shortBy: number;
  /** 막힌 것을 모두 여는 데 더 필요한 양 (필요량 합 − 보유) */
  shortTotal: number;
  /** 스토리 관문이 걸려 있는가 */
  story: boolean;
  /** 기다리는 것: 스토리 먼저, 그다음 적게 모자란 순 */
  blocking: ShortageNeed[];
  /** 얻는 곳: 지금 지도의 작전 먼저(시한 짧은 순), 그다음 일반 안내 */
  sources: ResourceSource[];
}

/** 와일드카드 키(weapon:*)는 그 접두사 보유 합 */
function haveOf(c: CampaignState, key: string): number {
  if (key.endsWith(':*')) {
    const prefix = key.slice(0, -1);
    return Object.entries(c.stores)
      .filter(([k]) => k.startsWith(prefix))
      .reduce((a, [, n]) => a + n, 0);
  }
  return bagCount(c, key);
}

const WILDCARD_NAMES: Record<string, string> = { 'weapon:*': '노획 외계 무기(종류 무관)', 'specimen:*': '외계체 유해(종류 무관)' };

function keyName(key: string): string {
  return WILDCARD_NAMES[key] ?? itemName(key);
}

/** 미션 하나가 주는 재료 (성공 보상 + 확장 재료). 추락지·착륙지·잔해 지대는 비행체 부품 포함 */
export function missionGains(offer: MissionOffer): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(offer.rewards)) if (v) out[k] = (out[k] ?? 0) + v;
  for (const [k, v] of Object.entries(missionExtraRewards(offer) as ResourceBag)) if (v) out[k] = (out[k] ?? 0) + v;
  return out;
}

/** 재료 종류별 일반 안내 (지도에 작전이 없어도 보이는 것) [잠정 문구] */
function generalSources(c: CampaignState, key: string): ResourceSource[] {
  const days = 30 - (c.day % 30);
  switch (key) {
    case 'sample':
      return [
        { kind: 'monthly', label: `월간 보고 지원금 (${days}일 뒤, 약 ${fundingPreview(c)})`, amount: fundingPreview(c) },
        { kind: 'resourceMission', label: `보급품 확보 (시료 ${RESOURCE_MISSION.rewards.supply.sample})`, amount: RESOURCE_MISSION.rewards.supply.sample },
        { kind: 'missionType', label: '납치·협약 작전 성공 보상' },
      ];
    case 'alloy':
      return [
        { kind: 'resourceMission', label: `잔해 수집 (합금 ${RESOURCE_MISSION.rewards.salvage.alloy})`, amount: RESOURCE_MISSION.rewards.salvage.alloy },
        // 화면은 얻는 곳을 두 줄까지만 보여 주므로 추락지와 잔해 지대를 한 줄로 묶는다
        { kind: 'crash', label: `비행체 회수 (추락지·착륙지 합금 ${CRASH_SITES.scoutSmall.alloy}~${CRASH_SITES.command.alloy}, 잔해 지대 ${DEBRIS_FIELDS.scoutSmall.alloy}~${DEBRIS_FIELDS.command.alloy})` },
        { kind: 'missionType', label: '섬멸·회수 작전 성공 보상' },
      ];
    case 'core':
      return [{ kind: 'missionType', label: '난이도 3 포획·섬멸 작전, 3장 이후 스토리 작전' }];
    case 'fragment':
      return [
        { kind: 'field', label: '현장에서 무기로 처치 (폭발 처치는 파편을 남기지 않는다)' },
        { kind: 'missionType', label: '회수·섬멸 작전 추가 보상, 자원 미션' },
      ];
    case 'gel':
      return [{ kind: 'field', label: '챕터 3 이후 일부 작전에 놓이는 겔 통 (시간 안에 확보)' }];
    case 'rare':
      return [
        { kind: 'crash', label: '추락지·착륙지 회수 (비행체 크기별 공명 결정 1~3, 부품 보존율에 따라). 잔해 지대는 적다' },
        { kind: 'missionType', label: '회수·파괴·해제 작전 추가 보상' },
      ];
    default:
      if (key.startsWith('specimen:') || key.startsWith('weapon:')) return [{ kind: 'field', label: '작전 현장에서 처치해 회수' }];
      if (key.startsWith('captive:')) return [{ kind: 'field', label: '포획 작전에서 제압해 확보 (격리 수용실 필요)' }];
      if (key.startsWith('craft:ufo-')) return [{ kind: 'crash', label: '추락지·착륙지 회수 (비행체 부품). 잔해 지대는 적다' }];
      return [{ kind: 'field', label: '작전 노획' }];
  }
}

function matches(gainKey: string, key: string): boolean {
  return key.endsWith(':*') ? gainKey.startsWith(key.slice(0, -1)) : gainKey === key;
}

/** 지금 지도의 작전 중 이 재료를 주는 것 (시한 짧은 순) */
function missionSources(c: CampaignState, key: string): ResourceSource[] {
  const now = nowHour(c);
  const out: ResourceSource[] = [];
  for (const m of c.missions) {
    const gains = missionGains(m);
    const amount = Object.entries(gains)
      .filter(([k]) => matches(k, key))
      .reduce((a, [, n]) => a + n, 0);
    if (amount <= 0) continue;
    out.push({ kind: 'mission', label: m.title, missionId: m.id, amount, hoursLeft: m.expiresAtHour === undefined ? null : Math.max(0, m.expiresAtHour - now) });
  }
  return out.sort((a, b) => (a.hoursLeft ?? Infinity) - (b.hoursLeft ?? Infinity));
}

/**
 * 지금 모자란 재료 목록. 재료가 모자라 시작할 수 없는 연구(상태 blocked)와 해금됐지만 살 수 없는 제작 장비에서 모은다.
 * 순서: 스토리 관문이 걸린 재료 → 기다리는 것이 많은 재료 → 적게 모자란 재료.
 */
export function resourceShortages(c: CampaignState): ResourceShortage[] {
  const gate = nextStoryMission(c)?.gate;
  const storyResearch = new Set(gate?.missingResearch ?? []);
  const storyItems = new Set(Object.keys(gate?.missingItems ?? {}));
  const needs = new Map<string, ShortageNeed[]>();
  const add = (key: string, n: ShortageNeed): void => {
    const list = needs.get(key) ?? [];
    list.push(n);
    needs.set(key, list);
  };
  for (const v of listResearch(c)) {
    if (v.status !== 'blocked') continue;
    for (const [key, n] of Object.entries(v.def.cost)) {
      if (!n || haveOf(c, key) >= n) continue;
      add(key, { kind: 'research', id: v.def.id, name: v.def.name, need: n, story: storyResearch.has(v.def.id) || v.def.kind === 'story' });
    }
  }
  for (const item of craftableItems(c)) {
    for (const [key, n] of Object.entries(item.craftCost ?? {})) {
      if (!n || bagCount(c, key) >= n) continue;
      add(key, { kind: 'craft', id: item.id, name: findItem(item.id)?.name ?? item.id, need: n, story: storyItems.has(item.id) });
    }
  }
  // 다음 스토리 관문의 시설 (예: 7장 관문실의 희귀 10·둥지 통제 장치). 자금은 시료로 센다
  for (const id of gate?.missingFacilities ?? []) {
    const def = findFacility(id);
    if (!def) continue;
    const cost: Record<string, number> = { sample: def.funds, ...(def.items as Record<string, number>) };
    for (const [key, n] of Object.entries(cost)) {
      if (!n || haveOf(c, key) >= n) continue;
      add(key, { kind: 'facility', id, name: def.name, need: n, story: true });
    }
  }
  const out: ResourceShortage[] = [];
  for (const [key, list] of needs) {
    const have = haveOf(c, key);
    list.sort((a, b) => Number(b.story) - Number(a.story) || a.need - b.need);
    const shortBy = Math.min(...list.map((n) => n.need - have));
    const shortTotal = Math.max(0, list.reduce((a, n) => a + n.need, 0) - have);
    out.push({
      key,
      name: keyName(key),
      have,
      shortBy,
      shortTotal,
      story: list.some((n) => n.story),
      blocking: list,
      sources: [...missionSources(c, key), ...generalSources(c, key)],
    });
  }
  return out.sort((a, b) => Number(b.story) - Number(a.story) || b.blocking.length - a.blocking.length || a.shortBy - b.shortBy);
}

/** 브리핑용: 이 작전이 주는 재료와 그것이 지금 모자란 재료를 채우는지 */
export interface MissionResourceHint {
  key: string;
  name: string;
  amount: number;
  /** 지금 모자란 재료인가 */
  short: boolean;
  /** 이걸 받으면 막힌 것 하나 이상이 열리는가 (shortBy 이상) */
  unlocks: boolean;
  /** 스토리 관문이 걸린 재료인가 */
  story: boolean;
}

export function missionResourceHints(c: CampaignState, offer: MissionOffer, shortages: readonly ResourceShortage[] = resourceShortages(c)): MissionResourceHint[] {
  const out: MissionResourceHint[] = [];
  for (const [key, amount] of Object.entries(missionGains(offer))) {
    const s = shortages.find((x) => matches(key, x.key));
    out.push({ key, name: itemName(key), amount, short: !!s, unlocks: !!s && amount >= s.shortBy, story: !!s?.story });
  }
  return out.sort((a, b) => Number(b.short) - Number(a.short) || b.amount - a.amount);
}
