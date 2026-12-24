// 전술 행동 확장 (분대 설계 12.1 수송기 탈출, 12.4 아이템 사용 버튼): 명령 큐·소형 장비·결정성.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { applyCommands, queueCommand, type RunCommand } from '../src/simulation/commands';
import { dropshipEta, dropshipWaitLeft } from '../src/simulation/dropship';
import { itemBlockReason, itemSlots, medkitPatient } from '../src/simulation/items';
import { setMoveInput, step } from '../src/simulation/simulation';
import { damageSoldier } from '../src/simulation/squad';
import { createRunState, type RunState } from '../src/simulation/state';
import { addEnemy, DT, noFire, quietBalance, run, soldier, squadRun, untilLanded } from './helpers';

const HZ = 60;
const kit = (items: string[]) => ({ weaponTier: 'conventional' as const, armor: 'armor_basic', items });

describe('명령 큐 (결정적 입력)', () => {
  it('명령은 큐에 들어갔다가 다음 틱 시작에 적용되고 기록된다', () => {
    const s = squadRun(quietBalance(noFire));
    queueCommand(s, { type: 'requestExtraction' });
    expect(s.dropship).toBeNull();
    step(s);
    expect(s.dropship?.cause).toBe('abort');
    expect(s.commandLog).toEqual([{ tick: 1, cmd: { type: 'requestExtraction' } }]);
    expect(s.commands).toEqual([]);
  });

  it('같은 시드 + 같은 (틱, 명령) 기록이면 같은 결과 (리플레이)', () => {
    const play = (log: { tick: number; cmd: RunCommand }[] | null): RunState => {
      const s = createRunState(9, BALANCE, CHAPTERS[0]);
      for (const m of s.squad) {
        m.hp = m.maxHp = 1e6;
        m.loadout.items = ['grenade', 'medkit'];
        m.itemCooldowns = { grenade: { left: 0, max: 0 }, medkit: { left: 0, max: 0 } };
      }
      for (let i = 0; i < 40 * HZ; i++) {
        setMoveInput(s, Math.cos(i / 200), Math.sin(i / 300));
        if (log) {
          for (const e of log) if (e.tick === s.tick + 1) queueCommand(s, e.cmd);
        } else if (i === 600) {
          queueCommand(s, { type: 'useItem', soldier: s.squad[0].id, slot: 0, target: null });
          queueCommand(s, { type: 'useItem', soldier: s.squad[1].id, slot: 0, target: { x: s.player.x + 100, y: s.player.y } });
        } else if (i === 900) queueCommand(s, { type: 'requestExtraction' });
        step(s);
      }
      return s;
    };
    const a = play(null);
    const b = play(a.commandLog);
    expect(a.commandLog.length).toBe(3);
    expect(b.commandLog).toEqual(a.commandLog);
    const sig = (s: RunState) => JSON.stringify([s.tick, s.kills, s.enemies.length, s.squad.map((m) => [m.x, m.y, m.hp, m.itemCooldowns]), s.dropship]);
    expect(sig(b)).toBe(sig(a));
  });

  it('끝난 런에는 명령이 들어가지 않는다', () => {
    const s = squadRun(quietBalance(noFire));
    s.outcome = { result: 'defeat', reason: 'death' };
    queueCommand(s, { type: 'requestExtraction' });
    applyCommands(s);
    expect(s.commandLog).toEqual([]);
  });
});

describe('수송기 표시용 값', () => {
  it('도착 카운트다운과 탑승 대기 남은 시간', () => {
    const s = squadRun(quietBalance(noFire));
    queueCommand(s, { type: 'requestExtraction' });
    step(s);
    expect(dropshipEta(s)).toBeCloseTo(BALANCE.dropship.requestArrive, 6);
    run(s, 10);
    expect(dropshipEta(s)).toBeCloseTo(BALANCE.dropship.requestArrive - 10, 6);
    untilLanded(s);
    expect(dropshipEta(s)).toBe(0);
    expect(dropshipWaitLeft(s)).toBeCloseTo(BALANCE.dropship.wait, 6);
  });

  it('도착 30초·10초 전과 착륙 때 무전을 보낸다', () => {
    const s = squadRun(quietBalance(noFire));
    queueCommand(s, { type: 'requestExtraction' });
    untilLandedFrom(s);
    const texts = s.radio.log.map((r) => r.text);
    expect(texts.some((t) => t.includes('30초 전'))).toBe(true);
    expect(texts.some((t) => t.includes('10초 전'))).toBe(true);
    expect(texts.some((t) => t.includes('램프 개방'))).toBe(true);
  });
});

function untilLandedFrom(s: RunState): void {
  step(s);
  untilLanded(s);
}

describe('아이템 바 칸 (12.4)', () => {
  it('소모형 장비만 칸이 되고, 조준경 같은 상시 효과는 칸이 없다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ loadout: kit(['scope', 'grenade', 'medkit']) })]);
    expect(itemSlots(s.squad[0]).map((x) => [x.slot, x.itemId, x.kind])).toEqual([
      [0, 'grenade', 'throw'],
      [1, 'medkit', 'medkit'],
    ]);
  });

  it('사용 불가 사유: 쓰러짐·업는 중·재사용 대기·대상 없음·칸 없음', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a', loadout: kit(['medkit', 'stun_device']) }), soldier({ id: 'b' })]);
    const [a, b] = s.squad;
    expect(itemBlockReason(s, a, 0)).toBe('noTarget'); // 다친 아군이 없다
    expect(itemBlockReason(s, a, 1)).toBe('noTarget'); // 제압할 생포 대상이 없다
    expect(itemBlockReason(s, a, 2)).toBe('noSlot');
    b.hp = 50;
    expect(itemBlockReason(s, a, 0)).toBeNull();
    a.carrying = 1;
    expect(itemBlockReason(s, a, 0)).toBe('carrying');
    a.carrying = -1;
    a.itemCooldowns.medkit.left = 5;
    expect(itemBlockReason(s, a, 0)).toBe('cooldown');
    a.itemCooldowns.medkit.left = 0;
    a.state = 'downed';
    expect(itemBlockReason(s, a, 0)).toBe('down');
  });

  it('투척형은 지점을 찍으면 적이 없어도 던질 수 있고, 자동(대상 없음)은 사거리 안 적이 있어야 한다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ loadout: kit(['grenade']) })]);
    const m = s.squad[0];
    expect(itemBlockReason(s, m, 0, false)).toBeNull();
    expect(itemBlockReason(s, m, 0, true)).toBe('noTarget');
  });
});

describe('구급 키트 (12.4)', () => {
  it('가장 위급한 아군: 쓰러진 대원 > HP 비율 최저', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a', loadout: kit(['medkit']) }), soldier({ id: 'b' }), soldier({ id: 'c' })]);
    const [a, b, c] = s.squad;
    b.hp = 30;
    c.hp = 60;
    expect(medkitPatient(s, a)).toBe(b);
    damageSoldier(s, c, 1e9);
    expect(medkitPatient(s, a)).toBe(c);
  });

  it('대상에게 달려가 닿으면 1.2초 처치하고, 그동안은 쏘지 않는다. 서 있는 대원은 최대 HP 절반 회복', () => {
    const s = squadRun(quietBalance(), [soldier({ id: 'a', loadout: kit(['medkit']) }), soldier({ id: 'b' })]);
    const [a, b] = s.squad;
    b.hp = 20;
    // 대형에서 멀리 떨어진 b (대형 이동은 앵커를 따라오므로 b 를 다시 둔다)
    queueCommand(s, { type: 'useItem', soldier: 'a', slot: 0, target: null });
    step(s);
    expect(a.itemAction?.phase).toBe('move');
    let treatStart = -1;
    for (let i = 0; i < 4 * HZ && a.itemAction; i++) {
      step(s);
      if (treatStart < 0 && a.itemAction?.phase === 'treat') {
        treatStart = s.tick;
        expect(a.itemBusy).toBeGreaterThan(0);
        // 처치 중 적이 나타나도 쏘지 않는다
        addEnemy(s, 'chaser', a.x + 60, a.y).speed = 0;
        const fired = a.shotsFired;
        step(s);
        expect(a.shotsFired).toBe(fired);
      }
    }
    expect(treatStart).toBeGreaterThan(0);
    expect(a.itemAction).toBeNull();
    expect(b.hp).toBe(20 + b.maxHp * BALANCE.items.medkitHealFrac);
    expect(a.itemCooldowns.medkit.left).toBeGreaterThan(50); // 처치를 마친 때부터 돈다
    expect(s.events.some((e) => e.type === 'itemUsed' && e.itemId === 'medkit')).toBe(true);
  });

  it('쓰러진 대원을 안정화하고, 대상이 사라지면 키트를 쓰지 않고 취소한다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a', loadout: kit(['medkit']) }), soldier({ id: 'b' })]);
    const [a, b] = s.squad;
    damageSoldier(s, b, 1e9);
    queueCommand(s, { type: 'useItem', soldier: 'a', slot: 0, target: null });
    run(s, 3);
    expect(b.stabilized).toBe(true);
    expect(a.itemCooldowns.medkit.left).toBeGreaterThan(50);

    const t = squadRun(quietBalance(noFire), [soldier({ id: 'a', loadout: kit(['medkit']) }), soldier({ id: 'b' })]);
    t.squad[1].hp = 50;
    queueCommand(t, { type: 'useItem', soldier: 'a', slot: 0, target: null });
    step(t);
    t.squad[1].hp = t.squad[1].maxHp; // 다른 수단으로 회복됨
    t.events.length = 0;
    step(t);
    expect(t.squad[0].itemAction).toBeNull();
    expect(t.squad[0].itemCooldowns.medkit.left).toBe(0);
    expect(t.events.find((e) => e.type === 'itemFailed')).toMatchObject({ reason: 'noTarget' });
  });
});

describe('그 밖의 소형 장비', () => {
  it('은폐 연막탄은 찍은 자리에 연막을 깔고, 전투 자극제는 잠시 무적', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a', loadout: kit(['stealth_smoke', 'combat_stim']) })]);
    const a = s.squad[0];
    queueCommand(s, { type: 'useItem', soldier: 'a', slot: 0, target: { x: a.x + 100, y: a.y } });
    step(s);
    expect(s.squadFx.smokes.length).toBe(1);
    expect(s.squadFx.smokes[0]).toMatchObject({ radius: BALANCE.items.smokeRadius, reduction: BALANCE.items.smokeReduction });
    run(s, 1); // 투척 사격 정지 시간이 지난 뒤
    queueCommand(s, { type: 'useItem', soldier: 'a', slot: 1, target: null });
    step(s);
    expect(a.invuln).toBeCloseTo(BALANCE.items.stimInvuln - DT, 6);
    expect(a.itemCooldowns.combat_stim.left).toBeGreaterThan(70);
  });

  it('투척 직후 사격 정지 시간 동안은 다른 장비를 쓸 수 없다(busy)', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a', loadout: kit(['grenade', 'combat_stim']) })]);
    queueCommand(s, { type: 'useItem', soldier: 'a', slot: 0, target: { x: 100, y: 0 } });
    queueCommand(s, { type: 'useItem', soldier: 'a', slot: 1, target: null });
    step(s);
    expect(s.events.find((e) => e.type === 'itemFailed')).toMatchObject({ slot: 1, reason: 'busy' });
  });
});
