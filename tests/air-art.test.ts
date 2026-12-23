// 공중전 그림(결정 57): DOM 없이 픽셀 결과만 본다. 구별되는 실루엣, 판정과 크기, 밝기 순서, 자세를 확인한다.
import { describe, expect, it } from 'vitest';
import { hangarPos, turretPos } from '../src/air/parts';
import { AIR_WEAPONS, HULLS } from '../src/content/aircraft';
import { ESCORTS, UFOS, UFO_ORDER, type EscortKind } from '../src/content/airWaves';
import type { Boss } from '../src/air/state';
import { AIR_WU, insetPolygon, triangulate, type PixelImage } from '../src/presentation/air/airPixels';
import { BLAST_FRAMES, CRATER_FRAMES, DECOY_FRAMES, renderBlast, renderCrater, renderDecoy } from '../src/presentation/air/blastArt';
import { CRAFT_DIRS, MISSILE_KINDS, craftMesh, renderCraft, renderMissile } from '../src/presentation/air/craftArt';
import { CraftPoser } from '../src/presentation/air/craftPose';
import { SKY_REGIONS, regionForSeed, renderCloud, renderGround } from '../src/presentation/air/skyArt';
import { renderBoss, renderEscort, renderHangar, renderTurret } from '../src/presentation/air/ufoArt';

const solid = (i: PixelImage, x: number, y: number) => i.data[(y * i.size + x) * 4 + 3] > 0;

/** 두 그림의 실루엣이 어긋난 픽셀 비율 (합집합 기준) */
function shapeDiff(a: PixelImage, b: PixelImage): number {
  const n = Math.max(a.size, b.size);
  const at = (i: PixelImage, x: number, y: number) => {
    const o = (n - i.size) / 2;
    const xx = x - Math.floor(o);
    const yy = y - Math.floor(o);
    return xx >= 0 && yy >= 0 && xx < i.size && yy < i.size && solid(i, xx, yy);
  };
  let diff = 0;
  let any = 0;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const p = at(a, x, y);
      const q = at(b, x, y);
      if (p || q) any++;
      if (p !== q) diff++;
    }
  }
  return diff / any;
}

/** 두 그림의 색이 다른 픽셀 수 */
const colorDiff = (a: PixelImage, b: PixelImage) => {
  let n = 0;
  for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2] || a.data[i + 3] !== b.data[i + 3]) n++;
  return n;
};

/** 가운데에서 가장 먼 픽셀까지 (wu) */
function reach(i: PixelImage): number {
  let r = 0;
  for (let y = 0; y < i.size; y++) for (let x = 0; x < i.size; x++) if (solid(i, x, y)) r = Math.max(r, Math.hypot(x + 0.5 - i.size / 2, y + 0.5 - i.size / 2) * AIR_WU);
  return r;
}

const luma = (d: Uint8ClampedArray, i: number) => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11;

describe('공중전 그림', () => {
  it('오목 다각형도 넓이를 지키며 삼각형으로 나눈다', () => {
    const p = [0, 0, 10, 0, 10, 10, 5, 4, 0, 10];
    const area = triangulate(p).reduce((s, [a, b, c]) => s + Math.abs((p[b * 2] - p[a * 2]) * (p[c * 2 + 1] - p[a * 2 + 1]) - (p[c * 2] - p[a * 2]) * (p[b * 2 + 1] - p[a * 2 + 1])) / 2, 0);
    expect(area).toBeCloseTo(70, 5);
    expect(insetPolygon([0, 0, 10, 0, 10, 10, 0, 10], 1).map((v) => +v.toFixed(3))).toEqual([1, 1, 9, 1, 9, 9, 1, 9]);
  });

  it('기체·주무장·미사일·편대 자리·손상이 그림에서 갈린다', () => {
    const img = (h: 'interceptor' | 'interceptor-adv', w: string, slot: 0 | 1 | 2 = 0, dmg = 0, mis = '', ready = true) => renderCraft(craftMesh(h, w, slot, dmg, mis, ready), 24, 0, dmg);
    expect(shapeDiff(img('interceptor', 'air-cannon'), img('interceptor-adv', 'air-cannon'))).toBeGreaterThan(0.25);
    const weapons = Object.keys(AIR_WEAPONS);
    for (let i = 0; i < weapons.length; i++) for (let j = i + 1; j < weapons.length; j++) expect(colorDiff(img('interceptor', weapons[i]), img('interceptor', weapons[j])), `${weapons[i]} / ${weapons[j]}`).toBeGreaterThan(25);
    const pods = ['', 'air-missile-multi', 'air-missile', 'air-missile-heavy'];
    for (let i = 0; i < pods.length; i++) for (let j = i + 1; j < pods.length; j++) expect(colorDiff(img('interceptor-adv', 'air-pulse', 0, 0, pods[i]), img('interceptor-adv', 'air-pulse', 0, 0, pods[j])), `${pods[i]} / ${pods[j]}`).toBeGreaterThan(15);
    expect(colorDiff(img('interceptor', 'air-cannon', 0, 0, 'air-missile-heavy'), img('interceptor', 'air-cannon', 0, 0, 'air-missile-heavy', false))).toBeGreaterThan(15);
    for (const h of ['interceptor', 'interceptor-adv'] as const) {
      expect(colorDiff(img(h, 'air-cannon', 0), img(h, 'air-cannon', 1))).toBeGreaterThan(15);
      expect(colorDiff(img(h, 'air-cannon', 1), img(h, 'air-cannon', 2))).toBeGreaterThan(15);
      expect(shapeDiff(img(h, 'air-cannon', 0, 0), img(h, 'air-cannon', 0, 2))).toBeGreaterThan(0.05); // 날개가 부러진다
    }
  });

  it('편대장 표식은 자리 도색과 따로 붙고, 대형 미사일은 한쪽에만 달린다', () => {
    for (const h of ['interceptor', 'interceptor-adv'] as const) {
      const img = (slot: 0 | 1 | 2, lead: boolean, dmg = 0) => renderCraft(craftMesh(h, 'air-cannon', slot, dmg, '', true, lead), 24, 0, dmg);
      for (const slot of [0, 1, 2] as const) expect(colorDiff(img(slot, true), img(slot, false)), `${h} ${slot}`).toBeGreaterThan(15);
      expect(colorDiff(img(0, true), img(1, true)), h).toBeGreaterThan(15); // 표식이 자리 도색을 덮지 않는다
      expect(colorDiff(img(0, true, 2), img(0, false, 2)), h).toBeGreaterThan(8);
      // 매단 미사일이 바꾼 픽셀을 좌우로 나눠 센다 (기수가 위를 보는 24번 방향)
      const sides = (id: string) => {
        const a = renderCraft(craftMesh(h, 'air-cannon', 0, 0, id), 24, 0, 0);
        const b = renderCraft(craftMesh(h, 'air-cannon', 0, 0), 24, 0, 0);
        const n = [0, 0];
        for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== b.data[i] || a.data[i + 3] !== b.data[i + 3]) n[(i / 4) % a.size < a.size / 2 ? 0 : 1]++;
        return n.sort((x, y) => x - y);
      };
      const heavy = sides('air-missile-heavy');
      expect(heavy[0], h).toBeLessThan(heavy[1] * 0.2);
      const mid = sides('air-missile');
      expect(mid[0], h).toBeGreaterThan(mid[1] * 0.4);
    }
  });

  it('추락 자국은 땅과 바다가 다르고 칸 안에 들어온다', () => {
    for (const kind of ['land', 'sea'] as const) {
      const f = Array.from({ length: CRATER_FRAMES }, (_, i) => renderCrater(kind, 24, i));
      for (let i = 1; i < f.length; i++) expect(colorDiff(f[i - 1], f[i]), `${kind} ${i}`).toBeGreaterThan(8);
      for (const i of f) for (let k = 0; k < i.size; k++) expect(solid(i, 0, k) || solid(i, i.size - 1, k) || solid(i, k, 0) || solid(i, k, i.size - 1), kind).toBe(false);
    }
    const mean = (i: PixelImage) => { let s = 0; let n = 0; for (let o = 0; o < i.data.length; o += 4) if (i.data[o + 3]) { s += luma(i.data, o); n++; } return s / n; };
    expect(mean(renderCrater('sea', 24, 0))).toBeGreaterThan(mean(renderCrater('land', 24, 0)) * 1.4); // 거품은 밝고 그을음은 어둡다
  });

  it('유인탄은 프레임마다 반짝이고 칸 안에 들어온다', () => {
    const f = Array.from({ length: DECOY_FRAMES }, (_, i) => renderDecoy(i));
    expect(colorDiff(f[0], f[2])).toBeGreaterThan(8);
    for (const i of f) for (let y = 0; y < i.size; y++) expect(solid(i, 0, y) || solid(i, i.size - 1, y)).toBe(false); // 칸 밖으로 잘리지 않는다
  });

  it('작은 비행체와 모선은 등급마다 실루엣이 다르다', () => {
    const kinds = Object.keys(ESCORTS) as EscortKind[];
    for (let i = 0; i < kinds.length; i++) for (let j = i + 1; j < kinds.length; j++) expect(shapeDiff(renderEscort(kinds[i], 0, 0), renderEscort(kinds[j], 0, 0)), `${kinds[i]} / ${kinds[j]}`).toBeGreaterThan(0.2);
    // 모선은 같은 반지름으로 맞춰 비교한다 (크기가 아니라 형태가 달라야 한다)
    const boss = UFO_ORDER.map((c) => renderBoss(c, 50, 0, 2, 0));
    for (let i = 0; i < boss.length; i++) for (let j = i + 1; j < boss.length; j++) expect(shapeDiff(boss[i], boss[j]), `${UFO_ORDER[i]} / ${UFO_ORDER[j]}`).toBeGreaterThan(0.25);
  });

  it('보이는 크기가 충돌 반지름과 크게 어긋나지 않는다', () => {
    for (const kind of Object.keys(ESCORTS) as EscortKind[]) {
      const r = reach(renderEscort(kind, 0, 0)) / ESCORTS[kind].radius;
      expect(r, kind).toBeGreaterThan(1);
      expect(r, kind).toBeLessThan(2.4);
    }
    for (const cls of UFO_ORDER) {
      const r = reach(renderBoss(cls, UFOS[cls].bossRadius, 0, 2, 0)) / UFOS[cls].bossRadius;
      expect(r, cls).toBeGreaterThan(1);
      expect(r, cls).toBeLessThan(1.85);
    }
    expect(reach(renderCraft(craftMesh('interceptor', 'air-cannon', 0, 0), 24, 0, 0))).toBeLessThan(HULLS.interceptor.radius * 3.2);
  });

  it('출격구와 포탑이 모선 몸 위에 놓인다', () => {
    for (const cls of UFO_ORDER) {
      const u = UFOS[cls];
      const img = renderBoss(cls, u.bossRadius, 0, 2, 0);
      const b = { x: 0, y: 0, radius: u.bossRadius, hangars: u.hangars } as Boss;
      const pts = [...Array.from({ length: u.hangars }, (_, i) => hangarPos(b, i)), ...Array.from({ length: u.turrets.count }, (_, i) => turretPos(b, i, u.turrets.count))];
      for (const p of pts) expect(solid(img, Math.floor(p.x / AIR_WU + img.size / 2), Math.floor(p.y / AIR_WU + img.size / 2)), `${cls} (${p.x.toFixed(0)}, ${p.y.toFixed(0)})`).toBe(true);
    }
  });

  it('포탑·출격구·미사일은 상태와 종류마다 다르다', () => {
    expect(colorDiff(renderTurret(0, 'idle'), renderTurret(0, 'hot'))).toBeGreaterThan(2);
    expect(shapeDiff(renderTurret(0, 'idle'), renderTurret(0, 'broken'))).toBeGreaterThan(0.2);
    expect(colorDiff(renderHangar(0), renderHangar(4))).toBeGreaterThan(15);
    expect(colorDiff(renderHangar(0), renderHangar(5))).toBeGreaterThan(15);
    const m = MISSILE_KINDS.map((k) => renderMissile(k, 0, 0));
    for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) expect(shapeDiff(m[i], m[j]), `${MISSILE_KINDS[i]} / ${MISSILE_KINDS[j]}`).toBeGreaterThan(0.2);
  });

  it('땅 < 구름 < 요격기 순으로 밝고, 땅 타일은 네 변이 이어진다', () => {
    const mean = (d: Uint8ClampedArray) => {
      let s = 0;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0) { s += luma(d, i); n++; }
      return s / n;
    };
    const cloud = mean(renderCloud(0).data);
    const craft = mean(renderCraft(craftMesh('interceptor', 'air-cannon', 0, 0), 24, 0, 0).data);
    expect(craft).toBeGreaterThan(cloud);
    for (const r of SKY_REGIONS) {
      const g = renderGround(r);
      expect(mean(g.data), r).toBeLessThan(cloud);
      expect(mean(g.data), r).toBeLessThan(65);
      // 이음매의 밝기 차이가 타일 안쪽의 이웃 차이와 비슷하다
      const row = (a: number, b: number) => {
        let s = 0;
        for (let x = 0; x < g.w; x++) s += Math.abs(luma(g.data, (a * g.w + x) * 4) - luma(g.data, (b * g.w + x) * 4));
        return s / g.w;
      };
      let inner = 0;
      for (let y = 0; y < g.h - 1; y++) inner = Math.max(inner, row(y, y + 1));
      expect(row(g.h - 1, 0), `${r} 위아래 이음매`).toBeLessThanOrEqual(inner * 1.35); // 도시는 첫 줄이 가로등 켜진 큰길이라 여유를 둔다
    }
  });

  it('지역은 출격 시드로 정해지고 네 곳이 모두 나온다', () => {
    const seen = new Set<string>();
    for (let s = 0; s < 60; s++) {
      expect(regionForSeed(s)).toBe(regionForSeed(s));
      seen.add(regionForSeed(s));
    }
    expect(seen.size).toBe(SKY_REGIONS.length);
  });

  it('폭발은 부풀었다가 흩어진다', () => {
    const area = (f: number) => {
      const i = renderBlast(22, f, 0);
      let n = 0;
      for (let o = 3; o < i.data.length; o += 4) if (i.data[o]) n++;
      return n;
    };
    expect(area(4)).toBeGreaterThan(area(0));
    expect(area(BLAST_FRAMES - 1)).toBeLessThan(area(5) * 0.6);
  });

  it('선회하면 안쪽으로 기울고, 회피 때 한 바퀴 구르고, 곧게 날면 수평으로 돌아온다', () => {
    const p = new CraftPoser();
    const c = { id: 'a', heading: 0, dashLeft: 0, dashX: 0, dashY: 0 };
    let t = 0;
    const run = (rate: number, sec: number) => {
      let r = 0;
      for (let i = 0; i < sec * 60; i++) {
        c.heading += rate / 60;
        t += 1 / 60;
        r = p.roll(c, t);
      }
      return r;
    };
    expect(run(3, 0.4)).toBeLessThan(-0.3);
    expect(run(-3, 0.6)).toBeGreaterThan(0.3);
    expect(Math.abs(run(0, 1.5))).toBeLessThan(0.05);
    c.dashLeft = 0.1;
    c.dashY = 1;
    expect(Math.abs(p.roll(c, t))).toBeGreaterThan(2);
    expect(p.roll(c, t)).toBe(p.roll(c, t)); // 같은 시각에 여러 번 불러도 같다
  });

  it('같은 입력이면 같은 픽셀이 나온다', () => {
    const a = renderCraft(craftMesh('interceptor-adv', 'air-lance', 1, 1), 5, 3, 1);
    const b = renderCraft(craftMesh('interceptor-adv', 'air-lance', 1, 1), 5, 3, 1);
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(true);
    expect(CRAFT_DIRS).toBe(32);
  });
});
