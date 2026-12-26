// 장전 외침 (분대 설계 12.2, 결정 34). 장전을 시작하면 대원 머리 위 말풍선과 짧은 무전 줄로 외친다.
// 무기별 문구 묶음에서 시드 순환으로 고른다(Math.random 없음). 같은 대원은 3초 안에 반복하지 않고,
// 동시에 2개까지만 외친다. 머리 위에는 글 대신 작은 탄창 그림이 잠깐 뜨고, 말은 오른쪽 아래 무전 줄과 음성으로 남는다
// (19 문서 10절: 말풍선이 스킬 표식보다 눈에 띄지 않게). 엄호 규칙(3.5)으로 장전을 미루는 대원은 낮은 확률로 "엄호한다!"를 외친다.
// 표현 전용: 시뮬레이션 상태를 읽기만 하며 결정성과 무관하다.
import { MECH_HEAD } from '../enhanced/mechView';
import { inSuit } from '../enhanced/sources';
import type { GameEvent, RunState } from '../../simulation/state';

/** 무기별 장전 문구 (새 무기 종류는 DEFAULT_LINES 로 떨어진다) */
export const RELOAD_LINES: Readonly<Record<string, readonly string[]>> = {
  rifle: ['리로드!', '장전!', '탄창 교체!', '재장전, 엄호 바람!', '탄창 비었다!'],
  shotgun: ['장전 중!', '산탄 넣는다!', '장전, 잠깐만!'],
  mg: ['탄띠 교체!', '탄띠 간다, 엄호!', '기관총 장전!'],
  sniperRifle: ['장전.', '탄창 교체, 조준 유지.', '재장전!'],
};
const DEFAULT_LINES = ['리로드!', '장전!', '탄창 교체!'];
export const COVER_LINE = '엄호한다!';

/** 같은 대원이 다시 외치기까지 최소 간격(초) */
export const SHOUT_REPEAT_GAP = 3;
/** 화면에 동시에 띄우는 말풍선 수 */
export const SHOUT_MAX_ON_SCREEN = 2;
/** 말풍선 표시 시간(초). 음성 없이 글자만으로도 읽을 수 있는 길이 (결정 73) [잠정] */
export const SHOUT_LIFE = 1.8;
/** 머리 위 표시가 떠 있는 시간(초). 외침의 간격과 소리를 세는 SHOUT_LIFE 보다 짧다 [잠정] */
const SIGN_LIFE = 0.8;
/** 표시의 크기 (월드 단위) */
const SIGN = 16;
/** 엄호 외침 확률 (낮게) */
const COVER_CHANCE = 0.25;
/** 무전 줄 최대 수와 표시 시간(초) */
const CHATTER_MAX = 3;
const CHATTER_LIFE = 3.4;

export interface Shout {
  /** 대원 index */
  index: number;
  text: string;
  /** 외친 시뮬레이션 시간 */
  born: number;
}

export interface ChatterLine {
  name: string;
  text: string;
  born: number;
}

/** 정수 해시 → 0~1 (시드·틱·대원으로 정해지는 의사 난수, 표현 전용) */
function hash01(a: number, b: number, c: number): number {
  let h = (Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c + 1, 0x27d4eb2f)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return (h >>> 0) / 0x100000000;
}

/** 말풍선 상자 (가운데 좌표) */
export interface BubbleBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 말풍선 사이 틈: 테두리 2 + 꼬리 5 */
const BUBBLE_GAP = 8;

/** 이미 놓인 말풍선과 겹치지 않는 높이. 겹치면 그 위로 올린다 */
export function clearBubble(b: BubbleBox, placed: readonly BubbleBox[]): number {
  let y = b.y;
  // 아래에 있는 것부터 보면 한 번 훑어 끝난다
  for (const o of [...placed].sort((p, q) => q.y - p.y)) {
    const apart = Math.abs(b.x - o.x) >= (b.w + o.w) / 2 + 4 || Math.abs(y - o.y) >= (b.h + o.h) / 2 + BUBBLE_GAP;
    if (!apart) y = o.y - (b.h + o.h) / 2 - BUBBLE_GAP;
  }
  return y;
}

export class ReloadShouts {
  private shouts: Shout[] = [];
  private lastAt = new Map<number, number>();
  /** 무기 종류별 다음 문구 순번 (시드에서 시작해 순환) */
  private cursor = new Map<string, number>();
  private chatter: ChatterLine[] = [];
  private seed = 0;

  /** onShout: 말풍선이 뜬 순간 (대원 음성 연결용) */
  constructor(private readonly onShout?: (index: number, text: string) => void) {}

  reset(seed: number): void {
    this.seed = seed >>> 0;
    this.shouts.length = 0;
    this.lastAt.clear();
    this.cursor.clear();
    this.chatter.length = 0;
  }

  /** 무기 문구 묶음에서 다음 문구 (시드 순환) */
  nextLine(kind: string): string {
    const lines = RELOAD_LINES[kind] ?? DEFAULT_LINES;
    const n = this.cursor.get(kind) ?? this.seed % lines.length;
    this.cursor.set(kind, n + 1);
    return lines[n % lines.length];
  }

  private onScreen(at: number): number {
    let n = 0;
    for (const s of this.shouts) if (at - s.born < SHOUT_LIFE) n++;
    return n;
  }

  /** 외칠 수 있으면 외친다 (대원별 반복 간격, 동시 개수 제한) */
  private tryShout(state: RunState, index: number, text: string, at: number): boolean {
    const last = this.lastAt.get(index);
    if (last !== undefined && at - last < SHOUT_REPEAT_GAP) return false;
    if (this.onScreen(at) >= SHOUT_MAX_ON_SCREEN) return false;
    this.lastAt.set(index, at);
    this.shouts.push({ index, text, born: at });
    this.onShout?.(index, text); // 대원 음성 (결정 46): tacticalControls 가 audio.shout 를 연결한다
    const m = state.squad[index];
    if (m) {
      this.chatter.push({ name: m.nickname ? `${m.name} "${m.nickname}"` : m.name, text, born: at });
      if (this.chatter.length > CHATTER_MAX) this.chatter.shift();
    }
    return true;
  }

  /** 시뮬레이션 이벤트 처리 (at = 시뮬레이션 시간) */
  handleEvents(events: readonly GameEvent[], state: RunState, at: number): void {
    this.shouts = this.shouts.filter((s) => at - s.born < SHOUT_LIFE && at >= s.born);
    for (const ev of events) {
      if (ev.type !== 'soldierReload') continue;
      const shouted = this.tryShout(state, ev.index, this.nextLine(ev.kind), at);
      if (!shouted) continue;
      // 엄호 규칙: 탄이 적은데 장전을 미루고 쏘는 대원이 있으면 가끔 "엄호한다!"
      const below = state.balance.squad.coverReloadBelow;
      for (const m of state.squad) {
        if (m.index === ev.index || m.state !== 'active' || m.reloading || m.magazine <= 0) continue;
        if (m.ammo / m.magazine >= below) continue;
        if (hash01(this.seed, state.tick, m.index) < COVER_CHANCE) this.tryShout(state, m.index, COVER_LINE, at);
        break;
      }
    }
    this.chatter = this.chatter.filter((c) => at - c.born < CHATTER_LIFE && at >= c.born);
  }

  /** 지금 화면에 있는 말풍선 */
  active(at: number): readonly Shout[] {
    return this.shouts.filter((s) => at - s.born < SHOUT_LIFE && at >= s.born);
  }

  /** 지금 보일 무전 줄 (오래된 것부터) */
  chatterLines(at: number): readonly ChatterLine[] {
    return this.chatter.filter((c) => at - c.born < CHATTER_LIFE && at >= c.born);
  }

  /** 머리 위 표시 (월드 좌표): 어두운 받침 위의 작은 탄창. "엄호한다!"는 노란 총알 */
  draw(ctx: CanvasRenderingContext2D, state: RunState, at: number): void {
    const placed: BubbleBox[] = [];
    for (const s of this.shouts) {
      const age = at - s.born;
      if (age < 0 || age >= SIGN_LIFE) continue;
      const m = state.squad[s.index];
      if (!m || m.state === 'dead' || m.state === 'extracted') continue;
      const x = Math.round(m.x);
      // 붙어 선 대원의 표시가 서로 덮지 않게 위로 비킨다
      const y = clearBubble({ x, y: Math.round(m.y - (inSuit(m) ? MECH_HEAD - 6 : m.radius) - 20), w: SIGN, h: SIGN }, placed);
      placed.push({ x, y, w: SIGN, h: SIGN });
      ctx.globalAlpha = 0.85 * Math.min(1, (SIGN_LIFE - age) * 5);
      ctx.fillStyle = 'rgba(8, 12, 18, 0.8)';
      ctx.fillRect(x - SIGN / 2, y - SIGN / 2, SIGN, SIGN);
      if (s.text === COVER_LINE) {
        ctx.fillStyle = '#e8c46a';
        for (const dx of [-4, 0, 4]) ctx.fillRect(x + dx - 1, y - 4, 2, 8);
        continue;
      }
      // 탄창이 아래에서 밀려 올라온다
      const slide = Math.round(Math.max(0, 1 - age * 4) * 4);
      ctx.fillStyle = '#aebccb';
      ctx.fillRect(x - 3, y - 5 + slide, 6, 10 - slide);
      ctx.fillStyle = '#4c5a68';
      for (let i = 0; i < 3; i++) if (-3 + i * 3 + slide < 5) ctx.fillRect(x - 3, y - 3 + i * 3 + slide, 6, 1);
    }
    ctx.globalAlpha = 1;
  }
}
