// Canvas 2D 렌더러. 시뮬레이션 상태를 읽어 그리기만 하며 상태를 변경하지 않는다.
// 전투 이펙트(명중·처치·폭발·피해 숫자·보스 연출)는 fx/ 가 맡고, 파동 고리·치유·피격 표시만 여기서 관리한다.
// 런 중 애니메이션은 시뮬레이션 시간(state.time)으로 진행해 일시정지·레벨업 중에는 함께 멈춘다.
// 그림은 미리 구운 픽셀 스프라이트·승인된 이미지(sprites.ts)를 drawImage 로 그리고, 준비에 실패했거나
// 꺼져 있으면 같은 실루엣을 직접 그리는 도형 경로(shapes.ts)로 폴백한다. 표시 위치는 판정 좌표를 그대로 쓴다.
import { canvasRatio, frameLoad } from './frameLoad';
import { shakeScale } from './visualSettings';
import { COLORS } from '../content/content';
import {
  AGENT_SHEET,
  AGENT_SPRITE,
  ALIEN_SPRITES,
  BLAST_FX,
  GROUND,
  PIXEL,
  crowdFamilyForChapter,
  isCrowdKind,
  skinForEnemy,
  type AlienKind,
  type CrowdFamily,
} from '../content/visuals';
import type { Enemy, GameEvent, RunState } from '../simulation/state';
import { orbitBladePositions } from '../simulation/weapons';
import { agentMuzzle, drawAgent, drawAlien, drawDrone, drawGrenade, drawGroundTile, drawRocket, drawSample, drawTierRound, hash2 } from './shapes';
import type { WeaponTier } from '../squad/contract';
import { drawObjectiveOver, drawObjectiveUnder } from './objectiveView';
import { AlienView } from './aliens/alienView';
import { drawBreakerGround, drawDashLane } from './aliens/breakerView';
import { drawRivalAims, drawRivalGround, drawRivals } from './rivalView';
import { SpriteBank, setActiveSpriteBank, type Grid, type SpriteBuildOptions } from './sprites';
import { FirstSightTracker, sightKey, type FirstSight } from './firstSight';
import { drawGarrison } from './garrisonView';
import { drawSquadBodies, drawSquadGround, drawSquadOverlay, type SoldierDrawState } from './squadView';
import { updateSquadPoses } from './squadPoseDraw';
import { drawSquadFireFx, noteSquadFireEvents } from './squadFireFx';
import { drawLootDrops, type LootDropView } from './lootView';
import { TerrainGround } from './terrain/ground';
import { drawDoors, drawPlainWalls } from './interiorView';
import { drawEnemyStatusFx, drawFieldFxOver, drawFieldFxUnder } from './abilityFxView';
import { drawGearOver, drawGearUnder, drawScanMarks } from './gearView';
import { drawCrowdRoles } from './crowdRolesView';
import { drawBystanders } from './bystanderView';
import { CombatFx, drawHurtEdge } from './fx/combatFx';
import { ShiftFx } from './shift/shiftFx';
import { warmUpShader } from './shaderWarmup';
import { EnhancedView } from './enhanced/enhancedView';

const TILE = GROUND.tile;

/** 애니메이션 위상 (0~1). 개체마다 어긋나게 id 로 오프셋. */
/** 각도 → 미리 구운 방향 행 번호 */
function dirIndex(angle: number, dirs: number): number {
  const t = angle / (Math.PI * 2);
  return ((Math.round(t * dirs) % dirs) + dirs) % dirs;
}

/** 정예 변형 표시 금색 (03 2.8, 도형 폴백용) */
const ELITE_GOLD = '#ffd166';

/** 표시 ID: 원거리 개체는 잿빛 사수, 포획 대상은 지휘 개체 (첫 조우 기록·도형 폴백용) */
function lookOf(e: Enemy): AlienKind {
  return e.ranged ? 'spitter' : e.elite ? 'warden' : e.kind;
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

/** 화면 층의 좌표계 (CSS 픽셀). (cx, cy) = 분대 중심의 자리, scale = 월드 단위당 픽셀, halfW·halfH = 전장이 보이는 절반 크기 */
export interface ScreenView {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
  scale: number;
}

/** 화면 좌표로 그리는 표시 층: 야간 어둠·비네트보다 위에 그린다 (목표 화살표, guide/compass.ts) */
export type ScreenLayer = (ctx: CanvasRenderingContext2D, state: RunState, view: ScreenView) => void;

/** 상황 카드 그림 카메라 (presentation/sandbox/cardLook.ts) */
export interface RenderPreview {
  x: number;
  y: number;
  /** 평소 화면보다 몇 배 가까이 */
  zoom: number;
  /** 그림에서 뺄 적 (캠페인 작전 그림: 아직 만나지 못한 적은 모습을 드러내지 않는다) */
  hide?: (e: Enemy) => boolean;
}

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private rings: Ring[] = [];
  private heals: Heal[] = [];
  /** 지상 전투 이펙트 (fx/): 탄 궤적·명중·처치·폭발·피해 숫자·보스 연출 */
  private readonly fx = new CombatFx();
  /** 뱀서 전환: 조각·분대 레벨·전술 효과 (shift/). state.shift 가 없으면 그리지 않는다 */
  readonly shift = new ShiftFx(this.fx.kit, this.fx.callouts);
  /** 강화 병사: 기갑병 장비·감응 효과 (enhanced/). 몸은 squadView 가 그린다 */
  private readonly enhanced = new EnhancedView(this.fx.kit, this.fx.callouts);
  private vignette: CanvasGradient | null = null;
  private vignetteKey = '';
  private hurtFlash = 0;
  private shake = 0; // 화면 흔들림 남은 시간 (연출 전용, 판정과 무관)
  /** 군중 계통 직접 지정 (없으면 챕터 번호로) */
  private crowdOverride: CrowdFamily | null = null;
  /** 첫 조우 드러내기 (03 4.2) */
  private sights = new FirstSightTracker();
  /** 외계인 그림 (외형 고르기·쓰러짐 동작) */
  private aliens = new AlienView();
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

  private screenLayers: ScreenLayer[] = [];
  /** 상황 카드 그림 (테스트 모드, 결정 75): 카메라를 대상에 가까이 대고 표시(HP 띠·화면 표시·첫 조우 고리)를 뺀다. null 이면 평소 화면 */
  private preview: RenderPreview | null = null;
  /** 이번 프레임의 화면 가운데와 반폭 (화면 안 판정) */
  private viewCx = 0;
  private viewCy = 0;
  private viewHalfW = 640;
  private viewHalfH = 360;

  /** 다음에 준비할 그리기 방식 번호. 다 끝나면 -1 (shaderWarmup.ts) */
  private warmStep = 0;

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
      bytes: b.bytes() + this.aliens.sheets.bytes(),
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
    const fx = this.fx.counts();
    return {
      rings: this.rings.length + fx.rings,
      texts: fx.texts,
      bursts: fx.flashes + fx.particles,
      stains: fx.decals,
      sparks: fx.particles,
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

  /** 월드 좌표 층 등록: under = 작전 목표 바닥 표시 위, over = 모든 월드 표시 위 */
  addWorldLayer(where: 'under' | 'over', layer: WorldLayer): void {
    this.worldLayers[where].push(layer);
  }

  /** 화면 좌표 층 등록 */
  addScreenLayer(layer: ScreenLayer): void {
    this.screenLayers.push(layer);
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
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = canvasRatio(w, h, window.devicePixelRatio, frameLoad.level);
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.scale = Math.min(this.canvas.width / viewW, this.canvas.height / viewH);
  }

  reset(): void {
    this.aliens.reset();
    this.rings.length = 0;
    this.heals.length = 0;
    this.fx.reset();
    this.shift.reset();
    this.enhanced.reset();
    this.hurtFlash = 0;
    this.shake = 0;
    this.levelPop = 0;
    this.pickupGlow = 0;
  }

  handleEvents(events: readonly GameEvent[]): void {
    noteSquadFireEvents(events); // 예광탄·치명타 연출 (squadFireFx.ts)
    this.shift.handle(events);
    this.fx.handle(events); // 총구·명중·처치·폭발·피해 숫자 (fx/)
    this.enhanced.note(events); // 기갑병·감응 능력 (enhanced/)
    for (const ev of events) {
      switch (ev.type) {
        case 'pulse':
          if (!this.shift.on) this.rings.push({ x: ev.x, y: ev.y, radius: ev.radius, life: 0.35, maxLife: 0.35 }); // 뱀서 전환에서는 충격 수류탄의 폭압 고리가 대신한다 (shiftFx.ts)
          break;
        case 'enemyKilled':
          this.aliens.noteKill(ev.kind, ev.x, ev.y); // 쓰러지는 동작 (파편·얼룩은 fx/). 응답회는 무릎을 꿇고 연막 속으로 사라진다
          break;
        case 'mindStruck':
          if (ev.resisted) this.aliens.mind.noteResist(ev.target); // "저항!" (aliens/mindView.ts)
          break;
        case 'grenadeThrown':
          this.aliens.troopers.noteThrow(ev.x, ev.y, ev.tx, ev.ty); // 강습체가 던진 투척탄 (aliens/trooperView.ts)
          break;
        case 'hostHatched':
          this.aliens.noteHatch(ev.id, ev.x, ev.y);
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
        case 'explosion':
          this.shake = Math.max(this.shake, 0.14);
          break;
        case 'coverShot':
          this.shake = Math.max(this.shake, 0.025); // 수송기 기관포: 잔떨림만 (흔들림 설정을 따른다)
          break;
        case 'flashBurst':
          this.shake = Math.max(this.shake, 0.1);
          break;
        case 'squadHeal':
          if (this.heals.length < MAX_HEALS) {
            this.heals.push({ x: ev.x, y: ev.y, radius: ev.radius, life: HEAL_LIFE, seed: (ev.x * 0.21 + ev.y * 0.17) % 6.28 });
          }
          if (this.rings.length < MAX_RINGS) {
            this.rings.push({ x: ev.x, y: ev.y, radius: ev.radius, life: 0.4, maxLife: 0.4, rgb: BLAST_FX.heal });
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
    this.shake = Math.max(this.shake, this.fx.update(dt));
    this.shift.update(dt);
    this.rings = this.rings.filter((r) => r.life > 0);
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
    const pv = state ? this.preview : null;
    const camX = pv ? pv.x : state ? state.player.x : time * 20;
    const camY = pv ? pv.y : state ? state.player.y : time * 12;
    const zoom = pv ? pv.zoom : 1;
    // 그릴 월드 폭 (카드 그림은 가까이 대므로 좁다)
    const worldW = this.viewW / zoom;
    const worldH = this.viewH / zoom;
    this.viewCx = camX;
    this.viewCy = camY;
    this.viewHalfW = worldW / 2;
    this.viewHalfH = worldH / 2;

    // 논리 화면 영역(레터박스)으로 자르고 카메라 변환
    const vw = this.viewW * this.scale;
    const vh = this.viewH * this.scale;
    const ox = (cw - vw) / 2;
    const oy = (ch - vh) / 2;
    // 바탕은 레터박스에만 칠한다. 논리 화면 안은 땅이 모두 덮는다
    ctx.fillStyle = '#07090d';
    if (oy > 0) {
      ctx.fillRect(0, 0, cw, Math.ceil(oy) + 1);
      ctx.fillRect(0, Math.floor(ch - oy) - 1, cw, Math.ceil(oy) + 2);
    }
    if (ox > 0) {
      ctx.fillRect(0, 0, Math.ceil(ox) + 1, ch);
      ctx.fillRect(Math.floor(cw - ox) - 1, 0, Math.ceil(ox) + 2, ch);
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, vw, vh);
    ctx.clip();
    ctx.translate(ox + vw / 2, oy + vh / 2);
    ctx.scale(this.scale * zoom, this.scale * zoom);
    // 화면 흔들림은 카메라에만 적용한다 (게임 판정 좌표는 그대로)
    // 흔들림 위상도 런 중에는 시뮬레이션 시간 기준 (일시정지 중 화면이 떨리지 않도록)
    const sh = this.shake > 0 ? this.shake * 30 * shakeScale() : 0; // 화면 설정의 흔들림 배율 (visualSettings)
    const st = state ? state.time : time;
    ctx.translate(-camX + (sh ? Math.sin(st * 90) * sh : 0), -camY + (sh ? Math.cos(st * 77) * sh : 0));

    // objectiveView 등 다른 표시 모듈이 drawExtraSprite 로 같은 저장소를 쓰도록 알린다
    setActiveSpriteBank(this.spritesEnabled ? this.sprites : null);
    if (!this.set || !this.terrain.draw(ctx, state, camX, camY, worldW, worldH, st)) {
      this.drawGround(camX, camY); // 실패 시 예전 타일 바닥
      if (state) drawPlainWalls(ctx, state, worldW / 2 + 40, worldH / 2 + 40);
    }
    if (state) {
      // 런 중 애니메이션 시간: 시뮬레이션 시간 (정지 중 함께 멈춤)
      const at = state.time;
      this.fx.drawGround(ctx, state, this.crowdOverride ?? crowdFamilyForChapter(state.chapter.number), this.viewW, this.viewH);
      if (this.squad) updateSquadPoses(this.squad, state, at); // 사주경계 자세 (결정 30, 표현층 전용)
      if (this.squad) drawSquadGround(ctx, this.squad);
      if (this.lootDrops && this.lootDrops.length > 0) drawLootDrops(ctx, this.spritesEnabled ? this.sprites : null, this.lootDrops, at);
      drawObjectiveUnder(ctx, state, at); // 작전 목표 바닥 표시 (objectiveView.ts)
      for (const layer of this.worldLayers.under) layer(ctx, state, at);
      const inView = (x: number, y: number, m: number): boolean => this.inView(state, x, y, m);
      drawDoors(ctx, state, inView); // 실내 맵의 문 (interiorView.ts)
      drawFieldFxUnder(ctx, state, at, inView); // 화력 폭풍 불길 (abilityFxView.ts)
      drawGearUnder(ctx, state, at, inView); // 전개 장갑판, 번식 억제제 구름 (gearView.ts)
      this.enhanced.drawGround(ctx, state, at, inView); // 기뢰·버려진 슈트·방어 구역 테
      this.drawGems(state, at);
      this.shift.drawUnder(ctx, state, at, inView);
      this.drawTelegraph(state, at);
      drawBreakerGround(ctx, state, at, inView); // 돌파체의 돌진 예고와 노리는 대원 표시 (aliens/breakerView.ts)
      drawRivalGround(ctx, state, at, inView); // 신호기의 신호 고리와 꺼진 신호기
      drawBystanders(ctx, state, inView); // 전장의 일반인 (bystanderView.ts, 결정 85)
      this.drawEnemies(state, at);
      drawRivals(ctx, state, at, inView); // 응답회의 덧그림: 회복선, 방패가 막는 쪽, 체력, 연막 (rivalView.ts). 몸은 drawEnemies 가 그린다
      drawEnemyStatusFx(ctx, state, at, inView); // 감속·부식·표적 지정
      drawScanMarks(ctx, state, at, inView); // 위장 감지기에 걸린 적
      drawCrowdRoles(ctx, state, at, inView); // 무리장 띠·연결선, 굳은 무리 (03 3.6.4)
      this.drawRings();
      this.drawProjectiles(state);
      this.shift.drawTactics(ctx, state, at, inView); // 전술은 대원의 행동보다 먼저 그려 그 아래에 깔린다 (19 문서 10절)
      this.fx.drawMid(ctx, state); // 이펙트는 적 탄·조준 예고보다 아래
      this.shift.drawMid(ctx, state, at, inView);
      drawRivalAims(ctx, state);
      drawObjectiveOver(ctx, state, at); // 적 탄·조준 예고·엘리트 (objectiveView.ts)
      this.drawOrbit(state, at);
      if (!this.squad) this.drawPlayer(state, at); // 분대가 연결되면 분대 중심(앵커)의 단일 요원은 그리지 않는다 (작업 A 연결)
      drawGarrison(ctx, this.spritesEnabled ? this.sprites : null, state, at, inView); // 기지 방어전의 아군 방어조 (garrisonView.ts)
      this.fx.classes.drawBursts(ctx, state); // 새 행동의 번쩍임: 무리와 드론 위, 대원 몸 아래
      if (this.squad) drawSquadBodies(ctx, this.spritesEnabled ? this.sprites : null, this.squad, at);
      this.drawPlayerFx(state);
      drawFieldFxOver(ctx, state, this.squad, at, inView); // 연막·보호 장막·전투 가속
      drawGearOver(ctx, state, at, inView); // 개인 보호막, 수리 드론
      this.enhanced.drawOver(ctx, state, at, inView); // 화염·수리 안개·감응 파동·돔
      if (this.heals.length > 0) this.drawHeals();
      if (this.squad && !pv) drawSquadOverlay(ctx, this.squad, at); // 카드 그림에는 HP 띠·이름표를 넣지 않는다
      this.enhanced.drawLabels(ctx, state, at); // 감응 능력을 쓴 이유
      this.aliens.troopers.draw(ctx, state, at); // 강습체의 투척탄과 포효 (aliens/trooperView.ts)
      this.aliens.mind.draw(ctx, state, at); // 정신 교란된 대원 (aliens/mindView.ts)
      for (const layer of this.worldLayers.over) layer(ctx, state, at);
      if (!pv) this.shift.drawTop(ctx, state, at);
      // 이름표가 화면 위쪽 HUD 뒤로 들어가지 않게, HUD 의 아랫변을 월드 거리로 바꿔 알린다
      this.fx.callouts.topOffset = pv ? -Infinity : (this.hudBottom() * (cw / Math.max(1, window.innerWidth)) - ch / 2) / this.scale;
      this.fx.drawTop(ctx, state); // 피해 숫자, 보스 공격 예고는 맨 위
    }
    ctx.restore();

    this.drawVignette(ox, oy, vw, vh);
    if (state && !pv) {
      if (this.screenLayers.length > 0) {
        const k = cw / Math.max(1, window.innerWidth); // CSS 픽셀 → 캔버스 픽셀
        const view: ScreenView = { cx: cw / 2 / k, cy: ch / 2 / k, halfW: vw / 2 / k, halfH: vh / 2 / k, scale: this.scale / k };
        ctx.save();
        ctx.scale(k, k);
        for (const layer of this.screenLayers) layer(ctx, state, view);
        ctx.restore();
      }
      if (this.hurtFlash > 0) drawHurtEdge(ctx, ox, oy, vw, vh, this.hurtFlash);
    }
    // 켠 직후 몇 프레임: 처음 쓰면 끊기는 그리기 방식을 미리 준비한다 (전투 중에 멈추지 않게)
    if (this.warmStep >= 0) this.warmStep = warmUpShader(ctx, this.warmStep) ? this.warmStep + 1 : -1;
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

  private hudEdge = 0;
  private hudEdgeAge = 0;

  /** 화면 위쪽 HUD 가운데 묶음(시계, 목표 띠)의 아랫변 (CSS 픽셀). 배치를 읽는 일이라 서른 프레임에 한 번만 잰다 */
  private hudBottom(): number {
    if (this.hudEdgeAge-- > 0) return this.hudEdge;
    this.hudEdgeAge = 30;
    let edge = 0;
    for (const sel of ['.hud-top .timer', '.op-objective']) {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      if (r && r.height > 0) edge = Math.max(edge, r.bottom);
    }
    return (this.hudEdge = edge);
  }

  private inView(state: RunState, x: number, y: number, margin: number): boolean {
    // 평소에는 화면 가운데 = 분대 중심, 반폭 = 논리 화면 절반 (카드 그림만 다르다)
    const cx = this.preview ? this.viewCx : state.player.x;
    const cy = this.preview ? this.viewCy : state.player.y;
    const hw = this.preview ? this.viewHalfW : this.viewW / 2;
    const hh = this.preview ? this.viewHalfH : this.viewH / 2;
    return Math.abs(x - cx) < hw + margin && Math.abs(y - cy) < hh + margin;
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

  /** 상황 카드 그림용 카메라. 평소 화면에서는 부르지 않는다 (null 로 되돌린다) */
  setPreview(p: RenderPreview | null): void {
    this.preview = p;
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
    const hide = this.preview?.hide;
    const visible = (e: Enemy): boolean => this.inView(state, e.x, e.y, e.radius * 1.8 + (e.rival ? 28 : 16)) && !hide?.(e);
    const drawn = (e: Enemy): void => {
      if (e.rival || e.role === 'rival_beacon') return; // 첫 조우 안내는 외계인만 센다
      const look = lookOf(e);
      // 첫 조우는 몸 전체가 화면 안에 들어왔을 때만 센다
      if (this.inView(state, e.x, e.y, -e.radius - 8)) {
        this.sights.see(sightKey(look, isCrowdKind(look) ? skinForEnemy(family, e.id) : 'vanguard'), e.x, e.y, e.radius);
      }
      this.drawCommanderShield(e);
    };
    if (this.set) this.aliens.draw(ctx, state, time, family, visible, drawn); // 외계인 그림 (aliens/alienView.ts)
    else {
      for (const e of state.enemies) {
        if (!visible(e)) continue;
        this.drawEnemyFallback(e, p.x, p.y, time);
        drawn(e);
      }
    }
    this.sights.flush(time);
    if (!this.preview) this.sights.draw(ctx, time); // 첫 조우 흰 고리는 카드 그림에 넣지 않는다
    // 보스 HP 링
    const boss = state.boss;
    if (boss && boss.alive && !this.preview) {
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(boss.x, boss.y, boss.radius + 14, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * boss.hp) / boss.maxHp);
      ctx.stroke();
    }
  }

  /** 스프라이트를 쓸 수 없을 때의 도형 폴백 (계통 스킨 없이 선발대 외형) */
  private drawEnemyFallback(e: Enemy, px: number, py: number, time: number): void {
    let angle = Math.atan2(py - e.y, px - e.x);
    if (e.brain && e.brain.mode !== 'chase') angle = Math.atan2(e.brain.dirY, e.brain.dirX);
    else if (e.ranged && e.ranged.mode === 'aim') angle = Math.atan2(e.ranged.dirY, e.ranged.dirX);
    const look = lookOf(e);
    const alert = (look === 'spitter' && e.ranged?.mode === 'aim') || (look === 'boss' && e.brain?.mode === 'telegraph');
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(e.x, e.y);
    if (e.variant === 'elite') {
      ctx.strokeStyle = ELITE_GOLD;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 1.25, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.rotate(angle);
    drawAlien(ctx, look, e.radius, gait(time, ALIEN_SPRITES[look].cyclesPerSecond, e.id), e.hitFlash > 0 ? '#ffffff' : COLORS[look], alert);
    ctx.restore();
  }

  /** 추락지 지휘 개체(포획 대상 아님): 보호막이 남아 있으면 하늘색 고리. 포획 대상의 고리·막대는 objectiveView 가 그린다 */
  private drawCommanderShield(e: Enemy): void {
    const el = e.elite;
    if (!e.commander || !el || el.shieldMax <= 0 || el.shield <= 0) return;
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

  /** 보스 돌진 예고: 색상뿐 아니라 경로 띠, 화살표, "!" 표시로 구분한다. */
  private drawTelegraph(state: RunState, time: number): void {
    const boss = state.boss;
    if (!boss || !boss.alive || !boss.brain || boss.brain.mode !== 'telegraph') return;
    const ctx = this.ctx;
    const b = boss.brain;
    drawDashLane(ctx, boss.x, boss.y, b.dirX, b.dirY, state.balance.boss.dashDistance, boss.radius, b.timer / state.balance.boss.telegraphTime);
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
        if (pr.kind === 'grenade' && this.enhanced.lobs(pr.owner)) continue; // 기갑병의 어깨 유탄은 포물선으로 그린다 (enhanced/mechMoves.ts)
        if (this.fx.classes.draws(pr)) continue; // 유도탄·작은 로켓·총열 유탄은 병과 효과가 몸까지 그린다 (fx/classFx.ts)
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
    if (state.shift) {
      this.shift.drawDrones(ctx, state, blades, time); // 무장 드론: 쏘는 쪽을 보는 쿼드콥터 (shift/tacticFx.ts)
      return;
    }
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
    // 수거 범위 표시 (카드 그림에는 넣지 않는다)
    if (!this.preview) {
      ctx.strokeStyle = 'rgba(63, 240, 210, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, state.balance.player.magnetRadius || state.balance.player.pickupRadius, 0, Math.PI * 2);
      ctx.stroke();
    }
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
}
