// 상황 카드 그림의 구도와 빛 (결정 75 보완): 카드마다 무엇을 가운데 크게 둘지, 몇 배 가까이 볼지, 어느 시간대 빛으로 칠할지.
// 그림에만 쓰고 실제 런 화면·전투 규칙은 그대로다. 장소(맵)는 설정의 ground.place 로 런과 함께 바뀐다 (scenarios.ts).
import type { AirState } from '../../air/state';
import type { RunState } from '../../simulation/state';
import type { MissionKind } from '../../squad/contract';

/** 그림 가운데에 둘 것 */
export type CardFocus = 'squad' | 'downed' | 'boss' | 'elite' | 'dropship' | 'objective' | 'breach' | 'enemies' | 'rival' | 'wreck' | `kind:${string}`;
/** 그림 빛 (시간대·장소 분위기) */
export type CardTime = 'day' | 'dusk' | 'night' | 'dawn' | 'interior' | 'alarm' | 'sky' | 'storm';

export interface CardLook {
  focus: CardFocus;
  /** 평소 화면보다 몇 배 가까이 (2~3) */
  zoom: number;
  time: CardTime;
  /** 그리기 전에 진행할 시간(초). 연막·처치가 대상을 가리기 전에 그리려면 짧게 */
  settle: number;
  /** 대상이 분대 곁에 나타날 때까지 더 진행할 수 있는 시간(초). 0 이면 기다리지 않는다 (응답회 도착 등) */
  wait: number;
  /** 그림 전용: 이 시각(초)으로 건너뛰고 진행한다 (늦게 나오는 지휘체·포획 대상을 담을 때). 없으면 0 초부터 */
  startSec?: number;
}

const DEFAULT_LOOK: CardLook = { focus: 'squad', zoom: 2.4, time: 'day', settle: 0.6, wait: 0 };

/** 처음부터 시작하는 카드는 분대를 내려 준 수송기가 떠난 뒤에 그린다 (tactical/dropshipView.ts INTRO_TIME 3.4초) */
export const PREVIEW_INTRO_SEC = 3.5;

/** 카드별 구도. 없는 카드(직접 설정)는 분대를 가운데 둔 낮 그림 */
const LOOKS: Record<string, Partial<CardLook>> = {
  'shift-sweep': { focus: 'squad', zoom: 1.6, time: 'dusk', settle: 0.9 },
  'shift-sweep-fire': { focus: 'squad', zoom: 1.6, time: 'night', settle: 0.9 },
  'shift-gadgets': { focus: 'squad', zoom: 1.8, time: 'dawn', settle: 0.05 },
  'shift-gear': { focus: 'squad', zoom: 1.8, time: 'dusk', settle: 0.05 },
  'gear-shield': { focus: 'squad', zoom: 1.9, time: 'dusk', settle: 0.4 },
  'gear-brood': { focus: 'squad', zoom: 1.9, time: 'night', settle: 0.05 },
  surrounded: { focus: 'squad', zoom: 2, time: 'night', settle: 0.05 },
  'mech-front': { focus: 'squad', zoom: 2.4, time: 'dusk' }, // 기갑병 시험 (기갑 세션 희망)
  'bystander-street': { focus: 'squad', zoom: 1.8, time: 'dusk' }, // 일반인이 있는 거리 (결정 85)
  'boss-final': { focus: 'boss', zoom: 2, time: 'night', settle: 0.1 },
  'extraction-edge': { focus: 'dropship', zoom: 1.7, time: 'dusk' },
  'extraction-cover': { focus: 'squad', zoom: 1.6, time: 'dusk', settle: 0.05 }, // 적 떼 속 탈출 (결정 99)
  'downed-rescue': { focus: 'downed', zoom: 3, time: 'day' },
  'low-ammo': { focus: 'squad', zoom: 2.8, time: 'dawn' },
  'packs-armor': { focus: 'kind:packLeader', zoom: 2.2, time: 'day' },
  'commander-linker': { focus: 'kind:commander', zoom: 2.2, time: 'storm' },
  'rival-cell': { focus: 'rival', zoom: 2.4, time: 'dusk', wait: 30 },
  'rival-mixed': { focus: 'rival', zoom: 2.2, time: 'night', wait: 30 },
  'rival-beacons': { focus: 'kind:rival_beacon', zoom: 2.4, time: 'storm' },
  'covert-extract': { focus: 'objective', zoom: 2.4, time: 'night' },
  'covert-defend': { focus: 'objective', zoom: 2.6, time: 'dusk' },
  'covert-base': { focus: 'rival', zoom: 2.2, time: 'interior', wait: 20 },
  'mission-destroy': { focus: 'objective', zoom: 2.4, time: 'dusk' },
  'mission-defuse': { focus: 'objective', zoom: 2.6, time: 'night' },
  'mission-escort': { focus: 'objective', zoom: 2.6, time: 'day' },
  'mission-rescue': { focus: 'objective', zoom: 2.8, time: 'dawn' },
  'rescue-escort': { focus: 'squad', zoom: 2.4, time: 'dusk', settle: 0.6 },
  'mission-capture': { focus: 'objective', zoom: 2.4, time: 'storm', wait: 15 },
  'mission-recover': { focus: 'objective', zoom: 2.6, time: 'day' },
  'mission-raid': { focus: 'squad', zoom: 1.6, time: 'interior' },
  'wreck-debris': { focus: 'wreck', zoom: 1.6, time: 'dusk' },
  'wreck-crash': { focus: 'wreck', zoom: 1.6, time: 'night' },
  'wreck-landing': { focus: 'wreck', zoom: 1.6, time: 'dawn' },
  indoor: { focus: 'enemies', zoom: 1.8, time: 'interior', wait: 12 },
  'defend-room': { focus: 'objective', zoom: 3, time: 'interior' },
  'defend-base': { focus: 'enemies', zoom: 2.2, time: 'interior', wait: 25 },
  'defend-final': { focus: 'breach', zoom: 1.8, time: 'alarm' },
  'defend-deep': { focus: 'squad', zoom: 1.7, time: 'interior' },
  'air-warship': { focus: 'boss', zoom: 1.7, time: 'sky' },
  'air-warship-final': { focus: 'boss', zoom: 1.9, time: 'dusk' },
  'air-squadron': { focus: 'squad', zoom: 2.2, time: 'storm' },
};

export function cardLook(scenario: string | null): CardLook {
  return { ...DEFAULT_LOOK, ...(scenario ? LOOKS[scenario] : undefined) };
}

/** 캠페인 작전 그림의 구도: 작전 종류마다 목표 물체를 가운데에 (작전실·지구본 브리핑) */
const MISSION_LOOKS: Record<MissionKind, Partial<CardLook>> = {
  recover: { focus: 'objective', zoom: 2.2 },
  rescue: { focus: 'objective', zoom: 2.4 },
  destroy: { focus: 'objective', zoom: 1.8 },
  defuse: { focus: 'objective', zoom: 2 },
  escort: { focus: 'objective', zoom: 2.2 },
  raid: { focus: 'objective', zoom: 1.8 },
  defend: { focus: 'objective', zoom: 2.2 },
  capture: { focus: 'elite', zoom: 2.2, wait: 6 },
  eliminate: { focus: 'boss', zoom: 1.8, wait: 6 },
};

/** 비행체가 떨어진 전장 (19 문서 12절): 선체가 그림에 크게 들어와 추락·잔해·불시착이 한눈에 갈리게 넓게 잡는다 */
const WRECK_ORIGINS: ReadonlySet<string> = new Set(['crash', 'debris', 'grounded']);

/**
 * 작전 그림 구도. time = 현지 시각 빛. target = 늦게 나오는 지휘체·포획 대상의 등장 시각(초)이며,
 * 아직 만나지 못한 대상이면 null 을 넘긴다(모습을 드러내지 않고 분대와 현장만 그린다)
 */
export function missionLook(kind: MissionKind, time: CardTime, target: number | null, origin?: string): CardLook {
  if (origin && WRECK_ORIGINS.has(origin)) return { ...DEFAULT_LOOK, focus: 'wreck', zoom: 1.25, time };
  const base: CardLook = { ...DEFAULT_LOOK, ...MISSION_LOOKS[kind], time };
  if (base.focus !== 'elite' && base.focus !== 'boss') return base;
  if (target === null) return { ...base, focus: 'squad', zoom: 2.2, wait: 0 };
  return { ...base, startSec: Math.max(0, target - 1) };
}

interface Pt {
  x: number;
  y: number;
}

const isPt = (v: unknown): v is Pt & Record<string, unknown> =>
  typeof v === 'object' && v !== null && typeof (v as Pt).x === 'number' && typeof (v as Pt).y === 'number';

/** 끝난 목표 지점은 고르지 않는다 (주운 잔해, 부순 구조물, 끝낸 제어반 등) */
function live(p: Record<string, unknown>): boolean {
  if (p.collected === true || p.done === true || p.alive === false) return false;
  if (typeof p.ticks === 'number' && typeof p.need === 'number' && p.ticks >= p.need) return false;
  if (p.state === 'dead' || p.state === 'boarded') return false;
  return true;
}

/**
 * 목표 상태 안의 지점들 (구조물·장치·시민·잔해·제어반·차량…). 목표 종류마다 필드 이름이 달라 모양으로 찾는다.
 * 목표 그림은 분대 화면 안의 것만 그리므로(fieldObjectiveView 등) 분대 곁의 것만 고른다
 */
function objectivePoints(state: RunState, only?: string): Pt[] {
  const out: Pt[] = [];
  const o = state.objective as unknown as Record<string, unknown>;
  const p = state.player;
  const { viewWidth, viewHeight } = state.balance.world;
  // 분대 화면 밖이면 그리지 않는 목표 그림 (fieldObjectiveView: 호송·확산 저지·돌입)
  const culled = o.kind === 'escort' || o.kind === 'defuse' || o.kind === 'raid';
  const near = (q: Pt): boolean => !culled || (Math.abs(q.x - p.x) < viewWidth / 2 + 120 && Math.abs(q.y - p.y) < viewHeight / 2 + 120);
  const all: Pt[] = [];
  for (const [k, v] of Object.entries(o)) {
    if (k === 'def' || k === 'trail' || (only && k !== only)) continue;
    if (isPt(v) && live(v)) all.push(v);
    else if (Array.isArray(v)) for (const q of v) if (isPt(q) && live(q)) all.push(q);
  }
  // 곁에 없으면 먼 것도 고른다: 그릴 때 화면 기준을 그림 가운데로 옮기므로 그려진다 (app previewState)
  const nearOnes = all.filter(near);
  out.push(...(nearOnes.length > 0 ? nearOnes : all));
  // 분대 발밑의 지점(탈출 지점·출발점)은 분대 그림과 같으므로 그 너머의 것을 고른다. 기지 방어전의 장치·호송 차량은 곁에 있는 것이 대상이다
  if (o.kind === 'defend' || o.kind === 'escort') return out;
  const away = out.filter((q) => (q.x - p.x) ** 2 + (q.y - p.y) ** 2 > 140 ** 2);
  return away.length > 0 ? away : out;
}

function nearest(from: Pt, pts: readonly Pt[]): Pt | null {
  let best: Pt | null = null;
  let bd = Infinity;
  for (const p of pts) {
    const d = (p.x - from.x) ** 2 + (p.y - from.y) ** 2;
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}

/** 분대 곁에서 적이 가장 많이 몰린 곳 (가까운 적 무게 중심) */
function enemyCluster(state: RunState): Pt | null {
  const p = state.player;
  const near = state.enemies.filter((e) => e.alive && !e.fixed && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < 700 ** 2);
  if (near.length === 0) return null;
  let x = 0;
  let y = 0;
  for (const e of near) {
    x += e.x;
    y += e.y;
  }
  return { x: x / near.length, y: y / near.length };
}

/** 잔해 지대에서 분대 곁(480 안)의 선체 토막들 가운데 (넓이 무게 중심). 없으면 null */
function biggestChunk(state: RunState): Pt | null {
  const p = state.player;
  const r = 480;
  let [x, y, sum] = [0, 0, 0];
  for (const s of state.cover?.scene.obstacles(p.x - r, p.y - r, p.x + r, p.y + r) ?? []) {
    if (s.kind !== 'hull' || Math.hypot(s.x - p.x, s.y - p.y) > r) continue;
    const m = (s.w * s.h) ** 2; // 작은 판에 끌려가지 않게 큰 토막을 더 무겁게
    x += s.x * m;
    y += s.y * m;
    sum += m;
  }
  return sum > 0 ? { x: x / sum, y: y / sum } : null;
}

/** 대상이 분대 화면 안에 있는가 (기다림을 끝낼지 볼 때) */
export function focusReady(state: RunState, focus: CardFocus): boolean {
  if (focus === 'squad') return true;
  const t = focusPoint(state, focus);
  if (!t) return false;
  const { viewWidth, viewHeight } = state.balance.world;
  return Math.abs(t.x - state.player.x) < viewWidth / 2 && Math.abs(t.y - state.player.y) < viewHeight / 2;
}

/** 그림에서 크게 볼 대상의 위치. 없으면 null (분대) */
export function focusPoint(state: RunState, focus: CardFocus): Pt | null {
  const p = state.player;
  switch (focus) {
    case 'squad':
      return null;
    case 'downed':
      return state.squad.find((m) => m.state === 'downed') ?? null;
    case 'boss':
      return state.boss?.alive ? state.boss : null;
    case 'elite':
      return nearest(p, state.enemies.filter((e) => e.alive && e.elite && !e.rival)) ?? null;
    case 'dropship':
      return state.dropship ?? null;
    case 'objective':
      return nearest(p, objectivePoints(state)) ?? enemyCluster(state);
    case 'breach': {
      // 기지 방어전: 뚫리는 중이거나 뚫린 벽 (없으면 장치)
      const open = objectivePoints(state, 'breaches').filter((b) => (b as unknown as { state?: string }).state !== 'closed');
      return nearest(p, open) ?? nearest(p, objectivePoints(state)) ?? enemyCluster(state);
    }
    case 'wreck': {
      // 불시착은 출입구 너머, 추락 현장은 선체, 잔해 지대는 곁의 큰 토막 쪽으로 치우쳐 분대와 함께 담는다
      const h = state.objective.kind === 'raid' ? state.objective.hatch : null;
      if (h) return { x: h.x + 60, y: h.y };
      const w = state.wreck;
      if (!w) return null;
      if (w.a === 0) return biggestChunk(state);
      const k = Math.min(1, 460 / Math.max(1, Math.hypot(w.x - p.x, w.y - p.y)));
      return { x: p.x + (w.x - p.x) * k, y: p.y + (w.y - p.y) * k };
    }
    case 'enemies':
      return enemyCluster(state);
    case 'rival':
      return nearest(p, state.enemies.filter((e) => e.alive && e.rival)) ?? enemyCluster(state);
    default: {
      const kind = focus.slice('kind:'.length);
      // 종류(kind), 역할(role: 유인 신호기 등) 또는 무리장(packLeader: 무리 id 가 자기 id)
      const match = (e: RunState['enemies'][number]): boolean => e.kind === kind || e.role === kind || (kind === 'packLeader' && e.pack?.leaderId === e.id);
      return nearest(p, state.enemies.filter((e) => e.alive && match(e))) ?? enemyCluster(state);
    }
  }
}

/**
 * 카메라: 대상과 분대를 함께 담되 대상을 가운데 쪽에 둔다. 둘이 멀면 대상만 본다.
 * viewW×viewH 는 평소 화면의 월드 크기. 배율은 look.zoom 을 넘지 않고, 둘을 담느라 1.6 아래로 내려가지 않는다
 */
export function frameOn(anchor: Pt, target: Pt | null, look: CardLook, viewW: number, viewH: number): { x: number; y: number; zoom: number } {
  if (!target) return { x: anchor.x, y: anchor.y, zoom: look.zoom };
  const dx = Math.abs(target.x - anchor.x);
  const dy = Math.abs(target.y - anchor.y);
  // 대상 0.65 : 분대 0.35 로 가운데를 잡으면 둘이 화면 안에 들어오는 배율
  const fit = Math.min((viewW * 0.42) / Math.max(1, dx * 0.65), (viewH * 0.42) / Math.max(1, dy * 0.65));
  if (fit < 1.6) return { x: target.x, y: target.y, zoom: look.zoom };
  return { x: target.x * 0.65 + anchor.x * 0.35, y: target.y * 0.65 + anchor.y * 0.35, zoom: Math.min(look.zoom, fit) };
}

/** 공중 그림 대상: 모선(있으면) 또는 편대 */
export function airFocus(state: AirState, look: CardLook): Pt | null {
  if (look.focus === 'boss' && state.boss?.alive) return state.boss;
  return null;
}

/** 시간대 빛: 그린 그림 위에 색 보정과 빛을 얹는다 (그림 전용) */
const GRADE: Record<CardTime, { filter: string; wash?: string; mode?: GlobalCompositeOperation; glow?: string }> = {
  day: { filter: 'brightness(1.32) saturate(1.15) contrast(1.05)', wash: 'rgba(255, 244, 214, 0.10)', mode: 'soft-light' },
  dawn: { filter: 'brightness(1.18) saturate(1.05)', wash: 'rgba(255, 170, 190, 0.22)', mode: 'soft-light', glow: 'rgba(255, 214, 170, 0.16)' },
  dusk: { filter: 'brightness(1.1) saturate(1.25) sepia(0.25)', wash: 'rgba(255, 120, 40, 0.26)', mode: 'soft-light', glow: 'rgba(255, 170, 90, 0.18)' },
  night: { filter: 'brightness(1.05) saturate(0.8) hue-rotate(12deg)', wash: 'rgba(40, 70, 160, 0.30)', mode: 'soft-light', glow: 'rgba(150, 190, 255, 0.24)' },
  storm: { filter: 'brightness(1.12) saturate(0.6) contrast(1.15)', wash: 'rgba(90, 200, 170, 0.18)', mode: 'overlay', glow: 'rgba(170, 255, 220, 0.10)' },
  interior: { filter: 'brightness(1.15) saturate(0.9) contrast(1.08)', wash: 'rgba(120, 220, 255, 0.14)', mode: 'soft-light', glow: 'rgba(200, 245, 255, 0.12)' },
  alarm: { filter: 'brightness(1.05) saturate(1.1) contrast(1.1)', wash: 'rgba(255, 40, 40, 0.24)', mode: 'overlay', glow: 'rgba(255, 90, 80, 0.14)' },
  sky: { filter: 'brightness(1.12) saturate(1.2)', wash: 'rgba(140, 200, 255, 0.12)', mode: 'soft-light' },
};

/**
 * src 의 가운데(배율이 걸린 화면)를 w×h 로 떠 와 시간대 빛을 얹는다.
 * 그리는 쪽에서 이미 가까이 댔으므로 여기서는 비율만 맞춰 자른다
 */
export function gradeCard(src: HTMLCanvasElement, w: number, h: number, time: CardTime): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const ctx = out.getContext('2d');
  if (!ctx) return out;
  const g = GRADE[time];
  const scale = Math.min(src.width / w, src.height / h);
  const sw = w * scale;
  const sh = h * scale;
  ctx.imageSmoothingEnabled = true;
  ctx.filter = g.filter;
  ctx.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, w, h);
  ctx.filter = 'none';
  if (g.wash) {
    ctx.globalCompositeOperation = g.mode ?? 'source-over';
    ctx.fillStyle = g.wash;
    ctx.fillRect(0, 0, w, h);
  }
  if (g.glow) {
    // 가운데(대상)를 비추는 빛: 둘레는 어둡게 두고 가운데만 살린다
    ctx.globalCompositeOperation = 'lighter';
    const r = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, h * 0.55);
    r.addColorStop(0, g.glow);
    r.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = r;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.globalCompositeOperation = 'source-over';
  return out;
}
