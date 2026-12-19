// 공중전 시뮬레이션 진입점. 시스템 실행 순서를 이 파일 한 곳에서 관리한다.
// 사용: const s = createAirRun(launch); 매 고정 틱 setAirInput(s, x, y); stepAir(s);
// 조준 setAirAim(s, 각|null), 부스트 setAirBoost(s, 누름), 회피 기동 airRoll(s).
// 레벨업이면 chooseAirCard(s, i), 능동 모듈은 useModule(s, key), 철수는 abortAir(s).
// s.phase === 'ended' 가 되면 s.report (AirReport) 를 메타에 넘긴다.
import { normalizeInput } from '../core/math';
import { AIR_RUN } from '../content/airWaves';
import type { AirReport } from '../squad/contract';
import { updateBoss } from './boss';
import { updateCraft } from './craft';
import { applyContactDamage, moveEscorts, rebuildHash, updateEnemyShots } from './escorts';
import { openLevelUpIfPending, updateShards } from './progression';
import { type AirState } from './state';
import { updateWeapons } from './weapons';

export { createAirRun, xpForLevel, type AirState } from './state';
export { chooseAirCard, availableCards, cardText } from './progression';
export { useModule, airRoll } from './craft';

/** 이동 입력 (대각선은 길이 1로 보정) */
export function setAirInput(state: AirState, x: number, y: number): void {
  const v = normalizeInput(x, y);
  state.moveX = v.x;
  state.moveY = v.y;
}

/** 수동 조준 각(rad). null 이면 자동 조준으로 돌아간다 (결정 42) */
export function setAirAim(state: AirState, angle: number | null): void {
  state.aimAngle = angle === null || !Number.isFinite(angle) ? null : angle;
}

/** 부스트 키 상태 */
export function setAirBoost(state: AirState, held: boolean): void {
  state.boostHeld = held;
}

/** 플레이어 철수 (기체 보존). 이미 결과가 정해졌으면 무시한다 */
export function abortAir(state: AirState): boolean {
  if (state.phase === 'ended' || state.outcome) return false;
  state.outcome = 'aborted';
  state.endingLeft = 0.8;
  state.levelUpChoices = [];
  state.pendingLevelUps = 0;
  state.phase = 'playing';
  return true;
}

function compact(state: AirState): void {
  state.escorts = state.escorts.filter((e) => e.alive);
  state.shots = state.shots.filter((s) => s.alive);
  state.enemyShots = state.enemyShots.filter((s) => s.alive);
  state.shards = state.shards.filter((g) => g.alive);
}

/** 종료 연출: 결과가 정해진 뒤 잠깐 세계를 움직이고 끝낸다 (피해·생성 없음) */
function updateEnding(state: AirState, dt: number): void {
  const c = state.craft[0];
  if (state.outcome === 'aborted' && c.alive) {
    // 철수: 아래쪽으로 급선회해 이탈
    c.vy += 900 * dt;
    c.heading = Math.atan2(c.vy, c.vx);
  }
  if (c.alive) {
    c.x += c.vx * dt;
    c.y += c.vy * dt;
  }
  updateBoss(state, dt);
  for (const s of state.enemyShots) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
  }
  state.endingLeft -= dt;
  if (state.endingLeft <= 0) finish(state);
}

function finish(state: AirState): void {
  state.phase = 'ended';
  state.levelUpChoices = [];
  state.report = buildAirReport(state);
  state.events.push({ type: 'runEnded', outcome: state.outcome! });
}

/**
 * 고정 1틱(1/60초) 진행. 'playing' 단계에서만 진행된다.
 * 처리 순서: 시간 → 요격기 이동·모듈 → 모선(이동·페이즈·발진·포탑·탄막) → 작은 비행체 행동
 * → 공간 해시 → 무장·탄 → 접촉 피해 → 적 탄 → 에너지 수집 → 정리 → 레벨업
 */
export function stepAir(state: AirState): void {
  if (state.phase !== 'playing') return;
  const dt = AIR_RUN.fixedDt;
  state.tick += 1;
  state.time = state.tick * dt;
  if (state.outcome) {
    updateEnding(state, dt);
    compact(state);
    return;
  }
  updateCraft(state, dt);
  updateBoss(state, dt);
  moveEscorts(state, dt);
  rebuildHash(state);
  updateWeapons(state, dt);
  applyContactDamage(state);
  updateEnemyShots(state, dt);
  updateShards(state, dt);
  compact(state);
  const st = state.stats;
  st.peakEscorts = Math.max(st.peakEscorts, state.escorts.length);
  st.peakEnemyShots = Math.max(st.peakEnemyShots, state.enemyShots.length);
  st.peakPlayerShots = Math.max(st.peakPlayerShots, state.shots.length);
  if (state.outcome && state.endingLeft <= 0) {
    finish(state);
    return;
  }
  openLevelUpIfPending(state);
}

/** 결과 보고 (04 문서 8.3 AirReport). 종료 전에 부르면 지금까지의 값으로 만든다 */
export function buildAirReport(state: AirState): AirReport {
  const c = state.craft[0];
  const b = state.boss;
  const outcome = state.outcome ?? 'aborted';
  const bossHpFracAfter = outcome === 'shotDown' ? 0 : b ? b.hp / b.maxHp : state.bossHpFracStart;
  const disruptorKill = outcome === 'shotDown' && state.stats.lastBossHitBy === 'air-disruptor';
  return {
    contactId: state.launch.contact.id,
    interceptorId: c.id,
    outcome,
    hullAfter: outcome === 'lost' ? 0 : Math.round(c.hull),
    bossHpFracAfter: +bossHpFracAfter.toFixed(4),
    escortKills: state.stats.escortKills,
    damageTaken: state.stats.damageTaken,
    disruptorKill,
    crashSite:
      outcome === 'shotDown'
        ? {
            ufoClass: state.ufo.id,
            missionKind: 'recover',
            expiresInHours: AIR_RUN.crashExpiresHours,
            salvageFrac: disruptorKill ? 1 : 0.5,
          }
        : null,
    timeSec: +state.time.toFixed(2),
  };
}

/** 결정성 검증용 상태 요약 해시 */
export function airStateHash(state: AirState): string {
  let h = 2166136261;
  const mix = (v: number) => {
    const n = Math.round(v * 1000) | 0;
    h = Math.imul(h ^ n, 16777619) >>> 0;
  };
  mix(state.tick);
  mix(state.contactLeft);
  mix(state.level);
  mix(state.xp);
  for (const c of state.craft) {
    mix(c.x);
    mix(c.y);
    mix(c.hull);
  }
  for (const e of state.escorts) {
    mix(e.id);
    mix(e.x);
    mix(e.y);
    mix(e.hp);
  }
  for (const s of state.shots) {
    mix(s.x);
    mix(s.y);
  }
  for (const s of state.enemyShots) {
    mix(s.x);
    mix(s.y);
  }
  if (state.boss) {
    mix(state.boss.x);
    mix(state.boss.y);
    mix(state.boss.hp);
  }
  mix(state.stats.escortKills);
  mix(state.stats.damageTaken);
  return h.toString(16);
}
