// 캠페인 엔딩 화면 뷰 모델 (작업 04, 챕터 7 승리)
import { describe, expect, it } from 'vitest';
import { newCampaign } from '../src/meta';
import { campaignToEndingView, endingBriefing } from '../src/presentation/base/ending';

describe('캠페인 엔딩 뷰', () => {
  const finished = () => {
    const c = newCampaign(77);
    c.storyProgress = 7;
    c.day = 140;
    c.missionsFlown = 23;
    c.ufosShotDown = 9;
    c.roster[0].kills = 40;
    c.roster[0].missions = 12;
    c.roster[1].kills = 3;
    c.roster[1].status = 'wounded';
    const dead = c.roster.splice(2, 1)[0];
    c.memorial.push({ id: dead.id, name: dead.name, classId: dead.classId, rank: dead.rank, officer: false, kills: 55, missions: 9, missionId: 'm9', missionTitle: '작전 「근원」', missionNumber: 20 });
    return c;
  };

  it('살아남은 대원(처치 순)·추모·기록·최다 처치를 옮기고 캠페인은 그대로', () => {
    const c = finished();
    const before = JSON.stringify(c);
    const v = campaignToEndingView(c);
    expect(JSON.stringify(c)).toBe(before);
    expect(v.survivors).toHaveLength(c.roster.length);
    expect(v.survivors[0].kills).toBe(40);
    expect(v.survivors.find((s) => s.kills === 3)?.wounded).toBe(true);
    expect(v.fallen).toEqual([expect.objectContaining({ kills: 55, lostIn: '작전 「근원」', missionNumber: 20 })]);
    expect(v.ace).toEqual({ name: c.memorial[0].name, kills: 55 });
    expect(v.storyTotal).toBe(7);
    expect(v.day).toBe(140);
    expect(v.missionsFlown).toBe(23);
    expect(v.ufosShotDown).toBe(9);
    expect(v.alienKills).toBe(c.roster.reduce((n, s) => n + s.kills, 0) + 55);
  });

  it('본부 전문은 날짜와 전사자 수를 담는 고유 문구', () => {
    const lines = endingBriefing({ day: 140, fallen: [{} as never, {} as never] });
    expect(lines.join('\n')).toContain('140일차');
    expect(lines.join('\n')).toContain('2명');
    expect(endingBriefing({ day: 1, fallen: [] }).join('\n')).toContain('잃지 않았다');
  });
});
