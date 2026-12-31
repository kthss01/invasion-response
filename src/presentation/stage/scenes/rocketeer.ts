// 로켓병 능력의 장면 (classes.ts 의 classId 'rocketeer'). 옛 중화기병의 로켓 갈래(id 는 heavy_* 그대로)와 새 유도탄 갈래.
// 광역 폭파 갈래는 터진 자리에 남는 것(넓은 고리, 두 자리, 밀려남, 여섯 발, 불길, 작은 폭발 여덟)으로,
// 대장갑 갈래는 날아가는 길(무리를 넘어 휘는 흰 연기 줄, 등 뒤의 불길, 같은 자리의 두 번째 폭발, 하늘에서 내리꽂힘, 세 갈래)로 가른다.
// 로켓은 뭉게 연기를 끌고 곧게, 유도탄은 가는 흰 줄을 남기며 휘어 큰 적(노란 표적)에게 간다.
import { INK, beat, blastAt, box, ease, easeOut, firingAt, foe, gunTip, hash, lerp, puff, pushArrow, ringAt, scorch, shockRing, smooth, sparks, targetMark, tracer, within, type SceneArt, type Stage } from '../stage';
import { LAUNCH_SMOKE, arrive, bend, launching, missile, pips, rocket, stepOf, type Spot } from '../weaponArt';

/** 부식 탄두의 산 (회복의 초록과 다른 누런 초록) */
const ACID = '#c3e04a';
const ACID_DEEP = '#6f9a2c';

/** 로켓이 떨어지는 무리 (오른쪽 가운데) */
const CLUSTER: readonly Spot[] = [[132, 47], [116, 50], [124, 58], [141, 56], [113, 66], [131, 68], [146, 66]];

// ─── 일제 포격 ───
const BARRAGE_HITS: readonly Spot[] = [[98, 52], [120, 72], [136, 44], [104, 76], [146, 64], [122, 56]];
const BARRAGE_ARC = [12, -7, 16, -11, 5, 9] as const;
const barrageAt = (j: number): number => 0.3 + j * 0.24;
/** [x, 발밑 y, 맞는 로켓 번호] */
const BARRAGE_FOES: readonly (readonly [number, number, number])[] = BARRAGE_HITS.flatMap(([x, y], j) => (j % 3 === 2 ? [[x, y + 3, j] as const] : [[x - 5, y + 4, j] as const, [x + 7, y - 1, j] as const])).sort((a, b) => a[1] - b[1]);

// ─── 부식 탄두 ───
const CORRODE = { hit: 0.7, x: 120, y: 58 };
/** [외형, x, 발밑 y, 쓰러지는 시각]. 뒤에 선 것부터 */
const CORRODE_FOES = [['chaser', 138, 50, 2.75], ['chaser', 110, 52, 1.7], ['brute', 125, 64, 2.45], ['chaser', 112, 74, 2], ['chaser', 140, 76, 3]] as const;
/** 산을 뒤집어쓴 적의 자리: 걸어오다 폭발에 조금 밀리고, 그 뒤로는 느릿하게 다가온다 */
function corrodedAt(f: (typeof CORRODE_FOES)[number], t: number): [number, number] {
  if (t < CORRODE.hit) return [f[1] - 5 * t, f[2]];
  const since = t - CORRODE.hit;
  const shove = easeOut(since / 0.3) * 0.3;
  return [f[1] - 5 * CORRODE.hit + (f[1] - CORRODE.x) * shove - Math.max(0, since - 0.6) * 3, f[2] + (f[2] - 6 - CORRODE.y) * shove];
}

/** 산 방울 표시 (검은 테) */
function acidDrop(s: Stage, x: number, y: number): void {
  const [cx, cy] = [Math.round(x), Math.round(y)];
  box(s, INK.dark, cx - 1, cy - 3, 3, 2);
  box(s, INK.dark, cx - 2, cy - 1, 5, 5);
  box(s, ACID, cx, cy - 2, 1, 1);
  box(s, ACID, cx - 1, cy, 3, 3);
  box(s, ACID_DEEP, cx + 1, cy + 2, 1, 1);
  box(s, INK.white, cx - 1, cy, 1, 1);
}

// ─── 충격 탄두 ───
const SHOCK = { hit: 0.7, x: 98, y: 56, loop: 3 };
/** 폭발 앞쪽의 둘은 쓰러지고 나머지는 밀려난다 */
const SHOCK_FOES: readonly Spot[] = [[118, 46], [132, 52], [106, 54], [120, 60], [110, 66], [134, 68], [124, 76]];
const shockDead = (i: number): boolean => i === 2 || i === 4;

export const ROCKETEER_SCENES: readonly SceneArt[] = [
  {
    // 로켓 발사기: 밀집한 무리에 로켓 한 발. 0.3초에 쏘고 0.75초에 터진다
    id: 'heavy_rocket_launcher',
    loop: 2.6,
    still: 0.95,
    draw(s, t) {
      const hit = 0.75;
      if (t > hit) scorch(s, 124, 58, 20, 0.5 * (1 - ease(t, 2.1, 2.6)));
      for (const [i, [x, y]] of CLUSTER.entries()) foe(s, x, y, t, { i, hitAt: hit + hash(i) * 0.06, push: [(x - 128) * 0.5, (y - 58) * 0.4] });
      arrive(s, CLUSTER, t, 2.6);
      s.soldier('rocketeer', 26, 64, t, { gun: 'carbine', act: launching(t, 0.3) });
      rocket(s, t, 0.3, hit, 122, 57);
      puff(s, 20, 54, 5, ease(t, 0.3, 0.9), LAUNCH_SMOKE); // 뒤로 빠지는 발사 연기
      blastAt(s, 124, 58, 32, ease(t, hit, hit + 0.85));
    },
  },
  {
    // 광역 탄두: 원래 반경(회색 점선)보다 넓게 터져, 고리 밖에 있던 적까지 쓰러진다
    id: 'heavy_wide_blast',
    loop: 3,
    still: 1.2,
    draw(s, t) {
      const [fire, hit] = [0.6, 1];
      const [cx, cy, was, now] = [122, 56, 19, 31];
      const spots: readonly Spot[] = [[108, 40], [138, 42], [116, 58], [128, 60], [149, 62], [96, 64], [122, 68], [124, 86]];
      if (t > hit) scorch(s, cx, cy, 30, 0.5 * (1 - ease(t, 2.4, 2.9)));
      if (t < hit + 0.1) {
        // 원래 반경과, 거기서 넓어지는 새 반경
        ringAt(s, INK.steel, cx, cy, was, 1, 3);
        const r = lerp(was, now, easeOut(ease(t, 0.1, 0.5)));
        ringAt(s, INK.fire, cx, cy, r, t < 0.5 ? 2 : 1, 2);
        for (let i = 0; i < 4; i++) {
          const a = Math.PI / 4 + (i * Math.PI) / 2;
          pushArrow(s, cx + Math.cos(a) * was, cy + Math.sin(a) * was, Math.cos(a), Math.sin(a), ease(t, 0.1, 0.6), INK.fire);
        }
      }
      for (const [i, [x, y]] of spots.entries()) foe(s, x + 6, y, t, { i, hitAt: hit + 0.03 + Math.hypot(x - cx, y - 6 - cy) * 0.003, push: [(x - cx) * 0.4, (y - 6 - cy) * 0.4] });
      arrive(s, spots.map(([x, y]) => [x + 6, y] as const), t, 3);
      s.soldier('rocketeer', 26, 64, t, { gun: 'carbine', act: launching(t, fire) });
      rocket(s, t, fire, hit, cx - 2, cy);
      puff(s, 20, 54, 5, ease(t, fire, fire + 0.6), LAUNCH_SMOKE);
      blastAt(s, cx, cy, 44, ease(t, hit, hit + 0.95));
      // 불덩이 위에 원래 반경을 다시 찍어, 얼마나 넘쳤는지 보인다
      if (within(t, hit, hit + 0.75)) {
        ringAt(s, INK.dark, cx, cy, was, 2, 3);
        ringAt(s, INK.white, cx, cy, was, 1, 3);
      }
    },
  },
  {
    // 예비 로켓: 첫 발은 가장 몰린 자리에, 둘째 발은 그 폭발 밖의 다음 무리에 떨어진다
    id: 'heavy_extra_rocket',
    loop: 2.8,
    still: 1.08,
    draw(s, t) {
      const first: readonly Spot[] = [[116, 64], [104, 68], [124, 72], [110, 76], [98, 80]];
      const second: readonly Spot[] = [[140, 38], [128, 40], [146, 46], [134, 48]];
      const [hitA, hitB] = [0.72, 0.98];
      if (t > hitA) scorch(s, 110, 68, 17, 0.5 * (1 - ease(t, 2.3, 2.8)));
      if (t > hitB) scorch(s, 137, 38, 15, 0.5 * (1 - ease(t, 2.3, 2.8)));
      for (const [i, [x, y]] of second.entries()) foe(s, x + 5, y, t, { i: i + 5, hitAt: hitB + i * 0.02, push: [(x - 137) * 0.6, (y - 44) * 0.5] });
      for (const [i, [x, y]] of first.entries()) foe(s, x + 4, y, t, { i, hitAt: hitA + i * 0.02, push: [(x - 110) * 0.5, (y - 72) * 0.5] });
      arrive(s, [...first, ...second].map(([x, y]) => [x + 4, y] as const), t, 2.8);
      s.soldier('rocketeer', 26, 60, t, { gun: 'carbine', act: launching(t, 0.3) ?? launching(t, 0.5) });
      rocket(s, t, 0.3, hitA, 108, 66, -4, 40, 47);
      rocket(s, t, 0.5, hitB, 136, 38, 5, 40, 47);
      puff(s, 20, 50, 5, ease(t, 0.3, 0.8), LAUNCH_SMOKE);
      puff(s, 17, 53, 5, ease(t, 0.5, 1.1), LAUNCH_SMOKE);
      blastAt(s, 110, 66, 27, ease(t, hitA, hitA + 0.8));
      blastAt(s, 137, 38, 25, ease(t, hitB, hitB + 0.8));
    },
  },
  {
    // 부식 탄두: 로켓에서 살아남은 적이 산을 뒤집어쓰고, 뒤이은 사격에 금세 녹아내린다
    id: 'heavy_corrode',
    loop: 3.5,
    still: 1.62,
    draw(s, t) {
      const { hit, x: cx, y: cy } = CORRODE;
      const soaked = t >= hit + 0.25;
      if (t > hit) {
        // 산 웅덩이와 끓는 방울
        const left = 1 - ease(t, 3, 3.4);
        s.globalAlpha = 0.34 * left;
        s.disc(ACID_DEEP, cx + 4, cy + 6, 27 * easeOut(ease(t, hit, hit + 0.4)));
        s.globalAlpha = left;
        if (soaked) {
          ringAt(s, ACID_DEEP, cx + 4, cy + 6, 27, 1, 4);
          for (let i = 0; i < 9; i++) {
            const k = beat(t, 0.7, hash(i + 5) * 0.7);
            if (k < 0.6) box(s, k < 0.3 ? ACID : INK.white, cx + 4 + (hash(i) - 0.5) * 44, cy + 6 + (hash(i + 20) - 0.5) * 36 - k * 4, k < 0.3 ? 2 : 1, 1);
          }
        }
        s.globalAlpha = 1;
      }
      const [mx, my] = gunTip(26, 64, 'rifle');
      for (const [i, f] of CORRODE_FOES.entries()) {
        const [look, , , dieAt] = f;
        const [x, y] = corrodedAt(f, t);
        const since = t - hit;
        if (t < hit) s.alien(look, x, y, { act: 'move', k: stepOf(i, t) });
        else if (t < dieAt) s.alien(look, x, y, { act: since < 0.25 ? 'hurt' : 'move', k: since < 0.25 ? 0 : stepOf(i, t * 0.5), flash: since < 0.08 || (t > dieAt - 0.3 && beat(t, 0.16) < 0.3) });
        else if (t < dieAt + 0.45) s.alien(look, x, y, { act: 'die', k: (t - dieAt) / 0.45, flash: t < dieAt + 0.08 });
        if (soaked && t < dieAt) {
          // 몸에서 흘러내리는 산과 머리 위의 방울
          const tall = look === 'brute' ? 26 : 18;
          for (let j = 0; j < 4; j++) {
            const k = beat(t, 0.55, j * 0.14 + i * 0.1);
            box(s, k < 0.7 ? ACID : ACID_DEEP, x - 5 + j * 3, y - tall + 4 + k * (tall - 5), 1, 2);
          }
          acidDrop(s, x, y - tall - 5);
        }
        sparks(s, x, y - 7, ease(t, dieAt, dieAt + 0.4), ACID, 8, 10);
      }
      arrive(s, CORRODE_FOES.filter((f) => f[0] === 'chaser').map((f) => [f[1], f[2]] as const), t, 3.5, 5);
      arrive(s, CORRODE_FOES.filter((f) => f[0] === 'brute').map((f) => [f[1], f[2]] as const), t, 3.5, 5, 'brute');
      const firing = firingAt(t, 1.4, 3, 0.1);
      s.soldier('rocketeer', 26, 64, t, { gun: 'carbine', firing, act: launching(t, 0.3) });
      rocket(s, t, 0.3, hit, cx - 2, cy);
      puff(s, 20, 54, 5, ease(t, 0.3, 0.9), LAUNCH_SMOKE);
      blastAt(s, cx, cy, 25, ease(t, hit, hit + 0.7));
      for (let i = 0; i < 4; i++) puff(s, cx + (hash(i + 3) - 0.5) * 34, cy + (hash(i + 8) - 0.5) * 20, 7, ease(t, hit + 0.1 + i * 0.05, hit + 0.9 + i * 0.05), ACID_DEEP);
      // 카빈: 가까운 적부터 차례로
      const order = [...CORRODE_FOES].sort((a, b) => a[3] - b[3]);
      for (let n = 0; 1.4 + n * 0.1 < 3; n++) {
        const at = 1.4 + n * 0.1;
        const f = order.find((o) => o[3] > at + 0.04) ?? order[order.length - 1];
        const [x, y] = corrodedAt(f, at + 0.15);
        tracer(s, mx, my, x, y - 7 + (hash(n) - 0.5) * 5, (t - at) / 0.2, 'conventional', 8);
      }
    },
  },
  {
    // 충격 탄두: 폭발이 둘레의 적을 바깥으로 밀어낸다. 밀려난 적은 한참 뒤에야 다시 몰려온다
    id: 'heavy_shockwave',
    loop: SHOCK.loop,
    still: 0.98,
    draw(s, t) {
      const { hit, x: cx, y: cy, loop } = SHOCK;
      if (t > hit) scorch(s, cx, cy + 2, 16, 0.5 * (1 - ease(t, 2.4, 2.9)));
      for (const [i, [x, y]] of SHOCK_FOES.entries()) {
        const [sx, sy] = [x - 4 * hit, y];
        if (shockDead(i)) {
          foe(s, x, y, t, { i, speed: 4, hitAt: hit + 0.02, push: [(sx - cx) * 0.6, (sy - 6 - cy) * 0.6] });
          continue;
        }
        if (t < hit) {
          s.alien('chaser', x - 4 * t, y, { act: 'move', k: stepOf(i, t) });
          continue;
        }
        // 폭발 가운데에서 멀어지는 쪽으로 밀린다. 가까울수록 멀리
        const d = Math.hypot(sx - cx, sy - 6 - cy) || 1;
        const far = 34 - d * 0.35;
        const [px, py] = [((sx - cx) / d) * far, ((sy - 6 - cy) / d) * far * 0.7];
        const since = t - hit;
        const back = smooth(ease(t, hit + 0.9, loop));
        const shove = easeOut(since / 0.35);
        s.alien('chaser', lerp(sx + px * shove, x, back), lerp(sy + py * shove, y, back), { act: since < 0.5 ? 'hurt' : 'move', k: since < 0.5 ? 0 : stepOf(i, t - loop), flash: since < 0.1 });
        pushArrow(s, sx + px * 0.35, sy - 8 + py * 0.35, px, py, ease(t, hit + 0.02, hit + 0.6), INK.white);
      }
      // 쓰러진 둘의 자리만 다음 무리가 채운다 (번호를 맞추려고 나머지는 화면 밖에 둔다)
      arrive(s, SHOCK_FOES.map((p, i) => (shockDead(i) ? p : ([-90, 60] as const))), t, loop, 4);
      s.soldier('rocketeer', 26, 64, t, { gun: 'carbine', act: launching(t, 0.3) });
      rocket(s, t, 0.3, hit, cx - 2, cy);
      puff(s, 20, 54, 5, ease(t, 0.3, 0.9), LAUNCH_SMOKE);
      blastAt(s, cx, cy, 24, ease(t, hit, hit + 0.75));
      shockRing(s, INK.fireCore, cx, cy, 50, ease(t, hit, hit + 0.6));
      shockRing(s, INK.white, cx, cy, 38, ease(t, hit + 0.08, hit + 0.6));
    },
  },
  {
    // 일제 포격: 1.5초 동안 로켓 여섯 발이 잇달아 나가 몰려든 무리 전체를 덮는다
    id: 'heavy_barrage',
    loop: 3.6,
    still: 1.6,
    draw(s, t) {
      const flight = 0.42;
      for (const [j, [x, y]] of BARRAGE_HITS.entries()) if (t > barrageAt(j) + flight) scorch(s, x, y, 13, 0.5 * (1 - ease(t, 3, 3.5)));
      for (const [i, [x, y, j]] of BARRAGE_FOES.entries()) {
        const hitAt = barrageAt(j) + flight + 0.02;
        foe(s, x + 6 * hitAt, y, t, { i, hitAt, push: [(x - BARRAGE_HITS[j][0]) * 1.2, (y - 6 - BARRAGE_HITS[j][1]) * 1.2] });
      }
      arrive(s, BARRAGE_FOES.map(([x, y, j]) => [x + 6 * (barrageAt(j) + flight + 0.02), y] as const), t, 3.6);
      let act: ReturnType<typeof launching> = null;
      for (let j = 0; j < 6; j++) act = within(t, barrageAt(j), barrageAt(j) + 0.2) ? { kind: 'rocket', k: ease(t, barrageAt(j), barrageAt(j) + 0.2) } : act;
      s.soldier('rocketeer', 24, 62, t, { gun: 'carbine', act });
      for (const [j, [x, y]] of BARRAGE_HITS.entries()) {
        const at = barrageAt(j);
        puff(s, 18 - (j % 2) * 3, 52 + (j % 3) * 2, 5, ease(t, at, at + 0.6), LAUNCH_SMOKE);
        rocket(s, t, at, at + flight, x, y, BARRAGE_ARC[j], 38, 49);
        blastAt(s, x, y, 23, ease(t, at + flight, at + flight + 0.95));
      }
    },
  },
  {
    // 화력 폭풍: 폭발 자리에 불길이 남아, 뒤따라 들어오는 적이 타 쓰러진다
    id: 'heavy_firestorm',
    loop: 3.8,
    still: 1.82,
    draw(s, t) {
      const [hit, out] = [0.65, 3.3];
      const [cx, cy] = [112, 60];
      const first: readonly Spot[] = [[118, 54], [104, 58], [124, 64], [110, 68]];
      /** 뒤따라 뛰어드는 무리: [t = 0 의 x, 발밑 y] */
      const late: readonly Spot[] = [[172, 56], [158, 62], [200, 66], [186, 60]];
      if (t > hit) scorch(s, cx, cy, 22, 0.55 * (1 - ease(t, 3.3, 3.8)));
      if (within(t, hit + 0.15, out)) s.fire(cx, cy, 23, t, out - t);
      for (const [i, [x, y]] of first.entries()) foe(s, x + 4, y, t, { i, hitAt: hit + i * 0.02, push: [(x - cx) * 0.6, (y - 6 - cy) * 0.6] });
      const burnt: [number, number, number][] = [];
      for (const [i, [x, y]] of [...late].sort((a, b) => a[1] - b[1]).entries()) {
        const hitAt = (x - (cx + 14)) / 26;
        const at = foe(s, x, y, t, { i: i + 4, speed: 26, hitAt, push: [-5, 0] });
        burnt.push([at.x, at.ground, hitAt]);
      }
      arrive(s, first.map(([x, y]) => [x + 4, y] as const), t, 3.8);
      s.soldier('rocketeer', 26, 64, t, { gun: 'carbine', act: launching(t, 0.25) });
      rocket(s, t, 0.25, hit, cx - 2, cy);
      puff(s, 20, 54, 5, ease(t, 0.25, 0.85), LAUNCH_SMOKE);
      blastAt(s, cx, cy, 30, ease(t, hit, hit + 0.85));
      // 불에 들어선 적에게 옮겨 붙는 불꽃
      for (const [x, y, hitAt] of burnt) {
        const k = ease(t, hitAt - 0.1, hitAt + 0.5);
        if (k <= 0 || k >= 1) continue;
        for (let j = 0; j < 3; j++) {
          const h = 4 + ((Math.floor(t * 14) + j) % 3) * 2;
          box(s, INK.fire, x - 4 + j * 3, y - 8 - h, 2, h);
          box(s, INK.fireCore, x - 4 + j * 3, y - 8 - (h >> 1), 1, h >> 1);
        }
        sparks(s, x, y - 10, k, INK.fire, 6, 8);
      }
    },
  },
  {
    // 유도탄: 앞을 막는 무리를 넘어 가장 큰 적(노란 표적)을 쫓아가 꽂힌다. 무리는 건드리지 않는다
    id: 'rocketeer_guided',
    loop: 3,
    still: 1.02,
    draw(s, t) {
      const [at, hit] = [0.4, 1.15];
      const mob: readonly Spot[] = [[100, 46], [84, 50], [96, 57], [80, 64], [104, 67], [92, 73]];
      const [bx, bg] = [138, 62];
      const [tx, ty] = [bx - 3 * hit, bg - 14];
      if (t > hit) scorch(s, tx, bg - 2, 14, 0.5 * (1 - ease(t, 2.4, 2.9)));
      for (const [i, [x, y]] of mob.entries()) if (y < bg) foe(s, x, y, t, { i, speed: 3 });
      const big = foe(s, bx, bg, t, { look: 'brute', i: 9, speed: 3, hitAt: hit, push: [7, 0] });
      for (const [i, [x, y]] of mob.entries()) if (y >= bg) foe(s, x, y, t, { i, speed: 3 });
      arrive(s, [[bx, bg]], t, 3, 3, 'brute');
      s.soldier('rocketeer', 26, 64, t, { gun: 'carbine', act: launching(t, at) });
      puff(s, 20, 54, 5, ease(t, at, at + 0.6), LAUNCH_SMOKE);
      if (t < hit && big.alive) targetMark(s, big.x, big.ground - 13, 12, t);
      missile(s, t, at, hit, bend(40, 51, 84, -10, tx, ty));
      blastAt(s, tx, ty + 2, 22, ease(t, hit, hit + 0.7));
    },
  },
  {
    // 벌집 로켓: 작은 로켓 여덟 발이 잇달아 나가 저마다 다른 적을 찾아간다. 작은 폭발 여덟
    id: 'rocketeer_swarm',
    loop: 3,
    still: 0.98,
    draw(s, t) {
      const targets: readonly Spot[] = [[94, 44], [140, 46], [116, 53], [150, 60], [98, 65], [128, 69], [110, 79], [144, 81]];
      /** 쏘는 순서 (가까운 적부터 번갈아 위아래) */
      const order = [0, 4, 2, 6, 5, 1, 3, 7];
      const [flight, speed] = [0.55, 5];
      const at = (j: number): number => 0.35 + j * 0.08;
      for (const [i, [x, y]] of targets.entries()) {
        const hitAt = at(order.indexOf(i)) + flight;
        if (t > hitAt) scorch(s, x, y - 2, 6, 0.45 * (1 - ease(t, 2.4, 2.9)));
        foe(s, x + speed * hitAt, y, t, { i, speed, hitAt, push: [5, 0] });
      }
      arrive(s, targets.map(([x, y], i) => [x + speed * (at(order.indexOf(i)) + flight), y] as const), t, 3, speed);
      let act: ReturnType<typeof launching> = null;
      for (let j = 0; j < 8; j++) act = within(t, at(j), at(j) + 0.1) ? { kind: 'rocket', k: ease(t, at(j), at(j) + 0.1) } : act;
      s.soldier('rocketeer', 26, 64, t, { gun: 'carbine', act });
      for (const [j, i] of order.entries()) {
        const [x, y] = targets[i];
        const up = y - 7 < 55 ? -1 : 1;
        puff(s, 19 - (j % 3) * 2, 52 + (j % 2) * 3, 4, ease(t, at(j), at(j) + 0.5), LAUNCH_SMOKE);
        missile(s, t, at(j), at(j) + flight, bend(40, 50, lerp(40, x, 0.3), 50 + up * (16 + hash(j + 2) * 22), x, y - 7), 0, 0.35);
        blastAt(s, x, y - 7, 11, ease(t, at(j) + flight, at(j) + flight + 0.5));
      }
    },
  },
  {
    // 후폭풍: 로켓을 쏘는 순간 등 뒤로 뿜는 불길이 뒤에 붙은 적을 날려 보낸다
    id: 'rocketeer_backblast',
    loop: 2.8,
    still: 0.68,
    draw(s, t) {
      const [x, g, at, hit] = [78, 62, 0.5, 0.82];
      const front: readonly Spot[] = [[130, 52], [140, 60], [128, 68]];
      /** 등 뒤에서 덤비는 적 (오른쪽으로 걸어온다) */
      const behind: readonly Spot[] = [[44, 50], [56, 55], [48, 64], [58, 72]];
      if (t > hit) scorch(s, 132, 58, 13, 0.5 * (1 - ease(t, 2.2, 2.7)));
      if (t > at) scorch(s, x - 30, g - 4, 16, 0.4 * (1 - ease(t, 2.2, 2.7)));
      for (const [i, [px, py]] of front.entries()) foe(s, px + 3, py, t, { i, hitAt: hit + 0.02 + i * 0.02, push: [(px - 132) * 0.6 + 4, (py - 60) * 0.5] });
      arrive(s, front.map(([px, py]) => [px + 3, py] as const), t, 2.8);
      const blown: (readonly [number, number, number, number])[] = [];
      for (const [i, [px, py]] of behind.entries()) {
        const far = 26 + (i % 2) * 8;
        const f = foe(s, px, py, t, { i: i + 4, dir: 0, speed: -8, hitAt: at + 0.03, kill: i % 2 === 0, push: [-far, (py - 61) * 0.7], stun: 1.3 });
        blown.push([f.x, f.ground, -far, (py - 61) * 0.7]);
      }
      // 쓰러진 둘의 자리는 왼쪽에서 다시 걸어 들어온다
      const k = ease(t, 2.35, 2.8);
      if (k > 0) {
        s.globalAlpha = k;
        for (const [i, [px, py]] of behind.entries()) if (i % 2 === 0) s.alien('chaser', px - 8 * (2.8 - t), py, { act: 'move', k: stepOf(i + 4, t - 2.8), dir: 0 });
        s.globalAlpha = 1;
      }
      s.soldier('rocketeer', x, g, t, { gun: 'carbine', act: launching(t, at) });
      // 등 뒤로 뿜는 불길과 그 범위
      if (within(t, at, at + 0.4)) {
        s.flame(x - 8, g - 12, Math.PI, 44, 0.6, t);
        s.globalAlpha = 0.6 * (1 - ease(t, at, at + 0.4));
        for (const side of [-1, 1]) for (let d = 10; d < 46; d += 4) box(s, INK.white, x - 8 - Math.cos(0.75) * d, g - 12 + side * Math.sin(0.75) * d, 2, 1);
        s.globalAlpha = 1;
      }
      for (let i = 0; i < 3; i++) puff(s, x - 16 - i * 10, g - 12 + (i - 1) * 5, 6, ease(t, at + 0.2 + i * 0.05, at + 1 + i * 0.05), LAUNCH_SMOKE);
      for (const [fx, fy, dx, dy] of blown) pushArrow(s, fx + 4, fy - 9, dx, dy, ease(t, at + 0.03, at + 0.55), INK.fireCore);
      rocket(s, t, at, hit, 130, 58, 0, x + 14, g - 13);
      blastAt(s, 132, 58, 22, ease(t, hit, hit + 0.7));
    },
  },
  {
    // 이중 탄두: 터진 자리에 박힌 둘째 탄두가 잠시 뒤 한 번 더 터진다. 첫 폭발을 버틴 큰 적이 그때 쓰러진다
    id: 'rocketeer_tandem',
    loop: 3,
    still: 1.44,
    draw(s, t) {
      const [fire, hitA, hitB] = [0.3, 0.7, 1.3];
      const [cx, cy] = [118, 56];
      const small: readonly Spot[] = [[106, 46], [131, 48], [102, 60], [135, 64], [114, 76]];
      if (t > hitA) scorch(s, cx, cy + 2, 18, 0.5 * (1 - ease(t, 2.4, 2.9)));
      if (within(t, hitA + 0.12, hitB)) {
        // 박힌 둘째 탄두: 붉게 깜박이고 고리가 조여든다
        const k = ease(t, hitA + 0.12, hitB);
        ringAt(s, INK.risk, cx, cy + 2, lerp(22, 5, k), 2, 2);
        box(s, INK.dark, cx - 2, cy, 5, 5);
        box(s, beat(t, 0.16) < 0.5 ? INK.white : INK.risk, cx - 1, cy + 1, 3, 3);
      }
      for (const [i, [x, y]] of small.entries()) if (y < 66) foe(s, x + 4, y, t, { i, hitAt: hitA + 0.02 + i * 0.01, push: [(x - cx) * 0.6, (y - 6 - cy) * 0.6] });
      // 큰 적: 첫 폭발에 움찔하고 둘째 폭발에 쓰러진다
      const bx = 124 - 4 * Math.min(t, hitA);
      if (t < hitA) s.alien('brute', bx, 66, { act: 'move', k: stepOf(7, t) });
      else if (t < hitB) s.alien('brute', bx + 3 * easeOut((t - hitA) / 0.3), 66, { act: t < hitA + 0.3 ? 'hurt' : 'move', k: 0, flash: t < hitA + 0.08 || (t > hitB - 0.3 && beat(t, 0.14) < 0.4) });
      else if (t < hitB + 0.45) s.alien('brute', bx + 3 + 7 * easeOut((t - hitB) / 0.3), 66, { act: 'die', k: (t - hitB) / 0.45, flash: t < hitB + 0.08 });
      for (const [i, [x, y]] of small.entries()) if (y >= 66) foe(s, x + 4, y, t, { i, hitAt: hitA + 0.02 + i * 0.01, push: [(x - cx) * 0.6, (y - 6 - cy) * 0.6] });
      arrive(s, small.map(([x, y]) => [x + 4, y] as const), t, 3);
      arrive(s, [[124, 66]], t, 3, 4, 'brute');
      s.soldier('rocketeer', 26, 64, t, { gun: 'carbine', act: launching(t, fire) });
      rocket(s, t, fire, hitA, cx - 2, cy);
      puff(s, 20, 54, 5, ease(t, fire, fire + 0.6), LAUNCH_SMOKE);
      blastAt(s, cx, cy, 25, ease(t, hitA, hitA + 0.6));
      blastAt(s, cx, cy, 31, ease(t, hitB, hitB + 0.85));
      shockRing(s, INK.fireCore, cx, cy, 42, ease(t, hitB, hitB + 0.5));
      // 폭발 위의 두 칸: 첫째, 둘째
      if (within(t, hitA, hitB + 0.9)) pips(s, cx, cy - 41, t >= hitB ? 2 : 1, 2, t >= hitB && t < hitB + 0.15 ? INK.white : INK.fire, 4);
    },
  },
  {
    // 상공 강습탄: 큰 미사일이 하늘로 솟구쳤다가, 조여드는 붉은 고리 가운데의 정예 머리 위로 내리꽂힌다
    id: 'rocketeer_top_attack',
    loop: 3.4,
    still: 1.3,
    draw(s, t) {
      const [fire, up, down, hit] = [0.3, 0.72, 1.02, 1.4];
      const [ex, eg] = [124, 68];
      const mob: readonly Spot[] = [[108, 52], [140, 54], [104, 72], [142, 76]];
      if (t > hit) scorch(s, ex, eg - 4, 24, 0.55 * (1 - ease(t, 2.8, 3.3)));
      if (within(t, 0.5, hit)) {
        // 조준 고리와 떨어질 자리의 그림자
        const k = ease(t, 0.5, hit - 0.1);
        ringAt(s, INK.dark, ex, eg - 4, lerp(30, 12, k) + 1, 2, 2);
        ringAt(s, INK.risk, ex, eg - 5, lerp(30, 12, k), 2, 2);
        s.globalAlpha = 0.2 + 0.3 * ease(t, down, hit);
        s.disc(INK.dark, ex, eg - 3, 4 + 8 * ease(t, down, hit));
        s.globalAlpha = 1;
      }
      for (const [i, [x, y]] of mob.entries()) if (y < eg) foe(s, x + 3 * hit, y, t, { i, speed: 3, hitAt: hit + 0.03, push: [(x - ex) * 0.7, (y - eg) * 0.7] });
      const elite = foe(s, ex + 2 * hit, eg, t, { look: 'brute', elite: true, i: 9, speed: 2, hitAt: hit, push: [5, 0] });
      for (const [i, [x, y]] of mob.entries()) if (y >= eg) foe(s, x + 3 * hit, y, t, { i, speed: 3, hitAt: hit + 0.03, push: [(x - ex) * 0.7, (y - eg) * 0.7] });
      arrive(s, mob.map(([x, y]) => [x + 3 * hit, y] as const), t, 3.4, 3);
      arrive(s, [[ex + 2 * hit, eg]], t, 3.4, 2, 'brute');
      s.soldier('rocketeer', 26, 66, t, { gun: 'carbine', act: launching(t, fire), aimX: 0.8, aimY: within(t, 0.1, 1) ? -0.6 : 0 });
      puff(s, 19, 58, 6, ease(t, fire, fire + 0.7), LAUNCH_SMOKE);
      if (t < hit && t > 0.5 && elite.alive) targetMark(s, elite.x, elite.ground - 14, 13, t, INK.risk);
      missile(s, t, fire, up, (k) => [lerp(40, 60, k), lerp(52, -12, smooth(k) * 0.4 + k * 0.6)], 2, 0.6);
      missile(s, t, down, hit, (k) => [lerp(ex - 5, ex, k), lerp(-12, eg - 12, k * k * 0.5 + k * 0.5)], 2, 0.3);
      blastAt(s, ex, eg - 8, 38, ease(t, hit, hit + 0.95));
      shockRing(s, INK.fireCore, ex, eg - 6, 50, ease(t, hit, hit + 0.55));
    },
  },
  {
    // 삼중 유도: 유도탄 세 발이 저마다 다른 큰 적(노란 표적 셋)을 골라 위, 가운데, 아래로 갈라져 간다
    id: 'rocketeer_triple_guided',
    loop: 3.2,
    still: 1.22,
    draw(s, t) {
      const flight = 0.75;
      const at = (j: number): number => 0.35 + j * 0.15;
      const bigs: readonly Spot[] = [[136, 44], [150, 64], [132, 84]];
      const pulls: readonly Spot[] = [[80, -14], [98, 40], [70, 104]];
      const mob: readonly Spot[] = [[96, 50], [84, 58], [100, 66], [88, 76]];
      const marks: (() => void)[] = [];
      const draws: [number, () => void][] = mob.map(([x, y], i) => [y, () => void foe(s, x, y, t, { i, speed: 3 })]);
      for (const [j, [x, y]] of bigs.entries()) {
        const hitAt = at(j) + flight;
        if (t > hitAt) scorch(s, x - 3 * hitAt, y - 2, 12, 0.5 * (1 - ease(t, 2.6, 3.1)));
        draws.push([y, () => {
          const f = foe(s, x, y, t, { look: 'brute', i: j + 6, speed: 3, hitAt, push: [7, 0] });
          if (t < hitAt && f.alive) marks.push(() => targetMark(s, f.x, f.ground - 13, 11, t + j * 0.17));
        }]);
      }
      for (const [, draw] of draws.sort((a, b) => a[0] - b[0])) draw();
      arrive(s, bigs, t, 3.2, 3, 'brute');
      let act: ReturnType<typeof launching> = null;
      for (let j = 0; j < 3; j++) act = launching(t, at(j)) ?? act;
      s.soldier('rocketeer', 26, 64, t, { gun: 'carbine', act });
      for (const draw of marks) draw();
      for (const [j, [x, y]] of bigs.entries()) {
        const [tx, ty] = [x - 3 * (at(j) + flight), y - 14];
        puff(s, 20 - j * 2, 53 + j * 2, 5, ease(t, at(j), at(j) + 0.6), LAUNCH_SMOKE);
        missile(s, t, at(j), at(j) + flight, bend(40, 51, pulls[j][0], pulls[j][1], tx, ty));
        blastAt(s, tx, ty + 2, 19, ease(t, at(j) + flight, at(j) + flight + 0.7));
      }
    },
  },
];
