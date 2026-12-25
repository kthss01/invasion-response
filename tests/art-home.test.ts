// 새 캠페인 설정·기지 메뉴·추모·패배·엔딩·저장 기록의 그림 자료 (코드로 그린 도안과 뷰 모델)
import { describe, expect, it } from 'vitest';
import { newCampaign } from '../src/meta';
import { campaignToBaseVm, campaignToDefeatView } from '../src/presentation/base/campaignAdapter';
import { campaignToEndingView } from '../src/presentation/base/ending';
import { drawDawn, drawWorldState } from '../src/presentation/base/homeArt';
import { NAV_ICONS, noticeFacility } from '../src/presentation/base/navIcons';
import type { PixelArt } from '../src/presentation/command/pixel';
import type { Pen } from '../src/presentation/shift/scenePen';
import { savePictures } from '../src/presentation/title/saveView';
import { campaignSetupView } from '../src/presentation/title/setup';
import { AREA_ICONS, MAP_CELL, drawAreaScene, drawDifficulty, drawSetupMap, hasAreaScene } from '../src/presentation/title/setupArt';

/** 칠한 넓이를 색별로 세는 펜 */
function recorder(): { pen: Pen; area: Map<string, number>; maxX: number; maxY: number } {
  const rec = { area: new Map<string, number>(), maxX: 0, maxY: 0 };
  const pen = {
    fillStyle: '' as Pen['fillStyle'],
    fillRect(x: number, y: number, w: number, h: number): void {
      const color = String(this.fillStyle);
      rec.area.set(color, (rec.area.get(color) ?? 0) + w * h);
      rec.maxX = Math.max(rec.maxX, x + w);
      rec.maxY = Math.max(rec.maxY, y + h);
    },
  };
  return Object.assign(rec, { pen });
}

function expectIcon(art: PixelArt): void {
  expect(art.rows).toHaveLength(14);
  for (const row of art.rows) {
    expect(row).toHaveLength(14);
    for (const ch of row) if (ch !== '.') expect(art.palette[ch], `팔레트에 없는 글자 ${ch}`).toBeTruthy();
  }
}

describe('기지 메뉴 아이콘', () => {
  it('지구본과 아홉 탭에 14×14 도안이 있다', () => {
    const icons = Object.values(NAV_ICONS);
    expect(icons).toHaveLength(10);
    for (const icon of icons) expectIcon(icon);
  });

  it('알림 글머리로 시설을 가린다', () => {
    expect(noticeFacility('연구 완료: 레이저 무기')).toBe('lab');
    expect(noticeFacility('개량 완료: 정밀 회수 기법')).toBe('engineering');
    expect(noticeFacility('완공: 연구동')).toBe('hub');
    expect(noticeFacility('한지우: 일병 진급 — 돌격병 병과')).toBeNull();
  });
});

describe('새 캠페인 설정 그림', () => {
  const setup = campaignSetupView();

  it('권역마다 아이콘과 장면이 있다', () => {
    for (const a of setup.areas) {
      expectIcon(AREA_ICONS[a.id]);
      expect(hasAreaScene(a.id)).toBe(true);
      const r = recorder();
      drawAreaScene(r.pen, a.id);
      expect(r.area.size).toBeGreaterThan(8);
    }
  });

  it('어려움 도안은 보통보다 적이 많다 (칠한 넓이로 본다)', () => {
    const paint = (d: 'normal' | 'hard'): number => {
      const r = recorder();
      drawDifficulty(r.pen, d);
      return [...r.area.values()].reduce((a, b) => a + b, 0);
    };
    expect(paint('hard')).toBeGreaterThan(paint('normal'));
  });

  it('작은 지도: 고른 권역마다 금색 테가 충분히 그려진다', () => {
    for (const a of setup.areas) {
      const r = recorder();
      drawSetupMap(r.pen, setup, a.id, a.hqRegionId);
      // 브라우저 검사(e2e-command)는 금색 화소 200개 이상을 본다
      expect((r.area.get('#ffd166') ?? 0) / (MAP_CELL * MAP_CELL) > 50, a.id).toBe(true);
      expect(r.area.get('#ffd166') ?? 0).toBeGreaterThan(200);
    }
  });
});

describe('지역 상태 지도와 새벽 하늘', () => {
  const regions = savePictures(newCampaign(5)).regions ?? [];

  it('떠난 지역만 붉은 테와 빗금으로 그린다', () => {
    const calm = recorder();
    drawWorldState(calm.pen, regions, 2);
    expect(calm.area.has('#b0444c')).toBe(false);
    const lost = recorder();
    drawWorldState(lost.pen, regions.map((r, i) => ({ ...r, left: i < 3 })), 2);
    expect(lost.area.get('#b0444c') ?? 0).toBeGreaterThan(0);
    expect(lost.area.get('#ffd166') ?? 0).toBeLessThan(calm.area.get('#ffd166') ?? 0);
  });

  it('공포가 높은 지역은 다른 색으로 칠한다', () => {
    const r = recorder();
    drawWorldState(r.pen, regions.map((x) => ({ ...x, panic: 5 })), 2);
    expect(r.area.has('#235444')).toBe(false);
    expect(r.area.get('#75481f') ?? 0).toBeGreaterThan(0);
  });

  it('절반 크기(step 2)는 120×58 안에 그린다', () => {
    const r = recorder();
    drawWorldState(r.pen, regions, 1, 2);
    expect(r.maxX).toBeLessThanOrEqual(121);
    expect(r.maxY).toBeLessThanOrEqual(59);
  });

  it('새벽 하늘: 밤하늘부터 해까지 여러 색 띠를 칠한다', () => {
    const r = recorder();
    drawDawn(r.pen);
    expect(r.area.get('#0b1228') ?? 0).toBeGreaterThan(0);
    expect(r.area.get('#fff3c8') ?? 0).toBeGreaterThan(0);
  });
});

describe('그림에 쓰는 뷰 모델 자료', () => {
  it('저장 기록: 계급이 가장 높은 대원과 지역 15곳', () => {
    const c = newCampaign(9);
    c.roster[3].rank = 5;
    c.strategy.regions[2].left = true;
    const p = savePictures(c);
    expect(p.leader?.id).toBe(c.roster[3].id);
    expect(p.leader?.label).toContain(c.roster[3].name);
    expect(p.regions).toHaveLength(15);
    expect(p.regions?.filter((r) => r.left)).toHaveLength(1);
  });

  it('추모·패배·엔딩의 전사자에 초상 시드(id)가 실린다', () => {
    const c = newCampaign(11);
    const dead = c.roster.splice(0, 1)[0];
    c.memorial.push({ id: dead.id, name: dead.name, classId: dead.classId, rank: 4, officer: true, kills: 7, missions: 3, missionId: 'm1', missionTitle: '작전 「잿빛 새벽」', missionNumber: 4 });
    expect(campaignToBaseVm(c).memorial[0].id).toBe(dead.id);
    const defeat = campaignToDefeatView(c);
    expect(defeat.fallen[0].id).toBe(dead.id);
    expect(defeat.regions.every((r) => r.mapX !== undefined && r.mapY !== undefined)).toBe(true);
    const ending = campaignToEndingView(c);
    expect(ending.fallen[0].id).toBe(dead.id);
    expect(ending.survivors.every((s) => s.record !== undefined)).toBe(true);
  });
});
