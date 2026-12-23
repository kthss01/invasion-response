// 비밀 작전 장치의 몸 그림: 유인 신호기, 중계 장치, 숨은 요원의 자리, 기록실 선반, 수신실의 수신기, 방 기둥.
// 응답회 것은 상아·먹·구리, 우리 것(중계 장치와 요원)은 야전 장비의 올리브색과 하늘색 등으로 나눈다.
// 좌표: +x 화면 오른쪽, +y 화면 아래(보는 쪽), +z 위. 단위 아트 픽셀. 모두 DOM 을 쓰지 않는다.
import { CRIMSON, STEEL, TAU, gait, isMove, type Draw } from '../aliens/body';
import { glow, mat, type Rig } from '../aliens/raster';
import { RIVAL_MATERIALS } from './people';

const { coat: COAT, ink: INK, copper: COPPER, signal: SIGNAL } = RIVAL_MATERIALS;
const OLIVE = mat('#242b1d', '#3a4630', '#59693f', '#849560');
const CANVAS = mat('#2b2a20', '#454332', '#69664a', '#918d68');
const WOOD = mat('#33231a', '#543a28', '#7c5a3c', '#a67f58');
const CHAR = mat('#0d0e12', '#191b21', '#2a2d35', '#444954');
const OURS = glow('#8fe3ff', '#eafaff');

/** 앞(+x)을 보는 접시: 테와 가운데 침 */
function dish(g: Rig, r: number, on: boolean, spin: number, face = COAT, lamps = 6): void {
  g.part().ball([0, 0, 0], [0.9, r, r], face);
  const n = Math.round(r * 4);
  for (let i = 0; i < n; i++) g.ball([0.5, Math.cos((i / n) * TAU) * r, Math.sin((i / n) * TAU) * r], 0.7, COPPER);
  g.part().limb([0.6, 0, 0], 0.55, [3.6, 0, 0], 0.55, INK);
  g.ball([4, 0, 0], 1.25, on ? CRIMSON : INK);
  if (on) for (let i = 0; i < lamps; i++) g.ball([0.9, Math.cos((i / lamps) * TAU + spin) * r * 0.66, Math.sin((i / lamps) * TAU + spin) * r * 0.66], 0.8, CRIMSON);
}

/** 유인 신호기: 벌린 세 다리 위의 접시와 나팔 두 개. 단계 1 = 꺼짐(접시가 처짐), 2 = 부서짐 */
export const beacon: Draw = (g, p, t) => {
  const stage = t.stage ?? 0;
  const fall = p.name === 'die' ? p.k : stage === 2 ? 1 : 0;
  const on = stage === 0 && fall === 0;
  const a = gait(p);
  const shake = p.name === 'hurt' ? 0.22 : p.name === 'strike' ? -0.18 : p.name === 'wind' ? 0.12 + p.k * 0.08 : 0;
  const h = 13 - fall * 8.5;
  const foot = 6.4 + fall * 2.4;
  for (let i = 0; i < 3; i++) {
    const b = (i / 3) * TAU + Math.PI / 6;
    const end = [Math.cos(b) * foot, Math.sin(b) * foot, 0.8] as const;
    g.part().limb([0, 0, h - 1], 1.0, end, 0.85, INK);
    g.ball([end[0], end[1], 0.7], [1.6, 1.6, 0.8], COPPER);
  }
  // 가운데 전원함과 전선
  g.part().box([0, 0, Math.max(1.8, h * 0.36)], [2.1, 2.1, 1.7], INK);
  g.box([0.6, 2.2, Math.max(2, h * 0.38)], [0.8, 0.3, 0.6], on ? CRIMSON : CHAR);
  g.at([0, 0, h], { roll: shake + fall * 0.7 }, () => {
    g.part().ball([0, 0, 0.6], [2.0, 2.0, 1.5], INK);
    g.ball([0, 0, 1.8], [2.3, 2.3, 0.6], COPPER);
    for (const s of [-1, 1]) g.part().limb([s * 1.6, 0.4, 1.2], 0.8, [s * 5, 1.8, 2.4], 1.7, stage === 2 ? CHAR : INK); // 나팔
    // 접시는 보는 쪽 위로 들려 있고 천천히 고개를 젓는다. 꺼지면 바닥을 본다
    const turn = on && isMove(p) ? Math.sin(a) * 0.5 : 0.35;
    g.at([0, 0, 3], { yaw: Math.PI / 2 + turn, pitch: on ? -0.5 : 0.95 }, () => g.at([1, 0, on ? 3.4 : 1], {}, () => dish(g, 6.6, on, a / 6, stage === 2 ? CHAR : on ? COAT : STEEL)));
  });
};

/** 중계 장치 (우리 것): 야전 상자 둘, 화면, 작은 접시. 단계 0 = 대기, 1 = 전송 중, 2 = 빼앗김 */
export const relay: Draw = (g, p, t) => {
  const stage = t.stage ?? 0;
  const lost = stage === 2;
  const live = stage === 1;
  const body = lost ? CHAR : OLIVE;
  const a = gait(p);
  g.part().box([-1, 0, 3.6], [8.6, 4.2, 3.6], body);
  for (const x of [-8.2, 6.2]) g.box([x, 0, 3.6], [0.7, 4.5, 3.8], STEEL);
  g.box([-1, 4.3, 5.4], [6.4, 0.3, 0.4], lost ? CHAR : STEEL);
  // 옆에 기댄 작은 전원 상자와 굵은 전선
  g.part().box([11, 1.6, 2.2], [3, 3, 2.2], body);
  g.box([11, 4.7, 2.6], [1.4, 0.3, 0.8], live ? OURS : CHAR);
  g.limb([7, 4.6, 1], 0.6, [9, 5.4, 0.7], 0.6, INK);
  // 열린 화면
  g.at([-4.4, -1, 7.4], { roll: lost ? 0.9 : -0.18 }, () => {
    g.part().box([0, 0, 2.6], [3.8, 0.6, 2.6], INK);
    const bars = [1.4, 2.4, 1.0, 2.0];
    if (!lost) for (let i = 0; i < 4; i++) g.box([-2.2 + i * 1.5, 0.7, 1.2 + (live ? bars[(i + Math.round(p.k * 4)) % 4] : 0.6)], [0.5, 0.2, live ? bars[(i + Math.round(p.k * 4)) % 4] * 0.7 : 0.4], live ? OURS : STEEL);
  });
  // 접시
  g.part().limb([4, 0, 7], 0.8, [4, 0, lost ? 8.4 : 13], 0.8, STEEL);
  g.at([4, 0, lost ? 8.6 : 14], { yaw: Math.PI / 2 - 0.5 + (live ? Math.sin(a) * 0.15 : 0), pitch: lost ? 1.1 : -0.75 }, () => {
    g.part().ball([0, 0, 0], [0.9, 5, 5], lost ? CHAR : STEEL);
    g.ball([0.7, 0, 0], [0.7, 3.4, 3.4], lost ? CHAR : OLIVE);
    g.limb([0.8, 0, 0], 0.5, [3.4, 0, 0], 0.5, INK);
    g.ball([3.8, 0, 0], live ? 1.3 : 1, live ? OURS : INK);
  });
};

/** 숨은 요원의 자리: 나무 상자와 위장막 뒤에 웅크린 요원. 숨을 쉬듯 조금 오르내린다 */
export const hideout: Draw = (g, p) => {
  const up = Math.sin(gait(p)) * 0.5;
  // 기둥 둘에 걸친 위장막 (뒤와 위)
  for (const s of [-1, 1]) g.part().limb([s * 10, -4, 0], 0.7, [s * 9.4, -4, 15], 0.7, WOOD);
  g.part();
  for (let i = 0; i <= 20; i++) {
    const x = -9.6 + i * 0.96;
    const sag = Math.sin((i / 20) * Math.PI) * 2.2;
    g.ball([x, -4, 14.6 - sag], [1.1, 1.5, 1.1], i % 5 < 2 ? OLIVE : CANVAS);
    for (let j = 1; j <= 4; j++) g.ball([x, -4.6 - j * 0.4, 14 - sag - j * 2.6], [1.1, 0.8, 1.6], (i + j * 2) % 6 < 2 ? OLIVE : CANVAS);
  }
  // 요원: 두건 달린 외투, 하늘색 단말 빛
  g.at([-2, 0, up], {}, () => {
    g.part().ball([0, 0, 4.4], [4, 3.2, 4.2], OLIVE);
    g.ball([0, 0.4, 7], [3.6, 2.6, 1.8], OLIVE);
    g.part().ball([0.2, 0.6, 10.2], [2.7, 2.6, 2.8], OLIVE);
    g.ball([0.4, 2.2, 9.9], [1.7, 1.4, 1.7], INK);
    g.ball([0.4, 3.2, 10.1], [1.3, 0.5, 0.5], OURS);
    g.part().box([2.6, 3.2, 6.4], [1.5, 0.4, 1.1], INK);
    g.box([2.6, 3.7, 6.5], [1.0, 0.2, 0.6], OURS);
  });
  // 앞을 가린 상자들
  const crate = (x: number, y: number, w: number, h: number): void => {
    g.part().box([x, y, h], [w, 2.6, h], WOOD);
    g.box([x, y + 2.7, h], [w - 0.9, 0.25, 0.5], INK);
    for (const s of [-1, 1]) g.box([x + s * (w - 0.5), y + 2.7, h], [0.5, 0.3, h], CANVAS);
  };
  crate(-7.4, 6, 4.2, 3.4);
  crate(2, 7, 4.4, 2.2);
  crate(9, 5.4, 2.8, 3.8);
};

/** 기록실 선반: 돌아가는 테이프 두 개와 서랍. 단계 1 = 전원이 꺼짐 */
export const archive: Draw = (g, p, t) => {
  const on = t.stage !== 1;
  g.part().box([0, 0, 9], [7.4, 3, 9], INK);
  g.box([0, 0, 18.2], [7.8, 3.3, 0.5], COPPER);
  const spin = gait(p) / 3;
  for (const s of [-1, 1]) {
    g.part();
    for (let i = 0; i < 14; i++) {
      const b = (i / 14) * TAU;
      g.ball([s * 3.4 + Math.cos(b) * 2.4, 3.2, 13.4 + Math.sin(b) * 2.4], [0.7, 0.4, 0.7], COPPER);
    }
    for (let i = 0; i < 3; i++) g.limb([s * 3.4, 3.4, 13.4], 0.5, [s * 3.4 + Math.cos(spin + (i / 3) * TAU) * 1.8, 3.4, 13.4 + Math.sin(spin + (i / 3) * TAU) * 1.8], 0.45, COAT);
  }
  for (let r = 0; r < 3; r++) for (const s of [-1, 1]) {
    g.part().box([s * 3.5, 3.1, 8.2 - r * 2.7], [3, 0.3, 1.0], COAT);
    g.box([s * 3.5, 3.5, 8.2 - r * 2.7], [0.9, 0.2, 0.35], COPPER);
  }
  for (let i = 0; i < 4; i++) g.box([-4.5 + i * 3, 3.2, 17], [0.6, 0.3, 0.4], on && (i + Math.round(p.k * 4)) % 4 !== 0 ? SIGNAL : CHAR);
};

/** 수신실의 큰 수신기: 넓은 조작대 위의 큰 접시. 단계 1 = 꺼짐 */
export const receiver: Draw = (g, p, t) => {
  const on = t.stage !== 1;
  g.part().box([0, 0, 4], [18, 4, 4], INK);
  g.box([0, 0, 8.3], [18.4, 4.4, 0.5], COPPER);
  for (let i = 0; i < 7; i++) {
    g.part().box([-15 + i * 5, 4.2, 4.6], [1.9, 0.3, 1.8], COAT);
    g.box([-15 + i * 5, 4.6, 5 + ((i * 3) % 4) * 0.3], [1.1, 0.2, 0.4], on ? SIGNAL : CHAR);
  }
  for (const s of [-1, 1]) {
    g.part().limb([s * 13, -1, 8], 1.0, [s * 15, -1, 21], 0.8, INK);
    g.ball([s * 15, -1, 21.8], 1.4, on ? CRIMSON : CHAR);
  }
  g.part().limb([0, -1, 8], 2.2, [0, -1, 16], 1.6, INK);
  g.at([0, -1, 21], { yaw: Math.PI / 2, pitch: -0.45 }, () => g.at([1, 0, 0], {}, () => dish(g, 12, on, gait(p) / 10, on ? COAT : STEEL, 10)));
};

/** 방 모서리 기둥 */
export const pillar: Draw = (g, _p, t) => {
  g.part().box([0, 0, 1], [5, 5, 1], INK);
  g.part().box([0, 0, 10], [3.2, 3.2, 9], INK);
  g.box([0, 0, 19.4], [4, 4, 0.8], COPPER);
  g.box([0, 0, 4], [3.5, 3.5, 0.5], COPPER);
  g.ball([0, 0, 21.4], [1.8, 1.8, 1.6], t.stage === 1 ? CHAR : SIGNAL);
};
