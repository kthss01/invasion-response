// 필드 대원 시트 (결정 57): 두툼한 비율의 절차 생성 시트, 병과 실루엣(색을 빼도 구분), 방어구·무기 단계 겉모습,
// 동작 프레임 고르기, 이벤트 → 짧은 동작 (표현층 순수 함수)
import { describe, expect, it } from 'vitest';
import { armorTierOf } from '../src/presentation/soldier/armorLook';
import { FIELD_COLS, FIELD_FRAMES, FIELD_ROWS, renderFieldSoldier, type FieldSoldierSpec } from '../src/presentation/soldier/fieldSoldierArt';
import { actOfEvent, clearSoldierActs, noteSoldierActs, soldierActOf } from '../src/presentation/soldier/soldierActs';
import { bodyFrameOf, type SoldierDrawState } from '../src/presentation/squadView';
import type { ClassId } from '../src/squad/contract';

const CLASSES: ClassId[] = ['rookie', 'assault', 'infantry', 'rocketeer', 'heavy', 'sniper', 'support', 'engineer'];
const spec = (classId: ClassId, o: Partial<FieldSoldierSpec> = {}): FieldSoldierSpec => ({ classId, armor: 0, tier: 'conventional', skin: 0, ...o });

/** 셀의 알파 마스크 (실루엣) */
function mask(px: ReturnType<typeof renderFieldSoldier>, col: number, row: number): string {
  let out = '';
  for (let y = 0; y < px.cell; y++) {
    for (let x = 0; x < px.cell; x++) out += px.data[((row * px.cell + y) * px.width + col * px.cell + x) * 4 + 3] ? '#' : '.';
  }
  return out;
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

  it('색을 빼도 병과 실루엣이 모두 다르다 (앞·옆·뒤 서 있기)', () => {
    for (const row of [FIELD_ROWS.down, FIELD_ROWS.right, FIELD_ROWS.up]) {
      const masks = CLASSES.map((c) => mask(renderFieldSoldier(spec(c)), FIELD_FRAMES.idle[0], row));
      expect(new Set(masks).size).toBe(CLASSES.length);
    }
  });

  it('두툼한 비율: 어깨가 철모보다 넓고, 기관총병 몸(로켓병이 임시로 함께 쓴다)이 가장 넓다', () => {
    const width = (c: ClassId, y: number): number => {
      const m = mask(renderFieldSoldier(spec(c, { armor: 1 })), 0, FIELD_ROWS.down);
      const line = m.slice(y * 24, y * 24 + 24);
      return line.lastIndexOf('#') - line.indexOf('#') + 1;
    };
    expect(width('rookie', 11)).toBeGreaterThan(width('rookie', 4));
    // 로켓병은 같은 몸에 어깨 위 로켓 통이 더 붙는다
    for (const c of CLASSES) if (c !== 'heavy' && c !== 'rocketeer') expect(width('heavy', 11), c).toBeGreaterThanOrEqual(width(c, 11));
    expect(width('rocketeer', 11)).toBeGreaterThanOrEqual(width('heavy', 11));
  });

  it('등 장비: 로켓 통은 로켓병만, 기관총병은 탄띠 상자, 기술병은 접힌 포탑 (19 문서 2.3)', () => {
    const top = (c: ClassId, row: number): number => mask(renderFieldSoldier(spec(c)), FIELD_FRAMES.idle[0], row).indexOf('#');
    // 로켓 통과 접힌 포탑은 철모보다 높이 솟고, 기관총병의 상자는 솟지 않는다
    for (const row of [FIELD_ROWS.down, FIELD_ROWS.up, FIELD_ROWS.right]) {
      expect(top('rocketeer', row), `로켓병 ${row}`).toBeLessThan(top('heavy', row));
      expect(top('engineer', row), `기술병 ${row}`).toBeLessThanOrEqual(top('assault', row));
    }
    const count = (c: ClassId, row: number): number => mask(renderFieldSoldier(spec(c)), FIELD_FRAMES.idle[0], row).split('#').length - 1;
    expect(count('heavy', FIELD_ROWS.right)).toBeGreaterThan(count('assault', FIELD_ROWS.right));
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
