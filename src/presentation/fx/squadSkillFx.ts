// 분대 고유 스킬의 전장 효과 (18 문서 2절) [잠정]. shift/shiftFx.ts 가 부른다.
// 색 규칙(18 문서 0절 9): 분대 표식 색 + 흰색. 빨강(위험)과 노랑(주의·목표)은 쓰지 않는다.
// 나가는 순간 0.6초쯤 화면의 주인공이 되고, 그 뒤에는 전장을 비운다. 상태와 이벤트를 읽기만 한다.
// 그라데이션·filter·shadowBlur 를 쓰지 않고, 글자는 이름표(callout.ts)가 구워 그린다.
import { findSquadEmblem } from '../../content/squads';
import { findSquadSpecialty, SQUAD_SKILL } from '../../content/squadSpecialties';
import { PIXEL } from '../../content/visuals';
import type { GameEvent, RunState } from '../../simulation/state';
import { visualSettings } from '../visualSettings';
import { drawDisc, drawLabel } from './bake';
import type { Callouts } from './callout';
import type { FxKit } from './kit';

const PX = PIXEL.wuPerPx;
const TAU = Math.PI * 2;
const snap = (v: number): number => Math.round(v / PX) * PX;
type Ctx = CanvasRenderingContext2D;
type InView = (x: number, y: number, m: number) => boolean;

/** 연출 길이(초)와 동시 상한 [잠정] */
const CAST_SEC = 0.6;
/** 이름표: 떠 있는 시간(초), 분대 가운데에서 위로 띄우는 높이, 글자 크기 */
const BANNER_SEC = 1.4;
const BANNER_UP = 126;
const BANNER_FONT = 18;
const BLAST_SEC = 0.42;
const WAVE_SEC = 0.95;
const WAVE_RUN = 0.3;
const ARC_SEC = 0.42;
const VOLLEY_SEC = 0.2;
const MAX_BLASTS = 16;
const MAX_ARCS = 8;
const MAX_ICE = 240;
const MAX_SHATTER = 18;
const RANK_MARK = ['Ⅰ', 'Ⅱ', 'Ⅲ'] as const;

/** 분대 표식 색: '#rrggbb' 와 'r, g, b' */
export interface Tone {
  hex: string;
  rgb: string;
}
const tones = new Map<string, Tone>();
/** 분대가 없는 런(테스트)의 색 */
const PLAIN = '#d6ebff';

export function toneOf(hex: string): Tone {
  let t = tones.get(hex);
  if (!t) tones.set(hex, (t = { hex, rgb: `${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}` }));
  return t;
}

/** 이 출격의 분대 표식 색 */
export function squadTone(state: RunState | null): Tone {
  return toneOf(findSquadEmblem(state?.launch.squadPlan?.emblem)?.color ?? PLAIN);
}

const emblems = new Map<string, HTMLCanvasElement>();

/** 분대 표식을 검은 테와 함께 굽는다 (11×11) */
function emblemCanvas(id: string, color: string): HTMLCanvasElement | null {
  const def = findSquadEmblem(id);
  if (!def) return null;
  const key = `${id}|${color}`;
  let c = emblems.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 11;
  const x = c.getContext('2d')!;
  for (const [pad, fill] of [[1, '#05080c'], [0, color]] as const) {
    x.fillStyle = fill;
    def.art.forEach((row, j) => [...row].forEach((ch, i) => ch === '#' && x.fillRect(1 + i - pad, 1 + j - pad, 1 + pad * 2, 1 + pad * 2)));
  }
  emblems.set(key, c);
  return c;
}

/** 흰 테 안에 분대 색 심지가 든 고리 */
function toneRing(ctx: Ctx, x: number, y: number, r: number, tone: Tone, a: number, white = 5, core = 2): void {
  if (a <= 0 || r <= 0) return;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.strokeStyle = `rgba(4, 8, 14, ${(a * 0.45).toFixed(2)})`;
  ctx.lineWidth = white + 3;
  ctx.stroke();
  ctx.strokeStyle = `rgba(255, 255, 255, ${a.toFixed(2)})`;
  ctx.lineWidth = white;
  ctx.stroke();
  ctx.strokeStyle = `rgba(${tone.rgb}, ${a.toFixed(2)})`;
  ctx.lineWidth = core;
  ctx.stroke();
}

/** 지금 그어 둔 경로를 검은 테, 흰 테, 분대 색 심지로 긋는다 */
function toneStroke(ctx: Ctx, tone: Tone, a: number, white: number, core: number): void {
  ctx.strokeStyle = `rgba(4, 8, 14, ${(a * 0.55).toFixed(2)})`;
  ctx.lineWidth = white + 4;
  ctx.stroke();
  ctx.strokeStyle = `rgba(255, 255, 255, ${a.toFixed(2)})`;
  ctx.lineWidth = white;
  ctx.stroke();
  ctx.strokeStyle = `rgba(${tone.rgb}, ${a.toFixed(2)})`;
  ctx.lineWidth = core;
  ctx.stroke();
}

const easeOut = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 2;
/** 0~1 의 정해진 흩뜨림 (연출 난수를 쓰지 않아 정지 화면에서도 모양이 같다) */
const noise = (n: number): number => {
  const v = Math.sin(n * 12.9898) * 43758.5453;
  return v - Math.floor(v);
};

interface Cast { id: string; x: number; y: number; life: number }
interface Blast { x: number; y: number; r: number; life: number; mine: boolean }
interface Wave { x: number; y: number; dx: number; dy: number; len: number; w: number; life: number }
interface Arc { points: number[]; life: number; seed: number }
interface Volley { from: number[]; tx: number; ty: number; life: number }
interface Frost { x: number; y: number; r: number; life: number; hold: number }

function age<T extends { life: number }>(list: T[], dt: number): void {
  let w = 0;
  for (const it of list) if ((it.life -= dt) > 0) list[w++] = it;
  list.length = w;
}

export class SquadSkillFx {
  private cast: Cast | null = null;
  private banner: { text: string; emblem: string; life: number; up: number } | null = null;
  private blasts: Blast[] = [];
  private waves: Wave[] = [];
  private arcs: Arc[] = [];
  private volleys: Volley[] = [];
  private frost: Frost | null = null;
  /** 얼어 있던 적: id → 자리와 크기 (풀리거나 죽는 순간 깨뜨린다) */
  private iced = new Map<number, [number, number, number]>();
  private ice: [number, number, number, number][] = [];
  private state: RunState | null = null;
  private tone: Tone = toneOf(PLAIN);
  private seed = 0;

  constructor(
    private readonly kit: FxKit,
    private readonly callouts: Callouts,
  ) {}

  reset(): void {
    this.cast = this.banner = this.frost = this.state = null;
    this.blasts.length = this.waves.length = this.arcs.length = this.volleys.length = 0;
    this.iced.clear();
  }

  /** 검증용: 지금 떠 있는 연출 수 */
  counts() {
    return { squadCast: this.cast ? 1 : 0, squadBanner: this.banner ? 1 : 0, squadBlasts: this.blasts.length, squadWaves: this.waves.length, squadArcs: this.arcs.length, squadVolleys: this.volleys.length, squadIce: this.iced.size };
  }

  /** 분대 스킬의 폭발이면 true 를 돌려준다 (전술의 폭발 그림을 겹쳐 그리지 않게) */
  handle(ev: GameEvent): boolean {
    const kit = this.kit;
    const calm = visualSettings().reduceMotion;
    switch (ev.type) {
      case 'squadSkill': {
        const def = findSquadSpecialty(ev.id);
        this.tone = squadTone(this.state);
        this.cast = { id: ev.id, x: ev.x, y: ev.y, life: CAST_SEC };
        // 이름표는 표식과 함께 여기서 그린다 (drawTop). 이름표 줄의 자리만 맡아 두어 다른 큰 이름표가 겹쳐 뜨지 않게 한다
        this.callouts.push({ key: `squad_${ev.id}`, rank: 3, color: '#ffffff' });
        // 지뢰 고리는 둘레의 지뢰(반경 130)가 이름표 자리에 박히므로 그 밖으로 올린다
        if (def) this.banner = { text: `${def.skill.name} ${RANK_MARK[ev.rank - 1]}`, emblem: this.state?.launch.squadPlan?.emblem ?? '', life: BANNER_SEC, up: ev.id === 'sapper' ? SQUAD_SKILL.sapper.ring + 28 : BANNER_UP };
        if (ev.id === 'frost') this.frost = { x: ev.x, y: ev.y, r: ev.radius, life: 0.5, hold: SQUAD_SKILL.frost.sec[ev.rank - 1] };
        if (!calm) kit.shake = Math.max(kit.shake, 0.1);
        return false;
      }
      case 'squadWave': {
        this.waves.push({ x: ev.x, y: ev.y, dx: ev.dirX, dy: ev.dirY, len: ev.length, w: ev.width, life: WAVE_SEC });
        if (calm) return false;
        kit.shake = Math.max(kit.shake, 0.14);
        // 쐐기가 지나가는 대로 양옆으로 먼지가 쏠린다
        const side = Math.atan2(ev.dirX, -ev.dirY);
        for (let i = 1; i <= 7; i++) {
          const d = (ev.length * i) / 7;
          kit.later((WAVE_RUN * i) / 7, () => {
            for (const s of [1, -1]) {
              const [px, py] = [ev.x + ev.dirX * d - ev.dirY * s * ev.width * 0.45, ev.y + ev.dirY * d + ev.dirX * s * ev.width * 0.45];
              kit.burst(px, py, { n: 3, colors: ['#cfd6dc', '#8f9aa3', this.tone.hex], speed: [120, 300], life: [0.25, 0.5], size: [PX * 2, PX], angle: s > 0 ? side : side + Math.PI, spread: 0.9, drag: 4 });
              kit.smoke(px, py, 16, 0.6, '#aab4bc', 0.22, -ev.dirY * s * 40, ev.dirX * s * 40);
            }
          });
        }
        return false;
      }
      case 'squadArc': {
        if (this.arcs.length >= MAX_ARCS) this.arcs.shift();
        this.arcs.push({ points: ev.points, life: ARC_SEC, seed: this.seed++ });
        const p = ev.points;
        kit.flash(p[0], p[1], 14, 0.12);
        if (!calm) for (let i = 2; i < p.length && i < 14; i += 2) kit.burst(p[i], p[i + 1], { n: 2, colors: ['#ffffff', this.tone.hex], speed: [80, 220], life: [0.12, 0.28], streak: 1 });
        return false;
      }
      case 'squadVolley': {
        const from: number[] = [];
        for (const s of this.state?.squad ?? []) if (s.state === 'active') from.push(s.x + s.faceX * s.radius, s.y - 4 + s.faceY * s.radius);
        this.volleys.push({ from, tx: ev.tx, ty: ev.ty, life: VOLLEY_SEC });
        kit.flash(ev.tx, ev.ty, 24, 0.14);
        if (!calm) {
          kit.shake = Math.max(kit.shake, 0.06);
          kit.burst(ev.tx, ev.ty, { n: 8, colors: ['#ffffff', this.tone.hex], speed: [140, 360], life: [0.15, 0.32], streak: 1 });
        }
        return false;
      }
      case 'tacticBlast': {
        if (ev.src !== 'squadShell' && ev.src !== 'squadMine') return false;
        const mine = ev.src === 'squadMine';
        if (this.blasts.length >= MAX_BLASTS) this.blasts.shift();
        this.blasts.push({ x: ev.x, y: ev.y, r: ev.radius, life: BLAST_SEC, mine });
        kit.flash(ev.x, ev.y, ev.radius * 0.5, 0.1);
        kit.smoke(ev.x, ev.y, ev.radius * 0.5, 0.7, '#2a2f36', 0.28);
        if (!mine) kit.decal(ev.x, ev.y, ev.radius * 0.55, '#14181c', 0.3);
        if (!calm) {
          kit.shake = Math.max(kit.shake, mine ? 0.05 : 0.08);
          kit.burst(ev.x, ev.y, { n: mine ? 6 : 9, colors: ['#ffffff', this.tone.hex, '#c9ced6'], speed: [140, 340], life: [0.25, 0.5], size: [PX * 2, PX], hop: 200 });
        }
        return true;
      }
      default:
        return false;
    }
  }

  update(dt: number): void {
    if (this.cast && (this.cast.life -= dt) <= 0) this.cast = null;
    if (this.banner && (this.banner.life -= dt) <= 0) this.banner = null;
    if (this.frost) {
      this.frost.life -= dt;
      if ((this.frost.hold -= dt) <= -0.3) this.frost = null;
    }
    age(this.blasts, dt);
    age(this.waves, dt);
    age(this.arcs, dt);
    age(this.volleys, dt);
  }

  /** 적 아래: 갈라진 바닥, 언 바닥, 박힌 말뚝 */
  drawUnder(ctx: Ctx, state: RunState, at: number, inView: InView): void {
    this.state = state;
    const run = state.squadSkill;
    if (!run) return;
    const tone = (this.tone = squadTone(state));
    for (const w of this.waves) drawCrack(ctx, w, tone);
    if (this.frost) drawFrostFloor(ctx, this.frost, tone);
    if (run.mines.length > 0) {
      const n = SQUAD_SKILL.sapper.mines[run.rank - 1];
      for (const m of run.mines) if (inView(m.x, m.y, 30)) drawStake(ctx, m, tone, m.arm <= 0 && Math.floor(at * 10) % n === m.slot);
    }
  }

  /** 적과 탄 위, 대원 아래 */
  drawMid(ctx: Ctx, state: RunState, at: number, inView: InView): void {
    const run = state.squadSkill;
    if (!run) return;
    const tone = this.tone;
    const calm = visualSettings().reduceMotion;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'miter';
    if (run.id === 'battery') drawShells(ctx, state, tone, inView);
    if (run.id === 'frost') this.drawIce(ctx, state, at, inView);
    if (run.mines.length > 0) drawBeacons(ctx, run.mines, tone, at, SQUAD_SKILL.sapper.mines[run.rank - 1], inView);
    for (const w of this.waves) drawWedge(ctx, w, tone);
    if (run.id === 'breach' && state.squadFx.hasteLeft > 0 && !calm) drawHaste(ctx, state, at);
    for (const b of this.blasts) if (inView(b.x, b.y, b.r)) drawBlast(ctx, b, tone);
    if (run.volley) drawAim(ctx, state, run.volley, tone, at);
    for (const v of this.volleys) drawVolley(ctx, v, tone);
    for (const a of this.arcs) drawArc(ctx, a, tone);
    const c = this.cast;
    if (c) {
      // 공통: 분대 가운데에서 고리가 40 → 160 으로 퍼진다
      const k = calm ? 0.6 : easeOut((CAST_SEC - c.life) / 0.45);
      toneRing(ctx, c.x, c.y, 40 + 120 * k, tone, Math.min(1, c.life / 0.25));
      if (c.id === 'sapper') drawRingLink(ctx, c, tone);
    }
    const f = this.frost;
    if (f && f.life > 0) toneRing(ctx, f.x, f.y, f.r * (calm ? 1 : easeOut(1 - f.life / 0.5)), tone, Math.min(1, f.life / 0.2), 7, 3);
  }

  /**
   * 대원 위: 분대 머리 위의 이름표. 분대 표식이 번쩍이고 그 옆에 스킬 이름이 뜬다.
   * 대원을 가리지 않게 분대 가운데가 아니라 위에 둔다 (가운데는 퍼지는 고리가 맡는다)
   */
  drawTop(ctx: Ctx, state: RunState): void {
    const b = this.banner;
    if (!b) return;
    const t = BANNER_SEC - b.life;
    const calm = visualSettings().reduceMotion;
    const { x, y } = state.player;
    const by = y - b.up - (calm ? 8 : easeOut(t / 0.16) * 8);
    const img = emblemCanvas(b.emblem, t < 0.1 ? '#ffffff' : this.tone.hex);
    const size = 11 * PX;
    const half = b.text.length * BANNER_FONT * 0.44; // 한글은 한 글자가 글자 크기만큼, 빈칸은 그 절반쯤이다
    ctx.globalAlpha = Math.min(1, b.life / 0.25);
    if (img) {
      const pop = t < 0.1 && !calm ? PX : 0; // 나가는 순간 표식이 한 번 부푼다
      ctx.drawImage(img, snap(x - half - size - 4) - pop, snap(by - size / 2) - pop, size + pop * 2, size + pop * 2);
    }
    drawLabel(ctx, b.text, x + (img ? size / 2 + 2 : 0), by, BANNER_FONT, '#ffffff');
    // 이름 아래의 분대 색 밑줄: 가운데에서 양옆으로 펴진다
    const w = snap((half + 6) * (calm ? 1 : easeOut(t / 0.2)));
    const ly = snap(by + BANNER_FONT * 0.72);
    ctx.fillStyle = '#05080c';
    ctx.fillRect(snap(x + (img ? size / 2 + 2 : 0)) - w - PX, ly - PX, w * 2 + PX * 2, PX * 3);
    ctx.fillStyle = this.tone.hex;
    ctx.fillRect(snap(x + (img ? size / 2 + 2 : 0)) - w, ly, w * 2, PX);
    ctx.globalAlpha = 1;
  }

  /** 긴급 냉각: 언 적이 뒤집어쓴 얼음. 풀리거나 죽으면 깨진다. 먼저 풀린 무거운 적과 처음부터 멈추지 않는 보스는 옅은 서리(피해를 더 받는다는 표시)만 남는다 */
  private drawIce(ctx: Ctx, state: RunState, at: number, inView: InView): void {
    if (!this.frost && this.iced.size === 0) return;
    const ice = this.ice;
    ice.length = 0;
    const seen = new Map<number, [number, number, number]>();
    for (const e of state.enemies) {
      if (!e.alive || (e.fx?.frostLeft ?? 0) <= 0) continue;
      const left = Math.min(e.fx!.frostLeft!, e.fx!.stunLeft ?? 0); // 멈춰 있는 동안만 얼음이다
      if (left > 0) seen.set(e.id, [e.x, e.y, e.radius]);
      if (ice.length < MAX_ICE && inView(e.x, e.y, e.radius + 12)) ice.push([e.x, e.y, e.radius, left]);
    }
    let broke = 0;
    for (const [id, [x, y, r]] of this.iced) {
      if (seen.has(id) || broke >= MAX_SHATTER || visualSettings().reduceMotion) continue;
      broke++;
      this.kit.burst(x, y - r * 0.3, { n: 4, colors: ['#ffffff', '#bfe6ff', this.tone.hex], speed: [90, 240], life: [0.2, 0.45], size: [PX * 2, PX], hop: 160 });
    }
    this.iced = seen;
    if (ice.length === 0) return;
    // 색마다 한 번에 칠한다. 적의 모습이 가려지지 않게 몸에는 옅은 서리만 얹고, 머리 위의 얼음 뿔로 얼었음을 알린다
    ctx.fillStyle = 'rgba(190, 232, 255, 0.3)';
    for (const [x, y, r] of ice) {
      const w = snap(r * 0.7);
      ctx.fillRect(snap(x) - w, snap(y - r * 0.2) - w, w * 2, w * 2);
    }
    ctx.fillStyle = '#3f7fb5';
    for (const [x, y, r, left] of ice) {
      if (left <= 0) continue;
      const w = snap(r * 0.7);
      const [x0, y0] = [snap(x) - w, snap(y - r * 0.2) - w];
      ctx.fillRect(x0 - PX, y0 - PX, w * 2 + PX * 2, PX * 3);
    }
    ctx.fillStyle = '#f2fbff';
    for (const [x, y, r, left] of ice) {
      // 풀리기 직전에는 깜박여 곧 깨진다는 것을 알린다
      if (left <= 0 || (left < 0.4 && Math.floor(at * 14) % 2 === 0)) continue;
      const w = snap(r * 0.7);
      const [x0, y0] = [snap(x) - w, snap(y - r * 0.2) - w];
      ctx.fillRect(x0, y0 - PX, w * 2, PX * 2);
      ctx.fillRect(x0 + PX, y0 - PX * 3, PX * 2, PX * 2);
      ctx.fillRect(x0 + w - PX, y0 - PX * 5, PX * 2, PX * 4);
      ctx.fillRect(x0 + w * 2 - PX * 3, y0 - PX * 2, PX * 2, PX);
    }
  }
}

// ─── 이동 탄막 ───────────

/** 떨어질 자리(분대 색 과녁)와 내려오는 포탄, 다음 자리로 이어지는 점선 */
function drawShells(ctx: Ctx, state: RunState, tone: Tone, inView: InView): void {
  let px = NaN;
  let py = NaN;
  for (const s of state.shift!.field.shells) {
    if (s.src !== 'squadShell') continue;
    if (!Number.isNaN(px)) {
      // 걸어 나가는 방향: 앞 자리에서 이 자리로 점 셋
      ctx.fillStyle = `rgba(${tone.rgb}, 0.7)`;
      for (const f of [0.3, 0.5, 0.7]) ctx.fillRect(snap(px + (s.x - px) * f) - PX, snap(py + (s.y - py) * f) - PX, PX * 2, PX * 2);
    }
    [px, py] = [s.x, s.y];
    if (!inView(s.x, s.y, s.radius)) continue;
    const r = s.radius * 0.45;
    const close = 1 - Math.min(1, s.left / 0.6);
    toneRing(ctx, s.x, s.y, r, tone, 0.9, 4, 2);
    ctx.fillStyle = '#ffffff';
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ctx.fillRect(snap(s.x + dx * (r + 6)) - PX, snap(s.y + dy * (r + 6)) - PX, PX * 2, PX * 2);
    ctx.beginPath();
    ctx.arc(s.x, s.y, Math.max(2, r * (1 - close)), 0, TAU);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (s.left > 0.4) continue;
    // 마지막 0.4초: 그림자가 커지고 포탄이 내려온다
    const f = 1 - s.left / 0.4;
    ctx.fillStyle = 'rgba(4, 8, 14, 0.45)';
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, 6 + 14 * f, 3 + 7 * f, 0, 0, TAU);
    ctx.fill();
    const top = snap(s.y - (1 - f) * 340);
    const cx = snap(s.x);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.fillRect(cx - PX, top - 52, PX * 2, 44);
    ctx.fillStyle = '#05080c';
    ctx.fillRect(cx - PX * 2, top - PX * 5, PX * 4, PX * 7);
    ctx.fillStyle = tone.hex;
    ctx.fillRect(cx - PX, top - PX * 4, PX * 2, PX * 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - PX, top - PX, PX * 2, PX * 2);
  }
}

/** 포탄과 지뢰의 폭발: 흰 속, 분대 색 불덩이, 퍼지는 고리 */
function drawBlast(ctx: Ctx, b: Blast, tone: Tone): void {
  const k = 1 - b.life / BLAST_SEC;
  if (k < 0.6) {
    ctx.globalAlpha = 0.85 * (1 - k / 0.6);
    drawDisc(ctx, k < 0.16 ? '#ffffff' : tone.hex, b.x, b.y, b.r * (0.3 + 0.35 * k));
    if (k >= 0.16) drawDisc(ctx, '#ffffff', b.x, b.y, b.r * (0.3 + 0.35 * k) * 0.45);
    ctx.globalAlpha = 1;
  }
  toneRing(ctx, b.x, b.y, b.r * (0.45 + 0.55 * Math.sqrt(k)), tone, 1 - k, b.mine ? 4 : 6, 2);
}

// ─── 돌파구 ───────────

/** 쐐기 머리가 간 거리 */
const waveHead = (w: Wave): number => w.len * (visualSettings().reduceMotion ? 1 : easeOut((WAVE_SEC - w.life) / WAVE_RUN));

/** 바닥에 남는 금: 가운데를 따라 꺾인 줄 */
function drawCrack(ctx: Ctx, w: Wave, tone: Tone): void {
  const h = waveHead(w);
  const a = Math.min(1, w.life / 0.3);
  ctx.beginPath();
  ctx.moveTo(w.x, w.y);
  for (let d = 24, i = 0; d < h; d += 24, i++) {
    const o = (i % 2 ? 1 : -1) * (4 + 5 * noise(i + w.len));
    ctx.lineTo(w.x + w.dx * d - w.dy * o, w.y + w.dy * d + w.dx * o);
  }
  ctx.lineTo(w.x + w.dx * h, w.y + w.dy * h);
  ctx.strokeStyle = `rgba(4, 8, 14, ${(0.75 * a).toFixed(2)})`;
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = `rgba(${tone.rgb}, ${(0.8 * a).toFixed(2)})`;
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** 쐐기 두 날과 갈라진 길. 날은 머리에서 뒤로 벌어지고, 길은 잠깐 밝게 비어 보인다 */
function drawWedge(ctx: Ctx, w: Wave, tone: Tone): void {
  const h = waveHead(w);
  const a = Math.min(1, w.life / 0.35);
  const half = w.w / 2;
  const back = Math.max(0, h - 64);
  const at = (d: number, o: number): [number, number] => [w.x + w.dx * d - w.dy * o, w.y + w.dy * d + w.dx * o];
  const open = Math.min(back, 80);
  // 갈라진 길
  ctx.beginPath();
  ctx.moveTo(...at(0, half * 0.2));
  ctx.lineTo(...at(open, half));
  ctx.lineTo(...at(back, half));
  ctx.lineTo(...at(h, 0));
  ctx.lineTo(...at(back, -half));
  ctx.lineTo(...at(open, -half));
  ctx.lineTo(...at(0, -half * 0.2));
  ctx.closePath();
  ctx.fillStyle = `rgba(255, 255, 255, ${(0.13 * a).toFixed(2)})`;
  ctx.fill();
  // 길가: 가는 줄
  ctx.beginPath();
  for (const s of [1, -1]) {
    ctx.moveTo(...at(0, s * half * 0.2));
    ctx.lineTo(...at(open, s * half));
    ctx.lineTo(...at(back, s * half));
  }
  ctx.strokeStyle = `rgba(255, 255, 255, ${(0.75 * a).toFixed(2)})`;
  ctx.lineWidth = 2;
  ctx.stroke();
  // 두 날: 머리에서 양옆으로
  ctx.beginPath();
  ctx.moveTo(...at(back, half));
  ctx.lineTo(...at(h, 0));
  ctx.lineTo(...at(back, -half));
  toneStroke(ctx, tone, a, 7, 3);
}

/** 돌파구 뒤의 가속: 대원 뒤로 끌리는 짧은 줄 */
function drawHaste(ctx: Ctx, state: RunState, at: number): void {
  const m = Math.hypot(state.moveX, state.moveY);
  if (m < 0.1) return;
  const [dx, dy] = [state.moveX / m, state.moveY / m];
  ctx.beginPath();
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    for (const o of [-6, 0, 6]) {
      const d = 14 + ((at * 90 + s.index * 7 + o * 3) % 18);
      const [bx, by] = [s.x - dx * d - dy * o, s.y + s.radius * 0.5 - dy * d + dx * o];
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - dx * 12, by - dy * 12);
    }
  }
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

// ─── 방전 폭풍 ───────────

/** 굵은 번개 줄기: 흰 테 안에 분대 색 심지, 마디마다 각진 불꽃. 0.05초마다 모양이 바뀐다 */
function drawArc(ctx: Ctx, arc: Arc, tone: Tone): void {
  const p = arc.points;
  const k = arc.life / ARC_SEC;
  const phase = visualSettings().reduceMotion ? 0 : Math.floor((ARC_SEC - arc.life) / 0.05);
  ctx.beginPath();
  ctx.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) {
    const [x0, y0, x1, y1] = [p[i - 2], p[i - 1], p[i], p[i + 1]];
    for (const f of [0.3, 0.6]) {
      const j = (noise(arc.seed * 7 + i + f * 10 + phase * 31) - 0.5) * 0.36;
      ctx.lineTo(x0 + (x1 - x0) * f - (y1 - y0) * j, y0 + (y1 - y0) * f + (x1 - x0) * j);
    }
    ctx.lineTo(x1, y1);
  }
  ctx.lineJoin = 'miter';
  toneStroke(ctx, tone, Math.min(1, k * 2.2), 3 + 4 * k, 1 + 2 * k);
  const d = PX * (k > 0.5 ? 3 : 2);
  for (let i = 2; i < p.length; i += 2) {
    const [x, y] = [snap(p[i]), snap(p[i + 1])];
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - d, y - PX, d * 2, PX * 2);
    ctx.fillRect(x - PX, y - d, PX * 2, d * 2);
    ctx.fillStyle = tone.hex;
    ctx.fillRect(x - PX, y - PX, PX * 2, PX * 2);
  }
}

// ─── 지뢰 고리 ───────────

/** 묻는 순간: 지뢰를 잇는 점선 고리 */
function drawRingLink(ctx: Ctx, c: Cast, tone: Tone): void {
  ctx.fillStyle = `rgba(${tone.rgb}, ${Math.min(1, c.life / 0.3).toFixed(2)})`;
  const r = SQUAD_SKILL.sapper.ring;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU;
    ctx.fillRect(snap(c.x + Math.cos(a) * r) - PX, snap(c.y + Math.sin(a) * r) - PX, PX * 2, PX * 2);
  }
}

/** 말뚝: 위에서 떨어져 박힌다. 머리의 등은 고리를 따라 차례로 켜진다 */
function drawStake(ctx: Ctx, m: { x: number; y: number; arm: number; fuse: number }, tone: Tone, lit: boolean): void {
  const c = SQUAD_SKILL.sapper;
  const fall = visualSettings().reduceMotion ? 0 : Math.max(0, (m.arm - (c.arm - 0.16)) / 0.16);
  const [cx, cy] = [snap(m.x), snap(m.y - fall * 70)];
  if (fall <= 0) {
    ctx.fillStyle = '#05080c';
    ctx.fillRect(cx - PX * 4, cy, PX * 8, PX * 3);
    ctx.fillStyle = '#6f7c86';
    ctx.fillRect(cx - PX * 3, cy + PX, PX * 6, PX);
  }
  ctx.fillStyle = '#05080c';
  ctx.fillRect(cx - PX * 2, cy - PX * 7, PX * 4, PX * 8);
  ctx.fillStyle = '#c3ccd4';
  ctx.fillRect(cx - PX, cy - PX * 4, PX * 2, PX * 4);
  ctx.fillStyle = m.fuse >= 0 || lit ? '#ffffff' : tone.hex;
  ctx.fillRect(cx - PX, cy - PX * 6, PX * 2, PX * 2);
}

/** 무리 위로 보이는 신호등: 지금 켜진 말뚝과 곧 터질 말뚝, 막 박힌 자리의 고리 */
function drawBeacons(ctx: Ctx, mines: readonly { x: number; y: number; arm: number; slot: number; fuse: number }[], tone: Tone, at: number, n: number, inView: InView): void {
  const c = SQUAD_SKILL.sapper;
  for (const m of mines) {
    if (!inView(m.x, m.y, 30)) continue;
    const [cx, cy] = [snap(m.x), snap(m.y) - PX * 5];
    if (m.arm > 0 && m.arm < c.arm - 0.16) toneRing(ctx, m.x, m.y, 8 + 22 * (1 - m.arm / (c.arm - 0.16)), tone, m.arm / (c.arm - 0.16), 3, 1.5);
    const fused = m.fuse >= 0;
    if (!fused && !(m.arm <= 0 && Math.floor(at * 10) % n === m.slot)) continue;
    const d = PX * (fused ? 5 : 4);
    ctx.fillStyle = fused && Math.floor(at * 20) % 2 ? tone.hex : '#ffffff';
    ctx.fillRect(cx - d, cy - PX, d * 2, PX * 2);
    ctx.fillRect(cx - PX, cy - d, PX * 2, d * 2);
    ctx.fillStyle = tone.hex;
    ctx.fillRect(cx - PX, cy - PX, PX * 2, PX * 2);
  }
}

// ─── 긴급 냉각 ───────────

/** 언 바닥: 옅은 서리와 가장자리의 얼음 조각 */
function drawFrostFloor(ctx: Ctx, f: Frost, tone: Tone): void {
  const r = f.r * (visualSettings().reduceMotion ? 1 : easeOut(1 - f.life / 0.5));
  const a = Math.min(1, (f.hold + 0.3) / 0.6);
  ctx.fillStyle = `rgba(190, 232, 255, ${(0.16 * a).toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(f.x, f.y, r, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = a;
  for (let i = 0; i < 28; i++) {
    const ang = (i / 28) * TAU + noise(i) * 0.1;
    const d = r - 4 - noise(i + 9) * 14;
    const [x, y] = [snap(f.x + Math.cos(ang) * d), snap(f.y + Math.sin(ang) * d)];
    ctx.fillStyle = i % 3 === 0 ? tone.hex : '#eaf8ff';
    ctx.fillRect(x - PX, y - PX * (i % 2 ? 3 : 2), PX * 2, PX * (i % 2 ? 4 : 3));
    ctx.fillRect(x - PX * 2, y, PX * 4, PX);
  }
  ctx.globalAlpha = 1;
}

// ─── 일제 사격 ───────────

/** 겨누는 동안: 대원마다 표적으로 모이는 조준선, 좁혀 드는 모서리, 쏜 횟수 칸 */
function drawAim(ctx: Ctx, state: RunState, v: { target: { x: number; y: number; radius: number; alive: boolean }; shot: number; of: number; timer: number }, tone: Tone, at: number): void {
  const t = v.target;
  if (!t.alive) return;
  const gap = SQUAD_SKILL.drill.gap;
  const k = Math.min(1, Math.max(0, 1 - v.timer / gap));
  ctx.beginPath();
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    const [dx, dy] = [t.x - s.x, t.y - s.y];
    const len = Math.hypot(dx, dy) || 1;
    // 표적 쪽으로 흘러가는 토막 난 줄
    for (let d = 18 + ((at * 260 + s.index * 11) % 26); d < len - t.radius; d += 26) {
      ctx.moveTo(s.x + (dx / len) * d, s.y + (dy / len) * d);
      ctx.lineTo(s.x + (dx / len) * (d + 12), s.y + (dy / len) * (d + 12));
    }
  }
  ctx.strokeStyle = `rgba(${tone.rgb}, 0.85)`;
  ctx.lineWidth = 2;
  ctx.stroke();
  const d = (t.radius + 10) * (v.shot === 0 ? 2.2 - 1.2 * k : 1 + 0.25 * (1 - k));
  const arm = 9;
  ctx.beginPath();
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.moveTo(t.x + sx * d, t.y + sy * (d - arm));
    ctx.lineTo(t.x + sx * d, t.y + sy * d);
    ctx.lineTo(t.x + sx * (d - arm), t.y + sy * d);
  }
  toneStroke(ctx, tone, 1, 4, 2);
  const [cx, top] = [snap(t.x - v.of * PX * 2.5), snap(t.y - t.radius - 26)];
  for (let i = 0; i < v.of; i++) {
    ctx.fillStyle = '#05080c';
    ctx.fillRect(cx + i * PX * 5 - PX, top - PX, PX * 5, PX * 5);
    ctx.fillStyle = i < v.shot ? '#ffffff' : `rgba(${tone.rgb}, 0.55)`;
    ctx.fillRect(cx + i * PX * 5, top, PX * 3, PX * 3);
  }
}

/** 한 번의 일제 사격: 모든 총구에서 한 점으로 모이는 굵은 줄 */
function drawVolley(ctx: Ctx, v: Volley, tone: Tone): void {
  const k = v.life / VOLLEY_SEC;
  ctx.beginPath();
  for (let i = 0; i < v.from.length; i += 2) {
    ctx.moveTo(v.from[i], v.from[i + 1]);
    ctx.lineTo(v.tx, v.ty);
  }
  toneStroke(ctx, tone, Math.min(1, k * 1.6), 2 + 5 * k, 1 + 2 * k);
  ctx.fillStyle = '#ffffff';
  const d = PX * Math.round(3 + 5 * k);
  ctx.fillRect(snap(v.tx) - d, snap(v.ty) - PX, d * 2, PX * 2);
  ctx.fillRect(snap(v.tx) - PX, snap(v.ty) - d, PX * 2, d * 2);
}
