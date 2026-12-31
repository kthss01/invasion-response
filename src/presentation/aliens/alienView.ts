// 외계인 표시: 외형·자세를 골라 미리 구운 칸을 한 번씩 그린다. 화면 아래쪽 개체가 앞에 오도록 y 순서로 그리고,
// 처치된 자리에는 쓰러지는 동작을 잠깐 남긴다. 시뮬레이션 상태와 난수는 건드리지 않는다.
import { PIXEL, type CrowdFamily } from '../../content/visuals';
import { isAirborne } from '../../simulation/gliders';
import { isGrabbing } from '../../simulation/infestation';
import type { Enemy, RunState } from '../../simulation/state';
import { flashes } from '../shift/crowd';
import { visualSettings } from '../visualSettings';
import { drawVanish, VANISH } from '../rivals/vanish';
import { hackersOf, healTarget, rivalAngle, rivalColumn, rivalStage, signalJammed } from '../rivals/choose';
import { DIRS, type AlienVariant } from './bake';
import { LOOKS } from './catalog';
import { chapterBossColumn, chooseColumn, chooseRow, chooseVariant, drawScale, glideLift, mindAim, rivalVariant } from './choose';
import { PSI_LIFT_HEIGHT, psiLiftOf } from '../enhanced/sources';
import { MindView } from './mindView';
import { TrooperView } from './trooperView';
import { AlienSheets } from './sheets';

/** 개체마다 앞 프레임에서 기억하는 것 */
interface Memory {
  kind: string;
  v: AlienVariant;
  x: number;
  y: number;
  row: number;
  scale: number;
  moving: boolean;
  /** 마지막으로 그린 프레임 번호 */
  seen: number;
  /** 갑주가 깨진 순간의 번쩍임이 끝나는 시간 */
  flashUntil: number;
}

/** 갑주가 깨지거나 숙주가 터질 때 튀는 조각 (표시 전용, id 로 방향을 정해 난수를 쓰지 않는다) */
interface Shard {
  x: number;
  y: number;
  angle: number;
  speed: number;
  t0: number;
  color: string;
}

interface Corpse {
  v: AlienVariant;
  x: number;
  y: number;
  row: number;
  scale: number;
  /** 쓰러지기 시작한 시뮬레이션 시간. 음수면 다음 프레임에 정한다 */
  t0: number;
  big: boolean;
}

const MAX_CORPSES = 70;
/** 강하체가 가장 높이 떴을 때 그림이 올라가는 높이 (월드 단위) */
const GLIDE_HEIGHT = 56;
/** 조각: 날아가는 시간(초), 동시 상한, 색(개수만큼 튄다) */
const SHARD = { life: 0.45, max: 48, armor: ['#8674a0', '#d6d2e4', '#5b4a6e', '#8674a0'], hatch: ['#d9cfae', '#ff8a8a', '#b8323c', '#d9cfae', '#ff8a8a', '#6b5f55'] };
/** 정면(화면 아래)을 보는 행 */
const FRONT = 2;
/** 쓰러짐: 장면 길이(초)와 사라지는 시간. 큰 적은 느리게 쓰러진다 */
const FALL = { frame: 0.09, hold: 0.75, fade: 0.35, bigSlow: 2.6 };

export class AlienView {
  readonly sheets = new AlienSheets();
  /** 교란된 대원 표시 (대원 몸을 그린 뒤 renderer 가 부른다) */
  readonly mind = new MindView();
  readonly troopers = new TrooperView();
  private memory = new Map<number, Memory>();
  private corpses: Corpse[] = [];
  private shards: Shard[] = [];
  private order: Enemy[] = [];
  private frame = 0;
  private lastTime = -1;
  private run: RunState | null = null;

  reset(): void {
    this.memory.clear();
    this.corpses.length = 0;
    this.shards.length = 0;
    this.mind.reset();
    this.troopers.reset();
    this.lastTime = -1;
  }

  dispose(): void {
    this.reset();
    this.sheets.dispose();
  }

  get corpseCount(): number {
    return this.corpses.length;
  }

  /** 처치 이벤트: 앞 프레임에 그 자리에 그렸던 개체를 찾아 쓰러지는 동작을 남긴다 (화면 밖이면 남기지 않음) */
  noteKill(kind: string, x: number, y: number): void {
    let best: Memory | null = null;
    let bestId = -1;
    let bestD = 48 * 48;
    for (const [id, m] of this.memory) {
      if (m.seen !== this.frame || m.kind !== kind) continue;
      const d = (m.x - x) ** 2 + (m.y - y) ** 2;
      if (d < bestD) {
        bestD = d;
        best = m;
        bestId = id;
      }
    }
    if (!best) return;
    this.memory.delete(bestId);
    if (this.corpses.length >= MAX_CORPSES) this.corpses.shift();
    this.corpses.push({ v: best.v, x, y, row: best.row, scale: best.scale, t0: -1, big: LOOKS[best.v.look].radius >= 24 });
  }

  /** 모든 적을 그린다. visible = 화면 근처인지, drawn = 그린 개체 알림(첫 조우 기록·덧그림용) */
  draw(ctx: CanvasRenderingContext2D, state: RunState, time: number, family: CrowdFamily, visible: (e: Enemy) => boolean, drawn: (e: Enemy) => void): void {
    if (state !== this.run) {
      this.run = state;
      this.reset();
    }
    this.sheets.begin();
    this.frame += 1;
    const advanced = time > this.lastTime;
    this.lastTime = time;
    this.drawCorpses(ctx, time);

    const list = this.order;
    list.length = 0;
    for (const e of state.enemies) if (e.alive && visible(e)) list.push(e);
    // 공중에 뜬 강하체는 땅의 적보다 앞에 그린다
    list.sort((a, b) => Number(a.glide !== undefined && isAirborne(a)) - Number(b.glide !== undefined && isAirborne(b)) || a.y - b.y || a.id - b.id);
    const breathe = !visualSettings().reduceMotion;
    const hackers = hackersOf(state);
    const jammed = signalJammed(state);
    for (const e of list) {
      const goal = hackers.get(e.id);
      const beacon = e.role === 'rival_beacon';
      const healId = e.rival ? healTarget(state, e) : -1;
      const v = e.rival
        ? rivalVariant(e, rivalStage(e, goal !== undefined, healId >= 0))
        : beacon
          ? rivalVariant(e, jammed ? 1 : 0)
          : chooseVariant(e, family, state.balance.infestation.host.warnTime, breathe);
      // 가장 가까운 활동 중 대원 (이동 규칙과 같은 대상, 표시용)
      let tx = state.player.x;
      let ty = state.player.y;
      let near = Infinity;
      for (const m of state.squad) {
        if (m.state !== 'active') continue;
        const d = Math.sqrt((m.x - e.x) ** 2 + (m.y - e.y) ** 2) - m.radius;
        if (d < near) {
          near = d;
          tx = m.x;
          ty = m.y;
        }
      }
      let angle = Math.atan2(ty - e.y, tx - e.x);
      // 옆으로 돌아가는 척후체는 달리는 쪽을 본다. 붙은 뒤에는 대원을 본다
      if (e.flankSide && e.moveAngle !== undefined && near - e.radius > 30) angle = e.moveAngle;
      if (e.drone && e.drone.repairingId >= 0) {
        // 고치는 드론은 기계를 본다 (앞 프레임에 그린 자리면 충분하다)
        const fix = this.memory.get(e.drone.repairingId);
        if (fix) angle = Math.atan2(fix.y - e.y, fix.x - e.x);
      }
      if (e.glide?.phase === 'air' && Math.abs(e.glide.tx - e.x) + Math.abs(e.glide.ty - e.y) > 4) angle = Math.atan2(e.glide.ty - e.y, e.glide.tx - e.x); // 내려앉을 곳을 본다
      if (e.brain && e.brain.mode !== 'chase') angle = Math.atan2(e.brain.dirY, e.brain.dirX);
      else if (e.ranged && e.ranged.mode === 'aim') angle = Math.atan2(e.ranged.dirY, e.ranged.dirX);
      // 돌파체: 돌진은 잠근 방향, 광분하면 노리는 대원 쪽
      const prey = e.breach && e.breach.target >= 0 ? state.squad[e.breach.target] : undefined;
      if (e.breach && e.breach.phase !== 'walk') angle = Math.atan2(e.breach.dirY, e.breach.dirX);
      else if (prey) angle = Math.atan2(prey.y - e.y, prey.x - e.x);
      const aim = mindAim(e);
      const victim = aim ? state.squad[aim.target] : undefined;
      if (victim) angle = Math.atan2(victim.y - e.y, victim.x - e.x); // 교란할 대원을 본다
      let m = this.memory.get(e.id);
      if (!m) {
        m = { kind: e.kind, v, x: e.x, y: e.y, row: -1, scale: 1, moving: e.speed > 0, seen: 0, flashUntil: -1 };
        this.memory.set(e.id, m);
      } else if (e.role === 'infector' && near - e.radius > 30) {
        // 번식체는 대원이 아니라 시민을 쫓는다: 움직인 쪽을 보고, 멈추거나 붙잡는 동안(밀려나도)에는 보던 쪽을 지킨다
        const [mx, my] = [e.x - m.x, e.y - m.y];
        if (!isGrabbing(e) && Math.abs(mx) + Math.abs(my) > 0.4) angle = Math.atan2(my, mx);
        else if (m.row >= 0) angle = (m.row / DIRS) * Math.PI * 2;
      }
      if (e.rival) angle = rivalAngle(e, tx, ty, e.x - m.x, e.y - m.y, healId >= 0 ? this.memory.get(healId) : undefined, goal) ?? (m.row >= 0 ? (m.row / DIRS) * Math.PI * 2 : angle);
      if (advanced && m.seen > 0) m.moving = Math.abs(e.x - m.x) + Math.abs(e.y - m.y) > 0.05;
      if (v.look === 'brute' && v.trim.stage && !m.v.trim.stage && m.v.look === 'brute' && m.seen === this.frame - 1) this.breakArmor(m, e, time);
      m.v = v;
      m.x = e.x;
      m.y = e.y;
      if (e.fixed) m.row = beacon ? 0 : FRONT; // 신호기는 0번이 앞이다 (rivals/devices.ts). 땅에 박힌 것은 돌아서지 않는다
      else if (!v.trim.frozen || m.row < 0) m.row = chooseRow(angle, m.row); // 굳은 것은 보던 쪽에 멈춘다
      m.scale = drawScale(e.radius, v.look);
      m.seen = this.frame;
      const tele = e.ranged ? state.balance.ranged[e.ranged.kind].telegraphTime : state.balance.boss.telegraphTime;
      const special = chapterBossColumn(e, v.look, state.balance);
      // 움직이지 않는 개체는 이동 동작 자리에 그려 둔 맥동을 되풀이한다
      const col = e.rival
        ? rivalColumn(e, LOOKS[v.look].frames, LOOKS[v.look].rate, time, m.moving, goal !== undefined)
        : special >= 0
          ? special
          : chooseColumn(e, v.look, time, near - e.radius, m.moving || e.fixed === true, tele);
      // 서 있을 때는 1px 오르내리며 숨 쉰다
      const air = isAirborne(e);
      let dy = !m.moving && !e.fixed && !air && breathe && col === 0 && Math.sin(time * 3.2 + e.id) > 0.2 ? -PIXEL.wuPerPx : 0;
      if (air) {
        const lift = glideLift(e, state.balance.glider.riseTime);
        this.airShadow(ctx, v, e.x, e.y, m.scale, lift);
        dy = -Math.round((lift * GLIDE_HEIGHT) / PIXEL.wuPerPx) * PIXEL.wuPerPx;
      } else if (e.psi?.liftLeft) {
        // 감응병의 정신 파열에 뜬 무리 (18 문서 6절): 그림자는 바닥에 남고 몸만 오른다
        const lift = psiLiftOf(e);
        this.airShadow(ctx, v, e.x, e.y, m.scale, lift * 0.5);
        dy = -Math.round((lift * PSI_LIFT_HEIGHT) / PIXEL.wuPerPx) * PIXEL.wuPerPx;
      }
      this.cell(ctx, v, col, m.row, e.x, e.y + dy, m.scale, (e.hitFlash > 0 || time < m.flashUntil) && (e.kind === 'boss' || !!e.elite || flashes(e.id)));
      drawn(e);
    }
    this.drawShards(ctx, time);
    if (this.memory.size > list.length * 2 + 64) for (const [id, m] of this.memory) if (m.seen !== this.frame) this.memory.delete(id);
  }

  /** 공중에 뜬 몸의 그림자: 땅에 남아 있고 높이 뜰수록 커지며 옅어진다 */
  private airShadow(ctx: CanvasRenderingContext2D, v: AlienVariant, x: number, y: number, scale: number, lift: number): void {
    const l = LOOKS[v.look];
    const p = PIXEL.wuPerPx;
    const rx = l.shadow[0] * scale * (1 + lift * 0.7);
    const ry = l.shadow[1] * scale * (1 + lift * 0.7);
    const cx = Math.round(x / p);
    const cy = Math.round(y / p + l.ground * scale);
    ctx.fillStyle = `rgba(0, 0, 0, ${0.46 - lift * 0.14})`;
    for (let j = -Math.floor(ry); j <= ry; j++) {
      const w = Math.round(rx * Math.sqrt(1 - (j / (ry + 0.5)) ** 2));
      ctx.fillRect((cx - w) * p, (cy + j) * p, (w * 2 + 1) * p, p);
    }
  }

  private breakArmor(m: Memory, e: Enemy, time: number): void {
    m.flashUntil = time + 0.04;
    this.burst(e.id, e.x, e.y - e.radius * 0.6, SHARD.armor, time);
  }

  /** 숙주가 터졌다: 쓰러지는 몸을 남기고 살색 조각을 튀긴다 (처치가 아니라 처치 이벤트가 없다) */
  noteHatch(id: number, x: number, y: number): void {
    this.noteKill('chaser', x, y);
    this.burst(id, x, y - 8, SHARD.hatch, this.lastTime);
  }

  private burst(id: number, x: number, y: number, colors: readonly string[], time: number): void {
    if (visualSettings().reduceMotion) return;
    for (let i = 0; i < colors.length && this.shards.length < SHARD.max; i++) {
      this.shards.push({ x, y, angle: id * 2.4 + (i * Math.PI * 2) / colors.length, speed: 70 + ((id * 7 + i * 13) % 5) * 9, t0: time, color: colors[i] });
    }
  }

  private drawShards(ctx: CanvasRenderingContext2D, time: number): void {
    if (this.shards.length === 0) return;
    const p = PIXEL.wuPerPx;
    let keep = 0;
    for (const s of this.shards) {
      const t = time - s.t0;
      if (t < 0 || t >= SHARD.life) continue;
      this.shards[keep++] = s;
      const k = t / SHARD.life;
      const d = s.speed * t * (1 - k * 0.4);
      // 위로 튀었다가 떨어진다
      const x = Math.round((s.x + Math.cos(s.angle) * d) / p) * p;
      const y = Math.round((s.y + Math.sin(s.angle) * d * 0.7 - Math.sin(k * Math.PI) * 14) / p) * p;
      const w = Math.floor(t * 20) % 2 ? 2 : 3;
      ctx.fillStyle = '#07070c';
      ctx.fillRect(x - p, y - p, (w + 2) * p, (7 - w) * p);
      ctx.fillStyle = s.color;
      ctx.fillRect(x, y, w * p, (5 - w) * p);
    }
    this.shards.length = keep;
  }

  private drawCorpses(ctx: CanvasRenderingContext2D, time: number): void {
    if (this.corpses.length === 0) return;
    let keep = 0;
    for (const c of this.corpses) {
      if (c.t0 < 0) c.t0 = time;
      if (c.v.look.startsWith('rival_') && c.v.look !== 'rival_beacon') {
        // 응답회는 시신을 남기지 않는다: 무릎을 꿇고 연막과 함께 사라진다 (계획 12 의 2.2)
        const t = time - c.t0;
        if (t >= VANISH.end) continue;
        this.corpses[keep++] = c;
        ctx.globalAlpha = Math.max(0, Math.min(1, (VANISH.gone - t) / VANISH.fade));
        if (ctx.globalAlpha > 0) this.cell(ctx, c.v, LOOKS[c.v.look].frames + 4 + Math.min(2, Math.floor(t / VANISH.frame)), c.row, c.x, c.y, c.scale, t < 0.03);
        ctx.globalAlpha = 1;
        drawVanish(ctx, c.x, c.y, LOOKS[c.v.look].radius, t);
        continue;
      }
      const k = c.big ? FALL.bigSlow : 1;
      const t = (time - c.t0) / k;
      const left = FALL.hold + FALL.fade - t;
      if (left <= 0) continue;
      this.corpses[keep++] = c;
      const f = LOOKS[c.v.look].frames + 4 + Math.min(2, Math.floor(t / FALL.frame));
      ctx.globalAlpha = Math.min(1, left / FALL.fade) * 0.9;
      this.cell(ctx, c.v, f, c.row, c.x, c.y, c.scale, t < 0.03);
    }
    this.corpses.length = keep;
    ctx.globalAlpha = 1;
  }

  private cell(ctx: CanvasRenderingContext2D, v: AlienVariant, col: number, row: number, x: number, y: number, scale: number, flash: boolean): void {
    const got = this.sheets.want(v, col, row, flash);
    const n = got.cell;
    if (got.bw === 0) return;
    const k = PIXEL.wuPerPx * scale;
    ctx.drawImage(got.image, got.col * n + got.bx, got.row * n + got.by, got.bw, got.bh, x + (got.bx - n / 2) * k, y + (got.by - n / 2) * k, got.bw * k, got.bh * k);
  }
}
