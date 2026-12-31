// 뱀서 전환의 전장 효과: 조각, 분대 레벨 상승, 지원 화기의 폭발과 진화(나머지는 tacticFx.ts), 줍는 물건(supplyView.ts), 무리 위에 다시 그리는 위험 예고.
// 렌더러는 이 클래스의 메서드만 부르고, state.shift 가 없는 런에서는 아무것도 그리지 않는다.
// 상태와 이벤트를 읽기만 한다. 그라데이션은 쓰지 않는다 (docs/architecture/04-performance.md "첫 사용 끊김").
import { COLORS } from '../../content/content';
import { COMBOS, TACTICS } from '../../content/survivorShift';
import { CLASS_COLORS, PIXEL } from '../../content/visuals';
import type { GameEvent, RunState, TacticBlastSource } from '../../simulation/state';
import { drawDisc, drawLabel } from '../fx/bake';
import type { Callouts } from '../fx/callout';
import { CommandFx } from '../fx/commandFx';
import type { FxKit } from '../fx/kit';
import { SquadSkillFx } from '../fx/squadSkillFx';
import { fxRand } from '../fx/rand';
import { visualSettings } from '../visualSettings';
import { TACTIC_DIM, crowd } from './crowd';
import { SupplyFx } from './supplyView';
import { TacticFx } from './tacticFx';
import { noteTacticFired } from './tacticPulse';
import { drawIdleShards, drawPulledShards, SHIFT_BLUE } from './shardView';

const PX = PIXEL.wuPerPx;
const snap = (v: number): number => Math.round(v / PX) * PX;
type InView = (x: number, y: number, m: number) => boolean;

/** 연출 길이(초)와 동시 상한 [잠정] */
const LEVEL_SEC = 1.1;
const BLAST_SEC = 0.34;
const BOMB_SEC = 0.5;
const POP_SEC = 0.16;
const COMBO_SEC = 1.8;
const MAX_BLASTS = 36;
const MAX_POPS = 24;
const MAX_WAVES = 8;
const WAVE_SEC = 0.45;
const GOLD = '255, 214, 110';
const ABSORB_SEC = 0.2;
const RELOAD_SEC = 0.45;
const HEAL_SEC = 0.8;
const MAX_MOTES = 60;

interface Timed {
  x: number;
  y: number;
  life: number;
}
/** 폭발: he = 포탄·지뢰·미사일·미끼, fire = 소이탄이 번지는 불, bomb = 폭격 */
interface Blast extends Timed {
  r: number;
  max: number;
  look: 'he' | 'fire' | 'bomb';
  /** 파편이 튀는 방향을 정하는 값 */
  seed: number;
}
/** 작은 폭발: 드론의 탄과 이어 터짐. 아주 많이 나오므로 원판 하나로만 그린다 */
interface Pop extends Timed {
  r: number;
  ring: boolean;
}
/** 퍼지는 고리. dust = 충격 수류탄의 폭압 (흙먼지), 아니면 보스가 무리를 밀어내는 파동 */
interface Wave extends Timed {
  r: number;
  dust: boolean;
}
interface Mote extends Timed {
  vx: number;
  vy: number;
}

function age(list: Timed[], dt: number): void {
  let w = 0;
  for (const it of list) if ((it.life -= dt) > 0) list[w++] = it;
  list.length = w;
}

/** 두 겹 원: 검은 테 위에 색 */
function ringStroke(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string, width: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

export class ShiftFx {
  private level: (Timed & { text: string }) | null = null;
  private combo: (Timed & { text: string; line: string }) | null = null;
  private blasts: Blast[] = [];
  private pops: Pop[] = [];
  private waves: Wave[] = [];
  private motes: Mote[] = [];
  private seed = 0;
  private readonly tactic: TacticFx;
  private readonly supply: SupplyFx;
  /** 뱀서 전환이 켜진 런을 그리고 있는가 (renderer.ts 가 예전 충격파 고리를 겹쳐 그리지 않게) */
  on = false;
  /** 대원 index → 조각을 흡수한 빛, 장전을 마친 빛, 회복 십자의 남은 시간 */
  private absorb = new Map<number, number>();
  private loaded = new Map<number, number>();
  private heal = 0;
  private wasReloading = new Map<number, boolean>();
  /** 분대 고유 스킬과 지휘 명령 (18 문서 2·4절) */
  private readonly squadSkill: SquadSkillFx;
  private readonly command: CommandFx;

  constructor(private readonly kit: FxKit, private readonly callouts: Callouts) {
    this.tactic = new TacticFx(kit);
    this.supply = new SupplyFx(kit);
    this.squadSkill = new SquadSkillFx(kit, callouts);
    this.command = new CommandFx(kit, callouts);
  }

  reset(): void {
    this.tactic.reset();
    this.supply.reset();
    this.on = false;
    this.squadSkill.reset();
    this.command.reset();
    this.level = this.combo = null;
    this.blasts.length = this.pops.length = this.waves.length = this.motes.length = 0;
    this.absorb.clear();
    this.loaded.clear();
    this.wasReloading.clear();
    this.heal = 0;
  }

  /** 검증용: 지금 떠 있는 연출 수 */
  counts() {
    return { level: this.level ? 1 : 0, combo: this.combo ? 1 : 0, blasts: this.blasts.length, pops: this.pops.length, waves: this.waves.length, motes: this.motes.length, ...this.tactic.counts(), ...this.supply.counts(), ...this.squadSkill.counts(), ...this.command.counts() };
  }

  handle(events: readonly GameEvent[]): void {
    for (const ev of events) {
      this.tactic.handle(ev);
      this.supply.handle(ev);
      this.command.handle(ev);
      noteTacticFired(ev);
      if (this.squadSkill.handle(ev)) continue; // 분대 스킬의 폭발은 그쪽 그림으로
      switch (ev.type) {
        case 'shardPicked':
          this.absorb.set(ev.index, ABSORB_SEC);
          if (this.motes.length < MAX_MOTES) this.motes.push({ x: ev.x, y: ev.y, vx: (fxRand() - 0.5) * 70, vy: -40 - fxRand() * 60, life: 0.28 });
          break;
        case 'squadLevelUp':
          this.level = { x: ev.x, y: ev.y, life: LEVEL_SEC, text: `분대 레벨 ${ev.level}` };
          for (let i = 0; i < 16 && this.motes.length < MAX_MOTES; i++) {
            const a = (i / 16) * Math.PI * 2;
            this.motes.push({ x: ev.x + Math.cos(a) * 40, y: ev.y + Math.sin(a) * 26, vx: Math.cos(a) * 150, vy: Math.sin(a) * 100 - 60, life: 0.55 });
          }
          break;
        case 'tacticPicked':
          if (this.level) this.level.life = LEVEL_SEC;
          else this.level = { x: 0, y: 0, life: LEVEL_SEC, text: '' };
          this.level.text = `${TACTICS[ev.id].name} ${ev.rank}단계`;
          break;
        case 'tacticCombo':
          this.evolve(ev.x, ev.y, COMBOS[ev.id].name, COMBOS[ev.id].line);
          break;
        case 'tacticBlast':
          this.blast(ev.x, ev.y, ev.radius, ev.src);
          break;
        case 'pulse': // 충격 수류탄
          if (this.waves.length >= MAX_WAVES) this.waves.shift();
          this.waves.push({ x: ev.x, y: ev.y, r: ev.radius, life: WAVE_SEC, dust: true });
          this.kit.flash(ev.x, ev.y, 26, 0.1, '#fff1cf');
          break;
        case 'hordeShock': // 보스가 흔들려 무리가 밀려나는 파동 (결정 98)
          if (this.waves.length >= MAX_WAVES) this.waves.shift();
          this.waves.push({ x: ev.x, y: ev.y, r: ev.radius, life: WAVE_SEC, dust: false });
          break;
        case 'tacticHeal':
          this.heal = HEAL_SEC;
          break;
        default:
          break;
      }
    }
  }

  /** 폭발 하나. 출처마다 크기와 곁들이는 것(파편·연기·그을음·흔들림)이 다르다 */
  private blast(x: number, y: number, r: number, src: TacticBlastSource): void {
    const kit = this.kit;
    if (src === 'droneShell' || src === 'chain') {
      if (this.pops.length >= MAX_POPS) this.pops.shift();
      this.pops.push({ x, y, r, life: POP_SEC, ring: src === 'chain' });
      return;
    }
    const look = src === 'fire' ? 'fire' : src === 'bomb' ? 'bomb' : 'he';
    const max = look === 'bomb' ? BOMB_SEC : BLAST_SEC;
    if (this.blasts.length >= MAX_BLASTS) this.blasts.shift();
    this.blasts.push({ x, y, r, life: max, max, look, seed: (this.seed = (this.seed + 1) % 97) });
    const few = this.blasts.length <= 8; // 한꺼번에 여럿이 터지면 앞의 몇 개만 파편과 연기를 낸다
    if (look === 'fire') {
      kit.decal(x, y, r * 0.9, '#17110c', 0.42, 11); // 불이 꺼진 뒤에 남는 그을음
      if (few) kit.burst(x, y, { n: 8, colors: ['#ff8a3a', '#ffe08a'], speed: [60, 200], life: [0.25, 0.5], hop: 120 });
      return;
    }
    if (few || look === 'bomb') {
      kit.decal(x, y, r * 0.55, '#14100c', 0.36);
      kit.burst(x, y, { n: look === 'bomb' ? 7 : 5, colors: ['#2a2622', '#8d7f66', '#ffc36b'], speed: [90, 260], life: [0.35, 0.7], size: [PX * 2, PX], hop: 200, layer: 'ground' });
      kit.smoke(x, y - r * 0.2, r * 0.35, 0.8, '#3a3632', 0.3);
    }
    if (!visualSettings().reduceMotion) kit.shake = Math.max(kit.shake, look === 'bomb' ? 0.16 : src === 'well' ? 0.08 : src === 'missile' ? 0.025 : 0.045);
  }

  /** 진화: 금빛 섬광과 고리, 크게 뜨는 이름 */
  private evolve(x: number, y: number, name: string, line: string): void {
    const kit = this.kit;
    this.combo = { x, y, life: COMBO_SEC, text: `진화: ${name}`, line };
    kit.flash(x, y, 64, 0.2, '#fff1b8');
    for (const [t, r] of [[0, 170], [0.14, 320]] as const) kit.later(t, () => kit.ring(x, y, r, 0.6, GOLD, 9));
    kit.burst(x, y, { n: 24, colors: ['#ffd66e', '#fff6d0', '#e0a030'], speed: [120, 380], life: [0.5, 1], streak: 2, important: true });
    if (!visualSettings().reduceMotion) kit.shake = Math.max(kit.shake, 0.1);
  }

  /** 무장 드론의 몸 (renderer.ts drawOrbit 이 부른다) */
  drawDrones(ctx: CanvasRenderingContext2D, state: RunState, drones: readonly { x: number; y: number }[], at: number): void {
    this.tactic.drawDrones(ctx, state, drones, at);
  }

  update(dt: number): void {
    this.tactic.update(dt);
    this.supply.update(dt);
    this.squadSkill.update(dt);
    this.command.update(dt);
    if (this.level && (this.level.life -= dt) <= 0) this.level = null;
    if (this.combo && (this.combo.life -= dt) <= 0) this.combo = null;
    age(this.blasts, dt);
    age(this.pops, dt);
    age(this.waves, dt);
    age(this.motes, dt);
    for (const m of this.motes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
    }
    for (const map of [this.absorb, this.loaded]) for (const [k, v] of map) if (v <= dt) map.delete(k); else map.set(k, v - dt);
    this.heal = Math.max(0, this.heal - dt);
  }

  /** 적 아래: 놓인 조각 */
  drawUnder(ctx: CanvasRenderingContext2D, state: RunState, at: number, inView: InView): void {
    this.on = !!state.shift;
    if (!state.shift) return;
    this.tactic.drawUnder(ctx, state, at, inView);
    this.supply.drawUnder(ctx, state, at, inView);
    this.squadSkill.drawUnder(ctx, state, at, inView);
    drawIdleShards(ctx, state, state.shift.shards, at, inView);
  }

  /** 적과 탄 위, 대원의 행동(fx/classFx.ts)보다 아래: 지원 화기와 그 폭발 */
  drawTactics(ctx: CanvasRenderingContext2D, state: RunState, at: number, inView: InView): void {
    const shift = state.shift;
    if (!shift) return;
    if (shift.tactics.pierce > 0) drawPierceTrails(ctx, state, shift.tactics.pierce, inView);
    this.tactic.drawMid(ctx, state, at, inView);
    this.drawBlasts(ctx, inView);
    this.drawWaves(ctx);
  }

  /** 적과 탄 위, 적 탄·조준 예고와 대원 아래 */
  drawMid(ctx: CanvasRenderingContext2D, state: RunState, at: number, inView: InView): void {
    const shift = state.shift;
    if (!shift) {
      this.command.drawMid(ctx, state, at); // 지휘 명령은 뱀서 전환이 꺼진 런에서도 돈다
      return;
    }
    this.trackReloads(state);
    this.supply.drawMid(ctx, state, at, inView);
    if (this.level) this.drawPillars(ctx, state, 1 - Math.min(LEVEL_SEC, this.level.life) / LEVEL_SEC, SHIFT_BLUE.rgb);
    if (this.combo) this.drawPillars(ctx, state, 1 - this.combo.life / COMBO_SEC, GOLD);
    drawPulledShards(ctx, state, shift.shards, at, inView);
    this.squadSkill.drawMid(ctx, state, at, inView);
    drawDanger(ctx, state, inView);
    drawFootings(ctx, state);
    this.command.drawMid(ctx, state, at);
  }

  /** 대원과 HP 띠 위: 흡수·장전·회복 빛, 레벨 문구, 쓰러진 대원 표시 */
  drawTop(ctx: CanvasRenderingContext2D, state: RunState, at: number): void {
    this.command.drawTop(ctx, state, at);
    if (!state.shift) return;
    this.squadSkill.drawTop(ctx, state);
    ctx.fillStyle = SHIFT_BLUE.light;
    for (const m of this.motes) ctx.fillRect(snap(m.x), snap(m.y), PX, PX);
    for (const s of state.squad) {
      if (s.state === 'downed') drawDownedMark(ctx, s.x, s.y, s.radius, at);
      if (s.state !== 'active') continue;
      const a = this.absorb.get(s.index);
      if (a) {
        const k = a / ABSORB_SEC;
        ringStroke(ctx, s.x, s.y + s.radius * 0.7, (s.radius + 4) * (1 + k * 0.7), (s.radius + 4) * 0.45 * (1 + k * 0.7), `rgba(${SHIFT_BLUE.rgb}, ${(0.9 * k).toFixed(2)})`, 3);
      }
      const l = this.loaded.get(s.index);
      if (l) drawLoaded(ctx, s.x, s.y - s.radius - 12, 1 - l / RELOAD_SEC);
      if (this.heal > 0) drawHealCross(ctx, s.x + s.radius, s.y - 6 - (1 - this.heal / HEAL_SEC) * 26, this.heal / HEAL_SEC);
    }
    this.supply.drawTop(ctx);
    if (this.combo) this.drawComboName(ctx, state, this.combo);
    else if (this.level) {
      const k = Math.max(0, 1 - this.level.life / LEVEL_SEC);
      ctx.globalAlpha = Math.min(1, this.level.life * 4);
      const rise = visualSettings().reduceMotion ? 0 : (1 - (1 - Math.min(1, k * 3)) ** 2) * 14;
      // 분대 스킬의 이름표(squadSkillFx.ts, 가운데에서 126 위)보다 아래에 둔다: 방전 폭풍은 전술을 고른 직후 나가 둘이 함께 뜬다
      this.callouts.reserve(state.player.x, state.player.y - 64 - rise, this.level.text.length * 16, 26);
      drawLabel(ctx, this.level.text, snap(state.player.x), snap(state.player.y - 64 - rise), 22, SHIFT_BLUE.light);
      ctx.globalAlpha = 1;
    }
  }

  /** 급속 장전: 장전이 끝나는 순간을 상태에서 찾는다 */
  private trackReloads(state: RunState): void {
    const on = state.shift!.tactics.rapidReload > 0;
    for (const s of state.squad) {
      if (on && this.wasReloading.get(s.index) && !s.reloading && s.ammo > 0 && s.state === 'active') this.loaded.set(s.index, RELOAD_SEC);
      this.wasReloading.set(s.index, s.reloading);
    }
  }

  /** 진화의 이름: 금색으로 크게, 양옆으로 벌어지는 금줄과 한 줄 설명 */
  private drawComboName(ctx: CanvasRenderingContext2D, state: RunState, combo: Timed & { text: string; line: string }): void {
    const k = 1 - combo.life / COMBO_SEC;
    const calm = visualSettings().reduceMotion;
    const open = calm ? 1 : 1 - (1 - Math.min(1, k * 5)) ** 2;
    const [cx, cy] = [snap(state.player.x), snap(state.player.y - 104)];
    this.callouts.reserve(cx, cy + 16, Math.max(combo.text.length * 30 + 52, combo.line.length * 13), 66);
    ctx.globalAlpha = Math.min(1, combo.life * 3);
    const half = snap((combo.text.length * 15 + 26) * open);
    ctx.fillStyle = '#1a1206';
    ctx.fillRect(cx - half - PX, cy + 18 - PX, half * 2 + PX * 2, PX * 3);
    ctx.fillStyle = '#ffd66e';
    ctx.fillRect(cx - half, cy + 18, half * 2, PX);
    for (const side of [-1, 1]) ctx.fillRect(cx + side * half - PX, cy + 18 - PX, PX * 2, PX * 3);
    drawLabel(ctx, combo.text, cx, cy, 28, '#ffd66e');
    if (k > 0.12) drawLabel(ctx, combo.line, cx, cy + 34, 14, '#fff3cf');
    ctx.globalAlpha = 1;
  }

  /**
   * 지원 화기의 폭발: 흰 속 → 노란 불 → 붉은 불덩이, 퍼지는 테, 튀어 오르는 검은 파편.
   * 폭격은 불기둥이 위로 솟고 연기가 남는다. 소이탄은 테 없이 낮게 번지는 불.
   * 여럿이 한꺼번에 터지면 불덩이를 옅게 한다. 범위는 테가 알려 준다.
   */
  private drawBlasts(ctx: CanvasRenderingContext2D, inView: InView): void {
    const fire = (this.blasts.length > 6 ? 0.5 : 0.8) * (1 - 0.35 * crowd()) * TACTIC_DIM;
    for (const b of this.blasts) {
      if (!inView(b.x, b.y, b.r)) continue;
      const k = 1 - b.life / b.max;
      if (b.look === 'fire') {
        ctx.globalAlpha = fire * 0.7 * (1 - k);
        drawDisc(ctx, '#ff8a3a', b.x, b.y, b.r * (0.45 + 0.45 * k));
        ctx.globalAlpha = fire * (1 - k);
        drawDisc(ctx, '#ffe08a', b.x, b.y, b.r * (0.25 + 0.2 * k));
        continue;
      }
      const big = b.look === 'bomb';
      const rise = big ? b.r * 0.3 * k : 0;
      ctx.globalAlpha = fire * (1 - k);
      drawDisc(ctx, '#d8602a', b.x, b.y - rise, b.r * (0.3 + 0.3 * k));
      if (k < 0.6) drawDisc(ctx, '#ffc36b', b.x, b.y - rise * 1.4, b.r * (0.2 + 0.18 * k));
      if (k < 0.2) drawDisc(ctx, '#ffe3b8', b.x, b.y, b.r * 0.16);
      if (big && k > 0.25) {
        ctx.globalAlpha = 0.3 * (1 - k);
        drawDisc(ctx, '#2e2a26', b.x, b.y - b.r * 0.6 * k, b.r * 0.32);
      }
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * (0.5 + 0.5 * Math.sqrt(k)), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 208, 140, ${(0.85 * TACTIC_DIM * (1 - k)).toFixed(2)})`;
      ctx.lineWidth = 4 * (1 - k) + 1;
      ctx.stroke();
      ctx.fillStyle = '#1c1814';
      const hop = Math.sin(k * Math.PI) * b.r * 0.28;
      for (let i = 0; i < 6; i++) {
        const a = b.seed + i * 1.05;
        const d = b.r * (0.25 + 0.8 * k);
        ctx.fillRect(snap(b.x + Math.cos(a) * d) - PX, snap(b.y + Math.sin(a) * d * 0.7 - hop) - PX, PX * 2, PX * 2);
      }
    }
    for (const p of this.pops) {
      if (!inView(p.x, p.y, p.r)) continue;
      const k = 1 - p.life / POP_SEC;
      ctx.globalAlpha = 0.7 * TACTIC_DIM * (1 - k);
      drawDisc(ctx, k < 0.3 ? '#ffe3b8' : '#ffb85a', p.x, p.y, p.r * (0.3 + 0.3 * k));
      if (!p.ring) continue;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.5 + 0.5 * k), 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 208, 140, ${(0.7 * TACTIC_DIM * (1 - k)).toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /**
   * 충격 수류탄의 폭압: 흙먼지를 밀고 퍼지는 굵은 흙빛 고리와 앞선 밝은 테, 테를 따라 튀는 흙 알갱이.
   * 보스가 무리를 밀어내는 파동은 줄기 없이 매끈한 흰 고리로 남긴다.
   * 파랑과 갈라지는 줄기는 기갑병의 전기 충격파, 청보라와 각진 도형은 감응이 쓰므로 여기서는 쓰지 않는다.
   */
  private drawWaves(ctx: CanvasRenderingContext2D): void {
    for (const w of this.waves) {
      const k = 1 - w.life / WAVE_SEC;
      const r = w.r * (0.25 + 0.75 * Math.sqrt(k));
      ctx.beginPath();
      ctx.arc(w.x, w.y, r, 0, Math.PI * 2);
      if (w.dust) {
        ctx.strokeStyle = `rgba(20, 16, 12, ${(0.3 * (1 - k)).toFixed(2)})`;
        ctx.lineWidth = 22 * (1 - k) + 4;
        ctx.stroke();
      }
      ctx.strokeStyle = `rgba(${w.dust ? '205, 188, 158' : '222, 226, 230'}, ${((w.dust ? 0.5 * TACTIC_DIM : 0.4) * (1 - k)).toFixed(2)})`;
      ctx.lineWidth = 16 * (1 - k) + 2;
      ctx.stroke();
      ctx.strokeStyle = `rgba(${w.dust ? '255, 246, 222' : '255, 255, 255'}, ${((w.dust ? TACTIC_DIM : 0.95) * (1 - k)).toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.stroke();
      if (!w.dust) continue;
      ctx.fillStyle = `rgba(232, 218, 188, ${(0.85 * (1 - k)).toFixed(2)})`;
      for (let i = 0; i < 18; i++) {
        const a = i * 0.349 + w.x * 0.01;
        const d = r + ((i * 7) % 5) * 3 - 14 * k;
        ctx.fillRect(snap(w.x + Math.cos(a) * d) - PX, snap(w.y + Math.sin(a) * d) - PX, PX * 2, PX * 2);
      }
    }
  }

  /** 레벨 상승(파랑)과 진화(금): 대원마다 솟는 빛기둥과 분대를 감싸며 퍼지는 고리. k = 0~1 진행 */
  private drawPillars(ctx: CanvasRenderingContext2D, state: RunState, k: number, rgb: string): void {
    const calm = visualSettings().reduceMotion;
    if (!calm) {
      const r = 30 + 230 * Math.sqrt(k);
      const { x, y } = state.player;
      ringStroke(ctx, x, y, r, r * 0.75, `rgba(${rgb}, ${(0.75 * (1 - k)).toFixed(2)})`, 12 * (1 - k) + 1);
      ringStroke(ctx, x, y, r * 0.92, r * 0.69, `rgba(255, 255, 255, ${(0.8 * (1 - k)).toFixed(2)})`, 2);
    }
    if (k > 0.55) return;
    const f = 1 - k / 0.55;
    for (const s of state.squad) {
      if (s.state !== 'active') continue;
      const h = calm ? 60 : 60 + 60 * (1 - f);
      for (const [w, a] of [[26, 0.22], [14, 0.35], [4, 0.8]] as const) {
        ctx.fillStyle = `rgba(${w === 4 ? '255, 255, 255' : rgb}, ${(a * f).toFixed(2)})`;
        ctx.fillRect(snap(s.x - (w * f) / 2), snap(s.y + s.radius * 0.7 - h), Math.max(PX, snap(w * f)), h);
      }
    }
  }
}

/** 관통탄: 아군 탄 뒤에 길고 곧은 흰 줄. 단계가 오르면 길어진다. 모아서 한 번에 긋는다 */
function drawPierceTrails(ctx: CanvasRenderingContext2D, state: RunState, rank: number, inView: InView): void {
  const len = 24 + rank * 14;
  ctx.beginPath();
  let any = false;
  for (const p of state.projectiles) {
    if (!p.alive || p.kind === 'rocket' || p.kind === 'grenade' || !inView(p.x, p.y, 20)) continue;
    const sp = Math.hypot(p.vx, p.vy) || 1;
    const [dx, dy] = [p.vx / sp, p.vy / sp];
    any = true;
    ctx.moveTo(p.x - dx * len, p.y - dy * len);
    ctx.lineTo(p.x + dx * 6, p.y + dy * 6);
    // 화살촉: 뚫고 나가는 탄이라는 표시
    ctx.moveTo(p.x - dx * 3 - dy * 5, p.y - dy * 3 + dx * 5);
    ctx.lineTo(p.x + dx * 6, p.y + dy * 6);
    ctx.lineTo(p.x - dx * 3 + dy * 5, p.y - dy * 3 - dx * 5);
  }
  if (!any) return;
  ctx.lineCap = 'butt';
  ctx.strokeStyle = 'rgba(255, 240, 205, 0.18)';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = `rgba(255, 255, 255, ${TACTIC_DIM})`;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/**
 * 돌파체의 돌진 예고를 무리 위에 다시 그린다. 바닥의 예고 띠(aliens/breakerView.ts)는 적 아래라 수백 마리에 덮인다.
 * 보스 돌진(fx/bossFx.ts), 사수의 조준선, 적 탄, 구역 예고는 이미 무리 위에 그려지므로 여기서 다루지 않는다.
 */
function drawDanger(ctx: CanvasRenderingContext2D, state: RunState, inView: InView): void {
  const c = state.balance.breaker;
  for (const e of state.enemies) {
    const b = e.breach;
    if (!b || !e.alive || b.phase !== 'aim' || !inView(e.x, e.y, c.dashDistance + 60)) continue;
    laneEdge(ctx, e.x, e.y, b.dirX, b.dirY, c.dashDistance, e.radius, 1 - b.timer / c.aimTime);
  }
}

function laneEdge(ctx: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, len: number, radius: number, progress: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(dy, dx));
  ctx.fillStyle = 'rgba(255, 61, 110, 0.22)';
  ctx.fillRect(0, -radius, len * Math.max(0, Math.min(1, progress)), radius * 2);
  ctx.beginPath();
  ctx.rect(0, -radius, len, radius * 2);
  // 진행 방향을 가리키는 갈매기 셋
  for (const f of [0.35, 0.6, 0.85]) {
    ctx.moveTo(len * f - radius * 0.5, -radius * 0.7);
    ctx.lineTo(len * f, 0);
    ctx.lineTo(len * f - radius * 0.5, radius * 0.7);
  }
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = COLORS.telegraph;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

/**
 * 대원 발밑: 밝은 받침 위에 얇고 또렷한 병과 색 고리 (평소 고리는 적 아래에 깔린다).
 * 어두운 판은 대원을 바닥에 묻었다. 여섯 명이 붙어 서도 고리끼리 겹치지 않게 몸보다 조금만 크게 그린다.
 */
function drawFootings(ctx: CanvasRenderingContext2D, state: RunState): void {
  for (const s of state.squad) {
    if (s.state !== 'active' && s.state !== 'downed') continue;
    const y = s.y + s.radius * 0.7;
    const r = s.radius + 4;
    ctx.fillStyle = 'rgba(206, 222, 238, 0.2)';
    ctx.beginPath();
    ctx.ellipse(s.x, y, r, r * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ringStroke(ctx, s.x, y, r + 1.5, (r + 1.5) * 0.5, 'rgba(4, 8, 14, 0.7)', 5); // 밝은 바닥에서도 고리가 보이게 하는 검은 테
    ringStroke(ctx, s.x, y, r + 1.5, (r + 1.5) * 0.5, s.state === 'downed' ? '#ff6668' : CLASS_COLORS[s.classId].accent, 3);
  }
}

/** 쓰러진 대원: 위에서 내려다 가리키는 붉은 화살. 이름표·출혈 고리와 겹치지 않는 높이 */
function drawDownedMark(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, at: number): void {
  const bob = visualSettings().reduceMotion ? 0 : Math.round(Math.sin(at * 6) * 2) * PX;
  const cx = snap(x);
  const top = snap(y - r - 46) + bob;
  for (const [pad, color] of [[PX, '#12060a'], [0, '#ff6668']] as const) {
    ctx.fillStyle = color;
    ctx.fillRect(cx - PX * 2 - pad, top - pad, PX * 4 + pad * 2, PX * 5 + pad);
    for (let i = 0; i < 5; i++) ctx.fillRect(cx - PX * (5 - i) - pad, top + PX * (5 + i) - (i === 0 ? pad : 0), PX * (10 - i * 2) + pad * 2, PX + pad);
  }
}

/** 급속 장전: 머리 위로 빠르게 솟는 호박색 겹화살 */
function drawLoaded(ctx: CanvasRenderingContext2D, x: number, y: number, k: number): void {
  const top = snap(y - k * 16);
  ctx.globalAlpha = Math.min(1, (1 - k) * 2);
  for (const [pad, color] of [[PX / 2, '#1a1206'], [0, '#ffb84a']] as const) {
    ctx.fillStyle = color;
    for (const dy of [0, PX * 4]) for (let i = 0; i < 4; i++) for (const side of [-1, 1]) ctx.fillRect(snap(x) + side * i * PX - pad, top + dy + i * PX - pad, PX + pad * 2, PX + pad * 2);
  }
  ctx.globalAlpha = 1;
}

function drawHealCross(ctx: CanvasRenderingContext2D, x: number, y: number, life: number): void {
  const [cx, cy] = [snap(x), snap(y)];
  ctx.globalAlpha = Math.min(1, life * 2);
  for (const [pad, color] of [[PX, '#06140a'], [0, '#6cf08a']] as const) {
    ctx.fillStyle = color;
    ctx.fillRect(cx - PX * 3 - pad, cy - PX - pad, PX * 6 + pad * 2, PX * 2 + pad * 2);
    ctx.fillRect(cx - PX - pad, cy - PX * 3 - pad, PX * 2 + pad * 2, PX * 6 + pad * 2);
  }
  ctx.globalAlpha = 1;
}
