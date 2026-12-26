// 움직이는 스킬 그림의 무대 (docs/design/18-identity-overhaul.md 7절). 이름과 수치는 [잠정]이다.
// 전투에서 쓰는 그림(대원·외계인·기갑 슈트·탄·감응 효과)으로 160×90 도트의 작은 전투 장면을 그린다.
// 이 파일은 DOM 을 쓰지 않는다. 장면은 Stage 만 부르므로 가짜 무대로 시험할 수 있다(tests/stage-scenes.test.ts).
//
// ─── 장면을 그리는 법 ───────────────────────────────────────────────
// 1. 장면은 SceneArt 하나다. scenes/<묶음>.ts 의 배열에 넣으면 findScene(id) 로 찾는다.
//      id    능력·모듈·명령의 ID 그대로 (assault_dash, mech_flamer, psi_dread, squad_battery, order_charge, training_retrain)
//      loop  되풀이 길이(초). 1.2~4
//      still 멈춘 그림의 시각(초). 무엇을 하는 스킬인지 가장 잘 보이는 순간(폭발이 가장 클 때, 탄이 날아갈 때)
//      draw  (s, t) 로 한 장을 그린다. t 는 0 이상 loop 미만이고, 같은 t 면 늘 같은 그림이어야 한다
// 2. 좌표는 도트다. 화면은 가로 160(STAGE_W), 세로 90(STAGE_H). 인물은 (가운데 x, 발밑 y)로 놓는다.
//    대원은 왼쪽(x 20~60)에서 오른쪽을 보고, 적은 오른쪽(x 100~150)에서 온다. 발밑 y 는 48~80.
//    대원 키는 약 22, 총은 앞으로 14~19 나온다(총 앞에 24 를 비운다). 폭발 반경은 28~40, 회복 십자는 3 이상.
// 3. 바닥은 무대가 먼저 깐다(floor). 기지 안 장면이면 draw 첫 줄에서 hall(s) 을 불러 덮는다.
// 4. 뒤에 선 것(y 가 작은 것)부터 그린다. 섞여 있으면 inOrder 에 [발밑 y, 그리기] 를 넘긴다.
//    바닥 효과(고리·불·그림자) → 인물 → 탄·폭발·머리 위 표시 순서다.
// 5. 시각은 ease(t, 시작, 끝) 으로 0~1 진행으로 바꿔 쓴다. 흔들림은 hash(번호) 로 만든다.
//    Math.random, Date.now, performance.now, 그라데이션, filter, shadowBlur 는 쓰지 않는다(시험이 막는다).
// 6. 색의 뜻(18 문서 0절 9): 노랑 = 목표, 빨강 = 위험, 분대 스킬 = 파랑 + 흰색, 지휘 명령 = 흰 겹갈매기,
//    기갑 = 주황 불꽃과 강철색, 감응 = 보라. 색은 INK 에서 고른다.
// 7. 다 그리면 `node scripts/stage-sheet.mjs --only <묶음> --out <폴더> --port <포트>` 로 네 순간을 찍어 눈으로 본다.
//
// 예: 로켓 한 발 (2.4초 되풀이, 0.3초에 쏘고 0.75초에 터진다)
//   {
//     id: 'heavy_rocket_launcher', loop: 2.4, still: 0.95,
//     draw(s, t) {
//       const hit = 0.75;
//       for (const [i, [x, y]] of SPOTS.entries()) foe(s, x, y, t, { i, hitAt: hit + i * 0.03, push: [8, 0] });
//       s.soldier('heavy', 26, 64, t, { act: within(t, 0.3, 0.65) ? { kind: 'rocket', k: ease(t, 0.3, 0.65) } : null });
//       const k = ease(t, 0.3, hit);
//       if (k > 0 && k < 1) s.shot('rocket', lerp(40, 122, k), lerp(52, 56, k), 0.05, t);
//       blastAt(s, 122, 56, 30, ease(t, hit, hit + 0.8));
//     },
//   }
// ────────────────────────────────────────────────────────────────
import type { WeaponKind } from '../../content/visuals';
import type { ClassId, WeaponTier } from '../../squad/contract';
import type { LookId } from '../aliens/bake';
import { MECH_GROUND, mechPoint, type MechLook, type MechPoseName, type MechStage } from '../enhanced/mechBody';
import { gearOf } from '../enhanced/sources';
import { box, cross, line, ring, type Pen } from '../shift/scenePen';
import type { OfficerGrade } from '../soldier/officerLook';
import type { SoldierDrawState } from '../squadView';

export { box, line } from '../shift/scenePen';

/** 장면 크기 (도트). 화면에는 2배(320×180)나 1배로 보인다 */
export const STAGE_W = 160;
export const STAGE_H = 90;

// ─── 무대가 그려 주는 것 ───────────────────────────────────────────

export interface SoldierOpt
  extends Partial<Pick<SoldierDrawState, 'tier' | 'armor' | 'gun' | 'moving' | 'firing' | 'act' | 'life' | 'reload' | 'magazine' | 'ammo' | 'spin' | 'faceX' | 'faceY' | 'aimX' | 'aimY' | 'hitFlash' | 'invulnerable' | 'healing' | 'gene'>> {
  /** 보는 쪽: 1 오른쪽(기본), -1 왼쪽. 더 세밀하게는 faceX·faceY·aimX·aimY */
  face?: 1 | -1;
  /** 장교 차림 (1 소위 ~ 4 소령). 모자·견장·겉옷이 붙는다 */
  officer?: OfficerGrade;
  /** 분대장: 머리 위에 금색 갈매기표 */
  leader?: boolean;
  /** 업고 있는 대원의 병과 (업은 채 걷는다) */
  carry?: ClassId;
  /** 같은 병과가 둘 이상일 때 구별하는 번호. 번호마다 얼굴색이 다르다 */
  n?: number;
}

/** move = 걷기(k 는 걸음 진행, 되풀이), wind = 공격 준비, strike = 공격, hurt = 맞음, die = 쓰러짐(k 0→1) */
export type AlienAct = 'move' | 'wind' | 'strike' | 'hurt' | 'die';
export interface AlienOpt {
  act?: AlienAct;
  /** 동작 진행 0~1 */
  k?: number;
  /** 보는 쪽: 0 오른쪽, 2 아래, 4 왼쪽(기본), 6 위 */
  dir?: number;
  /** 맞아서 하얗게 번쩍인다 */
  flash?: boolean;
  /** 정예: 금색 테 */
  elite?: boolean;
  /** 얼어붙은 회색 */
  frozen?: boolean;
  /** 겉모습 단계 (보스 피해 단계 등) */
  stage?: number;
}

export interface MechOpt {
  /** idle, walk(i 0~5), fire(i 0~1), hurt, punch(i 0 준비·1 내지름), flame, launch, slam(i 0 치켜듦·1 내리침), down, raise(i 0~1) */
  pose?: MechPoseName;
  i?: number;
  /** 보는 쪽: 0 오른쪽(기본), 2 아래, 4 왼쪽, 6 위 */
  dir?: number;
  flash?: boolean;
  /** 기관포를 쏘는 중: 굵은 총구 불꽃 */
  firing?: boolean;
}

export type ShotArt = 'grenade' | 'rocket' | 'drone' | 'plasma' | WeaponTier;
export type PsiKind = 'psi_rupture' | 'psi_courage' | 'psi_dread' | 'psi_dominate' | 'psi_ward' | 'psi_rift';

export interface Stage extends Pen {
  globalAlpha: number;
  /** 대원. t 는 장면 시각(걸음·숨·총구 불꽃이 따라 움직인다) */
  soldier(classId: ClassId, x: number, ground: number, t: number, o?: SoldierOpt): void;
  alien(look: LookId, x: number, ground: number, o?: AlienOpt): void;
  /** 기갑병. look 은 mechLook() 으로 만든다 */
  mech(look: MechLook, x: number, ground: number, t: number, o?: MechOpt): void;
  /** 날아가는 것 한 장: 탄(무기 단계), 로켓, 수류탄, 드론, 적의 플라스마 탄. angle 은 라디안(0 = 오른쪽) */
  shot(art: ShotArt, x: number, y: number, angle?: number, t?: number): void;
  /** 체크무늬 테 원판 (연기·불·섬광의 재료). globalAlpha 가 듣는다 */
  disc(color: string, x: number, y: number, r: number): void;
  /** 감응 능력의 전투 효과. k 0~1, (x, y) 는 쓰는 대원의 몸 가운데, (tx, ty) 는 대상, r 은 반경 */
  psi(kind: PsiKind, k: number, x: number, y: number, tx: number, ty: number, r: number): void;
  /**
   * 감응 표시: dominated = 지배된 적 머리 위의 파란 화살표(left 0~1 남은 시간), afraid = 겁먹은 적의 떨림, steady = 용기를 얻은 대원의 발밑 팔각.
   * radius 는 적의 크기(추적체 12, 큰 적 18~24)로, 표시가 머리 위에 오게 한다
   */
  mark(kind: 'dominated' | 'afraid' | 'steady', x: number, ground: number, t: number, left?: number, radius?: number): void;
  /** 감응 방어 구역. ground 는 인물보다 먼저, dome 은 인물 뒤에 부른다. strength 0~1 남은 내구 */
  ward(layer: 'ground' | 'dome', x: number, y: number, r: number, t: number, strength?: number): void;
  /** 화염 방사: (x, y) 에서 angle 쪽으로 range 만큼, 반각 half 라디안 */
  flame(x: number, y: number, angle: number, range: number, half: number, t: number): void;
  /** 기갑병의 기뢰 한 개. armed 면 파란 등이 깜박인다 */
  mine(x: number, y: number, t: number, armed?: boolean, n?: number): void;
  /** 수리 안개. ground = 범위 고리(인물보다 먼저), over = 김과 떠오르는 십자(인물 뒤에) */
  mist(layer: 'ground' | 'over', x: number, y: number, r: number, t: number): void;
  /** 불타는 바닥 (그을음, 불씨 고리, 불꽃 혀). 인물보다 먼저. left 는 남은 초(1 아래면 옅어진다) */
  fire(x: number, y: number, r: number, t: number, left?: number): void;
  /** 연막 구름. 인물 뒤에 */
  smoke(x: number, y: number, r: number, t: number, left?: number): void;
  /** 보호 장막: 대원을 감싼 하늘색 육각 거품 */
  shelter(x: number, ground: number, t: number): void;
}

/** 장면 한 장. loop·still·t 는 초 */
export interface SceneArt {
  id: string;
  loop: number;
  still: number;
  draw(s: Stage, t: number): void;
}

/** 장면 묶음 (scenes/<묶음>.ts) */
export const SCENE_GROUPS = ['assault', 'heavy', 'sniper', 'support', 'mech', 'psi', 'squad', 'command', 'training', 'mastery', 'gear'] as const;
export type SceneGroup = (typeof SCENE_GROUPS)[number];

/** 바닥을 깔고 장면의 한 순간을 그린다. 재생기·확인 도구·시험이 모두 이것을 부른다 */
export function paintScene(s: Stage, art: SceneArt, t: number): void {
  s.globalAlpha = 1;
  floor(s);
  art.draw(s, t);
  s.globalAlpha = 1;
}

// ─── 색 ───────────────────────────────────────────────────────────

export const INK = {
  white: '#ffffff',
  dark: '#07070c',
  /** 목표·주의 */
  target: '#ffd166',
  /** 위험 */
  risk: '#ff6668',
  /** 회복·안전 */
  safe: '#6cf08a',
  /** 아군·분대 스킬 */
  ally: '#5aa8ff',
  allyLight: '#bfe0ff',
  /** 감응 */
  psi: '#8f7bff',
  psiLight: '#e9e5ff',
  /** 불 */
  fireCore: '#ffe08a',
  fire: '#ff9a3c',
  fireDeep: '#d8432a',
  smoke: '#4a4a52',
  /** 기갑 강철 */
  steel: '#8d9aa6',
  /** 전기 */
  spark: '#7fc4ff',
  /** 얼음 */
  frost: '#bfe9ff',
  /** 한 번 막기(보호막) */
  shield: '#eef3ff',
} as const;

/** 무기 단계별 탄 색 [탄, 흰 심] */
const ROUND: Readonly<Record<WeaponTier, readonly [string, string]>> = {
  conventional: ['#ffd27a', '#fff6d8'],
  laser: ['#ff5a4a', '#ffe0da'],
  pulse: ['#7fd0ff', '#ffffff'],
};

// ─── 시각과 수 ───────────────────────────────────────────────────

export const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
/** t 가 a 에서 b 로 가는 동안 0→1. 밖에서는 0 이나 1 에 머문다 */
export const ease = (t: number, a: number, b: number): number => clamp01((t - a) / (b - a));
/** a 이상 b 미만인가 */
export const within = (t: number, a: number, b: number): boolean => t >= a && t < b;
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
/** 빠르게 나가 천천히 멈춘다 (밀려남·퍼짐) */
export const easeOut = (k: number): number => 1 - (1 - clamp01(k)) ** 2;
/** 천천히 나가 천천히 멈춘다 (걸음·옮김) */
export const smooth = (k: number): number => {
  const v = clamp01(k);
  return v * v * (3 - v * 2);
};
/** every 초마다 되풀이하는 진행 0~1 */
export const beat = (t: number, every: number, offset = 0): number => (((t - offset) / every) % 1 + 1) % 1;
/** 번호마다 정해진 난수 0~1 */
export const hash = (i: number): number => {
  const v = Math.sin(i * 57.3 + 4.1) * 1743.21;
  return v - Math.floor(v);
};
/** 던진 것의 자리: (x0, y0) 에서 (x1, y1) 로 높이 h 의 포물선. k 0~1 */
export function lob(x0: number, y0: number, x1: number, y1: number, k: number, h: number): [number, number] {
  return [lerp(x0, x1, k), lerp(y0, y1, k) - 4 * h * k * (1 - k)];
}
/** [발밑 y, 그리기] 를 뒤에 선 것부터 그린다 */
export function inOrder(items: readonly (readonly [number, () => void])[]): void {
  for (const [, draw] of [...items].sort((a, b) => a[0] - b[0])) draw();
}

// ─── 바닥 ─────────────────────────────────────────────────────────

/** 밤의 전장 바닥 (전투의 아스팔트 색). 무대가 장면보다 먼저 부른다 */
export function floor(s: Stage): void {
  s.globalAlpha = 1;
  box(s, '#1b1c25', 0, 0, STAGE_W, STAGE_H);
  // 갈라진 이음매와 자잘한 얼룩
  for (let i = 0; i < 46; i++) box(s, i % 5 ? '#23242f' : '#15151c', Math.floor(hash(i) * STAGE_W), Math.floor(hash(i + 70) * STAGE_H), 1 + (i % 3 === 0 ? 1 : 0), 1);
  for (const [x, y, w] of [[8, 22, 26], [92, 14, 18], [58, 84, 34], [126, 71, 22]] as const) box(s, '#20212b', x, y, w, 1);
  for (const [x, y] of [[40, 34], [112, 40], [18, 70], [146, 26]] as const) {
    box(s, '#15151c', x, y, 4, 2);
    box(s, '#15151c', x + 1, y - 1, 2, 4);
  }
}

/** 기지 안 바닥과 벽 (훈련 장면). draw 첫 줄에서 부른다. 벽은 y 34 까지, 인물은 발밑 y 52~80 에 세운다 */
export function hall(s: Stage): void {
  s.globalAlpha = 1;
  box(s, '#16222b', 0, 0, STAGE_W, 34);
  for (let x = 0; x < STAGE_W; x += 32) {
    box(s, '#1b2933', x, 4, 31, 30);
    box(s, '#263845', x, 4, 31, 1);
    box(s, '#35495a', x + 3, 8, 1, 1);
    box(s, '#35495a', x + 27, 8, 1, 1);
  }
  box(s, '#0d151b', 0, 0, STAGE_W, 3);
  box(s, '#0a1015', 0, 34, STAGE_W, 1);
  for (let y = 35; y < STAGE_H; y++) box(s, y < 42 ? '#141d24' : y < 62 ? '#19242c' : '#1e2a33', 0, y, STAGE_W, 1);
  for (let x = 6; x < STAGE_W; x += 16) box(s, '#8a6b2c', x, 86, 9, 1);
}

// ─── 인물 ─────────────────────────────────────────────────────────

/** 총구 앞 길이 (도트) */
const GUN_REACH: Readonly<Record<WeaponKind, number>> = { rifle: 15, shotgun: 14, mg: 17, sniper: 19 };

/** 옆을 보고 선 대원의 총구 자리. kind 는 든 총의 계열 (돌격 shotgun, 중화기 mg, 저격 sniper, 의무·신병 rifle) */
export function gunTip(x: number, ground: number, kind: WeaponKind = 'rifle', face: 1 | -1 = 1): [number, number] {
  return [x + face * GUN_REACH[kind], ground - 7];
}
/** 대원의 몸 가운데 (감응 효과의 시작점, 보호막의 중심) */
export function chest(x: number, ground: number): [number, number] {
  return [x, ground - 10];
}

/** 기갑 슈트의 겉모습. modules 에 고른 모듈 ID 를 넣으면 그 장비가 달린다 */
export function mechLook(o: { stage?: MechStage; classId?: ClassId; tier?: WeaponTier; modules?: readonly string[]; officer?: OfficerGrade } = {}): MechLook {
  return { stage: o.stage ?? 2, classId: o.classId ?? 'heavy', tier: o.tier ?? 'conventional', gear: gearOf(o.modules ?? []), officer: o.officer };
}
/** 슈트의 한 자리: muzzle 기관포 총구, hand 왼손(주먹·방사구), shoulder 어깨 발사관. dir 은 MechOpt.dir 과 같다 */
export function mechSpot(x: number, ground: number, which: 'muzzle' | 'hand' | 'shoulder', dir = 0): [number, number] {
  const [dx, dy] = mechPoint(which, dir);
  return [Math.round(x + dx), Math.round(ground - MECH_GROUND + dy)];
}
/** 걷는 슈트의 자세 (MechOpt 에 펼쳐 넣는다) */
export const mechWalk = (t: number): { pose: 'walk'; i: number } => ({ pose: 'walk', i: Math.floor(t * 7) % 6 });

export interface FoeOpt extends Pick<AlienOpt, 'dir' | 'elite' | 'frozen' | 'stage'> {
  /** 외형. 기본은 무리의 추적체(chaser). 빠른 runner, 큰 brute, 정예 trooper·breaker·warden, 원거리 spitter */
  look?: LookId;
  /** 걸음과 흔들림을 엇갈리게 하는 번호 */
  i?: number;
  /** 다가오는 빠르기 (도트/초, 왼쪽으로). 기본 6 */
  speed?: number;
  /** 맞는 시각(초). 없으면 계속 걸어온다 */
  hitAt?: number;
  /** 맞으면 쓰러져 사라지는가. 기본 true. false 면 움찔하고 버틴다 */
  kill?: boolean;
  /** 맞을 때 밀려나는 거리 [x, y] */
  push?: readonly [number, number];
  /** 맞은 뒤 멈춰 있는 시간(초). kill 이 false 일 때만 */
  stun?: number;
}

/**
 * 걸어오다가 맞고 쓰러지는 적 하나. (x, ground) 는 t = 0 의 자리다.
 * 지금 자리와 살아 있는지를 돌려주므로 머리 위 표시(stunStars, targetMark)를 그 자리에 붙일 수 있다.
 */
export function foe(s: Stage, x: number, ground: number, t: number, o: FoeOpt = {}): { x: number; ground: number; alive: boolean } {
  const look = o.look ?? 'chaser';
  const i = o.i ?? 0;
  const speed = o.speed ?? 6;
  const base = { dir: o.dir, elite: o.elite, frozen: o.frozen, stage: o.stage };
  const step = t * (1.6 + hash(i + 11) * 0.6) + hash(i) * 3;
  if (o.hitAt === undefined || t < o.hitAt) {
    const at = { x: x - speed * t, ground, alive: true };
    s.alien(look, at.x, at.ground, { ...base, act: 'move', k: step });
    return at;
  }
  const since = t - o.hitAt;
  const shove = easeOut(since / 0.3);
  const at = { x: x - speed * o.hitAt + (o.push?.[0] ?? 0) * shove, ground: ground + (o.push?.[1] ?? 0) * shove, alive: true };
  if (o.kill ?? true) {
    at.alive = since < 0.45;
    if (at.alive) s.alien(look, at.x, at.ground, { ...base, act: 'die', k: since / 0.45, flash: since < 0.08 });
    return at;
  }
  const held = Math.max(0.25, o.stun ?? 0);
  if (since < held) s.alien(look, at.x, at.ground, { ...base, act: since < 0.25 ? 'hurt' : 'move', k: 0, flash: since < 0.08 });
  else {
    at.x -= speed * (since - held);
    s.alien(look, at.x, at.ground, { ...base, act: 'move', k: step });
  }
  return at;
}

// ─── 사격 ─────────────────────────────────────────────────────────

/** 날아가는 탄 한 줄: (x0, y0) 총구에서 (x1, y1) 표적까지 k 0→1. len 은 꼬리 길이 */
export function tracer(s: Stage, x0: number, y0: number, x1: number, y1: number, k: number, tier: WeaponTier = 'conventional', len = 7, thick = false): void {
  if (k <= 0 || k >= 1) return;
  const d = Math.hypot(x1 - x0, y1 - y0) || 1;
  const tail = Math.max(0, k - len / d);
  const [round, core] = ROUND[tier];
  line(s, round, lerp(x0, x1, tail), lerp(y0, y1, tail), lerp(x0, x1, k), lerp(y0, y1, k), thick ? 2 : 1);
  const head = Math.max(tail, k - (thick ? 4 : 2) / d);
  line(s, core, lerp(x0, x1, head), lerp(y0, y1, head), lerp(x0, x1, k), lerp(y0, y1, k), thick ? 2 : 1);
}

export interface StreamOpt {
  /** 쏘기 시작하고 끝나는 시각(초) */
  from: number;
  to: number;
  /** 발사 간격(초). 기본 0.1 */
  every?: number;
  /** 탄의 빠르기 (도트/초). 기본 300 */
  speed?: number;
  /** 표적에서 위아래로 흩어지는 폭 (도트) */
  spread?: number;
  tier?: WeaponTier;
  /** 굵은 예광탄 (기관총·기관포) */
  thick?: boolean;
  /** 흩어짐을 바꾸는 번호 */
  seed?: number;
}

/** 연사: from~to 동안 every 초마다 한 발씩 나가는 탄 줄기. 쏘는 대원에게는 firing: firingAt(t, from, to, every) 를 넘긴다 */
export function stream(s: Stage, x0: number, y0: number, x1: number, y1: number, t: number, o: StreamOpt): void {
  const every = o.every ?? 0.1;
  const flight = Math.hypot(x1 - x0, y1 - y0) / (o.speed ?? 300);
  for (let i = 0; o.from + i * every < o.to; i++) {
    const k = (t - o.from - i * every) / flight;
    if (k <= 0 || k >= 1) continue;
    const off = (hash(i + (o.seed ?? 0) * 17) - 0.5) * (o.spread ?? 0);
    tracer(s, x0, y0, x1, y1 + off, k, o.tier, o.thick ? 9 : 7, o.thick);
  }
}

/** 연사 중 총구 불꽃이 켜지는 순간인가 (간격의 앞 절반) */
export function firingAt(t: number, from: number, to: number, every = 0.1): boolean {
  return within(t, from, to) && beat(t, every, from) < 0.5;
}

/**
 * 산탄 한 방: 총구 앞에 번쩍이는 부채꼴 불빛과 흩어져 날아가는 알 n 개.
 * k 0→1, spread 는 부채 전체 각(라디안), range 는 날아가는 거리, thick 은 굵은 알(대구경)
 */
export function pellets(s: Stage, x: number, y: number, angle: number, k: number, o: { n?: number; spread?: number; range?: number; tier?: WeaponTier; thick?: boolean } = {}): void {
  if (k <= 0 || k >= 1) return;
  const n = o.n ?? 7;
  const spread = o.spread ?? 0.6;
  const range = o.range ?? 46;
  const [round, core] = ROUND[o.tier ?? 'conventional'];
  if (k < 0.4) {
    // 총구 앞의 부채꼴 불빛: 안쪽은 흰빛, 바깥은 성긴 주황
    const reach = range * 0.42;
    for (let d = 1; d <= reach; d++) {
      const half = Math.max(1, Math.round(Math.tan(spread / 2) * d * 1.15));
      for (let j = -half; j <= half; j++) {
        const far = d / reach;
        if (far > 0.45 && (d + j) % 2 !== 0) continue;
        if (far > 0.8 && hash(d * 7 + j) < k * 2) continue;
        box(s, far < 0.3 ? INK.white : far < 0.6 ? core : INK.fire, x + Math.cos(angle) * d - Math.sin(angle) * j, y + Math.sin(angle) * d + Math.cos(angle) * j, 1, 1);
      }
    }
  }
  s.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
  for (let i = 0; i < n; i++) {
    const a = angle + (n > 1 ? i / (n - 1) - 0.5 : 0) * spread;
    const d = range * (0.3 + 0.7 * k) * (0.82 + hash(i + 3) * 0.3);
    const [px, py] = [x + Math.cos(a) * d, y + Math.sin(a) * d];
    line(s, round, px - Math.cos(a) * 5, py - Math.sin(a) * 5, px, py, o.thick ? 2 : 1);
    box(s, core, px - (o.thick ? 1 : 0), py - (o.thick ? 1 : 0), o.thick ? 3 : 2, o.thick ? 3 : 1);
  }
  s.globalAlpha = 1;
}

/** 저격선: 총구에서 표적까지 한 번에 그어지는 줄. k 0→1 동안 굵고 밝다가 가늘게 사라진다 */
export function beam(s: Stage, x0: number, y0: number, x1: number, y1: number, k: number, tier: WeaponTier = 'conventional'): void {
  if (k <= 0 || k >= 1) return;
  const [round, core] = ROUND[tier];
  if (k < 0.25) {
    line(s, round, x0, y0 - 1, x1, y1 - 1, 1);
    line(s, round, x0, y0 + 1, x1, y1 + 1, 1);
    line(s, core, x0, y0, x1, y1, 1);
    return;
  }
  s.globalAlpha = 1 - (k - 0.25) / 0.75;
  line(s, round, x0, y0, x1, y1, 1);
  s.globalAlpha = 1;
}

/** 맞은 자리에서 튀는 불티 n 개. k 0→1 */
export function sparks(s: Stage, x: number, y: number, k: number, color: string = INK.fire, n = 7, r = 9): void {
  if (k <= 0 || k >= 1) return;
  for (let i = 0; i < n; i++) {
    if (hash(i + 60) < k * 0.8) continue;
    const a = hash(i + 40) * Math.PI * 2;
    const d = r * (0.25 + Math.sqrt(k) * (0.6 + hash(i + 50) * 0.5));
    box(s, i % 3 ? color : INK.white, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, 1 + (i & 1), 1);
  }
}

// ─── 폭발·불·연기 ─────────────────────────────────────────────────

const FIREBALL = [[INK.fireDeep, 0.62, 0.95], [INK.fire, 0.44, 1], [INK.fireCore, 0.26, 1]] as const;

/** 폭발: k 0→1 로 흰 섬광 → 세 겹 불덩이 → 연기와 불티. r 은 반경(28~40 이 알맞다) */
export function blastAt(s: Stage, x: number, y: number, r: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  if (k < 0.12) s.disc(INK.white, x, y, r * (0.5 + k * 3));
  else {
    const q = (k - 0.12) / 0.55;
    if (q < 1) {
      for (const [color, size, alpha] of FIREBALL) {
        s.globalAlpha = alpha * (1 - q * q);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + hash(i);
          const d = r * (0.25 + q * 0.5) * (0.6 + hash(i + 9) * 0.6);
          s.disc(color, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, Math.max(1, Math.round(r * size * (1 - q * 0.55))));
        }
      }
    }
  }
  if (k > 0.3) {
    s.globalAlpha = 0.5 * (1 - (k - 0.3) / 0.7);
    for (let i = 0; i < 5; i++) s.disc(INK.smoke, x + (hash(i + 20) - 0.5) * r * 1.4, y - k * r * 0.7 + (hash(i + 30) - 0.5) * r, Math.round(r * 0.35));
  }
  s.globalAlpha = 1;
  sparks(s, x, y, k, INK.fire, 12, r * 1.3);
}

/** 폭발이 지나간 그을음 (바닥. 인물보다 먼저) */
export function scorch(s: Stage, x: number, y: number, r: number, alpha = 0.45): void {
  s.globalAlpha = alpha;
  s.disc('#0f0f14', x, y, r);
  s.globalAlpha = 1;
}

/** 피어올라 옅어지는 연기 한 덩이. k 0→1 */
export function puff(s: Stage, x: number, y: number, r: number, k: number, color: string = INK.smoke): void {
  if (k <= 0 || k >= 1) return;
  s.globalAlpha = 0.6 * (1 - k);
  s.disc(color, x, y - k * r * 1.2, r * (0.6 + k * 0.5));
  s.globalAlpha = 1;
}

/**
 * 하늘에서 떨어지는 포탄: 바닥의 그림자가 커지고 포탄이 왼쪽 위에서 내리꽂힌다. k 0→1, 1 에서 땅에 닿는다.
 * 닿은 뒤의 폭발은 blastAt 으로 잇는다
 */
export function shellDrop(s: Stage, x: number, y: number, k: number, r = 6): void {
  if (k <= 0 || k >= 1) return;
  s.globalAlpha = 0.25 + 0.3 * k;
  s.disc('#07070c', x, y, Math.max(2, r * (0.4 + 0.6 * k)));
  s.globalAlpha = 1;
  const [sx, sy] = [x - (1 - k) * 26, y - (1 - k) * 84];
  line(s, INK.fire, sx - 5, sy - 15, sx - 1, sy - 4, 1);
  line(s, INK.fireCore, sx - 3, sy - 9, sx - 1, sy - 4, 1);
  box(s, INK.dark, sx - 2, sy - 5, 4, 6);
  box(s, '#c9ced6', sx - 1, sy - 4, 2, 4);
  box(s, INK.white, sx - 1, sy - 4, 1, 2);
}

// ─── 고리·번개·금 ─────────────────────────────────────────────────

/** 둥근 점선 고리 (범위 표시). gap 이 클수록 성기다 */
export function ringAt(s: Stage, color: string, x: number, y: number, r: number, dot = 1, gap = 2): void {
  ring(s, color, x, y, r, r, dot, gap);
}

/** 퍼지는 충격 고리: k 0→1 로 반경 r 까지 커지며 옅어진다. 처음에는 굵다 */
export function shockRing(s: Stage, color: string, x: number, y: number, r: number, k: number): void {
  if (k <= 0 || k >= 1) return;
  const now = Math.max(2, r * easeOut(k));
  s.globalAlpha = 1 - k * k;
  ring(s, color, x, y, now, now, k < 0.45 ? 2 : 1, 1);
  if (k < 0.6) ring(s, INK.white, x, y, now * 0.82, now * 0.82, 1, 2);
  s.globalAlpha = 1;
}

/** 번개 한 줄기: 꺾이며 이어지는 푸른 줄과 흰 심. seed 를 프레임마다 바꾸면(Math.floor(t * 12)) 떨린다 */
export function bolt(s: Stage, x0: number, y0: number, x1: number, y1: number, seed = 0, color: string = INK.spark): void {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(2, Math.round(d / 7));
  const [nx, ny] = [-(y1 - y0) / (d || 1), (x1 - x0) / (d || 1)];
  let [px, py] = [x0, y0];
  for (let i = 1; i <= n; i++) {
    const off = i === n ? 0 : (hash(seed * 13 + i * 7) - 0.5) * 8;
    const [qx, qy] = [lerp(x0, x1, i / n) + nx * off, lerp(y0, y1, i / n) + ny * off];
    line(s, color, px, py, qx, qy, 2);
    line(s, INK.white, px, py, qx, qy, 1);
    [px, py] = [qx, qy];
  }
}

/** 땅에 간 금: (x, y) 에서 여러 갈래로 r 만큼 뻗는다. k 0→1 로 자란다 */
export function crack(s: Stage, x: number, y: number, r: number, k = 1, seed = 0): void {
  if (k <= 0) return;
  for (let i = 0; i < 6; i++) {
    let a = (i / 6) * Math.PI * 2 + hash(seed + i) * 0.7;
    let [px, py] = [x, y];
    for (let j = 0; j < 4; j++) {
      if (j / 4 >= k) break;
      a += (hash(seed + i * 7 + j) - 0.5) * 1.1;
      const [qx, qy] = [px + (Math.cos(a) * r) / 4, py + (Math.sin(a) * r * 0.6) / 4];
      line(s, '#3a3b48', px, py + 1, qx, qy + 1, 1);
      line(s, INK.dark, px, py, qx, qy, 1);
      [px, py] = [qx, qy];
    }
  }
}

/** 얼어붙은 바닥: 옅은 얼음 원판, 결정 고리, 반짝임. k 0→1 로 퍼진다 (1 이면 다 퍼진 모습) */
export function frost(s: Stage, x: number, y: number, r: number, k = 1): void {
  if (k <= 0) return;
  const now = r * easeOut(k);
  s.globalAlpha = 0.16;
  s.disc(INK.frost, x, y, now);
  s.globalAlpha = 1;
  ring(s, INK.frost, x, y, now, now, 1, 3);
  for (let i = 0; i < 9; i++) {
    const a = hash(i + 80) * Math.PI * 2;
    const d = now * (0.25 + hash(i + 90) * 0.7);
    const [px, py] = [Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d)];
    box(s, INK.frost, px - 1, py, 3, 1);
    box(s, INK.white, px, py - 1, 1, 3);
  }
}

/** 이어 주는 실: 점선이 (x0, y0) 에서 (x1, y1) 쪽으로 흐른다 (정신 연결, 표적 지시) */
export function link(s: Stage, color: string, x0: number, y0: number, x1: number, y1: number, t: number): void {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  const shift = Math.floor(t * 12);
  for (let i = 0; i <= n; i++) if ((((i - shift) % 4) + 4) % 4 < 2) box(s, color, lerp(x0, x1, i / n), lerp(y0, y1, i / n), 1, 1);
  const bead = beat(t, 0.6);
  box(s, INK.white, lerp(x0, x1, bead) - 1, lerp(y0, y1, bead) - 1, 2, 2);
}

// ─── 표시 ─────────────────────────────────────────────────────────

/** 표적 표시: 네 귀의 꺾쇠가 조였다 풀린다. 기본은 목표의 노랑 */
export function targetMark(s: Stage, x: number, y: number, r: number, t: number, color: string = INK.target): void {
  const d = Math.round(r + (beat(t, 0.5) < 0.5 ? 0 : 1));
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const [cx, cy] = [Math.round(x) + sx * d, Math.round(y) + sy * d];
    box(s, INK.dark, sx < 0 ? cx - 1 : cx - 4, cy - 1, 6, 3);
    box(s, INK.dark, cx - 1, sy < 0 ? cy - 1 : cy - 4, 3, 6);
    box(s, color, sx < 0 ? cx : cx - 3, cy, 4, 1);
    box(s, color, cx, sy < 0 ? cy : cy - 3, 1, 4);
  }
}

/** 회복 십자: 떠오르며 옅어진다. k 0→1, size 는 3 이상 */
export function healCross(s: Stage, x: number, y: number, k: number, size = 3): void {
  if (k <= 0 || k >= 1) return;
  s.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1;
  cross(s, Math.round(x), Math.round(y - k * 10), size);
  s.globalAlpha = 1;
}

/** 방패 그림 하나 (칸 옆의 보호막 표시와 같은 모양). 왼쪽 위가 (x, y) */
function shieldIcon(s: Stage, x: number, y: number, fill: string): void {
  box(s, '#000000', x - 1, y - 1, 5, 5);
  box(s, '#000000', x, y + 4, 3, 1);
  box(s, '#8fa6d8', x, y, 3, 3);
  box(s, '#8fa6d8', x + 1, y + 3, 1, 1);
  box(s, fill, x, y, 2, 2);
  box(s, fill, x + 1, y + 2, 1, 1);
}

/**
 * 발밑의 체력 칸 (전투와 같은 모양): 초록 칸 n 개 / 모두 max 개, 한 칸 남으면 빨강. shield 는 오른쪽의 방패 수.
 * lost 0→1 을 넘기면 방금 닳은 칸이 하얗게 떨어진다
 */
export function cellsBar(s: Stage, x: number, ground: number, n: number, max: number, o: { shield?: number; lost?: number } = {}): void {
  const w = max <= 3 ? 3 : max <= 5 ? 2 : 1;
  const total = max * w + (max - 1);
  const x0 = Math.round(x - total / 2);
  const y = Math.round(ground) + 2;
  const last = n === 1 && max > 1;
  box(s, last ? '#ff465a' : '#000000', x0 - 1, y - 1, total + 2, 5);
  for (let i = 0; i < max; i++) box(s, i >= n ? '#3a1a20' : last ? '#ff465a' : INK.safe, x0 + i * (w + 1), y, w, 3);
  for (let i = 0; i < max - 1; i++) box(s, '#000000', x0 + i * (w + 1) + w, y, 1, 3);
  for (let i = 0; i < (o.shield ?? 0); i++) shieldIcon(s, x0 + total + 3 + i * 6, y - 1, INK.shield);
  const k = o.lost ?? 0;
  if (k > 0 && k < 1 && n < max) {
    s.globalAlpha = 1 - k;
    box(s, k < 0.35 ? INK.white : '#ff465a', x0 + n * (w + 1), y + Math.round(k * k * 11), w, 3);
    s.globalAlpha = 1;
  }
}

/**
 * 한 번 막기의 고리 (발밑, 전투와 같은 연출). gain = 보호막이 생김(흰 고리가 조여든다),
 * block = 막아 냄(흰 고리가 퍼진다), lost = 칸이 닳음(빨간 고리가 퍼진다). k 0→1
 */
export function guardRing(s: Stage, x: number, ground: number, k: number, kind: 'gain' | 'block' | 'lost'): void {
  if (k <= 0 || k >= 1) return;
  const r = kind === 'gain' ? 10 + (1 - k) * 8 : 11 + k * 17;
  s.globalAlpha = 1 - k;
  ring(s, kind === 'lost' ? '#ff465a' : INK.shield, x, ground - 10, r, r, 2, 1);
  s.globalAlpha = 1;
}

/** 막아 내는 순간 몸 앞에 번쩍이는 육각 방패 (기갑의 막아서기, 반격). k 0→1 */
export function hexFlash(s: Stage, x: number, y: number, r: number, k: number, color: string = INK.shield): void {
  if (k <= 0 || k >= 1) return;
  s.globalAlpha = 1 - k;
  for (let i = 0; i < 6; i++) {
    const [a0, a1] = [(i / 6) * Math.PI * 2, ((i + 1) / 6) * Math.PI * 2];
    line(s, k < 0.3 ? INK.white : color, x + Math.cos(a0) * r, y + Math.sin(a0) * r, x + Math.cos(a1) * r, y + Math.sin(a1) * r, k < 0.3 ? 2 : 1);
  }
  s.globalAlpha = 1;
}

/** 분대장 표식: 머리 위의 금색 갈매기표 (전투와 같다). SoldierOpt.leader 가 부른다 */
export function leaderMark(s: Stage, x: number, ground: number): void {
  const [cx, y] = [Math.round(x), Math.round(ground) - 24];
  box(s, '#000000', cx - 3, y - 1, 6, 3);
  box(s, INK.target, cx - 2, y - 1, 1, 1);
  box(s, INK.target, cx + 1, y - 1, 1, 1);
  box(s, INK.target, cx - 1, y, 2, 1);
}

/** 겹갈매기 n 줄 (계급장 모양). 지휘 명령의 표시이며 흰색이 기본. (x, y) 는 맨 위 줄의 꼭짓점 */
export function chevrons(s: Stage, x: number, y: number, n = 2, color: string = INK.white, half = 3): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  for (const [pad, c] of [[1, INK.dark], [0, color]] as const) {
    for (let j = 0; j < n; j++) {
      for (let i = -half; i <= half; i++) box(s, c, cx + i - pad, cy + j * 3 + Math.abs(i) - pad, 1 + pad * 2, 2 + pad * 2);
    }
  }
}

/** 지휘 명령이 떨어지는 순간: 장교 머리 위로 겹갈매기가 솟고 발밑에서 흰 고리가 퍼진다. k 0→1 */
export function orderCall(s: Stage, x: number, ground: number, k: number, r = 44): void {
  if (k <= 0 || k >= 1) return;
  shockRing(s, INK.white, x, ground - 4, r, k);
  s.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
  chevrons(s, x, ground - 34 - easeOut(k * 2.5) * 4, 2, INK.white, 4);
  s.globalAlpha = 1;
}

/** 명령을 받은 대원 머리 위의 작은 흰 겹갈매기 (명령이 듣는 동안) */
export function orderMark(s: Stage, x: number, ground: number, t: number): void {
  chevrons(s, x, ground - 31 - (beat(t, 0.6) < 0.5 ? 1 : 0), 2, INK.white, 2);
}

// ─── 감응 ─────────────────────────────────────────────────────────

/** 속이 찬 도트 마름모 (검은 테). 감응의 기본 도형 */
export function diamond(s: Stage, x: number, y: number, r: number, color: string = INK.psi): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  for (const [pad, c] of [[1, INK.dark], [0, color]] as const) {
    for (let j = -r - pad; j <= r + pad; j++) {
      const w = r + pad - Math.abs(j);
      box(s, c, cx - w, cy + j, w * 2 + 1, 1);
    }
  }
}

/** 각진 고리 (변이 sides 개). 감응은 둥근 고리 대신 닫힌 육각·팔각을 쓴다 */
export function polyRing(s: Stage, color: string, x: number, y: number, r: number, sides = 6, turn = 0, dot = 1): void {
  for (let i = 0; i < sides; i++) {
    const [a0, a1] = [turn + (i / sides) * Math.PI * 2, turn + ((i + 1) / sides) * Math.PI * 2];
    line(s, color, x + Math.cos(a0) * r, y + Math.sin(a0) * r, x + Math.cos(a1) * r, y + Math.sin(a1) * r, dot);
  }
}

/** 감응을 쓰는 동안 치켜든 손의 빛 (act: { kind: 'psi' } 인 대원에게 붙인다) */
export function psiHand(s: Stage, x: number, ground: number, face: 1 | -1 = 1): void {
  diamond(s, x - face * 5, ground - 21, 2, INK.psi);
  diamond(s, x - face * 5, ground - 21, 0, INK.psiLight);
}

/** 감응이 붙든 자리: 천천히 도는 보라 육각 둘과 둘레의 작은 마름모. 붙들린 것들 위에 그린다 */
export function psiHold(s: Stage, x: number, y: number, r: number, t: number): void {
  polyRing(s, INK.dark, x, y + 1, r, 6, t * 0.8, 2);
  polyRing(s, INK.psi, x, y, r, 6, t * 0.8, 2);
  polyRing(s, INK.psiLight, x, y, r * 0.82, 6, -t * 0.6, 1);
  for (let i = 0; i < 3; i++) {
    const a = t * 0.8 + (i / 3) * Math.PI * 2 + Math.PI / 6;
    diamond(s, x + Math.cos(a) * (r + 4), y + Math.sin(a) * (r + 4), 1, INK.psiLight);
  }
}

/** 빠르게 움직이는 것 뒤로 흐르는 속도선. dir 은 나아가는 쪽 (1 오른쪽) */
export function speedLines(s: Stage, x: number, y: number, t: number, dir: 1 | -1 = 1, color: string = INK.white, n = 3): void {
  for (let i = 0; i < n; i++) {
    const k = beat(t, 0.25, i * 0.08);
    s.globalAlpha = 0.8 * (1 - k);
    const len = 5 + (i % 2) * 3;
    box(s, color, Math.round(x - dir * (8 + k * 8)) - (dir > 0 ? len : 0), Math.round(y - 14 + i * 5), len, 1);
  }
  s.globalAlpha = 1;
}

/** 밀어내는 방향을 알리는 화살표 한 개 (dx, dy 는 방향). k 0→1 로 그쪽으로 밀려 가며 옅어진다 */
export function pushArrow(s: Stage, x: number, y: number, dx: number, dy: number, k: number, color: string = INK.white): void {
  if (k <= 0 || k >= 1) return;
  const d = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / d, dy / d];
  const [hx, hy] = [x + ux * (4 + k * 8), y + uy * (4 + k * 8)];
  s.globalAlpha = 1 - k;
  line(s, color, hx - ux * 6, hy - uy * 6, hx, hy, 1);
  line(s, color, hx, hy, hx - ux * 3 - uy * 3, hy - uy * 3 + ux * 3, 1);
  line(s, color, hx, hy, hx - ux * 3 + uy * 3, hy - uy * 3 - ux * 3, 1);
  s.globalAlpha = 1;
}

/** 멈춘(기절한) 적 머리 위에서 도는 별 셋 */
export function stunStars(s: Stage, x: number, y: number, t: number): void {
  for (let i = 0; i < 3; i++) {
    const a = t * 7 + (i / 3) * Math.PI * 2;
    const [px, py] = [Math.round(x + Math.cos(a) * 6), Math.round(y + Math.sin(a) * 2)];
    box(s, INK.dark, px - 1, py - 1, 3, 3);
    box(s, Math.sin(a) > 0 ? INK.target : '#c99a3a', px, py, 1, 1);
  }
}

/** 처치 표시: 작은 가위표가 떠오르며 사라진다. k 0→1 */
export function killMark(s: Stage, x: number, y: number, k: number, color: string = INK.white): void {
  if (k <= 0 || k >= 1) return;
  const [cx, cy] = [Math.round(x), Math.round(y - k * 6)];
  s.globalAlpha = 1 - k * k;
  for (let i = -2; i <= 2; i++) {
    box(s, INK.dark, cx + i - 1, cy + i - 1, 3, 3);
    box(s, INK.dark, cx + i - 1, cy - i - 1, 3, 3);
  }
  for (let i = -2; i <= 2; i++) {
    box(s, color, cx + i, cy + i, 1, 1);
    box(s, color, cx + i, cy - i, 1, 1);
  }
  s.globalAlpha = 1;
}
