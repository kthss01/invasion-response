// 강화 병사의 겉모습 표시 (필드 대원·초상이 함께 쓰는 값과 초상용 그리기). 순수 함수: DOM 없음.
// 기갑병 = 판금 상반신과 열린 투구, 감응병 = 청보라 눈과 구석의 마름모, 유전자 강화 = 푸른 눈과 혈관 몇 칸.
// 기갑병은 유전자 강화·감응과 함께 있을 수 없고(09 문서 2절), 유전자 강화와 감응은 함께 있을 수 있다.
import { CLASS_COLORS } from '../../content/visuals';
import type { ClassId, GeneSlot, SoldierEnhance } from '../../squad/contract';
import type { MechStage } from './mechBody';

/** 유전자 강화의 겉모습: 눈(뇌·눈 부위)과 혈관(심장·피부·다리 부위) */
export interface GeneLook {
  eyes: boolean;
  veins: boolean;
}

/** 대원 겉모습에 더하는 강화 표시. 비어 있으면 강화가 없는 대원과 똑같이 그린다 */
export interface EnhancedMarks {
  mech?: MechStage;
  psi?: boolean;
  gene?: GeneLook;
}

/** 그림 캐시 키에 붙이는 글. 강화가 없으면 빈 글이라 기존 키가 그대로다 */
export function marksKey(m: EnhancedMarks): string {
  const g = (m.gene?.eyes ? 1 : 0) + (m.gene?.veins ? 2 : 0);
  return `${m.mech ? `|m${m.mech}` : ''}${m.psi ? '|p' : ''}${g ? `|g${g}` : ''}`;
}

/** 유전자 강화 빛깔: 공생 겔과 같은 푸른빛 */
export const GENE_INK = { eye: '#9fd0ff', vein: '#4f86d8' } as const;
/** 가진 유전자 → 겉모습. 뇌·눈은 눈빛, 심장·피부·다리는 혈관. 없으면 undefined */
export function geneLookOf(genes: Partial<Record<GeneSlot, string>> | undefined): GeneLook | undefined {
  if (!genes) return undefined;
  const eyes = !!(genes.brain ?? genes.eyes);
  const veins = !!(genes.heart ?? genes.skin ?? genes.legs);
  return eyes || veins ? { eyes, veins } : undefined;
}

/** 저장 기록(병영·출격 준비·디브리핑) → 강화 표시. 슈트를 잃은 기갑병은 표시가 없다 */
export function recordMarks(e: SoldierEnhance | undefined): EnhancedMarks | undefined {
  if (!e) return undefined;
  if (e.mech) return e.mech.suit > 0 ? { mech: e.mech.suit as MechStage } : undefined;
  const gene = geneLookOf(e.genes);
  const psi = !!e.psi && e.psi.level > 0;
  return gene || psi ? { ...(psi ? { psi } : {}), ...(gene ? { gene } : {}) } : undefined;
}

/** 감응 빛깔 (psiFx.ts PSI_INK 와 같은 계열) */
export const PSI_MARK = { eye: '#8f7bff', core: '#e9e5ff', deep: '#3a2f8f' } as const;

/** portraitArt.ts 의 32칸 그림판 중 쓰는 부분 */
interface Board {
  set(x: number, y: number, c: string): void;
  row(y: number, x0: number, x1: number, c: string): void;
  rect(x: number, y: number, w: number, h: number, c: string): void;
}

/** 단계별 장갑색 (mechBody.ts PLATES 와 같은 색): 그늘 · 바탕 · 밝은 쪽 */
const SUIT: Readonly<Record<MechStage, readonly [string, string, string]>> = {
  1: ['#4e5638', '#78825a', '#a4ae82'],
  2: ['#5d6974', '#8d9aa6', '#c4ced7'],
  3: ['#74859f', '#adbdd2', '#e9f1fb'],
};
const FRAME = '#262d36';
const FRAME_HI = '#414b57';
const LAMP = '#5aa8ff';
const LAMP_CORE = '#e2f2ff';

/** 기갑병 상반신: 얼굴보다 먼저 그린다. 어깨판이 그림 폭을 꽉 채워 보병과 실루엣부터 다르다 */
export function drawMechBust(p: Board, stage: MechStage, classId: ClassId): void {
  const [shade, main, hi] = SUIT[stage];
  const cls = CLASS_COLORS[classId];
  // 등 뒤 배기관 (단계가 오르면 둘)
  p.rect(3, 11, 3, 8, FRAME);
  p.row(11, 3, 5, FRAME_HI);
  if (stage >= 2) {
    p.rect(26, 11, 3, 8, FRAME);
    p.row(11, 26, 28, FRAME_HI);
  }
  // 목 둘레 뼈대와 판
  p.rect(9, 19, 14, 6, FRAME);
  p.rect(8, 21, 16, 3, shade);
  p.row(21, 9, 22, main);
  if (stage === 3) p.row(20, 8, 23, hi);
  // 가슴판
  p.rect(9, 24, 14, 8, main);
  p.row(24, 10, 21, hi);
  p.rect(21, 25, 2, 7, shade);
  p.row(30, 9, 22, shade);
  // 가운데 파란 등
  p.rect(13, 26, 6, 3, FRAME);
  p.rect(14, 26, 4, 3, LAMP);
  p.rect(15, 27, 2, 1, LAMP_CORE);
  // 양 어깨 상자 판
  for (const x0 of [0, 23]) {
    p.rect(x0, 18, 9, 14, main);
    p.row(18, x0 + 1, x0 + 7, hi);
    p.row(25, x0, x0 + 8, shade);
    p.rect(x0 + 7, 20, 2, 12, shade);
    p.set(x0 + 1, 23, FRAME);
    p.set(x0 + 6, 23, FRAME);
  }
  // 원래 병과: 화면 왼쪽 어깨 윗면과 가슴 띠 (필드 그림과 같은 자리)
  p.rect(0, 19, 8, 3, cls.main);
  p.row(21, 0, 7, cls.shade);
  p.rect(10, 31, 12, 1, cls.main);
  if (stage === 3) {
    p.rect(3, 27, 3, 1, LAMP);
    p.rect(26, 31, 3, 1, LAMP);
  }
}

/** 기갑병 투구: 바이저를 위로 올려 얼굴이 보인다. 얼굴과 머리카락 다음에 그린다 */
export function drawMechHelmet(p: Board, stage: MechStage): void {
  const [shade, main, hi] = SUIT[stage];
  const dome: readonly [number, number][] = [[1, 10], [2, 7], [3, 6], [4, 5], [5, 5], [6, 5], [7, 5], [8, 5], [9, 5], [10, 5]];
  for (const [y, x0] of dome) {
    p.row(y, x0, 31 - x0, main);
    p.rect(30 - x0, y, 2, 1, shade);
  }
  p.row(2, 9, 20, hi);
  // 올린 바이저
  p.rect(7, 6, 18, 4, FRAME);
  p.rect(8, 7, 16, 2, LAMP);
  p.row(7, 9, 13, LAMP_CORE);
  p.row(10, 5, 26, shade);
  p.row(11, 6, 25, FRAME);
  // 볼 옆 판
  for (let y = 11; y <= 19; y++) {
    p.rect(5, y, 2, 1, main);
    p.set(7, y, shade);
    p.set(24, y, shade);
    p.rect(25, y, 2, 1, main);
  }
  p.row(20, 6, 9, shade);
  p.row(20, 22, 25, shade);
  p.set(6, 15, LAMP);
  p.set(25, 15, LAMP);
  if (stage >= 2) p.rect(15, 1, 2, 5, hi); // 볏
}

/** 눈과 혈관(턱선에서 목으로). 눈을 감았으면 눈빛은 없다 */
export function drawFaceMarks(p: Board, m: EnhancedMarks, closed: boolean, hooded: boolean): void {
  const eye = m.psi ? PSI_MARK : m.gene?.eyes ? { eye: GENE_INK.eye, core: '#ffffff' } : null;
  if (eye && !closed) {
    p.set(12, 14, eye.eye);
    p.set(13, 14, eye.core);
    if (!hooded) {
      // 두건의 단안경은 덮지 않는다
      p.set(18, 14, eye.core);
      p.set(19, 14, eye.eye);
    }
  }
  if (m.gene?.veins) {
    for (const [x, y] of [[10, 16], [10, 17], [11, 18], [12, 19], [13, 20], [13, 21], [14, 22]] as const) p.set(x, y, GENE_INK.vein);
  }
  if (m.psi) {
    // 화면 왼쪽 위 구석의 마름모: 작은 HUD 초상에서도 보인다
    for (const [x, y, w, c] of PSI_DIAMOND) p.row(y, x, x + w - 1, c);
  }
}

/** 감응 마름모 [왼쪽 x, y, 너비, 색]. 초상과 장비 창 그림이 함께 쓴다 */
export const PSI_DIAMOND: readonly (readonly [number, number, number, string])[] = [
  [4, 1, 1, PSI_MARK.eye],
  [3, 2, 3, PSI_MARK.eye],
  [2, 3, 5, PSI_MARK.eye],
  [3, 4, 3, PSI_MARK.eye],
  [4, 5, 1, PSI_MARK.eye],
  [3, 3, 3, PSI_MARK.core],
];
