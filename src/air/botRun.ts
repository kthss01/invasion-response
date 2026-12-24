// 봇으로 공중전 한 판을 끝까지 돌린다 (테스트·밸런스 측정 공용, 결정적).
import { makeInterceptor, type WingOrder } from '../content/aircraft';
import { AIR_RUN } from '../content/airWaves';
import type { AirReport, PilotRecord, PilotSkills, UfoClass } from '../squad/contract';
import { airRoll, createAirRun, fireMissile, setAirBoost, setAirInput, stepAir, useModule, type AirState } from './air';
import { airBotInput, BotMistakes, type AirBotInput } from './bot';

export interface BotCraft {
  hullType?: string;
  weaponPart?: string;
  missilePart?: string | null;
  moduleParts?: string[];
  skills?: Partial<PilotSkills>;
  perks?: string[];
}

export interface BotRunOptions {
  ufoClass: UfoClass;
  seed: number;
  hullType?: string;
  weaponPart?: string;
  /** 미사일 부품 (null = 없음, 생략 = 기본 지급) */
  missilePart?: string | null;
  /** 동료 기체 (기체·무장·숙련은 생략하면 편대장과 같다) */
  wing?: BotCraft[];
  /** 편대 명령 (기본 호위기 처리) */
  order?: WingOrder;
  /** 편대장이 제자리에 멈춰 있다 (동료가 다 이기지 않는지 확인용) */
  idle?: boolean;
  /** 편대장의 대형 미사일도 자동 발사 (비교용) */
  autoHeavy?: boolean;
  moduleParts?: string[];
  alienStage?: number;
  bossHpFrac?: number;
  /** 최대 진행 시간(초) */
  maxSec?: number;
  /** 파일럿 숙련 (없으면 0) */
  skills?: Partial<PilotSkills>;
  /** 비행 특기 (skills 가 있을 때만 쓴다). 동료는 생략하면 편대장과 같다 */
  perks?: string[];
  /**
   * 사람에 가까운 조종 흉내 (밸런스 측정용): 입력을 이 간격(초)마다만 바꾸고 회피 기동을 늦게 쓴다.
   * 0 이면 매 틱 반응하는 봇 (기본)
   */
  reaction?: number;
  /** 회피 기동을 쓰지 않는 봇 (처음 하는 사람 흉내, 결정 71 측정) */
  noRoll?: boolean;
  /** 편대장 조종의 실수 비율 0~1 (BotMistakes). 0·생략이면 실수하지 않는다. 동료 기체에는 걸리지 않는다 */
  mistake?: number;
}

/** 측정용 관찰값 (결정 71): 화면 안 적 탄 수 평균·최대 */
export interface BotProbe {
  shotsOnScreenAvg: number;
  shotsOnScreenMax: number;
}

/** 봇 입력을 시뮬레이션에 넣는다 (이동·부스트·회피·모듈) */
export function applyBotInput(state: AirState, inp: AirBotInput): void {
  setAirInput(state, inp.x, inp.y);
  setAirBoost(state, inp.boost);
  if (inp.roll) airRoll(state);
  if (inp.missile) fireMissile(state);
  if (inp.module !== null) useModule(state, inp.module);
}

export function runBot(opts: BotRunOptions): { state: AirState; report: AirReport; probe: BotProbe } {
  const rec = makeInterceptor('bot', '시험기', opts.hullType ?? 'interceptor', opts.weaponPart, opts.moduleParts ?? [], opts.missilePart);
  const sk = opts.skills ?? {};
  const state = createAirRun({
    contact: { id: 'c-bot', ufoClass: opts.ufoClass, bossHpFrac: opts.bossHpFrac ?? 1 },
    interceptor: rec,
    pilot: opts.skills ? botPilot(sk, opts.perks) : null,
    alienStage: opts.alienStage ?? 0,
    seed: opts.seed,
    wing: (opts.wing ?? []).map((w, i) => {
      const ws = w.skills ?? opts.skills;
      return {
        interceptor: makeInterceptor(
          `bot-${i + 2}`,
          `시험기 ${i + 2}`,
          w.hullType ?? opts.hullType,
          w.weaponPart ?? opts.weaponPart,
          w.moduleParts ?? opts.moduleParts ?? [],
          w.missilePart !== undefined ? w.missilePart : opts.missilePart,
        ),
        pilot: ws ? { ...botPilot(ws, w.perks ?? opts.perks), id: `pilot-bot-${i + 2}`, interceptorId: `bot-${i + 2}` } : null,
      };
    }),
  });
  if (opts.order) state.wingOrder = opts.order;
  state.autoHeavy = opts.autoHeavy ?? false;
  const maxTicks = Math.round((opts.maxSec ?? 400) * 60);
  const every = Math.max(1, Math.round((opts.reaction ?? 0) * 60));
  const mistakes = opts.mistake ? new BotMistakes(opts.mistake, opts.seed) : undefined;
  let inp: AirBotInput | null = null;
  let shotSum = 0;
  let shotMax = 0;
  let ticks = 0;
  for (let i = 0; i < maxTicks && state.phase !== 'ended'; i++) {
    if (!inp || state.tick % every === 0) {
      inp = airBotInput(state, mistakes);
      const use = opts.idle ? { ...inp, x: 0, y: 0, roll: false, boost: false } : opts.noRoll ? { ...inp, roll: false } : inp;
      applyBotInput(state, use);
    }
    stepAir(state);
    state.events.length = 0;
    // 화면(편대장 중심 시야) 안의 적 탄 수
    const c0 = state.craft[0];
    let n = 0;
    for (const s of state.enemyShots) if (s.alive && Math.abs(s.x - c0.x) < AIR_RUN.viewWidth / 2 && Math.abs(s.y - c0.y) < AIR_RUN.viewHeight / 2) n++;
    shotSum += n;
    shotMax = Math.max(shotMax, n);
    ticks++;
  }
  return { state, report: state.report!, probe: { shotsOnScreenAvg: ticks ? shotSum / ticks : 0, shotsOnScreenMax: shotMax } };
}

/** 측정용 파일럿 (숙련만 의미가 있다) */
function botPilot(sk: Partial<PilotSkills>, perks: string[] = []): PilotRecord {
  return {
    id: 'pilot-bot',
    name: '시험 조종사',
    callsign: '시험',
    rank: 0,
    xp: 0,
    skills: { aim: sk.aim ?? 0, maneuver: sk.maneuver ?? 0, composure: sk.composure ?? 0 },
    sorties: 0,
    kills: 0,
    escortKills: 0,
    status: 'ready',
    restDays: 0,
    interceptorId: 'bot',
    perks,
  };
}
