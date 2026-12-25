// 사건 카드의 장면 그림: 사건·장마다 그림이 있는지, 같은 프레임은 같은 그림인지, 화면 밖이나 깨진 좌표로 그리지 않는지.
// 브라우저 없이 가짜 캔버스에 그리게 하고, 그 호출을 적어서 본다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORY_BRIEFS } from '../src/content/commandLines';
import { INCIDENTS } from '../src/content/incidents';
import { EVENT_ART_H, EVENT_ART_W, eventArt, eventArtKeys } from '../src/presentation/command/eventArt';
import { ART_H, ART_W, bakeScene, drawFrame, SCENES } from '../src/presentation/command/eventArt/index';
import { setVisualSettings } from '../src/presentation/visualSettings';

interface Draw {
  op: string;
  x: number;
  y: number;
  w: number;
  h: number;
  style: string;
}

class FakeCanvas {
  width = 0;
  height = 0;
  isConnected = false;
  style: Record<string, string> = {};
  draws: Draw[] = [];
  private ctx?: CanvasRenderingContext2D;

  getContext(): CanvasRenderingContext2D {
    if (this.ctx) return this.ctx;
    const draws = this.draws;
    const state = { fillStyle: '', globalAlpha: 1, globalCompositeOperation: 'source-over', imageSmoothingEnabled: true, font: '' };
    const api = {
      fillRect: (x: number, y: number, w: number, h: number) => draws.push({ op: 'fill', x, y, w, h, style: `${state.fillStyle}@${state.globalAlpha}` }),
      clearRect: (x: number, y: number, w: number, h: number) => draws.push({ op: 'clear', x, y, w, h, style: '' }),
      // drawImage(그림, dx, dy) · (그림, dx, dy, dw, dh) · (그림, sx, sy, sw, sh, dx, dy, dw, dh)
      drawImage: (img: FakeCanvas, ...a: number[]) => {
        const [x, y, w, h] = a.length === 8 ? a.slice(4) : a.length === 4 ? a : [a[0], a[1], img.width, img.height];
        draws.push({ op: 'image', x, y, w, h, style: `${img.width}x${img.height}:${img.draws.length}` });
      },
      putImageData: (d: { width: number; height: number; data: Uint8ClampedArray }, x: number, y: number) => {
        let sum = 0;
        for (let i = 0; i < d.data.length; i += 97) sum = (sum * 31 + d.data[i]) | 0;
        draws.push({ op: 'pixels', x, y, w: d.width, h: d.height, style: String(sum) });
      },
    };
    this.ctx = new Proxy(state, {
      get: (t, k: string) => (k in api ? api[k as keyof typeof api] : k in t ? t[k as keyof typeof t] : () => undefined),
      set: (t, k: string, v) => {
        (t as Record<string, unknown>)[k] = v;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
    return this.ctx;
  }
}

class FakeImageData {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  constructor(a: Uint8ClampedArray | number, b: number, c?: number) {
    if (typeof a === 'number') {
      if (!Number.isInteger(a) || !Number.isInteger(b) || a <= 0 || b <= 0) throw new Error(`ImageData 크기가 이상하다: ${a}×${b}`);
      this.width = a;
      this.height = b;
      this.data = new Uint8ClampedArray(a * b * 4);
    } else {
      this.data = a;
      this.width = b;
      this.height = c ?? a.length / 4 / b;
    }
  }
}

const made: FakeCanvas[] = [];
beforeEach(() => {
  made.length = 0;
  vi.stubGlobal('ImageData', FakeImageData);
  vi.stubGlobal('document', {
    createElement: () => {
      const c = new FakeCanvas();
      made.push(c);
      return c;
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setVisualSettings({ reduceMotion: false });
});

const fake = (c: HTMLCanvasElement): FakeCanvas => c as unknown as FakeCanvas;
const sign = (d: readonly Draw[]): string => d.map((c) => `${c.op} ${c.x},${c.y},${c.w},${c.h} ${c.style}`).join('\n');
/** 장면을 굽고 프레임 f 를 그린 호출 (바탕 + 움직이는 부분) */
function render(key: string, f: number): { base: Draw[]; live: Draw[] } {
  const scene = SCENES[key];
  const base = bakeScene(scene);
  const out = new FakeCanvas();
  drawFrame(out.getContext(), base, scene, f);
  return { base: fake(base).draws, live: out.draws.slice(1) };
}

const keys = [...INCIDENTS.map((d) => d.id), ...Object.keys(STORY_BRIEFS).map((n) => `story-${n}`)];

describe('사건 장면 그림', () => {
  it('상황 사건과 이야기 브리핑의 장마다 그림이 하나씩 있다', () => {
    expect(keys.length).toBeGreaterThanOrEqual(20);
    expect(Object.keys(SCENES).sort()).toEqual([...keys].sort());
    expect(eventArtKeys()).toEqual(keys);
    expect([ART_W, ART_H]).toEqual([EVENT_ART_W, EVENT_ART_H]);
  });

  it('같은 프레임은 같은 그림이고, 움직이는 장면은 4~8프레임 안에서 프레임마다 달라진다', () => {
    for (const key of keys) {
      const scene = SCENES[key];
      expect(sign(render(key, 0).base), key).toBe(sign(render(key, 0).base));
      if (!scene.live) continue;
      expect(scene.frames, key).toBeGreaterThanOrEqual(4);
      expect(scene.frames, key).toBeLessThanOrEqual(8);
      const frames = Array.from({ length: scene.frames ?? 1 }, (_, f) => sign(render(key, f).live));
      expect(Array.from({ length: frames.length }, (_, f) => sign(render(key, f).live)), key).toEqual(frames);
      // 두 그림만 번갈아 나오면 움직임이 아니라 깜빡임으로 보인다
      expect(new Set(frames).size, key).toBeGreaterThanOrEqual(4);
      // 한 바퀴 돌면 처음으로 돌아온다
      expect(sign(render(key, frames.length).live), key).toBe(frames[0]);
    }
  });

  it('좌표는 모두 정수이고, 크기가 음수이거나 화면 밖 멀리 그리는 호출이 없다', () => {
    const bad: string[] = [];
    for (const key of keys) {
      const frames = SCENES[key].frames ?? 1;
      const calls = [...render(key, 0).base, ...Array.from({ length: frames }, (_, f) => render(key, f).live).flat()];
      expect(calls.length, key).toBeGreaterThan(40);
      let outside = 0;
      for (const c of calls) {
        const nums = [c.x, c.y, c.w, c.h];
        if (!nums.every(Number.isInteger)) bad.push(`${key}: 정수가 아닌 좌표 ${c.op} ${nums.join(',')}`);
        else if (c.w < 0 || c.h < 0) bad.push(`${key}: 음수 크기 ${c.op} ${nums.join(',')}`);
        else if (c.x + c.w < -ART_W / 2 || c.y + c.h < -ART_H || c.x > ART_W * 1.5 || c.y > ART_H * 2) bad.push(`${key}: 멀리 벗어남 ${c.op} ${nums.join(',')}`);
        else if (c.w > 0 && c.h > 0 && (c.x + c.w <= 0 || c.y + c.h <= 0 || c.x >= ART_W || c.y >= ART_H)) outside += 1;
      }
      // 눈발·안개처럼 가장자리를 넘나드는 것만 화면 밖에 걸친다
      if (outside > calls.length * 0.03) bad.push(`${key}: 화면 밖 호출 ${outside}/${calls.length}`);
    }
    expect(bad.slice(0, 12)).toEqual([]);
  });

  it('아래 24줄은 어둡게 덮는다 (제목 자리)', () => {
    for (const key of keys) {
      const cover = render(key, 0).base.filter((c) => c.op === 'fill' && c.h === 1 && c.y >= ART_H - 8).reduce((n, c) => n + c.w, 0);
      expect(cover, key).toBeGreaterThan(ART_W * 8 * 0.6);
    }
  });

  it('모르는 열쇠는 null 이고, 아는 열쇠는 캔버스를 바로 돌려준 뒤 그림을 채운다', async () => {
    expect(eventArt('no-such-incident')).toBeNull();
    expect(made.length).toBe(0);
    setVisualSettings({ reduceMotion: true });
    const c = fake(eventArt('letters')!);
    expect([c.width, c.height]).toEqual([EVENT_ART_W, EVENT_ART_H]);
    expect(c.draws.length).toBe(1);
    await vi.dynamicImportSettled();
    expect(c.draws.length).toBeGreaterThan(2);
  });

  it('움직이는 그림은 카드가 닫히면 타이머를 남기지 않고, 움직임 줄이기에서는 타이머를 만들지 않는다', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    const c = fake(eventArt('refugees')!);
    await vi.dynamicImportSettled();
    expect(vi.getTimerCount()).toBe(1);
    c.isConnected = true;
    const before = c.draws.length;
    vi.advanceTimersByTime(1000);
    expect(c.draws.length).toBeGreaterThan(before + 6);
    c.isConnected = false;
    vi.advanceTimersByTime(1000);
    expect(vi.getTimerCount()).toBe(0);
    // 문서에 붙지 않은 채 버려진 캔버스도 5초 뒤에는 멈춘다
    eventArt('blackout');
    await vi.dynamicImportSettled();
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(6000);
    expect(vi.getTimerCount()).toBe(0);
    setVisualSettings({ reduceMotion: true });
    eventArt('refugees');
    await vi.dynamicImportSettled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
