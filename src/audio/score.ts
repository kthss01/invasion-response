// 배경음 3차 악보 (결정 72): 어둡고 긴장된 군사 스릴러. 이 저장소에서 새로 쓴 곡이며 원작의 선율·화성 진행·리듬 음형을 옮기지 않는다.
//
// 공통 주제 (네 마디): 으뜸음에서 5도 위로 뛰어 단6도(반음 위 이웃음)에 걸렸다가 차례로 내려와 으뜸음에 닿고,
// 이끎음으로 끝을 열어 둔다. D단조로 적으면 D–A–B♭–A | G–F–E–D | (길게) | F–E–C#.
// 곡마다 이 주제를 다른 꼴로 쓴다.
// - 타이틀: 주제 전체를 호른으로, 앞머리를 종으로 (기억에 남는 한 번)
// - 기지: 두 배로 늘린 주제를 멀리서 부는 호른 (낮고 차분한 긴장)
// - 지휘소: 앞머리만 차가운 종과 감시 핑 사이에 (지켜보는 느낌)
// - 작전: 앞머리 → 강도가 오르면 주제 전체 (박동 위에서 버티는 긴장)
// - 보스: E단조로 옮긴 주제 전체 + 두 배로 늘린 주제를 금관 강조와 함께 (크게)
// - 공중전: 16분음표로 줄인 주제를 신스 선율로 (빠르게)
//
// [잠정] 템포·음량·층 문턱은 청취 확인 전 값이다. 귀로 들어 보지 못한 것은 작업 일지에 그렇게 적는다.
import type { LayerDef, MelodyNote, TrackDef, TrackId } from './music';

type Form = 'full' | 'head' | 'aug' | 'fast' | 'bell';

/** 주제 꼴: [마디, 칸, 으뜸음에서의 반음, 길이(칸)] */
const FORMS: Record<Form, readonly MelodyNote[]> = {
  full: [
    [0, 0, 0, 6],
    [0, 6, 7, 2],
    [0, 8, 8, 8],
    [1, 0, 7, 4],
    [1, 4, 5, 4],
    [1, 8, 3, 4],
    [1, 12, 2, 4],
    [2, 0, 0, 16],
    [3, 0, 3, 4],
    [3, 4, 2, 4],
    [3, 8, -1, 8],
  ],
  head: [
    [0, 0, 0, 6],
    [0, 6, 7, 2],
    [0, 8, 8, 8],
    [1, 0, 7, 16],
  ],
  aug: [
    [0, 0, 0, 12],
    [0, 12, 7, 4],
    [1, 0, 8, 16],
    [2, 0, 7, 8],
    [2, 8, 5, 8],
    [3, 0, 3, 8],
    [3, 8, 2, 8],
    [4, 0, 0, 16],
    [6, 0, 3, 8],
    [6, 8, 2, 8],
    [7, 0, -1, 16],
  ],
  fast: [
    [0, 0, 0, 3],
    [0, 3, 7, 1],
    [0, 4, 8, 4],
    [0, 8, 7, 2],
    [0, 10, 5, 2],
    [0, 12, 3, 2],
    [0, 14, 2, 2],
    [1, 0, 0, 8],
  ],
  bell: [
    [0, 0, 0, 2],
    [0, 4, 7, 2],
    [0, 8, 8, 4],
    [1, 0, 7, 6],
  ],
};

/** 주제를 으뜸음 tonic(MIDI)에 맞춰 bar 마디부터 놓는다 */
export function theme(form: Form, tonic: number, bar = 0): MelodyNote[] {
  return FORMS[form].map(([b, s, rel, len]) => [b + bar, s, tonic + rel, len] as const);
}

// 으뜸음
const D4 = 62;
const D5 = 74;
const C4 = 60;
const C5 = 72;
const E4 = 64;
const E5 = 76;
const A4 = 69;
const A5 = 81;

/** 탈출 긴급 층 (결정 52): 2차와 같은 구조를 그대로 둔다 (긴급도 0.4 시계 8분 · 0.7 16분과 상승음 · 1 높은 강세) */
const URGENT_LAYERS: readonly LayerDef[] = [
  { inst: 'tick', min: 0, urgent: 0.35, gain: 0.05, pattern: { '*': 'x.x.x.x.x.x.x.x.' }, send: 0.15 },
  { inst: 'tick', min: 0, urgent: 0.65, gain: 0.03, octave: -5, pattern: { '*': '.x.x.x.x.x.x.x.x' }, send: 0.15 },
  { inst: 'riser', min: 0, urgent: 0.65, gain: 0.06, pattern: { '*': '................' }, fill: 'x...............', send: 0.5 },
  { inst: 'tick', min: 0, urgent: 0.95, gain: 0.06, octave: 7, pattern: { '*': 'X...X...X...X...' }, send: 0.2 },
];

export const TRACKS_V2: Record<TrackId, TrackDef> = {
  // 타이틀 (D단조, 72bpm, 16마디 ≈ 53초): 고요한 패드·감시 핑 위에 종이 주제 앞머리를 내고, B 에서 호른이 주제 전체를 분다.
  title: {
    level: 1.8,
    bpm: 72,
    adaptive: false,
    humanize: true,
    sections: [
      { name: 'A', chords: ['Dm', 'Dm', 'Bb/D', 'Asus4/D'], lines: { bell: theme('bell', D5) } },
      {
        name: 'B',
        chords: ['Dm', 'Dm', 'Bb', 'A', 'Dm', 'Gm', 'Bb', 'A7b9'],
        lines: { theme: [...theme('full', D4), ...theme('head', D5, 4)] },
      },
      { name: 'C', chords: ['Dm', 'Dm', 'Bb/D', 'Dm'], lines: { bell: theme('bell', D5, 1) } },
    ],
    layers: [
      { inst: 'coldPad', min: 0, gain: 0.05, cutoff: 1900, send: 0.6 },
      { inst: 'strings', min: 0, gain: 0.05, voicing: 'low', cutoff: 650, send: 0.4, sections: ['B', 'C'] },
      { inst: 'strings', min: 0, gain: 0.045, voicing: 'open', cutoff: 1700, send: 0.55, sections: ['B'] },
      { inst: 'synthBass', min: 0, gain: 0.08, bright: 0.15, pattern: { A: '0.....0.........', B: '0.....0.0.......', C: '0...............' } },
      { inst: 'sonar', min: 0, gain: 0.028, octave: 24, pattern: { '*': '3...............' }, bars: [0, 2], sections: ['A', 'C'], send: 0.6 },
      { inst: 'bell', min: 0, gain: 0.05, line: 'bell', send: 0.7, pan: 0.25 },
      { inst: 'horn', min: 0, gain: 0.07, bright: 0.35, line: 'theme', send: 0.55, pan: -0.15 },
      { inst: 'taiko', min: 0, gain: 0.22, pitch: 0.85, pattern: { B: 'X...............', '*': '................' }, bars: [0, 4], send: 0.5 },
      { inst: 'taiko', min: 0, gain: 0.12, pitch: 0.85, pattern: { '*': '................' }, fill: '........x...x.x.', sections: ['B'], send: 0.5, heavy: true },
      { inst: 'brassHit', min: 0, gain: 0.05, pattern: { '*': 'X...............' }, bars: [0], sections: ['B'], send: 0.5 },
    ],
  },

  // 기지 (D단조, 66bpm, 32마디 ≈ 116초): 낮고 차분한 긴장. 패드와 첼로가 깔리고 심장 박동 같은 저음이 쉬지 않는다.
  // B 에서 두 배로 늘린 주제를 멀리서 부는 호른, C 는 종·데이터 딸깍, D 는 패드와 박동만 남기는 쉼.
  base: {
    level: 2.8,
    bpm: 66,
    adaptive: false,
    humanize: true,
    sections: [
      { name: 'A', chords: ['Dm', 'Dm', 'Bb/D', 'Bb/D', 'Gm/D', 'Gm/D', 'Asus4', 'A'] },
      { name: 'B', chords: ['Dm', 'Dm', 'Bb', 'Bb', 'Gm', 'Gm', 'Asus4', 'A7b9'], lines: { theme: theme('aug', D4) } },
      { name: 'C', chords: ['Dm', 'Ebmaj7', 'Dm', 'Ebmaj7', 'Bb/D', 'Bb/D', 'Asus4', 'A'], lines: { bell: [...theme('bell', D5), ...theme('bell', D5, 4)] } },
      { name: 'D', chords: ['Dm', 'Dm', 'Dm', 'Dm', 'Bb/D', 'Bb/D', 'Dm', 'Dm'] },
    ],
    layers: [
      { inst: 'coldPad', min: 0, gain: 0.045, cutoff: 1500, send: 0.6 },
      { inst: 'strings', min: 0, gain: 0.045, voicing: 'low', cutoff: 600, send: 0.35, sections: ['A', 'B', 'C'] },
      { inst: 'strings', min: 0, gain: 0.03, voicing: 'open', cutoff: 2000, send: 0.55, sections: ['C'], heavy: true },
      { inst: 'synthBass', min: 0, gain: 0.08, bright: 0.12, pattern: { '*': '0..0............', D: '0...............' } },
      { inst: 'marcato', min: 0, gain: 0.035, bright: 0.25, octave: -12, pan: -0.3, pattern: { B: '0...0...0...0...' } },
      { inst: 'horn', min: 0, gain: 0.06, bright: 0.18, line: 'theme', send: 0.7, pan: -0.25 },
      { inst: 'bell', min: 0, gain: 0.04, line: 'bell', send: 0.75, pan: 0.3 },
      { inst: 'click', min: 0, gain: 0.012, pattern: { C: '..x.......x..x..' }, heavy: true },
      { inst: 'taiko', min: 0, gain: 0.12, pitch: 0.75, pattern: { '*': '................' }, fill: '............x.x.', sections: ['A', 'B'], send: 0.55 },
    ],
  },

  // 지휘소 (D단조, 84bpm, 24마디 ≈ 69초): 지켜보는 느낌. 쉬지 않는 8분 신스 베이스, 좌우를 오가는 감시 핑과 데이터 딸깍,
  // B 에서 종이 주제 앞머리를, C 에서 현이 부풀며 멀리 호른이 앞머리를 받는다.
  command: {
    level: 3.4,
    bpm: 84,
    adaptive: false,
    humanize: true,
    sections: [
      { name: 'A', chords: ['Dm', 'Dm', 'Bb/D', 'Bb/D', 'Dm', 'Dm', 'Gm/D', 'Asus4/D'] },
      { name: 'B', chords: ['Dm', 'Bb', 'Gm', 'A', 'Dm', 'Bb', 'Gm', 'Asus4'], lines: { bell: [...theme('bell', D5), ...theme('bell', D5 + 3, 4)] } },
      { name: 'C', chords: ['Gm', 'Gm', 'Ebmaj7', 'Ebmaj7', 'Bb', 'Bb', 'Asus4', 'A7b9'], lines: { theme: theme('head', D4, 4) } },
    ],
    layers: [
      { inst: 'coldPad', min: 0, gain: 0.04, cutoff: 2200, send: 0.55 },
      { inst: 'synthBass', min: 0, gain: 0.07, bright: 0.2, pattern: { '*': '0.0.0.0.0.0.0.0.', C: '0.0.0.0.0.0.0.2.' } },
      { inst: 'sonar', min: 0, gain: 0.03, octave: 24, pattern: { '*': '3...............' }, bars: [0, 2, 4, 6], send: 0.55 },
      { inst: 'click', min: 0, gain: 0.011, pattern: { '*': 'x..x.x..x..x.x..' } },
      { inst: 'marcato', min: 0, gain: 0.035, bright: 0.3, octave: -12, pan: -0.3, pattern: { B: '0..0..0.0..0..0.', C: '0..0..0.0..0..2.' } },
      { inst: 'bell', min: 0, gain: 0.045, line: 'bell', send: 0.7, pan: 0.3 },
      { inst: 'strings', min: 0, gain: 0.045, voicing: 'open', cutoff: 1800, send: 0.5, sections: ['C'] },
      { inst: 'horn', min: 0, gain: 0.055, bright: 0.25, line: 'theme', send: 0.65, pan: -0.2 },
      { inst: 'taiko', min: 0, gain: 0.12, pitch: 0.8, pattern: { '*': '................' }, fill: '........x.....x.', sections: ['C'], send: 0.5 },
    ],
  },

  // 지상 작전 (C단조, 106bpm, 32마디 ≈ 72초): 박동이 이어지는 긴장. 8분 신스 베이스와 3·3·2 로 끊는 낮은 현이 바닥,
  // 강도에 따라 테 소리 → 쉐이커·비올라 → 현 지속음 → 금관 강조 → 호른 주제 → 높은 북이 쌓인다.
  // A·C 는 C 페달 위에서 화음만 바뀌는 긴장, B 는 주제 앞머리, D 는 주제 전체가 나오는 정점.
  combat: {
    level: 1.3,
    bpm: 106,
    adaptive: true,
    humanize: true,
    sections: [
      { name: 'A', chords: ['Cm', 'Cm', 'Ab/C', 'Ab/C', 'Fm/C', 'Fm/C', 'Gsus4', 'G'] },
      { name: 'B', chords: ['Cm', 'Cm', 'Ab', 'Ab', 'Fm', 'Db', 'Gsus4', 'G7b9'], lines: { theme: [...theme('head', C4), ...theme('head', C5, 4)] } },
      { name: 'C', chords: ['Cm', 'Cm', 'Db/C', 'Db/C', 'Cm', 'Cm', 'Db/C', 'Gsus4'] },
      { name: 'D', chords: ['Ab', 'Bb', 'Cm', 'Cm', 'Ab', 'Db', 'Gsus4', 'G'], lines: { theme: [...theme('full', C4), ...theme('head', C5, 4)] } },
    ],
    layers: [
      { inst: 'coldPad', min: 0, gain: 0.035, cutoff: 1800, send: 0.5 },
      { inst: 'synthBass', min: 0, gain: 0.08, bright: 0.4, pattern: { '*': '0.0.0.0.0.0.0.0.', D: '0.0.0.0.0.0.0.2.' } },
      { inst: 'marcato', min: 0, gain: 0.085, bright: 0.6, octave: -12, pan: -0.35, pattern: { A: '0..0..0.0..0..0.', B: '0..0..0.0..0..2.', C: '0.......0.......', D: '0..0..0.0..0.1.2' } },
      { inst: 'taiko', min: 0, gain: 0.26, pattern: { A: 'X.......x.......', B: 'X.....x.X.......', C: 'X...............', D: 'X.....x.X...x...' }, fill: 'x.....x.x.x.X.X.', send: 0.3 },
      { inst: 'rim', min: 0.3, gain: 0.05, pan: 0.2, pattern: { '*': '....x.......x...', C: '............x...' }, fill: '....x.......x.xx' },
      { inst: 'synthBass', min: 0.35, gain: 0.045, bright: 0.5, octave: 12, pattern: { '*': '.0.0.0.0.0.0.0.0', C: '................' } },
      { inst: 'click', min: 0.45, gain: 0.014, pattern: { '*': 'x.xxx.xxx.xxx.xx', C: 'x...x...x...x...' }, heavy: true },
      { inst: 'marcato', min: 0.45, gain: 0.05, bright: 0.7, pan: 0.35, pattern: { '*': '3.2.3.2.3.2.3.2.', C: '................' }, heavy: true },
      { inst: 'strings', min: 0.55, gain: 0.08, voicing: 'open', cutoff: 2000, send: 0.45 },
      { inst: 'brassHit', min: 0.62, gain: 0.06, pattern: { '*': 'X...............' }, bars: [0], sections: ['A', 'B', 'D'], send: 0.4 },
      { inst: 'horn', min: 0.7, gain: 0.09, bright: 0.5, line: 'theme', send: 0.45, calm: 0.95 },
      { inst: 'taiko', min: 0.85, gain: 0.17, pitch: 1.25, pattern: { '*': '..x...x...x...xx', C: '................' }, send: 0.25, heavy: true },
      ...URGENT_LAYERS,
    ],
  },

  // 보스 (E단조, 122bpm, 32마디 ≈ 63초): 크게. E 페달 위에서 반음 위 F 화음이 부딪치고, 북 합주가 3·3·2 로 몰아친다.
  // 단계 1(강도 0.5)부터 금관 강조, 단계 2(0.78)에 호른 주제와 비올라, 단계 3(1)에 큰 북과 매 반 마디 금관.
  boss: {
    level: 1.15,
    bpm: 122,
    adaptive: true,
    humanize: true,
    sections: [
      { name: 'A', chords: ['Em', 'F/E', 'Em', 'F/E', 'Em', 'F/E', 'Dm/E', 'B7b9'] },
      { name: 'B', chords: ['Em', 'Em', 'C', 'C', 'Am', 'Am', 'B7b9', 'B7b9'], lines: { theme: [...theme('full', E4), ...theme('head', E5, 4)] } },
      { name: 'C', chords: ['Em', 'Em', 'F/E', 'F/E', 'Em', 'Em', 'F/E', 'B7b9'] },
      { name: 'D', chords: ['C', 'D', 'Em', 'Em', 'C', 'D', 'B7b9', 'B7b9'], lines: { theme: theme('aug', E4) } },
    ],
    layers: [
      { inst: 'coldPad', min: 0, gain: 0.03, cutoff: 2000, send: 0.4 },
      { inst: 'synthBass', min: 0, gain: 0.085, bright: 0.45, pattern: { '*': '0.0.0.0.0.0.0.0.', C: '0000000000000000' } },
      { inst: 'marcato', min: 0, gain: 0.09, bright: 0.7, octave: -12, pan: -0.35, pattern: { '*': '0.00.00.0.00.00.', C: '0.......0.......' } },
      { inst: 'taiko', min: 0, gain: 0.3, pattern: { A: 'X..x..x.X...x.x.', B: 'X..x..x.X..x..x.', C: 'X...............', D: 'X.xx..x.X.xx..x.' }, fill: 'X..x..x.X.xxXXXX', send: 0.3 },
      { inst: 'brassHit', min: 0, gain: 0.07, pattern: { '*': 'X...............' }, bars: [0, 4], sections: ['A', 'D'], send: 0.4 },
      { inst: 'strings', min: 0.45, gain: 0.08, voicing: 'open', cutoff: 2200, send: 0.4 },
      { inst: 'rim', min: 0.45, gain: 0.06, pan: 0.2, pattern: { '*': '....x.......x..x', C: '................' } },
      { inst: 'taiko', min: 0.45, gain: 0.15, pitch: 1.3, pattern: { '*': '..x...x...x...xx', C: '................' }, send: 0.25, heavy: true },
      { inst: 'horn', min: 0.7, gain: 0.1, bright: 0.65, line: 'theme', send: 0.4 },
      { inst: 'marcato', min: 0.7, gain: 0.05, bright: 0.8, pan: 0.35, pattern: { '*': '3.2.3.2.3.2.3.2.', C: '................' }, heavy: true },
      { inst: 'click', min: 0.7, gain: 0.014, pattern: { '*': 'x.xxx.xxx.xxx.xx', C: '................' }, heavy: true },
      { inst: 'taiko', min: 0.92, gain: 0.2, pitch: 0.7, pattern: { '*': 'X.......X.......', C: '................' }, send: 0.35 },
      { inst: 'brassHit', min: 0.92, gain: 0.06, pattern: { '*': 'X.......X.......' }, bars: [0, 2, 4, 6], sections: ['B', 'D'], send: 0.4 },
      { inst: 'riser', min: 0, gain: 0.06, pattern: { '*': '................' }, fill: 'x...............', sections: ['C'], send: 0.5 },
    ],
  },

  // 요격 공중전 (A단조, 144bpm, 32마디 ≈ 53초): 빠르게. 말발굽처럼 달리는 신스 베이스와 네 박 북, 16분 쉐이커,
  // 강도가 오르면 16분으로 줄인 주제를 신스 선율로 내고 현·금관이 붙는다.
  air: {
    level: 1.05,
    bpm: 144,
    adaptive: true,
    humanize: true,
    sections: [
      { name: 'A', chords: ['Am', 'Am', 'F/A', 'F/A', 'Dm/A', 'Dm/A', 'Esus4', 'E'] },
      { name: 'B', chords: ['Am', 'F', 'Dm', 'E', 'Am', 'F', 'Dm', 'E7b9'], lines: { theme: [...theme('fast', A4), ...theme('fast', A4, 2), ...theme('fast', A5, 4), ...theme('fast', A4, 6)] } },
      { name: 'C', chords: ['Dm', 'Dm', 'Bb', 'Bb', 'F', 'F', 'Esus4', 'E'] },
      { name: 'D', chords: ['F', 'G', 'Am', 'Am', 'F', 'G', 'Esus4', 'E7b9'], lines: { theme: [...theme('full', A4), ...theme('fast', A5, 4), ...theme('fast', A5, 6)] } },
    ],
    layers: [
      { inst: 'coldPad', min: 0, gain: 0.03, cutoff: 2300, send: 0.4 },
      { inst: 'synthBass', min: 0, gain: 0.085, bright: 0.5, pattern: { '*': '0.00.00.0.00.00.', C: '0.0.0.0.0.0.0.0.' } },
      { inst: 'taiko', min: 0, gain: 0.17, pitch: 1.1, pattern: { '*': 'X...x...x...x...' }, fill: 'X...x...x.x.x.xx', send: 0.2 },
      { inst: 'rim', min: 0.3, gain: 0.07, pan: 0.15, pattern: { '*': '....x.......x...' }, fill: '....x.......x.xx' },
      { inst: 'click', min: 0.3, gain: 0.014, pattern: { '*': 'xxxxxxxxxxxxxxxo' }, heavy: true },
      { inst: 'marcato', min: 0.45, gain: 0.06, bright: 0.75, pan: 0.3, pattern: { '*': '3.3.2.2.3.3.4.2.' }, heavy: true },
      { inst: 'lead', min: 0.55, gain: 0.06, bright: 0.55, line: 'theme', send: 0.35 },
      { inst: 'strings', min: 0.65, gain: 0.07, voicing: 'open', cutoff: 2300, send: 0.4 },
      { inst: 'brassHit', min: 0.75, gain: 0.055, pattern: { '*': 'X...............' }, bars: [0, 4], send: 0.35 },
      { inst: 'taiko', min: 0.75, gain: 0.22, pitch: 0.75, pattern: { '*': 'X.......x.x.....' }, fill: 'X.......x.x.xxxx', send: 0.25 },
    ],
  },
};
