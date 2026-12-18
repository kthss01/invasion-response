// 봇으로 공중전 한 판을 끝까지 돌린다 (테스트·밸런스 측정 공용, 결정적).
import { makeInterceptor } from '../content/aircraft';
import type { AirReport, UfoClass } from '../squad/contract';
import { createAirRun, setAirInput, stepAir, chooseAirCard, useModule, type AirState } from './air';
import { airBotInput } from './bot';
import type { AirCardId } from '../content/aircraft';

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
}

/** 카드 선호 순서 (앞에 있을수록 먼저 고른다) */
const CARD_PREF: AirCardId[] = ['weapon', 'firepower', 'repair', 'mod-plating', 'mod-dodge', 'mod-aim', 'mod-track', 'orbitDrone', 'speed', 'agility', 'rearGun', 'chaff', 'magnet'];

export function pickCard(state: AirState): number {
  let best = 0;
  let bestRank = Infinity;
  state.levelUpChoices.forEach((id, i) => {
    const r = CARD_PREF.indexOf(id);
    if (r >= 0 && r < bestRank) {
      bestRank = r;
      best = i;
    }
  });
  return best;
}

export function runBot(opts: BotRunOptions): { state: AirState; report: AirReport; levelUps: number } {
  const rec = makeInterceptor('bot', '시험기', opts.hullType ?? 'interceptor', opts.weaponPart ?? 'air-missile', opts.moduleParts ?? []);
  const state = createAirRun({
    contact: { id: 'c-bot', ufoClass: opts.ufoClass, bossHpFrac: opts.bossHpFrac ?? 1 },
    interceptor: rec,
    alienStage: opts.alienStage ?? 0,
    seed: opts.seed,
  });
  const maxTicks = Math.round((opts.maxSec ?? 400) * 60);
  let levelUps = 0;
  for (let i = 0; i < maxTicks && state.phase !== 'ended'; i++) {
    if (state.phase === 'levelup') {
      chooseAirCard(state, pickCard(state));
      levelUps++;
      continue;
    }
    const inp = airBotInput(state);
    setAirInput(state, inp.x, inp.y);
    if (inp.module !== null) useModule(state, inp.module);
    stepAir(state);
    state.events.length = 0;
  }
  return { state, report: state.report!, levelUps };
}
