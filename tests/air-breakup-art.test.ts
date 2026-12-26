// 공중 폭파 조각과 결과 화면 그림: DOM 없이 픽셀 결과만 본다.
import { describe, expect, it } from 'vitest';
import { UFOS, UFO_ORDER } from '../src/content/airWaves';
import type { PixelImage } from '../src/presentation/air/airPixels';
import { RESULT_ART_H, renderOpIcon, renderResultArt, type ResultArtKind } from '../src/presentation/air/resultArt';
import { CHUNK_ROTS, CRACK_LEVELS, bossCell, bossChunks, renderBoss, renderChunk, renderCracks } from '../src/presentation/air/ufoArt';

const count = (i: PixelImage): number => {
  let n = 0;
  for (let o = 3; o < i.data.length; o += 4) if (i.data[o] > 0) n++;
  return n;
};

describe('공중 폭파 조각', () => {
  it('등급마다 모선 그림을 6~10 조각으로 가른다', () => {
    for (const id of UFO_ORDER) {
      const r = UFOS[id].bossRadius;
      const { cell, pieces } = bossChunks(id, r);
      expect(pieces.length, id).toBeGreaterThanOrEqual(6);
      expect(pieces.length, id).toBeLessThanOrEqual(10);
      for (const p of pieces) {
        expect(p.r, id).toBeGreaterThan(2);
        // 돌려도 칸 밖으로 나가지 않는다
        expect(p.r * 2 + 2, id).toBeLessThanOrEqual(cell);
        expect(Math.hypot(p.x, p.y), id).toBeLessThan(bossCell(r) / 2);
      }
    }
  });

  it('조각을 모으면 선체 넓이와 맞먹는다 (외곽선만큼만 늘어난다)', () => {
    const id = 'warship';
    const r = UFOS[id].bossRadius;
    const hull = count(renderBoss(id, r, 0, 2, 2));
    let sum = 0;
    const { pieces } = bossChunks(id, r);
    for (let i = 0; i < pieces.length; i++) sum += count(renderChunk(id, r, i, 0));
    expect(sum).toBeGreaterThanOrEqual(hull);
    expect(sum).toBeLessThan(hull * 1.6);
  });

  it('돌린 조각은 넓이가 비슷하고 모양이 다르다', () => {
    const id = 'scoutLarge';
    const r = UFOS[id].bossRadius;
    const a = renderChunk(id, r, 0, 0);
    const b = renderChunk(id, r, 0, CHUNK_ROTS / 4);
    expect(a.size).toBe(b.size);
    expect(Math.abs(count(a) - count(b)) / count(a)).toBeLessThan(0.2);
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(false);
  });

  it('금은 단계가 오를수록 늘어난다', () => {
    const id = 'warship';
    const r = UFOS[id].bossRadius;
    let prev = 0;
    for (let k = 0; k < CRACK_LEVELS; k++) {
      const img = renderCracks(id, r, k);
      expect(img.size).toBe(bossCell(r));
      expect(count(img)).toBeGreaterThan(prev);
      prev = count(img);
    }
  });

  it('같은 입력은 같은 조각을 낸다', () => {
    const r = UFOS.transport.bossRadius;
    expect(bossChunks('transport', r).pieces).toEqual(bossChunks('transport', r).pieces);
  });
});

describe('결과 화면 그림', () => {
  const kinds: ResultArtKind[] = ['crash', 'breakup', 'escaped', 'aborted', 'lost', 'crashSite', 'debrisField', 'landing', 'landingSite'];

  it('요청한 크기로 빈틈없이 그린다', () => {
    for (const k of kinds) {
      for (const w of [96, 150, 298, 600]) {
        const img = renderResultArt(k, w);
        expect([img.w, img.h], k).toEqual([w, RESULT_ART_H]);
        expect(img.data.length).toBe(w * RESULT_ART_H * 4);
        for (let o = 3; o < img.data.length; o += 4) if (img.data[o] !== 255) throw new Error(`${k}: 비어 있는 픽셀`);
      }
    }
  });

  it('결과마다 그림이 다르고, 같은 입력은 같은 그림이다', () => {
    const seen = new Set<string>();
    for (const k of kinds) {
      const a = Buffer.from(renderResultArt(k, 200).data).toString('base64');
      expect(Buffer.from(renderResultArt(k, 200).data).toString('base64')).toBe(a);
      seen.add(a);
    }
    expect(seen.size).toBe(kinds.length);
  });

  it('밤 화면이라 눈부시지 않다', () => {
    for (const k of kinds) {
      const img = renderResultArt(k, 298);
      let sum = 0;
      for (let o = 0; o < img.data.length; o += 4) sum += (img.data[o] * 299 + img.data[o + 1] * 587 + img.data[o + 2] * 114) / 1000;
      expect(sum / (img.w * img.h), k).toBeLessThan(70);
    }
  });

  it('작전 아이콘은 추락, 잔해, 불시착이 서로 다른 그림이다', () => {
    const a = renderOpIcon('crash');
    const b = renderOpIcon('debris');
    expect([a.w, a.h]).toEqual([b.w, b.h]);
    expect(Buffer.from(a.data).equals(Buffer.from(b.data))).toBe(false);
    const c = renderOpIcon('grounded');
    expect([c.w, c.h]).toEqual([a.w, a.h]);
    expect(Buffer.from(c.data).equals(Buffer.from(a.data))).toBe(false);
    expect(Buffer.from(c.data).equals(Buffer.from(b.data))).toBe(false);
  });
});
