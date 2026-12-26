// 무기별 타격감: 총기 계열(소총·산탄총·기관총·저격총) × 단계(재래식·레이저·펄스).
//  - 총구: 재래식 = 화염, 레이저 = 화염 없는 렌즈 광점, 펄스 = 고리와 전기
//  - 궤적: 소총 짧은 줄, 산탄 아주 짧은 줄, 저격 총구부터 이어지는 긴 선, 펄스는 전기로 떨린다
//  - 명중: 재래식 불꽃, 레이저 달아오른 점과 불티, 펄스 전기 줄기. 저격은 관통 방향으로 분출하고 고리를 남긴다
//  - 탄피: 재래식만. 레이저는 열 배출, 펄스는 잔류 전기
// 명중 자리는 지난 프레임에 살아 있던 탄이 사라진 위치로 알아낸다(시뮬레이션은 읽기만 한다).
import { PIXEL, TIER_FX, type WeaponKind } from '../../content/visuals';
import type { Projectile, ProjectileKind, RunState } from '../../simulation/state';
import type { WeaponTier } from '../../squad/contract';
import { linkTracer } from '../squadFireFx';
import { shotStyle, type ShotStyle } from './classFx';
import { snapPx, zigzag, type FxKit } from './kit';
import { fxRand, fxRange } from './rand';
import { fxLimits } from './settings';

const PX = PIXEL.wuPerPx;
const TIERS: readonly WeaponTier[] = ['conventional', 'laser', 'pulse'];
const MAX_IMPACTS_PER_FRAME = 14;
const BEAM_FADE = 0.28;
const MAX_BEAMS = 10;
const MAX_CONES = 8;
const CONE_LIFE = 0.12;
/** 쌍발의 두 줄 사이 (가운데에서 한쪽까지, wu) */
const LANE_GAP = 4;
/** 굵은 줄기(대구경 산탄의 알, 탄막의 예광탄) 길이 배율과 탄막 예광탄 길이 (wu) */
const BUCK_LEN = 2.6;
const SWEEP_LEN = 46;
/**
 * 병과 능력이 바꾼 탄 (19 문서 2.3절): 길이(wu), 바깥 색과 굵기, 심의 색.
 * 철갑탄은 길고 굵은 풀빛, 고폭탄은 짧고 굵은 주황 덩이, 파편은 짧은 보라 가시다
 */
const SPECIAL = {
  ap: { len: 40, glow: 'rgba(200, 212, 106, 0.55)', width: 7, core: '#f6ffd8', coreWidth: 2.5 },
  he: { len: 13, glow: '#ff9a3a', width: 8, core: '#fff3d0', coreWidth: 3.5 },
  shard: { len: 12, glow: 'rgba(199, 155, 255, 0.7)', width: 4, core: '#ffffff', coreWidth: 1.5 },
} as const;
type Special = keyof typeof SPECIAL;
const SPECIALS = Object.keys(SPECIAL) as Special[];

/** 탄이 병과 능력으로 달라 보이는가 (순수 함수) */
export function specialRound(pr: Pick<Projectile, 'act' | 'he'>): Special | null {
  if (pr.he) return 'he';
  return pr.act === 'ap' || pr.act === 'shard' ? pr.act : null;
}

/** 산탄 근거리 충격으로 보는 거리 (wu) */
export const SHOTGUN_CLOSE = 120;

export function fxWeaponOf(kind: ProjectileKind): WeaponKind | null {
  if (kind === 'sniperRifle') return 'sniper';
  return kind === 'rocket' || kind === 'grenade' ? null : kind;
}

/** 탄 뒤로 끌리는 줄 길이 (wu). 저격은 별도의 긴 선으로 그린다 */
export const TRAIL_LEN: Record<WeaponKind, Record<WeaponTier, number>> = {
  rifle: { conventional: 16, laser: 34, pulse: 22 },
  shotgun: { conventional: 7, laser: 14, pulse: 11 },
  mg: { conventional: 12, laser: 24, pulse: 18 },
  sniper: { conventional: 0, laser: 0, pulse: 0 },
};

/** 총구에서 (앞 i, 옆 j) 픽셀 칸에 사각형을 찍는다 */
function plotter(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number) {
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  return (i: number, j: number, s: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.fillRect(snapPx(x + (ca * i - sa * j) * PX - s / 2), snapPx(y + (sa * i + ca * j) * PX - s / 2), s, s);
  };
}

/** 총구 섬광. heat = 기관총 예열 0~1, time = 시뮬레이션 시간 (깜박임 모양) */
export function drawMuzzleFx(ctx: CanvasRenderingContext2D, kind: WeaponKind, tier: WeaponTier, x: number, y: number, angle: number, heat: number, time: number): void {
  const fx = TIER_FX[tier];
  const p = plotter(ctx, x, y, angle);
  const flick = Math.floor(time * 30) % 2;
  if (tier === 'conventional') {
    const fire = '#ff9a3a';
    if (kind === 'shotgun') {
      // 넓게 퍼지는 부채꼴 화염
      for (let i = 1; i <= 5; i++) for (let j = -Math.ceil(i * 0.7); j <= Math.ceil(i * 0.7); j += 2) p(i * 1.3, j + (i % 2 ? 0 : 0.6), i < 3 ? PX * 2 : PX, i < 3 ? fx.muzzle : fire);
      p(0.5, 0, PX * 3, '#ffffff');
      return;
    }
    if (kind === 'sniper') {
      // 긴 창 모양 화염 + 양옆 제퇴기 분출
      for (let i = 0; i <= 9; i++) p(i, 0, i < 5 ? PX * 2 : PX, i < 4 ? '#ffffff' : fx.muzzle);
      for (let j = 1; j <= 5; j++) {
        p(1 - j * 0.35, j * 1.1, PX, j < 3 ? fx.muzzle : fire);
        p(1 - j * 0.35, -j * 1.1, PX, j < 3 ? fx.muzzle : fire);
      }
      return;
    }
    const len = kind === 'mg' ? 2 + Math.round(heat * 4) + flick : 2 + flick;
    for (let i = 0; i <= len; i++) p(i, 0, i < len / 2 ? PX * 2 : PX, i < len / 2 ? fx.core : fx.muzzle);
    const side = kind === 'mg' ? 1 + Math.round(heat * 2) : 1;
    for (let j = 1; j <= side; j++) {
      p(1.2 - j * 0.4, j * 1.2, PX, fire);
      p(1.2 - j * 0.4, -j * 1.2, PX, fire);
    }
    if (heat >= 0.75) p(len + 1.5, flick ? 1 : -1, PX, fire);
    return;
  }
  const big = kind === 'sniper' ? 2 : kind === 'shotgun' ? 1.6 : kind === 'mg' ? 1 + heat * 0.6 : 1;
  if (tier === 'laser') {
    // 화염 없이 렌즈 광점과 가로로 퍼지는 빛
    p(0, 0, PX * (1 + Math.round(big)), fx.core);
    for (let k = 1; k <= Math.round(2 * big); k++) {
      p(0, k * 1.2, PX, fx.round);
      p(0, -k * 1.2, PX, fx.round);
    }
    p(1.6 * big, 0, PX, fx.round);
    return;
  }
  // 펄스: 회전하는 점 고리 + 흰 중심
  const r = 2.2 * big + flick * 0.6;
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + flick * 0.5;
    p(1 + Math.cos(a) * r, Math.sin(a) * r, PX, fx.round);
  }
  p(1, 0, PX * 2, '#ffffff');
}

interface Beam {
  owner: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  dirX: number;
  dirY: number;
  tier: WeaponTier;
  pr: Projectile | null;
  linked: boolean;
  fade: number;
  /** 쌍발의 어느 줄인가 (없으면 한 줄) */
  lane: 0 | 1 | -1;
  /** 정밀 사수의 강화 사격: 더 굵고 희고 오래 남는다 */
  strong: boolean;
}

interface Cone {
  x: number;
  y: number;
  angle: number;
  tier: WeaponTier;
  life: number;
  /** 부채의 반각(rad)과 굵기 배율, 겹 수. 대구경 산탄은 좁고 굵게, 넓은 살포는 넓게 두 겹 */
  half: number;
  thick: number;
  rings: number;
}

export class WeaponFx {
  private readonly shots: Projectile[] = [];
  private readonly hits: number[] = [];
  readonly beams: Beam[] = [];
  readonly cones: Cone[] = [];
  private readonly segs: Record<WeaponTier, number[]> = { conventional: [], laser: [], pulse: [] };
  private readonly fat: Record<WeaponTier, number[]> = { conventional: [], laser: [], pulse: [] };
  private readonly special: Record<Special, number[]> = { ap: [], he: [], shard: [] };
  private readonly styles: (ShotStyle | null)[] = [];
  /** 검증용 집계 */
  readonly stats = { impacts: 0, pierces: 0, casings: 0 };

  constructor(private readonly kit: FxKit) {}

  clear(): void {
    this.shots.length = this.hits.length = this.beams.length = this.cones.length = 0;
  }

  update(dt: number): void {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      if (b.linked && !b.pr && (b.fade -= dt) <= 0) this.beams.splice(i, 1);
    }
    for (let i = this.cones.length - 1; i >= 0; i--) if ((this.cones[i].life -= dt) <= 0) this.cones.splice(i, 1);
  }

  /** style = 쏜 대원의 능력이 바꾸는 모습 (없으면 기본) */
  fired(kind: ProjectileKind, tier: WeaponTier, owner: number, x: number, y: number, dx: number, dy: number, style: ShotStyle | null = null): void {
    const kit = this.kit;
    const w = fxWeaponOf(kind);
    if (kind === 'rocket') {
      // 로켓 후폭풍
      for (let k = 0; k < 3; k++) kit.smoke(x - dx * (14 + k * 9), y - dy * (14 + k * 9), 9 + k * 3, 0.5 + k * 0.1, '#6a6660', 0.4, -dx * 40, -dy * 40);
      kit.burst(x - dx * 14, y - dy * 14, { n: 6, colors: ['#ffe08a', '#ff9a3a'], speed: [60, 150], life: [0.12, 0.25], angle: Math.atan2(-dy, -dx), spread: 0.9, streak: 1 });
      return;
    }
    if (kind === 'grenade') {
      // 총열 유탄: 퉁 하고 나가는 짧은 연기와 흰 불티
      kit.smoke(x + dx * 20, y + dy * 20, 8, 0.4, '#8c877e', 0.35, dx * 36, dy * 36 - 8);
      kit.burst(x + dx * 20, y + dy * 20, { n: 4, colors: ['#ffffff', '#c8d46a'], speed: [70, 160], life: [0.1, 0.2], angle: Math.atan2(dy, dx), spread: 0.8, streak: 1 });
      return;
    }
    if (!w) return;
    const mx = x + dx * 24;
    const my = y + dy * 24;
    if (w === 'sniper') {
      // 쌍발이면 두 줄을 따로 그린다 (두 탄은 거의 같은 자리를 난다)
      for (const lane of style?.twin ? ([1, -1] as const) : ([0] as const)) {
        if (this.beams.length >= MAX_BEAMS) this.beams.shift();
        this.beams.push({ owner, x0: mx, y0: my, x1: mx, y1: my, dirX: dx, dirY: dy, tier, pr: null, linked: false, fade: BEAM_FADE, lane, strong: false });
      }
      kit.smoke(mx, my, 9, 0.45, tier === 'conventional' ? '#9a958c' : TIER_FX[tier].round, 0.28, dx * 30, dy * 30);
    } else if (w === 'shotgun') {
      const shape = style?.buck ? { half: 0.26, thick: 1.8, rings: 1 } : style?.wide ? { half: 0.72, thick: 0.8, rings: 2 } : { half: 0.42, thick: 1, rings: 1 };
      if (this.cones.length < MAX_CONES) this.cones.push({ x: mx, y: my, angle: Math.atan2(dy, dx), tier, life: CONE_LIFE, ...shape });
      if (tier === 'conventional') kit.smoke(mx, my, 10, 0.4, '#8c877e', 0.3, dx * 45, dy * 45);
    }
    this.eject(w, tier, x + dx * 6, y + dy * 6, dx, dy);
  }

  /** 탄피(재래식)·열 배출(레이저)·잔류 전기(펄스) */
  private eject(w: WeaponKind, tier: WeaponTier, x: number, y: number, dx: number, dy: number): void {
    const kit = this.kit;
    const lim = fxLimits();
    if (fxRand() > lim.density) return;
    const v = fxRange(45, 80);
    const px = -dy * v - dx * 14;
    const py = dx * v - dy * 14;
    if (tier === 'conventional') {
      // 탄피가 입자 상한을 다 차지하지 않게 한다
      if (kit.pool.count > lim.particles * 0.6) return;
      this.stats.casings++;
      kit.particle({ x, y, vx: px, vy: py, z: 8, vz: fxRange(70, 110), gravity: 460, life: 2.4, size: w === 'shotgun' || w === 'sniper' ? PX * 1.5 : PX, color: w === 'shotgun' ? '#d8503c' : '#d9a441', layer: 'ground' });
    } else if (tier === 'laser') {
      kit.particle({ x, y, vx: px * 0.35, vy: py * 0.35 - 26, life: 0.35, color: '#ff8a5c', drag: 2 });
    } else if (w !== 'mg' || fxRand() < 0.4) {
      kit.arc(x, y, x + dx * 14 + px * 0.12, y + dy * 14 + py * 0.12, 0.09, TIER_FX.pulse.round);
    }
  }

  private impact(w: WeaponKind, tier: WeaponTier, x: number, y: number, dx: number, dy: number, pierced: boolean, close: boolean, crit: boolean): void {
    const kit = this.kit;
    const fx = TIER_FX[tier];
    this.stats.impacts++;
    const back = Math.atan2(-dy, -dx);
    const heavy = w === 'sniper' ? 2.2 : w === 'shotgun' ? (close ? 1.6 : 0.7) : w === 'mg' ? 1.1 : 1;
    if (tier === 'conventional') {
      kit.flash(x, y, 4 * heavy + 2, 0.05, '#fff6d8');
      kit.burst(x, y, { n: 3 * heavy, colors: ['#ffffff', '#ffd27a', '#ff9a3a'], speed: [70, 190], life: [0.09, 0.2], angle: back, spread: w === 'shotgun' ? 2.6 : 1.7, streak: 1 });
      if (w === 'mg') kit.burst(x, y, { n: 1, colors: ['#8c877e'], speed: [15, 40], life: [0.2, 0.35], size: [PX * 2] });
    } else if (tier === 'laser') {
      // 달아오른 점이 남고 불티가 위로 뜬다
      kit.flash(x, y, 4 * heavy + 1, 0.07, '#ffe0da');
      kit.flash(x, y, 3 * heavy + 2, 0.18, fx.round);
      kit.burst(x, y, { n: 2 * heavy, colors: ['#ff5a4a', '#ffb0a4'], speed: [10, 45], life: [0.25, 0.45], angle: -Math.PI / 2, spread: 1.6, drag: 1 });
    } else {
      kit.flash(x, y, 3 * heavy + 2, 0.06, '#e8f8ff');
      const n = w === 'sniper' ? 3 : fxRand() < 0.65 * fxLimits().density ? 1 : 0;
      for (let k = 0; k < n; k++) {
        const a = fxRand() * Math.PI * 2;
        const d = 10 + 9 * heavy;
        kit.arc(x, y, x + Math.cos(a) * d, y + Math.sin(a) * d, 0.16, k % 2 ? '#ffffff' : fx.round);
      }
      kit.burst(x, y, { n: 1.5 * heavy, colors: [fx.round, '#ffffff'], speed: [30, 110], life: [0.12, 0.25] });
    }
    if (w === 'shotgun' && close) kit.ring(x, y, 20, 0.14, tier === 'laser' ? '255, 120, 100' : tier === 'pulse' ? '127, 208, 255' : '255, 220, 150', 3);
    if (w === 'sniper') {
      // 관통: 뒤로 뚫고 나가는 분출 + 고리
      kit.ring(x, y, pierced ? 22 : 16, 0.2, tier === 'laser' ? '255, 120, 100' : tier === 'pulse' ? '127, 208, 255' : '255, 240, 200', 3);
      kit.burst(x, y, { n: pierced ? 8 : 5, colors: ['#ffffff', fx.round], speed: [160, 340], life: [0.1, 0.22], angle: Math.atan2(dy, dx), spread: 0.5, streak: 3 });
      if (crit) kit.flash(x, y, 17, 0.09, '#fff3b0');
    }
  }

  /** 지난 프레임의 탄과 비교해 명중·관통을 찾고, 저격 선을 탄에 붙인다. 그리기 직전에 부른다 */
  track(state: RunState): void {
    let n = 0;
    for (let i = 0; i < this.shots.length; i++) {
      const pr = this.shots[i];
      const pierced = pr.hitIds.length > this.hits[i];
      // 사거리가 다해 사라진 탄은 명중이 아니다
      if (!pierced && (pr.alive || pr.travelLeft <= 1e-6)) continue;
      const w = fxWeaponOf(pr.kind);
      if (!w) continue;
      if (pierced) this.stats.pierces++;
      if (++n > MAX_IMPACTS_PER_FRAME && w !== 'sniper') continue;
      const sp = Math.hypot(pr.vx, pr.vy) || 1;
      const s = pr.owner >= 0 ? state.squad[pr.owner] : undefined;
      const close = s !== undefined && Math.hypot(pr.x - s.x, pr.y - s.y) < SHOTGUN_CLOSE;
      this.impact(w, pr.tier, pr.x, pr.y, pr.vx / sp, pr.vy / sp, pierced, close, pr.crit === true);
    }
    this.shots.length = this.hits.length = 0;
    for (const pr of state.projectiles) {
      if (!pr.alive) continue;
      this.shots.push(pr);
      this.hits.push(pr.hitIds.length);
    }
    for (const b of this.beams) {
      if (!b.linked) {
        b.linked = true;
        const taken = (p: Projectile): boolean => this.beams.some((o) => o !== b && o.pr === p);
        b.pr = b.lane === 0 ? linkTracer(state.projectiles, b.owner, taken) : linkLane(state.projectiles, b.owner, b.lane, taken);
        b.strong = b.pr?.enhanced === true;
        if (b.strong) b.fade = BEAM_FADE * 1.6;
        if (!b.pr) {
          b.x1 = b.x0 + b.dirX * 130;
          b.y1 = b.y0 + b.dirY * 130;
        }
      }
      if (!b.pr) continue;
      b.x1 = b.pr.x;
      b.y1 = b.pr.y;
      if (!b.pr.alive) b.pr = null;
    }
  }

  /** 탄 궤적: 단계별로 모아 한 번에 긋는다 */
  drawTrails(ctx: CanvasRenderingContext2D, state: RunState): void {
    for (const t of TIERS) this.segs[t].length = this.fat[t].length = 0;
    for (const k of SPECIALS) this.special[k].length = 0;
    // 총 쏘는 모습을 바꾸는 능력 (대구경 산탄, 넓은 살포, 탄막, 집중 사격): 대원마다 한 번만 살핀다
    this.styles.length = 0;
    for (const s of state.squad) this.styles[s.index] = s.abilityStates.length > 0 ? shotStyle(s) : null;
    for (const pr of state.projectiles) {
      const w = fxWeaponOf(pr.kind);
      if (!w || !this.kit.visible(pr.x, pr.y, 0)) continue;
      let len = TRAIL_LEN[w][pr.tier];
      if (len === 0) continue;
      const sp = Math.hypot(pr.vx, pr.vy) || 1;
      const sk = specialRound(pr);
      if (sk) {
        this.special[sk].push(pr.x - (pr.vx / sp) * SPECIAL[sk].len, pr.y - (pr.vy / sp) * SPECIAL[sk].len, pr.x, pr.y);
        continue;
      }
      const st = pr.owner >= 0 ? this.styles[pr.owner] : null;
      let segs = this.segs[pr.tier];
      if (st && w === 'shotgun' && st.buck) {
        len *= BUCK_LEN;
        segs = this.fat[pr.tier];
      } else if (st && (w === 'mg' || w === 'rifle') && st.sweep) {
        len = SWEEP_LEN;
        segs = this.fat[pr.tier];
      }
      segs.push(pr.x - (pr.vx / sp) * len, pr.y - (pr.vy / sp) * len, pr.x, pr.y);
    }
    for (const b of this.beams) {
      const k = b.pr ? 1 : Math.max(0, b.fade / (b.strong ? BEAM_FADE * 1.6 : BEAM_FADE));
      this.drawBeam(ctx, b, k);
    }
    for (const t of TIERS) {
      const s = this.segs[t];
      if (s.length === 0) continue;
      ctx.beginPath();
      for (let i = 0; i < s.length; i += 4) {
        if (t === 'pulse') zigzag(ctx, s[i], s[i + 1], s[i + 2], s[i + 3], 3.5);
        else {
          ctx.moveTo(s[i], s[i + 1]);
          ctx.lineTo(s[i + 2], s[i + 3]);
        }
      }
      ctx.strokeStyle = TIER_FX[t].glow;
      ctx.lineWidth = t === 'laser' ? 6 : 5;
      ctx.stroke();
      ctx.strokeStyle = TIER_FX[t].round;
      ctx.lineWidth = t === 'laser' ? 2.5 : 2;
      ctx.stroke();
    }
    // 굵은 줄기: 대구경 산탄의 알과 탄막의 예광탄. 흰 심을 넣어 보통 탄과 한눈에 갈린다
    for (const t of TIERS) {
      const s = this.fat[t];
      if (s.length === 0) continue;
      ctx.beginPath();
      for (let i = 0; i < s.length; i += 4) {
        ctx.moveTo(s[i], s[i + 1]);
        ctx.lineTo(s[i + 2], s[i + 3]);
      }
      ctx.strokeStyle = TIER_FX[t].glow;
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.strokeStyle = TIER_FX[t].round;
      ctx.lineWidth = 4.5;
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    // 병과 능력의 탄: 철갑탄, 고폭탄, 파편
    for (const k of SPECIALS) {
      const s = this.special[k];
      if (s.length === 0) continue;
      const look = SPECIAL[k];
      ctx.beginPath();
      for (let i = 0; i < s.length; i += 4) {
        ctx.moveTo(s[i], s[i + 1]);
        ctx.lineTo(s[i + 2], s[i + 3]);
      }
      ctx.strokeStyle = 'rgba(5, 8, 12, 0.55)';
      ctx.lineWidth = look.width + 3;
      ctx.stroke();
      ctx.strokeStyle = look.glow;
      ctx.lineWidth = look.width;
      ctx.stroke();
      ctx.strokeStyle = look.core;
      ctx.lineWidth = look.coreWidth;
      ctx.stroke();
    }
    for (const c of this.cones) this.drawCone(ctx, c);
  }

  private drawBeam(ctx: CanvasRenderingContext2D, b: Beam, k: number): void {
    if (k <= 0 || Math.hypot(b.x1 - b.x0, b.y1 - b.y0) < 4) return;
    const fx = TIER_FX[b.tier];
    // 쌍발: 두 줄을 옆으로 비켜 긋는다
    const ox = -b.dirY * b.lane * LANE_GAP;
    const oy = b.dirX * b.lane * LANE_GAP;
    const big = b.strong ? 1.5 : b.lane !== 0 ? 0.8 : 1;
    ctx.beginPath();
    if (b.tier === 'pulse') zigzag(ctx, b.x0 + ox, b.y0 + oy, b.x1 + ox, b.y1 + oy, 6 * (1.2 - k * 0.6));
    else {
      ctx.moveTo(b.x0 + ox, b.y0 + oy);
      ctx.lineTo(b.x1 + ox, b.y1 + oy);
    }
    ctx.globalAlpha = k;
    ctx.strokeStyle = fx.glow;
    ctx.lineWidth = (9 * k + 2) * big;
    ctx.stroke();
    ctx.strokeStyle = fx.round;
    ctx.lineWidth = (4 * k + 0.5) * big;
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = (b.strong ? 3 : 1.5) * k;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** 산탄 근거리 충격: 총구 앞으로 밀려 나가는 부채꼴 파면 */
  private drawCone(ctx: CanvasRenderingContext2D, c: Cone): void {
    const t = 1 - c.life / CONE_LIFE;
    const fx = TIER_FX[c.tier];
    ctx.globalAlpha = 0.7 * (1 - t);
    ctx.strokeStyle = fx.round;
    ctx.lineWidth = (5 * (1 - t) + 1) * c.thick;
    for (let k = 0; k < c.rings; k++) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, (10 + 38 * t) * (c.thick > 1 ? 1.3 : 1) * (1 - k * 0.38), c.angle - c.half, c.angle + c.half);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

/** 쌍발의 한 줄(lane)에 해당하는, 그 대원이 가장 최근에 쏜 살아 있는 탄 (다른 줄이 잡은 탄은 건너뛴다) — 순수 함수 */
export function linkLane(projectiles: readonly Projectile[], owner: number, lane: 1 | -1, taken: (p: Projectile) => boolean): Projectile | null {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    if (p.owner !== owner || !p.alive || p.lane !== lane || taken(p)) continue;
    return p;
  }
  return null;
}
