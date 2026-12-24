// 장교 훈련소 과정의 장면 (research.ts 의 training_*). 전장이 아니라 기지 안이므로 hall 바닥을 쓴다.
import { INK, box, cellsBar, ease, hall, healCross, within, type SceneArt, type Stage } from '../stage';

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

export const TRAINING_SCENES: readonly SceneArt[] = [
  {
    // 야전 재활 과정: 부상 회복이 한 작전 빨라진다. 누워 있던 대원이 하루 일찍 일어난다
    id: 'training_field_rehab',
    loop: 3.4,
    still: 1.9,
    draw(s, t) {
      hall(s);
      const [care, up] = [0.5, 1.7];
      days(s, 62, 12, 3, t < care + 0.6 ? 3 : 2, ease(t, care + 0.6, care + 0.9));
      // 간이 침대
      box(s, INK.dark, 60, 60, 46, 9);
      box(s, '#4d5a66', 61, 61, 44, 3);
      box(s, '#2b3541', 61, 64, 44, 4);
      for (const x of [63, 101]) box(s, INK.dark, x, 68, 3, 6);
      const standing = t >= up;
      s.soldier('assault', 84, standing ? 72 : 70, t, { life: standing ? 'active' : 'downed', gun: 'pumpShotgun', n: 1, face: -1 });
      s.soldier('support', 48, 72, t, { officer: 1, act: within(t, care, up) ? { kind: 'heal', k: ease(t, care, up) } : null });
      cellsBar(s, 84, standing ? 72 : 76, standing ? 3 : t < care + 0.6 ? 1 : 2, 3);
      healCross(s, 84, 46, ease(t, care + 0.3, care + 1.2), 4);
      healCross(s, 84, 44, ease(t, up, up + 0.9), 4);
    },
  },
];
