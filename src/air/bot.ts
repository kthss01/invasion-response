// 공중전 자동 조종 봇 (밸런스 측정·테스트·E2E 용). 시뮬레이션 상태만 읽고 입력 벡터를 돌려준다.
// 규칙: 가까운 적 탄·작은 비행체·기뢰는 피하고, 모선과 무장 사거리 안쪽 거리를 유지하며,
// 탄이 몰리면 회피 기동, 모선에서 멀면 부스트를 쓴다.
import { AIR_MODULES } from '../content/aircraft';
import type { AirState } from './state';
import { Rng } from '../core/rng';
import { avoidance } from './steer';

export interface AirBotInput {
  x: number;
  y: number;
  /** 사용할 능동 모듈 키 (없으면 null) */
  module: number | null;
  /** 회피 기동 사용 */
  roll: boolean;
  /** 부스트 누름 */
  boost: boolean;
  /** 대형 미사일 발사 키 (고정이 끝났을 때) */
  missile: boolean;
}

/** 잘못 피하는 판단 한 번이 이어지는 시간(초)과, 틀어지는 각도 범위(라디안) */
const VEER_TIME = 0.6;
const VEER_ANGLE: [number, number] = [0.9, 2.2];

/**
 * 사람 같은 실수 (균형 측정용). rate 0~1 이고 세 가지를 틀린다:
 * 위협마다 rate 확률로 끝까지 못 본다 / 0.6초마다 rate 절반의 확률로 엉뚱한 쪽으로 피한다 /
 * 회피 기동이 필요한 순간마다 rate 확률로 누르지 못한다.
 * 시뮬레이션 난수를 쓰지 않아 전투 자체는 바뀌지 않고, 같은 시드면 같은 실수를 한다.
 */
export class BotMistakes {
  private readonly rng: Rng;
  private readonly seen = new WeakMap<object, boolean>();
  private veerUntil = -1;
  private veer = 0;
  private rollNeeded = false;
  private rollMissed = false;

  constructor(
    private readonly rate: number,
    seed: number,
  ) {
    this.rng = new Rng((seed ^ 0x5bd1e995) >>> 0);
  }

  readonly sees = (threat: object): boolean => {
    let v = this.seen.get(threat);
    if (v === undefined) {
      v = this.rng.next() >= this.rate;
      this.seen.set(threat, v);
    }
    return v;
  };

  /** 지금 회피 방향에 더할 각도 (대부분 0) */
  turn(time: number): number {
    if (time >= this.veerUntil) {
      this.veerUntil = time + VEER_TIME;
      const wrong = this.rng.next() < this.rate * 0.5;
      this.veer = wrong ? this.rng.range(VEER_ANGLE[0], VEER_ANGLE[1]) * (this.rng.next() < 0.5 ? -1 : 1) : 0;
    }
    return this.veer;
  }

  /** 회피 기동을 누르는가. 놓치면 그 위기가 지나갈 때까지 놓친다 */
  roll(needed: boolean): boolean {
    if (needed && !this.rollNeeded) this.rollMissed = this.rng.next() < this.rate;
    this.rollNeeded = needed;
    return needed && !this.rollMissed;
  }
}

export function airBotInput(state: AirState, mistakes?: BotMistakes): AirBotInput {
  const c = state.craft[0];
  const av = avoidance(state, c, mistakes?.sees);
  let fx = av.x;
  let fy = av.y;
  const veer = mistakes ? mistakes.turn(state.time) : 0;
  if (veer !== 0) {
    fx = av.x * Math.cos(veer) - av.y * Math.sin(veer);
    fy = av.x * Math.sin(veer) + av.y * Math.cos(veer);
  }
  const b = state.boss;
  const range = c.weapon.range;
  let far = false;
  if (b && b.alive && b.dyingLeft < 0) {
    // 모선 쪽, 무장 사거리 안쪽 거리를 유지 (모선 기준 요격기 방향으로 hold 만큼 떨어진 지점)
    const hold = Math.min(range * 0.7, 300);
    const away = Math.atan2(c.y - b.y, c.x - b.x);
    const tx = b.x + Math.cos(away) * hold;
    const ty = b.y + Math.sin(away) * hold;
    const dx = tx - c.x;
    const dy = ty - c.y;
    const d = Math.hypot(dx, dy);
    far = d > 420;
    if (d > 30) {
      const w = d > 200 ? 1.6 : 1.1;
      fx += (dx / d) * w;
      fy += (dy / d) * w;
    }
  }
  const len = Math.hypot(fx, fy);
  let module: number | null = null;
  for (const m of state.modules) {
    const def = AIR_MODULES[m.id];
    if (def.kind !== 'active' || m.cooldown > 0 || m.charges <= 0) continue;
    if (m.id === 'mod-aim' && b && b.alive && !b.shielded) module = m.key;
    if (m.id === 'mod-track' && b && b.alive && state.contactLeft < 4 && b.hp / b.maxHp < 0.6) module = m.key;
  }
  // 회피 기동: 탄이 몰리면 쓴다 (충전이 있을 때)
  // 쫓아온 적 미사일도 회피 기동(유인탄)으로 떨친다
  const danger = av.threat >= 2 || av.missile < 100;
  const roll = (mistakes ? mistakes.roll(danger) : danger) && c.rollCharges > 0 && c.dashLeft <= 0;
  // 대형은 보호막이 꺼진 모선에 쏘고, 막혀 있으면 뭉친 무리에 쏜다
  const missile = c.missile?.manual === true && c.seek !== null && c.seek.left <= 0;
  const boost = far && c.boost > 0.35;
  if (len < 0.15) return { x: 0, y: 0, module, roll, boost: false, missile };
  return { x: fx / len, y: fy / len, module, roll, boost, missile };
}
