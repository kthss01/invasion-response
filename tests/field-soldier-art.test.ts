// 필드 대원 시트 (결정 57): 두툼한 비율의 절차 생성 시트, 병과 실루엣(색을 빼도 구분), 방어구·무기 단계 겉모습,
// 동작 프레임 고르기, 이벤트 → 짧은 동작 (표현층 순수 함수)
import { describe, expect, it } from 'vitest';
import { armorTierOf } from '../src/presentation/soldier/armorLook';
import { FIELD_COLS, FIELD_FRAMES, FIELD_ROWS, fieldSpill, renderFieldSoldier, type FieldSoldierSpec } from '../src/presentation/soldier/fieldSoldierArt';
import { actOfEvent, clearSoldierActs, noteSoldierActs, soldierActOf } from '../src/presentation/soldier/soldierActs';
import { bodyFrameOf, type SoldierDrawState } from '../src/presentation/squadView';
import type { ClassId } from '../src/squad/contract';

const CLASSES: ClassId[] = ['rookie', 'assault', 'infantry', 'rocketeer', 'heavy', 'sniper', 'support', 'engineer'];
const ARMORS = [0, 1, 2, 3] as const;
const spec = (classId: ClassId, o: Partial<FieldSoldierSpec> = {}): FieldSoldierSpec => ({ classId, armor: 0, tier: 'conventional', skin: 0, ...o });

/** 셀의 알파 마스크 (실루엣) */
function mask(px: ReturnType<typeof renderFieldSoldier>, col: number, row: number): string {
  let out = '';
  for (let y = 0; y < px.cell; y++) {
    for (let x = 0; x < px.cell; x++) out += px.data[((row * px.cell + y) * px.width + col * px.cell + x) * 4 + 3] ? '#' : '.';
  }
  return out;
}

/** 두 실루엣에서 어긋나는 칸 수 */
function maskDiff(a: string, b: string): number {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
  return n;
}

/** 실루엣의 y0~y1 줄에서 가장 왼쪽과 오른쪽 칸 [min, max] */
function span(m: string, y0: number, y1: number): [number, number] {
  let min = 24;
  let max = -1;
  for (let y = y0; y <= y1; y++) {
    for (let x = 0; x < 24; x++) {
      if (m[y * 24 + x] !== '#') continue;
      min = Math.min(min, x);
      max = Math.max(max, x);
    }
  }
  return [min, max];
}

describe('필드 대원 시트', () => {
  it('크기: 24px 셀, 방향 4행 × 자세 20열, 결정적', () => {
    const a = renderFieldSoldier(spec('rookie'));
    expect(a.cell).toBe(24);
    expect(a.width).toBe(24 * FIELD_COLS);
    expect(a.height).toBe(24 * 4);
    expect(renderFieldSoldier(spec('rookie')).data).toEqual(a.data);
  });

  it('모든 병과·방향·자세 셀에 그림이 있다', () => {
    for (const c of CLASSES) {
      const px = renderFieldSoldier(spec(c));
      for (let r = 0; r < 4; r++) for (let col = 0; col < FIELD_COLS; col++) expect(mask(px, col, r)).toContain('#');
    }
  });

  it('색을 빼도 병과 실루엣이 충분히 다르다: 어느 두 병과든 앞·옆·뒤 서 있기에서 32칸 이상 어긋난다 (방어구 0~3)', () => {
    // 대원 한 명의 실루엣은 250칸 안팎이다. 32칸은 그 8분의 1로, 철모 하나(약 30칸)가 통째로 다른 만큼이다.
    for (const armor of ARMORS) {
      const sheets = CLASSES.map((c) => renderFieldSoldier(spec(c, { armor })));
      for (const row of [FIELD_ROWS.down, FIELD_ROWS.right, FIELD_ROWS.up]) {
        const masks = sheets.map((px) => mask(px, FIELD_FRAMES.idle[0], row));
        for (let i = 0; i < CLASSES.length; i++) {
          for (let j = i + 1; j < CLASSES.length; j++) {
            expect(maskDiff(masks[i], masks[j]), `${CLASSES[i]}-${CLASSES[j]} 방어구 ${armor} 방향 ${row}`).toBeGreaterThanOrEqual(32);
          }
        }
      }
    }
  });

  it('달리는 중에도 병과 실루엣이 갈린다 (달리기 4칸, 앞·옆·뒤에서 24칸 이상)', () => {
    const sheets = CLASSES.map((c) => renderFieldSoldier(spec(c, { armor: 1 })));
    for (const col of FIELD_FRAMES.run) {
      for (const row of [FIELD_ROWS.down, FIELD_ROWS.right, FIELD_ROWS.up]) {
        const masks = sheets.map((px) => mask(px, col, row));
        for (let i = 0; i < CLASSES.length; i++) {
          for (let j = i + 1; j < CLASSES.length; j++) expect(maskDiff(masks[i], masks[j]), `${CLASSES[i]}-${CLASSES[j]} ${col}/${row}`).toBeGreaterThanOrEqual(24);
        }
      }
    }
  });

  it('모든 병과·방어구·자세에서 셀 밖으로 찍지 않는다', () => {
    for (const c of CLASSES) for (const armor of ARMORS) expect(fieldSpill(spec(c, { armor, tier: 'pulse' })), `${c} 방어구 ${armor}`).toBe(0);
  });

  it('두툼한 비율: 어깨가 철모보다 넓고, 기관총병만 넓은 몸이다 (로켓병은 보통 몸집)', () => {
    const width = (c: ClassId, y: number): number => {
      const [a, b] = span(mask(renderFieldSoldier(spec(c, { armor: 1 })), 0, FIELD_ROWS.down), y, y);
      return b - a + 1;
    };
    expect(width('rookie', 11)).toBeGreaterThan(width('rookie', 4));
    // 장화 밑줄(21)에는 등 장비가 닿지 않아 몸의 너비만 남는다. 철모 줄(4)은 그 줄에 등 장비가 없는 병과끼리만 잰다
    for (const c of CLASSES) {
      if (c === 'heavy') continue;
      expect(width('heavy', 21), `${c} 다리`).toBeGreaterThan(width(c, 21));
      if (c === 'rookie' || c === 'assault' || c === 'infantry') expect(width('heavy', 4), `${c} 철모`).toBeGreaterThan(width(c, 4));
    }
    expect(width('rocketeer', 21)).toBe(width('rookie', 21));
  });

  it('병과마다 자기 표식이 실루엣에 있다 (19 문서 2.3)', () => {
    const m = (c: ClassId, row: number): string => mask(renderFieldSoldier(spec(c, { armor: 1 })), FIELD_FRAMES.idle[0], row);
    const top = (c: ClassId, row: number): number => Math.floor(m(c, row).indexOf('#') / 24);
    const F = FIELD_ROWS.down;
    const S = FIELD_ROWS.right;
    const B = FIELD_ROWS.up;
    // 돌격병: 앞모습의 오른쪽 어깨에만 큰 방호판 (뒷모습에서는 반대쪽), 배낭이 없어 옆모습의 등이 신병보다 얇다
    expect(span(m('assault', F), 6, 9)[1]).toBeGreaterThanOrEqual(span(m('rookie', F), 6, 9)[1] + 4);
    expect(span(m('assault', F), 6, 9)[0]).toBe(span(m('rookie', F), 6, 9)[0]);
    expect(span(m('assault', B), 6, 9)[0]).toBeLessThanOrEqual(span(m('rookie', B), 6, 9)[0] - 4);
    expect(span(m('assault', S), 13, 16)[0]).toBeGreaterThan(span(m('rookie', S), 13, 16)[0]);
    // 보병: 옆모습에서 야간투시경이 이마 앞으로 나오고, 모포 말이가 어깨 밖까지 간다
    expect(span(m('infantry', S), 1, 4)[1]).toBeGreaterThanOrEqual(span(m('rookie', S), 1, 4)[1] + 3);
    for (const row of [F, B]) {
      const [a, b] = span(m('infantry', row), 8, 8);
      expect(b - a + 1, `모포 말이 ${row}`).toBeGreaterThanOrEqual(18);
    }
    // 로켓병: 한쪽 어깨 위의 탄두에서 반대쪽 허리 옆의 꽁무니까지 대각선 (앞과 뒤는 좌우가 뒤집힌다)
    expect(span(m('rocketeer', F), 0, 2)[0]).toBeGreaterThanOrEqual(14);
    expect(span(m('rocketeer', F), 17, 20)[0]).toBeLessThanOrEqual(span(m('rookie', F), 17, 20)[0] - 5);
    expect(span(m('rocketeer', B), 0, 2)[1]).toBeLessThanOrEqual(9);
    expect(span(m('rocketeer', B), 17, 20)[1]).toBeGreaterThanOrEqual(span(m('rookie', B), 17, 20)[1] + 5);
    expect(top('rocketeer', S)).toBeLessThan(top('rookie', S));
    expect(span(m('rocketeer', S), 16, 19)[0]).toBeLessThanOrEqual(span(m('rookie', S), 16, 19)[0] - 5);
    // 기관총병: 솟는 것이 없다
    for (const row of [F, S, B]) expect(top('heavy', row), `기관총병 ${row}`).toBe(top('rookie', row));
    // 의무병: 안테나가 없고 머리 양옆으로 배낭이 대칭으로 솟는다
    for (const row of [F, B]) {
      const lines = m('support', row).match(/.{24}/g)!;
      for (let y = 0; y < 10; y++) expect(lines[y], `의무병 대칭 ${row}/${y}`).toBe([...lines[y]].reverse().join(''));
      const [a, b] = span(m('support', row), 4, 7);
      expect(b - a + 1).toBeGreaterThanOrEqual(16);
      expect(top('support', row)).toBeGreaterThanOrEqual(top('rookie', row) - 1);
    }
    // 기술병: 얇은 안테나가 철모보다 높이 솟고(한 줄에 3칸 이하), 반대쪽으로 렌치가 나온다
    for (const row of [F, S, B]) expect(top('engineer', row), `기술병 ${row}`).toBeLessThan(top('rookie', row));
    const eng = m('engineer', F).match(/.{24}/g)!;
    const mast = eng[5].slice(18).split('#').length - 1;
    expect(mast).toBeGreaterThanOrEqual(1);
    expect(mast).toBeLessThanOrEqual(3);
    expect(span(m('engineer', F), 13, 16)[0]).toBeLessThanOrEqual(span(m('rookie', F), 13, 16)[0] - 3);
  });

  it('방어구 단계(0~3)와 무기 단계가 겉모습을 바꾼다', () => {
    const datas = [0, 1, 2, 3].map((a) => renderFieldSoldier(spec('assault', { armor: a as 0 | 1 | 2 | 3 })).data.join(','));
    expect(new Set(datas).size).toBe(4);
    // 합금 이상은 견갑이 커진다 (실루엣도 달라짐)
    expect(mask(renderFieldSoldier(spec('assault', { armor: 2 })), 0, 0)).not.toBe(mask(renderFieldSoldier(spec('assault', { armor: 1 })), 0, 0));
    const tiers = (['conventional', 'laser', 'pulse'] as const).map((t) => renderFieldSoldier(spec('rookie', { tier: t })).data.join(','));
    expect(new Set(tiers).size).toBe(3);
  });

  it('피부색은 대원 외모(soldierLook)를 따른다', () => {
    expect(renderFieldSoldier(spec('rookie', { skin: 0 })).data.join(',')).not.toBe(renderFieldSoldier(spec('rookie', { skin: 5 })).data.join(','));
  });

  it('피격 변형은 외곽선 외 모두 흰색', () => {
    const px = renderFieldSoldier(spec('heavy'), true);
    for (let o = 0; o < px.data.length; o += 4) {
      if (!px.data[o + 3]) continue;
      const white = px.data[o] === 255 && px.data[o + 1] === 255 && px.data[o + 2] === 255;
      const outline = px.data[o] < 16 && px.data[o + 1] < 16 && px.data[o + 2] < 16;
      expect(white || outline).toBe(true);
    }
  });

  it('방어구 아이템 → 겉모습 단계', () => {
    expect(armorTierOf('armor_basic')).toBe(0);
    expect(armorTierOf('armor_reinforced')).toBe(1);
    expect(armorTierOf('armor_alloy')).toBe(2);
    expect(armorTierOf('armor_top')).toBe(3);
    expect(armorTierOf(undefined)).toBe(0);
    expect(armorTierOf('unknown')).toBe(0);
  });
});

function draw(o: Partial<SoldierDrawState> = {}): SoldierDrawState {
  return {
    id: 'x', name: 'x', classId: 'rookie', tier: 'conventional', x: 0, y: 0, radius: 14, hp: 1, maxHp: 1, life: 'active',
    faceX: 0, faceY: 1, moving: false, hitFlash: false, firing: false, carrying: false, carrierId: null,
    bleedLeft: 0, bleedMax: 0, stabilized: false, leader: false, ...o,
  };
}

describe('동작 프레임 고르기', () => {
  it('서 있기·달리기·무릎·반동', () => {
    expect(FIELD_FRAMES.idle).toContain(bodyFrameOf(draw(), false, 0, 0).col);
    expect(FIELD_FRAMES.run).toContain(bodyFrameOf(draw({ moving: true }), false, 1, 0.3).col);
    expect(bodyFrameOf(draw(), true, 0, 0).col).toBe(FIELD_FRAMES.kneel);
    const fire = bodyFrameOf(draw({ firing: true, gun: 'pumpShotgun' }), false, 0, 0);
    expect(fire.col).toBe(FIELD_FRAMES.recoil);
    expect(fire.weaponBack).toBeGreaterThan(0);
  });

  it('총기별 장전: 소총은 총구를 들고, 기관총은 수평으로 받쳐 덮개를 연다', () => {
    const rifle = bodyFrameOf(draw({ reload: 0.2, gun: 'assaultRifle' }), false, 0, 0);
    expect(FIELD_FRAMES.reload).toContain(rifle.col);
    expect(rifle.weaponTilt).toBeGreaterThan(0);
    const mg = bodyFrameOf(draw({ classId: 'heavy', reload: 0.2, gun: 'hmg' }), false, 0, 0);
    expect(mg.weaponTilt).toBe(0);
    expect(mg.reload?.lid).toBe(true);
    const sg = [0.1, 0.6].map((reloadStep) => bodyFrameOf(draw({ classId: 'assault', reload: 0.2, perShell: true, reloadStep, gun: 'pumpShotgun' }), false, 0, 0).col);
    expect(new Set(sg).size).toBe(2); // 한 발씩: 손이 오간다
  });

  it('투척·치료·피격·업기', () => {
    expect(FIELD_FRAMES.throw).toContain(bodyFrameOf(draw({ act: { kind: 'throw', k: 0.2 } }), false, 0, 0).col);
    const heal = bodyFrameOf(draw({ healing: true }), false, 0, 0);
    expect(FIELD_FRAMES.heal).toContain(heal.col);
    expect(heal.hideWeapon).toBe(true);
    expect(bodyFrameOf(draw({ act: { kind: 'hit', k: 0.1 } }), false, 0, 0).col).toBe(FIELD_FRAMES.hit);
    const carry = bodyFrameOf(draw({ carrying: true, moving: true }), false, 1, 0.2);
    expect(FIELD_FRAMES.carry).toContain(carry.col);
    expect(carry.hideWeapon).toBe(true);
  });
});

describe('이벤트 → 짧은 동작', () => {
  it('수류탄·로켓·피격·탑승·구급 키트, 의무병 회복(넓은 반경)만 치료', () => {
    expect(actOfEvent({ type: 'soldierFired', index: 1, x: 0, y: 0, dirX: 1, dirY: 0, kind: 'grenade' })?.kind).toBe('throw');
    expect(actOfEvent({ type: 'soldierFired', index: 1, x: 0, y: 0, dirX: 1, dirY: 0, kind: 'rocket' })?.kind).toBe('rocket');
    expect(actOfEvent({ type: 'soldierFired', index: 1, x: 0, y: 0, dirX: 1, dirY: 0, kind: 'rifle' })).toBeNull();
    expect(actOfEvent({ type: 'soldierHurt', index: 2, amount: 3 })?.kind).toBe('hit');
    expect(actOfEvent({ type: 'soldierBoarded', index: 3, x: 0, y: 0, carried: -1 })?.kind).toBe('board');
    expect(actOfEvent({ type: 'itemUsed', index: 0, itemId: 'grenade', slot: 0, x: 0, y: 0, tx: 0, ty: 0 })?.kind).toBe('throw');
    expect(actOfEvent({ type: 'squadHeal', index: 4, x: 0, y: 0, radius: 220 })?.kind).toBe('heal');
    expect(actOfEvent({ type: 'squadHeal', index: 4, x: 0, y: 0, radius: 28 })).toBeNull();
  });

  it('시뮬레이션 시간으로 진행하고 끝나면 사라진다, 피격이 투척을 끊지 않는다', () => {
    clearSoldierActs();
    noteSoldierActs([{ type: 'soldierFired', index: 0, x: 0, y: 0, dirX: 1, dirY: 0, kind: 'grenade' }]);
    expect(soldierActOf(0, 10)).toEqual({ kind: 'throw', k: 0 });
    noteSoldierActs([{ type: 'soldierHurt', index: 0, amount: 1 }]);
    expect(soldierActOf(0, 10.2)?.kind).toBe('throw');
    expect(soldierActOf(0, 10.5)).toBeNull();
    noteSoldierActs([{ type: 'soldierHurt', index: 1, amount: 1 }]);
    expect(soldierActOf(1, 11)?.kind).toBe('hit');
    expect(soldierActOf(1, 2)).toBeNull(); // 새 런(시간 되감김): 비운다
  });
});
