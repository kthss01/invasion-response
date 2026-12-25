// 새 캠페인 설정 화면의 그림: 권역 보너스 아이콘·장면, 난이도 도안, 작은 지도. 모두 코드로 그린 자체 도안이다 [잠정].
// 그리기 함수는 단색 사각형만 쓰고(Pen) DOM 을 쓰지 않는다. 캔버스로 만드는 일은 view.ts 가 한다.
import { GRID_COLS, GRID_ROWS, landGrid, regionGrid } from '../command/geo';
import { PAL } from '../command/icons';
import type { PixelArt } from '../command/pixel';
import { ALIEN, SOLDIER, put, type Pen } from '../shift/scenePen';
import type { CampaignSetupView } from './setup';

/** 권역 장면 크기 (도트). 화면에는 2배(208×112)로 보인다 */
export const AREA_SCENE_W = 104;
export const AREA_SCENE_H = 56;
/** 난이도 도안 크기 (도트). 화면에는 2배(96×32) */
export const DIFF_W = 48;
export const DIFF_H = 16;
/** 작은 지도의 격자 한 칸 (캔버스 px) */
export const MAP_CELL = 2;

const ICON_PAL = { ...PAL, p: '#a88bff', P: '#6a4fd0', e: '#0a0f15', m: '#e070ff', u: '#8f8aa6', U: '#6f6a85' };
const art = (rows: string[]): PixelArt => ({ rows, palette: ICON_PAL });

/** 권역 보너스 아이콘 (14×14, 외곽선을 더해 16×16). 화면에는 2배(32px) */
export const AREA_ICONS: Record<string, PixelArt> = {
  // 공동 연구망: 보라 시약 플라스크와 공구 톱니
  area_na: art([
    '...cccc.......',
    '....cc........',
    '....cc........',
    '...cwwc.......',
    '..cwwwwc..y.y.',
    '.cppppppcyyyyy',
    '.cpwpppPc.yAy.',
    'cppppppPPyyyyy',
    'cpppwppPPcy.y.',
    'cppppPPPPc....',
    '.cccccccc.....',
    '..............',
    '..............',
    '..............',
  ]),
  // 생체 해석 공조: 큰 눈의 외계체 머리
  area_sa: art([
    '....uuuuuu....',
    '..uuuuuuuuuu..',
    '.uucuuuuuuuuU.',
    '.ucuuuuuuuuuU.',
    'uueeeuuuueeeuU',
    'ueeeeeuueeeeeU',
    'uemeeeuuemeeeU',
    'uueeeuuuueeeUU',
    '.uuuuuuuuuuUU.',
    '.uuuuuuuuuUUU.',
    '..uuuueeuUUU..',
    '...uuuuuUUU...',
    '....uuuUUU....',
    '.....UUUU.....',
  ]),
  // 장교 교류 협정: 별과 겹 갈매기 계급장
  area_eu: art([
    '......ww......',
    '.....wyyw.....',
    '.wyyyyyyyyyyw.',
    '..wyyyyyyyyA..',
    '...yyyyyyyA...',
    '..yyyA..yyyA..',
    '..............',
    'aaa........aaa',
    '.aaaa....aaaA.',
    '...aaaaaaaaA..',
    'AAA..aaaa..AAA',
    '.AAAA....AAAA.',
    '...AAAAAAAA...',
    '.....AAAA.....',
  ]),
  // 항공 지원 협정: 위에서 본 요격기
  area_afme: art([
    '......bb......',
    '.....bbbB.....',
    '.....bwwB.....',
    '.....bwwB.....',
    '....bbbbBB....',
    '...bbbbbbBB...',
    '.bbbbbbbbbbBB.',
    'bbbbbbbbbbbbBB',
    'BBBB.bbbB.BBBB',
    '.....bbbB.....',
    '.....bbbB.....',
    '....bbbbBB....',
    '...BBB..BBB...',
    '......aa......',
  ]),
  // 재정 분담 협정: 쌓인 금화
  area_apac: art([
    '..............',
    '.....yyyyyy...',
    '...yywwyyyyyA.',
    '...yyyyyyyyAA.',
    '...AyyyyyyAAA.',
    '...yAAAAAAyAA.',
    '...AyyyyyyAAA.',
    '.yyyAAAAAAyy..',
    'yywwyyyyyyyyA.',
    'yyyyyyyyyyyAA.',
    'AyyyyyyyyyAAA.',
    'yAAAAAAAAAyAA.',
    'AyyyyyyyyyAA..',
    '.AAAAAAAAAA...',
  ]),
};

function r(p: Pen, x: number, y: number, w: number, h: number, color: string): void {
  p.fillStyle = color;
  p.fillRect(x, y, w, h);
}

function stamp(p: Pen, rows: readonly string[], x: number, y: number, pal: Readonly<Record<string, string>>): void {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const c = pal[row[i]];
      if (c) r(p, x + i, y + j, 1, 1, c);
    }
  });
}

interface Person {
  coat: string;
  dark: string;
  hat?: string;
  legs?: string;
  /** 왼쪽을 본다 */
  left?: boolean;
}

/** 작은 사람 (6×11). foot 은 발바닥 줄 */
function person(p: Pen, x: number, foot: number, o: Person): void {
  const y = foot - 11;
  r(p, x + 1, y, 4, 4, '#e0b48c');
  r(p, x + 1, y, 4, o.hat ? 2 : 1, o.hat ?? '#3a2c22');
  r(p, o.left ? x + 1 : x + 4, y + 2, 1, 1, '#0a0f15');
  r(p, x, y + 4, 6, 4, o.coat);
  r(p, x + 4, y + 4, 2, 4, o.dark);
  r(p, x + 1, y + 8, 2, 3, o.legs ?? '#2b3944');
  r(p, x + 3, y + 8, 2, 3, '#1a242c');
}

const STARS = [[8, 3], [21, 6], [37, 2], [58, 4], [70, 2], [80, 7], [97, 3], [44, 7]] as const;

/** 방 틀: 테두리, 안쪽 벽, 바닥 */
function room(p: Pen, x: number, y: number, w: number, h: number): void {
  r(p, x, y, w, h, '#51626e');
  r(p, x + 1, y + 1, w - 2, h - 2, '#0e1820');
  r(p, x + 1, y + h - 4, w - 2, 3, '#22313c');
  r(p, x + 1, y + h - 4, w - 2, 1, '#34485a');
}

/** 북미 · 공동 연구망: 지하에 연구동(보라)이 서 있고 옆 칸에 공작동을 짓는다 */
function sceneResearchNet(p: Pen): void {
  r(p, 0, 0, 104, 11, '#0a1420');
  for (const [x, y] of STARS) r(p, x, y, 1, 1, '#9fb6c9');
  r(p, 0, 11, 104, 1, '#3f6a45');
  r(p, 0, 12, 104, 20, '#3a2a1d');
  r(p, 0, 32, 104, 16, '#33241a');
  r(p, 0, 48, 104, 8, '#2a1d15');
  for (const [x, y] of [[3, 15], [22, 50], [47, 52], [70, 14], [90, 51], [99, 30], [2, 40], [60, 53]] as const) r(p, x, y, 2, 1, '#4a372a');
  for (const [x, y] of [[12, 52], [34, 14], [84, 13], [100, 44], [1, 26]] as const) r(p, x, y, 3, 1, '#231710');
  // 지상: 접시 안테나와 승강 통로 입구
  r(p, 14, 5, 1, 6, '#5b6c78');
  r(p, 11, 3, 7, 1, '#8a99a3');
  r(p, 12, 4, 5, 1, '#5b6c78');
  r(p, 47, 5, 10, 6, '#3d4b55');
  r(p, 47, 5, 10, 1, '#6f8394');
  r(p, 51, 7, 2, 4, '#ffb84a');
  // 승강 통로
  r(p, 49, 11, 6, 37, '#1a242c');
  r(p, 50, 11, 4, 37, '#0b1218');
  r(p, 51, 11, 1, 37, '#2b3944');
  r(p, 50, 27, 4, 5, '#c98f33');
  r(p, 51, 28, 2, 2, '#ffe2ad');
  // 왼쪽 방: 연구동. 표본 관 셋과 연구원
  room(p, 5, 17, 44, 31);
  r(p, 8, 19, 38, 24, '#141a30');
  r(p, 18, 18, 12, 1, '#cdbdff');
  for (const x of [9, 17, 25]) {
    r(p, x, 23, 6, 2, '#8a99a3');
    r(p, x, 25, 6, 18, '#2a3a55');
    r(p, x + 1, 25, 4, 18, '#6a4fd0');
    r(p, x + 1, 25, 1, 18, '#a88bff');
    r(p, x + 2, 31 + (x % 3), 2, 5, '#cdbdff');
    r(p, x + 3, 33 + (x % 3), 1, 2, '#e9e2ff');
  }
  person(p, 32, 44, { coat: '#e8eef0', dark: '#aab8bf' });
  r(p, 39, 39, 8, 1, '#8a99a3');
  r(p, 40, 40, 1, 4, '#51626e');
  r(p, 45, 40, 1, 4, '#51626e');
  r(p, 40, 32, 6, 6, '#1b2933');
  r(p, 41, 33, 4, 4, '#6cf08a');
  r(p, 41, 35, 4, 1, '#2f9e57');
  // 오른쪽 방: 짓는 중인 공작동. 왼쪽 절반만 끝났고 오른쪽은 비계다
  room(p, 55, 17, 44, 31);
  r(p, 66, 18, 10, 1, '#ffe2ad');
  r(p, 58, 23, 12, 1, '#3d4b55');
  for (const x of [59, 62, 65, 68]) r(p, x, 24, 1, 6, '#8a99a3');
  r(p, 58, 39, 12, 1, '#8a99a3');
  r(p, 59, 40, 1, 4, '#51626e');
  r(p, 68, 40, 1, 4, '#51626e');
  r(p, 60, 35, 4, 4, '#c98f33');
  r(p, 60, 35, 4, 1, '#ffd166');
  r(p, 65, 37, 3, 2, '#8a99a3');
  r(p, 82, 17, 17, 31, '#33241a');
  for (const x of [83, 90, 97]) r(p, x, 17, 1, 31, '#c98f33');
  for (const y of [17, 25, 34, 43]) r(p, 83, y, 15, 1, '#c98f33');
  for (let i = 0; i < 7; i++) {
    r(p, 84 + i, 26 + i, 1, 1, '#8a6b2c');
    r(p, 96 - i, 35 + i, 1, 1, '#8a6b2c');
  }
  person(p, 74, 44, { coat: '#c98f33', dark: '#8a6b2c', hat: '#ffd166' });
  r(p, 80, 38, 2, 1, '#c98f33');
  for (const [x, y, c] of [[82, 37, '#ffffff'], [81, 35, '#ffe08a'], [84, 38, '#ffe08a'], [83, 40, '#ff9a3a'], [80, 41, '#ff9a3a'], [85, 35, '#ffd166']] as const) r(p, x, y, 1, 1, c);
  // 지상 기중기가 자재를 내린다
  r(p, 78, 8, 14, 1, '#c98f33');
  r(p, 78, 8, 1, 3, '#c98f33');
  r(p, 74, 9, 6, 2, '#8a6b2c');
  r(p, 87, 9, 1, 10, '#8a99a3');
  r(p, 84, 19, 7, 5, '#5d6f50');
  r(p, 84, 19, 7, 1, '#8ea37a');
}

/** 남미 · 생체 해석 공조: 수술등 아래 외계체를 눕혀 놓은 해부실 */
function sceneAutopsy(p: Pen): void {
  r(p, 0, 0, 104, 56, '#0f1d24');
  for (let x = 6; x < 104; x += 14) r(p, x, 4, 1, 36, '#15272f');
  r(p, 0, 0, 104, 4, '#0a151a');
  r(p, 0, 40, 104, 16, '#18282f');
  r(p, 0, 40, 104, 1, '#2a4049');
  r(p, 0, 48, 104, 1, '#13212a');
  for (let x = 10; x < 104; x += 20) r(p, x, 41, 1, 15, '#13212a');
  // 수술등과 빛
  for (let i = 0; i < 28; i++) {
    const half = 8 + Math.round(i * 0.75);
    r(p, 52 - half, 6 + i, half * 2, 1, i % 2 ? '#17333c' : '#193943');
  }
  r(p, 42, 1, 20, 3, '#51626e');
  r(p, 44, 4, 16, 2, '#eafff4');
  r(p, 51, 0, 2, 1, '#51626e');
  // 왼쪽 벽: 유전자 화면과 표본 병
  r(p, 4, 9, 16, 15, '#0a1217');
  r(p, 5, 10, 14, 13, '#1a1433');
  for (let i = 0; i < 6; i++) {
    const s = [0, 2, 3, 2, 0, -2][i];
    r(p, 10 + s, 11 + i * 2, 2, 1, '#a88bff');
    r(p, 12 - s, 11 + i * 2, 2, 1, '#e070ff');
    r(p, 9 + Math.min(s, -s) + 2, 12 + i * 2, 4, 1, '#3d2f7a');
  }
  r(p, 4, 33, 16, 1, '#51626e');
  for (const [x, c] of [[5, '#6cf08a'], [10, '#a88bff'], [15, '#6cf08a']] as const) {
    r(p, x, 27, 4, 6, '#22313c');
    r(p, x + 1, 28, 2, 5, c);
    r(p, x, 26, 4, 1, '#8a99a3');
  }
  // 오른쪽 벽: 파형 화면
  r(p, 84, 9, 17, 13, '#0a1217');
  r(p, 85, 10, 15, 11, '#0d2a22');
  for (const [x, y] of [[86, 16], [87, 16], [88, 15], [89, 13], [90, 17], [91, 19], [92, 15], [93, 16], [94, 16], [95, 14], [96, 12], [97, 17], [98, 16]] as const) r(p, x, y, 1, 1, '#6cf08a');
  r(p, 86, 11, 5, 1, '#2f9e57');
  // 해부대와 외계체
  r(p, 47, 37, 10, 8, '#51626e');
  r(p, 47, 37, 3, 8, '#6f8394');
  r(p, 40, 45, 24, 2, '#3d4b55');
  r(p, 28, 35, 48, 2, '#9fb0ba');
  r(p, 28, 35, 48, 1, '#d5e2e8');
  r(p, 31, 25, 8, 1, '#d6d3e6');
  r(p, 30, 26, 10, 8, '#a7a3b8');
  r(p, 31, 34, 8, 1, '#8f8aa6');
  r(p, 38, 27, 2, 6, '#8f8aa6');
  r(p, 32, 28, 5, 4, '#0a0f15');
  r(p, 32, 28, 2, 1, '#e070ff');
  r(p, 40, 31, 2, 3, '#8f8aa6');
  r(p, 42, 29, 14, 6, '#8f8aa6');
  r(p, 42, 29, 14, 1, '#c5c1d8');
  r(p, 42, 34, 14, 1, '#6f6a85');
  r(p, 56, 31, 12, 4, '#8f8aa6');
  r(p, 56, 31, 12, 1, '#b9b5cc');
  r(p, 61, 31, 1, 4, '#6f6a85');
  r(p, 68, 28, 3, 7, '#a7a3b8');
  r(p, 68, 28, 3, 1, '#d6d3e6');
  r(p, 45, 31, 9, 1, '#6cf08a');
  r(p, 48, 32, 3, 1, '#2f9e57');
  r(p, 47, 35, 2, 6, '#8f8aa6');
  r(p, 47, 41, 2, 1, '#6f6a85');
  // 연구원 둘: 메스를 든 쪽과 기록하는 쪽
  person(p, 17, 50, { coat: '#e8eef0', dark: '#aab8bf', hat: '#7fd4c8' });
  r(p, 19, 42, 3, 1, '#7fd4c8');
  r(p, 23, 43, 4, 1, '#e8eef0');
  r(p, 27, 42, 3, 1, '#ffffff');
  person(p, 79, 50, { coat: '#e8eef0', dark: '#aab8bf', hat: '#7fd4c8', left: true });
  r(p, 80, 42, 3, 1, '#7fd4c8');
  r(p, 75, 44, 4, 3, '#22313c');
  r(p, 76, 45, 2, 1, '#6cf08a');
}

/** 유럽 · 장교 교류 협정: 전술 화면 앞에서 장교가 가르치고 대원들이 듣는다 */
function sceneBriefing(p: Pen): void {
  r(p, 0, 0, 104, 56, '#111c26');
  r(p, 0, 0, 104, 3, '#0a1218');
  for (let x = 12; x < 104; x += 26) r(p, x, 3, 1, 39, '#15222d');
  r(p, 0, 42, 104, 14, '#1a2630');
  r(p, 0, 42, 104, 1, '#2e4050');
  // 전술 화면: 푸른 지도와 붉은 표적, 호박색 진격 화살
  r(p, 22, 5, 60, 31, '#51626e');
  r(p, 23, 6, 58, 29, '#0a1a2c');
  for (let x = 29; x < 80; x += 9) r(p, x, 6, 1, 29, '#12304e');
  for (let y = 12; y < 34; y += 7) r(p, 23, y, 58, 1, '#12304e');
  for (const [x, y, w, h] of [[27, 10, 14, 7], [30, 17, 8, 6], [46, 9, 20, 9], [52, 18, 10, 8], [68, 14, 9, 12], [40, 26, 8, 5]] as const) {
    r(p, x, y, w, h, '#1d5586');
    r(p, x, y, w, 1, '#3a86c4');
  }
  for (const [x, y] of [[62, 12], [72, 19], [56, 22]] as const) {
    r(p, x - 1, y - 1, 4, 4, '#0a1a2c');
    r(p, x, y, 2, 2, '#ff6668');
  }
  for (let i = 0; i < 18; i++) r(p, 32 + i, 29 - Math.round(i * 0.6), 2, 1, '#ffb84a');
  r(p, 49, 16, 3, 3, '#ffb84a');
  r(p, 52, 17, 1, 1, '#ffb84a');
  // 양쪽 깃대의 삼각기 (실제 깃발이 아닌 단색 표식)
  r(p, 8, 8, 1, 34, '#8a99a3');
  r(p, 9, 9, 9, 6, '#2c5a92');
  r(p, 9, 9, 9, 1, '#5aa8ff');
  r(p, 12, 11, 3, 2, '#e4e9e9');
  r(p, 95, 8, 1, 34, '#8a99a3');
  r(p, 86, 9, 9, 6, '#ffb84a');
  r(p, 86, 11, 9, 2, '#1b1204');
  // 가르치는 장교(챙 모자·금색 견장)와 건너온 장교
  person(p, 84, 43, { coat: '#3d6a52', dark: '#2a4a3a', hat: '#2a4a3a' });
  r(p, 84, 33, 6, 1, '#1b2a22');
  r(p, 84, 36, 2, 1, '#ffd166');
  for (let i = 0; i < 9; i++) r(p, 83 - i, 37 - i, 1, 1, '#e4e9e9');
  person(p, 13, 43, { coat: '#2c5a92', dark: '#1d3d66', hat: '#1d3d66' });
  r(p, 13, 33, 6, 1, '#12263f');
  r(p, 17, 36, 2, 1, '#ffd166');
  // 앞줄: 듣는 대원들의 뒷모습
  for (const x of [24, 41, 58, 75]) {
    r(p, x, 48, 12, 8, '#22303a');
    r(p, x, 48, 12, 1, '#34485a');
    r(p, x + 3, 42, 6, 7, '#2f4250');
    r(p, x + 3, 42, 6, 1, '#587488');
    r(p, x + 3, 43, 1, 5, '#46606f');
  }
}

/** 아프리카·중동 · 항공 지원 협정: 저녁 사막이 보이는 격납고의 요격기 */
function sceneHangar(p: Pen): void {
  r(p, 0, 0, 104, 56, '#121b23');
  r(p, 0, 0, 104, 6, '#0b1218');
  for (let x = 0; x < 104; x += 13) {
    r(p, x, 0, 1, 6, '#22303a');
    for (let i = 0; i < 6; i++) r(p, x + 1 + i * 2, i, 2, 1, '#1a242c');
  }
  // 열린 문 너머: 해 질 녘 하늘과 모래 언덕
  r(p, 28, 7, 74, 33, '#0b1218');
  const sky: [number, number, string][] = [[8, 8, '#2a2440'], [16, 5, '#4a2f4e'], [21, 4, '#8a4450'], [25, 3, '#c9663f'], [28, 3, '#f09a3c'], [31, 3, '#ffc46a']];
  for (const [y, h, c] of sky) r(p, 30, y, 70, h, c);
  r(p, 78, 26, 10, 8, '#fff0c0');
  r(p, 80, 25, 6, 1, '#fff0c0');
  for (const [x, y] of [[36, 10], [50, 12], [64, 9], [92, 13]] as const) r(p, x, y, 1, 1, '#b6a8c9');
  r(p, 30, 34, 70, 6, '#6b4a2a');
  for (const [x, w] of [[30, 22], [58, 16], [84, 16]] as const) {
    r(p, x + 2, 32, w - 4, 1, '#8a6234');
    r(p, x, 33, w, 1, '#8a6234');
  }
  r(p, 44, 26, 1, 7, '#3a2c2a');
  r(p, 42, 25, 5, 1, '#3a2c2a');
  // 바닥과 유도선
  r(p, 0, 40, 104, 16, '#1b2730');
  r(p, 0, 40, 104, 1, '#34485a');
  for (let x = 4; x < 104; x += 16) r(p, x, 52, 9, 1, '#c98f33');
  // 요격기 옆모습 (기수 오른쪽)
  r(p, 34, 48, 54, 1, '#0f171d');
  r(p, 34, 27, 3, 10, '#7d93a6');
  r(p, 37, 30, 4, 7, '#7d93a6');
  r(p, 34, 27, 3, 1, '#d7e4ee');
  r(p, 34, 29, 3, 2, '#ffb84a');
  r(p, 30, 38, 4, 4, '#3d4b55');
  r(p, 29, 39, 1, 2, '#ff9a3a');
  r(p, 34, 36, 46, 7, '#9fb3c4');
  r(p, 34, 36, 46, 1, '#e3eef6');
  r(p, 34, 42, 46, 1, '#5b6c78');
  r(p, 80, 37, 5, 5, '#9fb3c4');
  r(p, 80, 37, 5, 1, '#e3eef6');
  r(p, 85, 38, 4, 3, '#9fb3c4');
  r(p, 89, 39, 2, 1, '#ff6668');
  r(p, 65, 33, 11, 3, '#4fc3d9');
  r(p, 66, 33, 5, 1, '#cfe9f0');
  r(p, 64, 35, 14, 1, '#5b6c78');
  r(p, 46, 41, 22, 2, '#7d93a6');
  r(p, 46, 41, 22, 1, '#b8c8d6');
  r(p, 50, 44, 13, 1, '#e4e9e9');
  r(p, 63, 44, 2, 1, '#ff6668');
  r(p, 42, 43, 1, 4, '#51626e');
  r(p, 41, 46, 3, 2, '#0a0f15');
  r(p, 73, 43, 1, 4, '#51626e');
  r(p, 72, 46, 3, 2, '#0a0f15');
  // 정비병과 공구 수레, 부품 상자
  person(p, 16, 50, { coat: '#c98f33', dark: '#8a6b2c', hat: '#ffd166' });
  r(p, 22, 43, 3, 1, '#c98f33');
  r(p, 25, 41, 1, 3, '#c3ccd2');
  r(p, 24, 41, 3, 1, '#c3ccd2');
  r(p, 4, 43, 9, 5, '#b8323f');
  r(p, 4, 43, 9, 1, '#ff5d6c');
  r(p, 5, 48, 2, 2, '#0a0f15');
  r(p, 10, 48, 2, 2, '#0a0f15');
  r(p, 93, 43, 9, 7, '#3c4a35');
  r(p, 93, 43, 9, 1, '#6d8060');
  r(p, 96, 46, 3, 2, '#c9b36a');
}

/** 아시아·태평양 · 재정 분담 협정: 불 켜진 밤 도시 앞에 쌓인 지원금 */
function sceneFunding(p: Pen): void {
  r(p, 0, 0, 104, 56, '#0a1420');
  for (const [x, y] of STARS) r(p, x, y, 1, 1, '#9fb6c9');
  r(p, 86, 5, 6, 6, '#e4e9e9');
  r(p, 87, 4, 4, 1, '#e4e9e9');
  r(p, 87, 11, 4, 1, '#e4e9e9');
  r(p, 89, 7, 2, 2, '#b6c2c6');
  // 먼 건물과 가까운 건물: 차가운 벽에 따뜻한 창
  for (const [x, w, h] of [[0, 9, 16], [12, 7, 22], [22, 10, 14], [36, 6, 26], [45, 11, 18], [60, 8, 23], [71, 9, 13], [84, 7, 20], [94, 10, 15]] as const) r(p, x, 40 - h, w, h, '#111f2e');
  r(p, 38, 10, 1, 5, '#111f2e');
  r(p, 63, 13, 1, 5, '#111f2e');
  for (const [x, w, h] of [[4, 11, 12], [17, 9, 17], [29, 12, 10], [48, 10, 14], [64, 12, 9], [80, 10, 16], [92, 12, 8]] as const) {
    r(p, x, 40 - h, w, h, '#16283a');
    r(p, x, 40 - h, 1, h, '#22384d');
    for (let wy = 42 - h; wy < 38; wy += 3) for (let wx = x + 2; wx < x + w - 1; wx += 3) if ((wx * 7 + wy * 13) % 5 < 2) r(p, wx, wy, 1, 2, (wx + wy) % 4 === 0 ? '#ffb84a' : '#ffd166');
  }
  // 부두 바닥
  r(p, 0, 40, 104, 16, '#1b2730');
  r(p, 0, 40, 104, 1, '#34485a');
  for (let x = 8; x < 104; x += 18) r(p, x, 41, 1, 15, '#141e26');
  // 열린 금고 상자와 금괴
  r(p, 22, 28, 30, 10, '#2b3944');
  r(p, 22, 28, 30, 1, '#6f8394');
  r(p, 24, 30, 26, 7, '#1a242c');
  r(p, 22, 38, 30, 12, '#3d4b55');
  r(p, 22, 38, 30, 1, '#8a99a3');
  r(p, 22, 49, 30, 1, '#22303a');
  r(p, 35, 42, 4, 4, '#ffd166');
  r(p, 36, 43, 2, 2, '#1b1204');
  for (const [x, y] of [[24, 35], [33, 35], [42, 35], [28, 32], [38, 32]] as const) {
    r(p, x, y, 8, 3, '#ffd166');
    r(p, x, y, 8, 1, '#fff3c4');
    r(p, x, y + 2, 8, 1, '#c97a1c');
    r(p, x + 7, y, 1, 3, '#c97a1c');
  }
  for (const [x, y] of [[30, 25], [41, 23], [47, 26], [26, 21]] as const) r(p, x, y, 1, 2, '#fff3c4');
  // 동전 탑과 오르는 화살
  for (const [x, n] of [[57, 3], [65, 5], [73, 8]] as const)
    for (let i = 0; i < n; i++) {
      r(p, x, 48 - i * 2, 7, 1, '#c97a1c');
      r(p, x, 47 - i * 2, 7, 1, '#ffe08a');
      r(p, x, 47 - i * 2, 2, 1, '#fff3c4');
    }
  for (let i = 0; i < 20; i++) r(p, 56 + i, 38 - Math.round(i * 0.55), 2, 1, '#6cf08a');
  r(p, 73, 24, 5, 1, '#6cf08a');
  r(p, 77, 24, 1, 5, '#6cf08a');
  // 지키는 대원과 보급 상자
  put(p, SOLDIER, 6, 40);
  r(p, 86, 38, 14, 12, '#3c4a35');
  r(p, 86, 38, 14, 1, '#6d8060');
  r(p, 91, 42, 4, 3, '#c9b36a');
  r(p, 89, 31, 10, 7, '#44543c');
  r(p, 89, 31, 10, 1, '#6d8060');
}

const AREA_SCENES: Record<string, (p: Pen) => void> = {
  area_na: sceneResearchNet,
  area_sa: sceneAutopsy,
  area_eu: sceneBriefing,
  area_afme: sceneHangar,
  area_apac: sceneFunding,
};

export function hasAreaScene(areaId: string): boolean {
  return areaId in AREA_SCENES;
}

/** 권역 보너스 장면 (104×56). 모르는 권역이면 아무것도 그리지 않는다 */
export function drawAreaScene(p: Pen, areaId: string): void {
  AREA_SCENES[areaId]?.(p);
}

const BRUTE = ['...uuuuu...', '..uaaaaau..', '.uaaaaaaau.', '.uarraarau.', '.uaaaaaaau.', 'uuaaaaaaauu', 'uaauaaauaau', 'uaauaaauaau', 'uaa.aaa.aau', '.u..aaa..u.', '....a.a....', '...aa.aa...', '...uu.uu...'];
const BRUTE_PAL = { a: '#b9697a', u: '#7a3f52', r: '#ffe08a' };

/** 난이도 도안 (48×16): 보통은 정찰체 셋, 어려움은 무리와 덩치 큰 개체. 수와 크기로 구별한다 */
export function drawDifficulty(p: Pen, id: 'normal' | 'hard'): void {
  r(p, 0, 15, DIFF_W, 1, id === 'hard' ? '#7a2f3a' : '#3a4f60');
  if (id === 'normal') {
    for (const x of [8, 20, 32]) put(p, ALIEN, x, 8);
    return;
  }
  for (const x of [0, 7, 14]) put(p, ALIEN, x, 3, '#4d4a60');
  for (const x of [3, 11, 19, 27]) put(p, ALIEN, x, 8);
  stamp(p, BRUTE, 36, 2, BRUTE_PAL);
}

/** 도시 불빛 자리 (본부 둘레, 격자 칸) */
const CITY_GLOW = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [2, 1], [-2, -1], [1, -2], [-1, 2], [3, -1], [-3, 1], [2, -3]] as const;

/**
 * 작은 지도: 밤의 지구. 고른 권역은 금색 테를 두른 따뜻한 땅이고, 본부 도시는 켜진 불빛이다.
 * 캔버스 크기는 GRID_COLS·GRID_ROWS × MAP_CELL.
 */
export function drawSetupMap(p: Pen, setup: CampaignSetupView, areaId: string, hqRegionId: string): void {
  const P = MAP_CELL;
  const cell = (x: number, y: number, color: string): void => r(p, x * P, y * P, P, P, color);
  r(p, 0, 0, GRID_COLS * P, GRID_ROWS * P, '#071017');
  for (let y = 8; y < GRID_ROWS; y += 16) for (let x = 0; x < GRID_COLS; x += 2) r(p, x * P, y * P, 1, 1, '#0e2230');
  for (let x = 10; x < GRID_COLS; x += 20) for (let y = 0; y < GRID_ROWS; y += 2) r(p, x * P, y * P, 1, 1, '#0e2230');
  const land = landGrid();
  const cells = regionGrid(setup.regions);
  const picked = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= GRID_COLS || y >= GRID_ROWS) return false;
    const i = y * GRID_COLS + x;
    return !!land[i] && setup.regions[cells[i]]?.area === areaId;
  };
  for (let i = 0; i < land.length; i++) {
    if (!land[i]) continue;
    const x = i % GRID_COLS;
    const y = Math.floor(i / GRID_COLS);
    const top = y === 0 || !land[i - GRID_COLS];
    if (!picked(x, y)) cell(x, y, top ? '#2f6d55' : '#235444');
    else if (picked(x - 1, y) && picked(x + 1, y) && picked(x, y - 1) && picked(x, y + 1)) cell(x, y, (x * 3 + y * 5) % 11 === 0 ? '#a8842f' : '#8a6a25');
    else cell(x, y, '#ffd166');
  }
  // 다른 지역의 도시는 작은 불빛
  for (const reg of setup.regions) {
    if (reg.id === hqRegionId) continue;
    r(p, Math.round(reg.mapX * GRID_COLS) * P, Math.round(reg.mapY * GRID_ROWS) * P, P, P, reg.area === areaId ? '#fff3c4' : '#9fe0c0');
  }
  const hq = setup.regions.find((reg) => reg.id === hqRegionId);
  if (!hq) return;
  const hx = Math.round(hq.mapX * GRID_COLS);
  const hy = Math.round(hq.mapY * GRID_ROWS);
  for (const [dx, dy] of CITY_GLOW) {
    cell(hx + dx, hy + dy, Math.abs(dx) + Math.abs(dy) <= 1 ? '#ffffff' : '#fff3c4');
  }
  // 본부 표식: 불빛 위의 꺾쇠 네 귀
  const b = 5;
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    r(p, (hx + sx * b) * P, (hy + sy * b) * P, P, P, '#05080a');
    r(p, (hx + sx * b) * P - (sx > 0 ? 2 * P : 0), (hy + sy * b) * P, 3 * P, P, '#ffffff');
    r(p, (hx + sx * b) * P, (hy + sy * b) * P - (sy > 0 ? 2 * P : 0), P, 3 * P, '#ffffff');
  }
}
