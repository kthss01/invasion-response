// 배경음 시퀀서: 장면별 곡 + 강도에 따라 층이 쌓이는 적응형 스텝 시퀀서.
// 3차(결정 72) 악보는 score.ts, 악기는 orchestra.ts 에 있다. 2차 악보(TRACKS_V1)는 음향 실험실에서 전후 비교용으로 남긴다.
// 배경음 2차 (작업 일지 14차) 설명:
// 모든 곡·선율·화성은 이 저장소에서 새로 만든 것이다. 원작 곡의 선율·음색을 옮기지 않고 '군사 SF 작전 지휘' 분위기만 참고한다.
// 예약 방식은 1차와 같다: 25ms 마다 앞으로 0.15초 분량만 예약해 CPU 부담이 작다.
//
// 곡 구조: 곡 = 구간(A·B·C …) 목록, 구간 = 마디별 화음 이름 + 금관 선율. 구간을 차례로 돌아 반복 길이가 40~75초다.
// 층(layer): 악기 하나 + 16칸 패턴 + 강도 문턱(min). 문턱을 넘은 층만 들리고, 켜고 끌 때 음량을 천천히 올리고 내린다.
// 강도는 마디마다 부드럽게 따라가고(평활), 문턱 근처에서 깜박이지 않게 끌 때는 조금 더 내려가야 끈다(히스테리시스).
import { arpNote, bigDrum, blip, brass, clockTick, drone, hat, kick, metal, midiToHz, ostinato, pad, pulse, reverb, riser, snare, stab, subBass, timpani } from './instruments';
import { brassHit, click, coldBell, coldPad, ensemble, horn, lead, marcato, rim, setOrchestraQuality, sonar, synthBass, taiko, type MusicQuality } from './orchestra';
import { TRACKS_V2 } from './score';

export { midiToHz };
export type { MusicQuality };

/** 곡: 타이틀·기지·지휘소·작전·보스·공중전 (결정 72 에서 타이틀·지휘소를 나눴다) */
export type TrackId = 'title' | 'base' | 'command' | 'combat' | 'boss' | 'air';
export const TRACK_IDS: readonly TrackId[] = ['title', 'base', 'command', 'combat', 'boss', 'air'];

/** 악보 판: v1 = 2차(결정 52까지), v2 = 3차(결정 72). 음향 실험실에서 전후를 고른다 */
export type ScoreId = 'v1' | 'v2';

export type Inst =
  | 'pad'
  | 'drone'
  | 'ostinato'
  | 'bass'
  | 'drum'
  | 'snare'
  | 'kick'
  | 'hat'
  | 'stab'
  | 'brass'
  | 'metal'
  | 'timpani'
  | 'pulse'
  | 'blip'
  | 'arp'
  | 'tick'
  | 'riser'
  // 3차 (결정 72, orchestra.ts)
  | 'strings'
  | 'coldPad'
  | 'marcato'
  | 'synthBass'
  | 'taiko'
  | 'rim'
  | 'click'
  | 'horn'
  | 'brassHit'
  | 'bell'
  | 'sonar'
  | 'lead';

export interface LayerDef {
  inst: Inst;
  /** 강도 문턱 0~1 (0 이면 늘 연주) */
  min: number;
  gain: number;
  /**
   * 16칸 패턴. 구간 이름 → 패턴이면 구간마다 다르다(없는 구간은 '*' 항목, 그것도 없으면 쉰다).
   * 타악: x 보통, X 강세, g 약하게, r 두 번(연타), o 열린 하이햇. 선율 악기: 0~4 화음 구성음 번호, - 앞 음을 잇는다.
   * 금관 화음(stab): x 짧게, X 길게. 팀파니: x 근음, R 마디 끝까지 연타.
   */
  pattern?: string | Readonly<Record<string, string>>;
  /** 4마디 구절의 마지막 마디에 쓰는 채움 패턴 */
  fill?: string;
  /** 연주할 구간 이름 (없으면 전부) */
  sections?: readonly string[];
  /** 반음 이동 */
  octave?: number;
  /** 잔향 보내기 0~1 */
  send?: number;
  /** 밝기 0~1 (금관·오스티나토) */
  bright?: number;
  /** blip: 짝수 칸마다 연주 확률 */
  chance?: number;
  /** pad: 필터가 가장 열렸을 때 주파수 */
  cutoff?: number;
  /**
   * 긴급도 문턱 (결정 52): 긴급도(탈출 접근·탑승 마감)가 이 값 이상일 때만 연주한다.
   * 강도(min)와 따로 본다. 없으면 긴급도와 무관하다.
   */
  urgent?: number;
  /** 긴급도가 이 값 이상이면 쉰다 (마감 직전에 선율을 비워 시계 소리를 앞세운다) */
  calm?: number;
  /** 선율 악기가 읽을 구간 선율 이름 (section.lines). 없으면 section.melody */
  line?: string;
  /** 구간 안에서 이 마디들에서만 연주 (드문 강조) */
  bars?: readonly number[];
  /** 좌우 -1~1 */
  pan?: number;
  /** 북 음높이 배율 */
  pitch?: number;
  /** 화음 지속 악기(strings)의 배치: close 근음 위 밀집 · open 펼침 · low 첼로·베이스 · high 한 옥타브 위 */
  voicing?: 'close' | 'open' | 'low' | 'high';
  /** 꾸밈 층: CPU 가 약하다고 보면('lite') 뺀다 */
  heavy?: boolean;
}

/** 금관 선율 음: [구간 안 마디, 칸(0~15), MIDI, 길이(칸)] */
export type MelodyNote = readonly [number, number, number, number];

export interface SectionDef {
  name: string;
  /** 마디별 화음 이름 (예: 'Dm', 'Bbmaj7', 'Asus4', 'A7b9') */
  chords: readonly string[];
  melody?: readonly MelodyNote[];
  /** 이름 붙인 선율 여러 줄 (호른 주제·종 등, LayerDef.line 으로 고른다) */
  lines?: Readonly<Record<string, readonly MelodyNote[]>>;
}

export interface TrackDef {
  bpm: number;
  sections: readonly SectionDef[];
  layers: readonly LayerDef[];
  /** false 면 강도와 무관하게 모든 층을 연주한다 */
  adaptive: boolean;
  /** 북·현 마르카토의 시각·세기를 조금씩 흔든다 (사람이 연주한 듯) */
  humanize?: boolean;
  /** 곡 전체 음량 배율 (장면 사이 음량을 맞춘다) */
  level?: number;
}

// ─── 화음 ───

const PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const QUALITY: Record<string, readonly number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  sus4: [0, 5, 7],
  sus2: [0, 2, 7],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  '7': [0, 4, 7, 10],
  '7b9': [0, 4, 7, 10, 13],
  madd9: [0, 3, 7, 14],
  add9: [0, 4, 7, 14],
  dim: [0, 3, 6],
  '5': [0, 7, 12],
  'maj7#11': [0, 4, 7, 11, 18],
};

export interface Chord {
  /** 낮은 근음 (C2~B2, MIDI 36~47) */
  root: number;
  /** 근음에서의 음정 */
  iv: readonly number[];
  /** 자리바꿈 저음 ('Ab/C' 의 C, MIDI 36~47). 페달음에 쓴다 */
  bass?: number;
}

function pitchClass(letter: string, acc: string): number {
  return (PITCH[letter] + (acc === 'b' ? -1 : acc === '#' ? 1 : 0) + 12) % 12;
}

export function parseChord(name: string): Chord {
  const m = /^([A-G])([b#]?)([^/]*)(?:\/([A-G])([b#]?))?$/.exec(name);
  if (!m) throw new Error(`화음 이름을 읽을 수 없다: ${name}`);
  const iv = QUALITY[m[3]];
  if (!iv) throw new Error(`모르는 화음 종류: ${name}`);
  const chord: Chord = { root: 36 + pitchClass(m[1], m[2]), iv };
  return m[4] ? { ...chord, bass: 36 + pitchClass(m[4], m[5] ?? '') } : chord;
}

/** 저음 악기가 디딜 음 (자리바꿈이면 그 저음) */
export function bassOf(ch: Chord): number {
  return ch.bass ?? ch.root;
}

/** 선율 악기의 패턴 숫자 → 음 (근음 기준 위로 한 옥타브). 0 은 저음(자리바꿈이면 그 음) */
function chordTone(ch: Chord, digit: number, octave: number): number {
  if (digit === 0) return bassOf(ch) + 12 + octave;
  const base = ch.root + 12 + octave;
  const tones = [ch.iv[0], ch.iv[1], ch.iv[2], 12, ch.iv[1] + 12];
  return base + tones[Math.min(digit, tones.length - 1)];
}

/** 화음 지속 악기의 음 배치 */
export function voiceChord(ch: Chord, voicing: LayerDef['voicing'] = 'close', octave = 0): number[] {
  const r = ch.root + 12 + octave;
  const iv = ch.iv;
  switch (voicing) {
    case 'low':
      return [bassOf(ch) + octave, r, r + 7];
    case 'open':
      return [r, r + 7, r + iv[1] + 12, r + (iv[3] ?? iv[2]) + 12];
    case 'high':
      return iv.slice(0, 4).map((v) => r + 12 + v);
    default:
      return iv.map((v) => r + v);
  }
}

// ─── 곡 ───

/** 2차 악보에는 타이틀·지휘소 곡이 따로 없어 기지 곡을 같이 쓴다 */
type V1Id = 'base' | 'combat' | 'boss' | 'air';

/** [잠정] 2차 곡 정의 (결정 52까지). 결정 72 이후에는 음향 실험실의 전후 비교용이다. */
const V1: Record<V1Id, TrackDef> = {
  // 지휘소·기지 (D단조, 64bpm, 한 바퀴 20마디 ≈ 75초): 느리게 숨 쉬는 패드, 낮은 맥박, 멀리서 울리는 금관.
  // C 구간은 저음과 맥박만 남기는 '쉼' 구간이다.
  base: {
    bpm: 64,
    adaptive: false,
    sections: [
      {
        name: 'A',
        chords: ['Dm', 'Dm', 'Bbmaj7', 'Bbmaj7', 'Gm', 'Gm', 'Asus4', 'A7b9'],
        melody: [
          [4, 0, 69, 8],
          [4, 8, 70, 8],
          [5, 0, 69, 12],
          [5, 12, 67, 4],
          [6, 0, 65, 8],
          [6, 8, 64, 8],
          [7, 0, 64, 16],
        ],
      },
      {
        name: 'B',
        chords: ['Dm', 'Ebmaj7', 'Bbmaj7', 'Asus4', 'Gm', 'Ebmaj7', 'Asus4', 'A7b9'],
        melody: [
          [0, 0, 74, 12],
          [0, 12, 72, 4],
          [1, 0, 70, 16],
          [2, 0, 69, 8],
          [2, 8, 74, 8],
          [3, 0, 73, 16],
          [4, 0, 67, 8],
          [4, 8, 70, 8],
          [5, 0, 74, 16],
          [6, 0, 74, 8],
          [6, 8, 76, 8],
          [7, 0, 73, 16],
        ],
      },
      { name: 'C', chords: ['Dm', 'Dm', 'Dm', 'Dm'] },
    ],
    layers: [
      { inst: 'pad', min: 0, gain: 0.042, cutoff: 850, send: 0.6, sections: ['A', 'B'] },
      { inst: 'drone', min: 0, gain: 0.075, send: 0.2 },
      { inst: 'pulse', min: 0, gain: 0.12, pattern: { A: 'x.......x.......', B: 'x.......x.....g.', C: 'x...............' } },
      { inst: 'timpani', min: 0, gain: 0.1, pattern: { '*': '................' }, fill: '........R.......', send: 0.5, sections: ['A', 'B'] },
      { inst: 'brass', min: 0, gain: 0.07, bright: 0.15, send: 0.85, sections: ['A', 'B'] },
      { inst: 'blip', min: 0, gain: 0.025, chance: 0.06, octave: 24, send: 0.8 },
    ],
  },

  // 지상 작전 (C단조, 112bpm, 20마디 ≈ 43초): 낮은 현악 오스티나토 + 큰 북이 바닥,
  // 강도에 따라 행진 작은북 → 하이햇 → 금관 화음 → 금관 선율·금속 타격·북 연타가 쌓인다.
  combat: {
    bpm: 112,
    adaptive: true,
    sections: [
      {
        name: 'A',
        chords: ['Cm', 'Cm', 'Ab', 'Ab', 'Fm', 'Fm', 'Gsus4', 'G'],
        melody: [
          [6, 0, 60, 4],
          [6, 4, 63, 4],
          [6, 8, 67, 8],
          [7, 0, 71, 12],
          [7, 12, 67, 4],
        ],
      },
      {
        name: 'B',
        chords: ['Cm', 'Bb', 'Ab', 'G', 'Cm', 'Bb', 'Db', 'G'],
        melody: [
          [0, 0, 67, 6],
          [0, 6, 72, 2],
          [0, 8, 72, 8],
          [1, 0, 74, 6],
          [1, 6, 72, 2],
          [1, 8, 70, 8],
          [2, 0, 72, 12],
          [2, 12, 68, 4],
          [3, 0, 67, 16],
          [4, 0, 67, 6],
          [4, 6, 72, 2],
          [4, 8, 75, 8],
          [5, 0, 74, 6],
          [5, 6, 77, 2],
          [5, 8, 74, 8],
          [6, 0, 73, 8],
          [6, 8, 72, 4],
          [6, 12, 68, 4],
          [7, 0, 71, 16],
        ],
      },
      { name: 'C', chords: ['Ab', 'Fm', 'Db', 'G'] },
      // D (결정 52): 반복이 덜 느껴지도록 늘린 변주 구간. 버금딸림(Fm)에서 출발해 다른 선율로 돌아온다
      {
        name: 'D',
        chords: ['Fm', 'Fm', 'Db', 'Db', 'Bbm', 'Bbm', 'Gsus4', 'G'],
        melody: [
          [0, 0, 65, 4],
          [0, 4, 68, 4],
          [0, 8, 72, 8],
          [1, 0, 70, 12],
          [1, 12, 68, 4],
          [2, 0, 68, 8],
          [2, 8, 65, 8],
          [3, 0, 65, 16],
          [4, 0, 70, 6],
          [4, 6, 73, 2],
          [4, 8, 77, 8],
          [5, 0, 75, 12],
          [5, 12, 73, 4],
          [6, 0, 72, 8],
          [6, 8, 74, 8],
          [7, 0, 71, 16],
        ],
      },
    ],
    layers: [
      { inst: 'pad', min: 0, gain: 0.03, cutoff: 1000, send: 0.5 },
      { inst: 'ostinato', min: 0, gain: 0.08, octave: -12, pattern: { A: '0.002.003.002.1.', B: '0.0.2.0.3.0.2.1.', C: '0-..0-..0-..2-..', D: '0.0.2.0.3.0.4.2.' }, bright: 0.8 },
      { inst: 'bass', min: 0, gain: 0.13, octave: 0, pattern: { A: '0-------0---0---', B: '0-------0-0-0---', C: '0---------------', D: '0-------0---2---' } },
      { inst: 'drum', min: 0, gain: 0.32, pattern: { A: 'X.......x.x.....', B: 'X.....x.X.......', C: 'X...............', D: 'X.......X.....x.' }, fill: 'X.......x.x.xXXX', send: 0.25 },
      { inst: 'snare', min: 0.3, gain: 0.08, pattern: { A: '....X..g....X.g.', B: 'g.g.X.ggr.g.X.gg', C: '........r.r.rrrr', D: '....X...g...X...' }, fill: '....X..g..r.rrrr', send: 0.2 },
      { inst: 'kick', min: 0.3, gain: 0.22, pattern: { '*': 'x.....x.x.......' } },
      { inst: 'hat', min: 0.45, gain: 0.025, pattern: { A: 'x.x.x.x.x.x.x.x.', B: 'xxx.xxx.xxx.xxxo', C: 'x...x...x...x...', D: 'x.xxx.x.x.xxx.x.' } },
      { inst: 'stab', min: 0.55, gain: 0.07, octave: 0, bright: 0.75, pattern: { A: 'X...........x...', B: 'X.....x...x.....', C: 'X...............', D: 'X.......X.......' }, send: 0.35 },
      { inst: 'brass', min: 0.72, gain: 0.08, bright: 0.65, send: 0.45, calm: 0.95 },
      { inst: 'drum', min: 0.8, gain: 0.18, pattern: { '*': '..x...x...x...xx' }, send: 0.2 },
      { inst: 'metal', min: 0.88, gain: 0.05, pattern: { '*': 'x...............' }, send: 0.6 },
      // 탈출 긴급 층 (결정 52): 접근(0.4)부터 시계 8분, 착륙 대기(0.7)부터 16분과 구절 끝 상승음, 마감 임박(1)에 높은 시계 강세
      { inst: 'tick', min: 0, urgent: 0.35, gain: 0.05, pattern: { '*': 'x.x.x.x.x.x.x.x.' }, send: 0.15 },
      { inst: 'tick', min: 0, urgent: 0.65, gain: 0.03, octave: -5, pattern: { '*': '.x.x.x.x.x.x.x.x' }, send: 0.15 },
      { inst: 'riser', min: 0, urgent: 0.65, gain: 0.06, pattern: { '*': '................' }, fill: 'x...............', send: 0.5 },
      { inst: 'tick', min: 0, urgent: 0.95, gain: 0.06, octave: 7, pattern: { '*': 'X...X...X...X...' }, send: 0.2 },
    ],
  },

  // 보스 (E프리지안, 128bpm, 16마디 ≈ 30초): 쉬지 않는 북·작은북, 낮은 금관이 반음(E-F)으로 부딪히고 높은 금관 선율이 울린다.
  boss: {
    bpm: 128,
    // 결정 52: 보스 체력 단계(1·2·3)를 강도 0.5·0.75·1 로 받아 층을 더한다
    adaptive: true,
    sections: [
      { name: 'A', chords: ['Em', 'F', 'Em', 'F', 'Em', 'G', 'F', 'Bb'] },
      {
        name: 'B',
        chords: ['Em', 'C', 'F', 'Bb', 'Em', 'C', 'F', 'B7b9'],
        melody: [
          [0, 0, 76, 4],
          [0, 4, 77, 4],
          [0, 8, 76, 8],
          [1, 0, 79, 8],
          [1, 8, 77, 4],
          [1, 12, 76, 4],
          [2, 0, 77, 12],
          [2, 12, 81, 4],
          [3, 0, 82, 16],
          [4, 0, 76, 4],
          [4, 4, 77, 4],
          [4, 8, 79, 8],
          [5, 0, 84, 8],
          [5, 8, 79, 8],
          [6, 0, 77, 8],
          [6, 8, 76, 8],
          [7, 0, 75, 16],
        ],
      },
      // C (결정 52): 북을 걷어 내는 쉼 구간. 마지막 마디의 상승음으로 다시 몰아친다
      { name: 'C', chords: ['Em', 'Em', 'F', 'F', 'Em', 'Em', 'F', 'B7b9'] },
    ],
    layers: [
      { inst: 'pad', min: 0, gain: 0.03, cutoff: 1300, send: 0.4 },
      { inst: 'bass', min: 0, gain: 0.15, pattern: { '*': '0.0.0.0.0.0.0.0.', C: '0-------0-------' } },
      { inst: 'ostinato', min: 0, gain: 0.07, octave: -12, pattern: { '*': '0.0.1.0.0.0.2.0.' }, bright: 1 },
      { inst: 'drum', min: 0, gain: 0.34, pattern: { '*': 'X..x..x.X..x..x.', C: 'X...............' }, fill: 'X..x..x.X.xxXXXX', send: 0.25 },
      { inst: 'snare', min: 0.45, gain: 0.09, pattern: { '*': '....X......gX..g', C: '................' }, fill: '....X...r.r.rrrr', send: 0.2 },
      { inst: 'kick', min: 0, gain: 0.24, pattern: { '*': 'x...x...x...x...', C: 'x.......x.......' } },
      { inst: 'hat', min: 0.45, gain: 0.02, pattern: { '*': 'x.xxx.xxx.xxx.xo', C: '................' } },
      { inst: 'stab', min: 0, gain: 0.08, octave: -12, bright: 0.6, pattern: { A: 'X.....x...x.x...', B: 'X...............', C: 'X...............' }, send: 0.3 },
      { inst: 'brass', min: 0.7, gain: 0.08, bright: 0.85, send: 0.4 },
      { inst: 'metal', min: 0.7, gain: 0.05, pattern: { '*': 'x.......x.......', C: 'x...............' }, send: 0.6 },
      { inst: 'timpani', min: 0.45, gain: 0.12, pattern: { '*': '................' }, fill: '........R.......', send: 0.4 },
      { inst: 'drum', min: 0.92, gain: 0.2, pattern: { '*': '..x...x...x...xx', C: '................' }, send: 0.2 },
      { inst: 'riser', min: 0, gain: 0.06, pattern: { '*': '................' }, fill: 'x...............', sections: ['C'], send: 0.5 },
    ],
  },

  // 요격 공중전 (A단조, 140bpm, 16마디 ≈ 27초): 엔진처럼 달리는 8분 베이스, 16분 하이햇, 필터 아르페지오.
  air: {
    bpm: 140,
    adaptive: true,
    sections: [
      { name: 'A', chords: ['Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'Esus4'] },
      { name: 'B', chords: ['Am', 'F', 'Dm', 'E', 'Am', 'F', 'Dm', 'E7b9'] },
      // C (결정 52): 반복을 늘리는 변주 구간
      { name: 'C', chords: ['Dm', 'Am', 'Bb', 'F', 'Dm', 'Am', 'Bb', 'Esus4'] },
    ],
    layers: [
      { inst: 'pad', min: 0, gain: 0.035, cutoff: 1400, send: 0.4 },
      { inst: 'bass', min: 0, gain: 0.19, pattern: { '*': '0.0.3.0.0.0.3.0.' } },
      { inst: 'kick', min: 0, gain: 0.32, pattern: { '*': 'x...x...x...x...' } },
      { inst: 'hat', min: 0.3, gain: 0.03, pattern: { '*': 'xxxxxxxxxxxxxxxo' } },
      { inst: 'snare', min: 0.3, gain: 0.11, pattern: { '*': '....X.......X...' }, fill: '....X.......X.rr' },
      { inst: 'arp', min: 0.45, gain: 0.045, octave: 12, pattern: { '*': '0120312031203120' }, send: 0.3 },
      { inst: 'stab', min: 0.6, gain: 0.08, bright: 0.8, pattern: { '*': 'X.....x.....x...' }, send: 0.3 },
      { inst: 'drum', min: 0.75, gain: 0.28, pattern: { '*': 'x.......x.x.....' }, fill: 'x.......x.x.xxxx' },
    ],
  },
};

/** 2차 악보 (타이틀·지휘소 → 기지 곡) */
export const TRACKS_V1: Record<TrackId, TrackDef> = { ...V1, title: V1.base, command: V1.base };

/** 지금 기본 악보 (3차, 결정 72) */
export const TRACKS: Record<TrackId, TrackDef> = TRACKS_V2;

export const SCORES: Record<ScoreId, Record<TrackId, TrackDef>> = { v1: TRACKS_V1, v2: TRACKS_V2 };

/** 곡 한 바퀴의 마디 수 */
export function cycleBars(def: TrackDef): number {
  return def.sections.reduce((n, s) => n + s.chords.length, 0);
}

/** 곡의 n번째 마디가 속한 구간과 구간 안 마디 번호 */
export function barAt(def: TrackDef, bar: number): { section: SectionDef; inSection: number } {
  let b = bar % cycleBars(def);
  for (const section of def.sections) {
    if (b < section.chords.length) return { section, inSection: b };
    b -= section.chords.length;
  }
  return { section: def.sections[0], inSection: 0 };
}

/** 층이 이 마디에 쓰는 패턴 (구간·채움 마디 반영). null 이면 쉰다 */
export function layerPattern(layer: LayerDef, section: string, inSection: number): string | null {
  if (layer.sections && !layer.sections.includes(section)) return null;
  if (layer.bars && !layer.bars.includes(inSection)) return null;
  if (layer.fill && inSection % 4 === 3) return layer.fill;
  const p = layer.pattern;
  if (p === undefined) return null;
  if (typeof p === 'string') return p;
  return p[section] ?? p['*'] ?? null;
}

/** 강도 문턱: 켜기는 min 에서, 끄기는 min - HYSTERESIS 아래에서 */
export const HYSTERESIS = 0.08;
export function gateOn(wasOn: boolean, level: number, min: number): boolean {
  if (min <= 0) return true;
  return wasOn ? level >= min - HYSTERESIS : level >= min;
}

/** 마디마다 강도를 목표 쪽으로 이만큼 따라간다 (2~3마디면 거의 도달) */
export const SMOOTH = 0.55;

/** 구간 선율(section.melody·lines)을 읽는 악기 */
const MELODIC: ReadonlySet<Inst> = new Set<Inst>(['brass', 'horn', 'bell', 'lead']);
/** 사람이 친 듯 흔드는 악기 */
const HUMAN: ReadonlySet<Inst> = new Set<Inst>(['taiko', 'rim', 'click', 'marcato', 'drum', 'snare']);

const LOOKAHEAD = 0.15;
const INTERVAL_MS = 25;
/** 잔향 크기 (전체) */
const REVERB_WET = 0.32;

interface LayerBus {
  gate: GainNode;
  on: boolean;
}

/** 'auto' 는 기기 코어 수와 예약 지연을 보고 고른다 */
export type QualitySetting = MusicQuality | 'auto';

/** 예약 타이머가 이만큼(초) 넘게 늦으면 끊김 한 번으로 센다 */
export const STALL_SEC = 0.12;
/** 이 시간(초) 안에 끊김이 STALL_LIMIT 번이면 가벼운 판으로 내린다 */
export const STALL_WINDOW = 20;
export const STALL_LIMIT = 4;

/** 기기 정보로 본 첫 품질: 논리 코어 2개 이하 또는 메모리 2GB 이하면 가볍게 */
export function initialQuality(nav: { hardwareConcurrency?: number; deviceMemory?: number } | undefined): MusicQuality {
  if (!nav) return 'full';
  if ((nav.hardwareConcurrency ?? 8) <= 2) return 'lite';
  if ((nav.deviceMemory ?? 8) <= 2) return 'lite';
  return 'full';
}

export class MusicPlayer {
  private track: TrackId | null = null;
  private pending: TrackId | null | undefined = undefined;
  private step = 0;
  private bar = 0;
  private nextTime = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private target = 0;
  /** 평활한 강도 (마디마다 갱신) */
  private level = 0;
  private paused = false;
  /** 곡 전환 시 페이드용 */
  private readonly fader: GainNode;
  private readonly reverbIn: AudioNode;
  private readonly buses = new Map<string, LayerBus>();
  /** 층(번호)별로 화음 지속음을 다음에 다시 칠 마디 (같은 화음이 이어지면 길게 끈다) */
  private readonly sustainUntil = new Map<number, number>();
  private score: ScoreId = 'v2';
  private pendingScore: ScoreId | undefined = undefined;
  private qualitySetting: QualitySetting = 'auto';
  private quality: MusicQuality = 'full';
  /** 예약 타이머가 늦은 시각들 (오디오 시계 기준) */
  private stalls: number[] = [];
  private lastSchedule = -1;
  /** 결정적인 의사 난수 (blip) */
  private seed = 0x2f6e2b1;
  private urgency = 0;

  /** 예약이 돌고 있는가 (타이머 또는 수동 tick) */
  private running = false;

  constructor(
    private readonly c: BaseAudioContext,
    out: AudioNode,
    /** true 면 타이머 없이 tick() 으로만 예약한다 (오프라인 렌더) */
    private readonly manual = false,
  ) {
    // 출력: 곡 페이더 → 고역을 조금 다듬는 필터 → 음악 버스
    const tame = c.createBiquadFilter();
    tame.type = 'lowpass';
    tame.frequency.value = 8500;
    tame.Q.value = 0.5;
    tame.connect(out);
    this.fader = c.createGain();
    this.fader.connect(tame);
    this.reverbIn = reverb(c, this.fader, 3.2, REVERB_WET);
    this.quality = initialQuality(typeof navigator === 'undefined' ? undefined : (navigator as { hardwareConcurrency?: number; deviceMemory?: number }));
    setOrchestraQuality(this.quality);
  }

  /** 악보 판 (v1 = 2차, v2 = 3차). 연주 중이면 다음 마디 경계에서 같은 장면의 곡을 처음부터 바꿔 연주한다 */
  setScore(s: ScoreId): void {
    if (this.currentScore === s) return;
    if (this.track === null || !this.running) {
      this.score = s;
      this.pendingScore = undefined;
      return;
    }
    this.pendingScore = s;
  }

  get currentScore(): ScoreId {
    return this.pendingScore ?? this.score;
  }

  /** 품질: 'auto' 는 기기·예약 지연을 보고, 'full'·'lite' 는 고정 */
  setQuality(q: QualitySetting): void {
    this.qualitySetting = q;
    this.stalls = [];
    if (q !== 'auto') this.applyQuality(q);
  }

  get musicQuality(): { setting: QualitySetting; active: MusicQuality } {
    return { setting: this.qualitySetting, active: this.quality };
  }

  private applyQuality(q: MusicQuality): void {
    this.quality = q;
    setOrchestraQuality(q);
  }

  /** 예약 지연 감시: 메인 스레드가 막혀 타이머가 자주 늦으면 가벼운 판으로 내린다 (auto 일 때만) */
  private watchStall(now: number): void {
    if (this.manual) return;
    const gap = this.lastSchedule < 0 ? 0 : now - this.lastSchedule;
    this.lastSchedule = now;
    if (gap < STALL_SEC) return;
    this.stalls = this.stalls.filter((t) => now - t < STALL_WINDOW);
    this.stalls.push(now);
    if (this.qualitySetting === 'auto' && this.quality === 'full' && this.stalls.length >= STALL_LIMIT) this.applyQuality('lite');
  }

  private get defs(): Record<TrackId, TrackDef> {
    return SCORES[this.score];
  }

  get current(): TrackId | null {
    return this.pending !== undefined ? this.pending : this.track;
  }

  /** 지금 평활한 강도 (검증용) */
  get smoothedIntensity(): number {
    return this.level;
  }

  setIntensity(v: number): void {
    this.target = Math.min(1, Math.max(0, v));
  }

  /** 긴급도 0~1 (탈출 접근 0.4 · 착륙 대기 0.7 · 마감 임박 1). 다음 마디부터 반영한다 */
  setUrgency(v: number): void {
    this.urgency = Math.min(1, Math.max(0, v));
  }

  get currentUrgency(): number {
    return this.urgency;
  }

  /** 곡 지정. 연주 중이면 다음 마디 경계에서 바꾸고, null 이면 서서히 멈춘다. */
  play(id: TrackId | null): void {
    if (this.current === id) return;
    const now = this.c.currentTime;
    if (this.track === null || !this.running) {
      this.pending = undefined;
      this.begin(id, now);
      return;
    }
    if (id === null) {
      this.fadeTo(0, 1.5);
      this.pending = null;
      return;
    }
    this.pending = id;
  }

  private begin(id: TrackId | null, now: number): void {
    this.track = id;
    this.step = 0;
    this.bar = 0;
    this.sustainUntil.clear();
    if (id === null) {
      this.stopTimer();
      return;
    }
    this.level = this.target;
    this.nextTime = now + 0.05;
    this.fader.gain.cancelScheduledValues(now);
    this.fader.gain.setValueAtTime(0.0001, now);
    this.fader.gain.exponentialRampToValueAtTime(1, now + 2);
    this.startTimer();
  }

  private fadeTo(v: number, sec: number): void {
    const now = this.c.currentTime;
    const g = this.fader.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(0.0001, g.value), now);
    g.exponentialRampToValueAtTime(Math.max(0.0001, v), now + sec);
  }

  /** 일시정지: 예약을 멈추고 음악을 낮춘다 */
  setPaused(p: boolean): void {
    if (this.paused === p) return;
    this.paused = p;
    if (p) {
      this.fadeTo(0.0001, 0.3);
      this.stopTimer();
    } else if (this.track) {
      this.nextTime = this.c.currentTime + 0.05;
      this.fadeTo(1, 0.6);
      this.startTimer();
    }
  }

  private startTimer(): void {
    if (this.running || this.paused) return;
    this.running = true;
    if (!this.manual) this.timer = setInterval(() => this.schedule(), INTERVAL_MS);
  }

  private stopTimer(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.running = false;
    this.lastSchedule = -1;
  }

  /** 수동 예약 (오프라인 렌더): 지금 시각 + 미리 보기 구간까지 예약한다 */
  tick(): void {
    if (this.running) this.schedule();
  }

  dispose(): void {
    this.stopTimer();
    this.fader.disconnect();
  }

  /** 곡·층마다 하나: 켜고 끄는 음량 + 잔향 보내기 */
  private bus(track: TrackId, i: number, layer: LayerDef): LayerBus {
    const key = `${this.score}:${track}:${i}`;
    let b = this.buses.get(key);
    if (!b) {
      const gate = this.c.createGain();
      gate.gain.value = 0;
      gate.connect(this.fader);
      if (layer.send) {
        const s = this.c.createGain();
        s.gain.value = layer.send;
        gate.connect(s).connect(this.reverbIn);
      }
      b = { gate, on: false };
      this.buses.set(key, b);
    }
    return b;
  }

  private schedule(): void {
    const now = this.c.currentTime;
    this.watchStall(now);
    // 악기 품질은 모듈 공용 값이라, 오프라인 렌더용 다른 재생기가 바꿔 놓았을 수 있다. 예약할 때마다 내 값을 건다
    setOrchestraQuality(this.quality);
    // 탭 복귀 등으로 크게 밀렸으면 지금부터 다시 잡는다 (몰아서 연주하지 않음)
    if (this.nextTime < now - 0.2) this.nextTime = now + 0.05;
    while (this.track && this.nextTime < now + LOOKAHEAD) {
      if (this.step === 0 && (this.pending !== undefined || this.pendingScore !== undefined)) {
        const next = this.pending !== undefined ? this.pending : this.track;
        this.pending = undefined;
        if (next === null) {
          this.track = null;
          this.stopTimer();
          return;
        }
        if (this.pendingScore !== undefined) this.score = this.pendingScore;
        this.pendingScore = undefined;
        // 이전 곡(또는 이전 판) 층은 천천히 닫는다
        const prefix = `${this.score}:${next}:`;
        for (const [key, b] of this.buses) {
          if (!key.startsWith(prefix) && b.on) {
            b.on = false;
            b.gate.gain.setTargetAtTime(0, this.nextTime, 0.4);
          }
        }
        this.track = next;
        this.bar = 0;
        this.sustainUntil.clear();
        this.fadeTo(1, 0.5);
        continue;
      }
      const def = this.defs[this.track];
      const stepDur = 60 / def.bpm / 4;
      if (this.step === 0) this.beginBar(this.track, def, this.nextTime, stepDur);
      this.playStep(this.track, def, this.nextTime, stepDur);
      this.nextTime += stepDur;
      this.step = (this.step + 1) % 16;
      if (this.step === 0) this.bar++;
    }
  }

  /** 마디 시작: 강도를 평활하고 층을 켜고 끈다 */
  private beginBar(id: TrackId, def: TrackDef, t: number, stepDur: number): void {
    this.level += (this.target - this.level) * SMOOTH;
    const ramp = stepDur * 4; // 한 박에 걸쳐 오르내림
    def.layers.forEach((layer, i) => {
      const b = this.bus(id, i, layer);
      const urgentOk = layer.urgent === undefined || this.urgency >= layer.urgent;
      const calmOk = layer.calm === undefined || this.urgency < layer.calm;
      const liteOk = !(layer.heavy && this.quality === 'lite');
      const on = (!def.adaptive || gateOn(b.on, this.level, layer.min)) && urgentOk && calmOk && liteOk;
      if (on !== b.on || (on && b.gate.gain.value === 0)) {
        b.gate.gain.setTargetAtTime(on ? 1 : 0, t, on ? ramp * 0.5 : ramp);
      }
      b.on = on;
    });
  }

  private rand(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 0x100000000;
  }

  private playStep(id: TrackId, def: TrackDef, t: number, stepDur: number): void {
    const c = this.c;
    const { section, inSection } = barAt(def, this.bar);
    const chord = parseChord(section.chords[inSection]);
    const s = this.step;
    const barDur = stepDur * 16;

    def.layers.forEach((layer, i) => {
      const b = this.bus(id, i, layer);
      if (!b.on) return;
      const out = b.gate;
      const oct = layer.octave ?? 0;
      const g = layer.gain * (def.level ?? 1);
      const pan = layer.pan ?? 0;
      if (layer.sections && !layer.sections.includes(section.name)) return;
      switch (layer.inst) {
        case 'pad':
        case 'strings':
        case 'coldPad': {
          if (s !== 0 || this.bar < (this.sustainUntil.get(i) ?? -1)) return;
          // 같은 화음이 이어지는 마디 수만큼 길게 (구간 끝까지)
          let n = 1;
          while (inSection + n < section.chords.length && section.chords[inSection + n] === section.chords[inSection]) n++;
          this.sustainUntil.set(i, this.bar + n);
          const dur = barDur * n + 0.3;
          if (layer.inst === 'pad') pad(c, out, chord.iv.map((v) => chord.root + 12 + v + oct), t, dur, g, layer.cutoff);
          else if (layer.inst === 'coldPad') coldPad(c, out, voiceChord(chord, 'close', oct), t, dur, g, layer.cutoff);
          else ensemble(c, out, voiceChord(chord, layer.voicing ?? 'open', oct), t, dur, g, { cutoff: layer.cutoff });
          return;
        }
        case 'drone':
          if (s === 0 && inSection % 4 === 0) drone(c, out, chord.root + oct, t, barDur * 4 + 0.5, g);
          return;
        case 'blip':
          if (s % 2 === 0 && this.rand() < (layer.chance ?? 0.1)) {
            const pent = [0, 3, 5, 7, 10];
            blip(c, out, chord.root + 12 + oct + pent[Math.floor(this.rand() * pent.length)], t, g);
          }
          return;
        default:
          break;
      }
      // 선율: 패턴이 없거나 line 을 지정한 선율 악기는 구간 선율을 읽는다
      if (MELODIC.has(layer.inst) && (layer.line !== undefined || layer.pattern === undefined)) {
        if (layer.bars && !layer.bars.includes(inSection)) return;
        const notes = layer.line !== undefined ? section.lines?.[layer.line] : section.melody;
        for (const [bar, step, m, len] of notes ?? []) {
          if (bar !== inSection || step !== s) continue;
          const dur = stepDur * len;
          if (layer.inst === 'brass') brass(c, out, m + oct, t, dur, g, layer.bright ?? 0.5);
          else if (layer.inst === 'horn') horn(c, out, m + oct, t, dur, g, layer.bright ?? 0.4, pan);
          else if (layer.inst === 'bell') coldBell(c, out, m + oct, t, dur, g, pan);
          else lead(c, out, m + oct, t, dur, g, layer.bright ?? 0.6);
        }
        return;
      }
      const pat = layerPattern(layer, section.name, inSection);
      if (!pat) return;
      const ch = pat[s];
      if (ch === undefined || ch === '.' || ch === '-') return;
      let acc = ch === 'X' ? 1.35 : ch === 'g' ? 0.45 : 1;
      let at = t;
      // 사람이 친 듯: 북·현 마르카토만 세기 ±8%, 시각 ±4ms
      if (def.humanize && HUMAN.has(layer.inst)) {
        acc *= 0.92 + this.rand() * 0.16;
        at = t + (this.rand() - 0.5) * 0.008;
      }
      switch (layer.inst) {
        case 'drum':
          bigDrum(c, out, at, g * acc);
          if (ch === 'r') bigDrum(c, out, at + stepDur / 2, g * 0.7);
          break;
        case 'snare':
          if (ch === 'r') {
            snare(c, out, at, g * 0.7);
            snare(c, out, at + stepDur / 2, g * 0.6);
          } else snare(c, out, at, g * acc);
          break;
        case 'kick':
          kick(c, out, at, g * acc);
          break;
        case 'hat':
          hat(c, out, at, g * acc, ch === 'o');
          break;
        case 'metal':
          metal(c, out, at, g * acc);
          break;
        case 'pulse':
          pulse(c, out, at, g * acc);
          break;
        case 'tick':
          clockTick(c, out, at, g * acc, oct);
          break;
        case 'riser':
          riser(c, out, chord.root + 24 + oct, at, stepDur * (16 - s), g * acc);
          break;
        case 'timpani':
          if (ch === 'R') timpani(c, out, chord.root + oct, at, g, stepDur * (16 - s));
          else timpani(c, out, chord.root + oct, at, g * acc);
          break;
        case 'taiko':
          taiko(c, out, at, g * acc, layer.pitch ?? 1, ch === 'X', pan);
          break;
        case 'rim':
          rim(c, out, at, g * acc, pan);
          break;
        case 'click':
          // 좌우를 번갈아 흩는다
          click(c, out, at, g * acc, s % 2 ? 0.5 : -0.5, ch === 'o');
          break;
        case 'stab': {
          const notes = chord.iv.slice(0, 3).map((v) => chord.root + 24 + v + oct);
          stab(c, out, notes, at, stepDur * (ch === 'X' ? 4 : 1.5), g * acc, layer.bright ?? 0.8);
          break;
        }
        case 'brassHit':
          // 낮은 금관: 저음 + 근음 위 3화음
          brassHit(c, out, [bassOf(chord) + oct, ...chord.iv.slice(0, 3).map((v) => chord.root + 12 + v + oct)], at, stepDur * (ch === 'X' ? 12 : 4), g * acc);
          break;
        default: {
          const d = Number(ch);
          if (!Number.isFinite(d)) break;
          // 뒤따르는 '-' 만큼 길게
          let len = 1;
          while (pat[s + len] === '-') len++;
          const m = chordTone(chord, d, oct);
          const dur = stepDur * len * 0.95;
          switch (layer.inst) {
            case 'ostinato':
              ostinato(c, out, m, at, dur, g, layer.bright ?? 0.7);
              break;
            case 'bass':
              subBass(c, out, m - 12, at, dur, g);
              break;
            case 'arp':
              arpNote(c, out, m, at, stepDur * len * 0.8, g);
              break;
            case 'marcato':
              marcato(c, out, m, at, dur, g * acc, layer.bright ?? 0.6, pan);
              break;
            case 'synthBass':
              synthBass(c, out, m - 12, at, dur, g * acc, layer.bright ?? 0.5);
              break;
            case 'sonar':
              sonar(c, out, m, at, g * acc, stepDur * 3);
              break;
            case 'bell':
              coldBell(c, out, m, at, stepDur * len * 2, g * acc, pan);
              break;
            case 'lead':
              lead(c, out, m, at, dur, g * acc, layer.bright ?? 0.6);
              break;
            default:
              break;
          }
        }
      }
    });
  }
}
