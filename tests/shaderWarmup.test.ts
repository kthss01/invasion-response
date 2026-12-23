import { describe, expect, it } from 'vitest';
import { WARMUP_STEPS, warmUpShader } from '../src/presentation/shaderWarmup';

/** 부른 메서드와, 그릴 때의 투명도를 적는 가짜 캔버스 */
function fakeCtx() {
  const calls: string[] = [];
  const draws: { op: string; alpha: number; inner: number | null }[] = [];
  let inner: number | null = null;
  const target: Record<string, unknown> = { globalAlpha: 1 };
  const ctx = new Proxy(target, {
    get(t, k: string) {
      if (k in t) return t[k];
      return (...a: number[]) => {
        calls.push(k);
        if (k === 'createLinearGradient') inner = null;
        if (k === 'createRadialGradient') inner = a[2];
        if (k === 'stroke' || k === 'fill' || k === 'fillRect') draws.push({ op: k, alpha: t.globalAlpha as number, inner });
        return { addColorStop: () => undefined };
      };
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, draws };
}

describe('셰이더 미리 준비', () => {
  it('한 번에 한 가지씩 그리고, 다 끝나면 더 그리지 않는다', () => {
    const { ctx, calls, draws } = fakeCtx();
    let i = 0;
    while (warmUpShader(ctx, i)) i++;
    expect(i).toBe(WARMUP_STEPS);
    expect(draws).toHaveLength(WARMUP_STEPS);
    expect(calls.filter((c) => c === 'save')).toHaveLength(WARMUP_STEPS);
    expect(calls.filter((c) => c === 'restore')).toHaveLength(WARMUP_STEPS);
  });

  it('전투에서 쓰는 조합을 담는다: 투명도 유무가 다른 획과 사각형, 안쪽 반지름이 있는 방사 그라데이션', () => {
    const { ctx, draws } = fakeCtx();
    for (let i = 0; warmUpShader(ctx, i); i++);
    for (const op of ['stroke', 'fillRect']) {
      expect(draws.some((d) => d.op === op && d.alpha === 1)).toBe(true);
      expect(draws.some((d) => d.op === op && d.alpha < 1)).toBe(true);
    }
    for (const d of draws) if (d.inner !== null) expect(d.inner).toBeGreaterThan(0);
  });
});
