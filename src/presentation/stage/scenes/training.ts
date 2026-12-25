// 장교 훈련소 과정의 장면 (research.ts 의 training_*). 전장이 아니라 기지 안이므로 hall 바닥을 쓴다.
// 가르치는 장교가 한쪽에 서고, 과정이 바꾸는 것(달력, 계급장, 출혈 눈금, 경험치 기둥, 의지의 불꽃, 능력 칸)을 크게 보여 준다.
import { CLASS_COLORS } from '../../../content/visuals';
import { INK, beat, box, cellsBar, chevrons, ease, easeOut, hall, hash, healCross, lerp, line, link, ringAt, shockRing, within, type SceneArt, type Stage } from '../stage';

/** 벽의 달력 칸: 남은 작전 수. off 번째부터는 지워진 칸이다 */
function days(s: Stage, x: number, y: number, n: number, off: number, struck = 0): void {
  box(s, INK.dark, x - 2, y - 2, n * 9 + 3, 12);
  for (let i = 0; i < n; i++) {
    box(s, i < off ? '#c9ced6' : '#3a4654', x + i * 9, y, 8, 8);
    box(s, i < off ? INK.risk : '#2b3541', x + i * 9, y, 8, 2);
  }
  if (struck > 0) {
    // 줄어든 하루에 초록 가위표
    const cx = x + off * 9;
    for (let i = 0; i < Math.round(struck * 7); i++) {
      box(s, INK.safe, cx + i, y + 1 + i, 2, 1);
      box(s, INK.safe, cx + 6 - i, y + 1 + i, 2, 1);
    }
  }
}

/** 벽에 건 판: 어두운 바탕과 밝은 테 */
function board(s: Stage, x: number, y: number, w: number, h: number): void {
  box(s, INK.dark, x - 1, y - 1, w + 2, h + 2);
  box(s, '#4d5a66', x, y, w, h);
  box(s, '#0d1a24', x + 1, y + 1, w - 2, h - 2);
}

/** 작은 가위표 (지도 위의 처치 표식) */
function cross(s: Stage, x: number, y: number, color: string): void {
  for (let i = -2; i <= 2; i++) {
    box(s, INK.dark, x + i - 1, y + i - 1, 3, 3);
    box(s, INK.dark, x + i - 1, y - i - 1, 3, 3);
  }
  for (let i = -2; i <= 2; i++) {
    box(s, color, x + i, y + i, 1, 1);
    box(s, color, x + i, y - i, 1, 1);
  }
}

/** 의지의 불꽃: base 에서 위로 h 만큼. lean 은 끝이 옆으로 쏠린 양, steady 면 흰 심이 선다 */
function flame(s: Stage, x: number, base: number, h: number, lean: number, steady: boolean): void {
  const width = (k: number): number => (k < 0.25 ? 4 + k * 12 : Math.max(1, Math.round(7 * (1 - (k - 0.25) / 0.75))));
  for (const [pad, color, from, to] of [[1, INK.dark, 0, 1], [0, INK.fire, 0, 1], [-1, INK.fireCore, 0.08, 0.7], [-2, INK.white, 0.12, steady ? 0.5 : 0]] as const) {
    for (let j = Math.round(h * from); j < h * to; j++) {
      const k = j / h;
      const w = width(k) + pad * 2;
      if (w > 0) box(s, color, Math.round(x + lean * k * k - w / 2), base - j - (pad > 0 ? 1 : 0), w, pad > 0 ? 3 : 1);
    }
  }
}

/** 초록 "+2" (의지가 더 오른다) */
function plusTwo(s: Stage, x: number, y: number): void {
  box(s, INK.dark, x - 1, y - 1, 13, 9);
  box(s, INK.safe, x, y + 3, 5, 1);
  box(s, INK.safe, x + 2, y + 1, 1, 5);
  for (const [dx, dy, w] of [[7, 0, 4], [10, 1, 1], [10, 2, 1], [7, 3, 4], [7, 4, 1], [7, 5, 1], [7, 6, 4]] as const) box(s, INK.safe, x + dx, y + dy, w, 1);
}

/** 능력 칸 하나: lit 켜짐, flash 방금 바뀜, 그 밖에는 빈 칸 */
function slot(s: Stage, x: number, y: number, state: 'lit' | 'flash' | 'empty' | 'blink'): void {
  box(s, INK.dark, x - 1, y - 1, 15, 11);
  if (state === 'flash') box(s, INK.white, x, y, 13, 9);
  else if (state === 'lit') {
    box(s, INK.ally, x, y, 13, 9);
    box(s, INK.allyLight, x, y, 13, 2);
    box(s, INK.white, x + 2, y + 3, 3, 3);
    box(s, '#2c5a92', x + 7, y + 4, 4, 1);
    box(s, '#2c5a92', x + 7, y + 6, 3, 1);
  } else {
    box(s, state === 'blink' ? INK.white : '#35495a', x, y, 13, 9);
    box(s, '#16222b', x + 1, y + 1, 11, 7);
  }
}

export const TRAINING_SCENES: readonly SceneArt[] = [
  {
    // 야전 재활 과정: 부상 회복이 한 작전 빨라진다. 침상에 누워 있던 대원이 하루 일찍 일어나 걸어 나간다
    id: 'training_field_rehab',
    loop: 3.6,
    still: 2.35,
    draw(s, t) {
      hall(s);
      const [care, mark, up, walk, out] = [0.35, 1.15, 1.7, 1.9, 3.35];
      days(s, 98, 12, 3, t < mark ? 3 : 2, ease(t, mark, mark + 0.3));
      // 의무실 표지
      box(s, INK.dark, 46, 9, 15, 15);
      box(s, '#c9ced6', 47, 10, 13, 13);
      box(s, INK.safe, 52, 12, 3, 9);
      box(s, INK.safe, 49, 15, 9, 3);
      // 침상
      box(s, INK.dark, 30, 60, 50, 9);
      box(s, '#4d5a66', 31, 61, 48, 3);
      box(s, '#2b3541', 31, 64, 48, 4);
      box(s, '#c9ced6', 32, 59, 9, 3);
      for (const x of [33, 75]) box(s, INK.dark, x, 68, 3, 6);
      const x = lerp(92, 140, ease(t, walk, out));
      if (t < up) {
        s.soldier('assault', 56, 68, t, { life: 'downed', n: 1 });
        cellsBar(s, 56, 74, t < mark ? 1 : 2, 3);
      }
      s.soldier('support', 16, 74, t, { officer: 1, act: within(t, care, up) ? { kind: 'heal', k: ease(t, care, up) } : null });
      if (t >= up) {
        shockRing(s, INK.safe, 92, 72, 12, ease(t, up, up + 0.4));
        s.soldier('assault', x, 76, t, { n: 1, gun: 'pumpShotgun', moving: within(t, walk, out) });
        cellsBar(s, x, 76, 3, 3);
      }
      healCross(s, 56, 52, ease(t, care + 0.2, care + 1.1), 4);
      healCross(s, x, 46, ease(t, up, up + 0.9), 4);
    },
  },
  {
    // 선발 입대 과정: 맨몸으로 줄 선 신병이 계급장을 받는 대로 병과를 얻는다 (병과색 발판과 빛기둥, 계급장 아래의 병과색 띠, 병과의 총)
    id: 'training_veteran_intake',
    loop: 3.6,
    still: 1.62,
    draw(s, t) {
      hall(s);
      // 신병이 들어온 문
      box(s, '#0a1015', 136, 6, 20, 29);
      box(s, '#22303b', 138, 8, 16, 27);
      box(s, '#2f4352', 138, 8, 16, 1);
      const line3 = [['assault', 76, 'pumpShotgun'], ['sniper', 103, 'sniperRifle'], ['support', 130, 'assaultRifle']] as const;
      const give = (i: number): number => 0.35 + i;
      const got = (i: number): number => give(i) + 0.45;
      const fade = 1 - ease(t, 3.3, 3.6);
      for (const [i, [cls, x]] of line3.entries()) {
        const accent = CLASS_COLORS[cls].accent;
        // 아직 받지 못한 자리: 빈 회색 발판
        if (t < got(i)) {
          box(s, INK.dark, x - 10, 75, 21, 5);
          box(s, '#39424c', x - 9, 76, 19, 3);
          continue;
        }
        // 병과를 얻은 자리: 병과색 발판이 켜지고 빛기둥이 솟았다 스러진다
        s.globalAlpha = fade;
        box(s, INK.dark, x - 10, 75, 21, 5);
        box(s, accent, x - 9, 76, 19, 3);
        box(s, INK.white, x - 9, 76, 19, 1);
        const k = ease(t, got(i), got(i) + 0.6);
        if (k < 1) {
          s.globalAlpha = (1 - k) * 0.75;
          box(s, accent, x - 8, 30, 17, 46);
          box(s, INK.white, x - 3, 30, 7, 46);
        }
        s.globalAlpha = 1;
        shockRing(s, accent, x, 74, 17, ease(t, got(i), got(i) + 0.5));
      }
      s.soldier('heavy', 30, 74, t, { officer: 2, gun: 'hmg', act: line3.some((_, i) => within(t, give(i) - 0.1, give(i) + 0.3)) ? { kind: 'psi', k: 0.4 } : null });
      for (const [i, [cls, x, gun]] of line3.entries()) {
        if (t < got(i) || t > 3.45) s.soldier('rookie', x, 74, t, { face: -1, n: i });
        else s.soldier(cls, x, 74, t, { face: -1, gun, hitFlash: t < got(i) + 0.1 });
      }
      for (const [i, [cls, x]] of line3.entries()) {
        const k = ease(t, give(i), got(i));
        if (t > 3.45) continue;
        // 장교의 손에서 날아간 계급장이 머리 위에 내려앉는다
        if (k > 0 && k < 1) chevrons(s, lerp(26, x, k), lerp(50, 42, k) - Math.sin(k * Math.PI) * 9, 1, INK.white, 4);
        else if (k >= 1) {
          const y = 41 - (t < got(i) + 0.3 ? 2 : 0);
          chevrons(s, x, y, 1, INK.white, 4);
          // 계급장 아래의 병과색 띠
          box(s, INK.dark, x - 6, y + 5, 13, 4);
          box(s, CLASS_COLORS[cls].accent, x - 5, y + 6, 11, 2);
        }
      }
    },
  },
  {
    // 지혈 숙달 과정: 쓰러진 대원의 출혈 눈금이 더 길어, 의무병이 닿을 때까지 버틴다
    id: 'training_bleed_control',
    loop: 3.8,
    still: 2.5,
    draw(s, t) {
      hall(s);
      const [arrive, up] = [2.75, 3.4];
      const [x0, w, extra] = [84, 48, 14];
      // 의무병이 닿으면 줄어들기를 멈춘다
      const fill = w * (1 - ease(Math.min(t, arrive), 0.1, 3.05) * 0.98);
      // 출혈 눈금: 오른쪽부터 줄어든다. 왼쪽 초록 구간이 과정으로 늘어난 시간
      box(s, INK.dark, x0 - 2, 40, w + 4, 9);
      box(s, '#3a1a20', x0, 42, w, 5);
      box(s, '#1d3a2a', x0, 42, extra, 5);
      box(s, fill > extra ? '#ff465a' : INK.safe, x0, 42, fill, 5);
      if (fill > extra) box(s, INK.safe, x0, 42, extra, 5);
      box(s, INK.white, x0 + extra, 40, 1, 9);
      // 핏방울
      box(s, INK.dark, x0 - 10, 39, 6, 10);
      box(s, '#ff465a', x0 - 8, 40, 2, 3);
      box(s, '#ff465a', x0 - 9, 43, 4, 4);
      box(s, INK.white, x0 - 9, 44, 1, 1);
      // 늘어난 구간으로 들어서면 눈금이 깜박인다
      if (fill <= extra && t < up && beat(t, 0.3) < 0.5) {
        box(s, INK.safe, x0 - 2, 39, extra + 3, 1);
        box(s, INK.safe, x0 - 2, 49, extra + 3, 1);
      }
      const mx = lerp(14, 88, ease(t, 0.1, arrive));
      s.soldier('support', mx, 74, t, { moving: t < arrive, act: within(t, arrive, up) ? { kind: 'heal', k: ease(t, arrive, up) } : null });
      s.soldier('assault', 108, 72, t, { life: t < up ? 'downed' : 'active', gun: 'pumpShotgun', n: 1, face: -1 });
      if (t >= up) cellsBar(s, 108, 72, 1, 3);
      healCross(s, 108, 36, ease(t, arrive + 0.1, arrive + 0.9), 4);
    },
  },
  {
    // 전투 사후 분석: 지도 위에 처치를 짚을 때마다 경험치 기둥이 오르고, 막혀 있던 상한이 한 칸 더 열린다
    id: 'training_after_action',
    loop: 3.6,
    still: 2.62,
    draw(s, t) {
      hall(s);
      board(s, 30, 4, 62, 29);
      // 지도: 격자, 지나온 길, 처치한 자리
      for (let x = 40; x < 90; x += 10) box(s, '#16303f', x, 5, 1, 27);
      for (let y = 12; y < 32; y += 8) box(s, '#16303f', 31, y, 60, 1);
      const path = [[36, 27], [48, 21], [58, 25], [68, 14], [80, 18], [87, 10]] as const;
      for (let i = 0; i + 1 < path.length; i++) line(s, INK.ally, path[i][0], path[i][1], path[i + 1][0], path[i + 1][1], 1);
      const shown = (i: number): number => 0.4 + i * 0.5;
      for (let i = 0; i < 5; i++) {
        if (t < shown(i)) continue;
        cross(s, path[i + 1][0], path[i + 1][1], t < shown(i) + 0.15 ? INK.white : INK.target);
      }
      // 경험치 기둥: 처치 하나에 한 칸. 흰 줄이 상한이고, 초록 구간이 과정으로 열린 만큼이다
      const [gx, top, cell] = [104, 5, 5];
      const cap = 3 + ease(t, 1.75, 2.05) * 2;
      const n = Math.min(Math.floor(cap + 0.01), [0, 1, 2, 3, 4].filter((i) => t >= shown(i)).length);
      board(s, gx, top - 1, 14, 5 * cell + 4);
      for (let i = 0; i < 5; i++) {
        const y = top + 1 + (4 - i) * cell;
        if (i < n) {
          box(s, i < 3 ? INK.ally : INK.safe, gx + 2, y, 10, cell - 1);
          box(s, i < 3 ? INK.allyLight : INK.white, gx + 2, y, 10, 1);
        } else if (i >= 3 && t > 1.75) box(s, '#1d3a2a', gx + 2, y, 10, cell - 1);
      }
      const capY = top + 1 + (5 - cap) * cell - 1;
      box(s, INK.dark, gx - 3, capY - 1, 20, 3);
      box(s, t > 1.75 && t < 2.2 ? INK.safe : INK.white, gx - 2, capY, 18, 1);
      // 막힌 처치: 상한에 닿아 넘치지 못한 한 번
      if (within(t, shown(3) - 0.5, 1.75) && n >= 3 && beat(t, 0.25) < 0.5) box(s, INK.risk, gx - 2, capY, 18, 1);
      s.soldier('sniper', 16, 74, t, { officer: 2, gun: 'sniperRifle', act: [0, 1, 2, 3, 4].some((i) => within(t, shown(i) - 0.12, shown(i) + 0.22)) ? { kind: 'psi', k: 0.4 } : null });
      // 짚는 순간 장교의 손에서 지도로 이어지는 줄
      for (let i = 0; i < 5; i++) {
        if (!within(t, shown(i) - 0.1, shown(i) + 0.12)) continue;
        s.globalAlpha = 0.7;
        line(s, INK.white, 12, 52, path[i + 1][0], path[i + 1][1], 1);
        s.globalAlpha = 1;
      }
      s.soldier('assault', 112, 72, t, { face: -1, gun: 'pumpShotgun' });
      s.soldier('heavy', 136, 78, t, { face: -1, gun: 'hmg' });
      for (let i = 0; i < 5; i++) shockRing(s, i < 3 ? INK.ally : INK.safe, gx + 7, top + 3 + (4 - i) * cell, 9, ease(t, shown(i), shown(i) + 0.35) * (i < n || t < shown(i) + 0.3 ? 1 : 0));
    },
  },
  {
    // 의지 단련 과정: 흔들리던 불꽃이 곧게 서고 더 크게 탄다
    id: 'training_iron_resolve',
    loop: 3.6,
    still: 2.45,
    draw(s, t) {
      hall(s);
      const row = [['assault', 62, 'pumpShotgun'], ['sniper', 96, 'sniperRifle'], ['heavy', 130, 'hmg']] as const;
      const firm = (i: number): number => 1.35 + i * 0.32;
      s.soldier('support', 20, 76, t, { officer: 2, act: within(t, 1.05, 1.6) ? { kind: 'psi', k: 0.4 } : null });
      for (const [i, [cls, x, gun]] of row.entries()) {
        shockRing(s, INK.white, x, 72, 14, ease(t, firm(i), firm(i) + 0.45));
        s.soldier(cls, x, 76, t, { gun, n: i });
      }
      for (const [i, [, x]] of row.entries()) {
        const k = ease(t, firm(i), firm(i) + 0.3);
        const wild = 1 - k;
        // 흔들릴 때는 낮게 일렁이고 불티가 흩어진다
        const h = lerp(9 + Math.sin(t * 15 + i * 2) * 2, 15 + (beat(t, 0.5, i * 0.1) < 0.5 ? 0 : 1), k);
        flame(s, x, 46, h, Math.sin(t * 8 + i * 2.1) * 6 * wild, k >= 1);
        if (wild > 0) {
          for (let j = 0; j < 4; j++) {
            const q = beat(t, 0.5, j * 0.13 + i * 0.07);
            box(s, j % 2 ? INK.fire : INK.fireCore, x + (hash(j + i * 5 + Math.floor(t * 2 - j * 0.26)) - 0.5) * 18, 40 - q * 9, 1, 1);
          }
        }
        // 굳는 순간 흰 고리가 조여든다
        if (k > 0 && k < 1) ringAt(s, INK.white, x, 40, lerp(15, 7, k), 1, 2);
        if (t >= firm(i) + 0.3) plusTwo(s, x + 7, 31 - Math.round(easeOut(ease(t, firm(i) + 0.3, firm(i) + 0.55)) * 3));
      }
    },
  },
  {
    // 전술 재훈련 과정: 골랐던 능력 칸 하나를 비우고 같은 계급의 다른 칸을 켠다
    id: 'training_retrain',
    loop: 3.6,
    still: 2.02,
    draw(s, t) {
      hall(s);
      const [off, on] = [0.85, 1.75];
      board(s, 40, 3, 82, 30);
      const xs = [46, 65, 84, 103];
      const ys = [7, 20];
      /** 계급마다 고른 줄 (0 위, 1 아래, -1 비어 있음). 셋째 계급을 다시 고른다 */
      const pick = [0, 1, t < off ? 0 : t < on ? -1 : 1, 0];
      // 고른 칸을 잇는 줄
      for (let c = 0; c < 3; c++) {
        if (pick[c] < 0 || pick[c + 1] < 0) continue;
        line(s, INK.allyLight, xs[c] + 13, ys[pick[c]] + 4, xs[c + 1] - 1, ys[pick[c + 1]] + 4, 1);
      }
      for (const [c, x] of xs.entries()) {
        for (const [r, y] of ys.entries()) {
          const changing = c === 2 && ((r === 0 && within(t, off, off + 0.15)) || (r === 1 && within(t, on, on + 0.18)));
          const waiting = c === 2 && r === 1 && within(t, off + 0.15, on) && beat(t, 0.3) < 0.5;
          slot(s, x, y, changing ? 'flash' : pick[c] === r ? 'lit' : waiting ? 'blink' : 'empty');
        }
      }
      shockRing(s, INK.white, xs[2] + 6, ys[1] + 4, 14, ease(t, on, on + 0.45));
      // 비워진 칸의 조각이 떨어진다
      for (let j = 0; j < 5; j++) {
        const k = ease(t, off + 0.1, off + 0.7);
        if (k > 0 && k < 1) box(s, j % 2 ? INK.ally : INK.allyLight, xs[2] + 1 + j * 3, ys[0] + 4 + k * k * 30 + hash(j) * 6, 2, 2);
      }
      shockRing(s, INK.ally, 66, 72, 15, ease(t, on + 0.15, on + 0.65));
      s.soldier('assault', 66, 76, t, { gun: t < on + 0.15 ? 'pumpShotgun' : 'autoShotgun', hitFlash: within(t, on + 0.15, on + 0.27) });
      s.soldier('support', 112, 76, t, { officer: 2, face: -1, act: within(t, 0.45, off + 0.1) || within(t, on - 0.25, on + 0.15) ? { kind: 'psi', k: 0.4 } : null });
      // 새로 켠 칸이 대원에게 내려온다
      if (within(t, on, on + 0.7)) link(s, INK.allyLight, xs[2] + 6, ys[1] + 10, 66, 52, t);
    },
  },
];
