// 공중전 무장 검토 측정 (결정 56): 무장 × 비행체 등급마다 카드 없이 봇을 돌려 역할과 낭비를 잰다.
// 실행: SIM=1 npx vitest run tools/air-weapons.sim.ts
// 나눠 돌리기: AIR_WEAPON=air-missile,air-cannon (쉼표 목록), AIR_UFO=scoutSmall, AIR_SEEDS=8, AIR_REACT=0.2
// 시뮬레이션은 고치지 않고 매 틱 상태를 비교해 센다.
import { test } from 'vitest';
import { AIR_WEAPONS } from '../src/content/aircraft';
import { UFO_ORDER, UFOS, type EscortKind } from '../src/content/airWaves';
import { createAirRun, stepAir, type AirState } from '../src/air/air';
import { applyBotInput } from '../src/air/botRun';
import { airBotInput } from '../src/air/bot';
import type { AirShot, Escort } from '../src/air/state';
import { makeInterceptor } from '../src/content/aircraft';
import type { UfoClass } from '../src/squad/contract';

const list = (v: string | undefined, all: readonly string[]) => (v ? v.split(',').filter((x) => all.includes(x)) : [...all]);
const SEEDS = Number(process.env.AIR_SEEDS ?? 8);
const REACT = Number(process.env.AIR_REACT ?? 0.2);
const WEAPONS = list(process.env.AIR_WEAPON, Object.keys(AIR_WEAPONS));
const CLASSES = list(process.env.AIR_UFO, UFO_ORDER) as UfoClass[];

interface Tally {
  runs: number; shot: number; lost: number; winTime: number; hull: number;
  fired: number; hit: number; expired: number; orphan: number;
  dmgBoss: number; dmgEscort: number; overkill: number; blocked: number; time: number;
  kills: Partial<Record<EscortKind, { n: number; t: number }>>;
}

function runOne(weapon: string, ufo: UfoClass, seed: number, t: Tally): void {
  const adv = AIR_WEAPONS[weapon].advOnly ? 'interceptor-adv' : 'interceptor';
  const state: AirState = createAirRun({
    contact: { id: 'w', ufoClass: ufo, bossHpFrac: 1 },
    interceptor: makeInterceptor('w', '측정기', adv, weapon, []),
    alienStage: 0,
    seed,
  });
  const every = Math.max(1, Math.round(REACT * 60));
  const firstInRange = new Map<Escort, number>();
  const range = AIR_WEAPONS[weapon].range;
  for (let i = 0; i < 400 * 60 && state.phase !== 'ended'; i++) {
    // 카드 없음: 레벨업 선택을 그냥 건너뛴다
    if (state.phase === 'levelup') {
      state.pendingLevelUps = 0;
      state.levelUpChoices = [];
      state.phase = 'playing';
    }
    if (state.tick % every === 0) applyBotInput(state, airBotInput(state));
    const shots: AirShot[] = state.shots.slice();
    const escorts: Escort[] = state.escorts.slice();
    const c = state.craft[0];
    for (const e of escorts) {
      if (!firstInRange.has(e) && Math.hypot(e.x - c.x, e.y - c.y) - e.radius <= range) firstInRange.set(e, state.time);
    }
    stepAir(state);
    for (const s of shots) {
      if (s.alive) continue;
      if (s.pierce ? s.hitIds!.length > 0 : s.travelLeft > 0) t.hit++;
      else {
        t.expired++;
        if (s.target && !s.target.alive) t.orphan++; // 노리던 대상이 먼저 죽어 허공으로 간 탄
      }
    }
    for (const e of escorts) {
      if (e.alive || e.hp > 0) continue;
      t.overkill += -e.hp;
      const from = firstInRange.get(e);
      if (from === undefined) continue;
      const k = (t.kills[e.kind] ??= { n: 0, t: 0 });
      k.n++;
      k.t += state.time - from;
    }
    for (const ev of state.events) {
      if (ev.type === 'bossHit') t.dmgBoss += ev.amount;
      else if (ev.type === 'escortHit') t.dmgEscort += ev.amount;
      else if (ev.type === 'bossShieldBlocked') t.blocked++;
    }
    state.events.length = 0;
  }
  t.runs++;
  t.time += state.time;
  t.fired += state.stats.shotsFired;
  t.hull += state.report!.hullAfter / c0(state);
  if (state.report!.outcome === 'shotDown') {
    t.shot++;
    t.winTime += state.report!.timeSec;
  } else if (state.report!.outcome === 'lost') t.lost++;
}

const c0 = (s: AirState) => s.craft[0].hullMax;

test('공중전 무장 검토 표', () => {
  const rows = [
    '| 무장 | 모선 | 격추율 | 손실 | 격추 시간(제한) | 남은 내구 | 초당 피해 모선/소형 | 빗나감 | 대상 잃음 | 초과 피해 | 막힌 탄 | 처치 시간 돌격/사격/군집/방패 |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
  ];
  for (const w of WEAPONS) {
    for (const u of CLASSES) {
      const t: Tally = { runs: 0, shot: 0, lost: 0, winTime: 0, hull: 0, fired: 0, hit: 0, expired: 0, orphan: 0, dmgBoss: 0, dmgEscort: 0, overkill: 0, blocked: 0, time: 0, kills: {} };
      for (let seed = 1; seed <= SEEDS; seed++) runOne(w, u, seed, t);
      const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '-');
      const kt = (k: EscortKind) => (t.kills[k] ? (t.kills[k]!.t / t.kills[k]!.n).toFixed(1) : '-');
      const ended = t.hit + t.expired;
      rows.push(
        `| ${AIR_WEAPONS[w].name} | ${UFOS[u].name} | ${pct(t.shot, t.runs)} | ${pct(t.lost, t.runs)} | ${t.shot ? (t.winTime / t.shot).toFixed(0) : '-'}초 (${UFOS[u].timeSec}) | ${(t.hull / t.runs).toFixed(2)} | ${(t.dmgBoss / t.time).toFixed(0)} / ${(t.dmgEscort / t.time).toFixed(0)} | ${pct(t.expired, ended)} | ${pct(t.orphan, ended)} | ${pct(t.overkill, t.dmgEscort)} | ${(t.blocked / t.runs).toFixed(0)} | ${kt('rusher')} / ${kt('gunship')} / ${kt('swarm')} / ${kt('shield')} |`,
      );
    }
  }
  process.stdout.write(`\n카드 없음, 시드 ${SEEDS}개, 반응 ${REACT}초\n${rows.join('\n')}\n`);
}, 600_000);
