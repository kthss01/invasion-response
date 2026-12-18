// 지휘소(지구 상황판) 화면의 순수 함수 검사: 시계(7.7 clock), 감시 진행(결정적 사건 정지), 목업 → 뷰 모델 흐름, 지도 격자, 픽셀 아이콘.
import { describe, expect, it } from 'vitest';
import { GRID_COLS, GRID_ROWS, landGrid, landOf, lonLatToGrid, lonLatToMap, regionGrid, cellOf } from '../src/presentation/command/geo';
import { EMBLEM, ICONS } from '../src/presentation/command/icons';
import {
  MOCK_START_HOUR,
  advanceScan,
  buildVm,
  createMockCommand,
  createMockTimeline,
  mockAct,
  mockAdvance,
  mockLaunchSatellite,
} from '../src/presentation/command/mock';
import {
  HOURS_PER_MONTH,
  airContactOf,
  canLaunchSatellite,
  formatRemaining,
  makeClock,
  monthProgress,
  panicPreviewText,
  satelliteBlockReason,
  structureKey,
  timeOfDay,
  type AlertView,
} from '../src/presentation/command/model';
import { outlineMask } from '../src/presentation/command/pixel';

describe('지휘소 시계 (7.7 clock)', () => {
  it('누적 시간을 개월·일·시각으로 바꾼다 (1개월 = 30일)', () => {
    expect(makeClock(0)).toMatchObject({ month: 1, dayOfMonth: 1, label: '1개월 차 1일 00:00', hoursToReport: HOURS_PER_MONTH });
    expect(makeClock(24 * 2 + 8.5)).toMatchObject({ month: 1, dayOfMonth: 3, label: '1개월 차 3일 08:30' });
    expect(makeClock(HOURS_PER_MONTH)).toMatchObject({ month: 2, dayOfMonth: 1, hoursToReport: HOURS_PER_MONTH });
    expect(timeOfDay(13.25)).toBe('13:15');
    expect(monthProgress(makeClock(HOURS_PER_MONTH / 2))).toBeCloseTo(0.5);
    expect(monthProgress(makeClock(HOURS_PER_MONTH))).toBe(0);
  });

  it('남은 시간 표시', () => {
    expect(formatRemaining(0)).toBe('시한 초과');
    expect(formatRemaining(0.4)).toBe('1시간 안');
    expect(formatRemaining(7)).toBe('7시간');
    expect(formatRemaining(24)).toBe('1일');
    expect(formatRemaining(53.2)).toBe('2일 6시간');
  });
});

describe('감시 진행', () => {
  const timeline = createMockTimeline();

  it('구간 안의 첫 사건 시각에서 멈추고, 처리한 사건은 건너뛴다', () => {
    const fired = new Set<string>();
    const first = advanceScan(MOCK_START_HOUR, 1000, timeline, fired);
    expect(first.event?.id).toBe('ev-sat-na-east');
    expect(first.hour).toBe(first.event!.at);
    fired.add(first.event!.id);
    const second = advanceScan(first.hour, 1000, timeline, fired);
    expect(second.event?.kind).toBe('ufoDetected');
  });

  it('사건이 없으면 요청한 만큼 진행한다', () => {
    const r = advanceScan(MOCK_START_HOUR, 2, timeline, new Set());
    expect(r).toEqual({ hour: MOCK_START_HOUR + 2, event: null });
  });

  it('작은 단계로 나눠 진행해도 같은 사건 순서와 시각을 만난다 (결정성)', () => {
    const run = (step: number): string[] => {
      const s = createMockCommand();
      const seen: string[] = [];
      for (let i = 0; i < 100000 && s.hour < HOURS_PER_MONTH; i++) {
        const a = mockAdvance(s, step);
        if (a) {
          seen.push(`${a.id}@${s.hour}`);
          mockAct(s, a.id, a.actions[0].id);
        }
      }
      return seen;
    };
    const coarse = run(50);
    expect(coarse.length).toBeGreaterThanOrEqual(8);
    expect(run(0.37)).toEqual(coarse);
  });

  it('사건 카드가 남아 있으면 시간이 흐르지 않고, 카드가 뜨면 running 이 꺼진다', () => {
    const s = createMockCommand();
    s.running = true;
    const a = mockAdvance(s, 1000)!;
    expect(s.running).toBe(false);
    const hour = s.hour;
    expect(mockAdvance(s, 10)).toBeNull();
    expect(s.hour).toBe(hour);
    mockAct(s, a.id, 'dismiss');
    expect(buildVm(s).alerts).toHaveLength(0);
  });
});

describe('목업 → 7.7 뷰 모델', () => {
  it('지역 15·권역 5, 좌표는 0~1, 권역 위성 수와 보너스가 맞다', () => {
    const vm = buildVm(createMockCommand());
    expect(vm.regions).toHaveLength(15);
    expect(vm.areas).toHaveLength(5);
    for (const r of vm.regions) {
      expect(r.mapX).toBeGreaterThan(0);
      expect(r.mapX).toBeLessThan(1);
      expect(r.mapY).toBeGreaterThan(0);
      expect(r.mapY).toBeLessThan(1);
    }
    const apac = vm.areas.find((a) => a.id === 'area_apac')!;
    expect(apac.startArea).toBe(true);
    expect(apac.bonusActive).toBe(true);
    expect(vm.areas.find((a) => a.id === 'area_eu')).toMatchObject({ covered: 1, total: 3, bonusActive: false });
    expect(vm.satellites).toEqual({ active: 2, launching: 1, capacity: 4, inStock: 1 });
    expect(vm.clock.label).toBe('1개월 차 3일 08:00');
  });

  it('시각만 다른 뷰 모델은 구조 열쇠가 같고, 핀이 생기면 달라진다', () => {
    const s = createMockCommand();
    const k0 = structureKey(buildVm(s));
    mockAdvance(s, 1);
    expect(structureKey(buildVm(s))).toBe(k0);
    mockAdvance(s, 1000);
    expect(structureKey(buildVm(s))).not.toBe(k0);
  });

  it('위성 가동 → 공포 −2, 비행체 요격 → 추락지 핀, 납치 3곳 → 같은 묶음 핀 3개', () => {
    const s = createMockCommand();
    const naEast = () => buildVm(s).regions.find((r) => r.id === 'na-east')!;
    const before = naEast().panic;
    const sat = mockAdvance(s, 1000)!;
    expect(sat.type).toBe('satelliteOnline');
    expect(naEast().satellite).toBe('active');
    expect(naEast().panic).toBe(Math.max(0, before - 2));
    mockAct(s, sat.id, 'dismiss');

    const ufo = mockAdvance(s, 1000)!;
    expect(ufo.type).toBe('ufoDetected');
    expect(ufo.actions[0].id).toBe('openIntercept');
    expect(buildVm(s).contacts).toHaveLength(1);
    expect(buildVm(s).contacts[0]).toMatchObject({ id: ufo.targetId, interceptable: true });
    // 요격 출격 → 공중전 계약 AirLaunch.contact
    expect(airContactOf(buildVm(s), ufo.targetId)).toEqual({ id: 'ufo-1', ufoClass: 'scoutSmall', bossHpFrac: 1 });
    expect(airContactOf(buildVm(s), 'nope')).toBeNull();
    mockAct(s, ufo.id, 'openIntercept');
    expect(buildVm(s).contacts).toHaveLength(0);
    expect(s.intercepts).toEqual(['ufo-1']);
    expect(s.opened).toEqual(['hangar']);
    expect(buildVm(s).missions.some((p) => p.id === 'pin-crash-ufo-1' && p.origin === 'crash')).toBe(true);

    let a: AlertView | null = null;
    while (!a || a.type !== 'abduction') {
      a = mockAdvance(s, 1000);
      if (a && a.type !== 'abduction') mockAct(s, a.id, 'dismiss');
    }
    const vm = buildVm(s);
    const group = vm.missions.filter((p) => p.groupId === a.targetId);
    expect(group).toHaveLength(3);
    expect(a.actions[0].id).toBe('openAbduction');
    // 방치 시 공포 미리보기: 그 지역 +2, 같은 권역 나머지 +1
    const euEast = group.find((p) => p.regionId === 'eu-east')!;
    expect(euEast.panicIfIgnored).toEqual({ 'eu-east': 2, 'eu-west': 1, 'eu-north': 1 });
    expect(panicPreviewText(vm, euEast.panicIfIgnored)).toBe('동유럽 +2, 서유럽 +1, 북유럽 +1');
  });

  it('위성 발사: 재고 소모, 2일 뒤 가동 예정, 재고가 없으면 막힌다', () => {
    const s = createMockCommand();
    let vm = buildVm(s);
    const mideast = vm.regions.find((r) => r.id === 'mideast')!;
    expect(canLaunchSatellite(vm, mideast)).toBe(true);
    expect(mockLaunchSatellite(s, 'mideast')).toBe(true);
    vm = buildVm(s);
    expect(vm.regions.find((r) => r.id === 'mideast')!.satellite).toBe('launching');
    expect(vm.satellites.inStock).toBe(0);
    expect(vm.scheduled.find((q) => q.kind === 'satellite' && q.label.includes('중동'))?.hoursLeft).toBe(48);
    const afSouth = vm.regions.find((r) => r.id === 'af-south')!;
    expect(satelliteBlockReason(vm, afSouth)).toContain('재고 없음');
    expect(mockLaunchSatellite(s, 'af-south')).toBe(false);
  });

  it('납치를 방치하면 공포가 오르고, 공포 5 + 방치 지역은 월말 보고에서 이탈한다', () => {
    const s = createMockCommand();
    let report: AlertView | null = null;
    for (let i = 0; i < 50 && !report; i++) {
      const a = mockAdvance(s, 2000);
      if (!a) continue;
      if (a.type === 'monthlyReport') report = a;
      else mockAct(s, a.id, 'dismiss');
    }
    expect(report?.type).toBe('monthlyReport');
    expect(s.hour).toBe(HOURS_PER_MONTH);
    const vm = buildVm(s);
    // 동유럽: 공포 3 + 납치 방치 2 → 5, 방치 표시 → 이탈
    expect(vm.regions.find((r) => r.id === 'eu-east')!.left).toBe(true);
    expect(vm.regionsLeft).toBe(1);
    expect(vm.report?.rows.find((r) => r.regionId === 'eu-east')?.left).toBe(true);
    expect(['D', 'F']).toContain(vm.report?.grade);
    // 다음 달 보고가 대기열에 들어간다
    expect(vm.scheduled.some((q) => q.id === 'ev-report-2')).toBe(true);
    // 보고를 확인하면 상세가 닫힌다
    mockAct(s, report!.id, 'dismiss');
    expect(buildVm(s).report).toBeNull();
  });
});

describe('상황판 지도 격자', () => {
  const land = landGrid();
  const regions = buildVm(createMockCommand()).regions;

  it('바다와 땅이 모두 있고 격자 크기가 맞다', () => {
    expect(land).toHaveLength(GRID_COLS * GRID_ROWS);
    const n = land.filter(Boolean).length;
    expect(n).toBeGreaterThan(land.length * 0.18);
    expect(n).toBeLessThan(land.length * 0.5);
  });

  it('lonLatToMap 은 lonLatToGrid 와 같은 투영이다', () => {
    const g = lonLatToGrid(116, 42);
    const m = lonLatToMap(116, 42);
    expect(m.mapX * GRID_COLS).toBeCloseTo(g.x);
    expect(m.mapY * GRID_ROWS).toBeCloseTo(g.y);
  });

  it('지역 표지 위치는 땅 위에 있고, 그 칸은 그 지역으로 칠해진다', () => {
    const cells = regionGrid(regions);
    for (const [i, r] of regions.entries()) {
      expect(landOf(r.mapX, r.mapY), r.id).not.toBeNull();
      const idx = cellOf(r.mapX, r.mapY);
      expect(land[idx], r.id).toBe(landOf(r.mapX, r.mapY));
      expect(cells[idx], r.id).toBe(i);
    }
  });

  it('모든 땅 칸이 어떤 지역에 배정된다', () => {
    const cells = regionGrid(regions);
    land.forEach((l, i) => {
      if (l) expect(cells[i]).toBeGreaterThanOrEqual(0);
    });
  });
});

describe('픽셀 아이콘과 표장', () => {
  it('줄 길이가 같고 모든 글자가 팔레트에 있다', () => {
    for (const [name, art] of Object.entries({ ...ICONS, EMBLEM })) {
      const w = art.rows[0].length;
      for (const row of art.rows) {
        expect(row.length, name).toBe(w);
        for (const ch of row) if (ch !== '.') expect(art.palette[ch], `${name}:${ch}`).toBeDefined();
      }
    }
  });

  it('외곽선은 채워진 칸 둘레의 빈칸에만 생긴다', () => {
    const m = outlineMask(['.a.', '...']);
    // 1칸 여백 포함 5×4
    expect(m).toHaveLength(4);
    expect(m[0]).toEqual([false, true, true, true, false]);
    expect(m[1][2]).toBe(false); // 채워진 칸 자리
    expect(m[3]).toEqual([false, false, false, false, false]);
  });
});
