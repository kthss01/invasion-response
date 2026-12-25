// 병과 능력이 전장에서 보이는 모습 (18 문서 1절) [잠정]. 시뮬레이션의 classFx 이벤트와 대원 상태를 읽기만 한다.
// 병과마다 말씨가 다르다:
//   돌격 = 앞으로 튀어나가는 선 (주황)      중화기 = 넓은 면과 잔불 (모래색)
//   저격 = 가늘고 긴 직선 하나 (연두와 흰색)  의무 = 십자와 부드러운 원 (하늘색)
// 색은 병과 색에 흰색을 더해 쓰고, 빨강(위험)과 노랑(주의·목표)은 적의 예고에 남겨 둔다.
// 그리는 순서: drawGround(적 아래) → drawMid(적 위, 대원 아래) → drawOver(대원 위, abilityFxView 가 부른다).
import { abilityName } from '../../content/cellText';
import { findAbility } from '../../content/classes';
import { CLASS_COLORS, PIXEL } from '../../content/visuals';
import { isHighValue, sweepAngle } from '../../simulation/abilities';
import type { GameEvent, Projectile, RunState, Soldier } from '../../simulation/state';
import { visualSettings } from '../visualSettings';
import type { Callouts } from './callout';
import { snapPx, type FxKit } from './kit';
import { fxRand, fxRange } from './rand';
import { fxLimits } from './settings';

const PX = PIXEL.wuPerPx;
const RGB = { assault: '255, 138, 92', heavy: '217, 195, 106', sniper: '127, 224, 138', support: '127, 212, 255' } as const;
const HEX = { assault: '#ff8a5c', heavy: '#d9c36a', sniper: '#7fe08a', support: '#7fd4ff' } as const;
const WHITE = '#f4f8ff';
const INK = '#0b1016';
const HEAL = '#6cf08a';
const DUST = ['#8c877e', '#c9c4b8', '#6e6a62'] as const;

/** 이름표 등급: 2 = 이름표(드물고 결정적), 1 = 아이콘만, 0 = 그림만 */
export type ShowRank = 0 | 1 | 2;

export interface ClassShow {
  rank: ShowRank;
  /** 전장에서 무엇으로 보이는가 (검토용 한 줄) */
  how: string;
  /** 이름표가 다시 뜨기까지의 간격(초). 없으면 이름표 부품의 기본 간격 */
  gap?: number;
}

const show = (rank: ShowRank, how: string, gap?: number): ClassShow => (gap === undefined ? { rank, how } : { rank, how, gap });

/**
 * 병과 능력 49개가 전장에서 어떻게 보이는가. 늘 도는 것은 이름표를 받지 않고 그림만 난다.
 * 수치만 바꾸는 능력은 총 쏘는 모습이나 분대 카드에서 읽힌다.
 */
export const CLASS_SHOW: Record<string, ClassShow> = {
  // ── 돌격 ──
  assault_close_quarters: show(1, '발밑을 박차는 먼지, 뛰쳐나가는 세 줄, 코앞의 큰 총구 불꽃, 발밑 겹갈매기. 돌아오는 길은 옅은 두 줄'),
  assault_breach_fire: show(0, '코앞에서 맞은 적이 흰 줄을 남기며 밀려난다'),
  assault_quick_recover: show(0, '맞은 뒤 달리는 동안 하늘빛 잔상'),
  assault_dash: show(0, '돌입의 줄이 더 길고 희다'),
  assault_grit: show(0, '몸에서 솟는 초록 알갱이'),
  assault_buckshot: show(0, '굵고 긴 알 줄기, 좁고 두꺼운 총구 파면'),
  assault_wide_spread: show(0, '잔 알이 넓은 부채로 퍼지고 총구 파면이 두 겹으로 넓다'),
  assault_hit_and_run: show(0, '처치 뒤 달리는 동안 주황 잔상'),
  assault_counter: show(1, '몸에서 터지는 짧은 고리와 밀려나는 먼지'),
  assault_frenzy: show(1, '두 번 뛰는 주황 고리, 돌입이 이어지는 동안 몸 둘레의 열기'),
  assault_hold_on: show(2, '몸을 죄는 네 꺾쇠와 흰 테, 무적이 끝날 때까지 남는다'),
  assault_spearhead: show(2, '솟는 불똥과 겹고리, 가득 찬 동안 몸 둘레의 열기', 20),
  // ── 중화기 ──
  heavy_rocket_launcher: show(0, '굵은 연기 꼬리를 끄는 로켓'),
  heavy_wide_blast: show(0, '폭발 그림이 커진 반경을 그대로 따른다'),
  heavy_spin_up: show(0, '달아오른 총에서 오르는 김과 긴 총구 화염'),
  heavy_extra_rocket: show(0, '두 번째 로켓이 향하는 곳의 네 꺾쇠, 연기 꼬리 두 줄'),
  heavy_pinning_fire: show(0, '맞은 적 발밑의 파란 사슬 고리'),
  heavy_corrode: show(0, '폭발 자리에 남는 녹은 얼룩, 적 몸에서 떨어지는 녹색 방울'),
  heavy_ammo_belt: show(0, '분대 카드의 탄약 칸이 길다'),
  heavy_shockwave: show(0, '폭발에서 퍼지는 밀어내기 파면'),
  heavy_suppress: show(1, '바닥의 부채꼴, 좌우로 훑는 굵은 예광탄, 튀는 흙'),
  heavy_barrage: show(2, '발밑의 겹고리, 터진 뒤에도 남아 부채로 펼쳐지는 여섯 줄기 연기'),
  heavy_braced: show(0, '쏘는 동안 발 앞의 양각대 자국'),
  heavy_firestorm: show(2, '폭발 자리에 남는 불길', 25),
  // ── 저격 ──
  sniper_marksman: show(2, '화면을 가로지르는 흰 줄과 표적의 짧은 십자. 정예를 쓰러뜨리면 이름표'),
  sniper_pierce: show(0, '줄이 적을 뚫고 끝까지 이어지고 뚫은 자리마다 고리'),
  sniper_stagger: show(0, '맞은 자리에서 퍼지는 얕은 파문 두 겹, 멈춘 적 머리의 별'),
  sniper_steady_hand: show(0, '걸으면서도 줄이 흔들리지 않는다'),
  sniper_far_sight: show(0, '줄이 더 멀리 닿는다'),
  sniper_priority: show(0, '줄이 값진 표적을 먼저 찾는다'),
  sniper_twin_shot: show(0, '나란한 두 줄'),
  sniper_execute: show(0, '쓰러진 적마다 남는 작은 십자'),
  sniper_mark: show(1, '저격병에게서 표적으로 긋는 점선, 적을 감싸는 흰 꺾쇠와 머리 위 갈매기'),
  sniper_finisher: show(0, '약해진 적에게 박히는 줄 (피해 숫자가 커진다)'),
  sniper_close_guard: show(1, '저격병 발밑의 짧은 고리와 곧바로 나가는 줄'),
  sniper_chain_shot: show(1, '처치 직후 이어지는 줄과 연두 고리'),
  // ── 의무 ──
  support_medic_kit: show(0, '치료받는 대원에게 날아가는 초록 십자'),
  support_field_command: show(0, '의무병 둘레의 점선 고리'),
  support_field_care: show(0, '십자가 두 대원에게 날아간다'),
  support_combat_stim: show(1, '날아가는 흰 십자, 몸을 감싸며 닫히는 얇은 막'),
  support_long_smoke: show(2, '분대를 덮는 연막과 경계 점선'),
  support_target_share: show(0, '맞은 적 양옆의 하늘색 괄호'),
  support_quick_care: show(0, '십자가 더 자주 날아간다'),
  support_ammo_share: show(0, '분대 카드의 장전이 빨라진다'),
  support_rally: show(2, '쓰러진 대원에게 내려오는 빛기둥과 십자'),
  support_morale: show(2, '의무병에게서 퍼지는 고리, 대원마다 솟는 겹화살, 이어지는 동안 어깨 위 겹화살'),
  support_shelter: show(2, '모든 대원에게 내려오는 빛기둥 (칸 규칙이 꺼진 작전은 육각 거품)'),
  support_combat_care: show(0, '막이 두 겹으로 두 대원에게, 그 뒤 달리는 대원의 하늘빛 잔상'),
  support_lifeline: show(2, '쓰러진 대원에게 내려오는 빛기둥'),
};

/** 총 쏘는 모습을 바꾸는 능력 (weaponFx 가 탄 줄기와 총구 파면에 쓴다) */
export interface ShotStyle {
  /** 대구경 산탄: 굵은 알 */
  buck: boolean;
  /** 넓은 살포: 잔 알의 부채 */
  wide: boolean;
  /** 탄막으로 훑는 중: 모든 탄이 예광탄 */
  sweep: boolean;
  /** 쌍발: 나란한 두 줄 */
  twin: boolean;
}

export function shotStyle(s: Pick<Soldier, 'abilities' | 'abilityStates'>): ShotStyle {
  return {
    buck: s.abilities.includes('assault_buckshot'),
    wide: s.abilities.includes('assault_wide_spread'),
    sweep: s.abilityStates.some((a) => a.id === 'heavy_suppress' && a.activeLeft > 0),
    twin: s.abilities.includes('sniper_twin_shot'),
  };
}

interface Timed {
  life: number;
  max: number;
  /** 시작을 미루는 시간(초) */
  delay?: number;
}
interface Streak extends Timed {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  faint: boolean;
  far: boolean;
}
interface Line extends Timed {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** 표적 자리와 몸 반지름 (십자). 점선(표적 지정)이면 십자를 그리지 않는다 */
  tx: number;
  ty: number;
  r: number;
  dashed: boolean;
}
interface Spot extends Timed {
  x: number;
  y: number;
  r: number;
}
interface OnSoldier extends Timed {
  index: number;
}
interface Wrap extends OnSoldier {
  double: boolean;
}
interface Flyer extends OnSoldier {
  x0: number;
  y0: number;
  heal: boolean;
}

function tick<T extends Timed>(list: T[], dt: number): void {
  let w = 0;
  for (const it of list) {
    if ((it.delay ?? 0) > 0) it.delay! -= dt;
    else it.life -= dt;
    if (it.life > 0) list[w++] = it;
  }
  list.length = w;
}

/** 일제 포격의 로켓이 지나간 줄기 */
interface Wake extends Timed {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** 옆으로 흩어지는 쪽과 세기 (-1 ~ 1). 로켓은 같은 무리를 노려 한 줄로 겹치므로, 남은 연기가 저마다 다른 쪽으로 밀려 여섯 줄기로 갈린다 */
  bow: number;
}

/** 여섯 발이 흩어지는 차례: 가운데 둘부터 바깥으로 */
const WAKE_BOW = [-0.2, 0.2, -0.6, 0.6, -1, 1] as const;

/** 일제 포격 [잠정]: 줄기가 남는 시간(초)과 발동 뒤 로켓을 일제 포격의 것으로 보는 시간(초). 규칙은 1.5초에 여섯 발이다 */
const WAKE_SEC = 1.7;
const VOLLEY_SEC = 2.2;

function push<T>(list: T[], it: T, max: number): void {
  if (list.length >= max) list.shift();
  list.push(it);
}

/** 진행 0~1 (미루는 중이면 -1) */
const progress = (it: Timed): number => ((it.delay ?? 0) > 0 ? -1 : 1 - it.life / it.max);

/** 검은 테를 두른 픽셀 십자 */
function pixelCross(ctx: CanvasRenderingContext2D, cx: number, cy: number, arm: number, color: string): void {
  const x = snapPx(cx);
  const y = snapPx(cy);
  ctx.fillStyle = INK;
  ctx.fillRect(x - arm - PX, y - PX * 1.5, arm * 2 + PX * 2, PX * 3);
  ctx.fillRect(x - PX * 1.5, y - arm - PX, PX * 3, arm * 2 + PX * 2);
  ctx.fillStyle = color;
  ctx.fillRect(x - arm, y - PX / 2, arm * 2, PX);
  ctx.fillRect(x - PX / 2, y - arm, PX, arm * 2);
}

/** 위를 가리키는 픽셀 겹화살 (n 겹) */
function chevronsUp(ctx: CanvasRenderingContext2D, cx: number, cy: number, n: number, color: string, half = 2): void {
  const x = snapPx(cx);
  const y = snapPx(cy);
  for (const [c, m] of [[INK, 1], [color, 0]] as const) {
    ctx.fillStyle = c;
    for (let k = 0; k < n; k++) {
      for (let i = -half; i <= half; i++) ctx.fillRect(x + i * PX - (m * PX) / 2, y + k * PX * 3 + Math.abs(i) * PX - (m * PX) / 2, PX + m * PX, PX * (half > 2 ? 2 : 1) + m * PX);
    }
  }
}

export class ClassFx {
  private state: RunState | null = null;
  private readonly streaks: Streak[] = [];
  private readonly lines: Line[] = [];
  private readonly marks: Spot[] = [];
  private readonly brackets: Spot[] = [];
  private readonly wraps: Wrap[] = [];
  private readonly flyers: Flyer[] = [];
  private readonly lights: OnSoldier[] = [];
  private readonly risers: OnSoldier[] = [];
  private readonly holds: OnSoldier[] = [];
  /** 탄막의 사거리 (대원 index → wu) */
  private readonly sweepR = new Map<number, number>();
  /** 날아가는 로켓 → 쏜 자리 */
  private readonly rockets = new Map<Projectile, { x: number; y: number; volley: boolean }>();
  /** 일제 포격 중인 대원 (index → 남은 초). 이 동안 쏜 로켓은 터진 뒤에도 연기 줄기가 남는다 */
  private readonly volleyLeft = new Map<number, number>();
  /** 일제 포격의 남은 연기 줄기: 쏜 자리 → 터진 자리 */
  private readonly wakes: Wake[] = [];
  private wakeSeq = 0;
  /** 정밀 사격이 겨눈 값진 적 id → 남은 시간과 쏜 대원 */
  private readonly aimed = new Map<number, { left: number; index: number }>();
  /** 이름표의 긴 간격 (능력 ID → 남은 초) */
  private readonly rest = new Map<string, number>();
  /** 한 묶음의 이벤트 안에서: 회복된 대원, 재기가 나갔는가 */
  private readonly healed: number[] = [];
  private rallied = false;
  private fires = 0;
  private heat = 0;
  private dirt = 0;
  private puff = 0;
  private ripple = 0;
  /** 검증용: 그린 횟수 (classFx 의 kind, 능력 ID, 이름표는 'say:능력 ID') */
  readonly stats: Record<string, number> = {};

  constructor(
    private readonly kit: FxKit,
    private readonly callouts: Callouts,
  ) {}

  clear(): void {
    for (const l of [this.streaks, this.lines, this.marks, this.brackets, this.wraps, this.flyers, this.lights, this.risers, this.holds, this.healed]) l.length = 0;
    this.sweepR.clear();
    this.rockets.clear();
    this.volleyLeft.clear();
    this.wakes.length = 0;
    this.aimed.clear();
    this.rest.clear();
    this.state = null;
    this.rallied = false;
    this.fires = this.heat = this.dirt = this.puff = this.ripple = 0;
  }

  private count(key: string): void {
    this.stats[key] = (this.stats[key] ?? 0) + 1;
  }

  /** 능력의 이름표나 아이콘을 띄운다 (등급은 CLASS_SHOW) */
  private say(id: string, index: number): void {
    const sh = CLASS_SHOW[id];
    const def = findAbility(id);
    if (!sh || !def || sh.rank === 0 || this.rest.has(id)) return;
    const ok = this.callouts.push({ key: id, rank: sh.rank, text: abilityName(id), icon: def.icon, color: CLASS_COLORS[def.classId].accent, index });
    if (!ok) return;
    if (sh.gap) this.rest.set(id, sh.gap);
    this.count(`say:${id}`);
  }

  /** 이벤트 하나. 한 묶음이 끝나면 endBatch 를 부른다 */
  note(ev: GameEvent, state: RunState | null): void {
    const { kit } = this;
    switch (ev.type) {
      case 'cellHealed':
        this.healed.push(ev.index);
        break;
      case 'explosion':
        // 두 번째 로켓이 닿았다: 꺾쇠를 거둔다
        for (const b of this.brackets) if (Math.hypot(b.x - ev.x, b.y - ev.y) < b.r * 0.7) b.life = Math.min(b.life, 0.12);
        break;
      case 'enemyKilled': {
        const a = ev.id === undefined ? undefined : this.aimed.get(ev.id);
        if (a) {
          this.aimed.delete(ev.id!);
          this.say('sniper_marksman', a.index);
        }
        break;
      }
      case 'soldierRevived': {
        const s = state?.squad[ev.index];
        if (!state || !s || s.mech) break; // 기갑병이 일어나는 모습은 enhanced/ 가 그린다
        push(this.lights, { index: ev.index, life: 1, max: 1 }, 8);
        kit.ring(ev.x, ev.y, 38, 0.5, RGB.support, 5);
        this.count('revive');
        if (!this.rallied) {
          const medic = state.squad.find((o) => o.state === 'active' && o.abilities.includes('support_lifeline'));
          if (medic) this.say('support_lifeline', medic.index);
        }
        break;
      }
      case 'abilityTriggered':
        this.triggered(ev.abilityId, ev.index, ev.x, ev.y, state);
        break;
      case 'classFx':
        this.classEvent(ev, state);
        break;
      default:
        break;
    }
  }

  endBatch(): void {
    this.healed.length = 0;
    this.rallied = false;
  }

  private triggered(id: string, index: number, x: number, y: number, state: RunState | null): void {
    const { kit } = this;
    if (!(id in CLASS_SHOW)) return;
    if (id !== 'sniper_marksman') this.say(id, index); // 정밀 사수는 정예를 쓰러뜨렸을 때만 이름표를 받는다
    switch (id) {
      case 'assault_hold_on':
        push(this.holds, { index, life: 2.6, max: 2.6 }, 6);
        kit.flash(x, y, 30, 0.1, '#ffffff');
        kit.burst(x, y, { n: 14, colors: [WHITE, HEX.assault], speed: [120, 260], life: [0.2, 0.4], size: [4, 2], streak: 2, important: true });
        kit.shake = Math.max(kit.shake, 0.1);
        break;
      case 'assault_spearhead':
        kit.ring(x, y, 36, 0.26, RGB.assault, 6);
        kit.later(0.12, () => kit.ring(x, y, 54, 0.3, '255, 226, 196', 4));
        kit.burst(x, y, { n: 12, colors: [HEX.assault, '#ffffff'], speed: [90, 200], life: [0.25, 0.45], angle: -Math.PI / 2, spread: 1.6, streak: 2, important: true });
        break;
      case 'heavy_barrage':
        this.volleyLeft.set(index, VOLLEY_SEC);
        this.wakeSeq = 0;
        // 발밑을 다지는 겹고리와 뒤로 깔리는 먼지: 여섯 발이 이어진다는 예고
        for (let k = 0; k < 3; k++) kit.later(k * 0.12, () => kit.ring(x, y, 40 + k * 22, 0.4, RGB.heavy, 6 - k));
        kit.burst(x, y, { n: 14, colors: DUST, speed: [60, 170], life: [0.3, 0.55], size: [5, 3], layer: 'ground', important: true });
        kit.shake = Math.max(kit.shake, 0.08);
        break;
      case 'sniper_mark': {
        // 방금 표적이 된 적으로 점선을 긋는다
        let t: { x: number; y: number; radius: number } | null = null;
        let best = 0;
        for (const e of state?.enemies ?? []) {
          const left = e.fx?.markLeft ?? 0;
          if (e.alive && left > best) {
            best = left;
            t = e;
          }
        }
        if (t) push(this.lines, { x0: x, y0: y, x1: t.x, y1: t.y, tx: t.x, ty: t.y, r: t.radius, dashed: true, life: 0.45, max: 0.45 }, 8);
        break;
      }
      case 'sniper_close_guard':
        kit.ring(x, y, 24, 0.18, RGB.sniper, 3);
        break;
      case 'sniper_chain_shot':
        kit.ring(x, y, 20, 0.16, RGB.sniper, 3);
        kit.later(0.06, () => kit.ring(x, y, 30, 0.16, '234, 255, 238', 2));
        break;
      case 'support_combat_stim':
        kit.ring(x, y, 46, 0.3, RGB.support, 3);
        break;
      case 'support_rally':
        this.rallied = true;
        break;
      case 'support_shelter': {
        // 일제 처치: 모두에게 빛이 내려온다
        let k = 0;
        for (const s of state?.squad ?? []) if (s.state === 'active' && !s.mech) push(this.lights, { index: s.index, life: 0.8, max: 0.8, delay: k++ * 0.06 }, 8);
        kit.ring(x, y, 120, 0.5, RGB.support, 5);
        break;
      }
      case 'support_medic_kit':
        // 치료받은 대원에게 십자가 날아간다
        for (const i of this.healed) if (i !== index) push(this.flyers, { index: i, x0: x, y0: y - 8, heal: true, life: 0.36, max: 0.36 }, 10);
        break;
      default:
        return;
    }
    this.count(id);
  }

  private classEvent(ev: Extract<GameEvent, { type: 'classFx' }>, state: RunState | null): void {
    const { kit } = this;
    const { x, y, tx, ty } = ev;
    const kind: string = ev.kind;
    const s = state?.squad[ev.index];
    switch (kind) {
      case 'lunge': {
        const d = Math.hypot(tx - x, ty - y);
        const back = Math.atan2(y - ty, x - tx);
        // 발밑을 박차는 먼지
        kit.burst(x, y + 6, { n: 10, colors: DUST, speed: [80, 220], life: [0.2, 0.42], size: [5, 3], angle: d > 1 ? back : undefined, spread: 1.3, layer: 'ground', important: true });
        if (d > 6) push(this.streaks, { x0: x, y0: y, x1: tx, y1: ty, faint: false, far: s?.abilities.includes('assault_dash') ?? false, life: 0.5, max: 0.5 }, 8);
        else kit.ring(x, y, 26, 0.2, RGB.assault, 4);
        break;
      }
      case 'lungeEnd':
        if (Math.hypot(tx - x, ty - y) > 6) push(this.streaks, { x0: x, y0: y, x1: tx, y1: ty, faint: true, far: false, life: 0.4, max: 0.4 }, 8);
        break;
      case 'burst':
        // 돌파 전문: 돌입이 끝나는 자리에서 둘레를 밀어낸다
        kit.ring(tx, ty, ev.radius, 0.28, RGB.assault, 7);
        kit.later(0.05, () => kit.ring(tx, ty, ev.radius * 0.7, 0.22, '255, 255, 255', 3));
        kit.burst(tx, ty, { n: 12, colors: [...DUST, HEX.assault], speed: [150, 280], life: [0.2, 0.34], size: [4, 2], streak: 2, important: true });
        break;
      case 'counter':
        break; // 그림은 abilityTriggered(assault_counter)가 abilityPulse 에서 낸다
      case 'nextRocket':
        push(this.brackets, { x: tx, y: ty, r: ev.radius, life: 1.1, max: 1.1 }, 6);
        break;
      case 'sweep':
        this.sweepR.set(ev.index, ev.radius);
        kit.burst(x, y + 6, { n: 6, colors: DUST, speed: [40, 110], life: [0.25, 0.45], size: [4, 2], layer: 'ground' });
        break;
      case 'precision': {
        const d = Math.hypot(tx - x, ty - y) || 1;
        const ux = (tx - x) / d;
        const uy = (ty - y) / d;
        // 화면 끝까지 이어지는 줄
        const far = (kit.view.hw + kit.view.hh) * 2;
        push(this.lines, { x0: x + ux * 24, y0: y + uy * 24, x1: x + ux * far, y1: y + uy * far, tx, ty, r: ev.radius, dashed: false, life: 0.4, max: 0.4 }, 8);
        kit.flash(x + ux * 24, y + uy * 24, 10, 0.07, '#ffffff');
        const e = ev.enemy === undefined ? undefined : state?.enemies.find((o) => o.id === ev.enemy);
        if (e && isHighValue(e)) this.aimed.set(e.id, { left: 0.8, index: ev.index });
        break;
      }
      case 'stagger':
        if (this.ripple > 0) return; // 저격병이 여럿이어도 파문이 쏟아지지 않게
        this.ripple = 0.08;
        kit.ring(tx, ty, ev.radius, 0.36, '214, 255, 224', 2);
        kit.later(0.09, () => kit.ring(tx, ty, ev.radius * 0.62, 0.3, RGB.sniper, 2));
        break;
      case 'execute':
        push(this.marks, { x: tx, y: ty, r: ev.radius, life: 0.55, max: 0.55 }, 14);
        break;
      case 'morale': {
        kit.ring(x, y, Math.max(60, ev.radius), 0.55, RGB.support, 6);
        kit.later(0.1, () => kit.ring(x, y, Math.max(40, ev.radius * 0.7), 0.45, '238, 243, 255', 3));
        let k = 0;
        for (const o of state?.squad ?? []) {
          if (o.state !== 'active') continue;
          push(this.risers, { index: o.index, life: 0.9, max: 0.9, delay: k++ * 0.05 }, 8);
          if (ev.ally === undefined || ev.ally === o.index) push(this.wraps, { index: o.index, double: false, life: 0.5, max: 0.5, delay: 0.15 }, 10);
        }
        break;
      }
      case 'ward': {
        if (ev.ally === undefined) break;
        const fly = ev.ally === ev.index ? 0 : 0.3;
        if (fly > 0) push(this.flyers, { index: ev.ally, x0: x, y0: y - 8, heal: false, life: fly, max: fly }, 10);
        push(this.wraps, { index: ev.ally, double: s?.abilities.includes('support_combat_care') ?? false, life: 0.5, max: 0.5, delay: fly }, 10);
        break;
      }
      default:
        return;
    }
    this.count(kind);
  }

  /** 연출 시간 진행: 사라지는 것, 로켓 연기, 훑는 자리의 흙, 몸 둘레의 열기 */
  update(dt: number): void {
    tick(this.streaks, dt);
    tick(this.lines, dt);
    tick(this.marks, dt);
    tick(this.brackets, dt);
    tick(this.wraps, dt);
    tick(this.flyers, dt);
    tick(this.lights, dt);
    tick(this.risers, dt);
    tick(this.holds, dt);
    tick(this.wakes, dt);
    for (const [k, v] of this.volleyLeft) if (v <= dt) this.volleyLeft.delete(k); else this.volleyLeft.set(k, v - dt);
    for (const [k, v] of this.rest) if (v <= dt) this.rest.delete(k); else this.rest.set(k, v - dt);
    for (const [k, v] of this.aimed) if (v.left <= dt) this.aimed.delete(k); else v.left -= dt;
    this.ripple -= dt;
    const state = this.state;
    if (!state) return;
    const { kit } = this;
    const density = Math.max(0.35, fxLimits().density);
    if ((this.puff -= dt) <= 0) {
      this.puff = 0.06 / density;
      for (const pr of this.rockets.keys()) {
        if (!pr.alive) continue;
        const sp = Math.hypot(pr.vx, pr.vy) || 1;
        kit.smoke(pr.x - (pr.vx / sp) * 12 + fxRange(-3, 3), pr.y - (pr.vy / sp) * 12 + fxRange(-3, 3), 8, 0.6, '#77726a', 0.34, (-pr.vx / sp) * 26, (-pr.vy / sp) * 26 - 8);
      }
    }
    const dirt = (this.dirt -= dt) <= 0;
    const heat = (this.heat -= dt) <= 0;
    if (dirt) this.dirt = 0.035 / density;
    if (heat) this.heat = 0.09 / density;
    if (!dirt && !heat) return;
    const maxStacks = state.balance.abilityFx.spearhead.maxStacks;
    for (const s of state.squad) {
      if (s.state !== 'active' || s.abilityStates.length === 0) continue;
      if (dirt) {
        const a = sweepAngle(state, s);
        if (a !== null) {
          // 훑는 줄을 따라 튀는 흙
          const d = fxRange(70, Math.min(440, this.sweepR.get(s.index) ?? 380) * 0.92);
          const off = a + fxRange(-0.05, 0.05);
          kit.particle({ x: s.x + Math.cos(off) * d, y: s.y + Math.sin(off) * d, vx: fxRange(-30, 30), vy: fxRange(-20, 10), z: 2, vz: fxRange(60, 120), gravity: 420, life: 0.4, size: fxRand() < 0.4 ? PX * 2 : PX, color: DUST[Math.floor(fxRand() * 3)], layer: 'ground' });
        }
      }
      if (heat && hot(s, maxStacks)) {
        // 몸 양옆에서 오르는 불티 둘
        for (const side of [-1, 1]) {
          kit.particle({ x: s.x + side * fxRange(8, 15), y: s.y + fxRange(-6, 8), vx: side * fxRange(0, 10), vy: fxRange(-90, -55), life: fxRange(0.35, 0.55), size: fxRand() < 0.6 ? PX * 2 : PX, color: fxRand() < 0.6 ? HEX.assault : '#ffe2c4', drag: 1, streak: 2 });
        }
      }
    }
  }

  /** 새 로켓과 새 불길을 찾는다. 그리기 직전에 부른다 */
  track(state: RunState): void {
    this.state = state;
    for (const pr of state.projectiles) {
      if (pr.kind !== 'rocket' || !pr.alive || pr.itemId || this.rockets.has(pr)) continue;
      const s = state.squad[pr.owner];
      this.rockets.set(pr, s ? { x: s.x, y: s.y, volley: this.volleyLeft.has(pr.owner) } : { x: pr.x, y: pr.y, volley: false });
    }
    for (const [pr, from] of this.rockets) {
      if (pr.alive) continue;
      this.rockets.delete(pr);
      // 일제 포격: 규칙은 0.25초마다 한 발이라(바꾸지 않는다) 날아가는 로켓은 한둘뿐이다. 터진 뒤에도 줄기를 남겨 여섯 줄기가 부채로 함께 보이게 한다
      if (from.volley) push(this.wakes, { x0: from.x, y0: from.y, x1: pr.x, y1: pr.y, bow: WAKE_BOW[this.wakeSeq++ % WAKE_BOW.length], life: WAKE_SEC, max: WAKE_SEC }, 12);
      if (pr.explode?.rocket?.corrode) {
        // 부식 탄두: 터진 자리에 녹은 얼룩이 남는다
        const r = pr.explode.radius;
        this.kit.decal(pr.x, pr.y, r * 0.55, '#3f8a2a', 0.42, 6);
        for (let k = 0; k < 3; k++) {
          const a = fxRand() * Math.PI * 2;
          this.kit.decal(pr.x + Math.cos(a) * r * 0.45, pr.y + Math.sin(a) * r * 0.45, r * 0.22, '#8ef05a', 0.4, 5);
        }
        this.count('heavy_corrode');
      }
    }
    // 화력 폭풍: 새 불길이 붙었다
    const fires = state.squadFx.fires;
    if (fires.length > this.fires) {
      const z = fires[fires.length - 1];
      if (z.owner >= 0) this.say('heavy_firestorm', z.owner);
    }
    this.fires = fires.length;
  }

  /** 적 아래: 돌입의 발밑 갈매기, 탄막의 부채꼴, 거치 자국 */
  drawGround(ctx: CanvasRenderingContext2D, state: RunState): void {
    for (const s of state.squad) {
      if (s.state !== 'active' || s.abilityStates.length === 0 || !this.kit.visible(s.x, s.y, 0)) continue;
      if (s.lunge && s.lunge.back <= 0 && s.lunge.dist > 4) this.drawWedge(ctx, s, state.time);
      if (hot(s, state.balance.abilityFx.spearhead.maxStacks)) drawHeat(ctx, s, state.time);
      const a = sweepAngle(state, s);
      if (a !== null && s.fx.sweep !== undefined) this.drawFan(ctx, state, s, a);
      if (s.weapon === 'mg' && state.tick - s.firedTick < 14 && s.abilities.includes('heavy_braced')) drawBipod(ctx, s);
    }
  }

  /** 뛰쳐나가 있는 돌격병의 발밑: 나아간 쪽을 가리키는 겹갈매기 */
  private drawWedge(ctx: CanvasRenderingContext2D, s: Soldier, at: number): void {
    const l = s.lunge!;
    const step = visualSettings().reduceMotion ? 0 : (at * 3) % 1;
    ctx.lineWidth = 3;
    ctx.lineCap = 'butt';
    for (let k = 0; k < 2; k++) {
      const d = s.radius + 8 + (k + step) * 8;
      const cx = s.x + l.dirX * d;
      const cy = s.y + s.radius * 0.6 + l.dirY * d * 0.7;
      ctx.strokeStyle = `rgba(${k === 0 ? RGB.assault : '255, 226, 196'}, ${(0.8 - (k + step) * 0.3).toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(cx - l.dirX * 7 - l.dirY * 8, cy - l.dirY * 5 + l.dirX * 6);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx - l.dirX * 7 + l.dirY * 8, cy - l.dirY * 5 - l.dirX * 6);
      ctx.stroke();
    }
  }

  /** 탄막: 훑는 부채꼴의 옅은 바닥과 가장자리 점선, 지금 총구가 향하는 줄 */
  private drawFan(ctx: CanvasRenderingContext2D, state: RunState, s: Soldier, now: number): void {
    const arc = state.balance.abilityFx.suppress.arc;
    const mid = s.fx.sweep!;
    const R = Math.min(440, this.sweepR.get(s.index) ?? 380);
    ctx.fillStyle = `rgba(${RGB.heavy}, 0.07)`;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.arc(s.x, s.y, R, mid - arc, mid + arc);
    ctx.closePath();
    ctx.fill();
    // 지금 훑는 줄: 좁고 밝은 쐐기
    ctx.fillStyle = 'rgba(255, 244, 214, 0.16)';
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.arc(s.x, s.y, R, now - 0.05, now + 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `rgba(${RGB.heavy}, 0.6)`;
    for (const edge of [mid - arc, mid + arc]) {
      const cx = Math.cos(edge);
      const cy = Math.sin(edge);
      for (let d = 40; d < R; d += 18) ctx.fillRect(snapPx(s.x + cx * d), snapPx(s.y + cy * d), PX * 2, PX);
    }
    const n = Math.max(4, Math.round((arc * 2 * R) / 18));
    for (let k = 0; k <= n; k++) {
      const a = mid - arc + (k / n) * arc * 2;
      ctx.fillRect(snapPx(s.x + Math.cos(a) * R), snapPx(s.y + Math.sin(a) * R), PX * 2, PX);
    }
  }

  /** 적 위, 대원 아래: 로켓 연기 꼬리, 돌입의 줄, 정밀 사격의 줄과 십자, 급소 십자, 다음 로켓의 꺾쇠 */
  drawMid(ctx: CanvasRenderingContext2D): void {
    const { kit } = this;
    ctx.lineCap = 'butt';
    if (this.wakes.length > 0) drawWakes(ctx, this.wakes);
    for (const [pr, from] of this.rockets) {
      if (!pr.alive || !kit.visible(pr.x, pr.y, 120)) continue;
      // 일제 포격의 로켓은 쏜 자리까지 꼬리가 이어진다
      const len = Math.min(from.volley ? 520 : 170, Math.hypot(pr.x - from.x, pr.y - from.y));
      if (len < 8) continue;
      const sp = Math.hypot(pr.vx, pr.vy) || 1;
      const ux = pr.vx / sp;
      const uy = pr.vy / sp;
      // 굵은 연기 꼬리: 머리 쪽이 굵고 짙다 (그라데이션 없이 세 토막)
      for (const [a, b, w, alpha] of [[1, 0.6, 6, 0.24], [0.6, 0.28, 10, 0.4], [0.28, 0.06, 13, 0.58]] as const) {
        ctx.strokeStyle = `rgba(176, 170, 158, ${alpha})`;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(pr.x - ux * len * a, pr.y - uy * len * a);
        ctx.lineTo(pr.x - ux * len * b, pr.y - uy * len * b);
        ctx.stroke();
      }
      ctx.strokeStyle = '#ffd9a0';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(pr.x - ux * 16, pr.y - uy * 16);
      ctx.lineTo(pr.x - ux * 4, pr.y - uy * 4);
      ctx.stroke();
    }
    for (const b of this.brackets) if (kit.visible(b.x, b.y, b.r)) drawBracket(ctx, b);
    for (const st of this.streaks) drawStreak(ctx, st);
    for (const l of this.lines) drawLine(ctx, l);
    for (const m of this.marks) {
      if (!kit.visible(m.x, m.y, 0)) continue;
      const k = progress(m);
      ctx.globalAlpha = Math.min(1, (1 - k) * 2.5);
      pixelCross(ctx, m.x, m.y - m.r - 6 - k * 6, PX * 3, k < 0.25 ? '#ffffff' : HEX.sniper);
    }
    ctx.globalAlpha = 1;
  }

  /** 대원 위: 보호막의 막, 버티기의 꺾쇠, 날아가는 십자, 빛기둥, 겹화살, 돌입의 큰 총구 불꽃 */
  drawOver(ctx: CanvasRenderingContext2D, state: RunState, at: number): void {
    const { kit } = this;
    const still = visualSettings().reduceMotion;
    const morale = state.squadFx.moraleLeft;
    for (const s of state.squad) {
      if (s.state !== 'active' || !kit.visible(s.x, s.y, 0)) continue;
      const big = s.mech ? 1.7 : 1;
      // 의무병이 건 보호막: 몸을 감싼 얇은 막과 도는 반짝임
      if (s.cells && s.cells.shield > 0 && s.cells.warded && !this.wraps.some((w) => w.index === s.index)) {
        ctx.strokeStyle = 'rgba(214, 236, 255, 0.5)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(s.x, s.y - 2, (s.radius + 7) * big, (s.radius + 10) * big, 0, 0, Math.PI * 2);
        ctx.stroke();
        const g = still ? -0.9 : at * 2.2 + s.index;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(snapPx(s.x + Math.cos(g) * (s.radius + 7) * big), snapPx(s.y - 2 + Math.sin(g) * (s.radius + 10) * big), PX * 2, PX);
      }
      // 사기 진작이 이어지는 동안: 어깨 위 겹화살 (끝나기 전에 깜박인다)
      if (morale > 0 && !(morale < 1 && Math.floor(at * 8) % 2 === 0) && !this.risers.some((r) => r.index === s.index)) {
        chevronsUp(ctx, s.x - (s.radius + 9) * big, s.y - s.radius * big - 4 + (still ? 0 : Math.round(Math.sin(at * 5 + s.index) * 1.5)), 2, HEX.support);
      }
      // 돌입: 코앞의 큰 총구 불꽃
      if (s.lunge && s.lunge.back <= 0 && state.tick - s.firedTick <= 2) drawBlast(ctx, s);
    }
    for (const h of this.holds) {
      const s = state.squad[h.index];
      if (!s || s.state !== 'active') continue;
      drawBrace(ctx, s, progress(h), at, still);
    }
    for (const w of this.wraps) {
      const s = state.squad[w.index];
      const k = progress(w);
      if (!s || k < 0) continue;
      drawWrap(ctx, s, k, 0);
      if (w.double) drawWrap(ctx, s, Math.max(0, k * 1.25 - 0.25), 5);
    }
    for (const f of this.flyers) {
      const s = state.squad[f.index];
      const k = progress(f);
      if (!s || k < 0) continue;
      const e = k * k * (3 - 2 * k);
      const x = f.x0 + (s.x - f.x0) * e;
      const y = f.y0 + (s.y - 6 - f.y0) * e - Math.sin(k * Math.PI) * 16;
      // 지나온 길의 점 셋과 큰 십자
      ctx.fillStyle = f.heal ? 'rgba(108, 240, 138, 0.6)' : 'rgba(127, 212, 255, 0.7)';
      for (let t = 1; t <= 3; t++) {
        const b = Math.max(0, e - t * 0.09);
        const kb = Math.max(0, k - t * 0.07);
        ctx.fillRect(snapPx(f.x0 + (s.x - f.x0) * b), snapPx(f.y0 + (s.y - 6 - f.y0) * b - Math.sin(kb * Math.PI) * 16), PX * (t < 3 ? 2 : 1), PX * (t < 3 ? 2 : 1));
      }
      pixelCross(ctx, x, y, PX * 5, f.heal ? HEAL : WHITE);
    }
    for (const l of this.lights) {
      const s = state.squad[l.index];
      const k = progress(l);
      if (!s || k < 0) continue;
      drawLight(ctx, s, k);
    }
    for (const r of this.risers) {
      const s = state.squad[r.index];
      const k = progress(r);
      if (!s || k < 0 || s.state !== 'active') continue;
      ctx.globalAlpha = Math.min(1, (1 - k) * 3);
      chevronsUp(ctx, s.x, s.y - s.radius - 12 - (still ? 12 : k * 26), 3, k < 0.3 ? '#ffffff' : HEX.support, 4);
    }
    ctx.globalAlpha = 1;
  }

  counts() {
    return { streaks: this.streaks.length, lines: this.lines.length, marks: this.marks.length, brackets: this.brackets.length, wraps: this.wraps.length, flyers: this.flyers.length, lights: this.lights.length, risers: this.risers.length, holds: this.holds.length, rockets: this.rockets.size };
  }
}

/** 몸 둘레에 열기가 오르는가: 선봉이 가득 찼거나 광란 돌격으로 돌입이 이어지는 중 */
export function hot(s: Pick<Soldier, 'abilityStates' | 'fx'>, maxStacks: number): boolean {
  for (const a of s.abilityStates) {
    if (a.activeLeft <= 0) continue;
    if (a.id === 'assault_spearhead' && (a.stacks ?? 0) >= maxStacks) return true;
    if (a.id === 'assault_close_quarters' && (s.fx.frenzyExtra ?? 0) > 0) return true;
  }
  return false;
}

/** 몸 둘레의 열기: 발밑에서 뛰는 주황 겹테 (선봉이 가득 찼거나 광란 돌격 중) */
function drawHeat(ctx: CanvasRenderingContext2D, s: Soldier, at: number): void {
  const beat = visualSettings().reduceMotion ? 0 : Math.round(Math.sin(at * 9 + s.index) * 1.5);
  const y = s.y + s.radius * 0.6;
  ctx.lineWidth = 3;
  ctx.strokeStyle = `rgba(${RGB.assault}, 0.85)`;
  ctx.beginPath();
  ctx.ellipse(s.x, y, s.radius + 9 + beat, (s.radius + 9 + beat) * 0.55, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255, 226, 196, 0.7)';
  ctx.beginPath();
  ctx.ellipse(s.x, y, s.radius + 14 - beat, (s.radius + 14 - beat) * 0.55, 0, 0, Math.PI * 2);
  ctx.stroke();
}

/** 돌입의 줄: 세 줄이 앞으로 쏘아져 나갔다가 꼬리부터 사라진다. 돌아오는 길(faint)은 옅은 두 줄 */
function drawStreak(ctx: CanvasRenderingContext2D, st: Streak): void {
  const k = progress(st);
  const len = Math.hypot(st.x1 - st.x0, st.y1 - st.y0) || 1;
  const ux = (st.x1 - st.x0) / len;
  const uy = (st.y1 - st.y0) / len;
  const head = Math.min(1, k * 5);
  const tail = Math.max(0, (k - 0.45) / 0.55);
  if (head <= tail) return;
  const fade = st.faint ? 0.38 : 1;
  const lanes = st.faint ? [-5, 5] : [-9, 0, 9];
  for (const off of lanes) {
    const mid = off === 0;
    // 가운데 줄이 가장 길고, 옆줄은 조금 늦게 따라온다
    const a = mid ? tail : Math.min(head, tail + 0.12);
    const b = mid ? head : Math.max(a, head - 0.1);
    const x0 = st.x0 + ux * len * a - uy * off;
    const y0 = st.y0 + uy * len * a + ux * off;
    const x1 = st.x0 + ux * len * b - uy * off;
    const y1 = st.y0 + uy * len * b + ux * off;
    const hx = (x0 + x1) / 2;
    const hy = (y0 + y1) / 2;
    // 꼬리는 가늘고 옅게, 머리는 굵게 (그라데이션 없이 두 토막)
    ctx.strokeStyle = `rgba(${RGB.assault}, ${(0.4 * fade).toFixed(2)})`;
    ctx.lineWidth = mid ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.strokeStyle = mid && (st.far || !st.faint) ? `rgba(255, 240, 224, ${(0.9 * fade).toFixed(2)})` : `rgba(${RGB.assault}, ${(0.85 * fade).toFixed(2)})`;
    ctx.lineWidth = mid ? (st.far ? 6 : 5) : 3;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  if (st.faint) return;
  // 머리의 갈매기
  const hx = st.x0 + ux * len * head;
  const hy = st.y0 + uy * len * head;
  ctx.strokeStyle = `rgba(255, 240, 224, ${(1 - tail).toFixed(2)})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(hx - ux * 10 - uy * 12, hy - uy * 10 + ux * 12);
  ctx.lineTo(hx + ux * 4, hy + uy * 4);
  ctx.lineTo(hx - ux * 10 + uy * 12, hy - uy * 10 - ux * 12);
  ctx.stroke();
}

/** 정밀 사격: 화면을 가로지르는 가는 흰 줄과 표적으로 조여드는 십자. 표적 지정은 점선 */
function drawLine(ctx: CanvasRenderingContext2D, l: Line): void {
  const k = progress(l);
  const f = 1 - k;
  if (l.dashed) {
    const len = Math.hypot(l.x1 - l.x0, l.y1 - l.y0) || 1;
    const ux = (l.x1 - l.x0) / len;
    const uy = (l.y1 - l.y0) / len;
    const reach = Math.min(1, k * 3) * len;
    ctx.globalAlpha = Math.min(1, f * 2);
    for (let d = 26; d < reach - l.r; d += 14) {
      const x = snapPx(l.x0 + ux * d);
      const y = snapPx(l.y0 + uy * d);
      ctx.fillStyle = INK;
      ctx.fillRect(x - PX, y - PX, PX * 3, PX * 3);
      ctx.fillStyle = '#eaffee';
      ctx.fillRect(x - PX / 2, y - PX / 2, PX * 2, PX * 2);
    }
    ctx.globalAlpha = 1;
    return;
  }
  ctx.strokeStyle = `rgba(${RGB.sniper}, ${(0.45 * f).toFixed(2)})`;
  ctx.lineWidth = 11 * f + 1;
  ctx.beginPath();
  ctx.moveTo(l.x0, l.y0);
  ctx.lineTo(l.x1, l.y1);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(1, f * 1.6).toFixed(2)})`;
  ctx.lineWidth = 3 * f + 1;
  ctx.stroke();
  // 표적의 짧은 십자: 네 토막이 바깥에서 조여든다
  const gap = l.r + 5 + f * 12;
  const arm = 9;
  const x = snapPx(l.tx);
  const y = snapPx(l.ty);
  ctx.globalAlpha = Math.min(1, f * 2.2);
  for (const [c, m] of [[INK, PX], ['#ffffff', 0]] as const) {
    ctx.fillStyle = c;
    ctx.fillRect(x - gap - arm - m, y - PX / 2 - m, arm + m * 2, PX + m * 2);
    ctx.fillRect(x + gap - m, y - PX / 2 - m, arm + m * 2, PX + m * 2);
    ctx.fillRect(x - PX / 2 - m, y - gap - arm - m, PX + m * 2, arm + m * 2);
    ctx.fillRect(x - PX / 2 - m, y + gap - m, PX + m * 2, arm + m * 2);
  }
  ctx.globalAlpha = 1;
}

/** 두 번째 로켓이 향하는 곳: 네 모서리 꺾쇠가 조여들고 가운데에 점 둘 (적의 둥근 예고와 모양이 다르다) */
function drawBracket(ctx: CanvasRenderingContext2D, b: Spot): void {
  const k = progress(b);
  const d = b.r * (0.62 + Math.max(0, 0.3 - k) * 0.8);
  const len = Math.max(PX * 4, b.r * 0.28);
  ctx.globalAlpha = Math.min(1, (1 - k) * 4) * 0.95;
  for (const [c, m] of [[INK, PX / 2], [WHITE, 0]] as const) {
    ctx.fillStyle = c;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const x = snapPx(b.x + sx * d);
        const y = snapPx(b.y + sy * d * 0.8);
        ctx.fillRect((sx < 0 ? x : x - len + PX) - m, y - m, len + m * 2, PX + m * 2);
        ctx.fillRect(x - m, (sy < 0 ? y : y - len + PX) - m, PX + m * 2, len + m * 2);
      }
    }
  }
  ctx.fillStyle = HEX.heavy;
  ctx.fillRect(snapPx(b.x) - PX * 3, snapPx(b.y) - PX, PX * 2, PX * 2);
  ctx.fillRect(snapPx(b.x) + PX, snapPx(b.y) - PX, PX * 2, PX * 2);
  ctx.globalAlpha = 1;
}

/** 거치 사격: 발 앞에 벌린 양각대 두 다리와 눌린 자국 */
function drawBipod(ctx: CanvasRenderingContext2D, s: Soldier): void {
  const f = Math.hypot(s.faceX, s.faceY) || 1;
  const ux = s.faceX / f;
  const uy = s.faceY / f;
  const bx = s.x + ux * (s.radius + 6);
  const by = s.y + s.radius * 0.6 + uy * (s.radius + 6) * 0.7;
  // 눌린 자국: 발 앞의 모래색 판
  ctx.fillStyle = `rgba(${RGB.heavy}, 0.28)`;
  ctx.beginPath();
  ctx.ellipse(bx + ux * 6, by + uy * 4, 17, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const [color, w] of [[INK, 6], ['#e3e7ee', 3]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    for (const side of [-1, 1]) {
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + ux * 11 - uy * side * 14, by + uy * 8 + ux * side * 11);
    }
    ctx.stroke();
  }
  ctx.fillStyle = HEX.heavy;
  for (const side of [-1, 1]) ctx.fillRect(snapPx(bx + ux * 11 - uy * side * 14) - PX * 1.5, snapPx(by + uy * 8 + ux * side * 11) - PX, PX * 3, PX * 2);
}

/** 돌입: 코앞에서 터지는 큰 총구 불꽃 (쐐기 두 겹) */
function drawBlast(ctx: CanvasRenderingContext2D, s: Soldier): void {
  const f = Math.hypot(s.faceX, s.faceY) || 1;
  const ux = s.faceX / f;
  const uy = s.faceY / f;
  const mx = s.x + ux * (s.radius + 10);
  const my = s.y + 2 + uy * (s.radius + 10);
  for (const [color, len, half] of [[HEX.assault, 34, 15], ['#fff3d0', 22, 8]] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(mx - uy * half * 0.35, my + ux * half * 0.35);
    ctx.lineTo(mx + ux * len * 0.55 - uy * half, my + uy * len * 0.55 + ux * half);
    ctx.lineTo(mx + ux * len, my + uy * len);
    ctx.lineTo(mx + ux * len * 0.55 + uy * half, my + uy * len * 0.55 - ux * half);
    ctx.lineTo(mx + uy * half * 0.35, my - ux * half * 0.35);
    ctx.closePath();
    ctx.fill();
  }
}

/** 버티기: 몸을 죄는 네 꺾쇠와 흰 테. 무적이 끝날 때까지 남고, 끝나기 전에 깜박인다 */
function drawBrace(ctx: CanvasRenderingContext2D, s: Soldier, k: number, at: number, still: boolean): void {
  if (k > 0.8 && Math.floor(at * 10) % 2 === 0) return;
  const grip = Math.max(0, 1 - k * 8); // 처음에 바깥에서 조여든다
  const rx = s.radius + 8 + grip * 16;
  const ry = s.radius + 11 + grip * 16;
  const pulse = still ? 0 : Math.round(Math.sin(at * 14) * 1);
  ctx.strokeStyle = k < 0.12 ? '#ffffff' : `rgba(${RGB.assault}, 0.9)`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(s.x, s.y - 2, rx - 3 + pulse, ry - 3 + pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  const len = PX * 4;
  for (const [c, m] of [[INK, PX / 2], ['#ffffff', 0]] as const) {
    ctx.fillStyle = c;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const x = snapPx(s.x + sx * rx);
        const y = snapPx(s.y - 2 + sy * ry);
        ctx.fillRect((sx < 0 ? x : x - len + PX) - m, y - m, len + m * 2, PX + m * 2);
        ctx.fillRect(x - m, (sy < 0 ? y : y - len + PX) - m, PX + m * 2, len + m * 2);
      }
    }
  }
}

/** 보호막이 걸리는 순간: 발밑에서 양옆으로 올라가 머리 위에서 닫히는 막. grow = 겹의 바깥 여유 */
function drawWrap(ctx: CanvasRenderingContext2D, s: Soldier, k: number, grow: number): void {
  if (k <= 0) return;
  const big = s.mech ? 1.7 : 1;
  const rx = (s.radius + 7) * big + grow;
  const ry = (s.radius + 10) * big + grow;
  const sweep = Math.min(1, k * 1.8) * Math.PI;
  const fade = k < 0.75 ? 1 : (1 - k) * 4;
  for (const [color, w] of [[`rgba(${RGB.support}, ${(0.45 * fade).toFixed(2)})`, 5], [`rgba(255, 255, 255, ${(0.95 * fade).toFixed(2)})`, 2]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.ellipse(s.x, s.y - 2, rx, ry, 0, Math.PI / 2, Math.PI / 2 + sweep);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(s.x, s.y - 2, rx, ry, 0, Math.PI / 2 - sweep, Math.PI / 2);
    ctx.stroke();
  }
}

/** 쓰러진 대원에게 내려오는 빛: 위에서 내려온 기둥이 닿으면 십자가 솟는다 */
function drawLight(ctx: CanvasRenderingContext2D, s: Soldier, k: number): void {
  const fall = Math.min(1, k * 3.5);
  const fade = k < 0.45 ? 1 : Math.max(0, 1 - (k - 0.45) / 0.55);
  const top = s.y - 170;
  const bottom = top + (s.y + 4 - top) * fall;
  for (const [w, alpha] of [[30, 0.1], [16, 0.2], [4, 0.75]] as const) {
    ctx.fillStyle = `rgba(214, 236, 255, ${(alpha * fade).toFixed(2)})`;
    ctx.fillRect(snapPx(s.x - w / 2), top, w, bottom - top);
  }
  if (fall < 1) return;
  ctx.globalAlpha = fade;
  pixelCross(ctx, s.x, s.y - s.radius - 14 - k * 14, PX * 4, WHITE);
  ctx.globalAlpha = 1;
}

let active: ClassFx | null = null;

/** 지금 그리는 전장의 병과 효과 (CombatFx 가 프레임마다 알린다) */
export function setActiveClassFx(fx: ClassFx | null): void {
  active = fx;
}

/** 대원 위에 그리는 병과 효과. abilityFxView 가 연막·장막과 같은 층에서 부른다 */
export function drawClassFxOver(ctx: CanvasRenderingContext2D, state: RunState, at: number): void {
  active?.drawOver(ctx, state, at);
}

/**
 * 일제 포격이 지나간 줄기: 쏜 자리에서 터진 자리까지 남는 연기와, 처음 잠깐 달아오른 심지.
 * 색마다 한 경로로 모아 긋는다 (그라데이션 없이 굵기와 투명도 두 단)
 */
function drawWakes(ctx: CanvasRenderingContext2D, wakes: readonly Wake[]): void {
  ctx.lineCap = 'butt';
  for (const [w, alpha, hot] of [[11, 0.3, false], [5, 0.5, false], [2, 0.95, true]] as const) {
    for (const k of wakes) {
      const f = k.life / k.max;
      // 심지는 처음 0.35초만 밝고, 연기는 천천히 옅어진다
      const a = hot ? Math.max(0, (f - 0.8) / 0.2) : Math.min(1, f * 1.6);
      if (a <= 0.02) continue;
      // 쏜 대원의 몸은 가리지 않게 조금 떨어진 데서 시작한다
      const dx = k.x1 - k.x0;
      const dy = k.y1 - k.y0;
      const d = Math.hypot(dx, dy) || 1;
      const s = Math.min(0.5, 22 / d);
      // 연기는 시간이 갈수록 옆으로 밀려 휜다 (심지는 곧다)
      const side = hot ? 0 : k.bow * (0.25 + 0.75 * (1 - f)) * Math.min(70, d * 0.22);
      ctx.strokeStyle = hot ? `rgba(255, 233, 184, ${(alpha * a).toFixed(2)})` : `rgba(176, 170, 158, ${(alpha * a).toFixed(2)})`;
      ctx.lineWidth = hot ? w : w + (1 - f) * 5;
      ctx.beginPath();
      ctx.moveTo(k.x0 + dx * s, k.y0 + dy * s);
      ctx.quadraticCurveTo(k.x0 + dx * 0.5 - (dy / d) * side * 2, k.y0 + dy * 0.5 + (dx / d) * side * 2, k.x1, k.y1);
      ctx.stroke();
    }
  }
}

