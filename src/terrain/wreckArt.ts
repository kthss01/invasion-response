// 땅에 떨어진 비행체의 그림 (19 문서 12절, 결정 120): 추락 현장의 부서진 선체. 등급마다 윤곽과 색이 다르다.
import { PIXEL } from '../content/visuals';
import { mod, vnoise } from './noise';
import { SKIP } from './pixelBuf';
import { fire, scorch, tint } from './props';
import type { Feature, Solid } from './scene';
import { UFO_PAINT } from './ufoPaint';
import type { WreckSite } from './wreck';

/** 적 탄을 막는 선체 몸통: 몸을 막는 타원(simulation/wreckBlock.ts)을 회전 사각형 셋으로 어림한다 (아트 픽셀) */
export function hullSolids(x: number, y: number, a: number, b: number, angle: number): Solid[] {
  return ([[1.2, 1.9 * 0.82], [1.7, 1.02], [1.94, 0.46]] as const).map(([w, h]) => ({ kind: 'hull', x, y, w: a * w, h: b * h, angle }));
}

/** 추락 현장의 선체와 그 둘레 (아트 픽셀 좌표의 지형물 목록) */
export function crashedHull(site: WreckSite, seed: number): Feature[] {
  const k = PIXEL.wuPerPx;
  const x = Math.round(site.x / k);
  const y = Math.round(site.y / k);
  const a = site.a / k;
  const b = site.b / k;
  const P = UFO_PAINT[site.ufoClass];
  const f = b / a;
  return [
    scorch(x, y, Math.min(270, a * 1.3), seed, 0.6),
    {
      kind: 'hull', x, y, r: a * 1.1, z: 1,
      glow: { kind: 'plant', x, y, r: 70, color: P.glow, phase: 1 },
      solids: () => hullSolids(x, y, a, b, site.heading),
      draw: (buf) => {
        buf.shade(x + 3, y + 6, site.heading, a * 1.04, b * 1.04, (u, v) => (Math.hypot(u, v / f) < a * 1.03 ? 0.6 : 1));
        buf.stamp(x, y, site.heading, a, b, (u, v) => {
          const d = Math.hypot(u, v / f);
          const n = vnoise((u + 500) / 17, (v + 500) / 17, seed);
          if (d > a) return SKIP;
          const rib = mod(Math.atan2(v / f, u) * 9, Math.PI) < 0.14 + 4 / Math.max(12, d);
          if (d > a * 0.9) return n > 0.58 ? P.dark : v < 0 ? tint(P.light, 1.1) : P.trim;
          if (d > a * 0.5) return rib ? P.light : n > 0.5 ? tint(P.hull, 0.78) : P.hull;
          return d < a * 0.14 ? P.glow : n > 0.45 ? 0x17171f : P.dark;
        });
      },
    },
    ...fire(x - Math.cos(site.heading) * a * 0.7, y - Math.sin(site.heading) * a * 0.7, 52, seed ^ 5),
  ];
}
