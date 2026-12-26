// 절차 생성 대원 초상·필드 병과 장비·손에 든 무기 (표현층 순수 함수)
import { describe, expect, it } from 'vitest';
import { lookKey, lookSeed, soldierLook, EYE_COLORS, HAIR_COLORS, SKIN_TONES } from '../src/presentation/portrait/soldierLook';
import { PORTRAIT_PX, classBackdrop, expressionOf, renderPortrait, type PortraitSpec } from '../src/presentation/portrait/portraitArt';
import { conditionOf, pilotPortraitKey, pilotPortraitSpec, portraitKey, portraitSpec } from '../src/presentation/portrait/portrait';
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
    // 임시 차림(작업 10)이라도 같은 몸을 빌린 병과끼리 등 장비로 갈린다
    const pair = (a: ClassId, b: ClassId): number => differs(renderPortrait(spec({ classId: a })), renderPortrait(spec({ classId: b })));
    expect(pair('rocketeer', 'heavy')).toBeGreaterThan(40);
    expect(pair('infantry', 'rookie')).toBeGreaterThan(40);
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
