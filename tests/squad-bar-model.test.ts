// 분대 초상화 HUD 뷰 모델(squadBarModel) 단위 테스트: 계급 = 레벨, 분대장, 쓰러짐·업힘·전사, 능력 쿨다운, 장비 횟수, 장전 선택적 읽기.
import { describe, expect, it } from 'vitest';
import { squadBarModel } from '../src/presentation/hud/squadBarModel';
import { readAmmo } from '../src/presentation/squadPoseInput';
import { quietBalance, soldier, squadRun } from './helpers';

function run() {
  return squadRun(quietBalance(), [
    soldier({ id: 'a', name: '가', classId: 'heavy', rank: 2, abilities: ['heavy_wide_blast'], items: ['grenade'] }),
    soldier({ id: 'b', name: '나', classId: 'support', rank: 5 }),
    soldier({ id: 'c', name: '다', classId: 'sniper', rank: 3, abilities: ['sniper_pierce', 'sniper_far_sight', 'sniper_steady_hand', 'sniper_priority', 'sniper_twin_shot'] }),
  ]);
}

describe('분대 HUD 뷰 모델', () => {
  it('대원마다 카드: 계급명·병과·처치 수, 분대장은 가장 높은 계급', () => {
    const m = squadBarModel(run());
    expect(m.map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(m[0].rankName).toBe('상병');
    expect(m[1].officer).toBe(true);
    expect(m.map((x) => x.leader)).toEqual([false, true, false]);
    expect(m[0].kills).toBe(0);
  });

  it('쿨다운 행동이 첫 능력 아이콘이고 준비 비율 0~1, 능력은 최대 4개', () => {
    const st = run();
    const heavy = st.squad[0];
    heavy.kitTimer = st.balance.classKits.rocket.interval / 2;
    const m = squadBarModel(st);
    expect(m[0].abilities[0].id).toBe('kit_rocket');
    expect(m[0].abilities[0].ready).toBeCloseTo(0.5);
    expect(m[0].abilities[1].ready).toBeNull();
    expect(m[2].abilities).toHaveLength(4);
    expect(m[1].abilities[0].id).toBe('kit_heal');
  });

  it('소형 장비 남은 횟수', () => {
    const m = squadBarModel(run());
    expect(m[0].items).toEqual([{ id: 'grenade', name: '수류탄', uses: 2 }]);
  });

  it('쓰러짐·업힘·전사 상태와 업은 대원 이름, 분대장이 쓰러지면 다음 계급으로', () => {
    const st = run();
    const [a, b] = st.squad;
    b.state = 'carried';
    b.carriedBy = 0;
    b.bleed = 21.4;
    a.carrying = 1;
    st.squad[2].state = 'dead';
    const m = squadBarModel(st);
    expect(m[1].life).toBe('carried');
    expect(m[1].carrierName).toBe('가');
    expect(m[0].carryingName).toBe('나');
    expect(m[1].bleedLeft).toBeCloseTo(21.4);
    expect(m[2].life).toBe('dead');
    // 업힌 분대장(중위)은 여전히 분대장 계산에 들어간다(squadDraw 와 같은 규칙)
    expect(m[1].leader).toBe(true);
  });

  it('장전 필드가 없으면 탄창 표시는 null, 있으면 비율·장전 진행', () => {
    const st = run();
    expect(readAmmo({ ...st.squad[0], ammo: undefined } as unknown as (typeof st.squad)[0])).toBeNull(); // 시뮬레이션에 장전 필드가 생겨(작업 A) 없는 경우를 직접 만든다
    Object.assign(st.squad[0], { ammo: 12, magazine: 100, reloadLeft: 0, reloadTime: 0 });
    expect(readAmmo(st.squad[0])).toEqual({ ammo: 12, magazine: 100, reload: null });
    Object.assign(st.squad[0], { ammo: 0, reloadLeft: 1, reloadTime: 4 });
    expect(readAmmo(st.squad[0])?.reload).toBeCloseTo(0.75);
  });
});
