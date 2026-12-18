// 개발·E2E 전용 검증 훅. 프로덕션 빌드에는 포함되지 않는다 (main.ts 의 import.meta.env 조건).
// 실시간 6분을 기다리지 않고 브라우저에서 흐름을 검증하기 위해 시뮬레이션을 직접 진행시킨다.
import type { App } from '../app/app';
import { chooseUpgrade } from '../simulation/progression';
import { step } from '../simulation/simulation';

export function installDebugHooks(app: App): void {
  const hooks = {
    app,
    /** 시뮬레이션을 seconds 만큼 즉시 진행. 레벨업 선택이나 종료가 발생하면 멈춘다. */
    fastForward(seconds: number): number {
      const s = app.state;
      if (!s) return 0;
      const n = Math.round(seconds / s.balance.run.fixedDt);
      let i = 0;
      for (; i < n && s.phase === 'playing'; i++) step(s);
      return i * s.balance.run.fixedDt;
    },
    /** 레벨업이 뜨면 첫 선택지를 자동 선택하며 진행. 종료되면 멈춘다. */
    fastForwardAuto(seconds: number): number {
      const s = app.state;
      if (!s) return 0;
      const n = Math.round(seconds / s.balance.run.fixedDt);
      let i = 0;
      for (; i < n && s.phase !== 'ended'; i++) {
        if (s.phase === 'levelup') chooseUpgrade(s, 0);
        step(s);
      }
      return i * s.balance.run.fixedDt;
    },
    snapshot() {
      const s = app.state;
      if (!s) return { mode: app.mode };
      return {
        mode: app.mode,
        phase: s.phase,
        time: s.time,
        hp: s.player.hp,
        x: s.player.x,
        level: s.level,
        kills: s.kills,
        enemies: s.enemies.length,
        bossSpawned: s.bossSpawned,
        outcome: s.outcome,
        choices: s.levelUpChoices.slice(),
      };
    },
  };
  (window as unknown as { __sl: typeof hooks }).__sl = hooks;
}
