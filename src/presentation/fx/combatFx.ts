// 지상 전투 이펙트 진입점. 렌더러는 이 클래스의 메서드만 부른다.
// 시뮬레이션 상태와 이벤트를 읽기만 하며, 연출용 난수는 게임 RNG 와 분리되어 있다(rand.ts).
// 그리는 순서: drawGround(적 아래) → drawMid(탄 다음, 위험 예고·대원보다 아래) → drawTop(글자, 보스 예고가 맨 위)
import { BALANCE } from '../../content/balance';
import { isCrowdKind, skinForEnemy, type AlienKind, type CrowdFamily } from '../../content/visuals';
import type { Enemy, GameEvent, RunState } from '../../simulation/state';
import { AbilityPulse } from './abilityPulse';
import { blast, flashBang, kill, shoveWave, smallKill, type KillInfo } from './blastFx';
import { BossFx } from './bossFx';
import { Callouts } from './callout';
import { ClassFx, setActiveClassFx, shotStyle } from './classFx';
import { gearFx } from '../gearView';
import { KitFx, setActiveKitFx } from '../kitView';
import { bossAction, civilianFx, civilianHurtFx, drawBossCharge, linkBroken, linkFormed, stageCleared } from './chapterFx';
import { BIG_DAMAGE, DamageNumbers } from './damageNumbers';
import { drawHazardEdges, hazardBlast, structureBlast } from './hazardFx';
import { FxKit } from './kit';
import { crowdLevel, fullKills, hideSmallNumbers, setCrowd } from '../shift/crowd';
import { visualSettings } from '../visualSettings';
import { fxLimits } from './settings';
import { StatusFx } from './statusFx';
import { WeaponFx } from './weaponFx';

const MAX_GENERIC_SPARKS = 8;

/** 이벤트 자리에서 적을 찾는 최대 거리 (id 가 없는 이벤트용) */
const MATCH_DIST = 24;

export class CombatFx {
  readonly kit = new FxKit();
  readonly numbers = new DamageNumbers();
  readonly weapon = new WeaponFx(this.kit);
  readonly boss = new BossFx(this.kit);
  readonly status = new StatusFx(this.kit);
  readonly ability = new AbilityPulse(this.kit);
  /** 능력 이름표: 병과·기갑·감응·분대 스킬·지휘 명령이 함께 쓴다 */
  readonly callouts = new Callouts();
  /** 병과 능력의 전장 그림과 이름표 (classFx.ts) */
  readonly classes = new ClassFx(this.kit, this.callouts);
  /** 포탑·폭약·드론처럼 병과가 전장에 세우고 띄우는 것 (kitView.ts) */
  readonly kits = new KitFx(this.kit);
  private state: RunState | null = null;
  private family: CrowdFamily = 'vanguard';
  /** 마지막으로 그린 순간의 적 배열. 그 뒤에 죽은 적의 외형·크기를 여기서 찾는다 */
  private enemies: readonly Enemy[] = [];
  /** critHit 은 같은 피해의 enemyHit 바로 앞에 온다 */
  private crit = false;

  constructor() {
    if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') (globalThis as unknown as { __slFx: unknown }).__slFx = this;
  }

  reset(): void {
    this.kit.clear();
    this.numbers.clear();
    this.weapon.clear();
    this.boss.clear();
    this.status.clear();
    this.ability.clear();
    this.callouts.clear();
    this.classes.clear();
    this.kits.clear();
    this.state = null;
    this.enemies = [];
    this.crit = false;
    setCrowd(0);
  }

  private nearest(ev: { x: number; y: number; id?: number }, deadOnly: boolean): Enemy | null {
    let best: Enemy | null = null;
    let bd = MATCH_DIST;
    for (const e of this.enemies) {
      if (ev.id !== undefined) {
        if (e.id === ev.id) return e;
        continue;
      }
      if (deadOnly && e.alive) continue;
      const dx = Math.abs(e.x - ev.x);
      const dy = Math.abs(e.y - ev.y);
      if (dx >= bd || dy >= bd) continue;
      bd = Math.max(dx, dy);
      best = e;
    }
    return best;
  }

  handle(events: readonly GameEvent[]): void {
    const kit = this.kit;
    const p = this.state?.player;
    let sparks = 0;
    let kills = 0;
    for (const ev of events) {
      this.classes.note(ev, this.state);
      this.kits.note(ev, this.state);
      switch (ev.type) {
        case 'critHit':
          this.crit = true;
          break;
        case 'enemyHit': {
          const crit = this.crit;
          this.crit = false;
          if (!kit.visible(ev.x, ev.y, 0)) break;
          if (ev.shielded) {
            // 보호막·흰빛 막에 막힘: 숫자 0 대신 튕기는 흰 불꽃
            if (sparks++ < MAX_GENERIC_SPARKS) {
              const r = this.nearest(ev, false)?.radius ?? 14;
              const a = Math.atan2((p?.y ?? ev.y + 1) - ev.y, (p?.x ?? ev.x) - ev.x);
              kit.burst(ev.x + Math.cos(a) * r, ev.y + Math.sin(a) * r, { n: 3, colors: ['#ffffff', '#bfeaff'], speed: [90, 190], life: [0.1, 0.2], angle: a, spread: 2.2, streak: 1 });
            }
            if (ev.amount <= 0) break;
          }
          if (crit || ev.amount >= BIG_DAMAGE || !hideSmallNumbers()) this.numbers.add(this.nearest(ev, false)?.id ?? -1, ev.x, ev.y, ev.amount, crit, p?.x ?? ev.x, p?.y ?? ev.y + 1, fxLimits().texts);
          if (sparks++ < MAX_GENERIC_SPARKS) kit.burst(ev.x, ev.y, { n: 1, colors: ['#ffffff'], speed: [60, 120], life: [0.08, 0.14] });
          break;
        }
        case 'enemyKilled': {
          const e = this.nearest(ev, true);
          if (ev.kind === 'boss') {
            const b = e ?? this.state?.boss;
            if (b) this.boss.died(b);
            break;
          }
          const info = this.killInfo(ev, e);
          if (++kills <= fullKills() || info.elite || info.look === 'warden' || info.look === 'spitter') kill(kit, ev.x, ev.y, info);
          else smallKill(kit, ev.x, ev.y, info);
          break;
        }
        case 'explosion':
          blast(kit, ev.x, ev.y, ev.radius);
          if (ev.push) shoveWave(kit, ev.x, ev.y, ev.radius * BALANCE.items.pushRadiusMul);
          break;
        case 'flashBurst':
          flashBang(kit, ev.x, ev.y, ev.radius);
          break;
        case 'abilityTriggered':
          this.ability.triggered(ev, this.state);
          break;
        case 'bossAction':
          bossAction(kit, ev, this.state?.boss?.radius ?? 40);
          break;
        case 'linkFormed':
          linkFormed(kit, this.enemies, ev.targetId);
          break;
        case 'linkBroken':
          linkBroken(kit, this.enemies, ev);
          break;
        case 'civilianFound':
        case 'civilianLost':
          civilianFx(kit, ev.x, ev.y, ev.type === 'civilianFound');
          break;
        case 'civilianHurt':
          civilianHurtFx(kit, ev.x, ev.y, ev.hp);
          break;
        case 'stageCleared':
          stageCleared(kit, this.state);
          break;
        case 'hazardBlast':
          hazardBlast(kit, ev.x, ev.y, ev.radius, ev.kind);
          break;
        case 'vehicleHurt':
          kit.burst(ev.x, ev.y, { n: 5, colors: ['#ffd166', '#c9ced6'], speed: [60, 160], life: [0.15, 0.3], size: [3, 1] });
          break;
        case 'breachOpened':
        case 'deviceLost':
          structureBlast(kit, ev.x, ev.y);
          break;
        case 'vehicleDestroyed':
          structureBlast(kit, ev.x, ev.y);
          break;
        case 'blockCleared':
        case 'vehicleArrived':
          kit.ring(ev.x, ev.y, 80, 0.45, '108, 240, 138', 6);
          break;
        case 'nodeCut':
        case 'coreStopped':
          kit.ring(ev.x, ev.y, ev.type === 'coreStopped' ? 140 : 70, 0.45, '108, 240, 138', 6);
          break;
        case 'dataTaken':
          kit.ring(ev.x, ev.y, 140, 0.45, '108, 240, 138', 6);
          break;
        case 'relayLost':
          kit.ring(ev.x, ev.y, 110, 0.45, '255, 107, 74', 6);
          break;
        case 'defuseFailed':
          for (const [t, r] of [[0, 160], [0.2, 420], [0.45, 800]] as const) kit.later(t, () => kit.ring(ev.x, ev.y, r, 0.8, '201, 139, 255', 10));
          kit.shake = Math.max(kit.shake, 0.3);
          break;
        case 'structureDestroyed':
          structureBlast(kit, ev.x, ev.y);
          break;
        case 'allyFired':
          if (kit.visible(ev.x, ev.y, 0)) this.weapon.fired('rifle', 'conventional', -1, ev.x, ev.y, ev.dirX, ev.dirY);
          break;
        case 'soldierFired':
          {
            const s = this.state?.squad[ev.index];
            this.weapon.fired(ev.kind, s?.tier ?? 'conventional', ev.index, ev.x, ev.y, ev.dirX, ev.dirY, s && s.abilityStates.length > 0 ? shotStyle(s) : null, s?.gun ?? null);
          }
          break;
        case 'bossDash':
          this.boss.dashed();
          break;
        case 'shieldBroken':
          kit.ring(ev.x, ev.y, 60, 0.35, '127, 212, 255', 7);
          kit.burst(ev.x, ev.y, { n: 14, colors: ['#7fd4ff', '#ffffff'], speed: [90, 230], life: [0.25, 0.5], size: [4, 2], important: true });
          break;
        case 'coverHit': // 적 탄이 폐차·방호벽에 막힘: 탄 색 불티와 먼지
          if (!kit.visible(ev.x, ev.y, 0)) break;
          kit.burst(ev.x, ev.y, { n: 5, colors: ['#a6ff4d', '#b8b2a2', '#8d8878'], speed: [50, 150], life: [0.15, 0.3], size: [3, 2] });
          break;
        case 'wallHit': // 실내 벽에 막힌 탄: 쇳조각 불티 (적 탄은 탄 색)
          if (!kit.visible(ev.x, ev.y, 0)) break;
          kit.burst(ev.x, ev.y, { n: 3, colors: ev.friendly ? ['#ffd9a0', '#9aa0b8'] : ['#a6ff4d', '#9aa0b8'], speed: [40, 130], life: [0.1, 0.25], size: [3, 2] });
          break;
        case 'hatchOpened':
        case 'consoleCut':
        case 'leaderSpawned':
        case 'leaderDown':
          kit.ring(ev.x, ev.y, 110, 0.5, ev.type === 'consoleCut' || ev.type === 'hatchOpened' ? '143, 227, 136' : '224, 112, 255', 6);
          break;
        case 'doorMoved':
          kit.ring(ev.x, ev.y, 70, 0.35, '139, 144, 180', 4);
          break;
        case 'doorBroken':
          kit.burst(ev.x, ev.y, { n: 18, colors: ['#4a4f6b', '#8b90b4', '#ff9a4a'], speed: [80, 260], life: [0.25, 0.6], size: [6, 3], important: true });
          break;
        case 'eliteSummon':
          kit.ring(ev.x, ev.y, 90, 0.45, '224, 112, 255', 6);
          break;
        case 'smokeDeployed':
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            kit.smoke(ev.x, ev.y, ev.radius * 0.35, 0.7, '#b8bcc0', 0.45, Math.cos(a) * ev.radius * 0.9, Math.sin(a) * ev.radius * 0.7);
          }
          break;
        default:
          gearFx(kit, ev);
      }
    }
    this.classes.endBatch();
  }

  private killInfo(ev: { kind: Enemy['kind']; explosive?: boolean }, e: Enemy | null): KillInfo {
    // 렌더러 drawEnemyShape 와 같은 규칙으로 외형을 고른다
    const look: AlienKind = e?.ranged ? 'spitter' : e?.elite ? 'warden' : ev.kind;
    return {
      look,
      role: e?.role,
      skin: e && isCrowdKind(look) ? skinForEnemy(this.family, e.id) : 'vanguard',
      radius: e?.radius ?? 12,
      elite: e?.variant === 'elite' || e?.commander === true,
      explosive: ev.explosive === true,
    };
  }

  /** 연출 시간 진행 (일시정지 중에는 부르지 않는다). 요청된 화면 흔들림(초)을 돌려준다 */
  update(dt: number): number {
    this.kit.update(dt);
    this.numbers.update(dt);
    this.weapon.update(dt);
    this.boss.update(dt);
    this.status.update(dt, this.state);
    this.ability.update(dt, this.state);
    this.classes.update(dt);
    this.kits.update(dt);
    this.callouts.update(dt);
    const shake = this.kit.shake;
    this.kit.shake = 0;
    return shake;
  }

  /** 프레임 시작: 새 상태와 비교해 명중·등장·단계 변화를 찾고 바닥층을 그린다 */
  drawGround(ctx: CanvasRenderingContext2D, state: RunState, family: CrowdFamily, viewW: number, viewH: number): void {
    const v = this.kit.view;
    v.x = state.player.x;
    v.y = state.player.y;
    v.hw = viewW / 2;
    v.hh = viewH / 2;
    this.state = state;
    this.family = family;
    this.enemies = state.enemies;
    setCrowd(state.shift ? crowdLevel(state.enemies.length) : 0); // 뱀서 전환: 적이 많을수록 자잘한 효과를 줄인다
    this.weapon.track(state);
    this.boss.track(state);
    this.classes.track(state);
    setActiveClassFx(this.classes);
    setActiveKitFx(this.kits);
    this.kit.drawGround(ctx);
    this.status.drawGround(ctx, state, state.time);
    this.classes.drawGround(ctx, state);
  }

  /** 탄 궤적·명중·처치·폭발. 적 탄과 조준 예고(objectiveView)보다 먼저 그려 예고를 가리지 않는다 */
  drawMid(ctx: CanvasRenderingContext2D, state: RunState): void {
    this.kits.drawMid(ctx, state); // 포탑과 탄약 상자는 적 위, 탄 줄기와 연기 아래
    this.weapon.drawTrails(ctx, state);
    this.classes.drawMid(ctx);
    this.kit.drawAir(ctx);
    this.status.drawEnemies(ctx, state, state.time);
  }

  /** 피해 숫자, 그리고 맨 위에 보스 공격 예고 */
  drawTop(ctx: CanvasRenderingContext2D, state: RunState): void {
    this.numbers.draw(ctx);
    this.callouts.draw(ctx, state);
    drawHazardEdges(ctx, state);
    drawBossCharge(ctx, state);
    this.boss.drawTelegraph(ctx, state, state.time);
  }

  counts() {
    return { ...this.kit.counts(), class: this.classes.counts(), kits: this.kits.counts(), callouts: this.callouts.items.length, texts: this.numbers.items.length, beams: this.weapon.beams.length, cones: this.weapon.cones.length };
  }
}

/** 피격 표시: 화면 가장자리만 붉게 물들여 전장을 가리지 않는다 (화면 공간) */
let hurtEdge: { key: string; g: CanvasGradient } | null = null;
export function drawHurtEdge(ctx: CanvasRenderingContext2D, ox: number, oy: number, vw: number, vh: number, flash: number): void {
  const key = `${ox}|${oy}|${vw}|${vh}`;
  if (!hurtEdge || hurtEdge.key !== key) {
    const cx = ox + vw / 2;
    const cy = oy + vh / 2;
    const g = ctx.createRadialGradient(cx, cy, Math.min(vw, vh) * 0.5, cx, cy, Math.hypot(vw, vh) * 0.52);
    g.addColorStop(0, 'rgba(255, 50, 70, 0)');
    g.addColorStop(1, 'rgba(255, 50, 70, 0.85)');
    hurtEdge = { key, g };
  }
  ctx.globalAlpha = Math.min(0.75, flash * 2.4) * (visualSettings().reduceMotion ? 0.5 : 1);
  ctx.fillStyle = hurtEdge.g;
  ctx.fillRect(ox, oy, vw, vh);
  ctx.globalAlpha = 1;
}
