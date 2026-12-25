// 60초 전투에서 소리가 몇 번 나고 몇 개가 상한에 걸려 버려지는지 잰다 (작업 09 B).
// 테스트 모드의 상황 카드를 봇으로 돌리고, 게임과 같은 길(GameAudio → 연출 → 엔진 → 발음 제한)로 소리를 청한다.
// 가짜 AudioContext 를 쓰므로 소리는 나지 않는다. 시드가 같으면 전투는 같다 (소리의 높낮이 흔들기만 난수다).
// 실행: npm run sim:balance -- tools/audio-battle.sim.ts --silent=false --reporter=verbose
//   LINE=0|1   모든 대원의 병과 능력을 한 갈래로 7계급까지 채운다 (카드는 늘 앞 갈래라 탄막·경직탄·보호막은 LINE=1 로만 나온다)
//   여러 판은 CARDS 를 나눠 동시에 돌리면 빠르다 (한 카드 60초 × 3판에 20초쯤)
//   SPAWN=controller   20초마다 이 적을 한 기 더 부른다 (통제체의 정신 공격처럼 카드에 잘 안 나오는 소리)
//   SPAWN_HP=10   부른 적의 체력 배율 (봇이 금세 잡아 제 행동을 하기 전에 죽을 때)
//   CARDS=shift-enhanced,mech-front   잴 카드 (기본: 아래 CARDS)   SEEDS=3   카드마다 판 수   SEC=60   한 판의 길이
import { it } from 'vitest';
import { GameAudio } from '../src/audio';
import { SOUNDS, type SoundDef, type SoundId } from '../src/audio/sounds';
import { BALANCE } from '../src/content/balance';
import { ABILITIES } from '../src/content/classes';
import { ReloadSteps } from '../src/presentation/soldier/reloadSteps';
import { defaultConfig, normalizeSoldier } from '../src/sandbox/config';
import { buildRunLaunch } from '../src/sandbox/launch';
import { findScenario } from '../src/sandbox/scenarios';
import { applyScene } from '../src/sandbox/scenes';
import { attachSandbox, sandboxSpawn, type SandboxSpawnKind } from '../src/sandbox/tools';
import { chooseTactic } from '../src/simulation/shift';
import { step } from '../src/simulation/simulation';
import { createRunState } from '../src/simulation/state';
import { levelBot } from './level/bot';

const CARDS = (process.env.CARDS ?? 'shift-enhanced,shift-late,mech-front,psi-scatter,psi-shelter').split(',');
const SEEDS = Number(process.env.SEEDS ?? 3);
const SEC = Number(process.env.SEC ?? 60);
const LINE = process.env.LINE;
const SPAWN = process.env.SPAWN as SandboxSpawnKind | undefined;
const SPAWN_HP = Number(process.env.SPAWN_HP ?? 1);

/** 소리 하나의 셈: 청한 수, 난 수, 까닭별로 버려진 수 */
interface Row {
  asked: number;
  played: number;
  dropped: Record<string, number>;
}

function fakeContext(): { currentTime: number } {
  const param = () => ({ value: 1, setValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = (more: object = {}) => ({ connect: <T>(n: T): T => n, disconnect() {}, ...more });
  return {
    currentTime: 0,
    state: 'running',
    destination: node(),
    createGain: () => node({ gain: param() }),
    createBiquadFilter: () => node({ frequency: param(), Q: param() }),
    createStereoPanner: () => node({ pan: param() }),
    createDynamicsCompressor: () => node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
    createBufferSource: () => node({ playbackRate: param(), start() {}, stop() {} }),
    resume: () => Promise.resolve(),
  } as unknown as { currentTime: number };
}

async function battle(card: string, seed: number): Promise<{ rows: Map<string, Row>; sec: number; peak: number }> {
  const c = findScenario(card)!.apply(defaultConfig());
  if (LINE !== undefined) {
    c.ground.squad = c.ground.squad.map((s) => {
      if (s.classId === 'rookie') return s;
      const picks = ABILITIES.filter((a) => a.classId === s.classId && a.line === Number(LINE)).map((a) => a.id);
      return normalizeSoldier({ ...s, rank: 7, picks });
    });
  }
  const launch = buildRunLaunch(c.ground);
  const state = createRunState(launch.mission.seed + seed * 1009, BALANCE, launch);
  attachSandbox(state, { invincible: false, spawnPaused: false });
  applyScene(state, c.ground.scene);

  const ctx = fakeContext();
  const audio = new GameAudio(
    { createContext: () => ctx as unknown as AudioContext, renderer: () => async (d) => ({ duration: d.dur }) as AudioBuffer, store: null, music: false },
    { synth: null, makeUtterance: null },
  );
  const e = audio.engine;
  e.unlock();
  await e.whenReady();
  audio.setMode('run');

  const rows = new Map<string, Row>();
  const ask = e.limiter.tryStart.bind(e.limiter);
  let peak = 0;
  e.limiter.tryStart = (id, now, dur, policy) => {
    const why = ask(id, now, dur, policy);
    const r = rows.get(id) ?? { asked: 0, played: 0, dropped: {} };
    rows.set(id, r);
    r.asked++;
    if (why) r.dropped[why] = (r.dropped[why] ?? 0) + 1;
    else r.played++;
    peak = Math.max(peak, e.limiter.activeVoices);
    return why;
  };

  const steps = new ReloadSteps();
  const dt = BALANCE.run.fixedDt;
  let t = 0;
  for (; t < SEC && !state.outcome; t += dt) {
    if (state.phase === 'levelup' && state.shift) chooseTactic(state, (seed + state.shift.picks.length) % state.shift.choices.length);
    if (SPAWN && Math.floor(t / 20) !== Math.floor((t - dt) / 20)) {
      const n = sandboxSpawn(state, SPAWN);
      for (const x of state.enemies.slice(-n)) x.hp = x.maxHp = x.maxHp * SPAWN_HP;
    }
    levelBot(state, 'standard');
    step(state);
    ctx.currentTime += dt;
    audio.onRun(state, steps.update(state));
    state.events.length = 0;
  }
  return { rows, sec: t, peak };
}

const ours = (id: string): boolean => /^(mech_|psi_|mind_|class_|fire_cannon|ability_)/.test(id);
const pct = (a: number, b: number): string => (b ? `${((a / b) * 100).toFixed(1)}%` : '-');

for (const card of CARDS) {
  it(`소리 횟수: ${card}`, { timeout: 300_000 }, async () => {
    const sum = new Map<string, Row>();
    const why: Record<string, number> = {};
    let sec = 0;
    let peak = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      const b = await battle(card, seed);
      sec += b.sec;
      peak = Math.max(peak, b.peak);
      for (const [id, r] of b.rows) {
        const s = sum.get(id) ?? { asked: 0, played: 0, dropped: {} };
        sum.set(id, s);
        s.asked += r.asked;
        s.played += r.played;
        for (const [k, n] of Object.entries(r.dropped)) {
          s.dropped[k] = (s.dropped[k] ?? 0) + n;
          why[k] = (why[k] ?? 0) + n;
        }
      }
    }
    const per = (n: number): string => ((n * 60) / sec).toFixed(1);
    const total = (pick: (id: string) => boolean): [number, number] => {
      let a = 0;
      let p = 0;
      for (const [id, r] of sum) if (pick(id)) [a, p] = [a + r.asked, p + r.played];
      return [a, p];
    };
    const [asked, played] = total(() => true);
    const [oa, op] = total(ours);
    const lines = [
      `\n### ${card} — ${SEEDS}판, 모두 ${sec.toFixed(0)}초. 60초로 고친 횟수`,
      `전체: 청한 ${per(asked)}, 난 ${per(played)}, 버려진 ${pct(asked - played, asked)} (${Object.entries(why).map(([k, n]) => `${k} ${per(n)}`).join(', ')}), 동시에 울린 최대 ${peak}`,
      `이번 소리(기갑·감응·병과·정신 공격): 청한 ${per(oa)}, 난 ${per(op)}, 버려진 ${pct(oa - op, oa)}`,
      '| 소리 | 청한 수 | 난 수 | 버려진 비율 | 까닭 |',
      '|---|---|---|---|---|',
    ];
    const list = [...sum].sort((a, b) => Number(ours(b[0])) - Number(ours(a[0])) || b[1].asked - a[1].asked);
    for (const [id, r] of list) {
      if (!ours(id) && r.asked * 60 < sec * 20) continue; // 다른 소리는 60초에 20번 넘게 청한 것만
      const def: SoundDef = SOUNDS[id as SoundId];
      lines.push(`| ${id}${def.loop ? ' (반복음)' : ''} | ${per(r.asked)} | ${per(r.played)} | ${pct(r.asked - r.played, r.asked)} | ${Object.entries(r.dropped).map(([k, n]) => `${k} ${per(n)}`).join(', ') || '-'} |`);
    }
    console.log(lines.join('\n'));
  });
}
