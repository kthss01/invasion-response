// 분대 사격 연출 (결정 44, 분대 설계 12.8·12.9) — 표시 전용, 판정·결정성과 무관.
// - 기관총 예광탄: 시뮬레이션이 tracerEvery 번째 탄마다 soldierFired.tracer 를 붙인다. 그 발사로 생긴 탄(같은 대원이
//   마지막으로 쏜 탄)을 찾아 날아가는 동안 단계 색의 밝은 꼬리 선을 그리고, 탄이 맞아 사라지면 그 자리에서 짧게 사라진다.
//   밀집한 적에게 쏘면 탄이 같은 프레임에 맞아 없어질 수 있어, 그때는 발사 방향으로 짧은 섬광 선만 그린다.
// - 저격 치명타: critHit 이벤트 자리에 "치명!" 글자(튀어 오르며 커졌다 사라짐)와 작은 별 섬광. 소리는 audio(crit_hit).
// 시간은 시뮬레이션 시간(state.time)을 써서 일시정지 중에는 멈춘다. 새 런(시간이 되감기면)에서 기록을 비운다.
import { TIER_FX } from '../content/visuals';
import type { GameEvent, Projectile, RunState } from '../simulation/state';
import type { WeaponTier } from '../squad/contract';
import { noteSoldierActs } from './soldier/soldierActs';

/** 예광탄 꼬리 최대 길이 (wu) */
export const TRACER_LEN = 46;
/** 탄이 사라진 뒤 꼬리가 지는 시간 (초) */
export const TRACER_FADE = 0.1;
/** 탄을 못 찾았을 때 섬광 선 길이 (wu) */
const FLASH_LEN = 60;
/** "치명!" 표시 시간 (초) */
export const CRIT_LIFE = 0.9;
const MAX_CRITS = 12;
const MAX_TRACERS = 48;

interface TracerFx {
  owner: number;
  /** 발사 지점 */
  x0: number;
  y0: number;
  dirX: number;
  dirY: number;
  /** 연결된 탄 (첫 그리기에서 찾는다. 못 찾으면 null) */
  pr: Projectile | null;
  linked: boolean;
  tier: WeaponTier;
  /** 꼬리 머리 (탄 위치, 탄이 사라지면 마지막 위치) */
  hx: number;
  hy: number;
  /** 시뮬레이션 시각 (-1 = 아직 모름) */
  t0: number;
  /** 탄이 사라진 시각 (-1 = 날아가는 중) */
  goneAt: number;
}

interface CritPopup {
  x: number;
  y: number;
  /** 시뮬레이션 시각 (-1 = 아직 모름: 다음 그리기에서 채운다) */
  t0: number;
  damage: number;
}

const tracers: TracerFx[] = [];
const crits: CritPopup[] = [];
let lastTime = -1;

/** 검증용 집계 */
export const squadFireFxStats = { tracers: 0, tracersLinked: 0, crits: 0 };

if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  (globalThis as unknown as { __slFireFx: unknown }).__slFireFx = { stats: squadFireFxStats, crits, tracers };
}

/** 렌더러가 이벤트를 받을 때 부른다 (탄 연결은 그리기 때) */
export function noteSquadFireEvents(events: readonly GameEvent[]): void {
  noteSoldierActs(events); // 대원 투척·치료·피격·탑승 동작 (결정 57, 렌더러 연결 줄을 늘리지 않으려고 여기서 함께 받는다)
  for (const ev of events) {
    if (ev.type === 'soldierFired' && ev.tracer) {
      if (tracers.length >= MAX_TRACERS) tracers.shift();
      tracers.push({ owner: ev.index, x0: ev.x, y0: ev.y, dirX: ev.dirX, dirY: ev.dirY, pr: null, linked: false, tier: 'conventional', hx: ev.x, hy: ev.y, t0: -1, goneAt: -1 });
      squadFireFxStats.tracers++;
    } else if (ev.type === 'critHit') {
      if (crits.length >= MAX_CRITS) crits.shift();
      crits.push({ x: ev.x, y: ev.y, t0: -1, damage: ev.damage });
      squadFireFxStats.crits++;
    }
  }
}

/** 예광탄 이벤트 → 그 대원이 가장 최근에 쏜 살아 있는 총탄 (이미 다른 예광탄이 잡은 탄은 제외) — 순수 함수 */
export function linkTracer(projectiles: readonly Projectile[], owner: number, taken: (p: Projectile) => boolean): Projectile | null {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    if (p.owner !== owner || !p.alive || p.kind === 'rocket' || p.kind === 'grenade') continue;
    return taken(p) ? null : p;
  }
  return null;
}

/** "치명!" 크기·투명도·떠오름 (age 초) — 순수 함수 */
export function critPop(age: number): { scale: number; alpha: number; rise: number } {
  const k = Math.max(0, Math.min(1, age / CRIT_LIFE));
  const scale = age < 0.12 ? 0.6 + (age / 0.12) * 0.8 : 1.4 - Math.min(0.4, (age - 0.12) * 2);
  const alpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
  return { scale, alpha: Math.max(0, alpha), rise: 10 + k * 22 };
}

function syncTime(state: RunState): void {
  if (state.time < lastTime) {
    // 새 런: 이전 기록 비우기
    tracers.length = 0;
    crits.length = 0;
  }
  lastTime = state.time;
}

function strokeTracer(ctx: CanvasRenderingContext2D, tx: number, ty: number, hx: number, hy: number, tier: WeaponTier, alpha: number): void {
  const fx = TIER_FX[tier] ?? TIER_FX.conventional;
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  const glow = ctx.createLinearGradient(tx, ty, hx, hy);
  glow.addColorStop(0, 'rgba(0, 0, 0, 0)');
  glow.addColorStop(1, fx.glow);
  ctx.strokeStyle = glow;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  const core = ctx.createLinearGradient(tx, ty, hx, hy);
  core.addColorStop(0, 'rgba(255, 255, 255, 0)');
  core.addColorStop(0.6, fx.round);
  core.addColorStop(1, fx.core);
  ctx.strokeStyle = core;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  ctx.lineCap = 'butt';
  ctx.globalAlpha = 1;
}

/** 예광탄 꼬리. 렌더러 월드 층(over)에서 부른다 */
export function drawSquadTracers(ctx: CanvasRenderingContext2D, state: RunState): void {
  syncTime(state);
  const now = state.time;
  for (let i = tracers.length - 1; i >= 0; i--) {
    const t = tracers[i];
    if (t.t0 < 0) {
      t.t0 = now;
      t.pr = linkTracer(state.projectiles, t.owner, (p) => tracers.some((o) => o !== t && o.pr === p));
      t.linked = t.pr !== null;
      if (t.pr) {
        t.tier = t.pr.tier;
        squadFireFxStats.tracersLinked++;
      } else {
        // 탄이 이미 맞아 사라졌다: 발사 방향으로 짧은 섬광 선
        t.hx = t.x0 + t.dirX * FLASH_LEN;
        t.hy = t.y0 + t.dirY * FLASH_LEN;
        t.tier = state.squad[t.owner]?.tier ?? 'conventional';
        t.goneAt = now;
      }
    }
    if (t.pr) {
      if (t.pr.alive) {
        t.hx = t.pr.x;
        t.hy = t.pr.y;
        const sp = Math.hypot(t.pr.vx, t.pr.vy) || 1;
        t.dirX = t.pr.vx / sp;
        t.dirY = t.pr.vy / sp;
      } else {
        t.pr = null;
        t.goneAt = now;
      }
    }
    const alpha = t.goneAt < 0 ? 1 : 1 - (now - t.goneAt) / TRACER_FADE;
    if (alpha <= 0 || now - t.t0 > 3) {
      tracers.splice(i, 1);
      continue;
    }
    const len = Math.min(TRACER_LEN, Math.hypot(t.hx - t.x0, t.hy - t.y0));
    if (len < 2) continue;
    strokeTracer(ctx, t.hx - t.dirX * len, t.hy - t.dirY * len, t.hx, t.hy, t.tier, alpha);
  }
}

const FONT = "'Cascadia Mono', 'D2Coding', Consolas, monospace";

/** "치명!" 글자와 별 섬광. 렌더러 월드 층(over, 글자 위)에서 부른다 */
export function drawCritPopups(ctx: CanvasRenderingContext2D, state: RunState): void {
  syncTime(state);
  const now = state.time;
  for (let i = crits.length - 1; i >= 0; i--) {
    const c = crits[i];
    if (c.t0 < 0) c.t0 = now;
    const age = now - c.t0;
    if (age > CRIT_LIFE) {
      crits.splice(i, 1);
      continue;
    }
    const { scale, alpha, rise } = critPop(age);
    ctx.save();
    ctx.globalAlpha = alpha;
    // 별 섬광 (처음 0.2초): 픽셀 십자 + 대각
    if (age < 0.2) {
      const r = 6 + age * 60;
      ctx.fillStyle = '#fff3b0';
      ctx.fillRect(c.x - r, c.y - 1, r * 2, 2);
      ctx.fillRect(c.x - 1, c.y - r, 2, r * 2);
      ctx.fillStyle = '#ff5d6c';
      for (const [dx, dy] of [
        [1, 1],
        [1, -1],
        [-1, 1],
        [-1, -1],
      ]) {
        ctx.fillRect(c.x + dx * r * 0.55 - 1, c.y + dy * r * 0.55 - 1, 3, 3);
      }
    }
    ctx.translate(c.x, c.y - rise);
    ctx.scale(scale, scale);
    ctx.font = `900 15px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(40, 0, 6, 0.95)';
    ctx.strokeText('치명!', 0, 0);
    ctx.fillStyle = age < 0.1 ? '#ffffff' : '#ffd166';
    ctx.fillText('치명!', 0, 0);
    ctx.font = `bold 10px ${FONT}`;
    ctx.lineWidth = 3;
    ctx.strokeText(String(Math.round(c.damage)), 0, 12);
    ctx.fillStyle = '#ff8a7a';
    ctx.fillText(String(Math.round(c.damage)), 0, 12);
    ctx.restore();
  }
}

/** 렌더러 월드 층 하나로 묶은 그리기 (예광탄 → "치명!") */
export function drawSquadFireFx(ctx: CanvasRenderingContext2D, state: RunState): void {
  drawSquadTracers(ctx, state);
  drawCritPopups(ctx, state);
}
