// 폭발과 처치 연출.
//  - 로켓·수류탄: 섬광 → 충격파 → 불덩이 → 연기 → 그을음
//  - 처치: 계통별(선발대 껍질·잿빛 체액 / 감염체 상아색 껍질·핏빛 체액 / 기계 금속 파편·불꽃), 정예·지휘 개체는 두 단계, 보스는 연쇄 폭발
// 색의 뜻(docs/design/10-art-direction.md 3절)을 지킨다: 보라 = 정신 능력, 연두 = 외계 무기, 노랑 = 선택, 빨강 = 위험은 처치 색으로 쓰지 않는다.
import { BLAST_FX, type AlienKind, type AlienSkin } from '../../content/visuals';
import { isRivalPerson } from '../../content/rival';
import type { EnemyRole } from '../../simulation/state';
import type { FxKit } from './kit';
import { fxRand, fxRange } from './rand';

export function blast(kit: FxKit, x: number, y: number, radius: number): void {
  kit.decal(x, y, radius * 0.75, BLAST_FX.scorch, 0.5, 9);
  if (!kit.visible(x, y, radius)) return;
  // 1. 섬광
  kit.flash(x, y, radius * 0.6, 0.07, '#ffffff');
  // 2. 충격파 (판정 반경까지 퍼진다)
  kit.ring(x, y, radius, 0.32, BLAST_FX.ring, 8);
  kit.later(0.04, () => {
    kit.ring(x, y, radius * 0.8, 0.26, '255, 240, 210', 3);
    // 3. 불덩이
    // 어두운 붉은 겉불 → 주황 → 노란 속불 순으로 겹쳐 한 덩어리로 보이게 한다
    for (const [n, color, spread, size, life] of [
      [5, '#d8452a', 0.42, 0.34, 0.3],
      [4, BLAST_FX.fire, 0.28, 0.32, 0.24],
      [2, '#ffe08a', 0.12, 0.26, 0.17],
    ] as const) {
      const turn = fxRand() * 6;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + turn;
        kit.flash(x + Math.cos(a) * radius * spread, y + Math.sin(a) * radius * spread, radius * size * fxRange(0.85, 1.15), life * fxRange(0.85, 1.15), color);
      }
    }
  });
  kit.burst(x, y, { n: 16, colors: ['#ffffff', '#ffd27a', BLAST_FX.fire, '#d8452a'], speed: [120, 330], life: [0.18, 0.42], streak: 2, important: true });
  kit.burst(x, y, { n: 6, colors: ['#4a443c', '#2c2823'], speed: [60, 150], life: [0.7, 1.2], size: [4, 2], hop: 130, layer: 'ground' });
  // 4. 연기 (전장을 가리지 않게 옅고 짧게)
  for (let k = 0; k < 4; k++) {
    const a = fxRand() * Math.PI * 2;
    const d = radius * fxRange(0.1, 0.45);
    kit.later(0.1 + k * 0.05, () => kit.smoke(x + Math.cos(a) * d, y + Math.sin(a) * d, radius * fxRange(0.22, 0.34), fxRange(0.6, 0.95), k % 2 ? '#57524b' : BLAST_FX.smoke, 0.34, Math.cos(a) * 12, -20));
  }
}

/** 수류탄 밀어내기: 폭발 뒤 밀리는 범위까지 바닥을 훑는 바람 고리와 먼지 줄기 (결정 94) */
export function shoveWave(kit: FxKit, x: number, y: number, reach: number): void {
  kit.ring(x, y, reach, 0.42, '232, 244, 255', 5);
  kit.burst(x, y, { n: 22, colors: ['#e8f4ff', '#cdb994', '#a8946c'], speed: [reach * 2.6, reach * 4], life: [0.22, 0.4], drag: 4, streak: 3, layer: 'ground', important: true });
}

/** 섬광탄: 화면을 가리지 않게 짧은 흰 섬광, 범위 끝까지 퍼지는 두 겹 고리, 사방으로 뻗는 빛줄기 */
export function flashBang(kit: FxKit, x: number, y: number, radius: number): void {
  kit.flash(x, y, radius * 0.75, 0.08, '#ffffff');
  kit.flash(x, y, radius * 0.4, 0.2, '#d8f6ff');
  kit.ring(x, y, radius, 0.3, '255, 255, 255', 9);
  kit.later(0.06, () => kit.ring(x, y, radius, 0.5, '127, 224, 255', 4));
  kit.burst(x, y, { n: 26, colors: ['#ffffff', '#d8f6ff', '#fff3b0'], speed: [radius * 2, radius * 4.5], life: [0.12, 0.3], drag: 4, streak: 4, important: true });
}

interface KillStyle {
  /** 껍질·금속 파편 */
  chunk: readonly string[];
  /** 체액 또는 불꽃 */
  fluid: readonly string[];
  stain: string;
  ring: string;
  machine?: boolean;
}

export const KILL_STYLES: Record<AlienSkin, KillStyle> = {
  vanguard: { chunk: ['#a7a3b8', '#6f6a85', '#45405a'], fluid: ['#eef2f7', '#b4c0d0', '#7d8ca4'], stain: '#3f4a5c', ring: '196, 204, 216' },
  infested: { chunk: ['#d9cfae', '#a89c7a'], fluid: ['#b8323c', '#7a2430', '#d9cfae'], stain: '#5a1c28', ring: '217, 207, 174' },
  machine: { chunk: ['#c9ced6', '#7d858f', '#454c55'], fluid: ['#ffb870', '#ffffff', '#9fc4d8'], stain: BLAST_FX.scorch, ring: '255, 184, 112', machine: true },
};

/** 응답회 (사람): 피를 그리지 않는다. 옷감 조각과 상아색 먼지만 날린다 */
const RIVAL_STYLE: KillStyle = { chunk: ['#39415a', '#c98550'], fluid: ['#efe6cf', '#b9b3a4'], stain: '#2a2c33', ring: '239, 230, 207' };

/** 역할이 있는 적(챕터 4~7)의 처치 색. 외형 색은 alien-art 의 그림에 맞춘다. 없는 역할은 계통 색을 쓴다 */
const ROLE_STYLES: Partial<Record<EnemyRole, KillStyle>> = {
  linker: { ...KILL_STYLES.vanguard, fluid: ['#e070ff', '#b4c0d0', '#eef2f7'], ring: '224, 112, 255' },
  infector: KILL_STYLES.infested,
  brood_mother: KILL_STYLES.infested,
  walker: KILL_STYLES.machine,
  outpost_spire: { ...KILL_STYLES.machine, chunk: ['#9aa3ad', '#8a7350', '#484e58'] },
  nest_controller: { ...KILL_STYLES.vanguard, chunk: ['#a7a3b8', '#6b3a86', '#45405a'], fluid: ['#e070ff', '#b4c0d0', '#eef2f7'], ring: '224, 112, 255' },
  rival_beacon: { ...KILL_STYLES.machine, chunk: ['#c98550', '#39415a', '#efe6cf'] },
  // 체액이 없는 개체: 백금 파편과 자홍 빛만 튄다
  overseer: { chunk: ['#f0e6d0', '#b8ab90'], fluid: ['#f0e6d0', '#e070ff', '#ffffff'], stain: BLAST_FX.scorch, ring: '240, 230, 208' },
  origin: { chunk: ['#f0e6d0', '#2a2433', '#b8ab90'], fluid: ['#f0e6d0', '#e070ff', '#ffffff'], stain: BLAST_FX.scorch, ring: '240, 230, 208' },
};
/** 돌파체(역할 없는 보스): 진홍 */
const BOSS_STYLE: KillStyle = { chunk: ['#8a1638', '#5c1230', '#a3214f'], fluid: ['#ff3d6e', '#a3214f', '#ffd27a'], stain: '#8a1638', ring: BLAST_FX.ring };

export function killStyleFor(skin: AlienSkin, role?: EnemyRole): KillStyle {
  return (role && (ROLE_STYLES[role] ?? (isRivalPerson(role) ? RIVAL_STYLE : undefined))) ?? KILL_STYLES[skin];
}
export function bossStyleFor(role?: EnemyRole): KillStyle {
  return (role && ROLE_STYLES[role]) ?? BOSS_STYLE;
}

export interface KillInfo {
  role?: EnemyRole;
  look: AlienKind;
  skin: AlienSkin;
  radius: number;
  /** 정예 변형·지휘 개체 */
  elite: boolean;
  /** 폭발에 휘말려 죽음: 파편이 멀리 날아간다 */
  explosive: boolean;
}

export function kill(kit: FxKit, x: number, y: number, k: KillInfo): void {
  const st = killStyleFor(k.skin, k.role);
  const big = k.radius / 12;
  kit.decal(x, y, k.radius * (st.machine ? 1.2 : 1.5), st.stain, st.machine ? 0.42 : 0.3);
  if (!kit.visible(x, y)) return;
  const throwMul = k.explosive ? 1.8 : 1;
  kit.flash(x, y, k.radius * 0.8, 0.06, '#ffffff');
  // 껍질·금속 파편은 튀어 올랐다 바닥에 남는다
  kit.burst(x, y, { n: 3.5 * big, colors: st.chunk, speed: [30 * throwMul, 95 * throwMul], life: [0.5, 1], size: [4, 2, 4], hop: 110, layer: 'ground' });
  if (st.machine) {
    kit.burst(x, y, { n: 7 * big, colors: st.fluid, speed: [90, 250], life: [0.18, 0.42], streak: 3 });
    kit.flash(x, y, k.radius * 0.9, 0.16, '#ffb347');
    const a = fxRand() * Math.PI * 2;
    for (const t of [a, a + 2.2]) kit.arc(x, y, x + Math.cos(t) * k.radius * 1.9, y + Math.sin(t) * k.radius * 1.9, 0.24, '#7fd0ff');
    kit.smoke(x, y, k.radius, 0.7, '#5a5a60', 0.42);
  } else {
    kit.burst(x, y, { n: 6 * big, colors: st.fluid, speed: [40, 160 * throwMul], life: [0.22, 0.46], size: [4, 2, 2], drag: 5 });
  }
  // 고유 부위: 추진 척후체 연료, 사수 플라스마 주머니
  if (k.look === 'runner' && !st.machine) kit.burst(x, y, { n: 3, colors: ['#ffb347', '#fff0c2'], speed: [60, 160], life: [0.12, 0.25], streak: 1 });
  if (k.look === 'spitter') {
    kit.ring(x, y, k.radius * 2.2, 0.22, '166, 255, 77', 4);
    kit.burst(x, y, { n: 6, colors: ['#a6ff4d', '#f4ffe0'], speed: [50, 150], life: [0.2, 0.35] });
  }
  if (k.elite || k.look === 'warden') eliteKill(kit, x, y, k.radius, st);
}

/** 무리가 수백일 때의 처치 (shift/crowd.ts): 얼룩·연기·섬광 없이 계통 색 조각 몇 개만 튄다 */
export function smallKill(kit: FxKit, x: number, y: number, k: KillInfo): void {
  const st = killStyleFor(k.skin, k.role);
  kit.burst(x, y, { n: 4, colors: [st.fluid[0], st.chunk[0]], speed: [50, 150], life: [0.16, 0.3], size: [4, 2] });
}

/** 정예·지휘 개체: 균열 섬광 → 잠시 뒤 흰 파편이 한 번 더 터진다 */
function eliteKill(kit: FxKit, x: number, y: number, r: number, st: KillStyle): void {
  kit.ring(x, y, r * 2.2, 0.22, st.ring, 5);
  kit.later(0.13, () => {
    kit.flash(x, y, r * 1.5, 0.1, '#fff6e8');
    kit.ring(x, y, r * 3.6, 0.32, '255, 240, 220', 7);
    kit.burst(x, y, { n: 14, colors: ['#ffffff', '#ffd8b0', ...st.fluid], speed: [90, 260], life: [0.25, 0.5], streak: 2, important: true });
    kit.smoke(x, y, r * 1.1, 0.7, '#4a443c', 0.3);
    kit.shake = Math.max(kit.shake, 0.08);
  });
}

/** 작은 폭발이 이어지는 시간 (초). 이 뒤에 크게 터진다 */
const BOSS_DEATH_SEC = 1;

/** 보스 처치: 몸 곳곳의 작은 폭발 → 큰 섬광·이중 충격파·파편 → 연기와 그을음 */
export function bossKill(kit: FxKit, x: number, y: number, r: number, role?: EnemyRole): void {
  const st = bossStyleFor(role);
  for (let i = 0; i < 6; i++) {
    const a = fxRand() * Math.PI * 2;
    const d = r * fxRange(0.3, 0.9);
    const bx = x + Math.cos(a) * d;
    const by = y + Math.sin(a) * d;
    kit.later((i / 6) * BOSS_DEATH_SEC, () => {
      kit.flash(bx, by, r * 0.35, 0.09, '#fff3c4');
      kit.flash(bx, by, r * 0.28, 0.2, '#ff9a3a');
      kit.burst(bx, by, { n: 7, colors: [st.fluid[0], '#ffd27a', '#ffffff'], speed: [80, 220], life: [0.2, 0.4], streak: 1, important: true });
      kit.shake = Math.max(kit.shake, 0.06);
    });
  }
  kit.later(BOSS_DEATH_SEC, () => {
    kit.flash(x, y, r * 2, 0.12, '#ffffff');
    kit.ring(x, y, r * 5, 0.5, '255, 240, 210', 12);
    kit.ring(x, y, r * 3.6, 0.42, BLAST_FX.ring, 8); // 빨강은 공격 예고 전용
    kit.burst(x, y, { n: 40, colors: ['#ffffff', '#ffd27a', st.fluid[0], st.fluid[1]], speed: [140, 460], life: [0.3, 0.75], size: [4, 2], streak: 2, important: true });
    kit.burst(x, y, { n: 16, colors: st.chunk, speed: [60, 210], life: [1.4, 2.6], size: [6, 4], hop: 210, layer: 'ground', important: true });
    kit.decal(x, y, r * 2, BLAST_FX.scorch, 0.55, 14);
    kit.decal(x, y, r * 1.5, st.stain, 0.4, 14);
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      kit.smoke(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7, r * 0.7, fxRange(0.8, 1.4), k % 2 ? '#57524b' : '#3a342e', 0.4, Math.cos(a) * 24, Math.sin(a) * 24 - 16);
    }
    kit.shake = Math.max(kit.shake, 0.4);
  });
}
