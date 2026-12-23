// 연구 그림 (결정 68): 종류별 배경 장면 위에 연구 대상을 얹는다. 순수 계산이며 DOM 을 쓰지 않는다.
//   해부 = 표본 수조(살) 또는 분해대(기계) · 심문 = 수용실에 묶인 포로 · 무기 = 도면 · 방어구 = 거치대 ·
//   재료·노획물 = 분석 받침대 · 소형 장비 = 작업대 · 스토리 = 상황 화면 앞의 노획물
// 해부·심문은 적 ID 에서 자동으로 만들어지고, 나머지는 STATIC_ART 에 적는다. 빠진 연구는 tests/research-art.test.ts 가 알려 준다.
import { findResearch } from '../../content/research';
import { hash01 } from './noise';
import { MACHINES, alienLook, alienModel } from './alienModel';
import { itemModel, renderItem } from './itemArt';
import { Plate, bake, blueprint, silhouette } from './paint';

export type SceneKind = 'tank' | 'bench' | 'cell' | 'blueprint' | 'stand' | 'pedestal' | 'desk' | 'screen';

export interface ResearchArt {
  scene: SceneKind;
  /** 얹는 품목 (itemArt 의 ID) */
  item?: string;
  /** 얹는 적 */
  enemy?: string;
  /** 도면에 작게 곁들이는 품목 */
  extra?: string;
}

/** 기술·장비·스토리 연구의 그림 */
const STATIC_ART: Readonly<Record<string, ResearchArt>> = {
  'story:signal-analysis': { scene: 'screen', item: 'artifact:energy-sample' },
  'equipment:stun-device': { scene: 'desk', item: 'stun_device' },
  'analysis:fragments': { scene: 'pedestal', item: 'fragment' },
  'analysis:alloy': { scene: 'pedestal', item: 'alloy' },
  'story:wreck-analysis': { scene: 'screen', item: 'artifact:crash-core' },
  'tier:laser': { scene: 'blueprint', item: 'gun_assault_rifle_laser', extra: 'gun_pump_shotgun_laser' },
  'armor:alloy': { scene: 'stand', item: 'armor_alloy' },
  'analysis:core': { scene: 'pedestal', item: 'core' },
  'analysis:craft': { scene: 'pedestal', item: 'craft:ufo-nav' },
  'analysis:ufo-power': { scene: 'pedestal', item: 'craft:ufo-power' },
  'analysis:gel': { scene: 'pedestal', item: 'gel' },
  'analysis:mech-frame': { scene: 'blueprint', item: 'armor_alloy' },
  'analysis:psi': { scene: 'blueprint', item: 'mind_shield' },
  'analysis:rare': { scene: 'pedestal', item: 'rare' },
  'story:signal-decode': { scene: 'screen', item: 'artifact:comm-device' },
  'equipment:personal-shield': { scene: 'desk', item: 'personal_shield' },
  'analysis:captured-weapon': { scene: 'pedestal', item: 'weapon:trooper' },
  'tier:pulse': { scene: 'blueprint', item: 'gun_battle_rifle_pulse', extra: 'gun_hmg_pulse' },
  'analysis:disruptor': { scene: 'blueprint', item: 'part:air-disruptor' },
  'equipment:mind-shield': { scene: 'desk', item: 'mind_shield' },
  'armor:top': { scene: 'stand', item: 'armor_top' },
  'story:nest-key': { scene: 'screen', item: 'artifact:nest-core' },
  'analysis:lance': { scene: 'blueprint', item: 'part:air-lance' },
  'story:source-coordinates': { scene: 'screen', item: 'artifact:nest-device' },
};

/** 연구 ID → 그림 구성 (없으면 null) */
export function researchArt(id: string): ResearchArt | null {
  if (Object.hasOwn(STATIC_ART, id)) return STATIC_ART[id];
  const [kind, enemy] = id.split(':');
  if (!enemy || !alienLook(enemy)) return null;
  if (kind === 'autopsy') return { scene: MACHINES.has(enemy) ? 'bench' : 'tank', enemy };
  if (kind === 'interrogate') return { scene: 'cell', enemy };
  return null;
}

/** 이 연구가 다루는 적 (해부·심문) */
export function researchEnemy(id: string): string | null {
  return researchArt(id)?.enemy ?? null;
}

// ─── 장면 ───────────────────────────────────────────────

/** 세로 그라데이션을 네 단계로 끊어 칠한다 (픽셀 그림답게) */
function wall(p: Plate, colors: readonly string[]): void {
  const n = colors.length;
  for (let y = 0; y < p.h; y++) {
    const f = (y / p.h) * n;
    const i = Math.min(n - 1, Math.floor(f));
    // 단계가 바뀌는 자리는 한 줄 건너 섞는다
    const dither = f - i > 0.85 && i < n - 1;
    for (let x = 0; x < p.w; x++) p.set(x, y, dither && (x + y) % 2 === 0 ? colors[i + 1] : colors[i]);
  }
}

/** 연구실 벽: 판 이음매와 선반 불빛 */
function labWall(p: Plate, floor: number): void {
  wall(p, ['#0f202b', '#132936', '#183341', '#1d3d4c']);
  const step = Math.max(14, Math.round(p.w / 6));
  for (let x = Math.round(step / 2); x < p.w; x += step) p.rect(x, 0, 1, floor, '#0c1a23');
  p.rect(0, Math.round(floor * 0.3), p.w, 1, '#0c1a23');
  floorBand(p, floor, '#2c4350', '#20333e');
}

function floorBand(p: Plate, y: number, top: string, body: string): void {
  p.rect(0, y, p.w, p.h - y, body);
  p.rect(0, y, p.w, 1, top);
  for (let x = 0; x < p.w; x += 1) if ((x * 7 + y) % 23 === 0) p.rect(x, y + 1, 1, p.h - y - 1, '#1a2a34', 0.6);
}

/** 옆에 놓인 계기판: 작은 화면과 불빛 */
function console_(p: Plate, x: number, floor: number, w: number, h: number, light: string, seed: number): void {
  p.rect(x - 1, floor - h - 1, w + 2, h + 1, '#07090c');
  p.rect(x, floor - h, w, h, '#2f3e4a');
  p.rect(x, floor - h, w, 1, '#4d6272');
  const sh = Math.round(h * 0.45);
  p.rect(x + 2, floor - h + 2, w - 4, sh, '#0b1c22');
  for (let i = 0; i < w - 6; i++) p.set(x + 3 + i, floor - h + 2 + sh / 2 + Math.round((hash01(seed, i) - 0.5) * (sh - 3)), light);
  for (let i = 0; i < w - 5; i += 3) p.rect(x + 2 + i, floor - h + sh + 4, 2, 1, hash01(seed + 3, i) > 0.5 ? light : '#55646f');
}

const TINT_WATER = (px: readonly [number, number, number, number]): readonly [number, number, number, number] => [px[0] * 0.78, px[1] * 0.92 + 14, px[2] * 0.9 + 16, px[3]];

/** 표본 수조: 물속에 뜬 몸 */
function tankScene(p: Plate, art: Plate): void {
  const floor = Math.round(p.h * 0.86);
  labWall(p, floor);
  const tw = Math.min(p.w - 8, Math.max(Math.round(p.h * 0.86), art.w + 6));
  const x = Math.round((p.w - tw) / 2);
  const top = Math.round(p.h * 0.05);
  const cap = Math.max(3, Math.round(p.h * 0.06));
  if (x > 16) {
    console_(p, Math.round(x * 0.14), floor, Math.round(x * 0.68), Math.round(p.h * 0.34), '#54e0c8', 5);
    console_(p, x + tw + Math.round(x * 0.18), floor, Math.round(x * 0.68), Math.round(p.h * 0.26), '#ffb84a', 9);
  }
  const y0 = top + cap;
  const h = floor - cap - y0 + 2;
  p.rect(x - 1, y0, tw + 2, h, '#07090c');
  p.rect(x, y0, tw, h, '#0f3a42');
  p.disc(x + tw / 2, y0 + h / 2, tw * 0.42, h * 0.46, '#17555c');
  p.disc(x + tw / 2, y0 + h / 2, tw * 0.27, h * 0.32, '#1f6b70');
  p.blit(art, x + (tw - art.w) / 2, y0 + (h - art.h) / 2, TINT_WATER);
  // 물방울과 유리 비침
  for (let i = 0; i < (p.h > 40 ? 12 : 3); i++) {
    const bx = x + 3 + Math.round(hash01(i, 11) * (tw - 7));
    const by = y0 + 3 + Math.round(hash01(i, 12) * (h - 7));
    p.set(bx, by, '#a8f0ec', 0.75);
    if (i % 3 === 0 && p.h > 40) p.set(bx + 1, by, '#a8f0ec', 0.45);
  }
  const g = Math.max(1, Math.round(tw * 0.05));
  p.rect(x + g, y0 + 2, g, h - 4, '#d6fbff', 0.28);
  p.rect(x + g * 3, y0 + 2, 1, h - 4, '#d6fbff', 0.18);
  p.rect(x + tw - 2, y0 + 1, 1, h - 2, '#d6fbff', 0.22);
  for (const y of [top, floor - cap + 2]) {
    p.rect(x - 3, y - 1, tw + 6, cap + 2, '#07090c');
    p.rect(x - 2, y, tw + 4, cap, '#59636f');
    p.rect(x - 2, y, tw + 4, 1, '#b4bec8');
    p.rect(x + Math.round(tw / 2) - 2, y + Math.floor(cap / 2), 4, 1, '#54e0c8');
  }
}

/** 분해대: 기계 적을 집게로 붙잡아 둔다 */
function benchScene(p: Plate, art: Plate): void {
  const floor = Math.round(p.h * 0.84);
  labWall(p, floor);
  lamp(p, p.w / 2, floor, p.h * 0.55, '#ffe2a8');
  const w = Math.min(p.w - 6, Math.max(Math.round(p.h * 0.95), art.w + 8));
  const x = Math.round((p.w - w) / 2);
  const y = floor - Math.max(2, Math.round(p.h * 0.05));
  p.blit(art, (p.w - art.w) / 2, y - art.h + 2);
  table(p, x, y, w);
  // 천장에서 내려온 두 팔
  const armY = Math.round(p.h * 0.36);
  for (const k of [-1, 1]) {
    const ax = Math.round(p.w / 2 + k * w * 0.46);
    p.rect(ax - 1, 0, 3, armY + 1, '#07090c');
    p.rect(ax, 0, 1, armY, '#93a0ad');
    p.rect(k > 0 ? ax - 5 : ax, armY, 6, 3, '#07090c');
    p.rect(k > 0 ? ax - 4 : ax, armY + 1, 5, 1, '#ffb84a');
    p.set(ax - k * 6, armY + 2, '#fff0c2');
  }
}

function lamp(p: Plate, cx: number, floor: number, half: number, color: string): void {
  for (let y = 2; y < floor; y++) {
    const w = 2 + (half * y) / floor;
    p.rect(Math.round(cx - w), y, Math.round(w * 2), 1, color, 0.09);
    p.rect(Math.round(cx - w * 0.6), y, Math.round(w * 1.2), 1, color, 0.06);
  }
  p.rect(Math.round(cx) - 5, 0, 10, 2, '#07090c');
  p.rect(Math.round(cx) - 4, 0, 8, 1, color);
}

function table(p: Plate, x: number, y: number, w: number): void {
  p.rect(x - 1, y - 1, w + 2, 5, '#07090c');
  p.rect(x, y, w, 3, '#7d8894');
  p.rect(x, y, w, 1, '#dce2e8');
  for (const lx of [x + 3, x + w - 5]) {
    p.rect(lx - 1, y + 4, 4, p.h - y, '#07090c');
    p.rect(lx, y + 4, 2, p.h - y, '#59636f');
  }
}

/** 수용실: 조명 아래 구속 고리에 묶인 포로와 보호막 창살 */
function cellScene(p: Plate, art: Plate): void {
  const floor = Math.round(p.h * 0.84);
  wall(p, ['#14131f', '#1a1829', '#201d32', '#272339']);
  const step = Math.max(12, Math.round(p.w / 7));
  for (let x = Math.round(step * 0.6); x < p.w; x += step) p.rect(x, 0, 1, floor, '#0f0e18');
  floorBand(p, floor, '#3a3650', '#2a273b');
  lamp(p, p.w / 2, floor, p.h * 0.5, '#d8e6ff');
  p.disc(p.w / 2, floor + (p.h - floor) * 0.4, p.h * 0.42, (p.h - floor) * 0.36, '#4a4664');
  const ax = Math.round((p.w - art.w) / 2);
  const ay = floor - art.h + Math.round(p.h * 0.05);
  p.blit(art, ax, ay);
  // 구속 고리: 가슴과 다리를 두른 빛 띠
  // 작은 그림에서는 몸을 가리지 않게 다리 쪽 하나만
  for (const f of p.h > 40 ? [0.56, 0.82] : [0.86]) {
    const y = Math.round(ay + art.h * f);
    const half = Math.round(art.w * 0.44);
    p.rect(p.w / 2 - half - 1, y - 1, half * 2 + 2, 3, '#07090c');
    p.rect(p.w / 2 - half, y, half * 2, 1, '#5aa8ff');
    for (const k of [-1, 1]) {
      const cx = Math.round(p.w / 2 + k * half);
      p.rect(cx - 2, y - 2, 4, 5, '#07090c');
      p.rect(cx - 1, y - 1, 2, 3, '#b4bec8');
    }
  }
  // 앞의 보호막 기둥
  const half = Math.min(p.w / 2 - 3, p.h * 0.6);
  for (const k of [-1, 1]) {
    const x = Math.round(p.w / 2 + k * half);
    p.rect(x - 2, 0, 4, p.h, '#07090c');
    p.rect(x - 1, 0, 2, p.h, '#59636f');
    for (let y = 3; y < p.h - 2; y += 6) p.rect(x - 1, y, 2, 2, '#5aa8ff');
  }
  const n = Math.max(3, Math.round(p.h / 12));
  if (p.h > 40) for (let i = 1; i <= n; i++) p.rect(Math.round(p.w / 2 - half) + 2, Math.round((p.h * i) / (n + 1)), Math.round(half * 2) - 4, 1, '#5aa8ff', 0.3);
}

/** 도면: 모눈 위의 선 그림 */
function blueprintScene(p: Plate, art: Plate, extra: Plate | null): void {
  wall(p, ['#0c2338', '#0d2740', '#0f2b46']);
  for (let x = 0; x < p.w; x += 6) p.rect(x, 0, 1, p.h, '#2f6a94', x % 24 === 0 ? 0.42 : 0.18);
  for (let y = 0; y < p.h; y += 6) p.rect(0, y, p.w, 1, '#2f6a94', y % 24 === 0 ? 0.42 : 0.18);
  p.frame(2, 2, p.w - 4, p.h - 4, '#4f94c4', 0.8);
  const big = p.h > 40;
  const ax = Math.round((p.w - art.w) / 2);
  const ay = Math.round((p.h - art.h) / 2) - (big ? Math.round(p.h * 0.05) : 0);
  p.blit(blueprint(art), ax, ay);
  if (!big) return;
  // 치수선
  const y = Math.min(p.h - 12, ay + art.h - Math.round(art.h * 0.08));
  p.rect(ax + 2, y, art.w - 4, 1, '#bfe6ff', 0.7);
  for (const x of [ax + 2, ax + art.w - 3]) p.rect(x, y - 2, 1, 5, '#bfe6ff', 0.8);
  if (extra) {
    p.rect(5, 5, extra.w + 4, extra.h + 2, '#0b2036', 0.85);
    p.frame(5, 5, extra.w + 4, extra.h + 2, '#4f94c4', 0.7);
    p.blit(blueprint(extra), 7, 6);
  }
  // 오른쪽 아래 표제 칸
  p.frame(p.w - 32, p.h - 14, 27, 9, '#4f94c4', 0.8);
  for (const [i, w] of [18, 12].entries()) p.rect(p.w - 29, p.h - 11 + i * 3, w, 1, '#bfe6ff', 0.6);
}

/** 방어구 거치대: 양쪽 조명과 공구 벽 */
function standScene(p: Plate, art: Plate): void {
  const floor = Math.round(p.h * 0.88);
  wall(p, ['#1b1d22', '#22252b', '#2a2e35', '#32373f']);
  for (let y = 4; y < floor * 0.75; y += 5) for (let x = 4; x < p.w - 2; x += 5) p.set(x, y, '#14161a');
  floorBand(p, floor, '#4b525c', '#343a43');
  if (p.w > p.h * 1.45) {
    // 벽에 걸린 공구
    const u = Math.round(p.h * 0.1);
    for (const [x, len] of [[0.08, 3], [0.15, 4], [0.84, 4], [0.91, 3]] as const) {
      const tx = Math.round(p.w * x);
      p.rect(tx - 1, u - 1, 5, len * u + 2, '#07090c');
      p.rect(tx, u, 3, len * u, '#59636f');
      p.rect(tx, u + Math.round(len * u * 0.6), 3, Math.round(len * u * 0.4), '#a04a16');
    }
  }
  lamp(p, p.w / 2, floor, p.h * 0.5, '#ffe2a8');
  p.disc(p.w / 2, floor + 2, p.h * 0.4, Math.max(2, p.h * 0.05), '#59636f');
  p.blit(art, (p.w - art.w) / 2, floor - art.h + 4);
}

/** 분석 받침대: 훑는 빛 띠와 양쪽 분석기 */
function pedestalScene(p: Plate, art: Plate): void {
  const floor = Math.round(p.h * 0.88);
  labWall(p, floor);
  const cx = p.w / 2;
  const pw = Math.round(p.h * 0.62);
  const y = Math.round(p.h * 0.76);
  // 뒤쪽 빛 원
  p.disc(cx, p.h * 0.42, p.h * 0.42, p.h * 0.36, '#2a5a6c', 0.55);
  p.disc(cx, p.h * 0.42, p.h * 0.3, p.h * 0.25, '#3a7a8c', 0.45);
  p.rect(cx - pw / 2 - 1, y - 1, pw + 2, p.h - y + 1, '#07090c');
  p.rect(cx - pw / 2, y, pw, p.h - y, '#3a4854');
  p.rect(cx - pw / 2, y, pw, 2, '#93a0ad');
  p.rect(cx - pw * 0.3, y + 4, pw * 0.6, 1, '#54e0c8');
  p.blit(art, cx - art.w / 2, y - art.h + Math.max(2, p.h * 0.04));
  if (p.w > p.h * 1.45) {
    const w = Math.round((p.w - pw) / 2 - 10);
    console_(p, 4, floor, w, Math.round(p.h * 0.4), '#54e0c8', 21);
    console_(p, p.w - 4 - w, floor, w, Math.round(p.h * 0.3), '#ffb84a', 33);
    for (const k of [-1, 1]) {
      const ex = Math.round(cx + k * pw * 0.62);
      p.rect(ex - 1, Math.round(p.h * 0.3), 3, Math.round(p.h * 0.5), '#07090c');
      p.rect(ex, Math.round(p.h * 0.3), 1, Math.round(p.h * 0.5), '#93a0ad');
      p.rect(ex - 2, Math.round(p.h * 0.28), 5, 4, '#07090c');
      p.rect(ex - 1, Math.round(p.h * 0.28) + 1, 3, 2, '#54e0c8');
    }
  }
  const beam = Math.round(p.h * 0.36);
  p.rect(cx - pw * 0.58, beam, pw * 1.16, 1, '#8ff6e4', 0.55);
}

/** 작업대: 매트 위의 소형 장비와 공구 */
function deskScene(p: Plate, art: Plate): void {
  const y = Math.round(p.h * 0.7);
  wall(p, ['#241d16', '#2c241b', '#352b20', '#3d3226']);
  p.rect(0, y - 1, p.w, 1, '#07090c');
  p.rect(0, y, p.w, p.h - y, '#6b5836');
  p.rect(0, y, p.w, 1, '#978056');
  p.rect(0, p.h - 3, p.w, 3, '#40331f');
  lamp(p, p.w / 2, y, p.h * 0.62, '#ffe2a8');
  const mw = Math.round(p.h * 1.05);
  p.disc(p.w / 2, y + (p.h - y) * 0.4, mw / 2, (p.h - y) * 0.3, '#2f4a3c');
  p.blit(art, (p.w - art.w) / 2, y - art.h + Math.round(p.h * 0.15));
  if (p.w > p.h * 1.45) {
    // 공구와 부품 상자
    const u = Math.max(2, Math.round(p.h * 0.05));
    p.rect(5, y - u * 3, u * 5, u * 3 + 1, '#07090c');
    p.rect(6, y - u * 3 + 1, u * 5 - 2, u * 3 - 1, '#a04a16');
    p.rect(6, y - u * 3 + 1, u * 5 - 2, 1, '#ffab62');
    for (let i = 0; i < 3; i++) p.rect(8 + i * u * 1.4, y - u * 4.6 + i, 2, u * 2, '#b4bec8');
    p.rect(p.w - u * 6, y + u * 1.6, u * 4, 2, '#b4bec8');
    p.rect(p.w - u * 7.4, y + u * 1.6 - 1, u * 1.6, 4, '#a8222d');
  }
}

/** 상황 화면: 파형·좌표가 뜬 큰 화면 앞의 노획물 */
function screenScene(p: Plate, art: Plate, seed: number): void {
  const floor = Math.round(p.h * 0.86);
  wall(p, ['#0d1420', '#101a29', '#142133', '#18283d']);
  floorBand(p, floor, '#2c3e55', '#1c2a3c');
  const m = Math.max(3, Math.round(p.h * 0.07));
  const sh = Math.round(p.h * 0.6);
  p.rect(m - 1, m - 1, p.w - m * 2 + 2, sh + 2, '#07090c');
  p.rect(m, m, p.w - m * 2, sh, '#1a1430');
  for (let y = m; y < m + sh; y += 2) p.rect(m, y, p.w - m * 2, 1, '#231b40');
  p.frame(m, m, p.w - m * 2, sh, '#59507e');
  // 신호 파형: 일정한 주기로 되풀이된다
  const mid = m + sh / 2;
  const per = 14 + (seed % 5) * 2;
  let last = mid;
  for (let x = m + 2; x < p.w - m - 2; x++) {
    const t = (x % per) / per;
    const v = t < 0.3 ? Math.sin((t / 0.3) * Math.PI * 2) * sh * 0.34 : Math.sin(t * 20 + seed) * sh * 0.05;
    const y = Math.round(mid + v);
    const [a, b] = [Math.min(y, last), Math.max(y, last)];
    p.rect(x, a, 1, Math.max(1, b - a), '#a88bff', 0.85);
    last = y;
  }
  if (p.h > 40) {
    for (let i = 0; i < 4; i++) {
      const x = m + 5 + Math.round(hash01(seed, i) * (p.w - m * 2 - 12));
      const y = m + 4 + Math.round(hash01(seed, i + 9) * (sh - 9));
      p.frame(x, y, 4, 4, '#ffd166', 0.8);
    }
  }
  const pw = Math.round(p.h * 0.7);
  const y = Math.round(p.h * 0.84);
  p.rect(p.w / 2 - pw / 2 - 1, y - 1, pw + 2, p.h - y + 1, '#07090c');
  p.rect(p.w / 2 - pw / 2, y, pw, p.h - y, '#3a4458');
  p.rect(p.w / 2 - pw / 2, y, pw, 1, '#93a0ad');
  p.disc(p.w / 2, y - art.h * 0.42, art.w * 0.62, art.h * 0.56, '#0d0a1a', 0.55);
  p.blit(art, (p.w - art.w) / 2, y - art.h + 3);
}

// ─── 조립 ───────────────────────────────────────────────

/** 장면 안에서 대상이 차지하는 칸 [너비, 높이] (장면 높이 기준 비율. 너비는 장면 폭을 넘지 않는다) */
const SUBJECT: Readonly<Record<SceneKind, readonly [number, number]>> = {
  tank: [1.05, 0.72],
  bench: [1.3, 0.7],
  cell: [0.95, 0.76],
  blueprint: [1.5, 0.8],
  stand: [0.95, 0.86],
  pedestal: [0.92, 0.68],
  desk: [0.92, 0.66],
  screen: [0.86, 0.7],
};

export interface ResearchArtOptions {
  /** 아직 만나지 못한 적: 형태만 보인다 */
  masked?: boolean;
}

/** 연구 그림을 w × h 로 그린다 (배경 포함, 빈 곳 없음) */
export function renderResearch(id: string, w: number, h: number, o: ResearchArtOptions = {}): Plate | null {
  const a = researchArt(id);
  if (!a) return null;
  const p = new Plate(w, h);
  const [rw, rh] = SUBJECT[a.scene];
  const sw = Math.min(w - 6, Math.round(h * rw));
  const sh = Math.round(h * rh);
  const model = a.enemy ? alienModel(a.enemy, a.scene === 'tank' ? 'float' : 'stand') : itemModel(a.item!);
  if (!model) return null;
  let art = bake(model, sw, sh, { pad: 1, stand: a.scene !== 'tank' && a.scene !== 'blueprint', body: !!a.enemy });
  if (o.masked) art = silhouette(art);
  switch (a.scene) {
    case 'tank':
      tankScene(p, art);
      break;
    case 'bench':
      benchScene(p, art);
      break;
    case 'cell':
      cellScene(p, art);
      break;
    case 'blueprint':
      blueprintScene(p, art, a.extra && h > 40 ? renderItem(a.extra, Math.round(w * 0.26), Math.round(h * 0.24)) : null);
      break;
    case 'stand':
      standScene(p, art);
      break;
    case 'pedestal':
      pedestalScene(p, art);
      break;
    case 'desk':
      deskScene(p, art);
      break;
    case 'screen':
      screenScene(p, art, id.length);
      break;
  }
  return p;
}

/** 그림 설명 (화면 낭독기·툴팁) */
export function researchArtAlt(id: string, masked = false): string {
  const name = findResearch(id)?.name ?? id;
  return masked ? '아직 만나지 못한 적' : `${name} 그림`;
}
