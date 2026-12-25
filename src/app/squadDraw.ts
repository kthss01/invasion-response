// 분대 시뮬레이션 상태(작업 A) → 분대 그리기 상태(작업 C, squadView.ts) 변환. 표시 전용이며 상태를 바꾸지 않는다.
import type { RunState } from '../simulation/state';
import type { SoldierDrawState } from '../presentation/squadView';
import { cellViewOf } from '../presentation/cellsView';
import { readAmmo } from '../presentation/squadPoseInput';
import { hasAbility } from '../simulation/abilities';
import { commandingIndex } from '../simulation/commandOrder';
import { soldierBuffs } from '../presentation/squadBuffs';
import { armorTierOf } from '../presentation/soldier/armorLook';
import { officerGrade } from '../presentation/soldier/officerLook';
import { soldierActOf } from '../presentation/soldier/soldierActs';
import { mechDrawOf, marksOf } from '../presentation/enhanced/sources';

/** 발사 후 총구 섬광을 보이는 틱 수 */
const FIRE_FLASH_TICKS = 4;
/** 피격 번쩍임: 무적 시작 후 이 시간(초) 동안 */
const HIT_FLASH = 0.1;

export function squadDrawStates(state: RunState): SoldierDrawState[] {
  const moving = state.moveX !== 0 || state.moveY !== 0;
  const invulnTime = state.balance.squad.invulnTime;
  const leader = commandingIndex(state); // 지금 지휘하는 장교 (분대장, 쓰러지면 지휘 대행. 없으면 -1)
  const out: SoldierDrawState[] = [];
  const auraRadius = state.balance.squad.fieldCommand.radius; // 야전 지휘 반경 (12.10)
  for (const m of state.squad) {
    const ammo = readAmmo(m, state.balance); // 발밑 탄약 칸·장전 표시 (분대 설계 3.5)
    const act = soldierActOf(m.index, state.time); // 투척·치료·피격·탑승 동작 (결정 57)
    // 탈출한 대원은 그리지 않는다(막 탑승한 대원만 오르는 모습). 전사자는 시신·인식표로 그린다(작업 C)
    if (m.state === 'extracted' && act?.kind !== 'board') continue;
    const mech = mechDrawOf(m); // 슈트를 입은 기갑병 (강화 병사 09)
    const carrier = m.carriedBy >= 0 ? state.squad[m.carriedBy] : null;
    out.push({
      id: m.id,
      name: m.name,
      classId: m.classId,
      tier: m.tier,
      x: m.x,
      y: m.y,
      radius: m.radius,
      hp: m.hp,
      maxHp: m.maxHp,
      cells: cellViewOf(m, state.time), // 체력 칸 규칙 (설계 17). 꺼진 런이면 null
      life: m.state === 'extracted' ? 'boarding' : m.state,
      faceX: m.faceX,
      faceY: m.faceY,
      aimX: m.faceX,
      aimY: m.faceY,
      moving: moving && m.state === 'active',
      hitFlash: m.invuln > 0 && m.invuln > (m.cells ? m.cells.invulnFull : invulnTime * m.mods.invulnMul) - HIT_FLASH,
      invulnerable: m.invuln > 0,
      firing: m.firedTick >= 0 && state.tick - m.firedTick < FIRE_FLASH_TICKS,
      carrying: m.carrying >= 0,
      carrierId: carrier ? carrier.id : null,
      bleedLeft: m.state === 'downed' || m.state === 'carried' ? m.bleed : 0,
      bleedMax: m.bleedMax,
      stabilized: m.stabilized,
      leader: m.index === leader,
      ...(m.index === leader && state.command?.acting ? { acting: true } : {}),
      gun: m.gun,
      spin: m.spin, // 기관총 예열 (12.8)
      armor: armorTierOf(m.loadout.armor), // 방어구 겉모습 (결정 57)
      act,
      healing: m.itemAction?.phase === 'treat',
      // 의무병 야전 지휘 오라 (결정 45, 12.10): 시뮬레이션 판정을 그대로 읽는다
      auraRadius: m.state === 'active' && hasAbility(m, 'support_field_command') ? auraRadius : 0,
      buffs: soldierBuffs(state, m), // 야전 지휘·전투 자극제·사기 진작 (시뮬레이션 판정, 12.10)
      ...(mech ? { mech } : {}),
      gene: marksOf(m, state)?.gene,
      officer: officerGrade(m.rank),
      psi: marksOf(m, state)?.psi,
      ...(ammo ? { ammo: ammo.ammo, magazine: ammo.magazine, reload: ammo.reload, perShell: ammo.perShell, reloadStep: ammo.step, pips: ammo.pips, filled: ammo.filled, ammoState: ammo.state } : {}),
    });
  }
  return out;
}
