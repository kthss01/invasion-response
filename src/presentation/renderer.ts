// Canvas 2D 렌더러. 시뮬레이션 상태를 읽어 그리기만 하며 상태를 변경하지 않는다.
// 연출(파동 고리, 피해 숫자, 화면 플래시)은 렌더러 내부 효과로만 관리한다.
// 런 중 애니메이션은 시뮬레이션 시간(state.time)으로 진행해 일시정지·레벨업 중에는 함께 멈춘다.
// 그림은 미리 구운 픽셀 스프라이트·승인된 이미지(sprites.ts)를 drawImage 로 그리고, 준비에 실패했거나
// 꺼져 있으면 같은 실루엣을 직접 그리는 도형 경로(shapes.ts)로 폴백한다. 표시 위치는 판정 좌표를 그대로 쓴다.
import { shakeScale, visualSettings } from './visualSettings';
import { COLORS } from '../content/content';
import {
  AGENT_SHEET,
  AGENT_SPRITE,
  ALIEN_SKIN_SPRITES,
  ALIEN_SPRITES,
  BLAST_FX,
  GROUND,
  NEST_OVERLAY,
  PIXEL,
  crowdFamilyForChapter,
  skinForEnemy,
  type AlienKind,
  type AlienSkin,
  type AlienSpriteSpec,
  type CrowdFamily,
  type CrowdKind,
} from '../content/visuals';
import type { Enemy, GameEvent, RunState } from '../simulation/state';
import { orbitBladePositions } from '../simulation/weapons';
import { agentMuzzle, drawAgent, drawAlien, drawDrone, drawGrenade, drawGroundTile, drawRocket, drawSample, drawTierRound, hash2 } from './shapes';
import type { WeaponTier } from '../squad/contract';
import { drawObjectiveOver, drawObjectiveUnder } from './objectiveView';
import { SpriteBank, setActiveSpriteBank, type AlienSkinKey, type Grid, type SpriteBuildOptions } from './sprites';
import { FirstSightTracker, sightKey, type FirstSight } from './firstSight';
import { drawSquadBodies, drawSquadGround, drawSquadOverlay, type SoldierDrawState } from './squadView';
import { updateSquadPoses } from './squadPoseDraw';
import { drawSquadFireFx, noteSquadFireEvents } from './squadFireFx';
import { drawLootDrops, type LootDropView } from './lootView';
import { TerrainGround } from './terrain/ground';
import { drawEnemyStatusFx, drawFieldFxOver, drawFieldFxUnder } from './abilityFxView';

const TILE = GROUND.tile;

/** 애니메이션 위상 (0~1). 개체마다 어긋나게 id 로 오프셋. */
/** 각도 → 미리 구운 방향 행 번호 */
function dirIndex(angle: number, dirs: number): number {
  const t = angle / (Math.PI * 2);
  return ((Math.round(t * dirs) % dirs) + dirs) % dirs;
}

/** 정예 변형 테두리 (03 2.8): 금색, 상하좌우 1 아트 픽셀 */
const ELITE_GOLD = '#ffd166';
const ELITE_RIM: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/** 군중 ID × 계통 → 스킨 키 (프레임마다 문자열을 만들지 않도록 미리 만든다) */
const SKIN_KEYS: Record<CrowdKind, Record<Exclude<AlienSkin, 'vanguard'>, AlienSkinKey>> = {
  chaser: { infested: 'chaser@infested', machine: 'chaser@machine' },
  runner: { infested: 'runner@infested', machine: 'runner@machine' },
  brute: { infested: 'brute@infested', machine: 'brute@machine' },
};

function isCrowd(look: AlienKind): look is CrowdKind {
  return look === 'chaser' || look === 'runner' || look === 'brute';
}

function gait(time: number, cyclesPerSecond: number, offset: number): number {
  const v = time * cyclesPerSecond + offset * 0.137;
  return v - Math.floor(v);
}

interface Ring {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  /** 'r, g, b' (없으면 충격파 하늘색) */
  rgb?: string;
}

/** 의무병 치유: 녹색 십자가 위로 떠오른다 */
interface Heal {
  x: number;
  y: number;
  radius: number;
  life: number;
  seed: number;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  life: number;
}

interface Burst {
  x: number;
  y: number;
  color: string;
  life: number;
  size: number;
  seed: number; // 체액 방울 방향 오프셋
}

/** 처치 자리에 잠시 남는 체액 얼룩 (바닥 위, 적 아래) */
interface Stain {
  x: number;
  y: number;
  color: string;
  life: number;
  size: number;
  seed: number;
}

/** 피격 불꽃 (픽셀 조각 몇 개) */
interface Spark {
  x: number;
  y: number;
  life: number;
  seed: number;
}

const MAX_TEXTS = 60;
const MAX_BURSTS = 80;
const MAX_STAINS = 90;
const MAX_SPARKS = 90;
const STAIN_LIFE = 6;
const SPARK_LIFE = 0.14;
const BURST_LIFE = 0.32;
const MAX_RINGS = 40;
const MAX_HEALS = 16;
const HEAL_LIFE = 0.8;
/** 연출 픽셀 크기(월드 단위) — 스프라이트 아트 픽셀과 같게 맞춰 연출도 픽셀로 보이게 한다 */
const PX = PIXEL.wuPerPx;
/** 화면 숫자·문구용 고정폭 글꼴 (단말기 톤) */
const FX_FONT = "'Cascadia Mono', 'D2Coding', Consolas, monospace";

/** 월드 좌표를 아트 픽셀 격자에 맞춘다 */
function snap(v: number): number {
  return Math.round(v / PX) * PX;
}

/** 월드 좌표(카메라 변환 적용됨)로 그리는 표시 층. at = 시뮬레이션 시간(초) */
export type WorldLayer = (ctx: CanvasRenderingContext2D, state: RunState, at: number) => void;

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private rings: Ring[] = [];
  private heals: Heal[] = [];
  private texts: FloatText[] = [];
  private stains: Stain[] = [];
  private sparks: Spark[] = [];
  private vignette: CanvasGradient | null = null;
  private vignetteKey = '';
  private bursts: Burst[] = [];
  private hurtFlash = 0;
  private shake = 0; // 화면 흔들림 남은 시간 (연출 전용, 판정과 무관)
  /** 군중 계통 직접 지정 (없으면 챕터 번호로) */
  private crowdOverride: CrowdFamily | null = null;
  /** 첫 조우 드러내기 (03 4.2) */
  private sights = new FirstSightTracker();
  /** 정예 금색 테두리용 실루엣 시트 (외형 시트 → 금색 복사본) */
  private goldSheets = new Map<Grid, HTMLCanvasElement>();
  private levelPop = 0; // "LEVEL UP" 문구 남은 시간
  private pickupGlow = 0; // XP 획득 시 플레이어 주변 빛
  private scale = 1;
  private viewW = 1280;
  private viewH = 720;
  private sprites: SpriteBank;
  /** 장소별 전장 바닥 (terrain/ground.ts) */
  private terrain = new TerrainGround();
  private spritesEnabled = true;
  /** 분대 표시 (분대 시뮬레이션 연결 전에는 검증 훅의 미리보기로만 채워진다) */
  private squad: SoldierDrawState[] | null = null;
  /** 처치 전리품 드롭 (지상 작전, 결정 27) */
  private lootDrops: readonly LootDropView[] | null = null;
  /** 다른 표시 모듈이 월드 좌표로 그리는 층 (수송기·투척 조준·장전 외침, presentation/tactical) */
  private worldLayers: { under: WorldLayer[]; over: WorldLayer[] } = { under: [], over: [] };

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.sprites = new SpriteBank();
    this.addWorldLayer('over', (ctx, state) => drawSquadFireFx(ctx, state)); // 기관총 예광탄·저격 "치명!" (결정 44, squadFireFx.ts)
  }

  /** 검증용: 스프라이트를 다시 준비한다 (fail 이면 실패를 강제해 폴백을 확인) */
  rebuildSprites(options: SpriteBuildOptions = {}): Promise<void> {
    this.sprites.dispose();
    this.sprites = new SpriteBank(options);
    return this.sprites.imagesSettled;
  }

  /** 외부 이미지 로딩이 끝날 때까지 (검증용) */
  imagesSettled(): Promise<void> {
    return this.sprites.imagesSettled;
  }

  /**
   * 분대 표시 상태를 넘긴다 (null 이면 분대를 그리지 않는다).
   * 분대 시뮬레이션(작업 A)이 붙으면 매 프레임 런 상태를 SoldierDrawState 로 바꿔 넘긴다.
   */
  setSquad(members: SoldierDrawState[] | null): void {
    this.squad = members;
  }

  /** 바닥 전리품을 넘긴다 (null 이면 그리지 않음). 시뮬레이션이 매 프레임 LootDropView 로 바꿔 넘긴다 */
  setLoot(drops: readonly LootDropView[] | null): void {
    this.lootDrops = drops;
  }

  /** 검증·성능 비교용: false 면 준비 여부와 무관하게 도형 경로로 그린다 */
  setSpritesEnabled(on: boolean): void {
    this.spritesEnabled = on;
  }

  spriteInfo() {
    const b = this.sprites;
    return {
      status: b.status,
      enabled: this.spritesEnabled,
      active: this.spritesEnabled && b.set !== null,
      error: b.error,
      buildMs: +b.buildMs.toFixed(1),
      bytes: b.bytes(),
      images: { ...b.images },
      imageErrors: b.imageErrors.slice(),
      agentSheet: this.spritesEnabled && b.agent !== null,
      soldierSheets: this.spritesEnabled && b.soldiers !== null,
      pixelGround: this.spritesEnabled && b.pixelGround !== null,
      terrain: this.terrain.info(),
    };
  }

  /** 검증용: 런별 연출 상태 개수 (reset 확인) */
  effectCounts(): { rings: number; texts: number; bursts: number; stains: number; sparks: number; hurtFlash: number; shake: number; levelPop: number } {
    return {
      rings: this.rings.length,
      texts: this.texts.length,
      bursts: this.bursts.length,
      stains: this.stains.length,
      sparks: this.sparks.length,
      hurtFlash: Math.max(0, this.hurtFlash),
      shake: Math.max(0, this.shake),
      levelPop: Math.max(0, this.levelPop),
    };
  }

  private get set() {
    return this.spritesEnabled ? this.sprites.set : null;
  }

  /**
   * 픽셀 시트의 (col, row) 셀을 (x, y) 중심에 그린다. scale 은 구운 크기 대비 배율.
   * 방향은 미리 구운 행으로 고르므로 회전 변환이 필요 없다.
   */
  private cellAt(g: Grid, col: number, row: number, x: number, y: number, scale: number, canvas: HTMLCanvasElement = g.canvas): void {
    const size = g.cell * g.wu * scale;
    this.ctx.drawImage(canvas, col * g.cell, row * g.cell, g.cell, g.cell, x - size / 2, y - size / 2, size, size);
  }

  /**
   * 정예 변형 테두리용 금색 실루엣 시트. 처음 필요할 때 시트를 한 번 복사해 불투명 픽셀을 금색으로 칠한다
   * (픽셀 readback 없이 합성만 쓴다). 정예가 나온 외형만 만든다.
   */
  private goldSheet(g: Grid): HTMLCanvasElement | null {
    const hit = this.goldSheets.get(g);
    if (hit) return hit;
    const c = document.createElement('canvas');
    c.width = g.canvas.width;
    c.height = g.canvas.height;
    const x = c.getContext('2d');
    if (!x) return null;
    x.drawImage(g.canvas, 0, 0);
    x.globalCompositeOperation = 'source-in';
    x.fillStyle = ELITE_GOLD;
    x.fillRect(0, 0, c.width, c.height);
    this.goldSheets.set(g, c);
    return c;
  }

  /** 월드 좌표 층 등록: under = 작전 목표 바닥 표시 위, over = 모든 월드 표시 위 */
  addWorldLayer(where: 'under' | 'over', layer: WorldLayer): void {
    this.worldLayers[where].push(layer);
  }

  /** 화면(클라이언트) 좌표 → 월드 좌표 (카메라 = 분대 중심, 흔들림 제외). 마우스 조준용 */
  screenToWorld(clientX: number, clientY: number, state: RunState): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const px = ((clientX - rect.left) / Math.max(1, rect.width)) * this.canvas.width;
    const py = ((clientY - rect.top) / Math.max(1, rect.height)) * this.canvas.height;
    return { x: state.player.x + (px - this.canvas.width / 2) / this.scale, y: state.player.y + (py - this.canvas.height / 2) / this.scale };
  }

  resize(viewW: number, viewH: number): void {
    this.viewW = viewW;
    this.viewH = viewH;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.scale = Math.min(this.canvas.width / viewW, this.canvas.height / viewH);
  }

  reset(): void {
    this.rings.length = 0;
    this.heals.length = 0;
    this.texts.length = 0;
    this.bursts.length = 0;
    this.stains.length = 0;
    this.sparks.length = 0;
    this.hurtFlash = 0;
    this.shake = 0;
    this.levelPop = 0;
    this.pickupGlow = 0;
  }

  handleEvents(events: readonly GameEvent[]): void {
    noteSquadFireEvents(events); // 예광탄·치명타 연출 (squadFireFx.ts)
    for (const ev of events) {
      switch (ev.type) {
        case 'pulse':
          this.rings.push({ x: ev.x, y: ev.y, radius: ev.radius, life: 0.35, maxLife: 0.35 });
          break;
        case 'enemyHit':
          if (this.sparks.length < MAX_SPARKS) {
            this.sparks.push({ x: ev.x, y: ev.y, life: SPARK_LIFE, seed: Math.random() * Math.PI * 2 });
          }
          if (this.texts.length < MAX_TEXTS) {
            this.texts.push({
              x: ev.x + (Math.random() - 0.5) * 10,
              y: ev.y - 10,
              text: String(ev.amount),
              life: 0.5,
            });
          }
          break;
        case 'enemyKilled':
          if (this.bursts.length < MAX_BURSTS) {
            this.bursts.push({
              x: ev.x,
              y: ev.y,
              color: COLORS[ev.kind],
              life: BURST_LIFE,
              size: ev.kind === 'boss' ? 90 : 18,
              seed: (ev.x * 0.37 + ev.y * 0.11) % (Math.PI * 2),
            });
          }
          // 얼룩은 상한을 넘으면 가장 오래된 것부터 지운다
          if (this.stains.length >= MAX_STAINS) this.stains.shift();
          this.stains.push({
            x: ev.x,
            y: ev.y,
            color: COLORS[ev.kind],
            life: STAIN_LIFE,
            size: ev.kind === 'boss' ? 46 : ev.kind === 'brute' ? 16 : 11,
            seed: Math.floor(Math.abs(ev.x * 7.3 + ev.y * 3.1)),
          });
          break;
        case 'playerHurt':
          this.hurtFlash = 0.25;
          this.shake = 0.18;
          break;
        case 'levelUp':
          this.levelPop = 1.0;
          break;
        case 'xpPicked':
          this.pickupGlow = 0.2;
          break;
        case 'bossDash':
          this.shake = Math.max(this.shake, 0.12);
          break;
        case 'explosion': {
          // 로켓·수류탄 폭발: 주황 충격 고리 + 불꽃 파편 + 그을음 자국 + 화면 흔들림
          if (this.rings.length < MAX_RINGS) {
            this.rings.push({ x: ev.x, y: ev.y, radius: ev.radius, life: 0.3, maxLife: 0.3, rgb: BLAST_FX.ring });
          }
          if (this.bursts.length + 2 <= MAX_BURSTS) {
            const seed = (ev.x * 0.37 + ev.y * 0.11) % (Math.PI * 2);
            this.bursts.push({ x: ev.x, y: ev.y, color: BLAST_FX.fire, life: BURST_LIFE, size: ev.radius * 0.7, seed });
            this.bursts.push({ x: ev.x, y: ev.y, color: BLAST_FX.smoke, life: BURST_LIFE, size: ev.radius * 0.45, seed: seed + 0.4 });
          }
          if (this.stains.length >= MAX_STAINS) this.stains.shift();
          this.stains.push({
            x: ev.x,
            y: ev.y,
            color: BLAST_FX.scorch,
            life: STAIN_LIFE,
            size: ev.radius * 0.45,
            seed: Math.floor(Math.abs(ev.x * 5.1 + ev.y * 2.3)),
          });
          this.shake = Math.max(this.shake, 0.14);
          break;
        }
        case 'squadHeal':
          if (this.heals.length < MAX_HEALS) {
            this.heals.push({ x: ev.x, y: ev.y, radius: ev.radius, life: HEAL_LIFE, seed: (ev.x * 0.21 + ev.y * 0.17) % 6.28 });
          }
          if (this.rings.length < MAX_RINGS) {
            this.rings.push({ x: ev.x, y: ev.y, radius: ev.radius, life: 0.4, maxLife: 0.4, rgb: BLAST_FX.heal });
          }
          break;
        case 'soldierFired':
          // 로켓 후폭풍: 발사 방향 뒤로 회색 연기
          if (ev.kind === 'rocket' && this.bursts.length < MAX_BURSTS) {
            this.bursts.push({
              x: ev.x - ev.dirX * 16,
              y: ev.y - ev.dirY * 16,
              color: BLAST_FX.smoke,
              life: BURST_LIFE,
              size: 14,
              seed: Math.atan2(-ev.dirY, -ev.dirX),
            });
          }
          break;
        case 'soldierDowned':
          this.shake = Math.max(this.shake, 0.16);
          this.hurtFlash = Math.max(this.hurtFlash, 0.3);
          break;
        case 'soldierKilled':
          this.shake = Math.max(this.shake, 0.24);
          this.hurtFlash = Math.max(this.hurtFlash, 0.45);
          break;
        default:
          break;
      }
    }
  }

  /** 연출 효과의 시간 진행 (일시정지 중에는 호출하지 않는다) */
  updateEffects(dt: number): void {
    for (const r of this.rings) r.life -= dt;
    for (const h of this.heals) h.life -= dt;
    if (this.heals.length > 0) this.heals = this.heals.filter((h) => h.life > 0);
    for (const t of this.texts) {
      t.life -= dt;
      t.y -= 30 * dt;
    }
    for (const b of this.bursts) b.life -= dt;
    for (const st of this.stains) st.life -= dt;
    for (const sp of this.sparks) sp.life -= dt;
    this.rings = this.rings.filter((r) => r.life > 0);
    if (this.stains.length > 0 && this.stains[0].life <= 0) this.stains = this.stains.filter((st) => st.life > 0);
    if (this.sparks.length > 0) this.sparks = this.sparks.filter((sp) => sp.life > 0);
    this.texts = this.texts.filter((t) => t.life > 0);
    this.bursts = this.bursts.filter((b) => b.life > 0);
    if (this.hurtFlash > 0) this.hurtFlash -= dt;
    if (this.shake > 0) this.shake -= dt;
    if (this.levelPop > 0) this.levelPop -= dt;
    if (this.pickupGlow > 0) this.pickupGlow -= dt;
  }

  /** state 가 null 이면 배경만 그린다 (타이틀 화면). */
  render(state: RunState | null, time: number): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // 픽셀 아트는 최근접 보간으로 (캔버스 크기 변경 시 초기화되므로 매 프레임 지정)
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, cw, ch);

    const camX = state ? state.player.x : time * 20;
    const camY = state ? state.player.y : time * 12;

    // 논리 화면 영역(레터박스)으로 자르고 카메라 변환
    const vw = this.viewW * this.scale;
    const vh = this.viewH * this.scale;
    const ox = (cw - vw) / 2;
    const oy = (ch - vh) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, vw, vh);
    ctx.clip();
    ctx.translate(ox + vw / 2, oy + vh / 2);
    ctx.scale(this.scale, this.scale);
    // 화면 흔들림은 카메라에만 적용한다 (게임 판정 좌표는 그대로)
    // 흔들림 위상도 런 중에는 시뮬레이션 시간 기준 (일시정지 중 화면이 떨리지 않도록)
    const sh = this.shake > 0 ? this.shake * 30 * shakeScale() : 0; // 화면 설정의 흔들림 배율 (visualSettings)
    const st = state ? state.time : time;
    ctx.translate(-camX + (sh ? Math.sin(st * 90) * sh : 0), -camY + (sh ? Math.cos(st * 77) * sh : 0));

    // objectiveView 등 다른 표시 모듈이 drawExtraSprite 로 같은 저장소를 쓰도록 알린다
    setActiveSpriteBank(this.spritesEnabled ? this.sprites : null);
    if (!this.set || !this.terrain.draw(ctx, state, camX, camY, this.viewW, this.viewH, st)) this.drawGround(camX, camY); // 실패 시 예전 타일 바닥
    if (state) {
      // 런 중 애니메이션 시간: 시뮬레이션 시간 (정지 중 함께 멈춤)
      const at = state.time;
      this.drawStains();
      if (this.squad) updateSquadPoses(this.squad, state, at); // 사주경계 자세 (결정 30, 표현층 전용)
      if (this.squad) drawSquadGround(ctx, this.squad);
      if (this.lootDrops && this.lootDrops.length > 0) drawLootDrops(ctx, this.spritesEnabled ? this.sprites : null, this.lootDrops, at);
      drawObjectiveUnder(ctx, state, at); // 작전 목표 바닥 표시 (objectiveView.ts)
      for (const layer of this.worldLayers.under) layer(ctx, state, at);
      const inView = (x: number, y: number, m: number): boolean => this.inView(state, x, y, m);
      drawFieldFxUnder(ctx, state, at, inView); // 화력 폭풍 불길 (abilityFxView.ts)
      this.drawGems(state, at);
      this.drawTelegraph(state, at);
      this.drawEnemies(state, at);
      drawEnemyStatusFx(ctx, state, at, inView); // 감속·부식·표적 지정
      this.drawRings();
      this.drawProjectiles(state);
      drawObjectiveOver(ctx, state, at); // 적 탄·조준 예고·엘리트·목표 화살표 (objectiveView.ts)
      this.drawOrbit(state, at);
      if (!this.squad) this.drawPlayer(state, at); // 분대가 연결되면 분대 중심(앵커)의 단일 요원은 그리지 않는다 (작업 A 연결)
      if (this.squad) drawSquadBodies(ctx, this.spritesEnabled ? this.sprites : null, this.squad, at);
      this.drawPlayerFx(state);
      drawFieldFxOver(ctx, state, this.squad, at, inView); // 연막·보호 장막·전투 가속
      this.drawBursts();
      if (this.heals.length > 0) this.drawHeals();
      this.drawSparks();
      if (this.squad) drawSquadOverlay(ctx, this.squad, at);
      this.drawTexts();
      for (const layer of this.worldLayers.over) layer(ctx, state, at);
    }
    ctx.restore();

    this.drawVignette(ox, oy, vw, vh);
    if (state) {
      this.drawBossPointer(state, ox, oy, vw, vh);
      if (this.hurtFlash > 0) {
        ctx.fillStyle = `rgba(255, 60, 80, ${Math.min(visualSettings().reduceMotion ? 0.14 : 0.35, this.hurtFlash * 1.4)})`;
        ctx.fillRect(ox, oy, vw, vh);
      }
    }
  }

  /** 폴백 바닥 (스프라이트를 못 쓸 때). 도시 외곽 개방 공간: 아스팔트 타일(오염 흔적·균열·파편), 바랜 차선, 포장 이음매 (장식 전용) */
  private drawGround(camX: number, camY: number): void {
    const ctx = this.ctx;
    const halfW = this.viewW / 2 + 64;
    const halfH = this.viewH / 2 + 64;
    const tx0 = Math.floor((camX - halfW) / TILE);
    const ty0 = Math.floor((camY - halfH) / TILE);
    const tx1 = Math.floor((camX + halfW) / TILE);
    const ty1 = Math.floor((camY + halfH) / TILE);
    const pixel = this.spritesEnabled ? this.sprites.pixelGround : null;
    const ground = this.set?.ground;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const variant = hash2(tx, ty) % GROUND.variants;
        if (pixel) {
          ctx.drawImage(pixel.canvas, variant * pixel.cell, 0, pixel.cell, pixel.cell, tx * TILE, ty * TILE, TILE, TILE);
        } else if (ground) {
          ctx.drawImage(ground.canvas, variant * ground.tile, 0, ground.tile, ground.tile, tx * TILE, ty * TILE, TILE, TILE);
        } else {
          ctx.save();
          ctx.translate(tx * TILE, ty * TILE);
          drawGroundTile(ctx, TILE, variant);
          ctx.restore();
        }
      }
      // 바랜 차선 (일정 간격의 가로 도로)
      if (((ty % GROUND.laneEvery) + GROUND.laneEvery) % GROUND.laneEvery === 0) {
        ctx.fillStyle = COLORS.laneMark;
        for (let tx = tx0; tx <= tx1; tx++) ctx.fillRect(tx * TILE + 16, ty * TILE + TILE / 2 - 2, TILE - 52, 4);
      }
    }
    // 포장 이음매 (픽셀 바닥은 타일에 이음매가 들어 있다)
    if (pixel) return;
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let tx = tx0; tx <= tx1 + 1; tx++) {
      ctx.moveTo(tx * TILE, camY - halfH);
      ctx.lineTo(tx * TILE, camY + halfH);
    }
    for (let ty = ty0; ty <= ty1 + 1; ty++) {
      ctx.moveTo(camX - halfW, ty * TILE);
      ctx.lineTo(camX + halfW, ty * TILE);
    }
    ctx.stroke();
  }

  private inView(state: RunState, x: number, y: number, margin: number): boolean {
    return (
      Math.abs(x - state.player.x) < this.viewW / 2 + margin &&
      Math.abs(y - state.player.y) < this.viewH / 2 + margin
    );
  }

  private drawGems(state: RunState, time: number): void {
    const ctx = this.ctx;
    const samples = this.set?.samples;
    for (const g of state.gems) {
      if (!this.inView(state, g.x, g.y, 20)) continue;
      const big = g.value > 1;
      const bob = Math.sin(time * 6 + g.x) * 1.5;
      if (samples) {
        // 픽셀 격자에 맞춰 흔들림을 2wu 단위로
        this.cellAt(samples, big ? 1 : 0, 0, g.x, g.y + Math.round(bob / PIXEL.wuPerPx) * PIXEL.wuPerPx, 1);
      } else {
        ctx.save();
        ctx.translate(g.x, g.y + bob);
        drawSample(ctx, big ? 7 : 5);
        ctx.restore();
      }
    }
  }

  /** 군중 계통을 직접 정한다 (일반 미션의 미션 종류별 계통 등). null 이면 챕터 번호로 정한다 (03 4.1) */
  setCrowdFamily(family: CrowdFamily | null): void {
    this.crowdOverride = family;
  }

  /** 캠페인에서 이미 조우한 키 (첫 조우 연출을 다시 띄우지 않는다). 키는 FirstSight.key */
  setKnownAliens(keys: Iterable<string>): void {
    this.sights.setKnown(keys);
  }

  /** 이번 프레임까지 새로 조우한 적 (앱: 무전 한 줄·감속·조우 기록). 꺼내면 비워진다 */
  takeFirstSights(): FirstSight[] {
    return this.sights.take();
  }

  private drawEnemies(state: RunState, time: number): void {
    const ctx = this.ctx;
    const p = state.player;
    const family = this.crowdOverride ?? crowdFamilyForChapter(state.chapter.number);
    this.sights.begin(state);
    for (const e of state.enemies) {
      if (!this.inView(state, e.x, e.y, e.radius * 1.8 + 10)) continue;
      // 첫 조우는 몸 전체가 화면 안에 들어왔을 때만 센다
      this.drawEnemyShape(e, p.x, p.y, time, family, this.inView(state, e.x, e.y, -e.radius - 8));
    }
    this.sights.flush(time);
    this.sights.draw(ctx, time);
    // 보스 HP 링
    const boss = state.boss;
    if (boss && boss.alive) {
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, boss.radius + 14, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * boss.hp) / boss.maxHp);
      ctx.stroke();
    }
  }

  /**
   * 적 실루엣. 진행 방향은 추적 대상(플레이어) 또는 보스 돌진·사수 조준 방향에서 계산한다.
   * 군중(chaser·runner·brute)은 계통 스킨(03 3.4 안 A)으로 그리고, 스킨이 없으면 선발대 외형으로 폴백한다.
   */
  private drawEnemyShape(e: Enemy, px: number, py: number, time: number, family: CrowdFamily, sighted: boolean): void {
    let angle = Math.atan2(py - e.y, px - e.x);
    if (e.brain && e.brain.mode !== 'chase') angle = Math.atan2(e.brain.dirY, e.brain.dirX);
    else if (e.ranged && e.ranged.mode === 'aim') angle = Math.atan2(e.ranged.dirY, e.ranged.dirX);
    // 표시 ID: 원거리 개체는 잿빛 사수, 포획 대상은 지휘 개체 외형 (시뮬레이션 종류는 그대로)
    const look: AlienKind = e.ranged ? 'spitter' : e.elite ? 'warden' : e.kind;
    const skin: AlienSkin = isCrowd(look) ? skinForEnemy(family, e.id) : 'vanguard';
    if (sighted) this.sights.see(sightKey(look, skin), e.x, e.y, e.radius);
    const set = this.set;
    const skinKey = skin !== 'vanguard' && isCrowd(look) ? SKIN_KEYS[look][skin] : null;
    const skinned = skinKey && set ? set.skins[skinKey] : undefined;
    const spec: AlienSpriteSpec = (skinned ? ALIEN_SKIN_SPRITES[skin as Exclude<AlienSkin, 'vanguard'>]?.[look as CrowdKind] : undefined) ?? ALIEN_SPRITES[look];
    const phase = gait(time, spec.cyclesPerSecond, e.id);
    const flash = e.hitFlash > 0;
    // 예고 자세: 사수 조준(0.6초) = 관 끝 흰빛, 선봉 돌파체 돌진 예고 = 앞다리 모음 + 등 균열 흰빛
    const alert = !skinned && spec.alert === true && ((look === 'spitter' && e.ranged?.mode === 'aim') || (look === 'boss' && e.brain?.mode === 'telegraph'));
    let frame = Math.floor(phase * spec.frames) % spec.frames;
    if (alert) frame = spec.frames;
    // 떠 있는 개체(추진 척후체): 회전하지 않는 바닥 그림자를 먼저 깔고 몸을 위로 띄워 ±1px 흔든다
    let dy = 0;
    if (spec.hover) {
      const ctx = this.ctx;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.beginPath();
      ctx.ellipse(e.x, e.y + e.radius * 0.2, e.radius * spec.hover.shadowW, e.radius * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      dy = -e.radius * (spec.hover.lift - 0.2) + (frame % 2 === 0 ? -1 : 1) * PIXEL.wuPerPx;
    }
    const elite = e.variant === 'elite';
    if (set) {
      const g = skinned ? (flash ? skinned.flash : skinned.grid) : flash ? set.aliensFlash[look] : set.aliens[look];
      const col = frame % g.cols;
      const row = dirIndex(angle, g.rows);
      const scale = e.radius / g.baseRadius;
      // 정예 변형 (03 2.8·3.5 공통 덧그림): 검은 외곽선 바깥에 1px 금색 테두리
      if (elite) {
        const gold = this.goldSheet(skinned ? skinned.grid : set.aliens[look]);
        if (gold) {
          const o = g.wu * scale;
          for (const [ox, oy] of ELITE_RIM) this.cellAt(g, col, row, e.x + ox * o, e.y + dy + oy * o, scale, gold);
        }
      }
      this.cellAt(g, col, row, e.x, e.y + dy, scale);
      // 혼성 군중(챕터 6~7): 둥지 문양을 알파 0.6 으로 덧그린다 (03 3.5 H)
      if (family === 'mixed' && isCrowd(look)) {
        const n = set.nest[look];
        const a = this.ctx.globalAlpha;
        this.ctx.globalAlpha = a * NEST_OVERLAY.alpha;
        this.cellAt(n, 0, dirIndex(angle, n.rows), e.x, e.y + dy, e.radius / n.baseRadius);
        this.ctx.globalAlpha = a;
      }
    } else {
      const ctx = this.ctx;
      ctx.save();
      ctx.translate(e.x, e.y + dy);
      if (elite) {
        ctx.strokeStyle = ELITE_GOLD;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, e.radius * 1.25, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.rotate(angle);
      drawAlien(ctx, look, e.radius, phase, flash ? '#ffffff' : COLORS[look], alert);
      ctx.restore();
    }
    // 추락지 지휘 개체(포획 대상 아님): 보호막이 남아 있으면 하늘색 고리. 포획 대상의 고리·막대는 objectiveView 가 그린다
    const el = e.elite;
    if (e.commander && el && el.shieldMax > 0 && el.shield > 0) {
      const ctx = this.ctx;
      const k = el.shield / el.shieldMax;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius + 9, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(127, 212, 255, ${0.08 + 0.12 * k})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(127, 212, 255, ${0.4 + 0.5 * k})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  /** 보스 돌진 예고: 색상뿐 아니라 경로 띠, 화살표, "!" 표시로 구분한다. */
  private drawTelegraph(state: RunState, time: number): void {
    const boss = state.boss;
    if (!boss || !boss.alive || !boss.brain || boss.brain.mode !== 'telegraph') return;
    const ctx = this.ctx;
    const b = boss.brain;
    const len = state.balance.boss.dashDistance;
    const w = boss.radius * 2;
    const progress = Math.min(1, b.timer / state.balance.boss.telegraphTime);
    ctx.save();
    ctx.translate(boss.x, boss.y);
    ctx.rotate(Math.atan2(b.dirY, b.dirX));
    ctx.fillStyle = 'rgba(255, 61, 110, 0.16)';
    ctx.fillRect(0, -w / 2, len, w);
    ctx.fillStyle = 'rgba(255, 61, 110, 0.35)';
    ctx.fillRect(0, -w / 2, len * progress, w);
    ctx.strokeStyle = COLORS.telegraph;
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 8]);
    ctx.strokeRect(0, -w / 2, len, w);
    ctx.setLineDash([]);
    // 화살촉
    ctx.fillStyle = COLORS.telegraph;
    ctx.beginPath();
    ctx.moveTo(len + 24, 0);
    ctx.lineTo(len, -18);
    ctx.lineTo(len, 18);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    // 느낌표
    const blink = Math.sin(time * 30) > 0 ? 1 : 0.6;
    ctx.fillStyle = `rgba(255,255,255,${blink})`;
    ctx.font = 'bold 40px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('!', boss.x, boss.y - boss.radius - 20);
  }

  private drawProjectiles(state: RunState): void {
    const ctx = this.ctx;
    // 시작 무기(재래식 소총)는 재래식 예광탄. 분대 탄에 단계(tier)가 붙으면 그 단계 탄을 그린다.
    const rounds = this.set?.rounds;
    const ord = this.set?.ordnance;
    for (const pr of state.projectiles) {
      // 수류탄(점멸)·로켓(불꽃 깜박임): 폭발물 스프라이트
      if (pr.kind === 'grenade' || pr.kind === 'rocket') {
        const angle = Math.atan2(pr.vy, pr.vx);
        const frame = Math.floor(state.time * (pr.kind === 'grenade' ? 6 : 16)) % 2;
        const g = ord?.[pr.kind];
        if (g) {
          // 수류탄은 날아가며 구른다
          const a = pr.kind === 'grenade' ? angle + state.time * 9 : angle;
          this.cellAt(g, frame, dirIndex(a, g.rows), pr.x, pr.y, Math.max(1, pr.radius / g.baseRadius));
        } else {
          ctx.save();
          ctx.translate(pr.x, pr.y);
          ctx.rotate(angle);
          if (pr.kind === 'grenade') drawGrenade(ctx, Math.max(6, pr.radius), frame === 1);
          else drawRocket(ctx, Math.max(6, pr.radius), frame === 1);
          ctx.restore();
        }
        continue;
      }
      const tier = (pr as { tier?: WeaponTier }).tier ?? 'conventional';
      const round = rounds?.[tier];
      const angle = Math.atan2(pr.vy, pr.vx);
      if (round) {
        this.cellAt(round, 0, dirIndex(angle, round.rows), pr.x, pr.y, pr.radius / round.baseRadius);
        continue;
      }
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.rotate(angle);
      drawTierRound(ctx, pr.radius, tier);
      ctx.restore();
    }
  }

  private drawOrbit(state: RunState, time: number): void {
    const blades = orbitBladePositions(state);
    if (blades.length === 0) return;
    const ctx = this.ctx;
    const r = state.balance.weapons.orbit.bladeRadius;
    ctx.strokeStyle = 'rgba(159, 227, 255, 0.15)';
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 10]);
    ctx.beginPath();
    ctx.arc(state.player.x, state.player.y, state.balance.weapons.orbit.orbitRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const light = Math.sin(time * 8) > 0;
    const drone = this.set?.drone;
    for (const b of blades) {
      if (drone) {
        this.cellAt(drone, light ? 1 : 0, 0, b.x, b.y, r / drone.baseRadius);
        continue;
      }
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(state.orbitAngle * 2);
      drawDrone(ctx, r, light);
      ctx.restore();
    }

  }

  private drawRings(): void {
    const ctx = this.ctx;
    for (const r of this.rings) {
      const t = 1 - r.life / r.maxLife;
      const rgb = r.rgb ?? '127, 208, 255';
      ctx.strokeStyle = `rgba(${rgb}, ${0.8 * (1 - t)})`;
      ctx.lineWidth = 6 * (1 - t) + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius * (0.4 + 0.6 * t), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = `rgba(${rgb}, ${0.12 * (1 - t)})`;
      ctx.fill();
      // 뒤따르는 두 번째 파면
      ctx.lineWidth = 2;
      ctx.strokeStyle = r.rgb ? `rgba(255, 255, 255, ${0.4 * (1 - t)})` : `rgba(200, 240, 255, ${0.5 * (1 - t)})`;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius * (0.25 + 0.55 * t), 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  private drawPlayer(state: RunState, time: number): void {
    const ctx = this.ctx;
    const p = state.player;
    // 수거 범위 표시
    ctx.strokeStyle = 'rgba(63, 240, 210, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, state.balance.player.magnetRadius || state.balance.player.pickupRadius, 0, Math.PI * 2);
    ctx.stroke();
    // 발밑 식별 표시 (적 무리 속에서도 요원 위치가 보이도록)
    ctx.fillStyle = 'rgba(79, 157, 255, 0.08)';
    ctx.strokeStyle = 'rgba(79, 157, 255, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius + 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 무적 중 깜빡임
    if (p.invuln > 0 && Math.sin(time * 40) < 0) ctx.globalAlpha = 0.45;
    const moving = state.moveX !== 0 || state.moveY !== 0;
    const angle = Math.atan2(p.faceY, p.faceX);
    const range = state.balance.weapons.projectile.range;
    // 막 발사된 탄이 있으면 총구 섬광 (발사 이벤트 대신 탄 상태로 판단, 판정과 무관)
    let firing = false;
    for (const pr of state.projectiles) {
      if (pr.travelLeft > range - 6) {
        firing = true;
        break;
      }
    }
    const sheet = this.spritesEnabled ? this.sprites.agent : null;
    if (sheet) {
      // 시설 팩 요원(4방향 × 걷기 4프레임): 바라보는 방향의 주축으로 행을 고른다. 정지 시 0번 프레임.
      const rows = AGENT_SHEET.rows;
      const row =
        Math.abs(p.faceX) >= Math.abs(p.faceY) ? (p.faceX >= 0 ? rows.right : rows.left) : p.faceY >= 0 ? rows.down : rows.up;
      const frame = moving ? Math.floor(time * AGENT_SHEET.framesPerSecond) % AGENT_SHEET.frames : 0;
      if (firing) this.drawPixelMuzzle(p.x, p.y, angle);
      this.cellAt(sheet, frame, row, p.x, p.y, 1);
    } else {
      const a = AGENT_SPRITE;
      const frame = moving ? Math.floor(gait(time, a.stridesPerSecond, 0) * a.frames) % a.frames : 0;
      // 요원 그림은 판정 반지름보다 약간 크게 (식별성, 판정과 무관)
      const vr = p.radius * a.scale;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      drawAgent(ctx, vr, Math.sin((frame / a.frames) * Math.PI * 2), false);
      if (firing) {
        const m = agentMuzzle(vr);
        ctx.fillStyle = COLORS.muzzle;
        ctx.beginPath();
        ctx.moveTo(m.x + 12, m.y);
        ctx.lineTo(m.x + 2, m.y - 5);
        ctx.lineTo(m.x - 2, m.y);
        ctx.lineTo(m.x + 2, m.y + 5);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /** 픽셀 총구 섬광: 조준 방향 앞쪽에 2wu 격자로 맞춘 작은 십자 */
  private drawPixelMuzzle(x: number, y: number, angle: number): void {
    const ctx = this.ctx;
    const u = PIXEL.wuPerPx;
    const cx = Math.round((x + Math.cos(angle) * 18) / u) * u;
    const cy = Math.round((y + Math.sin(angle) * 18) / u) * u;
    ctx.fillStyle = COLORS.muzzle;
    ctx.fillRect(cx - u * 2, cy - u / 2, u * 4, u);
    ctx.fillRect(cx - u / 2, cy - u * 2, u, u * 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(cx - u / 2, cy - u / 2, u, u);
  }

  /** 처치 연출: 픽셀 고리 + 사방으로 튀는 체액 조각 (아트 픽셀 격자에 맞춤) */
  /** 치유: 녹색 픽셀 십자 6개가 반경 안에서 떠오르며 사라진다 */
  private drawHeals(): void {
    const ctx = this.ctx;
    for (const h of this.heals) {
      const t = 1 - h.life / HEAL_LIFE;
      ctx.globalAlpha = 1 - t * t;
      for (let k = 0; k < 6; k++) {
        const a = h.seed + k * 1.047;
        const d = h.radius * (0.25 + 0.12 * (k % 3));
        const x = snap(h.x + Math.cos(a) * d);
        const y = snap(h.y + Math.sin(a) * d * 0.7 - t * 22);
        ctx.fillStyle = '#000';
        ctx.fillRect(x - PX * 2, y - PX, PX * 4, PX * 2);
        ctx.fillRect(x - PX, y - PX * 2, PX * 2, PX * 4);
        ctx.fillStyle = '#6cf08a';
        ctx.fillRect(x - PX * 1.5, y - PX / 2, PX * 3, PX);
        ctx.fillRect(x - PX / 2, y - PX * 1.5, PX, PX * 3);
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawBursts(): void {
    const ctx = this.ctx;
    for (const b of this.bursts) {
      const t = 1 - b.life / BURST_LIFE;
      ctx.globalAlpha = 1 - t * t;
      // 짧게 번쩍이는 흰 중심
      if (t < 0.35) {
        const c = snap(b.size * 0.5 * (1 - t * 2));
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(snap(b.x) - c / 2, snap(b.y) - c / 2, c, c);
      }
      // 고리: 8방향 픽셀 점
      ctx.fillStyle = b.color;
      const ring = b.size * (0.5 + t);
      for (let k = 0; k < 8; k++) {
        const a = b.seed * 0.5 + (k * Math.PI) / 4;
        ctx.fillRect(snap(b.x + Math.cos(a) * ring) - PX / 2, snap(b.y + Math.sin(a) * ring) - PX / 2, PX, PX);
      }
      // 체액 조각: 크기가 줄며 바깥으로 (중력 없이 탑다운)
      const dist = b.size * (0.35 + t * 1.15);
      const drop = Math.max(PX, snap(b.size * 0.22 * (1 - t)));
      for (let k = 0; k < 6; k++) {
        const a = b.seed + k * 1.047 + (k & 1) * 0.3;
        const d = dist * (k & 1 ? 0.75 : 1);
        ctx.fillRect(snap(b.x + Math.cos(a) * d) - drop / 2, snap(b.y + Math.sin(a) * d) - drop / 2, drop, drop);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** 처치 얼룩: 몇 초 동안 바닥에 남았다가 서서히 사라진다 (어둡게, 적·시료와 경쟁하지 않도록) */
  private drawStains(): void {
    if (this.stains.length === 0) return;
    const ctx = this.ctx;
    for (const st of this.stains) {
      ctx.globalAlpha = 0.32 * Math.min(1, st.life / 1.5);
      ctx.fillStyle = st.color;
      const s = st.size;
      const x = snap(st.x);
      const y = snap(st.y);
      // 가운데 덩어리 + 시드로 정한 방울 넷 (픽셀 사각형)
      ctx.fillRect(x - snap(s * 0.6), y - snap(s * 0.4), snap(s * 1.2), snap(s * 0.8));
      ctx.fillRect(x - snap(s * 0.4), y - snap(s * 0.6), snap(s * 0.8), snap(s * 1.2));
      for (let k = 0; k < 4; k++) {
        const h = hash2(st.seed, k);
        const a = (h % 628) / 100;
        const d = s * (0.9 + ((h >>> 10) % 60) / 100);
        const w = Math.max(PX, snap(s * (0.15 + ((h >>> 16) % 20) / 100)));
        ctx.fillRect(snap(x + Math.cos(a) * d) - w / 2, snap(y + Math.sin(a) * d) - w / 2, w, w);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** 피격 불꽃: 흰·노랑 픽셀 조각 3개가 짧게 튄다 */
  private drawSparks(): void {
    if (this.sparks.length === 0) return;
    const ctx = this.ctx;
    for (const sp of this.sparks) {
      const t = 1 - sp.life / SPARK_LIFE;
      ctx.fillStyle = t < 0.5 ? '#ffffff' : COLORS.muzzle;
      const d = 6 + t * 12;
      for (let k = 0; k < 3; k++) {
        const a = sp.seed + k * 2.094;
        ctx.fillRect(snap(sp.x + Math.cos(a) * d) - PX / 2, snap(sp.y + Math.sin(a) * d) - PX / 2, PX, PX);
      }
    }
  }

  /** 화면 가장자리를 살짝 어둡게 (화면 공간, 크기가 바뀔 때만 그라디언트를 새로 만든다) */
  private drawVignette(ox: number, oy: number, vw: number, vh: number): void {
    const ctx = this.ctx;
    const key = `${ox}|${oy}|${vw}|${vh}`;
    if (!this.vignette || this.vignetteKey !== key) {
      const cx = ox + vw / 2;
      const cy = oy + vh / 2;
      const g = ctx.createRadialGradient(cx, cy, Math.min(vw, vh) * 0.45, cx, cy, Math.hypot(vw, vh) * 0.6);
      g.addColorStop(0, 'rgba(0, 0, 0, 0)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
      this.vignette = g;
      this.vignetteKey = key;
    }
    ctx.fillStyle = this.vignette;
    ctx.fillRect(ox, oy, vw, vh);
  }

  private drawPlayerFx(state: RunState): void {
    const ctx = this.ctx;
    const p = state.player;
    if (this.pickupGlow > 0) {
      ctx.strokeStyle = `rgba(63, 240, 210, ${this.pickupGlow * 3})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius + 6 + (0.2 - this.pickupGlow) * 40, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (this.levelPop > 0) {
      const t = 1 - this.levelPop;
      ctx.globalAlpha = Math.min(1, this.levelPop * 2);
      ctx.font = `bold 20px ${FX_FONT}`;
      ctx.textAlign = 'center';
      // 카툰: 굵은 검정 외곽선 + 아래 그림자
      const ly = p.y - 30 - t * 24;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#000';
      ctx.strokeText('LEVEL UP', p.x + 1, ly + 2);
      ctx.strokeText('LEVEL UP', p.x, ly);
      ctx.fillStyle = '#6cf08a';
      ctx.fillText('LEVEL UP', p.x, ly);
      ctx.globalAlpha = 1;
    }
  }

  private drawTexts(): void {
    const ctx = this.ctx;
    ctx.font = `bold 13px ${FX_FONT}`;
    ctx.textAlign = 'center';
    // 카툰: 피해 숫자에 굵은 검정 외곽선
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#000';
    for (const t of this.texts) {
      ctx.globalAlpha = Math.min(1, t.life * 3);
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = '#fff';
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }

  /** 화면 밖 보스 방향 표시 */
  private drawBossPointer(state: RunState, ox: number, oy: number, vw: number, vh: number): void {
    const boss = state.boss;
    if (!boss || !boss.alive) return;
    const dx = boss.x - state.player.x;
    const dy = boss.y - state.player.y;
    if (Math.abs(dx) < this.viewW / 2 && Math.abs(dy) < this.viewH / 2) return;
    const ctx = this.ctx;
    const a = Math.atan2(dy, dx);
    const cx = ox + vw / 2;
    const cy = oy + vh / 2;
    const k = Math.min((vw / 2 - 30) / Math.abs(Math.cos(a) || 1e-6), (vh / 2 - 30) / Math.abs(Math.sin(a) || 1e-6));
    const x = cx + Math.cos(a) * k;
    const y = cy + Math.sin(a) * k;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = COLORS.boss;
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-10, -12);
    ctx.lineTo(-10, 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
