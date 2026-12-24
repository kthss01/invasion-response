// 요격기 파일럿 (결정 47·48): 시작 파일럿, 배치, 출격 조건, 귀환 후 성장, 휴식·부상, 저장 형식 11, 추락지 1회 생성
import { describe, expect, it } from 'vitest';
import { PILOT_RANK_XP, PILOT_REST_DAYS, PILOT_WOUND_DAYS, STARTING_SKILL_POINTS } from '../src/content/pilots';
import {
  airLaunchFor,
  applyAirReport,
  assignPilot,
  launchBlocker,
  newCampaign,
  parseSave,
  passDays,
  readyInterceptors,
  serializeSave,
  skillToRaise,
  startingPilots,
} from '../src/meta';
import type { CampaignState } from '../src/meta';
import type { AirReport } from '../src/squad/contract';
import { err, ok } from './meta-helpers';

function withContact(c: CampaignState): CampaignState {
  const out = structuredClone(c);
  out.contacts.push({ id: 'ufo_t', ufoClass: 'scoutSmall', bossHpFrac: 1, detectedDay: out.day, endsDay: out.day + 3, engaged: false, regionId: 'eu-west', detected: true, purpose: 'scout' });
  return out;
}

function report(c: CampaignState, over: Partial<AirReport> = {}): AirReport {
  const icpt = c.interceptors[0];
  const pilot = c.pilots.find((p) => p.interceptorId === icpt.id)!;
  const outcome = over.outcome ?? 'shotDown';
  return {
    contactId: 'ufo_t',
    interceptorId: icpt.id,
    outcome,
    hullAfter: icpt.hullMax,
    bossHpFracAfter: 0,
    escortKills: 12,
    damageTaken: 0,
    disruptorKill: false,
    crashSite: outcome === 'shotDown' ? { ufoClass: 'scoutSmall', missionKind: 'recover', expiresInHours: 48, salvageFrac: 0.5 } : null,
    timeSec: 50,
    pilotId: pilot.id,
    crew: [{ interceptorId: icpt.id, pilotId: pilot.id, survived: outcome !== 'lost', hullAfter: outcome === 'lost' ? 0 : icpt.hullMax, escortKills: 12, damageTaken: 0 }],
    ...over,
  };
}

describe('시작 파일럿', () => {
  it('새 캠페인은 파일럿 2명, 요격기에 한 명씩 배치, 숙련 합 3 (한 항목 최대 2), 시드가 같으면 같다', () => {
    const c = newCampaign(31);
    expect(c.pilots).toHaveLength(2);
    expect(c.pilots).toEqual(newCampaign(31).pilots);
    expect(c.pilots.map((p) => p.interceptorId)).toEqual(c.interceptors.map((i) => i.id));
    for (const p of c.pilots) {
      const { aim, maneuver, composure } = p.skills;
      expect(aim + maneuver + composure).toBe(STARTING_SKILL_POINTS);
      expect(Math.max(aim, maneuver, composure)).toBeLessThanOrEqual(2);
      expect(p).toMatchObject({ rank: 0, xp: 0, sorties: 0, kills: 0, status: 'ready', restDays: 0 });
      expect(p.name.length).toBeGreaterThanOrEqual(2);
    }
    expect(new Set(c.pilots.map((p) => p.callsign)).size).toBe(2);
  });

  it('요격기 기체 호출명과 파일럿 호출부호는 따로다', () => {
    const c = newCampaign(4);
    for (const p of c.pilots) expect(c.interceptors.some((i) => i.name.startsWith(p.callsign))).toBe(false);
  });
});

describe('배치와 출격 조건', () => {
  it('출격 입력에 배치된 파일럿이 실린다', () => {
    const c = withContact(newCampaign(5));
    const r = ok(airLaunchFor(c, 'ufo_t', c.interceptors[0].id));
    expect(r.launch.pilot).toEqual(c.pilots[0]);
  });

  it('파일럿이 없거나 쉬는 중이면 출격할 수 없다', () => {
    const c = withContact(newCampaign(5));
    const off = ok(assignPilot(c, c.pilots[0].id, null)).campaign;
    expect(err(airLaunchFor(off, 'ufo_t', off.interceptors[0].id))).toBe('pilot_unavailable');
    expect(launchBlocker(off, off.interceptors[0])).toBe('조종사 없음');
    expect(readyInterceptors(off).map((i) => i.id)).toEqual([off.interceptors[1].id]);
    const resting = structuredClone(c);
    resting.pilots[0].status = 'resting';
    resting.pilots[0].restDays = 1;
    expect(err(airLaunchFor(resting, 'ufo_t', resting.interceptors[0].id))).toBe('pilot_unavailable');
    expect(launchBlocker(resting, resting.interceptors[0])).toContain('휴식');
  });

  it('이미 다른 파일럿이 있는 기체로 옮기면 두 사람이 자리를 바꾼다', () => {
    const c = newCampaign(6);
    const [a, b] = c.pilots;
    const r = ok(assignPilot(c, a.id, b.interceptorId)).campaign;
    expect(r.pilots[0].interceptorId).toBe(b.interceptorId);
    expect(r.pilots[1].interceptorId).toBe(a.interceptorId);
    expect(err(assignPilot(c, 'nobody', null))).toBe('unknown_pilot');
    expect(err(assignPilot(c, a.id, 'nothing'))).toBe('unknown_interceptor');
  });
});

describe('귀환 후 성장 (런 안에서는 자라지 않는다)', () => {
  it('격추 귀환: 출격·처치·격추 기록, 경험 = 출격 1 + 처치 12/5 → 2 + 격추 3, 계급이 오르면 가장 낮은 숙련 +1, 휴식 1일', () => {
    const c = withContact(newCampaign(7));
    const before = c.pilots[0];
    const r = ok(applyAirReport(c, report(c)));
    const p = r.campaign.pilots[0];
    expect(p).toMatchObject({ sorties: 1, kills: 1, escortKills: 12, xp: 6, status: 'resting', restDays: PILOT_REST_DAYS });
    expect(p.rank).toBe(1); // 4 이상 → 1계급
    const k = skillToRaise(before.skills)!;
    expect(p.skills[k]).toBe(before.skills[k] + 1);
    expect(r.debrief.pilots).toEqual([{ pilotId: p.id, name: p.name, callsign: p.callsign, xpGained: 6, rankBefore: 0, rankAfter: 1, raised: [k], wounded: false, perkReady: true }]);
    // 하루 쉬면 다시 대기 (기체 재무장 1일과 같다)
    const next = ok(passDays(r.campaign, 1)).campaign;
    expect(next.pilots[0].status).toBe('ready');
  });

  it('숙련이 같으면 조준 > 기동 > 침착 순으로 올린다', () => {
    expect(skillToRaise({ aim: 1, maneuver: 1, composure: 1 })).toBe('aim');
    expect(skillToRaise({ aim: 2, maneuver: 1, composure: 1 })).toBe('maneuver');
    expect(skillToRaise({ aim: 10, maneuver: 10, composure: 10 })).toBeNull();
  });

  it('여러 계급을 한 번에 넘으면 그만큼 숙련이 오른다', () => {
    const c = withContact(newCampaign(8));
    c.pilots[0].xp = PILOT_RANK_XP[2] - 1;
    const r = ok(applyAirReport(c, report(c)));
    expect(r.campaign.pilots[0].rank).toBe(2);
    expect(r.debrief.pilots[0].raised).toHaveLength(2);
  });

  it('기체 손실: 파일럿은 탈출해 부상 6일, 경험 없음, 배치 해제. 회복하면 다른 기체에 배치해 출격', () => {
    const c = withContact(newCampaign(9));
    const pid = c.pilots[0].id;
    const r = ok(applyAirReport(c, report(c, { outcome: 'lost', hullAfter: 0, bossHpFracAfter: 0.6 })));
    const p = r.campaign.pilots.find((x) => x.id === pid)!;
    expect(p).toMatchObject({ status: 'wounded', restDays: PILOT_WOUND_DAYS, interceptorId: null, xp: 0, sorties: 1 });
    expect(r.debrief.pilots[0].wounded).toBe(true);
    const healed = ok(passDays(r.campaign, PILOT_WOUND_DAYS)).campaign;
    expect(healed.pilots.find((x) => x.id === pid)!.status).toBe('ready');
  });

  it('철수는 출격 경험만 (1)', () => {
    const c = withContact(newCampaign(10));
    const r = ok(applyAirReport(c, report(c, { outcome: 'aborted', escortKills: 3, bossHpFracAfter: 0.8, crew: [{ interceptorId: c.interceptors[0].id, pilotId: c.pilots[0].id, survived: true, hullAfter: 90, escortKills: 3, damageTaken: 10 }] })));
    expect(r.campaign.pilots[0].xp).toBe(1);
  });
});

describe('추락지 미션 1회 생성', () => {
  it('같은 격추 보고를 두 번 반영해도 추락지 미션은 하나다 (두 번째는 접촉이 없어 거절)', () => {
    const c = withContact(newCampaign(11));
    const rep = report(c);
    const r1 = ok(applyAirReport(c, rep));
    expect(r1.campaign.missions.filter((m) => m.origin === 'crash')).toHaveLength(1);
    expect(err(applyAirReport(r1.campaign, rep))).toBe('unknown_contact');
    // 저장·불러오기 뒤에도 하나
    const loaded = parseSave(serializeSave(r1.campaign, '2026-12-23T00:00:00.000Z'));
    expect(loaded.status === 'success' && loaded.campaign.missions.filter((m) => m.origin === 'crash')).toHaveLength(1);
  });
});

describe('저장 형식 13 (파일럿)', () => {
  it('파일럿 왕복, 형식 12 저장은 시드로 시작 파일럿을 만들어 남은 요격기에 배치하고 요격기 기록은 그대로 둔다', () => {
    const c = withContact(newCampaign(12));
    const r = ok(applyAirReport(c, report(c)));
    const saved = parseSave(serializeSave(r.campaign, '2026-12-23T00:00:00.000Z'));
    expect(saved.status === 'success' && saved.campaign).toEqual(r.campaign);

    const old = JSON.parse(serializeSave(r.campaign, '2026-12-23T00:00:00.000Z')) as { schemaVersion: number; campaign: Record<string, unknown> };
    old.schemaVersion = 12;
    delete old.campaign.pilots;
    const m = parseSave(JSON.stringify(old));
    expect(m.status).toBe('success');
    if (m.status !== 'success') return;
    expect(m.migratedFrom).toBe(12);
    expect(m.campaign.interceptors).toEqual(r.campaign.interceptors);
    expect(m.campaign.pilots).toEqual(startingPilots(12, r.campaign.interceptors));
  });

  it('없는 기체에 배치된 파일럿은 불러올 때 배치를 푼다', () => {
    const c = newCampaign(13);
    c.pilots[1].interceptorId = 'icpt_gone';
    const m = parseSave(serializeSave(c, '2026-12-23T00:00:00.000Z'));
    expect(m.status === 'success' && m.campaign.pilots[1].interceptorId).toBeNull();
    expect(m.status === 'success' && m.repaired.some((x) => x.includes('배치 해제'))).toBe(true);
  });
});

describe('파일럿 표시 문구', () => {
  it('요격기 선택 줄에 배치 파일럿과 출격 불가 이유가 나온다', async () => {
    const { interceptorLine } = await import('../src/app/interceptPicker');
    const { pilotDebriefText } = await import('../src/presentation/air/pilotText');
    const c = newCampaign(14);
    const i = c.interceptors[0];
    const ok1 = interceptorLine(i, { pilot: c.pilots[0], blocker: null });
    expect(ok1.ready).toBe(true);
    expect(ok1.detail).toContain(c.pilots[0].callsign);
    const no = interceptorLine(i, { pilot: null, blocker: '조종사 없음' });
    expect(no.ready).toBe(false);
    expect(no.detail).toContain('조종사 없음');
    expect(pilotDebriefText({ pilotId: 'p', name: '한서윤', callsign: '서리', xpGained: 6, rankBefore: 0, rankAfter: 1, raised: ['aim'], wounded: false, perkReady: false })).toBe('서리 한서윤 — 경험 +6, 진급 부조종 (조준 +1)');
  });
});
