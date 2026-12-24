// 전술 행동 표현층 (분대 설계 12.1·12.2·12.4): 장전 외침 제한·시드 순환, 아이템 바 모델·단축키, 수송기 자세.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { queueCommand } from '../src/simulation/commands';
import { step } from '../src/simulation/simulation';
import type { GameEvent } from '../src/simulation/state';
import { shipPose } from '../src/presentation/tactical/dropshipView';
import { hotkeySlot, itemBarModel } from '../src/presentation/tactical/itemBarModel';
import { COVER_LINE, RELOAD_LINES, ReloadShouts, SHOUT_LIFE, SHOUT_MAX_ON_SCREEN, SHOUT_REPEAT_GAP } from '../src/presentation/tactical/reloadShout';
import { noFire, quietBalance, run, soldier, squadRun, untilLanded } from './helpers';

const reload = (index: number, kind = 'rifle'): GameEvent => ({ type: 'soldierReload', index, x: 0, y: 0, kind: kind as 'rifle', duration: 1.6 });
const kit = (items: string[]) => ({ weaponTier: 'conventional' as const, armor: 'armor_basic', items });

describe('장전 외침 (12.2)', () => {
  const four = () => squadRun(quietBalance(noFire), [soldier({ id: 'a' }), soldier({ id: 'b' }), soldier({ id: 'c' }), soldier({ id: 'd' })]);

  it('무기별 문구 묶음에서 시드 순환으로 고른다 (같은 시드 = 같은 순서)', () => {
    const a = new ReloadShouts();
    const b = new ReloadShouts();
    a.reset(7);
    b.reset(7);
    const seqA = Array.from({ length: 6 }, () => a.nextLine('mg'));
    const seqB = Array.from({ length: 6 }, () => b.nextLine('mg'));
    expect(seqA).toEqual(seqB);
    for (const l of seqA) expect(RELOAD_LINES.mg).toContain(l);
    expect(new Set(seqA).size).toBe(RELOAD_LINES.mg.length); // 순환하므로 묶음 전부가 나온다
    expect(a.nextLine('newGun')).toBeTruthy(); // 모르는 무기는 기본 문구
  });

  it('같은 대원은 3초 안에 다시 외치지 않고, 화면에는 동시에 2개까지만', () => {
    const s = four();
    const sh = new ReloadShouts();
    sh.reset(1);
    sh.handleEvents([reload(0), reload(1), reload(2)], s, 10);
    expect(sh.active(10).length).toBe(SHOUT_MAX_ON_SCREEN);
    sh.handleEvents([reload(0)], s, 10 + SHOUT_LIFE + 0.1);
    expect(sh.active(10 + SHOUT_LIFE + 0.1).length).toBe(0); // 대원 0 은 아직 3초가 안 됐다
    sh.handleEvents([reload(0)], s, 10 + SHOUT_REPEAT_GAP + 0.01);
    expect(sh.active(10 + SHOUT_REPEAT_GAP + 0.01).map((x) => x.index)).toEqual([0]);
    expect(sh.chatterLines(10 + SHOUT_REPEAT_GAP + 0.01).length).toBeGreaterThan(0);
  });

  it('탄이 적은데 장전을 미루는 대원은 가끔 "엄호한다!"를 외친다', () => {
    let covered = false;
    for (let seed = 0; seed < 40 && !covered; seed++) {
      const s = four();
      s.tick = seed;
      const m = s.squad[1];
      m.ammo = 2; // 30% 아래
      const sh = new ReloadShouts();
      sh.reset(seed);
      sh.handleEvents([reload(0)], s, 1);
      covered = sh.active(1).some((x) => x.index === 1 && x.text === COVER_LINE);
    }
    expect(covered).toBe(true);
  });
});

describe('아이템 바 모델 (12.4)', () => {
  it('대원 순서대로 단축키 1~6, 둘째 칸은 ⇧, 사용 불가 사유 문구', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a', loadout: kit(['grenade', 'medkit']) }), soldier({ id: 'b', loadout: kit(['scope']) })]);
    const m = itemBarModel(s);
    expect(m.map((x) => x.hotkey)).toEqual([1, 2]);
    expect(m[0].slots.map((x) => [x.itemId, x.key, x.left, x.usable])).toEqual([
      ['grenade', '1', 0, true],
      ['medkit', '⇧1', 0, false],
    ]);
    expect(m[0].slots[1].reason).toContain('치료할 아군');
    expect(m[1].slots).toEqual([]);
  });

  it('단축키 해석: Digit/Numpad 1~6, Shift = 둘째 칸', () => {
    expect(hotkeySlot('Digit3', false)).toEqual({ index: 2, slot: 0 });
    expect(hotkeySlot('Numpad6', true)).toEqual({ index: 5, slot: 1 });
    expect(hotkeySlot('Digit7', false)).toBeNull();
    expect(hotkeySlot('KeyQ', false)).toBeNull();
  });
});

describe('수송기 자세 (12.1 연출)', () => {
  it('작전 시작에는 분대를 내려 주고 떠나고, 호출 뒤에는 착륙 직전에만 보인다', () => {
    const s = squadRun(quietBalance(noFire));
    expect(shipPose(s)?.ramp).toBe(1);
    run(s, 4);
    expect(shipPose(s)).toBeNull();
    queueCommand(s, { type: 'requestExtraction' });
    step(s);
    expect(shipPose(s)).toBeNull(); // 아직 멀리 있다
    const ship = s.dropship!;
    while (ship.arriveTick - s.tick > 60) step(s);
    const p = shipPose(s)!;
    expect(p.alt).toBeGreaterThan(0);
    untilLanded(s);
    run(s, 1);
    expect(shipPose(s)).toMatchObject({ alt: 0, ramp: 1 });
  });

  it('이륙하면 램프가 올라가고 고도가 오른다', () => {
    const s = squadRun(quietBalance(noFire));
    queueCommand(s, { type: 'requestExtraction' });
    step(s);
    const lz = untilLanded(s);
    s.player.x = lz.x;
    s.player.y = lz.y;
    for (const m of s.squad) {
      m.x = lz.x;
      m.y = lz.y;
    }
    while (s.dropship!.phase === 'landed') step(s);
    run(s, BALANCE.dropship.takeoff - 0.1);
    const p = shipPose(s)!;
    expect(p.ramp).toBe(0);
    expect(p.alt).toBeGreaterThan(100);
  });
});
