// 병과 도안(classGlyph.ts)과 병과표(viewParts.ts classBadge): 도안이 병과마다 다르고 크기가 같으며, 표의 글자는 그대로다.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CLASS_SHORT } from '../src/content/content';
import { MECH_SHORT } from '../src/content/mech';
import { CLASS_COLORS } from '../src/content/visuals';
import { CLASS_GLYPHS, GLYPH_H, GLYPH_W, classGlyph } from '../src/presentation/base/classGlyph';
import { classBadge } from '../src/presentation/base/viewParts';
import type { ClassId, SoldierEnhance } from '../src/squad/contract';

const CLASS_IDS = Object.keys(CLASS_SHORT) as ClassId[];

/** 시험용 요소: 병과표가 쓰는 만큼만 흉내 낸다 (자식, 글, 속성, 캔버스에 칠한 점) */
class FakeElement {
  className = '';
  width = 0;
  height = 0;
  attrs: Record<string, string> = {};
  children: (FakeElement | string)[] = [];
  /** 칠한 점: "x,y" → 색 */
  dots = new Map<string, string>();

  constructor(readonly tagName: string) {}

  setAttribute(k: string, v: string): void {
    this.attrs[k] = v;
  }
  append(...nodes: (FakeElement | string)[]): void {
    this.children.push(...nodes);
  }
  set textContent(text: string) {
    this.children = [text];
  }
  get textContent(): string {
    return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('');
  }
  getContext(): unknown {
    const dots = this.dots;
    const ctx = {
      fillStyle: '',
      fillRect(x: number, y: number, w: number, h: number) {
        for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) dots.set(`${x + dx},${y + dy}`, ctx.fillStyle);
      },
    };
    return ctx;
  }
  /** 자신과 후손 가운데 그 클래스를 가진 요소 */
  all(cls: string): FakeElement[] {
    const kids = this.children.filter((c): c is FakeElement => typeof c !== 'string');
    return [...(this.className.split(' ').includes(cls) ? [this] : []), ...kids.flatMap((k) => k.all(cls))];
  }
}

const fake = (node: HTMLElement): FakeElement => node as unknown as FakeElement;
const realDocument = (globalThis as { document?: unknown }).document;

beforeAll(() => {
  (globalThis as { document?: unknown }).document = { createElement: (tag: string) => new FakeElement(tag) };
});
afterAll(() => {
  (globalThis as { document?: unknown }).document = realDocument;
});

describe('병과 도안', () => {
  it('병과 여덟 모두 같은 크기이고 빈 점과 칠한 점만 쓴다', () => {
    expect(Object.keys(CLASS_GLYPHS).sort()).toEqual([...CLASS_IDS].sort());
    for (const id of CLASS_IDS) {
      const rows = CLASS_GLYPHS[id];
      expect(rows, id).toHaveLength(GLYPH_H);
      for (const row of rows) expect(row, id).toMatch(new RegExp(`^[.#]{${GLYPH_W}}$`));
    }
  });

  it('실루엣만으로 서로 다르다: 어느 두 병과도 점 열넷 이상이 다르다', () => {
    const flat = (id: ClassId) => CLASS_GLYPHS[id].join('');
    for (const a of CLASS_IDS) {
      for (const b of CLASS_IDS) {
        if (a >= b) continue;
        const fa = flat(a);
        const fb = flat(b);
        let diff = 0;
        for (let i = 0; i < fa.length; i++) if (fa[i] !== fb[i]) diff++;
        expect(diff, `${a} / ${b}`).toBeGreaterThanOrEqual(14);
      }
    }
  });

  it('너무 비거나 꽉 차지 않는다 (작게 보아도 덩어리가 읽힌다)', () => {
    for (const id of CLASS_IDS) {
      const filled = CLASS_GLYPHS[id].join('').split('#').length - 1;
      expect(filled, id).toBeGreaterThanOrEqual(18);
      expect(filled, id).toBeLessThanOrEqual(50);
    }
  });

  it('병과 강조색 한 가지로 도안의 점만 칠하고, 화면 읽기에서 숨긴다', () => {
    for (const id of CLASS_IDS) {
      const c = fake(classGlyph(id));
      expect([c.width, c.height]).toEqual([GLYPH_W, GLYPH_H]);
      expect(c.attrs['aria-hidden']).toBe('true');
      const want = new Set<string>();
      CLASS_GLYPHS[id].forEach((row, y) => [...row].forEach((ch, x) => ch === '#' && want.add(`${x},${y}`)));
      expect(new Set(c.dots.keys()), id).toEqual(want);
      expect(new Set(c.dots.values()), id).toEqual(new Set([CLASS_COLORS[id].accent]));
    }
  });
});

describe('병과표', () => {
  it('보통 병과표는 도안, 글자 차례이고 글자는 그대로다', () => {
    for (const id of CLASS_IDS) {
      const b = fake(classBadge(id));
      expect(b.textContent).toBe(CLASS_SHORT[id]);
      expect(b.className).toBe(`class-badge cls-${id}`);
      expect(b.children).toHaveLength(2);
      expect((b.children[0] as FakeElement).className).toBe('class-glyph');
      expect(b.children[1]).toBe(CLASS_SHORT[id]);
    }
  });

  it('감응병 표는 출신 병과 앞에 그 병과의 도안을 붙이고 글자는 그대로다', () => {
    const enhance: SoldierEnhance = { psi: { gifted: true, tests: 1, level: 2, xp: 0, picks: [] } };
    const b = fake(classBadge('support', enhance));
    expect(b.textContent).toBe(`감응·${CLASS_SHORT.support}`);
    const glyphs = b.all('class-glyph');
    expect(glyphs).toHaveLength(1);
    expect(new Set(glyphs[0].dots.values())).toEqual(new Set([CLASS_COLORS.support.accent]));
  });

  it('기갑병 표는 슈트 도안만 쓰고 글자는 그대로다', () => {
    const enhance = { mech: { suit: 1, picks: [], weaponTier: 'conventional' } } as SoldierEnhance;
    const b = fake(classBadge('heavy', enhance));
    expect(b.textContent).toBe(`${MECH_SHORT}${CLASS_SHORT.heavy}`);
    expect(b.all('mech-glyph')).toHaveLength(1);
    expect(b.all('class-glyph')).toHaveLength(0);
  });
});
