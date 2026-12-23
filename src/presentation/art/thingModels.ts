// 재료·노획물·위성·항공 부품·개량 과제 모형. 재료 색은 전리품 표시(LOOT_COLORS)와 같은 뜻을 쓴다:
// 시료 청록 · 합금 옅은 보라 · 파편 주황 · 핵심 부품 초록 · 공명 결정 자홍 · 공생 겔 코발트.
import { mat, type Rig } from '../aliens/raster';
import {
  ALLOY, BONE, BRASS, CHITIN, CHROME, CLOTH, DARK, GLASS, G_ACID, G_BLUE, G_FIRE, G_GEL, G_GREEN, G_PEARL, G_PSI, G_RED, G_SAMPLE, G_TECH, G_WARM,
  KHAKI, METAL, OLIVE, ORANGE, REDCROSS, RUBBER, SOOT, WHITE,
} from './materials';
import type { Model } from './paint';

const CRYSTAL = mat('#5a2080', '#8a3ab8', '#cf6cf0', '#ffd6ff');
const LEAF = mat('#1d5a34', '#2f9e57', '#6cf08a', '#d8ffe2');

const ring = (g: Rig, z: number, r: number, t: number, m: Parameters<Rig['ball']>[2], n = 24): void => {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    g.ball([Math.cos(a) * r, Math.sin(a) * r, z], t, m);
  }
};

/** 재료와 노획물 (재고 키 → 모형) */
export const MATERIAL_MODELS: Readonly<Record<string, Model>> = {
  // 에너지 시료: 청록 액이 든 통
  sample: (g) => {
    g.limb([0, 0, -4], 3.4, [0, 0, 4], 3.4, G_SAMPLE);
    g.part().box([0, 0, -7], [4.2, 4.2, 1.4], METAL);
    g.box([0, 0, 7], [4.2, 4.2, 1.4], METAL);
    for (const k of [-1, 1]) g.part().box([k * 3.7, 1.6, 0], [0.5, 0.7, 6], METAL);
    g.part().box([0, 0, 9], [1.6, 1.6, 0.9], DARK);
  },
  // 공생 겔 [잠정]: 코발트빛 겔 속에 진주빛 덩이가 뜬 넓은 통. 시료 통보다 낮고 굵다
  gel: (g) => {
    g.limb([0, 0, -4], 5.2, [0, 0, 3.4], 5.2, G_GEL);
    for (const [x, z, r] of [[-1.8, -2.6, 1.5], [1.9, 0.6, 1.9], [-1.2, 3, 1]] as const) g.part().ball([x, 4.4, z], [r, 0.9, r], G_PEARL);
    g.part().box([0, 0, -6.6], [6.4, 6.4, 1.3], DARK);
    g.box([0, 0, 6.2], [6.2, 6.2, 1.2], METAL);
    for (const k of [-1, 1]) g.part().box([k * 5.6, 1.8, 0], [0.6, 0.9, 5.4], METAL);
    g.part().limb([-2.4, 0, 8.4], 0.8, [2.4, 0, 8.4], 0.8, DARK);
  },
  alloy: (g) =>
    g.at([0, 0, 0], { yaw: 0.35 }, () => {
      for (const [x, y, z] of [[-4.6, 0, 0], [4.6, 0, 0], [0, 0, 4.4]] as const) {
        g.part().box([x, y, z], [4, 6, 1.9], ALLOY);
        g.box([x, y, z + 2], [2.8, 4.6, 0.3], CHROME);
      }
    }),
  core: (g) => {
    g.ball([0, 0, 0], 3.6, G_GREEN);
    for (const y of [0, 1, 2, 3]) {
      const a = (y / 4) * Math.PI * 2 + 0.75;
      g.part().joint([Math.cos(a) * 2, Math.sin(a) * 2, 6], [Math.cos(a) * 5.6, Math.sin(a) * 5.6, 0], [Math.cos(a) * 2, Math.sin(a) * 2, -6], [1, 1.2, 1], METAL);
    }
    g.part().ball([0, 0, 6.4], [3.4, 3.4, 1.3], CHROME);
    g.ball([0, 0, -6.4], [3.4, 3.4, 1.3], CHROME);
  },
  fragment: (g) => {
    const shard = (x: number, z: number, yaw: number, pitch: number, s: number): void =>
      g.part().at([x, 0, z], { yaw, pitch, scale: s }, () => {
        g.box([0, 0, 0], [5, 2, 1.3], SOOT);
        g.box([3.4, 0, 1.6], [2, 1.7, 0.9], METAL);
        g.box([-0.8, 1.9, 0.6], [2.8, 0.4, 0.55], G_FIRE);
      });
    shard(-3.6, -1, 0.5, -0.5, 1);
    shard(4.2, -2, -0.6, 0.35, 0.85);
    shard(1, 4.4, 0.1, -0.9, 0.7);
    g.part().ball([-7, 3, -4], 0.8, G_FIRE);
    g.ball([8, 3, -4.4], 0.7, G_FIRE);
  },
  rare: (g) => {
    for (const [x, y, lean, h, r] of [[0, 0, 0, 14, 2.6], [-4, 1, -0.4, 9.4, 1.9], [4.2, 1, 0.42, 10.4, 2], [-1.6, 3, -0.16, 6, 1.5], [2.4, 3.2, 0.22, 5, 1.3]] as const) {
      g.part().at([x, y, 0], { pitch: lean, yaw: 0.6 }, () => {
        g.box([0, 0, h * 0.42], [r, r, h * 0.42], CRYSTAL);
        g.limb([0, 0, h * 0.86], r * 0.95, [0, 0, h + 0.6], 0.3, CRYSTAL);
      });
    }
    g.part().ball([0, 1, -0.6], [7, 5, 1.8], SOOT);
  },
  // 비행체 동력 장치: 집게 틀에 갇힌 결정
  'craft:ufo-power': (g) => {
    g.limb([0, 0, -4], 2.6, [0, 0, 4], 2.6, G_PSI);
    for (const a of [0.5, 1.57, 2.64]) g.part().joint([Math.cos(a) * 3, Math.sin(a) * 3, -7], [Math.cos(a) * 5.6, Math.sin(a) * 5.6, 0], [Math.cos(a) * 3, Math.sin(a) * 3, 7], [1, 1, 1], ALLOY);
    g.part().ball([0, 0, -7.6], [6.4, 6.4, 2], CHITIN);
    ring(g, -6.6, 6, 0.6, G_PSI, 16);
    g.part().ball([0, 0, 7.6], [4.6, 4.6, 1.7], CHITIN);
    g.ball([0, 0, 9], [2, 2, 1.2], DARK);
  },
  // 비행체 항법 장치: 원반 콘솔 위에 뜬 구와 궤도 고리
  'craft:ufo-nav': (g) => {
    g.ball([0, 0, -5], [9, 7.6, 2.2], CHITIN);
    ring(g, -3.6, 7, 0.55, G_TECH, 22);
    g.part().limb([0, 0, -4], 2.4, [0, 0, -1], 1.2, ALLOY);
    g.part().ball([0, 0, 4], 3.4, G_TECH);
    g.part().at([0, 0, 4], { pitch: 0.5 }, () => ring(g, 0, 6.4, 0.6, CHROME, 30));
    g.ball([5.8, 3, 1.2], 1.1, G_WARM);
  },
  // 스토리 노획물
  'artifact:energy-sample': (g) => {
    // 운반 상자 속 표본
    g.box([0, 0, -6], [8, 5, 2.2], METAL);
    for (const k of [-1, 1]) g.part().box([k * 7.2, 0, 1], [0.8, 4.4, 5], METAL);
    g.part().ball([0, 0, 1], [4.4, 3.6, 4.2], G_SAMPLE);
    g.part().limb([-3.4, 2, 4.4], 0.7, [-5.6, 2.6, 6.6], 0.4, G_SAMPLE);
    g.limb([3.4, 2, 3.8], 0.7, [5, 2.6, 6], 0.4, G_SAMPLE);
    g.part().box([0, 0, 7.6], [8, 4.8, 1], METAL);
    g.box([0, 5, -6], [2.4, 0.4, 0.8], BRASS);
  },
  'artifact:crash-core': (g) => {
    // 반쯤 부서진 수신기 덩어리
    g.ball([0, 0, 0], [7, 6, 5.4], SOOT);
    g.part().at([-4, 2, 3], { yaw: 0.4, pitch: -0.5 }, () => g.box([0, 0, 0], [4, 2.6, 0.8], CHITIN));
    g.part().at([5, 2, 0], { yaw: -0.5, pitch: 0.9 }, () => g.box([0, 0, 0], [4, 2.4, 0.8], CHITIN));
    g.part().ball([0.6, 5, 0.6], [2.7, 1.8, 2.7], METAL);
    g.ball([0.6, 6.4, 0.8], 1.6, G_RED);
    g.part().limb([-2, 0, 4.6], 0.6, [-3.6, 0, 10], 0.4, METAL);
    g.limb([2, 0, 4.6], 0.6, [5.4, 0, 8.6], 0.4, METAL);
    g.part().limb([-6, 3, -3], 0.6, [-9, 4, -4], 0.5, G_FIRE);
  },
  'artifact:comm-device': (g) => {
    // 세 다리로 선 송신기
    for (const a of [0.4, 2.74, 4.71]) g.part().limb([Math.cos(a) * 2, Math.sin(a) * 2, -2], 1, [Math.cos(a) * 6.4, Math.sin(a) * 6.4, -9], 0.7, CHITIN);
    g.part().ball([0, 0, 0], [4.4, 4.4, 3.4], CHITIN);
    g.ball([0, 3.6, 0.6], [1.7, 1.4, 1.7], G_PSI);
    g.part().limb([0, 0, 3], 0.9, [0, 0, 9], 0.7, ALLOY);
    for (const [r, z] of [[4.8, 6], [3.2, 8.6]] as const) g.part().at([0, 0, z], {}, () => ring(g, 0, r, 0.5, G_PSI, 20));
    g.ball([0, 0, 10.4], 1.2, G_PSI);
  },
  'artifact:nest-core': (g) => {
    // 덩굴에 감긴 핵
    const V = mat('#341a42', '#4a2660', '#6b3a86', '#9458b4');
    g.ball([0, 0, 0], 5, G_PSI);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      g.part().joint([Math.cos(a) * 1.4, Math.sin(a) * 1.4, 6.4], [Math.cos(a) * 6.2, Math.sin(a) * 6.2, 0.6], [Math.cos(a) * 3.4, Math.sin(a) * 3.4, -6.6], [1, 1.3, 1.7], V);
    }
    g.part().ball([0, 0, -7], [6.4, 5.6, 2], V);
    g.limb([0, 0, 6], 1.4, [1.6, 0, 9.4], 0.6, V);
  },
  'artifact:nest-device': (g) => {
    // 갈라진 두 기둥 사이에 뜬 좌표 구
    g.ball([0, 0, -8], [8.4, 6, 1.9], CHITIN);
    for (const k of [-1, 1]) g.part().joint([k * 6, 0, -7], [k * 7.6, 0, 1], [k * 3, 0, 8.6], [1.9, 1.5, 0.7], CHITIN);
    for (const k of [-1, 1]) g.box([k * 6.8, 1.7, -2], [0.5, 0.5, 3], G_PSI);
    g.part().ball([0, 0, 0.6], 3.2, G_TECH);
    g.part().at([0, 0, 0.6], { pitch: 0.35 }, () => ring(g, 0, 5, 0.45, G_WARM, 24));
  },
  // 감시 위성
  satellite: (g) =>
    g.at([0, 0, 0], { pitch: -0.25, roll: -0.2 }, () => {
      for (const k of [-1, 1]) {
        g.part().box([k * 3.6, 0, 0], [1.4, 0.5, 0.5], METAL);
        g.box([k * 9.6, 0, 0], [4.8, 0.4, 3.4], mat('#12254a', '#1f3f7c', '#3a6fc4', '#8fc0ff'));
        for (const x of [7, 9.6, 12.2]) g.box([k * x, 0.5, 0], [0.25, 0.2, 3.4], CHROME);
      }
      g.part().box([0, 0, 0], [2.6, 2.6, 4], WHITE);
      g.box([0, 2.7, 0.6], [1.4, 0.3, 1.6], BRASS);
      g.part().ball([0, 1.2, -5.6], [3.2, 3.2, 1.3], CHROME);
      g.limb([0, 1.2, -5], 0.5, [0, 2.6, -8], 0.5, G_RED);
      g.limb([0, 0, 4], 0.4, [1.6, 0, 8], 0.35, METAL);
    }),
};

/** 외계 무기 (노획 무기 weapon:*): 갑각 몸체와 연두 심 */
export const ALIEN_GUN: Model = (g) =>
  g.at([0, 0, 0], { pitch: -0.3, roll: -0.3 }, () => {
    g.ball([-2, 0, 0], [7.4, 2.4, 3.2], CHITIN);
    g.part().limb([4, 0, 0.6], 1.9, [12, 0, 0], 1, CHITIN);
    g.ball([13, 0, 0], 1.3, G_ACID);
    g.part().ball([-1, 2, 0.8], [2.8, 1, 1.3], G_ACID);
    g.limb([4, 1.5, 0.8], 0.55, [10, 1, 0.4], 0.55, G_ACID);
    g.part().limb([-4, 0, -2.4], 1.4, [-6, 0, -7], 1, CHITIN);
    g.part().limb([2.6, 0, -2], 1.2, [2, 0, -5.4], 0.6, CHITIN);
    g.part().limb([-8, 0, 1], 1.7, [-13, 0, 3], 0.6, CHITIN);
  });

/** 기체에 다는 포: 굵은 포신과 받침 */
const airGun = (barrels: number, body: Parameters<Rig['box']>[2], light: Parameters<Rig['box']>[2], len = 13): Model => (g) =>
  g.at([0, 0, 0], { pitch: -0.25, roll: -0.35 }, () => {
    g.box([-6, 0, 0], [5.4, 2.8, 3.2], body);
    g.box([-6, 2.8, 0.4], [3.2, 0.4, 1.2], light);
    g.part().box([-6, 0, 4.4], [2.6, 1.2, 1.4], METAL);
    for (let i = 0; i < barrels; i++) {
      const z = (i - (barrels - 1) / 2) * 2.4;
      g.part().limb([-0.6, 0, z], 1.1, [len - 0.6, 0, z], 1, METAL);
      g.ball([len, 0, z], [0.9, 1.1, 1.1], light);
    }
    g.part().box([1.4, 0, 0], [1.1, 2.2, 1.2 + barrels * 1.2], body);
    if (len > 10) g.box([len * 0.62, 0, 0], [0.8, 1.8, 0.8 + barrels * 1.2], body);
  });

/** 요격기 무장 (연구가 여는 부품) */
/** 요격기 모듈: 같은 받침판 위에 하는 일을 나타내는 물건을 얹는다 */
const airModule = (top: Model): Model => (g) =>
  g.at([0, 0, 0], { yaw: 0.35 }, () => {
    g.box([0, 0, -6], [8, 5, 1.4], CLOTH);
    for (const x of [-6, 6]) g.ball([x, 4.4, -4.6], [0.9, 0.9, 0.5], BRASS);
    g.part().box([0, 0, -4], [5.4, 3.4, 0.8], DARK);
    g.part();
    top(g);
  });

/** 대함 미사일: 굵기와 탄두 색이 종류를 가른다 */
const airMissile = (r: number, head: Parameters<Rig['ball']>[2]): Model => (g) =>
  g.at([0, 0, 0], { pitch: -0.4, roll: -0.2 }, () => {
    g.limb([-10, 0, 0], r, [6, 0, 0], r, WHITE);
    g.part().limb([7, 0, 0], r, [12, 0, 0], r * 0.3, head);
    g.part().box([-3, 0, 0], [0.6, r + 0.25, r + 0.25], ORANGE);
    for (const k of [-1, 1]) {
      g.part().box([-9, 0, k * (r + 1.5)], [2.2, 0.5, 1.9], METAL);
      g.box([2, 0, k * (r + 0.9)], [1.6, 0.4, 1.2], METAL);
    }
    g.part().limb([-12, 0, 0], r * 0.7, [-15, 0, 0], 0.5, G_FIRE);
  });

export const AIR_MODELS: Readonly<Record<string, Model>> = {
  'air-missile': airMissile(1.8, REDCROSS),
  'air-missile-heavy': airMissile(3.6, DARK),
  // 다연장: 작은 미사일 세 발 묶음
  'air-missile-multi': (g) =>
    g.at([0, 0, 0], { pitch: -0.35, roll: -0.25 }, () => {
      for (const z of [-5, 0, 5]) {
        g.part().limb([-8, 0, z], 1.5, [5, 0, z], 1.5, WHITE);
        g.limb([6, 0, z], 1.5, [10, 0, z], 0.5, REDCROSS);
      }
      for (const x of [-5, 1]) g.part().box([x, 0, 0], [1, 2.2, 7.4], METAL);
    }),
  // 상위 요격기: 위에서 비스듬히 본 삼각 날개
  'interceptor-adv': (g) =>
    g.at([0, 0, 0], { pitch: -0.35, yaw: 0.5, roll: 0.5 }, () => {
      g.limb([-9, 0, 0], 2.4, [6, 0, 0], 2.2, WHITE);
      g.limb([6, 0, 0], 2.2, [14, 0, 0], 0.5, WHITE);
      g.part().ball([5, 0, 1.9], [2.6, 1.3, 1.2], GLASS);
      for (const k of [-1, 1]) {
        g.part();
        for (let i = 0; i <= 6; i++) g.box([-3 - i * 0.9, k * (2.5 + i * 1.5), 0], [4.6 - i * 0.55, 0.9, 0.5], i > 4 ? ORANGE : CLOTH);
        g.part().box([-8.6, k * 2, 2.6], [1.8, 0.4, 2.2], CLOTH);
        g.part().limb([-10, k * 1.4, 0], 1.3, [-14, k * 1.4, 0], 0.5, G_BLUE);
      }
    }),
  'mod-aim': airModule((g) => {
    // 세워 둔 조준 고리와 십자선
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      g.ball([Math.cos(a) * 5.6, 1, 4 + Math.sin(a) * 5.6], 0.8, CHROME);
    }
    g.part().box([0, 1.6, 4], [7, 0.3, 0.4], G_RED);
    g.box([0, 1.6, 4], [0.4, 0.3, 7], G_RED);
  }),
  'mod-dodge': airModule((g) => {
    for (const k of [-1, 1]) g.part().at([k * 3.2, 0, 3], { pitch: k * 0.6 }, () => g.box([0, 0, 0], [1.1, 2.4, 6], CHROME));
    g.part().ball([0, 1.5, -1], [2, 2, 2], G_GREEN);
  }),
  'mod-track': airModule((g) => {
    g.limb([0, 0, -3], 1, [0, 0, 3], 1, METAL);
    g.part().at([0, 0, 4], { pitch: -0.5 }, () => {
      g.ball([0, 0, 0], [6, 5, 1.6], WHITE);
      g.part().limb([0, 0, 1], 0.6, [0, 0, 5], 0.6, DARK);
      g.ball([0, 0, 6], 1.3, G_WARM);
    });
  }),
  'mod-plating': airModule((g) => {
    for (const [x, z] of [[-3, 0], [3, 1.5], [0, 5]] as const) {
      g.part().box([x, 1, z], [3.6, 1, 2.6], ALLOY);
      g.ball([x, 2.3, z], [0.7, 0.5, 0.7], CHROME);
    }
  }),
  'mod-thruster': airModule((g) => {
    g.limb([-3, 0, 1], 3.8, [4, 0, 1], 2.8, METAL);
    g.part().limb([-4, 0, 1], 3, [-9, 0, 1], 0.8, G_BLUE);
    g.part().box([1, 0, 1], [0.7, 3.8, 3.8], ORANGE);
  }),
  'mod-fcs': airModule((g) => {
    g.box([0, 0, 1.5], [6, 2.4, 4.4], METAL);
    g.box([0, 2.5, 1.8], [4.8, 0.3, 3], DARK);
    for (const [x, h] of [[-3, 1], [-1, 2], [1, 1.4], [3, 2.5]] as const) g.box([x, 2.9, h - 0.6], [0.6, 0.2, h], G_GREEN);
  }),
  'air-cannon': airGun(3, OLIVE, BRASS),
  'air-laser': airGun(1, WHITE, G_RED, 15),
  'air-pulse': airGun(2, CLOTH, G_BLUE),
  // 교란포: 접시형 방사판
  'air-disruptor': (g) =>
    g.at([0, 0, 0], { pitch: -0.2, yaw: 0.35 }, () => {
      g.box([-6, 0, 0], [5, 3, 3], CLOTH);
      g.box([-6, 3, 0], [2.8, 0.4, 1], G_TECH);
      g.part().limb([-1, 0, 0], 1.6, [4, 0, 0], 1.6, METAL);
      for (const [x, r] of [[3, 3], [5.4, 4.6], [7.8, 6.2]] as const) {
        g.part();
        for (let i = 0; i < 26; i++) {
          const a = (i / 26) * Math.PI * 2;
          g.ball([x, Math.cos(a) * r, Math.sin(a) * r], 0.75, x > 7 ? G_TECH : CHROME);
        }
      }
      g.part().limb([4, 0, 0], 1.2, [9, 0, 0], 0.7, G_TECH);
    }),
  // 융합 창: 긴 두 갈래 창과 가운데 불줄기
  'air-lance': (g) =>
    g.at([0, 0, 0], { pitch: -0.32, roll: -0.35 }, () => {
      g.box([-9, 0, 0], [4.6, 2.8, 3.4], WHITE);
      g.part().ball([-9, 2.6, 0], [2.4, 1.2, 2.4], G_FIRE);
      for (const k of [-1, 1]) g.part().limb([-5, 0, k * 2.6], 1.2, [13, 0, k * 1.5], 0.6, METAL);
      g.part().limb([-4, 0, 0], 1, [16, 0, 0], 0.7, G_FIRE);
      for (const x of [-1, 4, 9]) g.box([x, 0, 0], [0.6, 1.4, 3 - x * 0.08], CHROME);
    }),
};

/** 개량 과제에만 나오는 물건 (나머지 과제는 해당 장비 그림을 쓴다) */
export const PROJECT_MODELS: Readonly<Record<string, Model>> = {
  // 급탄 장치: 톱니와 탄띠
  'mag-feed': (g) =>
    g.at([0, 0, 0], { roll: -0.5 }, () => {
      g.ball([0, 0, 0], [5, 1.6, 5], METAL);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        g.box([Math.cos(a) * 5.4, 0, Math.sin(a) * 5.4], [1.1, 1.5, 1.1], METAL);
      }
      g.part().ball([0, 1.6, 0], [1.8, 0.8, 1.8], CHROME);
      for (let i = -4; i <= 4; i++) g.part().at([i * 2.3, 1.4, 7.6 - Math.abs(i) * 0.5], {}, () => g.limb([0, 0, -1.7], 0.85, [0, 0, 1.9], 0.45, BRASS));
    }),
  // 냉각 총열: 방열 고리가 달린 굵은 총열
  'heavy-barrel': (g) =>
    g.at([0, 0, 0], { pitch: -0.45, roll: -0.3 }, () => {
      g.limb([-11, 0, 0], 1.9, [12, 0, 0], 1.6, METAL);
      for (let x = -7; x <= 7; x += 2.8) g.part().ball([x, 0, 0], [0.7, 3.6, 3.6], x > 3 ? ORANGE : CHROME);
      g.part().box([-11.6, 0, 0], [1.8, 2.8, 2.8], DARK);
      g.part().limb([12, 0, 0], 2.2, [14, 0, 0], 2.2, DARK);
    }),
  // 응급 지혈 교범: 십자 표지 책과 붕대
  'bleed-out': (g) =>
    g.at([0, 0, 0], { roll: -0.3, yaw: 0.15 }, () => {
      g.box([-2, 0, 0], [5.6, 1.5, 7.4], OLIVE);
      g.box([-1.6, 0.1, -0.2], [5.6, 1.1, 6.9], WHITE);
      g.part().box([-2, 1.7, 0], [5.6, 0.3, 7.4], OLIVE);
      g.box([-2, 2.1, 1.6], [2.6, 0.3, 0.9], REDCROSS);
      g.box([-2, 2.1, 1.6], [0.9, 0.3, 2.6], REDCROSS);
      g.part().ball([6.2, 3, -5], [3, 2.4, 3], BONE);
      g.ball([6.2, 5, -5], [1.2, 0.7, 1.2], KHAKI);
    }),
  // 로켓 탄두
  'rocket-plus': (g) =>
    g.at([0, 0, 0], { pitch: -0.6, roll: -0.2 }, () => {
      g.limb([-9, 0, 0], 2, [3, 0, 0], 2, OLIVE);
      g.part().limb([4.6, 0, 0], 3.2, [7.4, 0, 0], 3, ORANGE);
      g.limb([8.6, 0, 0], 2.4, [12.4, 0, 0], 0.5, ORANGE);
      g.part().box([0, 0, 0], [0.7, 2.2, 2.2], BRASS);
      for (const k of [-1, 1]) g.part().box([-9.4, 0, k * 3], [2, 0.5, 1.7], METAL);
      g.box([-9.4, 3, 0], [2, 1.7, 0.5], METAL);
      g.part().limb([-12, 0, 0], 1.6, [-15, 0, 0], 0.6, G_FIRE);
    }),
  // 플라스마 분산 코팅: 튄 자국이 흩어지는 판
  'acid-coating': (g) =>
    g.at([0, 0, 0], { roll: -0.3, yaw: 0.2 }, () => {
      g.box([0, 0, 0], [7, 1.2, 7], METAL);
      g.part().box([0, 1.3, 0], [6, 0.4, 6], CLOTH);
      g.part().ball([-1.4, 2, 1.2], [2.2, 0.9, 2.2], G_ACID);
      for (const [x, z] of [[2.4, 3.8], [3.8, -0.8], [-4.4, 4], [-3.8, -3], [0.6, -4]] as const) g.ball([x, 2, z], [0.8, 0.5, 0.8], G_ACID);
    }),
  // 지휘 체계 분석: 무전기
  'command-link': (g) =>
    g.at([0, 0, 0], { roll: -0.28 }, () => {
      g.box([0, 0, -2], [5.4, 2.4, 6], OLIVE);
      g.box([0, 2.5, 0.6], [4, 0.3, 1.9], DARK);
      g.box([-1, 2.9, 0.6], [2.4, 0.2, 0.5], G_WARM);
      for (const x of [-3, 0, 3]) g.part().ball([x, 2.8, -4.4], [1.1, 0.8, 1.1], CHROME);
      g.part().limb([4, 0, 4], 0.6, [5.4, 0, 14], 0.4, METAL);
      g.part().joint([-5.4, 1, 0], [-9, 3, -2], [-7.4, 3, -6], [0.6, 0.6, 0.6], RUBBER);
      g.box([-7.6, 3, -7.4], [1.5, 1.4, 2.4], DARK);
    }),
  // 건설 공법 개량: 굴착 드릴
  construction: (g) =>
    g.at([0, 0, 0], { pitch: 0.35 }, () => {
      g.box([-6, 0, 0], [5, 4, 4], ORANGE);
      g.box([-6, 4, 1], [3, 0.4, 1.6], DARK);
      g.part().box([-0.4, 0, 0], [1, 4.6, 4.6], DARK);
      for (let i = 0; i < 6; i++) g.part().ball([1.6 + i * 2, 0, 0], [1.2, 4.4 - i * 0.72, 4.4 - i * 0.72], i % 2 ? METAL : CHROME);
      g.part().limb([-8, 0, 4], 0.9, [-8, 0, 7.6], 0.9, METAL);
      g.ball([-8, 0, 8.4], 1.3, G_WARM);
    }),
  // 사격 통제기: 조준 화면 달린 계기
  'fire-control': (g) =>
    g.at([0, 0, 0], { roll: -0.25 }, () => {
      g.box([0, 0, 0], [7, 3, 5], METAL);
      g.box([0, 3.1, 0.5], [5.6, 0.3, 3.6], DARK);
      g.box([0, 3.5, 0.5], [4.4, 0.2, 0.3], G_GREEN);
      g.box([0, 3.5, 0.5], [0.3, 0.2, 3], G_GREEN);
      for (const [x, z] of [[-3, 2.6], [3, 2.6], [-3, -1.6], [3, -1.6]] as const) g.box([x, 3.5, z], [0.9, 0.2, 0.3], G_RED);
      g.part().ball([0, 0, 6.6], [3, 2.4, 2], CHROME);
      g.ball([0, 1.8, 7], [1.3, 1, 1.1], GLASS);
    }),
  // 격납고 정비 교범: 렌치와 기체 날개판
  'air-repair': (g) => {
    g.at([1, -2, -1], { yaw: 0.3, pitch: -0.1 }, () => {
      g.box([0, 0, 0], [8, 4, 0.9], CLOTH);
      for (const x of [-5, 0, 5]) g.ball([x, 2.4, 1], [0.7, 0.7, 0.3], CHROME);
    });
    g.part().at([0, 4, 2], { pitch: -0.8 }, () => {
      g.box([0, 0, 0], [8, 1, 1.3], CHROME);
      for (const k of [-1, 1]) {
        g.ball([k * 9, 0, 0], [2.7, 1.2, 2.7], CHROME);
        g.box([k * 11, 0.4, 0], [1.6, 1.4, 1], DARK);
      }
    });
  },
};

/** 개량 표시: 위로 향한 초록 꺾쇠 (그림 귀퉁이) */
export const UPGRADE_MARK: Model = (g) => {
  for (const z of [0, 4]) {
    g.limb([-4, 0, z - 2], 1.1, [0, 0, z + 2], 1.1, LEAF);
    g.limb([0, 0, z + 2], 1.1, [4, 0, z - 2], 1.1, LEAF);
  }
};
