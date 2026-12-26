// 맵에서 줍는 물건의 그림과 연출 (19 문서 5.2절, 결정 114): 군용 물건, 물건 4종, 보급 상자, 폭격, 탄약 표시.
// state.shift.supply 와 이벤트를 읽기만 한다. shiftFx.ts 가 부른다.
// 물건은 윤곽만으로 구분된다: 회수 신호기 = 세 다리의 긴 막대, 응급 키트 = 손잡이 달린 네모 가방, 탄약 상자 = 탄이 솟은 넓적한 상자, 무전기 = 비스듬한 긴 안테나.
// 그림은 처음 한 번 굽고 drawImage 로만 붙인다. 그라데이션은 쓰지 않는다 (04-performance "첫 사용 끊김").
import { SUPPLIES, SUPPLY, type SupplyKind } from '../../content/fieldSupply';
import { TACTICS } from '../../content/survivorShift';
import { PIXEL } from '../../content/visuals';
import type { SupplyDrop } from '../../simulation/fieldSupply';
import type { GameEvent, RunState } from '../../simulation/state';
import { drawDisc, drawLabel } from '../fx/bake';
import type { FxKit } from '../fx/kit';
import { visualSettings } from '../visualSettings';
import { drawPlaneShadow, drawQuadcopter } from './tacticFx';

const PX = PIXEL.wuPerPx;
const snap = (v: number): number => Math.round(v / PX) * PX;
type InView = (x: number, y: number, m: number) => boolean;
type Ctx = CanvasRenderingContext2D;

/** 연출 길이(초)와 동시 상한 [잠정] */
const NOTE_SEC = 1.5;
const BURST_SEC = 1.3;
const LEAVE_SEC = 0.9;
const MAX_NOTES = 10;
const MAX_PINGS = 10;
const MAX_BURSTS = 3;
const MAX_LEAVES = 3;
/** 낙하산과 운반 드론이 내려오는 높이 */
const FALL_H = 360;
const CARRY_H = 120;

const GOLD = '255, 214, 110';
/** 물건마다의 빛 색 (바닥의 빛, 고리, 이름표) */
const TONE: Record<SupplyKind, { rgb: string; text: string }> = {
  beacon: { rgb: '90, 168, 255', text: '#bfe0ff' },
  medkit: { rgb: '108, 240, 138', text: '#b9f7c6' },
  ammo: { rgb: '255, 196, 90', text: '#ffe2a0' },
  radio: { rgb: '255, 150, 84', text: '#ffcda8' },
};

// ─── 구운 그림 ───────────

type Art = { rows: readonly string[]; colors: Record<string, string> };

const ITEM_ART: Record<SupplyKind, Art> = {
  beacon: {
    rows: ['....a....', '....a....', '....a....', '...sss...', '...sls...', '...sBs...', '...sBs...', '...sls...', '...sss...', '....d....', '...sds...', '..s.d.s..', '.s..d..s.', '.s.....s.'],
    colors: { a: '#e6edf2', s: '#aeb9c2', l: '#dfe7ec', B: '#5aa8ff', d: '#5a6772' },
  },
  medkit: {
    rows: ['....hhhh....', '...h....h...', '.wwwwwwwwww.', '.wwwwggwwww.', '.wwwwggwwww.', '.wwggggggww.', '.wwggggggww.', '.wwwwggwwww.', '.wwwwggwwww.', '.eeeeeeeeee.'],
    colors: { h: '#8a949a', w: '#f1f4ee', g: '#3fbf62', e: '#b9c0b6' },
  },
  ammo: {
    rows: ['..y.y.y.y.y...', '..y.y.y.y.y...', '..c.c.c.c.c...', 'oooooooooooooo', 'oOOOOOOOOOOOOo', 'oOkkOOOOOOkkOo', 'oOOOOOOOOOOOOo', 'oooooooooooooo', 'dddddddddddddd'],
    colors: { y: '#ffd36b', c: '#c89a3a', o: '#4d5a36', O: '#75874c', k: '#22281a', d: '#3a4428' },
  },
  radio: {
    rows: ['..........a.', '.........a..', '.........a..', '........a...', '........a...', '.......a....', '.rrrrrrrrr..', '.rRRRRRRRr..', '.rRkkkRlRr..', '.rRkkkRRRr..', '.rRkkkRlRr..', '.rRRRRRRRr..', '.ddddddddd..'],
    colors: { a: '#e6edf2', r: '#3b4038', R: '#667060', k: '#1c201a', l: '#ffb84a', d: '#2a2e28' },
  },
};

/** 군용 물건: 0 = 탄약 궤짝, 1 = 버려진 군용 가방 */
const PROP_ART: readonly Art[] = [
  {
    rows: ['pppppppppppppppp', 'pPPPPPPPPPPPPPPp', 'pppppppppppppppp', 'pPPPPPPPPPPPPPPp', 'pPPsPPPPPPPPsPPp', 'pPPsPPPyyPPPsPPp', 'pPPsPPPyyPPPsPPp', 'pPPsPPPPPPPPsPPp', 'pPPPPPPPPPPPPPPp', 'pppppppppppppppp', 'dddddddddddddddd'],
    colors: { p: '#5c4a2c', P: '#927747', s: '#2e3424', y: '#e8c04a', d: '#3d3120' },
  },
  {
    rows: ['....ssssss....', '...s......s...', '..gggggggggg..', '.gGGGGGGGGGGg.', '.gGGgGGGGgGGg.', '.gGGgGGGGgGGg.', '.gGGGGbbGGGGg.', '.gGGGGGGGGGGg.', '.gGGGGGGGGGGg.', '..gggggggggg..', '..dddddddddd..'],
    colors: { g: '#48543a', G: '#6c7b52', s: '#2c3324', b: '#c8b070', d: '#313a27' },
  },
];

const CRATE_COLORS = { m: '#3f5a3a', M: '#64875a', t: '#4b6a44', T: '#7da367', k: '#2a3a26', w: '#e9efe2', d: '#2b3d28' };
const CRATE_LID: Art = { rows: ['.tttttttttttttttt.', 'tTTTTTTTTTTTTTTTTt', 'tTTTTTTTwwTTTTTTTt', 'tttttttttttttttttt'], colors: CRATE_COLORS };
const CRATE_BODY: Art = {
  rows: ['mmmmmmmmmmmmmmmmmm', 'mMMMMMMMMMMMMMMMMm', 'mMMkMMMMwwMMMMkMMm', 'mMMkMMMwwwwMMMkMMm', 'mMMkMMMMwwMMMMkMMm', 'mMMkMMMMMMMMMMkMMm', 'mMMMMMMMMMMMMMMMMm', 'mmmmmmmmmmmmmmmmmm', 'dddddddddddddddddd'],
  colors: CRATE_COLORS,
};

/** 낙하산의 덮개: 반원 돔에 세로 줄무늬 */
function canopyArt(): Art {
  const [w, h] = [28, 11];
  const rows: string[] = [];
  for (let y = 0; y < h; y++) {
    const half = Math.round((w / 2) * Math.sqrt(1 - ((h - 1 - y) / h) ** 2));
    let row = '';
    for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - w / 2;
      row += Math.abs(dx) > half ? '.' : y === h - 1 && Math.floor(x / 2) % 2 ? '.' : Math.floor((x + 2) / 4) % 2 ? 'c' : 'C';
    }
    rows.push(row);
  }
  return { rows, colors: { c: '#8d9a6a', C: '#dfe3d0' } };
}

interface Baked { c: HTMLCanvasElement; w: number; h: number }
const baked = new Map<Art, Baked>();
const OUTLINE = '#0a0f15';

/** 문자 그림을 굽는다. 그림 둘레에 한 픽셀의 검은 테를 두른다 */
function bake(art: Art): Baked {
  let b = baked.get(art);
  if (b) return b;
  const h = art.rows.length + 2;
  const w = art.rows[0].length + 2;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const at = (x: number, y: number): string | undefined => art.colors[art.rows[y]?.[x] ?? '.'];
  for (let y = -1; y <= art.rows.length; y++) {
    for (let x = -1; x <= art.rows[0].length; x++) {
      const color = at(x, y) ?? (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1) ? OUTLINE : null);
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x + 1, y + 1, 1, 1);
    }
  }
  b = { c, w, h };
  baked.set(art, b);
  return b;
}

let canopy: Art | null = null;

/** 그림을 붙인다. (x, y) = 밑변의 가운데 */
function stamp(ctx: Ctx, art: Art, x: number, y: number, squash = 1): void {
  const b = bake(art);
  const h = Math.max(PX, snap(b.h * PX * squash));
  ctx.drawImage(b.c, snap(x) - snap((b.w * PX) / 2), snap(y) - h, b.w * PX, h);
}

// ─── 연출 ───────────

interface Note { x: number; y: number; text: string; color: string; size: number; life: number; wait: number }
/** 퍼지거나(grow) 모여드는(!grow) 고리 */
interface Ping { x: number; y: number; r: number; rgb: string; life: number; max: number; wait: number; grow: boolean }
/** 열린 상자: 솟는 빛과 남은 상자 */
interface Burst { x: number; y: number; life: number }
/** 땅에 닿은 뒤: 내려앉는 낙하산이나 떠나는 운반 드론 */
interface Leave { x: number; y: number; indoor: boolean; life: number }

export class SupplyFx {
  private notes: Note[] = [];
  private pings: Ping[] = [];
  private bursts: Burst[] = [];
  private leaves: Leave[] = [];
  /** 부른 상자가 실내의 것인가 (땅에 닿는 이벤트에는 없다) */
  private called: { x: number; y: number; indoor: boolean }[] = [];
  /** 폭격의 자리 (끝난 뒤에도 그림자가 화면 밖으로 날아가게 이어 간다) */
  private strike: { x: number; y: number; dir: number; t: number } | null = null;

  constructor(private readonly kit: FxKit) {}

  reset(): void {
    this.notes.length = this.pings.length = this.bursts.length = this.leaves.length = this.called.length = 0;
    this.strike = null;
  }

  counts() {
    return { supplyNotes: this.notes.length, supplyPings: this.pings.length, supplyBursts: this.bursts.length, supplyLeaves: this.leaves.length, strike: this.strike ? 1 : 0 };
  }

  private note(x: number, y: number, text: string, color: string, wait = 0, size = 17): void {
    if (this.notes.length >= MAX_NOTES) this.notes.shift();
    this.notes.push({ x, y, text, color, size, life: NOTE_SEC, wait });
  }

  private ping(x: number, y: number, r: number, rgb: string, life: number, wait = 0, grow = true): void {
    if (this.pings.length >= MAX_PINGS) this.pings.shift();
    this.pings.push({ x, y, r, rgb, life, max: life, wait, grow });
  }

  handle(ev: GameEvent): void {
    const kit = this.kit;
    const calm = visualSettings().reduceMotion;
    switch (ev.type) {
      case 'propBroken': {
        // 궤짝은 판자, 가방은 천 조각이 튄다
        const colors = ev.look === 0 ? ['#927747', '#5c4a2c', '#e8c04a'] : ['#6c7b52', '#48543a', '#c8b070'];
        kit.burst(ev.x, ev.y - 6, { n: 10, colors, speed: [60, 210], life: [0.4, 0.8], size: ev.look === 0 ? [PX * 3, PX * 2, PX] : [PX * 2, PX, PX * 2], hop: 170, layer: 'ground' });
        kit.smoke(ev.x, ev.y - 8, 14, 0.45, '#b9a98a', 0.3);
        kit.ring(ev.x, ev.y, 34, 0.25, '233, 220, 190', 4);
        break;
      }
      case 'supplyPicked': {
        const tone = TONE[ev.kind];
        this.note(ev.x, ev.y - 34, SUPPLIES[ev.kind].name, tone.text);
        kit.flash(ev.x, ev.y - 8, 20, 0.12, '#ffffff');
        if (ev.kind === 'beacon') {
          // 멀리 퍼지는 신호 뒤에 분대로 모여드는 고리
          this.ping(ev.x, ev.y, 900, tone.rgb, 0.6);
          if (!calm) for (const wait of [0.18, 0.36]) this.ping(ev.x, ev.y, 520, tone.rgb, 0.45, wait, false);
        } else if (ev.kind === 'medkit') {
          this.ping(ev.x, ev.y, 120, tone.rgb, 0.5);
          kit.burst(ev.x, ev.y - 10, { n: 8, colors: ['#6cf08a', '#f1f4ee'], speed: [30, 90], life: [0.4, 0.7], angle: -Math.PI / 2, spread: 1.6 });
        } else if (ev.kind === 'ammo') {
          this.ping(ev.x, ev.y, 100, tone.rgb, 0.4);
          kit.burst(ev.x, ev.y - 8, { n: 12, colors: ['#ffd36b', '#c89a3a'], speed: [50, 160], life: [0.4, 0.75], size: [PX, PX * 2], hop: 210, layer: 'ground' });
        } else {
          // 무전: 머리 위로 세 번 퍼지는 전파
          for (const wait of [0, 0.14, 0.28]) this.ping(ev.x, ev.y - 20, 70, tone.rgb, 0.4, wait);
          this.note(ev.x, ev.y - 54, '폭격 요청', '#ffffff', 0.25, 14);
        }
        break;
      }
      case 'airdropCalled':
        if (this.called.length >= 4) this.called.shift();
        this.called.push({ x: ev.x, y: ev.y, indoor: ev.indoor });
        break;
      case 'airdropLanded': {
        const i = this.called.findIndex((c) => c.x === ev.x && c.y === ev.y);
        const indoor = i >= 0 ? this.called.splice(i, 1)[0].indoor : false;
        if (this.leaves.length >= MAX_LEAVES) this.leaves.shift();
        this.leaves.push({ x: ev.x, y: ev.y, indoor, life: LEAVE_SEC });
        kit.ring(ev.x, ev.y, indoor ? 40 : 64, 0.4, '214, 200, 170', 5);
        kit.burst(ev.x, ev.y, { n: indoor ? 6 : 14, colors: ['#b9a98a', '#8d7f66'], speed: [50, 150], life: [0.3, 0.6], size: [PX * 2, PX], hop: 60, layer: 'ground' });
        for (const dx of [-18, 18]) kit.smoke(ev.x + dx, ev.y, 14, 0.6, '#b9a98a', 0.3, dx * 1.5, -8);
        if (!calm && !indoor) kit.shake = Math.max(kit.shake, 0.06);
        break;
      }
      case 'supplyOpened': {
        if (this.bursts.length >= MAX_BURSTS) this.bursts.shift();
        this.bursts.push({ x: ev.x, y: ev.y, life: BURST_SEC });
        kit.flash(ev.x, ev.y - 14, 34, 0.18, '#fff6d0');
        kit.ring(ev.x, ev.y, 90, 0.5, GOLD, 7);
        kit.burst(ev.x, ev.y - 16, { n: 16, colors: ['#ffd66e', '#fff6d0'], speed: [80, 260], life: [0.4, 0.8], angle: -Math.PI / 2, spread: 1.5, streak: 2, important: true });
        // 뚜껑이 튀어 오른다
        kit.particle({ x: ev.x, y: ev.y - 20, vx: 40, vy: -10, z: 4, vz: 260, gravity: 520, life: 0.9, size: PX * 4, color: '#7da367', layer: 'air' }, true);
        if (ev.gains.length === 0) this.note(ev.x, ev.y - 46, SUPPLIES.medkit.name, TONE.medkit.text);
        // 오른 것의 이름이 하나씩 떠오른다
        ev.gains.forEach((g, i) => this.note(ev.x, ev.y - 46, `${TACTICS[g.id].name} ${g.rank}단계`, '#ffe9a8', i * 0.42, 18));
        break;
      }
      default:
        break;
    }
  }

  update(dt: number): void {
    for (const list of [this.notes, this.pings] as { life: number; wait: number }[][]) {
      let w = 0;
      for (const it of list) {
        if (it.wait > 0) it.wait -= dt;
        else it.life -= dt;
        if (it.life > 0) list[w++] = it;
      }
      list.length = w;
    }
    for (const list of [this.bursts, this.leaves] as { life: number }[][]) {
      let w = 0;
      for (const it of list) if ((it.life -= dt) > 0) list[w++] = it;
      list.length = w;
    }
    // 폭격이 끝난 뒤에도 그림자는 화면 밖으로 날아간다
    if (this.strike && (this.strike.t += dt) > SUPPLY.radio.sec + 0.7) this.strike = null;
  }

  /** 적 아래: 군용 물건, 바닥의 빛, 떨어질 자리 */
  drawUnder(ctx: Ctx, state: RunState, at: number, inView: InView): void {
    const run = state.shift!.supply;
    const calm = visualSettings().reduceMotion;
    for (const p of run.props) {
      if (!inView(p.x, p.y, 40)) continue;
      const beat = calm ? 0.5 : 0.5 + 0.5 * Math.sin(at * 3 + p.id);
      groundGlow(ctx, p.x, p.y + 2, 24, '233, 220, 190', 0.1 + 0.08 * beat);
      stamp(ctx, PROP_ART[p.look], p.x, p.y + 12);
      // 부술 수 있다는 표시: 이따금 반짝이는 모서리
      if (!calm && Math.floor(at * 1.5 + p.id * 0.37) % 3 === 0) sparkle(ctx, p.x + 12, p.y - 10, '#ffffff');
    }
    for (const it of run.items) {
      if (!inView(it.x, it.y, 60)) continue;
      const beat = calm ? 0.5 : 0.5 + 0.5 * Math.sin(at * 4 + it.id);
      groundGlow(ctx, it.x, it.y + 6, 22 + 3 * beat, TONE[it.kind].rgb, 0.22 + 0.14 * beat);
    }
    for (const d of run.drops) {
      if (!inView(d.x, d.y, 80)) continue;
      if (d.fall > 0) dropMark(ctx, d, at);
      else groundGlow(ctx, d.x, d.y + 4, 34 + (calm ? 0 : 4 * Math.sin(at * 4)), GOLD, d.open < 0 ? 0.24 : 0.4);
    }
  }

  /** 적 위, 대원 아래: 물건, 보급 상자, 폭격기 그림자, 탄약 표시 */
  drawMid(ctx: Ctx, state: RunState, at: number, inView: InView): void {
    const run = state.shift!.supply;
    const calm = visualSettings().reduceMotion;
    for (const it of run.items) {
      if (!inView(it.x, it.y, 80)) continue;
      const tone = TONE[it.kind];
      const bob = calm ? 0 : Math.round(Math.sin(at * 3 + it.id) * 2) * PX;
      lightColumn(ctx, it.x, it.y, 56, tone.rgb, 0.3);
      stamp(ctx, ITEM_ART[it.kind], it.x, it.y + 8 - bob);
      // 불빛: 신호기의 파란 등, 무전기의 호박색 등
      if (it.kind === 'beacon' && Math.floor(at * 5 + it.id) % 2 === 0) sparkle(ctx, it.x, it.y - 22 - bob, '#bfe0ff');
      if (!calm) orbitSpecks(ctx, it.x, it.y + 6, 24, at * 2 + it.id, tone.text);
    }
    for (const b of this.bursts) if (inView(b.x, b.y, 200)) drawBurst(ctx, b, calm);
    for (const d of run.drops) if (inView(d.x, d.y, d.fall > 0 ? FALL_H + 120 : 80)) drawDrop(ctx, d, at, calm);
    for (const l of this.leaves) if (inView(l.x, l.y, 240)) drawLeave(ctx, l, at);
    this.drawPings(ctx);
    if (run.freeAmmo > 0) drawFreeAmmo(ctx, state, run.freeAmmo, at, calm);
    this.drawStrike(ctx, state);
  }

  /** 대원 위: 이름표 */
  drawTop(ctx: Ctx): void {
    const calm = visualSettings().reduceMotion;
    for (const n of this.notes) {
      if (n.wait > 0) continue;
      const k = 1 - n.life / NOTE_SEC;
      ctx.globalAlpha = Math.min(1, n.life * 3, k * 8 + 0.2);
      drawLabel(ctx, n.text, snap(n.x), snap(n.y - (calm ? 12 : 34 * (1 - (1 - k) ** 2))), n.size, n.color);
    }
    ctx.globalAlpha = 1;
  }

  private drawPings(ctx: Ctx): void {
    for (const p of this.pings) {
      if (p.wait > 0) continue;
      const k = 1 - p.life / p.max;
      const r = p.r * (p.grow ? 0.08 + 0.92 * Math.sqrt(k) : 1 - 0.9 * k * k);
      const a = p.grow ? 1 - k : Math.min(1, k * 3);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(2, r), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${p.rgb}, ${(0.3 * a).toFixed(2)})`;
      ctx.lineWidth = p.grow ? 12 * (1 - k) + 2 : 8;
      ctx.stroke();
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.7 * a).toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  /** 폭격: 세 대의 폭격기 그림자가 쓸고 가는 쪽으로 화면을 가로지른다. 폭발은 shiftFx 가 그린다 */
  private drawStrike(ctx: Ctx, state: RunState): void {
    const live = state.shift!.supply.strike;
    if (live) this.strike = { x: live.x, y: live.y, dir: live.dir, t: live.t };
    const k = this.strike;
    if (!k) return;
    const c = SUPPLY.radio;
    // 폭발이 일어나는 줄보다 조금 앞서 난다. 부르고 기다리는 동안에는 화면 밖에서 다가온다
    const front = -c.halfW + (k.t / c.sec) * c.halfW * 2 + 230;
    for (const [back, side] of [[0, 0], [150, -210], [150, 210]] as const) drawPlaneShadow(ctx, k.x + k.dir * (front - back), k.y + side, k.dir > 0 ? 0 : Math.PI, 104, 0.34);
  }
}

// ─── 그리기 도우미 ───────────

/** 바닥의 빛: 납작한 타원과 테 */
function groundGlow(ctx: Ctx, x: number, y: number, r: number, rgb: string, alpha: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(2)})`;
  ctx.fill();
  ctx.strokeStyle = `rgba(${rgb}, ${Math.min(1, alpha * 2.4).toFixed(2)})`;
  ctx.lineWidth = 2;
  ctx.stroke();
}

/** 위로 솟는 빛줄기: 멀리서도 물건이 있는 줄 안다 */
function lightColumn(ctx: Ctx, x: number, y: number, h: number, rgb: string, alpha: number): void {
  const cx = snap(x);
  ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.4).toFixed(2)})`;
  ctx.fillRect(cx - PX * 3, snap(y - h), PX * 6, snap(h));
  ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(2)})`;
  ctx.fillRect(cx - PX, snap(y - h - 8), PX * 2, snap(h + 8));
}

function sparkle(ctx: Ctx, x: number, y: number, color: string): void {
  const [cx, cy] = [snap(x), snap(y)];
  ctx.fillStyle = color;
  ctx.fillRect(cx - PX * 2, cy - PX / 2, PX * 4, PX);
  ctx.fillRect(cx - PX / 2, cy - PX * 2, PX, PX * 4);
}

/** 물건 둘레를 도는 빛 알갱이 셋 */
function orbitSpecks(ctx: Ctx, x: number, y: number, r: number, turn: number, color: string): void {
  ctx.fillStyle = color;
  for (let i = 0; i < 3; i++) {
    const a = turn + (i / 3) * Math.PI * 2;
    ctx.fillRect(snap(x + Math.cos(a) * r) - PX / 2, snap(y + Math.sin(a) * r * 0.5 - (Math.sin(a) > 0 ? 0 : 4)) - PX / 2, PX, PX);
  }
}

/** 상자가 떨어질 자리: 호박색 점으로 두른 테와 짙어지는 그림자 */
function dropMark(ctx: Ctx, d: SupplyDrop, at: number): void {
  const k = 1 - d.fall / Math.max(0.01, d.total);
  ctx.globalAlpha = 0.1 + 0.25 * k;
  drawDisc(ctx, '#06090c', d.x, d.y + 4, 10 + 12 * k);
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(255, 214, 110, 0.8)';
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + at * 0.8;
    ctx.fillRect(snap(d.x + Math.cos(a) * 34) - PX, snap(d.y + 4 + Math.sin(a) * 17) - PX / 2, PX * 2, PX);
  }
}

/** 상자의 몸과 뚜껑. lift = 뚜껑이 들린 높이, seam = 틈새의 빛 */
function drawCrate(ctx: Ctx, x: number, y: number, lift: number, shiftX: number, seam: boolean): void {
  stamp(ctx, CRATE_BODY, x, y + 12);
  const top = y + 12 - (CRATE_BODY.rows.length + 1) * PX;
  if (seam) {
    ctx.fillStyle = '#fff2b0';
    ctx.fillRect(snap(x) - PX * 8, snap(top - lift) + PX, PX * 16, Math.max(PX, snap(lift)));
  }
  stamp(ctx, CRATE_LID, x + shiftX, top + PX * 2 - lift);
}

function drawDrop(ctx: Ctx, d: SupplyDrop, at: number, calm: boolean): void {
  if (d.fall > 0) {
    const k = 1 - d.fall / Math.max(0.01, d.total);
    if (d.indoor) {
      // 실내: 운반 드론이 줄에 매달아 내려놓는다
      const h = CARRY_H * (1 - k);
      ctx.fillStyle = '#10151a';
      ctx.fillRect(snap(d.x) - PX / 2, snap(d.y - h - 44), PX, 30);
      drawCrate(ctx, d.x, d.y - h, 0, 0, false);
      drawQuadcopter(ctx, d.x, d.y - h - 50, at, null, false);
      return;
    }
    const h = FALL_H * (1 - k);
    const sway = calm ? 0 : Math.sin(at * 2.2 + d.id) * 12 * (1 - k);
    const [cx, cy] = [d.x + sway * 0.3, d.y - h];
    canopy ??= canopyArt();
    const top = cy - 62;
    // 낙하산 줄
    ctx.strokeStyle = 'rgba(223, 227, 208, 0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const dx of [-26, -9, 9, 26]) {
      ctx.moveTo(d.x + sway + dx, top);
      ctx.lineTo(cx + dx * 0.3, cy - 8);
    }
    ctx.stroke();
    stamp(ctx, canopy, d.x + sway, top + PX);
    drawCrate(ctx, cx, cy, 0, 0, false);
    return;
  }
  if (d.open < 0) {
    // 닫힌 상자: 깜빡이는 등과 빛줄기
    lightColumn(ctx, d.x, d.y - 14, 84, GOLD, calm ? 0.3 : 0.24 + 0.12 * Math.sin(at * 5));
    drawCrate(ctx, d.x, d.y, 0, 0, false);
    if (Math.floor(at * 3) % 2 === 0) sparkle(ctx, d.x, d.y - 20, '#fff2b0');
    return;
  }
  // 여는 중: 뚜껑이 들썩이다 들린다
  const p = 1 - d.open / SUPPLY.airdrop.openSec;
  const rattle = calm ? 0 : (Math.floor(at * 26) % 2) * PX;
  const lift = p < 0.6 ? rattle : rattle + ((p - 0.6) / 0.4) * 12;
  lightColumn(ctx, d.x, d.y - 14, 84 + 40 * p, GOLD, 0.3 + 0.3 * p);
  drawCrate(ctx, d.x, d.y, lift, calm ? 0 : (Math.floor(at * 19) % 3 - 1) * PX, true);
}

/** 열린 상자: 뚜껑 없는 상자에서 금빛 기둥이 솟았다가 가늘어진다 */
function drawBurst(ctx: Ctx, b: Burst, calm: boolean): void {
  const k = 1 - b.life / BURST_SEC;
  const fade = Math.min(1, b.life * 2.5);
  const h = calm ? 150 : 60 + 200 * (1 - (1 - Math.min(1, k * 3)) ** 2);
  const base = snap(b.y - 6);
  const cx = snap(b.x);
  for (const [w, a] of [[34, 0.14], [20, 0.24], [6, 0.7]] as const) {
    const ww = snap(w * (1 - 0.6 * k));
    ctx.fillStyle = `rgba(${w === 6 ? '255, 250, 225' : GOLD}, ${(a * fade).toFixed(2)})`;
    ctx.fillRect(cx - ww / 2, base - snap(h), Math.max(PX, ww), snap(h));
  }
  ctx.globalAlpha = fade;
  stamp(ctx, CRATE_BODY, b.x, b.y + 12);
  ctx.fillStyle = '#fff2b0';
  ctx.fillRect(cx - PX * 8, snap(b.y + 12) - (CRATE_BODY.rows.length + 1) * PX, PX * 16, PX * 2);
  ctx.globalAlpha = 1;
}

/** 땅에 닿은 뒤: 낙하산은 옆으로 내려앉아 꺼지고, 운반 드론은 떠오르며 사라진다 */
function drawLeave(ctx: Ctx, l: Leave, at: number): void {
  const k = 1 - l.life / LEAVE_SEC;
  ctx.globalAlpha = Math.min(1, l.life * 3);
  if (l.indoor) drawQuadcopter(ctx, l.x + k * 60, l.y - 50 - k * k * 240, at, null, false);
  else {
    canopy ??= canopyArt();
    stamp(ctx, canopy, l.x + 14 + k * 26, l.y - 62 * (1 - k) ** 2 + 10, Math.max(0.25, 1 - 0.75 * k));
  }
  ctx.globalAlpha = 1;
}

/** 탄약 상자의 효과: 분대 둘레를 천천히 도는 탄 여덟. 남은 시간만큼만 밝다 */
function drawFreeAmmo(ctx: Ctx, state: RunState, left: number, at: number, calm: boolean): void {
  const n = 8;
  const lit = Math.ceil((left / SUPPLY.ammo.sec) * n);
  const { x, y } = state.player;
  const blink = left < 2 && Math.floor(at * 6) % 2 === 0;
  for (let i = 0; i < n; i++) {
    const a = (calm ? 0 : at * 0.7) + (i / n) * Math.PI * 2;
    const [cx, cy] = [snap(x + Math.cos(a) * 78), snap(y + 8 + Math.sin(a) * 46)];
    const on = i < lit && !blink;
    ctx.fillStyle = 'rgba(10, 12, 8, 0.6)';
    ctx.fillRect(cx - PX, cy - PX * 3, PX * 2, PX * 5);
    ctx.fillStyle = on ? 'rgba(200, 154, 58, 0.85)' : 'rgba(90, 80, 56, 0.6)';
    ctx.fillRect(cx - PX / 2, cy - PX, PX, PX * 2);
    ctx.fillStyle = on ? 'rgba(255, 226, 150, 0.9)' : 'rgba(120, 108, 80, 0.6)';
    ctx.fillRect(cx - PX / 2, cy - PX * 2, PX, PX);
  }
}
