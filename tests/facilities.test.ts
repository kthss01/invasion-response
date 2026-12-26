// 기지 건설 규칙 (04 1.2~1.4절): 시작 상태, 굴착 순서, 건설 조건, 인접 보너스, 전력, 대기열 진행, 취소·철거, 결정성.
import { describe, expect, it } from 'vitest';
import { EXCAVATION, FACILITIES, SHAFT_COL, type FacilityId } from '../src/content/facilities';
import {
  advanceDays,
  build,
  buildOptions,
  cancelJob,
  cellAt,
  checkDismantle,
  dismantle,
  excavate,
  facilityEffects,
  newBaseLayout,
  parseBaseLayout,
  quoteBuild,
  researchStaffing,
  staffNeed,
  thermalCells,
  type BaseLayout,
  type BaseResult,
  type BuildContext,
} from '../src/meta/facilities';

const RICH: BuildContext = {
  funds: 100000,
  items: { alloy: 999, rare: 999, 'craft:ufo-nav': 9, 'craft:ufo-power': 9, 'artifact:nest-device': 1 },
  scientists: 99,
  engineers: 99,
  unlocks: FACILITIES.filter((f) => f.unlock).map((f) => f.unlock!),
  hasSergeant: true,
};

function okLayout(r: BaseResult): BaseLayout {
  if (!r.ok) throw new Error(`실패: ${JSON.stringify(r.shortages)}`);
  return r.layout;
}

/** 칸을 굴착하고 완료까지 진행 */
function dig(l: BaseLayout, floor: number, col: number): BaseLayout {
  return advanceDays(okLayout(excavate(l, RICH, floor, col)), EXCAVATION.days).layout;
}

/** 칸에 시설을 짓고 완료까지 진행 (굴착 안 됐으면 먼저 굴착) */
function put(l: BaseLayout, floor: number, col: number, id: FacilityId): BaseLayout {
  let cur = l;
  if (!cellAt(cur, floor, col)!.excavated) cur = dig(cur, floor, col);
  const r = build(cur, RICH, floor, col, id);
  return advanceDays(okLayout(r), 30).layout;
}

/** 실험용 기지: 1층 0~2열을 비우고, 실험과 닿지 않는 4층 5·6열에 결정 발전실 2개(전력 64)를 둔다 */
const TEST_POWER = 64;
function bare(seed = 1): BaseLayout {
  const l = newBaseLayout(seed);
  for (const c of l.cells) if (c.facility && c.facility !== 'lift') delete c.facility;
  for (const col of [5, 6]) Object.assign(cellAt(l, 4, col)!, { excavated: true, facility: 'power-crystal' });
  return l;
}

describe('새 기지', () => {
  it('7열 × 4층, 1층 승강 통로·관제소 1·발전실 2 (서로 인접)', () => {
    const l = newBaseLayout(42);
    expect(l.cells).toHaveLength(28);
    expect(cellAt(l, 1, SHAFT_COL)!.facility).toBe('lift');
    const b1 = l.cells.filter((c) => c.floor === 1 && c.facility).map((c) => [c.col, c.facility]);
    expect(b1).toEqual([
      [0, 'power'],
      [1, 'power'],
      [2, 'uplink'],
      [3, 'lift'],
    ]);
    const e = facilityEffects(l);
    // 발전실 2개가 맞닿아 각각 6 + 2 = 8
    expect(e.powerSupply).toBe(16);
    expect(e.powerUsed).toBe(7); // 승강 2 + 관제소 5
    expect(e.satelliteCapacity).toBe(2);
    expect(e.upkeep).toBe(10 + 15 + 11 + 11);
    expect(e.deepestDiggable).toBe(2);
  });

  it('지열 분출 칸은 2~4층, 승강 통로 열 밖에 2~3개이고 시드가 같으면 같다', () => {
    for (let seed = 0; seed < 200; seed++) {
      const t = thermalCells(seed);
      expect(t.length).toBeGreaterThanOrEqual(2);
      expect(t.length).toBeLessThanOrEqual(3);
      for (const p of t) {
        expect(p.floor).toBeGreaterThanOrEqual(2);
        expect(p.col).not.toBe(SHAFT_COL);
      }
      expect(new Set(t.map((p) => `${p.floor}:${p.col}`)).size).toBe(t.length);
      expect(thermalCells(seed)).toEqual(t);
    }
    expect(newBaseLayout(7)).toEqual(newBaseLayout(7));
  });
});

describe('굴착 순서', () => {
  it('승강 통로 옆부터 가로로 이어서만 굴착한다', () => {
    const l = newBaseLayout(1);
    // 1층 6열은 5열이 굴착되지 않아 이어지지 않는다
    const far = excavate(l, RICH, 1, 6);
    expect(far.ok).toBe(false);
    if (!far.ok) expect(far.shortages).toContainEqual({ kind: 'notConnected' });
    // 4열(승강 통로 옆)은 된다. 5열은 4열 굴착이 대기 중이므로 주문할 수 있다
    const a = okLayout(excavate(l, RICH, 1, 4));
    const b = okLayout(excavate(a, RICH, 1, 5));
    expect(b.jobs.map((j) => [j.col, j.active])).toEqual([
      [4, true],
      [5, false],
    ]);
    // 4열이 끝나면 5열이 시작된다
    const r = advanceDays(b, EXCAVATION.days);
    expect(cellAt(r.layout, 1, 4)!.excavated).toBe(true);
    expect(r.events).toContainEqual({ kind: 'started', jobId: 2, floor: 1, col: 5, day: EXCAVATION.days });
    expect(r.layout.jobs[0].daysLeft).toBe(EXCAVATION.days);
  });

  it('아래층은 위층 승강 통로가 완공돼야 굴착할 수 있다 (위층부터)', () => {
    const l = newBaseLayout(1);
    const b3 = excavate(l, RICH, 3, SHAFT_COL);
    expect(b3.ok).toBe(false);
    if (!b3.ok) expect(b3.shortages).toContainEqual({ kind: 'liftAbove', floor: 2 });
    // 2층 통로 칸 굴착 → 2층 승강 통로 → 3층 굴착 가능
    let cur = dig(l, 2, SHAFT_COL);
    expect(excavate(cur, RICH, 3, SHAFT_COL).ok).toBe(false);
    cur = put(cur, 2, SHAFT_COL, 'lift');
    expect(facilityEffects(cur).deepestDiggable).toBe(3);
    expect(excavate(cur, RICH, 3, SHAFT_COL).ok).toBe(true);
  });

  it('비용은 깊이에 따라 10/20/40/80, 자금이 모자라면 거부', () => {
    let l = newBaseLayout(1);
    const r1 = excavate(l, RICH, 1, 4);
    expect(r1.ok && r1.funds).toBe(10);
    l = put(dig(l, 2, SHAFT_COL), 2, SHAFT_COL, 'lift');
    l = put(dig(l, 3, SHAFT_COL), 3, SHAFT_COL, 'lift');
    const r4 = excavate(l, RICH, 4, SHAFT_COL);
    expect(r4.ok && r4.funds).toBe(80);
    const poor = excavate(l, { ...RICH, funds: 79 }, 4, SHAFT_COL);
    expect(poor.ok).toBe(false);
    if (!poor.ok) expect(poor.shortages).toContainEqual({ kind: 'funds', need: 80, have: 79 });
  });

  it('동시 굴착은 3칸까지, 넘으면 대기열에서 순서대로 시작', () => {
    let l = put(dig(newBaseLayout(1), 2, SHAFT_COL), 2, SHAFT_COL, 'lift');
    // 1층 4열, 2층 2열·4열, 3층 통로 = 4건
    for (const [f, c] of [
      [1, 4],
      [2, 2],
      [2, 4],
      [3, SHAFT_COL],
    ]) {
      l = okLayout(excavate(l, RICH, f, c));
    }
    expect(l.jobs.filter((j) => j.active)).toHaveLength(3);
    expect(l.jobs.find((j) => !j.active)!.floor).toBe(3);
    const r = advanceDays(l, EXCAVATION.days);
    expect(r.events.filter((e) => e.kind === 'excavated')).toHaveLength(3);
    expect(r.layout.jobs).toHaveLength(1);
    expect(r.layout.jobs[0].active).toBe(true);
    expect(advanceDays(r.layout, EXCAVATION.days).layout.jobs).toHaveLength(0);
  });
});

describe('건설 조건', () => {
  it('승강 통로 열에는 승강 통로만, 다른 열에는 승강 통로를 지을 수 없다', () => {
    const l = dig(newBaseLayout(1), 1, 4);
    expect(quoteBuild(l, RICH, 1, 4, 'lift').shortages).toContainEqual({ kind: 'shaft' });
    const shaft = dig(l, 2, SHAFT_COL);
    expect(quoteBuild(shaft, RICH, 2, SHAFT_COL, 'lab').shortages).toContainEqual({ kind: 'shaft' });
    expect(buildOptions(shaft, RICH, 2, SHAFT_COL).map((o) => o.def.id)).toEqual(['lift']);
  });

  it('굴착 안 된 칸은 불가, 굴착 대기 중인 칸은 건설 예약 후 굴착이 끝나면 시작', () => {
    const l = newBaseLayout(1);
    expect(quoteBuild(l, RICH, 1, 4, 'lab').shortages).toContainEqual({ kind: 'notExcavated' });
    const digging = okLayout(excavate(l, RICH, 1, 4));
    const queued = okLayout(build(digging, RICH, 1, 4, 'lab'));
    expect(queued.jobs.map((j) => [j.kind, j.active])).toEqual([
      ['excavate', true],
      ['build', false],
    ]);
    const after = advanceDays(queued, EXCAVATION.days + 10);
    expect(cellAt(after.layout, 1, 4)!.facility).toBe('lab');
    expect(after.events.map((e) => e.kind)).toEqual(['excavated', 'started', 'built']);
  });

  it('지열 발전실은 지열 분출 칸에만', () => {
    const seed = 3;
    const t = thermalCells(seed)[0];
    let l = newBaseLayout(seed);
    for (let f = 2; f <= t.floor; f++) {
      l = dig(l, f, SHAFT_COL);
      if (f < t.floor) l = put(l, f, SHAFT_COL, 'lift');
    }
    // 통로에서 지열 칸까지 가로로 판다
    const step = t.col < SHAFT_COL ? -1 : 1;
    for (let c = SHAFT_COL + step; c !== t.col + step; c += step) l = dig(l, t.floor, c);
    expect(quoteBuild(l, RICH, t.floor, t.col, 'power-thermal').shortages).toEqual([]);
    const other = t.col === SHAFT_COL + step ? null : { floor: t.floor, col: SHAFT_COL + step };
    if (other && !cellAt(l, other.floor, other.col)!.thermal) {
      expect(quoteBuild(l, RICH, other.floor, other.col, 'power-thermal').shortages).toContainEqual({ kind: 'thermal' });
    }
  });

  it('하나뿐인 시설, 연구 해금, 병장 조건', () => {
    let l = put(dig(newBaseLayout(1), 1, 4), 1, 4, 'foundry');
    l = dig(l, 1, 5);
    expect(quoteBuild(l, RICH, 1, 5, 'foundry').shortages).toContainEqual({ kind: 'unique' });
    expect(quoteBuild(l, { ...RICH, unlocks: [] }, 1, 5, 'containment').shortages).toContainEqual({
      kind: 'research',
      unlock: 'facility:containment',
    });
    expect(quoteBuild(l, { ...RICH, hasSergeant: false }, 1, 5, 'officer-school').shortages).toContainEqual({ kind: 'sergeant' });
    expect(quoteBuild(l, { ...RICH, unlocks: [] }, 1, 5, 'psi-lab').shortages).toContainEqual({ kind: 'research', unlock: 'facility:psi-lab' });
  });

  it('인력 조건: 연구동 과학자 6 → 10 → 15, 공작동 기술자 6 → 15 → 25, 관제소 기술자 5 + 기존당 10', () => {
    const labReq = FACILITIES.find((f) => f.id === 'lab')!.staff!;
    expect([0, 1, 2, 3].map((i) => staffNeed(labReq, i))).toEqual([6, 10, 15, 20]);
    const wsReq = FACILITIES.find((f) => f.id === 'workshop')!.staff!;
    expect([0, 1, 2].map((i) => staffNeed(wsReq, i))).toEqual([6, 15, 25]);
    const l = dig(newBaseLayout(1), 1, 4);
    // 시작 기지에 관제소 1 → 두 번째 관제소는 기술자 15
    expect(quoteBuild(l, { ...RICH, engineers: 14 }, 1, 4, 'uplink').shortages).toContainEqual({ kind: 'engineers', need: 15, have: 14 });
    expect(quoteBuild(l, { ...RICH, scientists: 5 }, 1, 4, 'lab').shortages).toContainEqual({ kind: 'scientists', need: 6, have: 5 });
    // 건설 중인 연구동도 순번에 센다
    const one = okLayout(build(l, RICH, 1, 4, 'lab'));
    const two = dig(one, 1, 5);
    expect(quoteBuild(two, { ...RICH, scientists: 9 }, 1, 5, 'lab').shortages).toContainEqual({ kind: 'scientists', need: 10, have: 9 });
  });

  it('재료가 모자라면 재료별 부족 사유', () => {
    const l = dig(newBaseLayout(1), 1, 4);
    const q = quoteBuild(l, { ...RICH, items: { alloy: 3 } }, 1, 4, 'signal-decoder');
    expect(q.shortages).toContainEqual({ kind: 'material', key: 'alloy', need: 10, have: 3 });
    const r = build(l, RICH, 1, 4, 'signal-decoder');
    expect(r.ok && r.funds).toBe(175);
    expect(r.ok && r.items).toEqual({ alloy: 10 });
  });
});

describe('인접 보너스', () => {
  it('연구동: 상하좌우로 맞닿은 쌍 수 (층이 달라도 위아래면 인정, 같은 쌍은 한 번)', () => {
    let l = bare();
    l = put(dig(l, 2, SHAFT_COL), 2, SHAFT_COL, 'lift');
    // 1층 0·1열, 2층 1열 → 쌍: (1,0)-(1,1), (1,1)-(2,1) = 2
    l = put(l, 1, 2, 'lab');
    l = put(l, 1, 1, 'lab');
    for (const c of [2, 1]) l = dig(l, 2, c);
    l = put(l, 2, 1, 'lab');
    const e = facilityEffects(l);
    expect(e.labs).toBe(3);
    expect(e.labAdjacency).toBe(2);
    expect(e.researchMultiplier).toBeCloseTo(1 + 0.6 + 0.2);
    expect(researchStaffing(l, 12)).toEqual({ scientists: 12, labs: 3, labAdjacency: 2 });
  });

  it('승강 통로를 사이에 둔 시설은 인접이 아니다', () => {
    let l = bare();
    l = put(l, 1, 2, 'workshop');
    l = put(l, 1, 4, 'workshop');
    expect(facilityEffects(l).workshopAdjacency).toBe(0);
  });

  it('공작동: 쌍마다 환급 7%, 상한 35%, 기술자 +5씩. 완공 순간 건설비를 환급', () => {
    let l = bare();
    l = put(l, 1, 2, 'workshop');
    const q = quoteBuild(l, RICH, 1, 1, 'workshop');
    expect(q.newPairs).toBe(1);
    l = put(l, 1, 1, 'workshop');
    let e = facilityEffects(l);
    expect(e.workshopAdjacency).toBe(1);
    expect(e.workshopRefundRate).toBeCloseTo(0.07);
    expect(e.engineersBonus).toBe(10);
    // 0열 연구동 건설: 130 × 0.07 이 아니라 연구동 건설비 120 × 0.07 = 8 (내림)
    const r = advanceDays(okLayout(build(l, RICH, 1, 0, 'lab')), 10);
    expect(r.refund).toBe(8);
    expect(r.events.find((ev) => ev.kind === 'built')).toMatchObject({ facility: 'lab', refund: 8 });
    // 상한: 2×3 묶음(쌍 7개)이어도 35%
    let big = bare();
    big = put(dig(big, 2, SHAFT_COL), 2, SHAFT_COL, 'lift');
    for (const f of [1, 2]) for (const c of [2, 1, 0]) big = put(big, f, c, 'workshop');
    e = facilityEffects(big);
    expect(e.workshopAdjacency).toBe(7);
    expect(e.workshopRefundRate).toBe(0.35);
  });

  it('관제소: 쌍마다 위성 +1, 2×2 배치면 관제소 4 × 2 + 쌍 4 = 12 (대형 관제소와 같은 묶음)', () => {
    let l = bare();
    l = put(dig(l, 2, SHAFT_COL), 2, SHAFT_COL, 'lift');
    for (const f of [1, 2]) for (const c of [2, 1]) l = put(l, f, c, 'uplink');
    expect(facilityEffects(l).satelliteCapacity).toBe(12);
    l = put(l, 1, 0, 'uplink-large');
    // 대형 4 + 1층 1열 관제소와 쌍 1
    expect(facilityEffects(l).satelliteCapacity).toBe(17);
  });

  it('발전: 인접 발전 시설마다 +2 (서로 받으므로 쌍당 +4), 견적에 반영', () => {
    const l = newBaseLayout(1);
    // 시작 상태 발전실 0·1열. 굴착된 칸이 없으니 새 실험 기지를 만든다
    let b = bare();
    b = put(b, 1, 2, 'power');
    b = put(b, 1, 1, 'power');
    expect(facilityEffects(b).powerSupply).toBe(TEST_POWER + 16);
    const q = quoteBuild(b, RICH, 1, 0, 'power');
    expect(q.powerDelta).toBe(6 + 4);
    expect(facilityEffects(put(b, 1, 0, 'power')).powerSupply).toBe(TEST_POWER + 8 + 10 + 8);
    expect(facilityEffects(l).powerFree).toBe(9);
  });
});

describe('전력', () => {
  it('여유 전력이 모자라면 건설 불가 (건설 중인 시설도 전력을 예약한다)', () => {
    let l = newBaseLayout(1); // 공급 16, 소비 7 → 여유 9
    l = dig(l, 1, 4);
    l = dig(l, 1, 5);
    l = dig(l, 1, 6);
    l = okLayout(build(l, RICH, 1, 4, 'uplink')); // −5 → 여유 4
    expect(facilityEffects(l).powerFree).toBe(4);
    l = okLayout(build(l, RICH, 1, 5, 'lab')); // −3 → 여유 1
    const q = quoteBuild(l, RICH, 1, 6, 'lab');
    expect(q.shortages).toContainEqual({ kind: 'power', need: 3, have: 1 });
    // 발전실은 전력이 없어도 지을 수 있다
    expect(quoteBuild(l, RICH, 1, 6, 'power').shortages).toEqual([]);
  });

  it('철거: 자금은 돌려주지 않고 전력만 회수, 여유 전력이 음수가 되면 발전 시설 철거 불가', () => {
    let l = newBaseLayout(1);
    l = put(l, 1, 4, 'uplink'); // 여유 4
    expect(checkDismantle(l, 1, 0)).toEqual([{ kind: 'powerDrop', need: 12, have: 6 }]);
    const r = dismantle(l, 1, 4);
    expect(r.ok && r.funds).toBe(0);
    const after = okLayout(r);
    expect(cellAt(after, 1, 4)!.excavated).toBe(true);
    expect(facilityEffects(after).powerFree).toBe(9);
    // 0열 발전실을 빼면 1열도 인접 보너스를 잃어 공급 6 < 소비 7
    expect(checkDismantle(after, 1, 0)).toEqual([{ kind: 'powerDrop', need: 7, have: 6 }]);
    expect(dismantle(after, 1, 2).ok).toBe(true);
  });

  it('승강 통로·진입 관문실은 철거 불가', () => {
    let l = put(newBaseLayout(1), 1, 4, 'power');
    l = put(l, 1, 5, 'gate-chamber');
    expect(checkDismantle(l, 1, SHAFT_COL)).toEqual([{ kind: 'permanent' }]);
    expect(checkDismantle(l, 1, 5)).toEqual([{ kind: 'permanent' }]);
    expect(checkDismantle(l, 1, 6)).toEqual([{ kind: 'noFacility' }]);
  });
});

describe('대기열·취소', () => {
  it('취소하면 낸 자금·재료를 모두 돌려주고, 굴착 취소는 걸린 건설과 이어진 대기 굴착도 취소', () => {
    let l = newBaseLayout(1);
    l = okLayout(excavate(l, RICH, 1, 4));
    l = okLayout(excavate(l, RICH, 1, 5));
    l = okLayout(build(l, RICH, 1, 5, 'signal-decoder'));
    const r = cancelJob(l, 1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.layout.jobs).toEqual([]);
    expect(r.funds).toBe(-(10 + 10 + 175));
    expect(r.items).toEqual({ alloy: -10 });
  });

  it('진행 중 굴착을 취소하면 대기 굴착이 시작된다', () => {
    let l = put(dig(newBaseLayout(1), 2, SHAFT_COL), 2, SHAFT_COL, 'lift');
    for (const [f, c] of [
      [1, 4],
      [2, 2],
      [2, 4],
      [2, 1],
    ]) {
      l = okLayout(excavate(l, RICH, f, c));
    }
    expect(l.jobs.map((j) => j.active)).toEqual([true, true, true, false]);
    // 2층 2열을 취소하면 2층 1열은 이어진 칸이 없어 함께 취소된다
    const r = okLayout(cancelJob(l, l.jobs[1].id));
    expect(r.jobs.map((j) => [j.floor, j.col])).toEqual([
      [1, 4],
      [2, 4],
    ]);
  });

  it('하루 단위 진행: 여러 번 나눠 진행해도 한 번에 진행한 것과 같다 (결정성)', () => {
    const plan = (l: BaseLayout): BaseLayout => {
      let cur = okLayout(excavate(l, RICH, 1, 4));
      cur = okLayout(excavate(cur, RICH, 1, 5));
      cur = okLayout(build(cur, RICH, 1, 4, 'lab'));
      cur = okLayout(build(cur, RICH, 1, 5, 'workshop'));
      cur = okLayout(excavate(cur, RICH, 2, SHAFT_COL));
      return cur;
    };
    const start = plan(newBaseLayout(9));
    const once = advanceDays(start, 30);
    let step = start;
    const events = [];
    let refund = 0;
    for (let d = 0; d < 30; d++) {
      const r = advanceDays(step, 1);
      step = r.layout;
      events.push(...r.events);
      refund += r.refund;
    }
    expect(step).toEqual(once.layout);
    expect(events).toEqual(once.events);
    expect(refund).toBe(once.refund);
    expect(once.layout.day).toBe(30);
    expect(cellAt(once.layout, 1, 5)!.facility).toBe('workshop');
    // 입력은 바뀌지 않는다
    expect(start.day).toBe(0);
  });
});

describe('저장 형식 읽기', () => {
  it('JSON 왕복과 손상 데이터 처리', () => {
    const l = put(newBaseLayout(5), 1, 4, 'lab');
    expect(parseBaseLayout(JSON.parse(JSON.stringify(l)))).toEqual(l);
    expect(parseBaseLayout(null)).toBeNull();
    expect(parseBaseLayout({ version: 1, cells: [] })).toBeNull();
    // 알 수 없는 시설 ID 는 칸에서 지우고 격리 목록으로 알린다
    const broken = JSON.parse(JSON.stringify(l));
    broken.cells[4].facility = 'old-thing';
    const quarantine: string[] = [];
    const parsed = parseBaseLayout(broken, quarantine);
    expect(parsed && cellAt(parsed, 1, 4)!.facility).toBeUndefined();
    expect(quarantine).toEqual(['facility:old-thing']);
  });
});

describe('시설 손상 저장과 수리 진행 [잠정] (13-base-defense 4.2·7.2절)', () => {
  /** 손상 + 수리 작업 (주문 규칙은 기지 방어전 3단계에서 넣는다. 지금은 저장·진행만 확인) */
  function damagedLab(repairDays?: number): BaseLayout {
    const l = put(newBaseLayout(5), 1, 4, 'lab');
    cellAt(l, 1, 4)!.damaged = true;
    if (repairDays) {
      l.jobs.push({ id: l.nextJobId++, kind: 'repair', floor: 1, col: 4, facility: 'lab', days: repairDays, daysLeft: repairDays, active: false, paid: { funds: 36, items: {} } });
    }
    return l;
  }

  it('손상 표시와 수리 작업이 저장 왕복에서 사라지지 않는다', () => {
    const l = damagedLab(4);
    expect(parseBaseLayout(JSON.parse(JSON.stringify(l)))).toEqual(l);
    // 시설이 없는 칸의 손상 표시는 버린다
    const raw = JSON.parse(JSON.stringify(l));
    raw.cells[5].damaged = true;
    expect(parseBaseLayout(raw)!.cells[5].damaged).toBeUndefined();
  });

  it('수리 작업은 곧바로 시작해 끝나면 손상을 지우고, 굴착 동시 한도와 상관없다', () => {
    let l = damagedLab(4);
    for (const col of [5, 6]) l = okLayout(excavate(l, RICH, 1, col)); // 굴착 대기열이 있어도
    const r1 = advanceDays(l, 0);
    expect(r1.layout.jobs.find((j) => j.kind === 'repair')!.active).toBe(false);
    const r = advanceDays(l, 1);
    const job = r.layout.jobs.find((j) => j.kind === 'repair')!;
    expect(job.active).toBe(true);
    expect(r.events).toContainEqual({ kind: 'started', jobId: job.id, floor: 1, col: 4, day: r.layout.day });
    const done = advanceDays(r.layout, 4);
    expect(cellAt(done.layout, 1, 4)).toMatchObject({ facility: 'lab' });
    expect(cellAt(done.layout, 1, 4)!.damaged).toBeUndefined();
    expect(done.layout.jobs.some((j) => j.kind === 'repair')).toBe(false);
    expect(done.events).toContainEqual({ kind: 'repaired', floor: 1, col: 4, facility: 'lab', day: done.layout.day });
    expect(done.refund).toBe(0); // 공작동 인접 환급은 수리에 적용하지 않는다
  });
});

describe('시설 데이터', () => {
  it('ID 중복 없음, 해금 키는 facility:<id>, 지열 전용은 발전 시설, 승강 통로만 통로 열 전용', () => {
    const ids = FACILITIES.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const f of FACILITIES) {
      if (f.unlock) expect(f.unlock).toBe(`facility:${f.id}`);
      if (f.thermalOnly) expect(f.adjacency).toBe('power');
      expect(f.days).toBeGreaterThan(0);
      expect(f.name.length).toBeGreaterThan(0);
    }
    expect(FACILITIES.filter((f) => f.shaftOnly).map((f) => f.id)).toEqual(['lift']);
  });
});
