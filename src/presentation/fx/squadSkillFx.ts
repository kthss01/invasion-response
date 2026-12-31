// 분대 스킬 "본부 지원"의 전장 효과 (19 문서 4절, 결정 108) [잠정]. shift/shiftFx.ts 가 부른다.
// 지원마다 네 박자로 보인다: 무전 한마디 → 바닥 예고 → 본 효과 → 남는 흔적.
// 색 규칙: 우리 편 예고는 분대 표식 색 + 흰색(적의 위험 예고는 빨강). 폭발은 주황·황토·짙은 연기이고 흰 속은 짧고 작다.
// 상태와 이벤트를 읽기만 한다. 그라데이션·filter·shadowBlur 를 쓰지 않고, 글자는 구운 이름표(bake.ts drawLabel),
// 기체·드론·상자는 구운 그림(squadSupportArt.ts)으로 그린다. 스킬별 그림은 squadSupportDraw.ts 에 있다.
import { findSquadSpecialty, SQUAD_SKILL } from '../../content/squadSpecialties';
import type { SupportBlastSource, SupportBomb, SupportCrate } from '../../simulation/squadSkill';
import type { GameEvent, RunState } from '../../simulation/state';
import { visualSettings } from '../visualSettings';
import { drawDisc, drawLabel } from './bake';
import type { Callouts } from './callout';
import type { FxKit } from './kit';
import { clamp01, easeOut, emblemCanvas, noise, PX, snap, squadTone, TAU, toneOf, toneRing, toneStroke, type Ctx, type InView, type Tone } from './squadSupportArt';
import * as draw from './squadSupportDraw';

export { squadTone, toneOf, type Tone };

/**
 * 이름표: 떠 있는 시간(초), 분대 가운데에서 위로 띄우는 높이, 글자 크기 [잠정].
 * 높이: 대원의 말풍선(머리 위 100 안팎까지)보다 위, 화면 위쪽 HUD 보다 아래. 무전 대사는 이름 아래 어두운 띠 위에 쓴다
 */
const BANNER_SEC = 1.95;
const BANNER_UP = 150;
const BANNER_FONT = 18;
const RADIO_FONT = 13;
/** 나가는 순간 분대에서 퍼지는 고리와 무전 전파 */
const CAST_SEC = 0.9;
/** 동시 상한 */
const MAX_BLASTS = 24;
const MAX_TRACERS = 36;
const MAX_SCARS = 44;
const MAX_ROCKETS = 18;
const MAX_POPS = 3;
const TRACER_SEC = 0.11;
const ROCKET_FADE = 0.45;
const RANK_MARK = ['Ⅰ', 'Ⅱ', 'Ⅲ'] as const;

/** 폭발의 모습: 길이(초), 불덩이 크기(반경 대비), 흔적 */
const BLAST_LOOK: Record<SupportBlastSource, { sec: number; fire: number; scar: 'crater' | 'scorch' | null; scarSec: number; shake: number }> = {
  bomb: { sec: 0.6, fire: 0.66, scar: 'scorch', scarSec: 7, shake: 0.1 },
  shell: { sec: 0.75, fire: 0.44, scar: 'crater', scarSec: 9, shake: 0.09 },
  rocket: { sec: 0.45, fire: 0.62, scar: 'scorch', scarSec: 4, shake: 0.05 },
  drone: { sec: 0.4, fire: 0.6, scar: 'scorch', scarSec: 4, shake: 0.04 },
  mine: { sec: 0.5, fire: 0.46, scar: 'crater', scarSec: 5, shake: 0.05 },
  crate: { sec: 0.5, fire: 0, scar: null, scarSec: 0, shake: 0.06 },
};

interface Cast { x: number; y: number; life: number; called: boolean }
interface Banner { text: string; radio: string; emblem: string; life: number }
interface Blast { x: number; y: number; r: number; life: number; max: number; src: SupportBlastSource; seed: number; indoor: boolean }
interface Tracer { x: number; y: number; tx: number; ty: number; life: number; heli: boolean }
interface Scar { x: number; y: number; r: number; life: number; max: number; crater: boolean }
interface Rocket { sx: number; sy: number; tx: number; ty: number; total: number; life: number }
interface Pop { x: number; y: number; life: number }

function age<T extends { life: number }>(list: T[], dt: number): void {
  let w = 0;
  for (const it of list) if ((it.life -= dt) > 0) list[w++] = it;
  list.length = w;
}

/** 글의 대략적인 폭: 한글은 글자 크기만큼, 나머지는 그 절반쯤 */
const textWidth = (text: string, size: number): number => [...text].reduce((w, ch) => w + (ch.charCodeAt(0) > 0x2e7f ? 1 : 0.55), 0) * size;

export class SquadSkillFx {
  private cast: Cast | null = null;
  private banner: Banner | null = null;
  private blasts: Blast[] = [];
  private tracers: Tracer[] = [];
  private scars: Scar[] = [];
  private rockets: Rocket[] = [];
  private pops: Pop[] = [];
  private state: RunState | null = null;
  private tone: Tone = squadTone(null);
  private seed = 0;
  /** 연출 시계와 0.1초 박자 */
  private at = 0;
  private beatAt = -1;
  private beat = false;
  /** 헬기의 기수 방향(부드럽게 돈다)과 앞 프레임의 자리 */
  private heli: { face: number; x: number; y: number } | null = null;
  /** 이미 본 로켓, 상자가 땅에 닿은 때 */
  private seenRockets = new WeakSet<SupportBomb>();
  private landedAt = new WeakMap<SupportCrate, number>();

  constructor(
    private readonly kit: FxKit,
    private readonly callouts: Callouts,
  ) {}

  reset(): void {
    this.cast = this.banner = this.state = this.heli = null;
    this.blasts.length = this.tracers.length = this.scars.length = this.rockets.length = this.pops.length = 0;
  }

  /** 검증용: 지금 떠 있는 연출 수 */
  counts() {
    return { squadCast: this.cast ? 1 : 0, squadBanner: this.banner ? 1 : 0, squadBlasts: this.blasts.length, squadTracers: this.tracers.length, squadScars: this.scars.length, squadRockets: this.rockets.length, squadPops: this.pops.length };
  }

  /** 본부 지원의 이벤트면 true 를 돌려준다 (다른 폭발 그림을 겹쳐 그리지 않게) */
  handle(ev: GameEvent): boolean {
    const kit = this.kit;
    const calm = visualSettings().reduceMotion;
    const indoor = this.state != null && this.state.walls !== null;
    switch (ev.type) {
      case 'squadSkill': {
        const def = findSquadSpecialty(ev.id);
        this.tone = squadTone(this.state);
        this.cast = { x: ev.x, y: ev.y, life: CAST_SEC, called: ev.called };
        // 이름표는 표식·무전 대사와 함께 여기서 그린다 (drawTop). 이름표 줄(callout.ts)에는 넣지 않는다:
        // 글 없는 자리를 맡아 두면 그 줄이 흰 네모 아이콘을 그려 이름과 무전 대사를 가린다
        if (def) this.banner = { text: `${def.skill.name} ${RANK_MARK[ev.rank - 1]}`, radio: `"${def.skill.radio[indoor ? 1 : 0]}"`, emblem: this.state?.launch.squadPlan?.emblem ?? '', life: BANNER_SEC };
        return false;
      }
      case 'squadBlast':
        this.addBlast(ev.x, ev.y, ev.radius, ev.src, indoor, calm);
        return true;
      case 'squadGun': {
        if (this.tracers.length >= MAX_TRACERS) this.tracers.shift();
        const heli = ev.from === 'heli';
        // 헬기는 기수에서, 거치대는 총구에서 나간다
        const a = Math.atan2(ev.ty - ev.y, ev.tx - ev.x);
        const out = heli ? (indoor ? 22 : 56) : 28;
        this.tracers.push({ x: ev.x + Math.cos(a) * out, y: ev.y + Math.sin(a) * out, tx: ev.tx, ty: ev.ty, life: TRACER_SEC, heli });
        if (!calm && kit.visible(ev.tx, ev.ty)) kit.burst(ev.tx, ev.ty, { n: heli ? 2 : 1, colors: [draw.DUST, draw.DUST_DARK, '#f3e6c4'], speed: [50, 150], life: [0.18, 0.36], size: [PX * 2, PX], hop: 110 });
        return true;
      }
      case 'squadSupply':
        if (this.pops.length >= MAX_POPS) this.pops.shift();
        if (ev.first) this.pops.push({ x: ev.x, y: ev.y, life: 1.2 });
        kit.ring(ev.x, ev.y, 46, 0.4, this.tone.rgb, 4);
        return true;
      default:
        return false;
    }
  }

  private addBlast(x: number, y: number, r: number, src: SupportBlastSource, indoor: boolean, calm: boolean): void {
    const kit = this.kit;
    const look = BLAST_LOOK[src];
    if (this.blasts.length >= MAX_BLASTS) this.blasts.shift();
    this.blasts.push({ x, y, r, life: look.sec, max: look.sec, src, seed: this.seed++, indoor });
    if (look.scar) {
      if (this.scars.length >= MAX_SCARS) this.scars.shift();
      this.scars.push({ x, y, r: r * (src === 'mine' ? 0.24 : look.scar === 'crater' ? 0.4 : 0.5), life: look.scarSec, max: look.scarSec, crater: look.scar === 'crater' });
    }
    if (!calm) kit.shake = Math.max(kit.shake, look.shake);
    if (!kit.visible(x, y, r)) return;
    if (src === 'crate') {
      // 상자가 쿵 떨어진다: 폭발이 아니라 먼지
      kit.smoke(x, y, 20, 0.6, draw.DUST, 0.26);
      if (!calm) kit.burst(x, y, { n: 10, colors: [draw.DUST, draw.DUST_DARK, '#efe2c2'], speed: [120, 300], life: [0.25, 0.5], size: [PX * 2, PX], drag: 4 });
      return;
    }
    kit.smoke(x, y - 8, r * 0.42, src === 'bomb' || src === 'shell' ? 1.1 : 0.7, '#26211d', 0.34, 6, -22);
    if (calm) return;
    if (src === 'shell' || src === 'mine') kit.burst(x, y, { n: src === 'shell' ? 9 : 6, colors: ['#6b5236', '#a8834f', '#2b241d', ...(indoor ? ['#b9c0c6'] : [])], speed: [140, 340], life: [0.3, 0.6], size: [PX * 2, PX * 2, PX], hop: 260 });
    else kit.burst(x, y, { n: src === 'bomb' ? 7 : 5, colors: ['#ffb84a', '#f0821e', '#3a322b'], speed: [150, 380], life: [0.2, 0.45], size: [PX * 2, PX], streak: 1 });
  }

  update(dt: number): void {
    if (this.cast && (this.cast.life -= dt) <= 0) this.cast = null;
    if (this.banner && (this.banner.life -= dt) <= 0) this.banner = null;
    age(this.blasts, dt);
    age(this.tracers, dt);
    age(this.scars, dt);
    age(this.rockets, dt);
    age(this.pops, dt);
  }

  private scene(ctx: Ctx, state: RunState, at: number, inView: InView): draw.Scene | null {
    const run = state.squadSkill;
    if (!run) return null;
    return { ctx, state, run, tone: this.tone, at, calm: visualSettings().reduceMotion, indoor: state.walls !== null, inView, kit: this.kit, beat: this.beat };
  }

  /** 적 아래: 구덩이와 그을음, 폭격 띠의 바탕, 모래주머니와 지뢰, 내려앉은 낙하산 */
  drawUnder(ctx: Ctx, state: RunState, at: number, inView: InView): void {
    this.state = state;
    this.tone = squadTone(state);
    this.at = at;
    const beat = Math.floor(at * 10);
    this.beat = beat !== this.beatAt;
    this.beatAt = beat;
    const s = this.scene(ctx, state, at, inView);
    if (!s) return;
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    for (const c of this.scars) if (inView(c.x, c.y, c.r + 10)) drawScar(ctx, c);
    ctx.globalAlpha = 1;
    draw.stormUnder(s);
    draw.frostUnder(s);
    if (s.run.post) draw.postUnder(s, s.run.post);
    ctx.imageSmoothingEnabled = smooth;
  }

  /** 적과 탄 위, 대원 아래: 예고, 그림자, 폭발, 예광탄, 거치대 */
  drawMid(ctx: Ctx, state: RunState, at: number, inView: InView): void {
    const s = this.scene(ctx, state, at, inView);
    if (!s) return;
    const { run, tone } = s;
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    this.trackWork(s);
    draw.stormMid(s);
    draw.batteryMid(s);
    draw.frostMid(s);
    if (run.post) draw.postMid(s, run.post);
    draw.drillMid(s);
    if (run.heli && this.heli) draw.heliMid(s, run.heli, this.heli.face);
    for (const r of this.rockets) drawRocket(ctx, r, tone);
    for (const b of this.blasts) if (inView(b.x, b.y, b.r)) drawBlast(ctx, b);
    for (const t of this.tracers) drawTracer(ctx, t);
    const c = this.cast;
    if (c) this.drawCast(ctx, c, s.calm);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = smooth;
  }

  /** 대원 위: 날아가는 것(기체, 헬기, 드론, 내려오는 상자)과 분대 머리 위의 이름표·무전 대사 */
  drawTop(ctx: Ctx, state: RunState): void {
    const s = this.scene(ctx, state, this.at, (x, y, m) => this.kit.visible(x, y, m));
    if (!s) return;
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    ctx.lineCap = 'butt';
    draw.frostTop(s, (b) => this.at - (this.landedAt.get(b) ?? this.at));
    draw.drillTop(s);
    if (s.run.heli && this.heli) draw.heliTop(s, s.run.heli, this.heli.face);
    draw.stormTop(s);
    for (const p of this.pops) draw.supplyLabel(ctx, p.x, p.y, 1 - p.life / 1.2, s.tone);
    ctx.imageSmoothingEnabled = smooth;
    if (this.banner) this.drawBanner(ctx, state, this.banner, s.calm);
  }

  /** 상태에서 새로 생긴 것을 알아본다: 로켓의 출발점, 상자가 닿은 때, 헬기의 기수 */
  private trackWork(s: draw.Scene): void {
    const { run } = s;
    const h = run.heli;
    for (const b of run.bombs) {
      if (b.src !== 'rocket' || this.seenRockets.has(b)) continue;
      this.seenRockets.add(b);
      if (this.rockets.length >= MAX_ROCKETS) this.rockets.shift();
      // 헬기의 양쪽 로켓 통에서 번갈아 나간다
      const side = this.seed++ % 2 ? 1 : -1;
      const f = this.heli?.face ?? 0;
      const [sx, sy] = h ? [h.x - Math.sin(f) * 34 * side, h.y + Math.cos(f) * 34 * side] : [b.x, b.y - 260];
      this.rockets.push({ sx, sy, tx: b.x, ty: b.y, total: b.total, life: b.total + ROCKET_FADE });
    }
    for (const b of run.crates) if (b.left <= 0 && !this.landedAt.has(b)) this.landedAt.set(b, this.at);
    if (!h) {
      this.heli = null;
      return;
    }
    // 쏘는 동안은 표적 쪽, 오가는 동안은 날아가는 쪽을 본다
    const firing = h.t >= SQUAD_SKILL.breach.arrive && h.t <= h.end;
    const prev = this.heli;
    const moved = prev ? Math.hypot(h.x - prev.x, h.y - prev.y) : 0;
    const want = firing || !prev || moved < 0.5 ? h.aim : Math.atan2(h.y - prev.y, h.x - prev.x);
    if (!prev) this.heli = { face: want, x: h.x, y: h.y };
    else {
      const d = ((((want - prev.face) % TAU) + TAU + Math.PI) % TAU) - Math.PI;
      prev.face += d * (s.calm ? 1 : 0.2);
      prev.x = h.x;
      prev.y = h.y;
    }
  }

  /** 나가는 순간: 분대에서 퍼지는 고리. 플레이어가 불렀으면 양옆으로 무전 전파가 퍼진다 */
  private drawCast(ctx: Ctx, c: Cast, calm: boolean): void {
    const t = CAST_SEC - c.life;
    const k = calm ? 0.6 : easeOut(t / 0.5);
    toneRing(ctx, c.x, c.y, 36 + 90 * k, this.tone, clamp01(1 - t / 0.55), 4, 2);
    if (!c.called) return;
    const [x, y] = [c.x, c.y - 30];
    for (let i = 0; i < 3; i++) {
      const w = calm ? (i + 1) / 3 : t / 0.6 - i * 0.22;
      if (w <= 0 || w > 1) continue;
      const r = 26 + 70 * w;
      ctx.beginPath();
      ctx.arc(x, y, r, -0.6, 0.6);
      ctx.moveTo(x + Math.cos(Math.PI - 0.6) * r, y + Math.sin(Math.PI - 0.6) * r);
      ctx.arc(x, y, r, Math.PI - 0.6, Math.PI + 0.6);
      toneStroke(ctx, this.tone, clamp01((1 - w) * 2) * clamp01(c.life * 5), 3, 1.5);
    }
  }

  /**
   * 분대 머리 위의 이름표: 분대 표식 + 스킬 이름 + 단계, 그 아래 따옴표로 감싼 본부의 무전 한마디.
   * 대원을 가리지 않게 분대 가운데가 아니라 위에 둔다
   */
  private drawBanner(ctx: Ctx, state: RunState, b: Banner, calm: boolean): void {
    const t = BANNER_SEC - b.life;
    const { x, y } = state.player;
    // 화면 위쪽 HUD 의 아랫변(callouts.topOffset) 위로는 올라가지 않는다
    const by = Math.max(y - BANNER_UP, y + this.callouts.topOffset + 16) - (calm ? 0 : (1 - easeOut(t / 0.16)) * -8);
    const img = emblemCanvas(b.emblem, t < 0.1 ? '#ffffff' : this.tone.hex);
    const size = 11 * PX;
    const half = textWidth(b.text, BANNER_FONT) / 2;
    const cx = x + (img ? size / 2 + 2 : 0);
    // 지휘 명령과 능력의 이름표가 이 글과 겹치지 않게 자리를 알린다 (이름부터 무전 대사까지)
    this.callouts.reserve(x, by + 14, Math.max(half * 2 + size + 16, textWidth(b.radio, RADIO_FONT) + 20), 58);
    ctx.globalAlpha = Math.min(1, b.life / 0.25);
    if (img) {
      const pop = t < 0.1 && !calm ? PX : 0; // 나가는 순간 표식이 한 번 부푼다
      const smooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, snap(cx - half - size - 6) - pop, snap(by - size / 2) - pop, size + pop * 2, size + pop * 2);
      ctx.imageSmoothingEnabled = smooth;
    }
    drawLabel(ctx, b.text, cx, by, BANNER_FONT, '#ffffff');
    // 이름 아래의 분대 색 밑줄: 가운데에서 양옆으로 펴진다
    const w = snap((half + 6) * (calm ? 1 : easeOut(t / 0.2)));
    const ly = snap(by + BANNER_FONT * 0.72);
    ctx.fillStyle = '#05080c';
    ctx.fillRect(snap(cx) - w - PX, ly - PX, w * 2 + PX * 2, PX * 3);
    ctx.fillStyle = this.tone.hex;
    ctx.fillRect(snap(cx) - w, ly, w * 2, PX);
    // 무전 대사: 조금 늦게 뜬다. 어두운 받침 위에 옅은 글
    const ra = clamp01((t - 0.12) / 0.15);
    if (ra > 0) {
      const ry = ly + 16;
      const rw = textWidth(b.radio, RADIO_FONT) / 2 + 10;
      ctx.globalAlpha = Math.min(ra, b.life / 0.25);
      ctx.fillStyle = 'rgba(5, 8, 12, 0.78)';
      ctx.fillRect(snap(x - rw), snap(ry - 10), snap(rw * 2), 20);
      ctx.fillStyle = this.tone.hex;
      ctx.fillRect(snap(x - rw), snap(ry - 10), PX, 20);
      drawLabel(ctx, b.radio, x, ry, RADIO_FONT, '#eaf3f9');
    }
    ctx.globalAlpha = 1;
  }
}

// ─── 폭발과 흔적 ───────────

/** 구덩이(짙은 속과 흙 테)와 그을음. 사라질 때 옅어진다 */
function drawScar(ctx: Ctx, c: Scar): void {
  const a = Math.min(1, c.life / 1.5);
  if (c.crater) {
    ctx.globalAlpha = 0.55 * a;
    drawDisc(ctx, '#8a7652', c.x, c.y, c.r * 1.25);
    ctx.globalAlpha = 0.8 * a;
    drawDisc(ctx, '#1b1612', c.x, c.y + PX, c.r);
    ctx.globalAlpha = 0.5 * a;
    drawDisc(ctx, '#0b0907', c.x - PX, c.y, c.r * 0.55);
  } else {
    ctx.globalAlpha = 0.42 * a;
    drawDisc(ctx, '#17120e', c.x, c.y, c.r);
  }
}

/** 폭발: 짙은 연기, 주황 불덩이, 노란 속, 아주 짧은 흰 점, 퍼지는 고리. 포탄과 지뢰는 흙기둥이 솟는다 */
function drawBlast(ctx: Ctx, b: Blast): void {
  const k = 1 - b.life / b.max;
  const look = BLAST_LOOK[b.src];
  if (b.src === 'crate') {
    // 먼지 고리
    const r = b.r * (0.25 + 0.75 * Math.sqrt(k));
    ctx.beginPath();
    ctx.arc(b.x, b.y, r, 0, TAU);
    ctx.strokeStyle = `rgba(60, 48, 30, ${(0.5 * (1 - k)).toFixed(2)})`;
    ctx.lineWidth = 9 * (1 - k) + 2;
    ctx.stroke();
    ctx.strokeStyle = `rgba(222, 205, 162, ${(0.9 * (1 - k)).toFixed(2)})`;
    ctx.lineWidth = 6 * (1 - k) + 1;
    ctx.stroke();
    return;
  }
  const R = b.r * look.fire * (0.45 + 0.55 * easeOut(k / 0.3));
  if (k > 0.1) {
    ctx.globalAlpha = 0.72 * (1 - k);
    drawDisc(ctx, '#2a2420', b.x, b.y - k * 10, R * (0.8 + 0.3 * k));
  }
  if (k < 0.7) {
    const f = 1 - k / 0.7;
    ctx.globalAlpha = 0.92 * f;
    drawDisc(ctx, '#e06a1a', b.x, b.y, R * (0.55 + 0.45 * f));
    drawDisc(ctx, '#ffc24a', b.x, b.y, R * 0.55 * f);
    if (k < 0.12) drawDisc(ctx, '#fff6dc', b.x, b.y, Math.min(12, R * 0.22));
  }
  ctx.globalAlpha = 1;
  // 충격 고리: 흙빛
  ctx.beginPath();
  ctx.arc(b.x, b.y, b.r * (0.4 + 0.6 * Math.sqrt(k)), 0, TAU);
  ctx.strokeStyle = `rgba(30, 22, 14, ${(0.45 * (1 - k)).toFixed(2)})`;
  ctx.lineWidth = 6 * (1 - k) + 2;
  ctx.stroke();
  ctx.strokeStyle = `rgba(255, 214, 150, ${(0.8 * (1 - k)).toFixed(2)})`;
  ctx.lineWidth = 3 * (1 - k) + 1;
  ctx.stroke();
  if (b.src !== 'shell' && b.src !== 'mine') return;
  // 흙기둥: 부채꼴로 솟았다가 가라앉는다. 아래는 굵고 짙게, 위는 가늘고 밝게
  const up = Math.sin(Math.PI * clamp01(k * 1.1));
  const tall = b.src === 'shell' ? 1 : 0.55;
  ctx.globalAlpha = 0.55 * (1 - k);
  drawDisc(ctx, '#8a6c42', b.x, b.y, R * 0.95);
  ctx.globalAlpha = 1;
  for (let i = 0; i < 11; i++) {
    const lean = noise(b.seed * 3.1 + i) - 0.5;
    const h = (46 + 84 * noise(b.seed + i * 1.7)) * up * tall * (1 - Math.abs(lean) * 0.9);
    if (h < 6) continue;
    const light = b.indoor ? '#aab1b7' : '#c9a468';
    for (const [f0, f1, w, color] of [[0, 0.4, 5, '#3d3025'], [0.4, 0.75, 4, i % 2 ? '#6b5236' : '#7d6240'], [0.75, 1, 2, i % 3 ? '#a8834f' : light]] as const) {
      const x = snap(b.x + lean * R * (0.9 + 0.9 * f0));
      ctx.fillStyle = color;
      ctx.fillRect(x - (w * PX) / 2, snap(b.y - h * f1), w * PX, snap(h * (f1 - f0)) + PX);
    }
  }
}

/** 예광탄: 표적으로 달려가는 짧고 밝은 줄(헬기는 두 줄)과 총구 불꽃, 착탄 */
function drawTracer(ctx: Ctx, t: Tracer): void {
  const k = 1 - t.life / TRACER_SEC;
  const [dx, dy] = [t.tx - t.x, t.ty - t.y];
  const len = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / len, dy / len];
  const head = len * Math.min(1, k * 1.5);
  const tail = Math.max(0, head - Math.min(90, len * 0.5));
  ctx.beginPath();
  for (const o of t.heli ? [-4, 4] : [0]) {
    ctx.moveTo(t.x + ux * tail - uy * o, t.y + uy * tail + ux * o);
    ctx.lineTo(t.x + ux * head - uy * o, t.y + uy * head + ux * o);
  }
  ctx.strokeStyle = 'rgba(255, 140, 40, 0.75)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = '#fff1b8';
  ctx.lineWidth = 2;
  ctx.stroke();
  if (k < 0.5) drawDisc(ctx, '#ffc24a', t.x, t.y, t.heli ? 8 : 6);
  if (k > 0.6) {
    const [x, y] = [snap(t.tx), snap(t.ty)];
    ctx.fillStyle = '#fff1b8';
    ctx.fillRect(x - PX * 3, y - PX / 2, PX * 6, PX);
    ctx.fillRect(x - PX / 2, y - PX * 3, PX, PX * 6);
  }
}

/** 로켓: 표적의 작은 고리, 헬기에서 뻗는 연기 꼬리, 불을 뿜는 머리 */
function drawRocket(ctx: Ctx, r: Rocket, tone: Tone): void {
  const flown = r.total + ROCKET_FADE - r.life;
  const k = clamp01(flown / r.total);
  const fade = clamp01(r.life / ROCKET_FADE);
  const [hx, hy] = [r.sx + (r.tx - r.sx) * k, r.sy + (r.ty - r.sy) * k];
  if (k < 1) toneRing(ctx, r.tx, r.ty, 12, tone, 0.9, 3, 1.5);
  ctx.beginPath();
  ctx.moveTo(r.sx, r.sy);
  ctx.lineTo(hx, hy);
  ctx.strokeStyle = `rgba(52, 48, 44, ${(0.4 * fade).toFixed(2)})`;
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = `rgba(226, 224, 216, ${(0.7 * fade).toFixed(2)})`;
  ctx.lineWidth = 3;
  ctx.stroke();
  if (k >= 1) return;
  drawDisc(ctx, '#ff9a2e', hx, hy, 7);
  drawDisc(ctx, '#fff1b8', hx, hy, 3);
}
