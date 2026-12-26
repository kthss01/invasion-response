// 장교의 모습 (18 문서 4.4절): 전장 대원·초상·기갑 슈트에서 장교가 보통 대원과 한눈에 다르고, 계급 단계마다 다르다 (표현층 순수 함수)
import { describe, expect, it } from 'vitest';
import { MECH_CELL, bakeMech, mechKey, type MechLook } from '../src/presentation/enhanced/mechBody';
import { PORTRAIT_PX, renderPortrait, type PortraitSpec } from '../src/presentation/portrait/portraitArt';
import { soldierLook } from '../src/presentation/portrait/soldierLook';
import { FIELD_COLS, FIELD_FRAMES, fieldSpecKey, fieldSpill, renderFieldSoldier, type FieldSheetPixels, type FieldSoldierSpec } from '../src/presentation/soldier/fieldSoldierArt';
import { officerGrade, type OfficerGrade } from '../src/presentation/soldier/officerLook';
import type { ClassId } from '../src/squad/contract';

const CLASSES: ClassId[] = ['assault', 'heavy', 'sniper', 'support'];
/** 전장 대원은 여덟 병과 모두 자기 몸을 가진다 */
const FIELD_CLASSES: ClassId[] = ['rookie', 'assault', 'infantry', 'rocketeer', 'heavy', 'sniper', 'support', 'engineer'];
const ARMORS = [0, 1, 2, 3] as const;
const GRADES: OfficerGrade[] = [0, 1, 2, 3, 4];
const spec = (classId: ClassId, o: Partial<FieldSoldierSpec> = {}): FieldSoldierSpec => ({ classId, armor: 0, tier: 'conventional', skin: 0, ...o });

/** 두 시트의 같은 셀에서 다른 도트 수 (색 또는 투명 여부) */
function cellDiff(a: FieldSheetPixels, b: FieldSheetPixels, col: number, row: number): number {
  let n = 0;
  for (let y = 0; y < a.cell; y++) {
    for (let x = 0; x < a.cell; x++) {
      const o = ((row * a.cell + y) * a.width + col * a.cell + x) * 4;
      if (a.data[o] !== b.data[o] || a.data[o + 1] !== b.data[o + 1] || a.data[o + 2] !== b.data[o + 2] || a.data[o + 3] !== b.data[o + 3]) n++;
    }
  }
  return n;
}
/** 셀의 실루엣이 다른 도트 수 (색을 뺀 모양) */
function maskDiff(a: FieldSheetPixels, b: FieldSheetPixels, col: number, row: number): number {
  let n = 0;
  for (let y = 0; y < a.cell; y++) {
    for (let x = 0; x < a.cell; x++) {
      const o = ((row * a.cell + y) * a.width + col * a.cell + x) * 4 + 3;
      if (!a.data[o] !== !b.data[o]) n++;
    }
  }
  return n;
}

describe('계급 → 장교 단계', () => {
  it('병장까지 0, 소위 1 ~ 소령 4', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((r) => officerGrade(r as 0))).toEqual([0, 0, 0, 0, 1, 2, 3, 4]);
  });
});

describe('전장 대원의 장교 차림', () => {
  it('병과·방어구·방향마다 소위가 보통 대원과 충분히 다르다 (색과 실루엣)', () => {
    for (const c of FIELD_CLASSES) {
      for (const armor of ARMORS) {
        const base = renderFieldSoldier(spec(c, { armor }));
        const officer = renderFieldSoldier(spec(c, { armor, officer: 1 }));
        for (let row = 0; row < 4; row++) {
          expect(cellDiff(base, officer, FIELD_FRAMES.idle[0], row), `${c} 방어구 ${armor} 방향 ${row}`).toBeGreaterThanOrEqual(24);
          expect(maskDiff(base, officer, FIELD_FRAMES.idle[0], row), `${c} 방어구 ${armor} 방향 ${row} 실루엣`).toBeGreaterThanOrEqual(6);
        }
      }
    }
  });

  it('계급 단계마다 서로 다르고, 오를수록 실루엣이 커진다', () => {
    const area = (px: FieldSheetPixels, row: number): number => {
      let n = 0;
      for (let y = 0; y < px.cell; y++) for (let x = 0; x < px.cell; x++) if (px.data[((row * px.cell + y) * px.width + x) * 4 + 3]) n++;
      return n;
    };
    for (const c of FIELD_CLASSES) {
      for (const armor of ARMORS) {
        const sheets = GRADES.map((g) => renderFieldSoldier(spec(c, { armor, officer: g })));
        for (let row = 0; row < 4; row++) {
          for (let g = 1; g < sheets.length; g++) {
            expect(cellDiff(sheets[g - 1], sheets[g], 0, row), `${c} 방어구 ${armor} 방향 ${row} 단계 ${g}`).toBeGreaterThanOrEqual(8);
            if (g >= 2) expect(area(sheets[g], row), ` 방어구  방향  단계  넓이`).toBeGreaterThanOrEqual(area(sheets[g - 1], row));
          }
          expect(area(sheets[4], row)).toBeGreaterThan(area(sheets[1], row) + 10);
        }
      }
    }
  });

  it('20개 자세 모두에서 장교 차림이 보인다', () => {
    for (const c of FIELD_CLASSES) {
      const base = renderFieldSoldier(spec(c, { armor: 1 }));
      const major = renderFieldSoldier(spec(c, { armor: 1, officer: 4 }));
      for (let row = 0; row < 4; row++) for (let col = 0; col < FIELD_COLS; col++) expect(cellDiff(base, major, col, row), `${c} ${row}/${col}`).toBeGreaterThanOrEqual(30);
    }
  });

  it('병과 실루엣은 장교끼리도 충분히 다르다: 모자·안테나·겉옷·망토를 걸쳐도 어느 두 병과든 18칸 이상 어긋난다', () => {
    // 장교 차림은 병과와 상관없이 같은 칸을 덮으므로 보통 대원의 기준(32칸)보다 낮게 잡는다
    for (const armor of ARMORS) {
      for (const g of [1, 2, 3, 4] as const) {
        const sheets = FIELD_CLASSES.map((c) => renderFieldSoldier(spec(c, { armor, officer: g })));
        for (let row = 0; row < 4; row++) {
          for (let i = 0; i < sheets.length; i++) {
            for (let j = i + 1; j < sheets.length; j++) {
              expect(maskDiff(sheets[i], sheets[j], 0, row), `${FIELD_CLASSES[i]}-${FIELD_CLASSES[j]} 방어구 ${armor} 단계 ${g} 방향 ${row}`).toBeGreaterThanOrEqual(18);
            }
          }
        }
      }
    }
  });

  it('셀 밖으로 나가지 않는다: 장교 차림이 셀 밖에 찍는 칸을 늘리지 않는다', () => {
    for (const c of FIELD_CLASSES) {
      for (const armor of ARMORS) {
        const base = fieldSpill(spec(c, { armor }));
        for (const g of GRADES) expect(fieldSpill(spec(c, { armor, officer: g, psi: true })), `${c} 방어구 ${armor} 단계 ${g}`).toBeLessThanOrEqual(base);
      }
    }
  });

  it('같은 입력이면 같은 그림, 0 단계는 예전 그림 그대로', () => {
    const s = spec('heavy', { armor: 2, officer: 3 });
    expect(renderFieldSoldier(s).data).toEqual(renderFieldSoldier({ ...s }).data);
    expect(renderFieldSoldier(spec('sniper', { officer: 0 })).data).toEqual(renderFieldSoldier(spec('sniper')).data);
  });

  // 18 문서 6절: 감응병은 눈이 보라로 빛난다. 장교가 아니어도 눈 몇 칸만은 다르다 (전에는 그림이 같았다)
  it('장교가 아닌 감응병은 눈빛만 다르다', () => {
    const plain = renderFieldSoldier(spec('sniper'));
    const psi = renderFieldSoldier(spec('sniper', { psi: true }));
    let changed = 0;
    for (let i = 0; i < plain.data.length; i += 4) if (plain.data[i] !== psi.data[i] || plain.data[i + 1] !== psi.data[i + 1] || plain.data[i + 2] !== psi.data[i + 2] || plain.data[i + 3] !== psi.data[i + 3]) changed += 1;
    expect(changed).toBeGreaterThan(0);
    expect(changed).toBeLessThan(plain.data.length / 4 / 100);
  });

  it('감응 장교는 띠를 두른다 (장교가 아니면 그대로)', () => {
    for (const c of FIELD_CLASSES) {
      const plain = renderFieldSoldier(spec(c, { officer: 2 }));
      const psi = renderFieldSoldier(spec(c, { officer: 2, psi: true }));
      for (let row = 0; row < 4; row++) expect(cellDiff(plain, psi, 0, row), `${c} ${row}`).toBeGreaterThanOrEqual(4);
    }
  });

  it('캐시 키가 겹치지 않는다', () => {
    const keys = new Set<string>();
    for (const c of FIELD_CLASSES) for (const armor of ARMORS) for (const g of GRADES) for (const psi of [false, true]) keys.add(fieldSpecKey(spec(c, { armor, officer: g, psi })));
    // 장교가 아닌 감응병도 눈빛이 달라 키가 따로다 (18 문서 6절. 전에는 그림이 같아 키도 같았다)
    expect(keys.size).toBe(FIELD_CLASSES.length * ARMORS.length * 5 * 2);
    expect(fieldSpecKey(spec('assault', { officer: 0 }))).toBe(fieldSpecKey(spec('assault')));
  });

  it('피격 변형은 장교도 외곽선 외 모두 흰색', () => {
    const px = renderFieldSoldier(spec('support', { armor: 3, officer: 4, psi: true }), true);
    for (let o = 0; o < px.data.length; o += 4) {
      if (!px.data[o + 3]) continue;
      const white = px.data[o] === 255 && px.data[o + 1] === 255 && px.data[o + 2] === 255;
      const outline = px.data[o] < 16 && px.data[o + 1] < 16 && px.data[o + 2] < 16;
      expect(white || outline).toBe(true);
    }
  });
});

describe('초상의 장교 차림', () => {
  const pspec = (o: Partial<PortraitSpec> = {}): PortraitSpec => ({ look: soldierLook('s1'), classId: 'assault', tier: 'conventional', rank: 3, condition: 'fit', ...o });
  const differs = (a: Uint8ClampedArray, b: Uint8ClampedArray, rows: [number, number] = [0, PORTRAIT_PX - 1]): number => {
    let n = 0;
    for (let y = rows[0]; y <= rows[1]; y++) for (let x = 0; x < PORTRAIT_PX; x++) for (let k = 0; k < 3; k++) if (a[(y * PORTRAIT_PX + x) * 4 + k] !== b[(y * PORTRAIT_PX + x) * 4 + k]) { n++; break; }
    return n;
  };

  it('병장과 소위는 머리부터 다르다 (철모 → 모자·베레)', () => {
    for (const classId of CLASSES) {
      for (const armor of ARMORS) {
        const sergeant = renderPortrait(pspec({ classId, armor, rank: 3 }));
        const officer = renderPortrait(pspec({ classId, armor, rank: 4 }));
        expect(differs(sergeant, officer, [0, 11]), `${classId} 방어구 ${armor}`).toBeGreaterThanOrEqual(60);
      }
    }
  });

  it('소위·중위·대위·소령이 서로 다르다', () => {
    for (const classId of CLASSES) {
      const r = ([4, 5, 6, 7] as const).map((rank) => renderPortrait(pspec({ classId, rank })));
      for (let i = 1; i < r.length; i++) expect(differs(r[i - 1], r[i]), `${classId} ${i}`).toBeGreaterThanOrEqual(20);
    }
  });

  it('표정과 부상 표시는 장교도 그대로 보인다', () => {
    const face = (condition: PortraitSpec['condition']): Uint8ClampedArray => renderPortrait(pspec({ rank: 6, condition }));
    expect(differs(face('fit'), face('hurt'), [11, 19])).toBeGreaterThan(3);
    expect(differs(face('fit'), face('critical'), [11, 19])).toBeGreaterThan(3);
    expect(differs(face('fit'), face('wounded'), [11, 12])).toBeGreaterThan(3);
    expect(differs(renderPortrait(pspec({ rank: 6 })), renderPortrait(pspec({ rank: 6, tired: true })))).toBeGreaterThan(3);
    expect(differs(renderPortrait(pspec({ rank: 6 })), renderPortrait(pspec({ rank: 6, armor: 2 })))).toBeGreaterThan(40);
  });

  it('감응 장교는 띠를 두르고, 파일럿 초상은 장교 차림을 입지 않는다', () => {
    expect(differs(renderPortrait(pspec({ rank: 5 })), renderPortrait(pspec({ rank: 5, marks: { psi: true } })), [22, 31])).toBeGreaterThan(12);
    const pilot = (rank: 3 | 4): Uint8ClampedArray => renderPortrait(pspec({ rank, outfit: 'pilot' }));
    expect(differs(pilot(3), pilot(4), [0, 21])).toBe(0);
  });
});

describe('기갑 장교', () => {
  const look = (o: Partial<MechLook> = {}): MechLook => ({ stage: 2, classId: 'assault', tier: 'conventional', gear: { arm: null, shoulder: null, back: null }, ...o });
  const diff = (a: Uint8ClampedArray, b: Uint8ClampedArray): number => {
    let n = 0;
    for (let o = 0; o < a.length; o += 4) if (a[o] !== b[o] || a[o + 1] !== b[o + 1] || a[o + 2] !== b[o + 2] || a[o + 3] !== b[o + 3]) n++;
    return n;
  };

  it('단계·방향마다 장교 표시가 보이고 계급마다 다르다', () => {
    for (const stage of [1, 2, 3] as const) {
      for (const dir of [0, 2, 4, 6]) {
        const frames = GRADES.map((g) => bakeMech(look({ stage, officer: g }), { name: 'idle', k: 0 }, dir));
        expect(frames[0].length).toBe(MECH_CELL * MECH_CELL * 4);
        expect(diff(frames[0], frames[1]), `단계 ${stage} 방향 ${dir}`).toBeGreaterThanOrEqual(12);
        for (let g = 2; g < frames.length; g++) expect(diff(frames[g - 1], frames[g]), `단계 ${stage} 방향 ${dir} 계급 ${g}`).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it('셀 가장자리에 닿지 않는다 (안테나가 잘리지 않는다)', () => {
    for (const stage of [1, 2, 3] as const) {
      for (const pose of [{ name: 'idle', k: 0 }, { name: 'walk', k: 0.25 }, { name: 'slam', k: 0 }] as const) {
        for (let dir = 0; dir < 8; dir++) {
          const px = bakeMech(look({ stage, officer: 4 }), pose, dir);
          for (let x = 0; x < MECH_CELL; x++) expect(px[x * 4 + 3], `단계 ${stage} ${pose.name} 방향 ${dir}`).toBe(0);
        }
      }
    }
  });

  it('캐시 키: 장교 단계마다 다르고, 0 이면 예전 키 그대로', () => {
    expect(new Set(GRADES.map((g) => mechKey(look({ officer: g })))).size).toBe(5);
    expect(mechKey(look({ officer: 0 }))).toBe(mechKey(look()));
  });
});
