// 격납고 화면의 표시 모델 (결정 89): 캠페인 → 칸 넷, 기체 겉모습, 부품 칸과 목록, 성능 비교. 순수 함수이고 DOM 을 쓰지 않는다.
import { AIR_MISSILES, AIR_MODULES, AIR_WEAPONS, HULLS, resolveLoadout } from '../../content/aircraft';
import { MATERIAL_NAMES } from '../../content/content';
import { INTERCEPTOR_HANGAR_MAX, INTERCEPTOR_ORDERS } from '../../content/ufos';
import {
  interceptorOrderBlock,
  interceptorOrderCost,
  interceptorStats,
  launchBlocker,
  META_ERROR_TEXT,
  missileOptions,
  moduleOptions,
  pilotOf,
  weaponOptions,
  wingPlan,
  wingSlots,
  type CampaignState,
  type InterceptorStats,
} from '../../meta';
import type { InterceptorRecord, PilotRecord } from '../../squad/contract';
import type { CraftPictureLook } from './craftView';
import type { HangarBayView } from './hangarArt';

/** 격납고 한 칸 */
export type HangarBay =
  | { kind: 'craft'; index: number; craft: InterceptorRecord; pilot: PilotRecord | null; blocker: string | null; view: HangarBayView }
  | { kind: 'order'; index: number; orderId: number; name: string; daysLeft: number; view: HangarBayView }
  | { kind: 'empty'; index: number; view: HangarBayView };

/** 내구 비율 → 그림 손상 단계 (공중전 화면과 같은 경계) */
export function damageLevel(i: Pick<InterceptorRecord, 'hull' | 'hullMax'>): number {
  const f = i.hullMax > 0 ? i.hull / i.hullMax : 1;
  return f <= 0.3 ? 2 : f <= 0.65 ? 1 : 0;
}

/** 바꿔 볼 장비 (없는 항목은 지금 것) */
export interface CraftDraft {
  weapon?: string;
  missile?: string | null;
  modules?: readonly string[];
}

/** 기체 기록 → 그림 겉모습 */
export function craftLook(i: InterceptorRecord, draft: CraftDraft = {}): CraftPictureLook {
  const cur = resolveLoadout(i);
  return {
    hullType: i.hullType,
    weapon: draft.weapon ?? cur.weaponPart,
    missile: draft.missile === undefined ? cur.missilePart : draft.missile,
    missileReady: i.status !== 'rearming' || draft.missile !== undefined,
    modules: draft.modules ?? i.moduleParts,
    slot: 0,
    damage: i.status === 'repairing' ? damageLevel(i) : 0,
  };
}

/** 칸 목록: 기체 → 만드는 기체 → 빈칸. 언제나 최대 기체 수만큼 */
export function hangarBays(c: CampaignState): HangarBay[] {
  const out: HangarBay[] = c.interceptors.map((craft, index) => ({
    kind: 'craft',
    index,
    craft,
    pilot: pilotOf(c, craft.id),
    blocker: launchBlocker(c, craft),
    view: { state: craft.status, look: craftLook(craft) },
  }));
  for (const o of c.interceptorOrders ?? []) {
    out.push({
      kind: 'order',
      index: out.length,
      orderId: o.id,
      name: HULLS[o.hullType]?.name ?? o.hullType,
      daysLeft: o.daysLeft,
      view: { state: 'order', look: { hullType: o.hullType, weapon: 'air-cannon', missile: null }, progress: o.days > 0 ? 1 - o.daysLeft / o.days : 0 },
    });
  }
  while (out.length < INTERCEPTOR_HANGAR_MAX) out.push({ kind: 'empty', index: out.length, view: { state: 'empty' } });
  return out;
}

/** 칸 상태 글 (그림과 함께 언제나 글로도 알린다) */
export function bayStatus(b: HangarBay): { text: string; tone: 'safe' | 'risk' | 'caution' | 'ally' | 'none' } {
  if (b.kind === 'order') return { text: `제작 중 · ${b.daysLeft}일 뒤 도착`, tone: 'ally' };
  if (b.kind === 'empty') return { text: '빈칸', tone: 'none' };
  if (b.blocker === null) return { text: '출격 가능', tone: 'safe' };
  if (b.craft.status === 'rearming') return { text: `재무장 ${Math.max(1, b.craft.repairDays)}일`, tone: 'caution' };
  return { text: b.blocker, tone: b.craft.status === 'repairing' ? 'risk' : 'caution' };
}

/** "요격기 2 / 4기 · 출격 가능 1기 · 파일럿 2명" */
export function hangarSummary(c: CampaignState): string {
  const ready = c.interceptors.filter((i) => launchBlocker(c, i) === null).length;
  return `요격기 ${c.interceptors.length} / ${INTERCEPTOR_HANGAR_MAX}기 · 출격 가능 ${ready}기 · 파일럿 ${c.pilots.length}명`;
}

// ─── 편대 자리 (19 문서 8절) ───

export interface WingSeatView {
  /** 1 = 편대장 */
  no: number;
  open: boolean;
  /** 잠긴 자리를 여는 조건 */
  needText: string;
  craft: { id: string; name: string; look: CraftPictureLook; callsign: string | null; ready: boolean; status: string } | null;
}

/** 캠페인 → 편대 자리 셋. ids 를 주면 그 기체들을 앉힌다 (요격 창), 없으면 격납고에서 짜 둔 편대 */
export function wingSeatViews(c: CampaignState, ids?: readonly string[]): WingSeatView[] {
  const wing = ids ?? wingPlan(c).map((i) => i.id);
  return wingSlots(c).map((s): WingSeatView => {
    const craft = s.open ? c.interceptors.find((i) => i.id === wing[s.no - 1]) : undefined;
    if (!craft) return { no: s.no, open: s.open, needText: s.needText, craft: null };
    const block = launchBlocker(c, craft);
    return {
      no: s.no,
      open: true,
      needText: '',
      craft: { id: craft.id, name: craft.name, look: craftLook(craft), callsign: pilotOf(c, craft.id)?.callsign ?? null, ready: block === null, status: block ?? '출격 가능' },
    };
  });
}

export function seatRole(no: number): string {
  return no === 1 ? '편대장 · 직접 조종' : `동료 ${no - 1}`;
}

// ─── 부품 칸 ───

/** 기체 위의 칸. 모듈 칸 수는 기체 등급마다 다르다 */
export type CraftSlotId = 'weapon' | 'missile' | 'module0' | 'module1' | 'pilot';

export function craftSlots(i: Pick<InterceptorRecord, 'hullType'>): CraftSlotId[] {
  const n = HULLS[i.hullType]?.moduleSlots ?? 1;
  return ['weapon', 'missile', ...(['module0', 'module1'] as const).slice(0, n), 'pilot'];
}

export function slotName(slot: CraftSlotId, hullType: string): string {
  if (slot === 'weapon') return '주무장';
  if (slot === 'missile') return '미사일';
  if (slot === 'pilot') return '조종사';
  return (HULLS[hullType]?.moduleSlots ?? 1) > 1 ? `모듈 ${slot === 'module0' ? 1 : 2}` : '모듈';
}

export function moduleIndex(slot: CraftSlotId): number {
  return slot === 'module1' ? 1 : slot === 'module0' ? 0 : -1;
}

export interface PartChoice {
  /** 부품 ID. 비움은 '' */
  id: string;
  name: string;
  desc: string;
  equipped: boolean;
  /** 고를 수 없는 이유 */
  block: string | null;
  /** 바꿔 본 장비 */
  draft: CraftDraft;
}

/** 지금 달린 부품 ID (비움은 '') */
export function equippedPart(i: InterceptorRecord, slot: CraftSlotId): string {
  if (slot === 'weapon') return resolveLoadout(i).weaponPart;
  if (slot === 'missile') return resolveLoadout(i).missilePart ?? '';
  return i.moduleParts[moduleIndex(slot)] ?? '';
}

export function partName(id: string): string {
  return (AIR_WEAPONS[id] ?? AIR_MISSILES[id] ?? AIR_MODULES[id])?.name ?? '비움';
}

/** 모듈 칸 하나를 바꾼 새 목록 (빈칸은 앞으로 당긴다) */
export function withModule(cur: readonly string[], at: number, id: string): string[] {
  const next = [cur[0] ?? '', cur[1] ?? ''];
  next[at] = id;
  return next.filter((x) => x);
}

/** 칸에서 고를 수 있는 부품 (비움 포함). 못 쓰는 것도 이유와 함께 보인다 */
export function partChoices(c: CampaignState, i: InterceptorRecord, slot: CraftSlotId): PartChoice[] {
  const cur = equippedPart(i, slot);
  if (slot === 'pilot') return [];
  if (slot === 'weapon') return weaponOptions(c, i).map((o) => ({ id: o.id, name: o.name, desc: o.desc, equipped: o.id === cur, block: o.reason, draft: { weapon: o.id } }));
  if (slot === 'missile') {
    return [
      ...missileOptions(c).map((o) => ({ id: o.id, name: o.name, desc: `${o.desc} 모선을 이것으로 끝내면 공중에서 부서져 잔해 지대가 남는다 (첫 격추는 늘 추락한다).`, equipped: o.id === cur, block: o.reason, draft: { missile: o.id } })),
      { id: '', name: '비움', desc: '이 기체는 미사일을 쏘지 않는다. 편대가 모두 비우면 모선이 형체를 지킨 채 추락한다.', equipped: cur === '', block: null, draft: { missile: null } },
    ];
  }
  const at = moduleIndex(slot);
  return [
    ...moduleOptions(c).map((o) => {
      const other = i.moduleParts.some((m, k) => m === o.id && k !== at);
      return { id: o.id, name: o.name, desc: o.desc, equipped: o.id === cur, block: o.reason ?? (other ? '다른 칸에 달려 있다' : null), draft: { modules: withModule(i.moduleParts, at, o.id) } };
    }),
    { id: '', name: '비움', desc: '모듈을 달지 않는다.', equipped: cur === '', block: null, draft: { modules: withModule(i.moduleParts, at, '') } },
  ];
}

// ─── 성능 비교 ───

/** [항목, 이름, 단위, 클수록 좋은가] */
const STAT_ROWS: readonly (readonly [keyof InterceptorStats, string, string, boolean])[] = [
  ['bossDps', '모선 화력', '/초', true],
  ['range', '주무장 사거리', '', true],
  ['hullMax', '내구', '', true],
  ['armorPct', '피해 감소', '%', true],
  ['speed', '속도', '', true],
  ['agility', '기동', '', true],
  ['rollCooldown', '회피 재사용', '초', false],
];

export interface StatRow {
  key: keyof InterceptorStats;
  label: string;
  from: string;
  /** 바뀌면 새 값, 아니면 null */
  to: string | null;
  tone: 'up' | 'down' | null;
}

/** 지금 → 바꾼 뒤 성능 줄 */
export function statRows(i: InterceptorRecord, pilot: PilotRecord | null, draft: CraftDraft | null, nextPilot: PilotRecord | null = pilot): StatRow[] {
  const cur = resolveLoadout(i);
  const a = interceptorStats(i, pilot);
  const b = draft || nextPilot !== pilot ? interceptorStats(i, nextPilot, draft?.weapon ?? cur.weaponPart, draft?.modules ?? i.moduleParts, draft?.missile === undefined ? cur.missilePart : draft.missile) : a;
  return STAT_ROWS.map(([key, label, unit, higher]) => ({
    key,
    label,
    from: `${a[key]}${unit}`,
    to: a[key] === b[key] ? null : `${b[key]}${unit}`,
    tone: a[key] === b[key] ? null : b[key] > a[key] === higher ? 'up' : 'down',
  }));
}

/** 바뀐 수치만 한 줄로: "모선 화력 120/초 → 150/초 ▲" */
export function changeLine(rows: readonly StatRow[]): string {
  return rows
    .filter((r) => r.to !== null)
    .map((r) => `${r.label} ${r.from} → ${r.to} ${r.tone === 'up' ? '▲' : '▼'}`)
    .join(' · ');
}

// ─── 새 기체 주문 ───

export interface OrderChoice {
  hullType: string;
  name: string;
  cost: string;
  days: number;
  block: string | null;
}

/** 주문할 수 있는 기체. 연구하지 않은 기체는 숨긴다 */
export function orderChoices(c: CampaignState): OrderChoice[] {
  return Object.values(INTERCEPTOR_ORDERS).flatMap((def) => {
    const block = interceptorOrderBlock(c, def.hullType);
    if (block === 'unknown_part') return [];
    const cost = Object.entries(interceptorOrderCost(c, def))
      .map(([k, n]) => `${MATERIAL_NAMES[k as keyof typeof MATERIAL_NAMES] ?? k} ${n}`)
      .join(' · ');
    return [{ hullType: def.hullType, name: HULLS[def.hullType].name, cost, days: def.days, block: block === 'not_enough_engineers' ? `기술자 ${def.minEngineers}명 필요` : block ? META_ERROR_TEXT[block] : null }];
  });
}
