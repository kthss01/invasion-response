// 절차 생성 대원 초상·필드 병과 장비·손에 든 무기 (표현층 순수 함수)
import { describe, expect, it } from 'vitest';
import { lookKey, lookSeed, soldierLook, EYE_COLORS, HAIR_COLORS, SKIN_TONES } from '../src/presentation/portrait/soldierLook';
import { PORTRAIT_PX, classBackdrop, expressionOf, portraitMask, renderPortrait, type PortraitSpec } from '../src/presentation/portrait/portraitArt';
import { conditionOf, pilotPortraitKey, pilotPortraitSpec, portraitKey, portraitSpec } from '../src/presentation/portrait/portrait';
import { CIVILIAN_JOBS, renderCivilianPortrait } from '../src/presentation/civilians/civilianPortrait';
import { gearTemplateIssues, stampSoldierGear } from '../src/presentation/soldierGear';
import { weaponKindOf } from '../src/presentation/squadView';
import type { ClassId } from '../src/squad/contract';

function spec(o: Partial<PortraitSpec> = {}): PortraitSpec {
  return { look: soldierLook('s1'), classId: 'assault', tier: 'conventional', rank: 2, condition: 'fit', ...o };
}

function differs(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let n = 0;
  for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
  return n;
}

describe('대원 외모 조합 (soldierLook)', () => {
  it('같은 id 는 언제나 같은 얼굴, 시드는 32비트 정수', () => {
    expect(soldierLook('s7')).toEqual(soldierLook('s7'));
    expect(lookSeed('s7')).toBe(lookSeed('s7'));
    expect(Number.isInteger(lookSeed('abc')) && lookSeed('abc') >= 0 && lookSeed('abc') < 2 ** 32).toBe(true);
  });

  it('200명 중 거의 모두 다른 조합이고, 색 번호는 표 안에 있다', () => {
    const looks = Array.from({ length: 200 }, (_, i) => soldierLook(`soldier-${i}`));
    expect(new Set(looks.map(lookKey)).size).toBeGreaterThanOrEqual(195);
    for (const l of looks) {
      expect(l.skin).toBeLessThan(SKIN_TONES.length);
      expect(l.hair).toBeLessThan(HAIR_COLORS.length);
      expect(l.eye).toBeLessThan(EYE_COLORS.length);
    }
    // 피부색·머리 모양·수염이 골고루 나온다
    expect(new Set(looks.map((l) => l.skin)).size).toBe(SKIN_TONES.length);
    expect(new Set(looks.map((l) => l.hairStyle)).size).toBe(5);
    expect(new Set(looks.map((l) => l.beard)).size).toBe(5);
    expect(looks.filter((l) => l.scar !== 'none').length).toBeGreaterThan(10);
  });
});

describe('초상 그림 (renderPortrait)', () => {
  it('32×32 불투명 RGBA', () => {
    const p = renderPortrait(spec());
    expect(p.length).toBe(PORTRAIT_PX * PORTRAIT_PX * 4);
    for (let i = 3; i < p.length; i += 4) expect(p[i]).toBe(255);
  });

  it('대원(얼굴)·병과(장비)·방어구·무기 단계·계급장·상태가 그림을 바꾼다', () => {
    const base = renderPortrait(spec());
    expect(differs(base, renderPortrait(spec()))).toBe(0);
    expect(differs(base, renderPortrait(spec({ look: soldierLook('s2') })))).toBeGreaterThan(10);
    for (const classId of ['rookie', 'infantry', 'rocketeer', 'heavy', 'sniper', 'support', 'engineer'] as const) {
      expect(differs(base, renderPortrait(spec({ classId }))), classId).toBeGreaterThan(40);
    }
    // 결정 57: 방어구 색은 장착 방어구 단계, 무기 단계는 발광 장식만
    expect(differs(base, renderPortrait(spec({ tier: 'laser' })))).toBeGreaterThan(1);
    for (const armor of [1, 2, 3] as const) expect(differs(base, renderPortrait(spec({ armor })))).toBeGreaterThan(80);
    expect(differs(base, renderPortrait(spec({ rank: 6 })))).toBeGreaterThan(3);
    for (const condition of ['hurt', 'critical', 'wounded', 'down', 'dead'] as const) {
      expect(differs(base, renderPortrait(spec({ condition })))).toBeGreaterThan(3);
    }
    expect(differs(base, renderPortrait(spec({ tired: true })))).toBeGreaterThan(3);
  });

  it('전사는 인물이 잿빛 (채도 없음)', () => {
    const p = renderPortrait(spec({ condition: 'dead' }));
    // 얼굴 가운데 (16, 16) 은 인물 칸
    const o = (16 * PORTRAIT_PX + 16) * 4;
    expect(Math.abs(p[o] - p[o + 1])).toBeLessThanOrEqual(1);
    expect(Math.abs(p[o + 1] - p[o + 2])).toBeLessThanOrEqual(1);
  });

  it('이등병은 계급장 없음, 부사관·장교는 어깨 패치', () => {
    const r0 = renderPortrait(spec({ rank: 0 }));
    const r1 = renderPortrait(spec({ rank: 1 }));
    const r4 = renderPortrait(spec({ rank: 4 }));
    expect(differs(r0, r1)).toBeGreaterThan(5);
    expect(differs(r1, r4)).toBeGreaterThan(3);
  });
});

describe('병과의 모양 (색과 배경을 뺀 실루엣)', () => {
  const ALL: ClassId[] = ['rookie', 'assault', 'infantry', 'rocketeer', 'heavy', 'sniper', 'support', 'engineer'];
  const LOOKS = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8'].map(soldierLook);
  /** 두 실루엣에서 다른 칸 수 (rows 줄만) */
  const maskDiff = (a: Uint8Array, b: Uint8Array, rows: readonly [number, number] = [0, PORTRAIT_PX - 1]): number => {
    let n = 0;
    for (let y = rows[0]; y <= rows[1]; y++) for (let x = 0; x < PORTRAIT_PX; x++) if (a[y * PORTRAIT_PX + x] !== b[y * PORTRAIT_PX + x]) n++;
    return n;
  };
  const at = (m: Uint8Array, x: number, y: number): number => m[y * PORTRAIT_PX + x];
  const rgbAt = (p: Uint8ClampedArray, x: number, y: number): string => [...p.slice((y * PORTRAIT_PX + x) * 4, (y * PORTRAIT_PX + x) * 4 + 3)].join(',');
  const METAL = '42,47,54';
  const OUTLINE = '7,9,12';

  it('실루엣은 배경이 아닌 칸이고 그림과 크기가 같다', () => {
    const m = portraitMask(spec());
    expect(m.length).toBe(PORTRAIT_PX * PORTRAIT_PX);
    expect(at(m, 16, 16)).toBe(1); // 얼굴
    expect(at(m, 31, 0)).toBe(0); // 구석의 배경
  });

  it('병사: 어느 두 병과도 머리 장비만으로, 어깨·등 장비만으로 갈린다 (빌린 차림 없음)', () => {
    for (const look of LOOKS) {
      for (const rank of [0, 1, 2, 3] as const) {
        for (const armor of [0, 3] as const) {
          const m = ALL.map((classId) => portraitMask(spec({ look, classId, rank, armor })));
          for (let i = 0; i < ALL.length; i++) {
            for (let j = i + 1; j < ALL.length; j++) {
              const tag = `${ALL[i]} / ${ALL[j]} 계급 ${rank} 방어구 ${armor}`;
              expect(maskDiff(m[i], m[j]), tag).toBeGreaterThanOrEqual(40);
              expect(maskDiff(m[i], m[j], [0, 11]), `머리 ${tag}`).toBeGreaterThanOrEqual(10);
              expect(maskDiff(m[i], m[j], [12, 23]), `어깨 ${tag}`).toBeGreaterThanOrEqual(35);
            }
          }
        }
      }
    }
  });

  it('장교 차림·방어구·상태와 겹쳐도 병과가 모양으로 갈린다', () => {
    for (const look of LOOKS.slice(0, 4)) {
      for (const rank of [4, 5, 6, 7] as const) {
        for (const condition of ['fit', 'critical', 'wounded', 'down'] as const) {
          const m = ALL.map((classId) => portraitMask(spec({ look, classId, rank, condition, armor: (rank % 4) as 0 | 1 | 2 | 3 })));
          for (let i = 0; i < ALL.length; i++) for (let j = i + 1; j < ALL.length; j++) expect(maskDiff(m[i], m[j]), `${ALL[i]} / ${ALL[j]} 계급 ${rank} ${condition}`).toBeGreaterThanOrEqual(40);
        }
      }
    }
  });

  it('병과 장비가 제자리에 솟는다', () => {
    const m = Object.fromEntries(ALL.map((classId) => [classId, portraitMask(spec({ classId, rank: 0 }))])) as Record<ClassId, Uint8Array>;
    /** 그 병과에는 있고 신병에는 없는 칸 */
    const has = (c: ClassId, cells: readonly (readonly [number, number])[]): void => {
      for (const [x, y] of cells) {
        expect(at(m[c], x, y), `${c} (${x}, ${y})`).toBe(1);
        expect(at(m.rookie, x, y), `신병 (${x}, ${y})`).toBe(0);
      }
    };
    has('assault', [[15, 0], [2, 14], [2, 18]]); // 볏, 화면 왼쪽 어깨에만 솟은 방호판
    expect(at(m.assault, 29, 14) + at(m.assault, 29, 18)).toBe(0); // 반대쪽 어깨에는 없다
    has('infantry', [[12, 0], [19, 0], [4, 19], [27, 19]]); // 투시경 두 대롱, 모포 말이의 양 끝
    expect(at(m.infantry, 15, 0) + at(m.infantry, 16, 0)).toBe(0); // 대롱 사이는 비어 있다
    has('rocketeer', [[2, 8], [27, 21], [5, 13], [26, 13]]); // 왼쪽 위 탄두, 오른쪽 아래 꽁무니, 귀마개
    has('support', [[4, 11], [27, 11], [4, 20], [27, 20]]); // 머리 양옆으로 솟은 네모난 배낭
    has('engineer', [[28, 1], [28, 8], [27, 16], [5, 10], [26, 10]]); // 안테나 끝의 고리와 기둥, 공구 배낭, 넓고 평평한 챙
    expect(at(m.engineer, 15, 0)).toBe(1); // 젖힌 용접 가리개가 안전모 위로 솟는다
    // 기관총병은 넓지만 위로 솟은 막대가 없다
    for (let x = 0; x < PORTRAIT_PX; x++) expect(at(m.heavy, x, 0), `기관총병 맨 윗줄 ${x}`).toBe(0);
    expect(at(m.heavy, 6, 6)).toBe(1);
    expect(at(m.rookie, 6, 6)).toBe(0);
  });

  it('보병은 하사가 되어도 투시 장치가 둘이 되지 않고 렌즈만 켜진다', () => {
    const inf = (rank: 1 | 2): PortraitSpec => spec({ classId: 'infantry', rank });
    expect(maskDiff(portraitMask(inf(1)), portraitMask(inf(2)), [0, 21])).toBe(0);
    expect(differs(renderPortrait(inf(1)), renderPortrait(inf(2)))).toBeGreaterThanOrEqual(2);
    // 다른 병과는 철모 옆에 장치가 새로 붙는다 (하늘색 렌즈)
    const LENS = '159,227,255';
    expect(rgbAt(renderPortrait(spec({ classId: 'rookie', rank: 2 })), 9, 7)).toBe(LENS);
    expect(rgbAt(renderPortrait(spec({ classId: 'engineer', rank: 2 })), 9, 7)).toBe(LENS);
    expect(rgbAt(renderPortrait(inf(2)), 9, 7)).not.toBe(LENS);
  });

  it('장교 안테나는 병과의 등 장비와 같은 자리에 서지 않는다', () => {
    for (const armor of [0, 2] as const) {
      for (const classId of ALL) {
        const p = renderPortrait(spec({ classId, rank: 5, armor }));
        const own = classId === 'engineer';
        const x = classId === 'infantry' || classId === 'rocketeer' || classId === 'support' ? 30 : 28;
        // 기둥은 하나뿐이다 (기술병은 자기 안테나에 깃을 단다)
        for (const col of [28, 30]) expect(rgbAt(p, col, 9) === METAL, `${classId} 기둥 ${col}`).toBe(col === x);
        if (own) {
          expect(rgbAt(p, 30, 6)).toBe('241,239,230');
          expect(rgbAt(renderPortrait(spec({ classId, rank: 4, armor })), 30, 6)).not.toBe('241,239,230');
        } else if (x === 30) {
          // 등 장비와 기둥 사이에 한 칸이 비어 외곽선이 선다
          for (let y = 5; y <= 24; y++) expect(rgbAt(p, 29, y), `${classId} (29, ${y})`).toBe(OUTLINE);
        }
      }
    }
  });
});

describe('얼굴은 병과와 무관하다', () => {
  const ALL: ClassId[] = ['rookie', 'assault', 'infantry', 'rocketeer', 'heavy', 'sniper', 'support', 'engineer'];
  /** FNV-1a. 그림이 한 칸이라도 달라지면 값이 바뀐다 */
  const fnv = (bytes: Iterable<number>, h = 2166136261): number => {
    for (const b of bytes) h = Math.imul(h ^ b, 16777619) >>> 0;
    return h;
  };
  /** 눈부터 턱까지의 얼굴 칸 (철모 테·턱끈·뺨 보호대·마이크가 닿지 않는 안쪽) */
  const faceCells = (p: Uint8ClampedArray, x1 = 19): number[] => {
    const out: number[] = [];
    for (let y = 13; y <= 19; y++) for (let x = 12; x <= x1; x++) out.push(...p.slice((y * PORTRAIT_PX + x) * 4, (y * PORTRAIT_PX + x) * 4 + 3));
    return out;
  };

  it('같은 대원은 어느 병과 차림에서도 같은 얼굴이다 (표정·상처 포함)', () => {
    for (let i = 0; i < 24; i++) {
      for (const condition of ['fit', 'hurt', 'critical', 'down'] as const) {
        const face = (classId: ClassId, x1?: number): string => faceCells(renderPortrait(spec({ look: soldierLook(`face-${i}`), classId, rank: 0, condition })), x1).join();
        for (const classId of ALL) {
          // 저격병은 오른쪽 눈에 단안경을 쓴다
          const x1 = classId === 'sniper' ? 16 : 19;
          expect(face(classId, x1), `${classId} ${i} ${condition}`).toBe(face('rookie', x1));
        }
      }
    }
  });

  // 시민 초상(civilianPortrait.ts takeFace)은 신병·돌격병 그림에서 얼굴을 따 쓴다. 병과 차림을 고쳐도 시민과 신병은 한 칸도 달라지면 안 된다.
  // 얼굴이나 시민 도안을 일부러 고쳤을 때만 아래 값을 새로 뜬다.
  it('시민 초상과 신병 얼굴이 병과 차림을 고치기 전과 같다', () => {
    let civ = 2166136261;
    for (const job of CIVILIAN_JOBS) for (let i = 0; i < 12; i++) civ = fnv(renderCivilianPortrait(`civ-${i}`, job), civ);
    expect(civ).toBe(3614096956);
    let rookie = 2166136261;
    for (let i = 0; i < 12; i++) rookie = fnv(faceCells(renderPortrait(spec({ look: soldierLook(`s${i}`), classId: 'rookie', rank: 0 }))), rookie);
    expect(rookie).toBe(825329492);
  });
});

describe('초상 키·상태', () => {
  it('키는 대원 id·병과·단계·계급·상태를 담는다', () => {
    const k = portraitKey('sniper', 'pulse', { id: 'a1', rank: 3, condition: 'hurt' });
    expect(k.startsWith('a1|')).toBe(true);
    expect(k).toContain('|sniper|pulse|3|hurt|');
    expect(portraitKey('sniper', 'pulse')).not.toBe(k);
  });

  it('체력 비율·생사 → 상태', () => {
    expect(conditionOf('active', 100, 100)).toBe('fit');
    expect(conditionOf('active', 50, 100)).toBe('hurt');
    expect(conditionOf('active', 25, 100)).toBe('critical');
    expect(conditionOf('downed', 0, 100)).toBe('down');
    expect(conditionOf('carried', 0, 100)).toBe('down');
    expect(conditionOf('dead', 0, 100)).toBe('dead');
  });
});

describe('필드 병과 장비 (soldierGear)', () => {
  it('템플릿 줄 길이와 색 문자가 맞다', () => {
    expect(gearTemplateIssues()).toEqual([]);
  });

  it('병과마다 다른 머리·등 장비: 로켓병은 실루엣 밖으로 로켓 통, 기관총병은 견갑, 기술병은 총열', () => {
    // 가짜 원본: 4열×4행 16px 셀, 가운데 사람 모양(흰색 사각)
    const W = 64;
    const make = () => {
      const data = new Uint8ClampedArray(W * W * 4);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let y = 0; y < 16; y++) for (let x = 4; x < 12; x++) data.set([255, 255, 255, 255], ((r * 16 + y) * W + c * 16 + x) * 4);
      return { data, width: W };
    };
    const out: Record<string, Uint8ClampedArray> = {};
    for (const cls of ['rookie', 'assault', 'infantry', 'rocketeer', 'heavy', 'sniper', 'support', 'engineer'] as const) {
      const img = make();
      stampSoldierGear(img, cls, 4, 16);
      out[cls] = img.data;
    }
    const keys = Object.keys(out);
    for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) expect(differs(out[keys[i]], out[keys[j]]), `${keys[i]} / ${keys[j]}`).toBeGreaterThan(4);
    // 로켓병: 아래 보기 셀의 x 13~14 (원래 빈 칸)에 로켓 통. 기관총병은 이제 통이 없다
    const at = (d: Uint8ClampedArray, x: number, y: number) => d[(y * W + x) * 4 + 3];
    expect(at(out.rocketeer, 13, 3)).toBe(255);
    expect(at(out.heavy, 13, 3)).toBe(0);
    expect(at(out.rookie, 13, 3)).toBe(0);
    // 기술병: 반대쪽 어깨의 가는 총열
    expect(at(out.engineer, 1, 3)).toBe(255);
    expect(at(out.assault, 1, 3)).toBe(0);
    // 견갑: x 2 (원래 빈 칸)
    expect(at(out.heavy, 2, 7)).toBe(255);
  });
});

describe('손에 든 무기 = 총 계열 (결정 43)', () => {
  it('총이 있으면 총 계열, 없으면 병과 대표 무기', () => {
    expect(weaponKindOf({ classId: 'heavy', gun: 'hmg' })).toBe('mg');
    expect(weaponKindOf({ classId: 'assault', gun: 'autoShotgun' })).toBe('shotgun');
    expect(weaponKindOf({ classId: 'support', gun: 'carbine' })).toBe('rifle');
    expect(weaponKindOf({ classId: 'sniper', gun: 'dmr' })).toBe('sniper');
    expect(weaponKindOf({ classId: 'assault' })).toBe('shotgun');
  });
});

describe('초상 정비 (결정 57): 표정·계급 장비·병과 배경·파일럿', () => {
  it('표정: 보통 → 부상(찡그림) → 위급(벌린 입), 쓰러짐·전사는 눈 감음', () => {
    expect(expressionOf('fit')).toBe('calm');
    expect(expressionOf('wounded')).toBe('calm');
    expect(expressionOf('hurt')).toBe('pain');
    expect(expressionOf('critical')).toBe('agony');
    // 얼굴 칸(눈썹·눈·입 줄)이 상태마다 다르다
    const face = (c: 'fit' | 'hurt' | 'critical'): string => {
      const p = renderPortrait(spec({ condition: c }));
      let out = '';
      for (let y = 11; y <= 19; y++) for (let x = 11; x <= 20; x++) out += p.slice((y * PORTRAIT_PX + x) * 4, (y * PORTRAIT_PX + x) * 4 + 3).join(',') + ';';
      return out;
    };
    expect(new Set([face('fit'), face('hurt'), face('critical')]).size).toBe(3);
  });

  it('계급이 오를수록 머리 장비가 늘어난다 (계급장 칸 밖에서도 달라짐)', () => {
    const outsidePatch = (a: Uint8ClampedArray, b: Uint8ClampedArray): number => {
      let n = 0;
      for (let y = 0; y < PORTRAIT_PX; y++) {
        for (let x = 0; x < PORTRAIT_PX; x++) {
          if (x >= 20 && y >= 22) continue; // 오른쪽 어깨 계급장 영역 제외
          const o = (y * PORTRAIT_PX + x) * 4;
          if (a[o] !== b[o] || a[o + 1] !== b[o + 1] || a[o + 2] !== b[o + 2]) n++;
        }
      }
      return n;
    };
    const r = [0, 2, 3, 4, 6].map((rank) => renderPortrait(spec({ rank: rank as 0 | 2 | 3 | 4 | 6 })));
    for (let i = 1; i < r.length; i++) expect(outsidePatch(r[i - 1], r[i])).toBeGreaterThan(2);
  });

  it('병과 배경 무늬가 모두 다르다', () => {
    const pat = (c: ClassId): string => {
      let out = '';
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) out += classBackdrop(c, x, y) ? '1' : '0';
      return out;
    };
    const all: ClassId[] = ['rookie', 'assault', 'infantry', 'rocketeer', 'heavy', 'sniper', 'support', 'engineer'];
    expect(new Set(all.map(pat)).size).toBe(all.length);
    // 서로 멀리 다르다 (같은 모눈의 간격만 바꾼 무늬가 아니다)
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        const [a, b] = [pat(all[i]), pat(all[j])];
        expect([...a].filter((ch, k) => ch !== b[k]).length, `${all[i]} / ${all[j]}`).toBeGreaterThan(60);
      }
    }
  });

  it('파일럿 초상: 결정적, 대원 초상과 다른 복장, 상태 → 피로·부상', () => {
    const a = renderPortrait(pilotPortraitSpec({ id: 'pl-1', rank: 2 }));
    expect(differs(a, renderPortrait(pilotPortraitSpec({ id: 'pl-1', rank: 2 })))).toBe(0);
    expect(differs(a, renderPortrait(pilotPortraitSpec({ id: 'pl-2', rank: 2 })))).toBeGreaterThan(10);
    expect(differs(a, renderPortrait(portraitSpec('rookie', 'conventional', { id: 'pl-1', rank: 2 })))).toBeGreaterThan(200);
    expect(pilotPortraitSpec({ id: 'x', status: 'resting' }).tired).toBe(true);
    expect(pilotPortraitSpec({ id: 'x', status: 'wounded' }).condition).toBe('wounded');
    expect(pilotPortraitSpec({ id: 'x', rank: 99 }).rank).toBe(7);
    expect(pilotPortraitKey({ id: 'x', rank: 1 })).not.toBe(pilotPortraitKey({ id: 'x', rank: 2 }));
  });

  it('초상 키에 방어구 단계가 들어간다 (병영·출격·HUD 가 같은 그림)', () => {
    expect(portraitKey('heavy', 'pulse', { id: 'a', armor: 2 })).not.toBe(portraitKey('heavy', 'pulse', { id: 'a', armor: 0 }));
  });
});
