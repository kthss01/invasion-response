// 원거리 사격 개체의 조준·발사와 적 탄 이동·충돌.
// 공정성: 조준 예고 시작 시 방향을 고정하고(예고 중 재조준 없음), 예고 동안 정지한다. 보스 돌진 예고와 같은 원칙.
import { distSq } from '../core/math';
import { enemyTarget } from './enemies';
import { shotHitsCivilian } from './civilians';
import { shotHitsDevice } from './defend';
import { shotHitsVehicle } from './escort';
import { shotHitsAlly } from './garrison';
import { softenShot } from './shiftHorde';
import { damageSoldier } from './squad';
import { plateStopsShot } from './gear';
import { shieldStopsShot } from './shield';
import { glidesOnGround } from './gliders';
import { isPsiHeld, wardStopsShot } from './psi';
import { isLost } from './crowdControl';
import type { RunState } from './state';
import { hitsWall, sees } from './walls';

/** 조준 시작·발사. 적 이동 직후에 호출한다. */
export function updateRangedEnemies(state: RunState, dt: number): void {
  const maxShots = state.balance.enemyShots.maxActive;
  for (const e of state.enemies) {
    const r = e.ranged;
    if (!e.alive || !r || !glidesOnGround(e) || isPsiHeld(e)) continue; // 강하 중·착지 직후 강하체는 쏘지 않는다
    const cfg = state.balance.ranged[r.kind];
    r.timer += dt;
    if (r.mode === 'move') {
      if (r.timer < cfg.fireInterval) continue;
      if ((e.fx?.jamLeft ?? 0) > 0) continue; // 탄막 (결정 54): 기관총에 눌려 조준을 시작하지 못한다
      if (isLost(e)) continue; // 연막에 분대를 놓쳤다
      const p = enemyTarget(state, e); // 가장 가까운 활동 중 대원
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy);
      if (d > cfg.fireRange) continue; // 사거리 밖이면 다가올 때까지 대기 (타이머는 계속 쌓여 사거리 진입 즉시 조준)
      if (!sees(state, e, p)) continue; // 벽에 가렸다
      r.dirX = d > 1e-6 ? dx / d : 1;
      r.dirY = d > 1e-6 ? dy / d : 0;
      r.mode = 'aim';
      r.timer = 0;
      state.events.push({ type: 'enemyAim', x: e.x, y: e.y });
    } else if (r.timer >= cfg.telegraphTime) {
      r.mode = 'move';
      r.timer = 0;
      if (state.enemyShots.length >= maxShots) {
        state.stats.enemyShotsSkipped += 1;
        continue;
      }
      state.enemyShots.push({
        x: e.x + r.dirX * e.radius,
        y: e.y + r.dirY * e.radius,
        vx: r.dirX * cfg.shotSpeed,
        vy: r.dirY * cfg.shotSpeed,
        radius: cfg.shotRadius,
        damage: e.variant === 'elite' ? Math.round(cfg.shotDamage * state.balance.eliteVariant.damageMul) : cfg.shotDamage,
        travelLeft: cfg.shotRange,
        alive: true,
      });
      state.events.push({ type: 'enemyShot', x: e.x, y: e.y });
    }
  }
}

/** 적 탄 이동과 활동 중 대원 충돌(쓰러진·업힌 대원은 맞지 않는다). 접촉 피해 직후에 호출한다. */
export function updateEnemyShots(state: RunState, dt: number): void {
  for (const s of state.enemyShots) {
    if (!s.alive) continue;
    const speed = Math.hypot(s.vx, s.vy);
    const dist = Math.min(speed * dt, s.travelLeft);
    // 탄이 플레이어를 건너뛰지 않도록 반경보다 짧게 나누어 검사한다.
    const steps = Math.max(1, Math.ceil(dist / Math.max(1, s.radius)));
    const sx = speed > 0 ? (s.vx / speed) * (dist / steps) : 0;
    const sy = speed > 0 ? (s.vy / speed) * (dist / steps) : 0;
    s.leavingCover ??= state.cover?.at(s.x, s.y) ?? false;
    for (let i = 0; i < steps && s.alive; i++) {
      s.x += sx;
      s.y += sy;
      if (hitsWall(state, s.x, s.y)) {
        s.alive = false;
        state.events.push({ type: 'wallHit', x: s.x - sx, y: s.y - sy, friendly: false });
        break;
      }
      if (wardStopsShot(state, s, s.x - sx, s.y - sy)) {
        s.alive = false; // 감응병의 방어 구역
        break;
      }
      if (plateStopsShot(state, s.x, s.y, s.radius)) {
        s.alive = false; // 전개 장갑판
        break;
      }
      if (shieldStopsShot(state, s)) {
        s.alive = false; // 대원이 든 방패
        break;
      }
      for (const p of state.squad) {
        if (p.state !== 'active') continue;
        const rr = p.radius + s.radius;
        if (distSq(s.x, s.y, p.x, p.y) < rr * rr) {
          softenShot(state, p, s);
          damageSoldier(state, p, s.damage, true, s.heavy === true, 'shot'); // 무적 중이면 피해 없이 탄만 사라진다. 원거리 피해(연막 감소)
          s.alive = false;
          break;
        }
      }
      if (s.alive && (shotHitsVehicle(state, s) || shotHitsAlly(state, s) || shotHitsDevice(state, s) || shotHitsCivilian(state, s))) s.alive = false;
      // 대원 판정이 먼저다: 엄폐물에 붙어 있어도 이미 닿은 탄은 맞는다
      if (!s.alive || !state.cover) continue;
      const inside = state.cover.at(s.x, s.y);
      if (!inside) s.leavingCover = false;
      else if (!s.leavingCover) {
        s.alive = false;
        state.stats.coverBlocked += 1;
        state.events.push({ type: 'coverHit', x: s.x, y: s.y });
      }
    }
    s.travelLeft -= dist;
    if (s.travelLeft <= 0) s.alive = false;
  }
}
