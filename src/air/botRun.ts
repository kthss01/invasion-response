// 봇으로 공중전 한 판을 끝까지 돌린다 (테스트·밸런스 측정 공용, 결정적).
import { makeInterceptor } from '../content/aircraft';
import type { AirReport, PilotRecord, PilotSkills, UfoClass } from '../squad/contract';
import { airRoll, createAirRun, setAirBoost, setAirInput, stepAir, useModule, type AirState } from './air';
import { airBotInput, type AirBotInput } from './bot';

export interface BotRunOptions {
  ufoClass: UfoClass;
  seed: number;
  hullType?: string;
  weaponPart?: string;
  moduleParts?: string[];
  alienStage?: number;
  bossHpFrac?: number;
  /** 최대 진행 시간(초) */
  maxSec?: number;
  /** 파일럿 숙련 (없으면 0) */
  skills?: Partial<PilotSkills>;
  /**
   * 사람에 가까운 조종 흉내 (밸런스 측정용): 입력을 이 간격(초)마다만 바꾸고 회피 기동을 늦게 쓴다.
   * 0 이면 매 틱 반응하는 봇 (기본)
   */
  reaction?: number;
}

/** 봇 입력을 시뮬레이션에 넣는다 (이동·부스트·회피·모듈) */
export function applyBotInput(state: AirState, inp: AirBotInput): void {
  setAirInput(state, inp.x, inp.y);
  setAirBoost(state, inp.boost);
  if (inp.roll) airRoll(state);
  if (inp.module !== null) useModule(state, inp.module);
}

export function runBot(opts: BotRunOptions): { state: AirState; report: AirReport } {
  const rec = makeInterceptor('bot', '시험기', opts.hullType ?? 'interceptor', opts.weaponPart ?? 'air-missile', opts.moduleParts ?? []);
  const sk = opts.skills ?? {};
  const state = createAirRun({
    contact: { id: 'c-bot', ufoClass: opts.ufoClass, bossHpFrac: opts.bossHpFrac ?? 1 },
    interceptor: rec,
    pilot: opts.skills ? botPilot(sk) : null,
    alienStage: opts.alienStage ?? 0,
    seed: opts.seed,
  });
  const maxTicks = Math.round((opts.maxSec ?? 400) * 60);
  const every = Math.max(1, Math.round((opts.reaction ?? 0) * 60));
  let inp: AirBotInput | null = null;
  for (let i = 0; i < maxTicks && state.phase !== 'ended'; i++) {
    if (!inp || state.tick % every === 0) {
      inp = airBotInput(state);
      applyBotInput(state, inp);
    }
    stepAir(state);
    state.events.length = 0;
  }
  return { state, report: state.report! };
}

/** 측정용 파일럿 (숙련만 의미가 있다) */
function botPilot(sk: Partial<PilotSkills>): PilotRecord {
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
  };
}
