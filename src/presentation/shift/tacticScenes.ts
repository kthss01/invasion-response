// 전술 고르기 카드의 그림 (뱀서 전환, docs/design/19-modern-squad-combat.md 5.1절): 글을 읽기 전에 무엇이 바뀌는지 보이도록,
// 그 단계에서 벌어지는 일을 작은 픽셀 장면으로 되풀이해 보여 준다. 포탄이 몇 발인지, 드론이 몇 기인지가 그림의 개수와 같다.
// 지원 화기 열한 가지는 sweepScenes.ts 에, 강화 여덟 가지는 여기에 있다. 강화는 고르기 전(흐린 쪽, 빈 네모)과 고른 뒤(겹화살 = 단계)를 나란히 보인다.
// 자체 제작 도안이다. 단색 사각형만 쓰므로 처음 그릴 때 멈추지 않는다 (docs/architecture/04-performance.md "첫 사용 끊김").

import { SHIFT, type BoostId, type TacticId } from '../../content/survivorShift';
import { ALIEN, boom, box, FRONT, GHOST, ground, halves, lanes, put, ring, SCENE_H, SCENE_LOOP, SCENE_W, SHARD, SOLDIER, type Pen } from './scenePen';
import { SUPPORT_SCENES, type Scene } from './sweepScenes';

export { SCENE_H, SCENE_LOOP, SCENE_W, type Pen };

/** 그림이 있는 전술 (전술 ID 그대로) */
export type SceneId = TacticId;

const [CX, CY] = [SCENE_W / 2, SCENE_H / 2];
/** 위 칸(고르기 전)과 아래 칸(고른 뒤)의 가운데 높이 */
const [TOP, BOT] = [13, 42];
const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const T = SHIFT.tactics;

/** 철갑탄: 총탄이 적을 1·2·3기 더 뚫는다. 위는 한 기에서 멈추는 원래 탄 */
const pierce: Scene = (p, level, t) => {
  lanes(p, level);
  const lane = (y: number, hits: number, dim: boolean): void => {
    const at = (i: number): number => 36 + i * 17;
    const head = Math.min(at(hits - 1) + 4, 20 + Math.max(0, t - 0.25) * 130);
    const flying = t > 0.25 && t < 1.25;
    for (let i = 0; i < 4; i++) {
      const hit = i < hits && flying && head >= at(i) + 3;
      put(p, ALIEN, at(i) + (hit ? 1 : 0), y - 3, hit && head < at(i) + 26 ? '#ffffff' : undefined);
      if (hit) {
        box(p, '#ff9a3a', at(i) + 3, y, 3, 2);
        for (const [dx, dy] of [[9, -2], [11, 0], [9, 3]]) box(p, '#ffe08a', at(i) + dx, y + dy, 1, 1);
      }
    }
    put(p, SOLDIER, 10, y - 5, dim ? GHOST : undefined);
    if (flying) {
      box(p, '#7a5a2a', 20, y, head - 20, 1);
      box(p, dim ? '#b8c2c8' : '#ffd27a', Math.max(20, head - 30), y, Math.min(30, head - 20), dim ? 1 : 2);
      box(p, '#ffffff', head - 7, y, 8, dim ? 1 : 2);
    }
    if (t > 0.22 && t < 0.34) box(p, '#ffffff', 19, y - 1, 4, 4);
  };
  lane(TOP, 1, true);
  lane(BOT, 1 + T.pierce.extra[level - 1], false);
};

/** 고속 노리쇠: 같은 시간에 나가는 탄이 는다 (원래 6발일 때 7·8·9발) */
const fireRate: Scene = (p, level, t) => {
  lanes(p, level);
  const lane = (y: number, n: number, dim: boolean): void => {
    let [struck, fresh] = [false, false];
    for (let i = 0; i < n; i++) {
      const age = (((t - (i * SCENE_LOOP) / n) % SCENE_LOOP) + SCENE_LOOP) % SCENE_LOOP;
      const x = 21 + age * 50;
      if (age < 0.06) fresh = true;
      if (x >= 88) struck ||= x < 94;
      else {
        box(p, dim ? '#56636c' : '#7a5a2a', x - 4, y, 4, 1);
        box(p, dim ? '#b8c2c8' : '#ffd27a', x, y, 3, dim ? 1 : 2);
      }
    }
    put(p, ALIEN, 90, y - 3, struck ? '#ffffff' : undefined);
    put(p, SOLDIER, 10, y - 5, dim ? GHOST : undefined);
    if (fresh) box(p, '#ffffff', 19, y - 1, 3, 3);
  };
  lane(TOP, 6, true);
  lane(BOT, Math.round(6 * (1 + T.fireRate.rate[level - 1])), false);
};

/** 경량 군장: 같은 시간에 더 멀리 간다. 세로 점선이 원래 닿던 곳 */
const mobility: Scene = (p, level, t) => {
  lanes(p, level);
  const base = 50;
  const lane = (y: number, dist: number, dim: boolean, streaks: number): void => {
    const x = 14 + dist * (t / SCENE_LOOP);
    const step = Math.floor(t * 8) % 2;
    for (let j = -9; j <= 6; j += 3) box(p, '#3a4f60', 14 + base + 9, y + j, 1, 2);
    for (let fx = 16; fx < x; fx += 6) box(p, '#22303d', fx, y + 5, 2, 1);
    for (let s = 0; s < streaks; s++) box(p, '#5aa8ff', x - 7 - ((s * 3 + step * 2) % 5), y - 3 + s * 3, 5, 1);
    put(p, SOLDIER, x, y - 5 - step, dim ? GHOST : undefined);
  };
  lane(TOP, base, true, 0);
  lane(BOT, base * (1 + T.mobility.move[level - 1]), false, level);
};

/** 회수 장비: 끌어오는 고리가 넓어져 더 먼 조각까지 딸려 온다 */
const recovery: Scene = (p, level, t) => {
  lanes(p, level);
  const lane = (y: number, rx: number, dim: boolean): void => {
    ring(p, dim ? GHOST : '#5aa8ff', CX, y, rx, rx * 0.3, 1, dim ? 3 : 2);
    const k = clamp((t - 0.35) / 0.8);
    [-39, -28, -20, -10, 10, 20, 28, 39].forEach((dx, i) => {
      const pulled = Math.abs(dx) < rx;
      if (pulled && k >= 1) return;
      const left = pulled ? 1 - k * k : 1;
      const [x, yy] = [CX + dx * left, y + (i % 2 ? 3 : -3) * left];
      if (pulled && k > 0) box(p, '#2c5a92', x + Math.sign(dx) * 3, yy, 3, 1);
      put(p, SHARD, x - 1, yy - 1);
    });
    put(p, FRONT, CX - 4, y - 5, dim ? GHOST : undefined);
    if (t > 1.15 && t < 1.3) ring(p, '#ffffff', CX, y, 7, 6, 1, 2);
  };
  lane(TOP, 16, true);
  lane(BOT, 16 * (1 + T.recovery.magnet[level - 1]), false);
};

/** 대용량 탄창: 탄이 10발에서 12·14·16발로 늘고 더 빨리 찬다. 3단계는 장전 뒤 몰아 쏜다 */
const rapidReload: Scene = (p, level, t) => {
  lanes(p, level);
  const lane = (y: number, rounds: number, sec: number, dim: boolean): void => {
    box(p, dim ? GHOST : '#8a99a3', 20, y - 5, rounds * 4 + 3, 11);
    box(p, '#0d1620', 21, y - 4, rounds * 4 + 1, 9);
    const n = Math.min(rounds, Math.floor(clamp((t - 0.2) / sec) * rounds + 0.001));
    for (let i = 0; i < n; i++) {
      box(p, i === n - 1 && n < rounds ? '#ffffff' : dim ? '#8a7a5a' : '#ffb84a', 22 + i * 4, y - 3, 3, 5);
      box(p, dim ? '#6a5a3a' : '#d97f2e', 22 + i * 4, y + 2, 3, 2);
    }
  };
  const sec = 1.5 * T.rapidReload.reloadMul[level - 1];
  lane(TOP, 10, 1.5, true);
  lane(BOT, Math.round(10 * (1 + T.rapidReload.magazine[level - 1])), sec, false);
  if (T.rapidReload.surgeRate[level - 1] > 0 && t > 0.25 + sec) for (let i = 0; i < 3; i++) {
    const fx = 90 + ((t * 70 + i * 6) % 14);
    box(p, '#ffd27a', fx - 4, BOT - 4 + i * 4, 4, 1);
    box(p, '#ffffff', fx, BOT - 4 + i * 4, 4, 1);
  }
};

/** 고폭 장약: 폭발이 15·30·50% 넓어져 더 먼 적까지 휘말린다. 점선 고리가 원래 범위 */
const chainBlast: Scene = (p, level, t) => {
  halves(p, level);
  const side = (cx: number, r: number): void => {
    [10, 15.5, 17.5, 20, 10, 15.5, 17.5, 20].forEach((d, i) => {
      const a = (i * Math.PI) / 4 + 0.4;
      const caught = d < r + 1.5;
      if (caught && t > 0.64) return;
      put(p, ALIEN, cx + Math.cos(a) * d - 4, CY + Math.sin(a) * d - 3, caught && t > 0.5 ? '#ffffff' : undefined);
    });
    boom(p, cx, CY, r, (t - 0.5) / 0.8);
    ring(p, '#56636c', cx, CY, 13, 13, 1, 3);
    if (r > 13) ring(p, '#ffb84a', cx, CY, r, r, 1, 2);
  };
  side(SCENE_W / 4, 13);
  side((SCENE_W * 3) / 4, 13 * (1 + T.chainBlast.radius[level - 1]));
};

/** 화력 통제망: 지원 화기의 대기 막대가 12·24·36% 짧아져 먼저 쏜다 */
const gearCycle: Scene = (p, level, t) => {
  lanes(p, level);
  const full = 62;
  const lane = (y: number, mul: number, dim: boolean): void => {
    const len = Math.round(full * mul);
    for (let x = 22 + len; x < 20 + full; x += 3) {
      box(p, '#3a4f60', x, y - 3, 2, 1);
      box(p, '#3a4f60', x, y + 3, 2, 1);
    }
    box(p, dim ? GHOST : '#8a99a3', 19, y - 3, len + 2, 7);
    box(p, '#0d1620', 20, y - 2, len, 5);
    // 두 칸의 막대가 같은 빠르기로 찬다
    const since = t - 0.15 - (len / full) * 1.5;
    box(p, since >= 0 ? (dim ? '#b8c2c8' : '#ffffff') : dim ? '#8a7a5a' : '#ffb84a', 20, y - 2, len * clamp(((t - 0.15) / 1.5) * (full / len)), 5);
    // 다 차면 박격포가 쏜다
    box(p, '#56636c', 88, y + 4, 9, 2);
    box(p, dim ? GHOST : '#8a99a3', 91, y - 2, 4, 6);
    if (since >= 0 && since < 0.3) {
      box(p, '#fff0c8', 92, y - 5 - since * 26, 2, 4);
      if (since < 0.1) box(p, '#ffffff', 89, y - 5, 8, 4);
    }
  };
  lane(TOP, 1, true);
  lane(BOT, T.gearCycle.cooldownMul[level - 1], false);
};

/** 방탄판: 날아온 여덟 발 가운데 1·2·3발을 막아 낸다. 아래 붉은 칸이 맞은 수 */
const fieldAid: Scene = (p, level, t) => {
  lanes(p, level);
  const lane = (y: number, blocked: readonly number[], dim: boolean): void => {
    let [hits, hurt, spark] = [0, false, false];
    for (let i = 0; i < 8; i++) {
      const since = t - 0.06 - i * 0.22;
      const stop = blocked.includes(i) ? 31 : 22;
      if (since >= 0 && since < 0.2) {
        const x = 104 - (104 - stop) * (since / 0.2);
        box(p, '#8a4a9a', x + 4, y, 5, 1);
        box(p, '#e070ff', x, y - 1, 4, 2);
      } else if (since >= 0.2) {
        if (blocked.includes(i)) spark ||= since < 0.36;
        else {
          hits++;
          hurt ||= since < 0.32;
        }
      }
    }
    put(p, FRONT, 14, y - 5, hurt ? '#ff6668' : dim ? GHOST : undefined);
    if (blocked.length > 0) {
      box(p, '#e4e9e9', 26, y - 7, 2, 13);
      box(p, '#8a99a3', 28, y - 7, 1, 13);
    }
    if (spark) {
      box(p, '#ffffff', 29, y - 2, 4, 3);
      box(p, '#ffe08a', 33, y - 5, 2, 1);
      box(p, '#ffe08a', 33, y + 3, 2, 1);
    }
    for (let i = 0; i < 8; i++) box(p, i < hits ? '#ff6668' : '#22303d', 40 + i * 7, y + 9, 5, 3);
  };
  lane(TOP - 1, [], true);
  lane(BOT - 2, [[3], [2, 6], [1, 4, 7]][level - 1], false);
};

const BOOST_SCENES: Record<BoostId, Scene> = { pierce, fireRate, mobility, recovery, rapidReload, chainBlast, gearCycle, fieldAid };
const SCENES: Record<SceneId, Scene> = { ...SUPPORT_SCENES, ...BOOST_SCENES };

/** 장면 한 장. level 1~3, time 은 흐르는 시간(초) */
export function drawTacticScene(p: Pen, id: SceneId, level: number, time: number): void {
  ground(p);
  SCENES[id](p, Math.max(1, Math.min(3, level)), ((time % SCENE_LOOP) + SCENE_LOOP) % SCENE_LOOP);
}
