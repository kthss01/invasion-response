// 개발·E2E 전용 검증 훅. 프로덕션 빌드에는 포함되지 않는다 (main.ts 의 import.meta.env 조건).
// 실시간 6분을 기다리지 않고 브라우저에서 흐름을 검증하기 위해 시뮬레이션을 직접 진행시킨다.
import type { App } from '../app/app';
import { createEnemy } from '../simulation/enemies';
import { chooseUpgrade } from '../simulation/progression';
import type { EnemyKind } from '../content/balance';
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
    /**
     * 고정 부하 성능 측정 fixture: 생성 중지, 적 n 마리를 화면 주변에 배치(죽지 않음), 무기·패시브 최대, 무적.
     * withBoss 이면 보스도 등장시킨다.
     */
    stressFixture(n: number, withBoss = true): void {
      const s = app.state;
      if (!s) return;
      s.balance = structuredClone(s.balance); // 공유 밸런스 데이터를 변경하지 않도록 복사
      for (const seg of s.balance.spawn.schedule) seg.rate = 0;
      s.player.hp = s.player.maxHp = 1e12;
      s.weaponLevels = { projectile: 3, orbit: 3, pulse: 3 };
      s.passiveLevels = { speed: 3, maxHp: 3, might: 3 };
      const kinds: EnemyKind[] = ['chaser', 'runner', 'brute'];
      for (let i = 0; i < n; i++) {
        const a = s.rng.range(0, Math.PI * 2);
        const d = s.rng.range(60, 700);
        const e = createEnemy(s, kinds[i % 3], s.player.x + Math.cos(a) * d, s.player.y + Math.sin(a) * d);
        e.hp = e.maxHp = 1e12;
      }
      if (withBoss) {
        s.tick = Math.round(s.balance.run.bossTime / s.balance.run.fixedDt) - 1;
        step(s);
        if (s.boss) s.boss.hp = s.boss.maxHp = 1e12;
        s.tick = 60; // 제한 시간 종료를 피하기 위해 시간만 되돌림 (보스는 이미 등장)
      }
    },
    startMetrics(): void {
      app.metrics = { frame: [], sim: [], tick: [], render: [], droppedFrames: 0 };
    },
    stopMetrics() {
      const m = app.metrics;
      app.metrics = null;
      if (!m) return null;
      const pct = (arr: number[], p: number) => {
        if (arr.length === 0) return 0;
        const sorted = arr.slice().sort((a, b) => a - b);
        return +sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))].toFixed(2);
      };
      const sum = (arr: number[]) => ({ n: arr.length, p50: pct(arr, 50), p95: pct(arr, 95), p99: pct(arr, 99), max: pct(arr, 100) });
      const s = app.state;
      return {
        frame: sum(m.frame),
        simPerFrame: sum(m.sim),
        tick: sum(m.tick),
        render: sum(m.render),
        droppedFrames: m.droppedFrames,
        enemies: s?.enemies.length ?? 0,
        projectiles: s?.projectiles.length ?? 0,
        gems: s?.gems.length ?? 0,
      };
    },
    /** 실시간 봇 입력 계산용: 플레이어 기준 상대 좌표의 주변 정보 */
    sense() {
      const s = app.state;
      if (!s) return null;
      const p = s.player;
      return {
        phase: s.phase,
        mode: app.mode,
        enemies: s.enemies.filter((e) => e.kind !== 'boss').map((e) => [e.x - p.x, e.y - p.y, e.radius]),
        gems: s.gems.map((g) => [g.x - p.x, g.y - p.y]),
        boss: s.boss && s.boss.alive ? { x: s.boss.x - p.x, y: s.boss.y - p.y, mode: s.boss.brain?.mode } : null,
        heap: (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0,
      };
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
