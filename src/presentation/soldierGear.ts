// 필드 대원 스프라이트의 병과 장비 덧그림 (요원 시트 16px 셀, 색 치환 직후·머리 확대 전에 1회).
// 원본 요원(CC0)은 흰 방호복에 얼굴 가리개라 병과가 색으로만 구별됐다. 머리 부분을 병과 장비로 바꿔 그려
// 위에서 내려다봐도 실루엣으로 구별되게 한다(결정 43 병과 대표 장비, 분대 설계 12.7).
//   신병 = 올리브 철모 · 돌격병 = 철모 + 고글 · 기관총병 = 큰 철모·뺨 보호대·견갑
//   보병 = 철모 · 로켓병 = 철모 + 고글 + 등의 로켓 통 · 기술병 = 보라 철모 + 노란 고글 + 등의 접힌 포탑
//   (기관총병은 로켓 통 없이 뒷모습에 탄띠 상자. 새 병과 셋은 임시 그림이다)
//   저격병 = 위장 두건 + 어깨 위장망 · 의무병 = 적십자 흰 철모 + 적십자 완장
// 얼굴 가리개 대신 맨얼굴(피부·눈)이 보이게 해 사람으로 읽히게 한다. 순수 함수(픽셀 배열만 다룬다).
import type { ClassId } from '../squad/contract';

/** 시트 행 = 방향 (visuals.ts AGENT_SHEET.rows 와 같다) */
const DIR_ROWS = { down: 0, up: 1, left: 2, right: 3 } as const;
type Dir = keyof typeof DIR_ROWS;

/** 머리 덧그림이 차지하는 칸: x 3~12, y 0~6 */
const HEAD_X0 = 3;
const HEAD_W = 10;

type Palette = Record<string, string>;

const SKIN: Palette = { S: '#e2b48c', s: '#b98a62', E: '#1b1b24' };

/** 병과별 색 (A = 외곽선 검정, M = 금속) */
const GEAR_COLORS: Record<ClassId, Palette> = {
  rookie: { H: '#6f7a52', h: '#4a5236', L: '#8f9a6c' },
  assault: { H: '#9a4d36', h: '#663020', L: '#c46a4c', G: '#8fe6ff' },
  infantry: { H: '#767c42', h: '#4c5226', L: '#9aa35a' },
  rocketeer: { H: '#8c4860', h: '#5a2a3c', L: '#b8687f', G: '#ffd0a0' },
  heavy: { H: '#8a7630', h: '#5a4c1c', L: '#b49c48', P: '#a8913e' },
  sniper: { C: '#45603b', c: '#2c3e26' },
  support: { W: '#eef2f6', w: '#b4bec8', R: '#d8333d' },
  engineer: { H: '#7a55a0', h: '#4c3368', L: '#a07cc8', G: '#ffe08a' },
};
const COMMON: Palette = { A: '#000000', M: '#3a4048', T: '#4c5a3c', t: '#2f3826', ...SKIN };

/** 문자 템플릿: '.' = 투명, ' ' = 원본 유지 */
type Template = Record<Dir, string[]>;

function mirror(rows: string[]): string[] {
  return rows.map((r) => [...r].reverse().join(''));
}

function helmet(down: string[], up: string[], left: string[]): Template {
  return { down, up, left, right: mirror(left) };
}

const HELMET = helmet(
  ['...AAAA...', '..ALHHHA..', '.AHHHHHhA.', '.AhhhhhhA.', '.ASESSESA.', '.ASSSSSsA.', ' ..ASSsA. '],
  ['...AAAA...', '..ALHHHA..', '.AHHHHHhA.', '.AhhhhhhA.', '.AssssssA.', '.ASSSSSsA.', ' ..AssA.. '],
  ['...AAAA...', '..ALHHHA..', '.AHHHHHhA.', 'AhhhhhhhA.', '.ASESHHhA.', '.ASSSHhhA.', ' .ASSAhhA '],
);

/** 고글 낀 철모 (돌격병, 로켓병, 기술병) */
const GOGGLES = helmet(
    ['...AAAA...', '..ALHHHA..', '.AHHHHHhA.', '.AGGhhGGA.', '.ASESSESA.', '.ASSSSSsA.', ' ..ASSsA. '],
    ['...AAAA...', '..ALHHHA..', '.AHHHHHhA.', '.AMMMMMMA.', '.AssssssA.', '.ASSSSSsA.', ' ..AssA.. '],
    ['...AAAA...', '..ALHHHA..', '.AHHHHHhA.', 'AhGGMMMhA.', '.ASESHHhA.', '.ASSSHhhA.', ' .ASSAhhA '],
);

const TEMPLATES: Record<ClassId, Template> = {
  rookie: HELMET,
  assault: GOGGLES,
  infantry: HELMET,
  rocketeer: GOGGLES,
  engineer: GOGGLES,
  heavy: helmet(
    ['..AAAAAA..', '.ALHHHHHA.', 'AHHHHHHHhA', 'AhhhhhhhhA', 'AMSESSESMA', 'AMSSSSSsMA', ' .AASSAA. '],
    ['..AAAAAA..', '.ALHHHHHA.', 'AHHHHHHHhA', 'AhhhhhhhhA', 'AMssssssMA', 'AMSSSSSsMA', ' .AAssAA. '],
    ['..AAAAAA..', '.ALHHHHHA.', 'AHHHHHHHhA', 'hhhhhhhhhA', '.ASESMHhhA', '.ASSSMhhhA', ' .ASSAhhA '],
  ),
  sniper: helmet(
    ['....AA....', '...ACCA...', '..ACCCCA..', '.ACcSScCA.', '.AcESSEcA.', '.ACsSSsCA.', ' ACCCCCCA '],
    ['....AA....', '...ACCA...', '..ACCCCA..', '.ACCCCCcA.', '.ACCCCCcA.', '.ACCCCCcA.', ' ACCCCCCA '],
    ['....AA....', '...ACCA...', '..ACCCCA..', '.AcSSCCcA.', '.ASECCCcA.', '.ASSCCccA.', ' .ASCCCA. '],
  ),
  support: helmet(
    ['...AAAA...', '..AWRRWA..', '.AWRRRRwA.', '.AwwRRwwA.', '.ASESSESA.', '.ASSSSSsA.', ' ..ASSsA. '],
    ['...AAAA...', '..AWRRWA..', '.AWRRRRwA.', '.AwwRRwwA.', '.AssssssA.', '.ASSSSSsA.', ' ..AssA.. '],
    ['...AAAA...', '..AWWWWA..', '.AWWWRRwA.', 'AwwwRRwwA.', '.ASESWWwA.', '.ASSSWwwA.', ' .ASSAwwA '],
  ),
};

/** 추가 점 [x, y, 문자] (방향별). 로켓 통·견갑·완장 */
const EXTRAS: Partial<Record<ClassId, Partial<Record<Dir, [number, number, string][]>>>> = {
  heavy: { down: pauldrons(), up: [...pauldrons(), ...ammoBox()] },
  engineer: {
    // 등에 접어 멘 포탑의 총열 (로켓 통의 반대쪽 어깨, 더 가늘고 노란 띠)
    down: barrel(1),
    up: barrel(14),
    left: barrel(14),
    right: barrel(1),
  },
  rocketeer: {
    // 등에 멘 로켓 통 (방향에 따라 어깨 너머로 보인다)
    down: tube(13),
    up: tube(1),
    left: tube(13),
    right: tube(1),
  },
  support: {
    // 적십자 완장 (보이는 팔)
    down: [
      [3, 8, 'W'],
      [4, 8, 'R'],
      [3, 9, 'R'],
      [4, 9, 'W'],
    ],
    up: [
      [11, 8, 'R'],
      [12, 8, 'W'],
      [11, 9, 'W'],
      [12, 9, 'R'],
    ],
    left: [
      [12, 7, 'W'],
      [12, 8, 'R'],
    ],
    right: [
      [3, 7, 'W'],
      [3, 8, 'R'],
    ],
  },
};

function tube(x: number): [number, number, string][] {
  const out: [number, number, string][] = [
    [x, 0, 'A'],
    [x + 1, 0, 'A'],
  ];
  for (let y = 1; y <= 7; y++) out.push([x, y, 'T'], [x + 1, y, 't'], [x - 1 < 0 ? x : x - 1, y, 'A'], [x + 2, y, 'A']);
  out.push([x, 1, 'M'], [x + 1, 1, 'M']);
  return out;
}

/** 기술병: 가는 총열 한 줄과 노란 띠 */
function barrel(x: number): [number, number, string][] {
  const out: [number, number, string][] = [[x, 1, 'A']];
  for (let y = 2; y <= 8; y++) out.push([x, y, y === 4 ? 'G' : 'M']);
  return out;
}

/** 기관총병 뒷모습: 등의 탄띠 상자 (놋쇠 줄) */
function ammoBox(): [number, number, string][] {
  const out: [number, number, string][] = [];
  for (let y = 8; y <= 11; y++) for (let x = 5; x <= 10; x++) out.push([x, y, y === 9 ? 'P' : y === 11 ? 'M' : 'h']);
  return out;
}

function pauldrons(): [number, number, string][] {
  const out: [number, number, string][] = [];
  for (const [x, o] of [
    [2, 1],
    [13, 14],
  ] as const) {
    out.push([x, 6, 'A'], [x, 7, 'P'], [x, 8, 'P'], [o, 7, 'A'], [o, 8, 'A'], [x, 9, 'A']);
  }
  return out;
}

export interface RgbaImage {
  data: Uint8ClampedArray;
  width: number;
}

function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function put(img: RgbaImage, x: number, y: number, hex: string | null): void {
  const o = (y * img.width + x) * 4;
  if (hex === null) {
    img.data[o + 3] = 0;
    return;
  }
  const [r, g, b] = hexRgb(hex);
  img.data[o] = r;
  img.data[o + 1] = g;
  img.data[o + 2] = b;
  img.data[o + 3] = 255;
}

/** 시트 전체(행 0~3 = 방향, 열 = 프레임)에 병과 장비를 덧그린다. cell = 원본 셀 크기(16) */
export function stampSoldierGear(img: RgbaImage, classId: ClassId, cols: number, cell: number): void {
  const pal: Palette = { ...COMMON, ...GEAR_COLORS[classId] };
  const tpl = TEMPLATES[classId];
  const extras = EXTRAS[classId] ?? {};
  for (const dir of Object.keys(DIR_ROWS) as Dir[]) {
    const row = DIR_ROWS[dir];
    for (let c = 0; c < cols; c++) {
      const ox = c * cell;
      const oy = row * cell;
      // 저격병: 어깨 위장망 (몸 위쪽의 방호복 칸 일부를 망토 색으로)
      if (classId === 'sniper') {
        for (let y = 7; y <= 9; y++) {
          for (let x = 0; x < cell; x++) {
            const o = ((oy + y) * img.width + ox + x) * 4;
            if (img.data[o + 3] === 0 || (img.data[o] < 8 && img.data[o + 1] < 8 && img.data[o + 2] < 8)) continue;
            if ((x + y) % 2 === 0) put(img, ox + x, oy + y, y === 9 ? pal.c : pal.C);
          }
        }
      }
      for (const [x, y, ch] of extras[dir] ?? []) put(img, ox + x, oy + y, ch === '.' ? null : (pal[ch] ?? null));
      tpl[dir].forEach((line, y) => {
        for (let i = 0; i < HEAD_W; i++) {
          const ch = line[i];
          if (ch === ' ' || ch === undefined) continue;
          put(img, ox + HEAD_X0 + i, oy + y, ch === '.' ? null : (pal[ch] ?? null));
        }
      });
    }
  }
}

/** 템플릿 검사용: 각 줄 길이와 쓰인 문자가 팔레트에 있는지 */
export function gearTemplateIssues(): string[] {
  const issues: string[] = [];
  for (const [cls, tpl] of Object.entries(TEMPLATES) as [ClassId, Template][]) {
    const pal: Palette = { ...COMMON, ...GEAR_COLORS[cls] };
    for (const [dir, lines] of Object.entries(tpl)) {
      lines.forEach((l, y) => {
        if (l.length !== HEAD_W) issues.push(`${cls}.${dir}[${y}] 길이 ${l.length}`);
        for (const ch of l) if (ch !== '.' && ch !== ' ' && !(ch in pal)) issues.push(`${cls}.${dir}[${y}] 문자 ${ch}`);
      });
    }
    for (const [dir, pts] of Object.entries(EXTRAS[cls] ?? {})) {
      for (const [, , ch] of pts ?? []) if (ch !== '.' && !(ch in pal)) issues.push(`${cls}.${dir} 추가 문자 ${ch}`);
    }
  }
  return issues;
}
