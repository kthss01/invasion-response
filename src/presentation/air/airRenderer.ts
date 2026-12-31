// 공중전 Canvas 2D 렌더러. 공중전 상태를 읽어 그리기만 하며 상태를 바꾸지 않는다.
// 카메라는 요격기를 따라가고, 아래로 흐르는 지상과 구름층 시차로 속도감을 준다.
// 화면 위 HUD(추격 거리·접촉 시간·보스 HP·내구·모듈)도 캔버스에 그린다.
import { canvasRatio, frameLoad } from '../frameLoad';
import { aimAssistActive, rollCooldown } from '../../air/craft';
import { bossBreakupView, bossCrashView, BREAKUP, CRASH, type BossBreakupView, type BossCrashView } from '../../air/crash';
import type { AirEvent, AirState, Craft } from '../../air/state';
import { AIR_CONTROL, AIR_MODULES, WING_ORDERS, wingOrderEffect } from '../../content/aircraft';
import { AIR_RUN, BOSS_PATTERNS } from '../../content/airWaves';
import { hangarPos, turretAlive, turretPos } from '../../air/parts';
import { fxScale, shakeScale, visualSettings } from '../visualSettings';
import { hash } from './airPixels';
import { AIR_WU, AirArt, craftDamage, bossDamage, type CraftLook, type SkyRegion } from './airSprites';
import { AirTrails } from './airTrails';
import { drawBossParts, drawEnemyMissiles, drawMissilePanel, drawMissileSeek, drawWingPanel, drawWingTags, slotColor, type HudKit } from './airWingHud';
import { missileKind } from './craftArt';
import { CraftPoser } from './craftPose';
import { GROUND_SCROLL, regionForSeed } from './skyArt';

const FONT = "'Cascadia Mono', 'D2Coding', Consolas, monospace";
const UI_FONT = "'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', system-ui, sans-serif";
const C = {
  amber: '#ffb547',
  friendly: '#5aa8ff',
  danger: '#ff5d6c',
  good: '#6cf08a',
  xp: '#3ff0d2',
  shield: '#7fd4ff',
  text: '#e4ebe6',
  muted: '#8a9a9c',
  panel: 'rgba(8, 13, 16, 0.82)',
  enemyShot: '#ff7ad9',
  enemyShotCore: '#fff0fb',
};

interface Fx {
  kind: 'boom' | 'spark' | 'text' | 'ring' | 'flash';
  x: number;
  y: number;
  life: number;
  max: number;
  size: number;
  text?: string;
  color?: string;
  seed: number;
}

/** 공중 폭파 조각 하나의 지금 모습 */
interface ChunkPose {
  i: number;
  /** 둘러싸는 반지름 (wu) */
  r: number;
  x: number;
  y: number;
  scale: number;
  /** 회전 (바퀴) */
  spin: number;
  alpha: number;
  /** 고도가 낮아져 어두워진 정도 0~1 */
  dark: number;
  /** 남은 고도 1 → 0 */
  alt: number;
}

const MAX_FX = 220;
/** 격추한 모선에 불이 붙는 자리 (반지름 비율). 앞의 것부터 붙는다 */
const HULL_FIRES: readonly [number, number][] = [[0.05, 0.1], [-0.75, 0.05], [0.7, -0.1], [-0.2, -0.5]];

export class AirRenderer {
  private ctx: CanvasRenderingContext2D;
  private art: AirArt | null = null;
  private region: SkyRegion = 'city';
  private prepared = false;
  private poser = new CraftPoser();
  private trails = new AirTrails();
  /** 모선 기울기 (−1~1, 좌우 이동을 부드럽게 따라간다) */
  private bossLean = 0;
  /** 모선이 땅에 닿은 순간의 지상 흐름 값 (추락 자국이 땅과 함께 흐르게 한다) */
  private crashScroll: number | null = null;
  private fx: Fx[] = [];
  private scale = 1;
  /** 상황 카드 그림 (테스트 모드, 결정 75): 카메라를 고정하고 화면 표시를 뺀다. null 이면 평소 화면 */
  private preview: { x: number; y: number; zoom: number } | null = null;
  private viewW: number = AIR_RUN.viewWidth;
  private viewH: number = AIR_RUN.viewHeight;
  private camX = 0;
  private camY = 0;
  private shake = 0;
  private hurt = 0;
  private bannerText = '';
  private bannerLife = 0;
  private bannerColor = C.amber;
  private scroll = 0;
  /** 마지막 그리기의 월드 → 화면 이동량 (마우스 조준 변환용) */
  private lastOx = 0;
  private lastOy = 0;
  /** 마우스 조준점 (화면 좌표, 논리 픽셀) */
  private pointerX = 0;
  private pointerY = 0;
  private pointerActive = false;
  error: string | null = null;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    try {
      this.art = new AirArt();
    } catch (e) {
      // 스프라이트 굽기에 실패하면 단순 도형으로 그린다
      this.error = e instanceof Error ? e.message : String(e);
      this.art = null;
    }
  }

  spriteInfo() {
    return { ready: this.art !== null, buildMs: this.art ? +this.art.buildMs.toFixed(1) : 0, pending: this.art?.pending ?? 0, region: this.region, error: this.error, fx: this.fx.length + this.trails.count };
  }

  resize(): void {
    const dpr = canvasRatio(window.innerWidth, window.innerHeight, window.devicePixelRatio, frameLoad.level); // 지상 전투가 느렸던 컴퓨터면 가볍게 시작한다
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    this.scale = Math.min(this.canvas.width / AIR_RUN.viewWidth, this.canvas.height / AIR_RUN.viewHeight);
    this.viewW = this.canvas.width / this.scale;
    this.viewH = this.canvas.height / this.scale;
  }

  /**
   * 상황 카드 그림용 카메라 (airPreview.ts 의 그림 전용 렌더러에서만 부른다).
   * 가까이 댄 만큼 배율을 키우고 화면 폭을 줄인다. null 이면 평소 크기로 되돌린다
   */
  setPreview(p: { x: number; y: number; zoom: number } | null): void {
    this.resize();
    this.preview = p;
    if (!p) return;
    this.scale *= p.zoom;
    this.viewW /= p.zoom;
    this.viewH /= p.zoom;
  }

  /** 브라우저 좌표(clientX/Y) → 월드 좌표. 마지막으로 그린 카메라 기준 */
  screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const px = ((clientX - rect.left) / Math.max(1, rect.width)) * this.viewW;
    const py = ((clientY - rect.top) / Math.max(1, rect.height)) * this.viewH;
    return { x: px - this.lastOx, y: py - this.lastOy };
  }

  /** 마우스 조준점 표시 (수동 조준일 때만 active) */
  setPointer(clientX: number, clientY: number, active: boolean): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerX = ((clientX - rect.left) / Math.max(1, rect.width)) * this.viewW;
    this.pointerY = ((clientY - rect.top) / Math.max(1, rect.height)) * this.viewH;
    this.pointerActive = active;
  }

  /** 화면 중앙 배너 (보스 접근 경고 등) */
  banner(text: string, seconds: number, color = C.amber): void {
    this.bannerText = text;
    this.bannerLife = seconds;
    this.bannerColor = color;
  }

  private push(f: Omit<Fx, 'max' | 'seed'> & { seed?: number }): void {
    // 화면 연출 설정(결정 52): 이펙트 낮음이면 작은 파편·불꽃을 덜 만든다. 글자·고리(정보)는 그대로
    const k = fxScale();
    if (k < 1 && (f.kind === 'spark' || (f.kind === 'boom' && f.size < 40)) && Math.random() > k) return;
    if (this.fx.length >= MAX_FX) this.fx.shift();
    this.fx.push({ ...f, max: f.life, seed: f.seed ?? Math.random() * 1000 });
  }

  handleEvents(events: readonly AirEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'escortHit':
          this.push({ kind: 'spark', x: ev.x, y: ev.y, life: 0.15, size: 6 });
          break;
        case 'escortKilled':
          this.push({ kind: 'boom', x: ev.x, y: ev.y, life: 0.45, size: ev.kind === 'shield' ? 44 : ev.kind === 'swarm' ? 14 : 28 });
          if (ev.kind !== 'swarm') this.trails.scatter('alien', ev.x, ev.y, ev.kind === 'shield' ? 5 : 2, 110);
          break;
        case 'bossHit':
          this.push({ kind: 'spark', x: ev.x + (Math.random() - 0.5) * 40, y: ev.y + (Math.random() - 0.5) * 30, life: 0.15, size: 8 });
          this.push({ kind: 'text', x: ev.x + (Math.random() - 0.5) * 50, y: ev.y - 30, life: 0.6, size: 14, text: String(ev.amount), color: C.amber });
          break;
        case 'bossShieldBlocked':
          this.push({ kind: 'ring', x: ev.x, y: ev.y, life: 0.25, size: 70, color: C.shield });
          break;
        case 'explosion':
          this.push({ kind: 'boom', x: ev.x, y: ev.y, life: 0.5, size: ev.source === 'boss' ? ev.radius * 0.62 : ev.radius });
          if (ev.source === 'boss') this.trails.scatter('alien', ev.x, ev.y, 16, 190);
          else if (ev.source === 'craft') this.trails.scatter('craft', ev.x, ev.y, 9, 140);
          if (ev.source !== 'shell') this.shake = Math.max(this.shake, ev.source === 'boss' ? 0.6 : 0.2);
          break;
        case 'craftHit':
          if (ev.wing) {
            // 동료 피격은 화면을 흔들지 않고 작은 숫자만 띄운다
            this.push({ kind: 'text', x: ev.x, y: ev.y - 20, life: 0.5, size: 12, text: `-${ev.amount}`, color: '#ffb0a0' });
            break;
          }
          this.hurt = 0.25;
          this.shake = Math.max(this.shake, 0.18);
          this.push({ kind: 'text', x: ev.x, y: ev.y - 20, life: 0.7, size: 15, text: `-${ev.amount}`, color: C.danger });
          break;
        case 'stageChanged':
          if (ev.stage === 'escalate') this.banner('모선 손상 — 발진이 거세진다', 2.5);
          else if (ev.stage === 'final') this.banner('⚠ 모선 최후 발악 — 총발진', 2.5, C.danger);
          break;
        case 'hangarLaunch':
          this.push({ kind: 'ring', x: ev.x, y: ev.y, life: 0.35, size: 26, color: '#ffd27a' });
          break;
        case 'turretFire':
          this.push({ kind: 'spark', x: ev.x, y: ev.y, life: 0.12, size: 5, color: '#ff9ad5' });
          break;
        case 'shieldDeployed':
          this.banner('방패정 전개 — 보호막을 먼저 깨라', 2.2, C.shield);
          break;
        case 'swarmIncoming':
          this.banner('⚠ 군집 드론 접근', 2, C.danger);
          break;
        case 'bossSpawned':
          this.banner("⚠ 모선 포착 — 격추하면 요격 성공", 3, C.danger);
          break;
        case 'bossPhase':
          this.banner('모선 손상 — 탄막 변화', 2, C.amber);
          break;
        case 'bossShieldDown':
          this.banner('보호막 해제 — 집중 사격', 2, C.good);
          break;
        case 'bossEscaping':
          this.banner('접촉 상실 — 비행체 이탈 중', 2.5, C.danger);
          break;
        case 'bossDestroyed':
          this.banner(ev.fall === 'breakup' ? '모선 폭파 — 잔해가 흩어진다 (Space 건너뛰기)' : ev.fall === 'landing' ? '모선 격추 — 불시착한다 (Space 건너뛰기)' : '모선 격추 — 추락 중 (Space 건너뛰기)', 3.4, C.good);
          break;
        case 'bossBrokeUp':
          // 공중 폭파: 섬광, 하늘에 퍼지는 고리 두 겹, 사방으로 튀는 부스러기. 불덩이는 같은 틱의 explosion 이,
          // 갈라진 큰 조각은 drawChunks 가 그린다
          this.push({ kind: 'flash', x: 0, y: 0, life: 0.35, size: 1, color: '#ffffff' });
          this.push({ kind: 'ring', x: ev.x, y: ev.y, life: 0.7, size: ev.radius * 1.8, color: '#ffe2b0' });
          this.push({ kind: 'ring', x: ev.x, y: ev.y, life: 1.1, size: ev.radius * 2.6, color: '#c9c3f0' });
          this.trails.scatter('alien', ev.x, ev.y, Math.round(26 * fxScale()), 420);
          this.shake = Math.max(this.shake, 0.9);
          break;
        case 'missileHold':
          this.banner(ev.on ? '미사일 보류 — 포로 끝내면 추락한다' : '미사일 보류 해제 — 자동 발사', 1.8, C.friendly);
          break;
        case 'bossCrashed':
          if (ev.soft) {
            // 불시착: 터지지 않고 흙먼지를 길게 일으키며 내려앉는다
            this.push({ kind: 'ring', x: ev.x, y: ev.y, life: 1.1, size: ev.radius * 1.3, color: '#c8b8a0' });
            this.trails.scatter('alien', ev.x, ev.y, Math.round(8 * fxScale()), 150);
            this.shake = Math.max(this.shake, 0.4);
            this.banner('불시착 확인 — 승무원 생존, 지도에 강습 작전 표시', 2.4, C.good);
            break;
          }
          // 지면 충돌 (결정 48): 섬광·먼지 고리·큰 흔들림
          this.push({ kind: 'flash', x: 0, y: 0, life: 0.25, size: 1, color: '#fff6c8' });
          this.push({ kind: 'ring', x: ev.x, y: ev.y, life: 0.9, size: ev.radius * 1.6, color: '#c8b8a0' });
          this.push({ kind: 'ring', x: ev.x, y: ev.y, life: 0.6, size: ev.radius, color: '#ff9a3c' });
          // 불덩이는 같은 틱의 explosion 이 그린다. 겹치지 않아야 그 아래 추락 자국이 드러난다
          this.trails.scatter('alien', ev.x, ev.y, Math.round(18 * fxScale()), 260);
          this.shake = Math.max(this.shake, 0.9);
          this.banner('추락 확인 — 지도에 추락지 표시', 2.2, C.good);
          break;
        case 'missileHit':
          this.push({ kind: 'boom', x: ev.x, y: ev.y, life: 0.3, size: 12 });
          break;
        case 'missileFired':
          this.push({ kind: 'ring', x: ev.x, y: ev.y, life: 0.2, size: 16, color: '#ffd9a0' });
          break;
        case 'partDestroyed':
          this.push({ kind: 'boom', x: ev.x, y: ev.y, life: 0.7, size: 34 });
          this.shake = Math.max(this.shake, 0.15);
          this.banner(ev.part === 'turret' ? '모선 포탑 파괴' : '모선 출격구 파괴 — 발진이 줄어든다', 1.8, C.good);
          break;
        case 'enemyMissileWarn':
          if (!ev.wing) this.banner('⚠ 미사일 경고 — 회피하거나 격추하라', 1.4, C.danger);
          break;
        case 'enemyMissileDown':
          this.push({ kind: 'boom', x: ev.x, y: ev.y, life: 0.35, size: 16 });
          break;
        case 'wingOrder':
          this.banner(`편대 명령: ${WING_ORDERS[ev.order].name} — ${wingOrderEffect(ev.order)}`, 1.8, C.friendly);
          break;
        case 'leadChanged':
          this.banner(`편대장기 격추 — ${ev.name} 조종 인계`, 3, C.danger);
          this.push({ kind: 'ring', x: ev.x, y: ev.y, life: 1, size: 90, color: '#ffffff' });
          break;
        case 'hullWarning':
          if (ev.wing) break;
          this.banner('⚠ 기체 손상 심각 — Esc 길게 눌러 철수', 3, C.danger);
          break;
        case 'craftLost':
          // 남은 기체로 조종이 넘어가면 leadChanged 가 배너를 덮는다
          this.banner(ev.wing ? `${(ev.slot ?? 0) + 1}번기 격추됨` : '요격기 격추됨', 3, C.danger);
          break;
        case 'moduleUsed':
          this.push({ kind: 'flash', x: 0, y: 0, life: 0.18, size: 1, color: AIR_MODULES[ev.module]?.id === 'mod-dodge' ? '#ffffff' : C.xp });
          break;
        case 'roll':
          this.push({ kind: 'ring', x: ev.x, y: ev.y, life: 0.25, size: ev.wing ? 22 : 30, color: '#d8f4ff' });
          break;
      }
    }
  }

  /** 실시간 연출 진행 (시뮬레이션이 멈춰도 배너는 흐른다) */
  update(dt: number): void {
    for (const f of this.fx) f.life -= dt;
    this.fx = this.fx.filter((f) => f.life > 0);
    this.trails.update(dt);
    this.shake = Math.max(0, this.shake - dt);
    this.hurt = Math.max(0, this.hurt - dt);
    this.bannerLife = Math.max(0, this.bannerLife - dt);
  }

  // ─── 그리기 ───

  /** 출격 때 한 번: 지역을 정하고 이 전투에 나오는 그림을 준비한다 */
  private prepare(state: AirState): void {
    this.prepared = true;
    this.region = regionForSeed(state.launch.seed);
    this.art?.prepare({ region: this.region, crafts: this.looksToBake(state), ufo: state.ufo.id, bossRadius: state.ufo.bossRadius });
  }

  /** 미리 구울 외형. 앞에 있는 것이 급하다: 지금 모습 → 미사일을 쏜 뒤 → 편대장을 넘겨받은 모습 */
  private looksToBake(state: AirState): CraftLook[] {
    const now = state.craft.map((c) => ({ ...this.look(state, c), missileReady: true }));
    const fired = now.filter((l) => l.missile).map((l) => ({ ...l, missileReady: false }));
    const heirs = now.slice(1).map((l) => ({ ...l, lead: true }));
    return [...heirs, ...fired, ...now.reverse()]; // prepare 는 뒤에 넣은 것을 먼저 굽는다
  }

  /** 기체 상태 → 그림 값. 도색은 출격 때 자리, 편대장 표식은 지금 조종하는 기체를 따른다 */
  private look(state: AirState, c: Craft): CraftLook {
    return {
      hullType: c.hullType,
      weapon: c.weapon.id,
      missile: c.missile?.id,
      missileReady: c.missileCooldown <= 0,
      lead: state.wingSize > 1 && c === state.craft[0],
      slot: Math.min(2, c.slot) as 0 | 1 | 2,
      heading: c.heading,
      roll: this.poser.roll(c, state.time),
      hullFrac: c.hull / c.hullMax,
    };
  }

  render(state: AirState, clock: number): void {
    const ctx = this.ctx;
    const c = state.craft[0];
    // 카메라(결정 42): 기체를 부드럽게 따라가며 진행 방향과 조준 방향을 조금 앞서 보고,
    // 모선이 가까우면 모선 쪽으로 화면을 당겨 기체와 모선을 함께 담는다
    const lookX = c.vx * 0.16;
    const lookY = c.vy * 0.16;
    const b = state.boss;
    let fx = 0;
    let fy = 0;
    if (b && b.alive && b.escapeLeft < 0) {
      const dx = b.x - c.x;
      const dy = b.y - c.y;
      if (Math.hypot(dx, dy) < 1100) {
        fx = Math.max(-230, Math.min(230, dx * 0.38));
        fy = Math.max(-220, Math.min(200, dy * 0.42));
      }
    }
    let ax = 0;
    let ay = 0;
    if (state.aimAngle !== null) {
      ax = Math.cos(state.aimAngle) * 90;
      ay = Math.sin(state.aimAngle) * 70;
    }
    const tx = c.x + lookX + fx + ax;
    const ty = c.y + lookY + fy + ay - 40; // 위쪽 HUD 만큼 살짝 올려 본다
    if (state.tick <= 1) {
      this.camX = tx;
      this.camY = ty;
    }
    this.camX += (tx - this.camX) * 0.12;
    this.camY += (ty - this.camY) * 0.12;
    const pv = this.preview;
    if (pv) {
      this.camX = pv.x;
      this.camY = pv.y;
    }
    const t = state.time;
    if (!this.prepared) this.prepare(state);
    this.art?.tick();
    const calm = visualSettings().reduceMotion;
    this.scroll = t * (calm ? 50 : 140); // 지상이 아래로 흐르는 속도 (wu/s, 연출)

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#10181a';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const shake = this.shake * shakeScale(); // 화면 흔들림 설정 (결정 52)
    const sx = shake > 0 ? (Math.random() - 0.5) * 10 * shake : 0;
    const sy = shake > 0 ? (Math.random() - 0.5) * 10 * shake : 0;
    const ox = this.viewW / 2 - this.camX + sx;
    const oy = this.viewH / 2 - this.camY + sy;
    this.lastOx = this.viewW / 2 - this.camX;
    this.lastOy = this.viewH / 2 - this.camY;
    ctx.setTransform(this.scale, 0, 0, this.scale, 0, 0);

    if (this.art) this.art.sky(ctx, this.region, this.viewW, this.viewH, this.camX, this.camY, this.scroll, !calm);
    this.emitTrails(state);
    ctx.save();
    ctx.translate(ox, oy);

    this.drawShadows(state, t);
    if (this.art) this.trails.draw(ctx, this.art, clock);
    this.drawTelegraphs(state);
    this.drawEscorts(state, t);
    this.drawBoss(state, t);
    this.drawPlayerShots(state);
    this.drawBeams(state);
    // 동료를 먼저 그려 편대장기가 늘 위에 보이게 한다
    for (let i = state.craft.length - 1; i >= 0; i--) this.drawCraft(state, state.craft[i], t);
    this.drawEnemyShots(state, t);
    drawEnemyMissiles(ctx, state, t, this.art);
    this.drawFx();
    if (!pv) {
      this.drawLock(state);
      drawMissileSeek(ctx, state);
      drawWingTags(this.kit(), state);
    }
    ctx.restore();
    if (pv) return; // 카드 그림에는 테두리 빛·화살표·조준선·HUD 를 넣지 않는다

    // 피격 붉은 테두리, 저내구 앰버 점멸
    if (this.hurt > 0) this.edgeGlow(`rgba(255, 60, 70, ${this.hurt * 1.6})`);
    if (c.alive && c.hull <= c.hullMax * AIR_RUN.hullWarningFrac && !state.outcome) {
      const a = 0.25 + 0.25 * Math.sin(clock * 8);
      this.edgeGlow(`rgba(255, 181, 71, ${a})`);
    }
    for (const f of this.fx) {
      if (f.kind === 'flash') {
        ctx.fillStyle = f.color ?? '#fff';
        ctx.globalAlpha = (f.life / f.max) * 0.25 * Math.min(1, fxScale()); // 움직임 줄이기면 번쩍임을 약하게 (결정 52)
        ctx.fillRect(0, 0, this.viewW, this.viewH);
        ctx.globalAlpha = 1;
      }
    }
    this.drawEdgeMarkers(state, ox, oy, clock);
    this.drawBossPointer(state, ox, oy, clock);
    for (const w of state.craft.slice(1)) if (w.alive) this.edgeArrow(w.x + ox, w.y + oy, slotColor(w), 8);
    this.drawReticle(state);
    this.drawHud(state, clock);
  }

  private edgeGlow(color: string): void {
    const ctx = this.ctx;
    const g = ctx.createRadialGradient(this.viewW / 2, this.viewH / 2, Math.min(this.viewW, this.viewH) * 0.35, this.viewW / 2, this.viewH / 2, Math.max(this.viewW, this.viewH) * 0.65);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, color);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.viewW, this.viewH);
  }

  private lastTime = 0;
  /** 공중 폭파 직전 유폭이 다음에 터질 때까지 쌓인 양 */
  private popCarry = 0;

  /** 다친 기체와 모선이 연기를 흘린다 */
  private emitTrails(state: AirState): void {
    const dt = Math.max(0, Math.min(0.1, state.time - this.lastTime));
    this.lastTime = state.time;
    if (dt === 0) return;
    state.craft.forEach((c) => {
      const d = craftDamage(c.hull / c.hullMax);
      if (c.alive && d > 0) this.trails.emit(`craft${c.slot}`, d * 9, dt, d > 1 ? 'dark' : 'smoke', c.x - Math.cos(c.heading) * 18, c.y - Math.sin(c.heading) * 18, 8);
    });
    const b = state.boss;
    const crash = b && b.alive ? bossCrashView(b) : null;
    const broke = b && b.alive ? bossBreakupView(b) : null;
    if (b && broke) {
      if (!broke.burst) {
        // 부서지기 전: 선체 곳곳에서 작은 유폭이 잇따르고 검은 연기가 샌다
        const heat = broke.t / BREAKUP.burstAt;
        this.trails.emit('boss', 22 * fxScale(), dt, 'dark', b.x, b.y, b.radius * 1.4);
        this.popCarry += (6 + 12 * heat) * dt;
        for (; this.popCarry >= 1; this.popCarry--) {
          const a = Math.random() * Math.PI * 2;
          const d = b.radius * (0.2 + 0.8 * Math.random());
          this.push({ kind: 'boom', x: b.x + Math.cos(a) * d, y: b.y + Math.sin(a) * d * 0.7, life: 0.32, size: 15 + 16 * Math.random() });
        }
      } else {
        // 부서진 뒤: 조각마다 연기 꼬리를 끌고, 뜨거운 동안은 불씨를 흘린다. 터진 자리에는 연기가 잠시 남는다
        this.trails.emit('boss', 14 * broke.fade * fxScale(), dt, 'dark', b.x, b.y, b.radius * 1.6);
        for (const p of this.chunkPoses(state, b, broke)) {
          if (p.alpha <= 0) continue;
          // 어두운 땅 위에서도 꼬리가 보이게 밝은 연기를 섞는다 (추락 꼬리와 같은 까닭)
          this.trails.emit(`chunk${p.i}`, (7 - 3 * broke.spread) * fxScale(), dt, 'dark', p.x, p.y, p.r * p.scale);
          this.trails.emit(`chunk-pale${p.i}`, (7 - 3 * broke.spread) * fxScale(), dt, 'smoke', p.x, p.y, p.r * p.scale * 0.7);
          if (broke.spread < 0.55) this.trails.emit(`chunk-fire${p.i}`, 2.4 * fxScale(), dt, 'fire', p.x, p.y, p.r * p.scale * 0.8);
        }
      }
    } else if (b && crash) {
      // 추락 중: 짙은 연기를 끌고, 땅에 닿은 뒤에는 잔해에서 연기가 오른다 (결정 48)
      if (!crash.impacted) this.trails.emit('boss', (10 + 30 * crash.smoke) * fxScale(), dt, 'dark', b.x, b.y, b.radius * crash.scale);
      else this.trails.emit('boss', 12 * fxScale(), dt, 'smoke', b.x, b.y + this.craterDrift(), b.radius);
      // 어두운 땅 위에서도 꼬리가 보이게 밝은 연기를 섞는다
      if (!crash.impacted) this.trails.emit('boss-smoke', 16 * crash.smoke * fxScale(), dt, 'smoke', b.x, b.y - b.radius * 0.3, b.radius * crash.scale * 1.6);
      // 떨어져 나가는 불덩이가 뒤로 처진다
      if (!crash.impacted) this.trails.emit('boss-fire', 9 * crash.smoke * fxScale(), dt, 'fire', b.x, b.y, b.radius * crash.scale * 1.2);
    } else if (b && b.alive) {
      const d = bossDamage(b.hp / b.maxHp);
      if (d > 0) this.trails.emit('boss', d * 8, dt, 'dark', b.x, b.y - b.radius * 0.2, b.radius * 1.3);
      const want = Math.max(-1, Math.min(1, b.vx / 90));
      this.bossLean += (want - this.bossLean) * Math.min(1, dt * 3);
    }
  }

  /** 아래로 드리운 그림자: 기체와 모선이 구름 위에 떠 있어 보이게 한다 */
  private drawShadows(state: AirState, t: number): void {
    const art = this.art;
    if (!art) return;
    const ctx = this.ctx;
    const b = state.boss;
    const crash = b && b.alive ? bossCrashView(b) : null;
    if (b && crash) {
      // 추락: 고도가 낮아질수록 그림자가 선체 밑으로 다가오고 짙어진다
      if (!crash.impacted) {
        const k = 0.15 + 0.85 * crash.altitude;
        ctx.globalAlpha = 0.34 + 0.3 * (1 - crash.altitude);
        art.boss(ctx, state.ufo.id, b.radius, { clock: t, tilt: this.crashTilt(crash), hpFrac: 0 }, b.x + 34 * k, b.y + 58 * k, 'shadow', crash.scale);
      } else {
        // 충돌 뒤: 땅에 남은 자국. 연기보다 아래에 그린다
        const after = (crash.t - CRASH.impactAt) / (1 - CRASH.impactAt);
        ctx.globalAlpha = 1;
        art.crater(ctx, this.region, b.radius * 1.05, after, t, b.x, b.y + this.craterDrift());
      }
    } else if (b && b.alive && bossBreakupView(b)?.burst) {
      // 공중 폭파: 조각마다 그림자가 따로 떨어지고, 낮아질수록 조각 밑으로 다가온다
      for (const p of this.chunkPoses(state, b, bossBreakupView(b)!)) {
        const k = 0.15 + 0.85 * p.alt;
        ctx.globalAlpha = (0.3 + 0.2 * (1 - p.alt)) * p.alpha;
        art.bossChunk(ctx, state.ufo.id, b.radius, p.i, p.spin, p.x + 34 * k, p.y + 58 * k, 'shadow', p.scale);
      }
    } else if (b && b.alive) {
      ctx.globalAlpha = 0.34;
      art.boss(ctx, state.ufo.id, b.radius, { clock: t, tilt: bossBreakupView(b) ? 0 : this.bossLean, hpFrac: b.hp / b.maxHp }, b.x + 34, b.y + 58, 'shadow');
    }
    ctx.globalAlpha = 0.28;
    state.craft.forEach((c) => c.alive && art.craft(ctx, this.look(state, c), c.x + 20, c.y + 34, 'shadow'));
    ctx.globalAlpha = 1;
  }

  private drawEscorts(state: AirState, t: number): void {
    const ctx = this.ctx;
    const art = this.art;
    for (const e of state.escorts) {
      if (art) {
        art.escort(ctx, e.kind, e.heading, t, e.id, e.x, e.y, e.hitFlash > 0);
      } else {
        ctx.fillStyle = '#b04adf';
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      // 사격정 조준 예고: 붉은 조준선
      if (e.kind === 'gunship' && e.aimLeft > 0) {
        ctx.strokeStyle = `rgba(255, 93, 108, ${0.35 + 0.4 * Math.sin(t * 30)})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + Math.cos(e.aimAngle) * 260, e.y + Math.sin(e.aimAngle) * 260);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      // 기뢰 점화: 폭발 범위 경고
      if (e.kind === 'mine' && e.fuse >= 0) {
        ctx.strokeStyle = `rgba(255, 93, 108, ${0.5 + 0.5 * Math.sin(t * 40)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 85, 0, Math.PI * 2);
        ctx.stroke();
      }
      // 보호막 연결선 (방패정 → 보스)
      // 모선이 부서진 뒤에는 이을 선체가 없으므로 보호선을 긋지 않는다
      if (e.guarding && state.boss && state.boss.alive && !bossBreakupView(state.boss)?.burst) {
        ctx.strokeStyle = 'rgba(127, 212, 255, 0.45)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(state.boss.x, state.boss.y);
        ctx.stroke();
      }
      // 정예·큰 적 HP 막대
      if ((e.kind === 'shield' || e.kind === 'gunship') && e.hp < e.maxHp) {
        const w = e.radius * 2;
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.fillRect(e.x - w / 2, e.y - e.radius - 9, w, 4);
        ctx.fillStyle = e.kind === 'shield' ? C.shield : C.danger;
        ctx.fillRect(e.x - w / 2, e.y - e.radius - 9, (w * e.hp) / e.maxHp, 4);
      }
    }
  }

  private drawBoss(state: AirState, t: number): void {
    const b = state.boss;
    if (!b || !b.alive) return;
    const ctx = this.ctx;
    const crash = bossCrashView(b);
    if (crash) {
      this.drawCrashingBoss(state, b, crash, t);
      return;
    }
    const broke = bossBreakupView(b);
    if (broke) {
      if (broke.burst) this.drawChunks(state, b, broke, t);
      else this.drawCrackingHull(state, b, broke.t / BREAKUP.burstAt, t);
      return;
    }
    if (this.art) {
      const o = { clock: t, tilt: this.bossLean, hpFrac: b.hp / b.maxHp };
      this.art.boss(ctx, state.ufo.id, b.radius, o, b.x, b.y);
      if (b.hitFlash > 0) {
        // 편대 연사로 피격이 이어져도 모선 그림이 보이게 옅게 겹친다
        ctx.globalAlpha = 0.35;
        this.art.boss(ctx, state.ufo.id, b.radius, o, b.x, b.y, 'flash');
        ctx.globalAlpha = 1;
      }
    } else {
      ctx.fillStyle = '#6a3f8f';
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, b.radius * 1.3, b.radius * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    this.drawHangars(state, b);
    drawBossParts(ctx, state, t, this.art !== null);
    if (b.shielded) {
      ctx.strokeStyle = `rgba(127, 212, 255, ${0.55 + 0.2 * Math.sin(t * 6)})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, b.radius * 1.55, b.radius * 1.05, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(127, 212, 255, 0.10)';
      ctx.fill();
    }
  }

  /** 출격구(예고 중이면 빛나며 열린다)와 선체 포탑 */
  private drawHangars(state: AirState, b: NonNullable<AirState['boss']>): void {
    const ctx = this.ctx;
    const tel = AIR_RUN.launchTelegraph;
    for (let i = 0; i < b.hangars; i++) {
      const h = hangarPos(b, i);
      const open = b.launchOpen >= 0 && b.launchHangars.includes(i);
      const k = open ? 1 - b.launchOpen / tel : 0;
      const broken = !b.parts.some((p) => p.kind === 'hangar' && p.index === i && p.alive);
      if (this.art) this.art.bossHangar(ctx, broken ? 'broken' : open ? 0.25 + k * 0.75 : 0, h.x, h.y);
      if (open) {
        ctx.strokeStyle = `rgba(255, 210, 122, ${0.8 - k * 0.5})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(h.x, h.y, 10 + k * 22, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    const tc = state.ufo.turrets.count;
    for (let i = 0; i < tc; i++) {
      const p = turretPos(b, i, tc);
      const c = state.craft[0];
      const look = !turretAlive(b, i) ? 'broken' : b.turretBurstLeft > 0 ? 'hot' : 'idle';
      if (this.art) this.art.bossTurret(ctx, look === 'broken' ? i * 1.9 : Math.atan2(c.y - p.y, c.x - p.x), look, p.x, p.y);
    }
  }

  /** 보스 탄막 예고: 고정 조준은 붉은 경고선(부채꼴), 원형은 보스 주위 고리, 추적은 기체 위 조준 표식 */
  private drawTelegraphs(state: AirState): void {
    const b = state.boss;
    if (!b || !b.alive || !b.attack) return;
    const p = BOSS_PATTERNS[b.attack.pattern];
    const a = b.attack;
    if (a.t >= p.telegraph) return;
    const k = a.t / p.telegraph;
    const ctx = this.ctx;
    ctx.save();
    const alpha = 0.25 + 0.55 * k;
    if (p.aim === 'locked') {
      ctx.strokeStyle = `rgba(255, 93, 108, ${alpha})`;
      ctx.lineWidth = 2 + p.shotRadius * 0.4;
      ctx.setLineDash([14, 8]);
      const lines = p.shots;
      const step = lines > 1 ? ((p.spreadDeg * Math.PI) / 180) / (lines - 1) : 0;
      for (let i = 0; i < lines; i++) {
        const ang = a.angle + (i - (lines - 1) / 2) * step;
        ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x + Math.cos(ang) * 900, b.y + Math.sin(ang) * 900);
        ctx.stroke();
      }
    } else if (p.aim === 'none') {
      ctx.strokeStyle = `rgba(255, 122, 217, ${alpha})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius * (2.2 - k), 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const c = state.craft[0];
      ctx.strokeStyle = `rgba(255, 93, 108, ${alpha})`;
      ctx.lineWidth = 2;
      const r = 26 - 10 * k;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.moveTo(c.x - r - 6, c.y);
      ctx.lineTo(c.x + r + 6, c.y);
      ctx.moveTo(c.x, c.y - r - 6);
      ctx.lineTo(c.x, c.y + r + 6);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawPlayerShots(state: AirState): void {
    const ctx = this.ctx;
    for (const s of state.shots) {
      const ang = Math.atan2(s.vy, s.vx);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(ang);
      switch (s.kind) {
        case 'missile':
          ctx.rotate(-ang);
          if (this.art) this.art.missile(ctx, missileKind(s.weapon), ang, state.time, 0, 0);
          break;
        case 'cannon':
        case 'rear':
          ctx.fillStyle = '#ffe27a';
          ctx.fillRect(-8, -1.5, 12, 3);
          break;
        case 'shell':
          ctx.fillStyle = '#0a0c12';
          ctx.beginPath();
          ctx.arc(0, 0, s.radius + 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#7fd4ff';
          ctx.beginPath();
          ctx.arc(0, 0, s.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(-2, -2, 4, 4);
          break;
        case 'disruptor':
          ctx.fillStyle = '#c38bff';
          ctx.fillRect(-10, -3, 16, 6);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(-4, -1, 8, 2);
          break;
        case 'lance':
          ctx.fillStyle = 'rgba(127, 212, 255, 0.5)';
          ctx.fillRect(-90, -7, 100, 14);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(-80, -3, 92, 6);
          break;
      }
      ctx.restore();
    }
  }

  private drawBeams(state: AirState): void {
    const ctx = this.ctx;
    for (const bm of state.beams) {
      const c = bm.owner;
      const x2 = c.x + Math.cos(bm.angle) * bm.length;
      const y2 = c.y + Math.sin(bm.angle) * bm.length;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255, 70, 90, 0.45)';
      ctx.lineWidth = bm.width * 1.8;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = '#ffd0d6';
      ctx.lineWidth = bm.width * 0.5;
      ctx.stroke();
      ctx.lineCap = 'butt';
    }
  }

  private drawCraft(state: AirState, c: Craft, t: number): void {
    const lead = c === state.craft[0];
    if (!c.alive) return;
    const ctx = this.ctx;
    const look = this.look(state, c);
    // 회피 기동: 잔상
    if (c.dashLeft > 0) {
      ctx.fillStyle = 'rgba(216, 244, 255, 0.35)';
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath();
        ctx.arc(c.x - c.vx * 0.02 * i, c.y - c.vy * 0.02 * i, c.radius * (1.1 - i * 0.15), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (this.art) this.art.flame(ctx, look, c.boosting ? 2 : Math.hypot(c.vx, c.vy) > 120 ? 1 : 0, t, c.x, c.y);
    const invulnBlink = c.invuln > 0 && Math.floor(t * 20) % 2 === 0;
    if (this.art) {
      this.art.craft(ctx, look, c.x, c.y, (lead && this.hurt > 0.15) || invulnBlink ? 'flash' : 'normal');
    } else {
      ctx.fillStyle = '#c9d3dc';
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!lead) return;
    // 피격 판정 중심 (탄막 회피 기준점): 작은 흰 점
    ctx.fillStyle = '#0a0c12';
    ctx.fillRect(c.x - 3, c.y - 3, 6, 6);
    ctx.fillStyle = c.invuln > 0 ? '#9fe8ff' : '#ffffff';
    ctx.fillRect(c.x - 2, c.y - 2, 4, 4);
    // 조준 보정기 사용 중: 청록 고리
    if (aimAssistActive(state)) {
      ctx.strokeStyle = 'rgba(63, 240, 210, 0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 30 + Math.sin(t * 10) * 3, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /** 적 탄 비트맵 캐시 (반지름·종류별). 수백 발을 원 그리기 대신 drawImage 로 그려 래스터 비용을 줄인다 */
  private shotCache = new Map<string, HTMLCanvasElement>();

  private shotBitmap(radius: number, boss: boolean): HTMLCanvasElement {
    const r = Math.max(2, Math.round(radius));
    const key = `${r}:${boss ? 1 : 0}`;
    let cv = this.shotCache.get(key);
    if (cv) return cv;
    const pad = 3;
    const size = (r + pad) * 2;
    cv = document.createElement('canvas');
    cv.width = cv.height = size * 2; // 2배 해상도로 구워 확대 시에도 또렷하게
    const g = cv.getContext('2d')!;
    g.scale(2, 2);
    const c = size / 2;
    g.fillStyle = '#1a0a18';
    g.beginPath();
    g.arc(c, c, r + 2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = boss ? C.enemyShot : '#ff9a3c';
    g.beginPath();
    g.arc(c, c, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = C.enemyShotCore;
    g.beginPath();
    g.arc(c - r * 0.25, c - r * 0.25, r * 0.4, 0, Math.PI * 2);
    g.fill();
    this.shotCache.set(key, cv);
    return cv;
  }

  private drawEnemyShots(state: AirState, t: number): void {
    const ctx = this.ctx;
    const pulse = 1 + 0.15 * Math.sin(t * 20);
    for (const s of state.enemyShots) {
      const bmp = this.shotBitmap(s.radius, s.boss);
      const size = (bmp.width / 2) * pulse;
      ctx.drawImage(bmp, s.x - size / 2, s.y - size / 2, size, size);
    }
  }

  /** 추락 기울기 → 모선 그림의 기울기 칸 (−2~2): 기울던 쪽으로 점점 크게 */
  private craterDrift(): number {
    this.crashScroll ??= this.scroll;
    return (this.scroll - this.crashScroll) * GROUND_SCROLL;
  }

  private crashTilt(crash: BossCrashView): number {
    return (this.bossLean < 0 ? -2 : 2) * (crash.tilt / CRASH.tiltMax);
  }

  /**
   * 추락 중인 모선 (결정 48): 기울며 작아지고(고도 하강) 선체에 불길이 번진다. 연기는 emitTrails, 그림자는 drawShadows.
   * 땅에 닿은 뒤에는 불탄 자국만 남는다. 자국은 연기 아래에 깔리도록 drawShadows 가 그린다.
   */
  private drawCrashingBoss(state: AirState, b: NonNullable<AirState['boss']>, crash: BossCrashView, t: number): void {
    const ctx = this.ctx;
    if (crash.impacted) {
      if (this.art) {
        // 자국은 drawShadows 가 그렸다. 땅이면 잔해에 불이 남는다
        if (this.region !== 'sea') for (let i = 0; i < 3; i++) this.art.fire(ctx, b.x + (i - 1) * b.radius * 0.42, b.y + this.craterDrift() - b.radius * (i === 1 ? 0.3 : 0.12), t, i * 2.3);
        return;
      }
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = '#1b1512';
      ctx.beginPath();
      ctx.ellipse(b.x, b.y, b.radius * 1.4, b.radius * 0.8, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      return;
    }
    this.drawBurningHull(state, b, this.crashTilt(crash), crash.scale, crash.smoke, t);
  }

  /**
   * 공중 폭파 조각들의 지금 자리 (표시 전용, 조각 번호로 정해져 프레임마다 같다).
   * 터진 자리에서 저마다 다른 빠르기로 밀려 나가며 돌고, 떨어질수록(alt 1 → 0) 작아진다.
   */
  private chunkPoses(state: AirState, b: NonNullable<AirState['boss']>, broke: BossBreakupView): ChunkPose[] {
    if (!this.art) return [];
    const s = broke.spread;
    const ease = 1 - (1 - s) * (1 - s);
    const secs = s * (1 - BREAKUP.burstAt) * AIR_RUN.bossDeathTime;
    const turn = visualSettings().reduceMotion ? 0.25 : 1; // 움직임 줄이기: 조각이 천천히 돈다
    return this.art.bossChunks(state.ufo.id, b.radius).map((p, i) => {
      const h1 = hash(i + 3, 41);
      const h2 = hash(i + 11, 7);
      const h3 = hash(i + 5, 23);
      const ang = Math.atan2(p.y, p.x || 0.01) + (h1 - 0.5) * 0.9;
      // 가운데 조각(0)은 멀리 가지 않는다. 바깥 조각일수록 멀리 튄다
      const reach = b.radius * (i === 0 ? 0.4 : 1.3 + 2.1 * h2);
      const fall = Math.min(1, s * (0.8 + 0.4 * h3));
      return {
        i,
        r: p.r * AIR_WU,
        x: b.x + p.x * AIR_WU + Math.cos(ang) * reach * ease,
        y: b.y + p.y * AIR_WU + Math.sin(ang) * reach * ease * 0.85 + 110 * s * s,
        scale: 1 - 0.56 * Math.pow(fall, 1.4),
        spin: h1 + (h3 < 0.5 ? -1 : 1) * (0.25 + 0.75 * h2) * secs * turn,
        alpha: s > 0.82 ? Math.max(0, (1 - s) / 0.18) : 1,
        dark: 0.62 * fall,
        alt: 1 - fall,
      };
    });
  }

  /** 공중 폭파 뒤: 선체는 없고 갈라진 조각들이 돌며 흩어진다. 낮아질수록 작아지고 어두워진다. 연기 꼬리는 emitTrails */
  private drawChunks(state: AirState, b: NonNullable<AirState['boss']>, broke: BossBreakupView, t: number): void {
    const art = this.art;
    if (!art) return;
    const ctx = this.ctx;
    for (const p of this.chunkPoses(state, b, broke)) {
      if (p.alpha <= 0) continue;
      ctx.globalAlpha = p.alpha;
      art.bossChunk(ctx, state.ufo.id, b.radius, p.i, p.spin, p.x, p.y, 'normal', p.scale);
      ctx.globalAlpha = p.alpha * p.dark;
      art.bossChunk(ctx, state.ufo.id, b.radius, p.i, p.spin, p.x, p.y, 'shadow', p.scale);
      ctx.globalAlpha = 1;
      if (broke.spread < 0.45) art.fire(ctx, p.x, p.y - 6, t, p.i * 1.7);
    }
  }

  /** 공중 폭파 직전: 선체가 떨며 갈라질 자리마다 빛이 새고, 끝에는 하얗게 달아오른다. heat 0 → 1 */
  private drawCrackingHull(state: AirState, b: NonNullable<AirState['boss']>, heat: number, t: number): void {
    const calm = visualSettings().reduceMotion;
    const jx = calm ? 0 : Math.round((Math.random() - 0.5) * 3 * heat) * AIR_WU;
    const jy = calm ? 0 : Math.round((Math.random() - 0.5) * 3 * heat) * AIR_WU;
    const at = { ...b, x: b.x + jx, y: b.y + jy };
    this.drawBurningHull(state, at, 0, 1, heat, t);
    if (!this.art) return;
    const ctx = this.ctx;
    this.art.bossCracks(ctx, state.ufo.id, b.radius, heat, at.x, at.y);
    if (heat > 0.7) {
      ctx.globalAlpha = Math.min(1, (heat - 0.7) / 0.3) * (calm ? 0.3 : 0.75);
      this.art.boss(ctx, state.ufo.id, b.radius, { clock: t, tilt: 0, hpFrac: 0 }, at.x, at.y, 'flash');
      ctx.globalAlpha = 1;
    }
  }

  /** 격추된 선체에 불이 번진다. heat 0~1 만큼 불이 는다. tilt 는 모선 그림의 기울기 칸(−2~2), scale 은 고도에 따른 크기 */
  private drawBurningHull(state: AirState, b: NonNullable<AirState['boss']>, tilt: number, scale: number, heat: number, t: number): void {
    const ctx = this.ctx;
    const soft = b.fall === 'landing'; // 불시착은 선체가 거의 온전하다: 덜 부서지고 불도 하나만 붙는다
    if (this.art) {
      this.art.boss(ctx, state.ufo.id, b.radius, { clock: t, tilt, hpFrac: soft ? 0.5 : 0 }, b.x, b.y, 'normal', scale);
      // 선체에 붙은 불: 자리는 고정이고 하나씩 는다
      const lit = soft ? Math.min(1, Math.ceil(heat)) : Math.ceil(heat * HULL_FIRES.length);
      for (let i = 0; i < lit; i++) {
        const [fx, fy] = HULL_FIRES[i];
        this.art.fire(ctx, b.x + fx * b.radius * scale, b.y + fy * b.radius * scale - 8, t, i * 1.7);
      }
      return;
    }
    ctx.fillStyle = '#6a3f8f';
    ctx.beginPath();
    ctx.ellipse(b.x, b.y, b.radius * 1.3 * scale, b.radius * 0.7 * scale, (Math.abs(tilt) / 2) * CRASH.tiltMax, 0, Math.PI * 2);
    ctx.fill();
    // 선체 위 불길 (깜박이는 주황 점)
    const fires = 3 + Math.round(heat * 3);
    const r = b.radius * 0.6 * scale;
    for (let i = 0; i < fires; i++) {
      const a = i * 2.1 + t * 0.7;
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 23 + i * 5);
      ctx.fillStyle = i % 2 ? '#ffb84a' : '#ff5d3c';
      const s = (4 + 3 * heat) * scale;
      ctx.fillRect(b.x + Math.cos(a) * r - s / 2, b.y + Math.sin(a) * r * 0.55 - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }

  private drawFx(): void {
    const ctx = this.ctx;
    for (const f of this.fx) {
      const k = 1 - f.life / f.max;
      switch (f.kind) {
        case 'boom': {
          if (this.art) this.art.blast(ctx, f.x, f.y, f.size * 1.2, k, f.seed);
          break;
        }
        case 'spark':
          ctx.fillStyle = '#fff6c8';
          for (let i = 0; i < 4; i++) {
            const a = f.seed + i * 1.57;
            const d = f.size * k * 1.6;
            ctx.fillRect(f.x + Math.cos(a) * d - 1.5, f.y + Math.sin(a) * d - 1.5, 3, 3);
          }
          break;
        case 'ring':
          ctx.globalAlpha = 1 - k;
          ctx.strokeStyle = f.color ?? '#fff';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.size * (0.6 + 0.4 * k), 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
          break;
        case 'text':
          ctx.globalAlpha = 1 - k * k;
          ctx.font = `bold ${f.size}px ${FONT}`;
          ctx.textAlign = 'center';
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#000';
          ctx.strokeText(f.text ?? '', f.x, f.y - k * 18);
          ctx.fillStyle = f.color ?? '#fff';
          ctx.fillText(f.text ?? '', f.x, f.y - k * 18);
          ctx.globalAlpha = 1;
          break;
      }
    }
  }

  /** 보스가 화면 밖이면 가장자리에 방향 표시 */
  /** 화면 밖 위협 표시: 가까운 작은 비행체(빨강), 조준 중인 사격정(주황, 크게) */
  private drawEdgeMarkers(state: AirState, ox: number, oy: number, clock: number): void {
    const c = state.craft[0];
    const list: { e: (typeof state.escorts)[number]; d: number }[] = [];
    for (const e of state.escorts) {
      if (!e.alive || e.kind === 'mine' || e.guarding) continue;
      const x = e.x + ox;
      const y = e.y + oy;
      if (x > 0 && x < this.viewW && y > 96 && y < this.viewH) continue;
      const d = Math.hypot(e.x - c.x, e.y - c.y);
      if (d < 950) list.push({ e, d });
    }
    list.sort((a, b) => a.d - b.d);
    for (const { e, d } of list.slice(0, 24)) {
      const aiming = e.kind === 'gunship' && e.aimLeft > 0;
      const blink = aiming && Math.floor(clock * 10) % 2 === 0;
      const size = aiming ? 9 : 5 + Math.max(0, (950 - d) / 950) * 3;
      this.edgeArrow(e.x + ox, e.y + oy, aiming ? (blink ? '#ffe27a' : '#ff9a3c') : 'rgba(255, 93, 108, 0.85)', size);
    }
  }

  /** 화면 가장자리 화살표 (화면 안이면 그리지 않는다) */
  private edgeArrow(x: number, y: number, color: string, size: number): boolean {
    const m = 22;
    // 위쪽 HUD(모선 HP 띠) 아래에 가린 것도 화면 밖으로 친다
    if (x > m && x < this.viewW - m && y > 96 && y < this.viewH - m) return false;
    const cx = this.viewW / 2;
    const cy = this.viewH / 2;
    const a = Math.atan2(y - cy, x - cx);
    // 화면 가장자리와 만나는 점
    const kx = Math.abs(Math.cos(a)) > 1e-6 ? (this.viewW / 2 - m) / Math.abs(Math.cos(a)) : Infinity;
    const ky = Math.abs(Math.sin(a)) > 1e-6 ? (this.viewH / 2 - m - 30) / Math.abs(Math.sin(a)) : Infinity;
    const k = Math.min(kx, ky);
    const px = cx + Math.cos(a) * k;
    const py = cy + 30 + Math.sin(a) * k;
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(a);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(size * 1.4, 0);
    ctx.lineTo(-size, -size);
    ctx.lineTo(-size, size);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    return true;
  }

  /** 마우스 조준점 (수동 조준) */
  private drawReticle(state: AirState): void {
    if (!this.pointerActive || state.outcome) return;
    const ctx = this.ctx;
    const x = this.pointerX;
    const y = this.pointerY;
    ctx.strokeStyle = 'rgba(63, 240, 210, 0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 11, 0, Math.PI * 2);
    ctx.moveTo(x - 18, y);
    ctx.lineTo(x - 6, y);
    ctx.moveTo(x + 6, y);
    ctx.lineTo(x + 18, y);
    ctx.moveTo(x, y - 18);
    ctx.lineTo(x, y - 6);
    ctx.moveTo(x, y + 6);
    ctx.lineTo(x, y + 18);
    ctx.stroke();
  }

  /** 무장이 노린 대상 표시 (꺾쇠) */
  private drawLock(state: AirState): void {
    const l = state.lock;
    if (!l || l.age > 0.5) return;
    const ctx = this.ctx;
    const r = l.boss && state.boss ? state.boss.radius + 10 : 18;
    const a = 1 - l.age / 0.5;
    ctx.strokeStyle = `rgba(63, 240, 210, ${0.8 * a})`;
    ctx.lineWidth = 2;
    const k = r * 0.45;
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      ctx.beginPath();
      ctx.moveTo(l.x + sx * r, l.y + sy * (r - k));
      ctx.lineTo(l.x + sx * r, l.y + sy * r);
      ctx.lineTo(l.x + sx * (r - k), l.y + sy * r);
      ctx.stroke();
    }
  }

  private drawBossPointer(state: AirState, ox: number, oy: number, clock: number): void {
    const b = state.boss;
    if (!b || !b.alive || bossBreakupView(b)?.burst) return;
    // 출격구가 열리는 중이면 앰버로 깜박인다
    if (b.launchOpen >= 0 && Math.floor(clock * 8) % 2 === 0) {
      this.edgeArrow(b.x + ox, b.y + oy, '#ffd27a', 13);
      return;
    }
    if (this.edgeArrow(b.x + ox, b.y + oy, C.danger, 12)) {
      const c = state.craft[0];
      const d = Math.round(Math.hypot(b.x - c.x, b.y - c.y));
      const cx = this.viewW / 2;
      const cy = this.viewH / 2;
      const a = Math.atan2(b.y + oy - cy, b.x + ox - cx);
      this.label(`모선 ${d}`, Math.max(60, Math.min(this.viewW - 60, cx + Math.cos(a) * (this.viewW / 2 - 70))), Math.max(100, Math.min(this.viewH - 30, cy + 30 + Math.sin(a) * (this.viewH / 2 - 80))), C.danger, 12, 'center');
    }
  }

  // ─── HUD ───

  private bar(x: number, y: number, w: number, h: number, frac: number, color: string, back = 'rgba(0,0,0,0.6)'): void {
    const ctx = this.ctx;
    ctx.fillStyle = back;
    ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
  }

  private label(text: string, x: number, y: number, color = C.text, size = 13, align: CanvasTextAlign = 'left', font = FONT): void {
    const ctx = this.ctx;
    ctx.font = `bold ${size}px ${font}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  /** 무장·편대 표시(airWingHud)에 넘기는 그리기 도구 */
  private kit(): HudKit {
    return {
      ctx: this.ctx,
      viewW: this.viewW,
      viewH: this.viewH,
      bar: (x, y, w, h, frac, color) => this.bar(x, y, w, h, frac, color),
      label: (text, x, y, color, size, align, font) => this.label(text, x, y, color, size, align, font),
      uiFont: UI_FONT,
    };
  }

  private drawHud(state: AirState, clock: number): void {
    const ctx = this.ctx;
    const W = this.viewW;
    const H = this.viewH;
    const c = state.craft[0];
    // 위쪽: 모선 이름·위협 단계, 남은 교전 시간, 모선 HP
    const bw = Math.min(520, W * 0.5);
    const bx = (W - bw) / 2;
    ctx.fillStyle = C.panel;
    ctx.fillRect(bx - 14, 8, bw + 28, 70);
    ctx.strokeStyle = 'rgba(255,181,71,0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx - 14, 8, bw + 28, 70);
    if (state.boss) {
      const b = state.boss;
      const escaping = b.escapeLeft >= 0;
      const urgent = state.contactLeft < 10 && !escaping;
      const stageText = state.stage === 'engage' ? '교전' : state.stage === 'escalate' ? '격화' : '최후';
      this.label(`모선 · ${state.ufo.name} — ${stageText}`, bx, 26, C.danger, 13);
      this.label(escaping ? '이탈 중' : `교전 ${state.contactLeft.toFixed(1)}초`, bx + bw, 26, urgent && Math.floor(clock * 4) % 2 === 0 ? C.danger : C.text, 13, 'right');
      this.bar(bx, 32, bw, 5, state.contactLeft / state.ufo.timeSec, urgent ? C.danger : C.amber);
      this.bar(bx, 44, bw, 14, b.hp / b.maxHp, b.shielded ? C.shield : C.danger);
      // 페이즈 눈금
      const n = state.ufo.phases.length;
      ctx.fillStyle = '#000';
      for (let i = 1; i < n; i++) ctx.fillRect(bx + bw * (1 - i / n) - 1, 42, 2, 18);
      this.label(b.shielded ? '보호막 — 방패정을 먼저 격추' : `HP ${Math.ceil(b.hp)} / ${b.maxHp}`, W / 2, 72, b.shielded ? C.shield : C.text, 12, 'center');
    }
    // 왼쪽 아래: 호출명, 내구, 레벨, 에너지
    const lx = 16;
    const ly = H - 74;
    ctx.fillStyle = C.panel;
    ctx.fillRect(lx - 8, ly - 22, 300, 84);
    // 오른쪽 끝: 회피 기동 횟수(칸)와 부스트 게이지 (결정 42)
    ctx.fillStyle = C.panel;
    ctx.fillRect(lx + 296, ly - 22, 84, 84);
    this.label('회피', lx + 304, ly - 6, C.muted, 11, 'left', UI_FONT);
    for (let i = 0; i < c.rollMax; i++) {
      const full = i < c.rollCharges;
      ctx.fillStyle = full ? '#d8f4ff' : 'rgba(216,244,255,0.15)';
      ctx.fillRect(lx + 336 + i * 14, ly - 15, 10, 10);
    }
    if (c.rollCharges < c.rollMax && c.rollTimer > 0) this.bar(lx + 304, ly + 0, 68, 3, 1 - c.rollTimer / rollCooldown(state), '#d8f4ff');
    this.label('부스트', lx + 304, ly + 22, C.muted, 11, 'left', UI_FONT);
    this.bar(lx + 304, ly + 28, 68, 7, c.boost, c.boosting ? '#9fe8ff' : c.boost >= AIR_CONTROL.boostMin ? '#5aa8ff' : C.danger);
    this.label('Space', lx + 304, ly + 52, C.amber, 10);
    this.label('Shift', lx + 372, ly + 52, C.amber, 10, 'right');
    this.label(`${c.name} · ${c.hullType === 'interceptor-adv' ? '상위 요격기' : '기본 요격기'}`, lx, ly - 6, slotColor(c), 13, 'left', UI_FONT);
    this.label('내구', lx, ly + 14, C.muted, 12);
    const hullFrac = c.hull / c.hullMax;
    this.bar(lx + 40, ly + 5, 200, 11, hullFrac, hullFrac <= AIR_RUN.hullWarningFrac ? C.danger : C.good);
    this.label(`${Math.ceil(c.hull)}`, lx + 248, ly + 15, C.text, 12);
    // 조종 파일럿 (결정 47): 계급·숙련은 귀환 후에만 오른다
    const p = state.pilot;
    this.label(p ? `조종 ${p.callsign} · ${p.name}` : '조종사 없음', lx, ly + 36, p ? C.xp : C.muted, 12, 'left', UI_FONT);
    this.label(`${state.weapon.name} · 격추 ${state.stats.escortKills}`, lx, ly + 54, C.muted, 11, 'left', UI_FONT);
    drawMissilePanel(this.kit(), state, lx + 388, ly - 22, clock);
    drawWingPanel(this.kit(), state, ly - 28);
    // 오른쪽 아래: 모듈 칸
    const mods = state.modules;
    const slotW = 150;
    let rx = W - 16 - slotW;
    for (const m of mods) {
      const def = AIR_MODULES[m.id];
      const ry = H - 60;
      ctx.fillStyle = C.panel;
      ctx.fillRect(rx, ry, slotW, 46);
      const ready = def.kind === 'active' && m.cooldown <= 0 && m.charges > 0;
      ctx.strokeStyle = def.kind === 'passive' ? 'rgba(138,154,156,0.5)' : ready ? C.xp : 'rgba(255,93,108,0.6)';
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, ry, slotW, 46);
      const key = m.key === 0 ? 'Q' : m.key === 1 ? 'E' : '상시';
      this.label(`[${key}]`, rx + 8, ry + 17, def.kind === 'active' ? C.amber : C.muted, 11);
      this.label(def.name, rx + 8, ry + 36, C.text, 12, 'left', UI_FONT);
      if (def.kind === 'active') {
        const info = def.cooldown ? (m.cooldown > 0 ? `${m.cooldown.toFixed(1)}s` : '준비') : `${m.charges}회`;
        this.label(info, rx + slotW - 8, ry + 17, ready ? C.good : C.danger, 11, 'right');
        if (def.cooldown && m.cooldown > 0) this.bar(rx + 2, ry + 42, slotW - 4, 2, 1 - m.cooldown / def.cooldown, C.amber);
        if (m.activeLeft > 0) this.bar(rx + 2, ry + 42, slotW - 4, 2, m.activeLeft / (def.duration ?? 1), C.xp);
      }
      rx -= slotW + 8;
    }
    // 배너
    if (this.bannerLife > 0) {
      const a = Math.min(1, this.bannerLife * 2);
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(4, 7, 9, 0.7)';
      // 위쪽 HUD 바로 아래 (보스·기체를 가리지 않게)
      const by = 112;
      ctx.fillRect(0, by - 24, W, 34);
      this.label(this.bannerText, W / 2, by, this.bannerColor, 18, 'center', UI_FONT);
      ctx.globalAlpha = 1;
    }
    // 철수 안내, 출격 직후 조작 안내 (10초)
    if (c.alive && c.hull <= c.hullMax * AIR_RUN.hullWarningFrac && !state.outcome) {
      this.label('철수: Esc 길게', W / 2, H - 20, C.amber, 13, 'center', UI_FONT);
    } else if (state.time < 10 && !state.outcome) {
      ctx.globalAlpha = Math.min(1, (10 - state.time) / 2);
      ctx.fillStyle = 'rgba(4, 7, 9, 0.72)';
      ctx.fillRect(W / 2 - 330, H - 160, 660, state.wingSize > 1 ? 70 : 50);
      if (state.wingSize > 1) this.label('편대 명령 1 모선 집중 · 2 호위기 처리 · 3 모여서 방어', W / 2, H - 100, C.amber, 12, 'center', UI_FONT);
      this.label('이동 WASD·방향키 · 회피 Space·우클릭 · 부스트 Shift', W / 2, H - 140, C.text, 13, 'center', UI_FONT);
      this.label('무장은 자동 사격 · 마우스로 조준(좌클릭 유지 = 고정) · 미사일 자동(대형만 R, 보류 T) · 모듈 Q/E · 일시정지 Esc', W / 2, H - 120, C.muted, 12, 'center', UI_FONT);
      ctx.globalAlpha = 1;
    }
  }
}
