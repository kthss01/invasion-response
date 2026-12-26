// 고정 스텝 시뮬레이션의 진입점. 시스템 실행 순서를 이 파일 한 곳에서 관리한다.
import { separateEnemies } from './separation';
import { normalizeInput } from '../core/math';
import {
  applyContactDamage,
  countNormalAlive,
  moveEnemies,
  rebuildHash,
  updateCommanders,
  updateSpawning,
} from './enemies';
import { updateAbilities } from './abilities';
import { updateClassActs } from './classActs';
import { updateGel } from './gel';
import { updateGenes } from './genes';
import { updateLoot } from './loot';
import { checkOutcome, updateBoss, updateBossSpawn } from './boss';
import { updateObjective, updateObjectiveSpawn, updateRadio } from './objectives';
import { updateBossRelief } from './bossRelief';
import { updateBystanders } from './bystanders';
import { applyCommands } from './commands';
import { updateDropship } from './dropship';
import { updateCells } from './healthCells';
import { updateGear, updateGearField } from './gear';
import { updateItems } from './items';
import { updateCommand } from './commandOrder';
import { updateMechs } from './mech';
import { updateEnemyShots, updateRangedEnemies } from './ranged';
import { updateChapterThreats } from './chapterThreats';
import { updateRival } from './rival/cell';
import { updatePsi, updatePsiEnemies } from './psi';
import { squadSpeed, syncAnchor, updateSquadMovement, updateSquadStatus } from './squad';
import { ticksPerSecond, type RunState } from './state';
import { updatePaths } from './walls';
import { updateDefendSpawn } from './defend';
import { openTacticChoice, updateShift } from './shift';
import { updateSquadSkill } from './squadSkill';
import { updateGarrison } from './garrison';
import { updateWeapons } from './weapons';

/** 이동 입력 설정 (대각선은 길이 1로 보정) */
export function setMoveInput(state: RunState, x: number, y: number): void {
  const v = normalizeInput(x, y);
  state.moveX = v.x;
  state.moveY = v.y;
}

/** 분대 이동 속도 (이전 이름 호환) */
export function playerSpeed(state: RunState): number {
  return squadSpeed(state);
}

function compact(state: RunState): void {
  state.enemies = state.enemies.filter((e) => e.alive);
  state.projectiles = state.projectiles.filter((p) => p.alive);
  state.enemyShots = state.enemyShots.filter((s) => s.alive);
  state.loot.drops = state.loot.drops.filter((d) => d.alive);
}

/**
 * 시뮬레이션을 고정 1틱(1/60초) 진행한다. 'playing' 단계에서만 진행되며,
 * 레벨업 선택 중이거나 종료된 런은 시간·적·무기·충돌이 모두 멈춘다.
 *
 * 처리 순서: 시간 → 무전 → 명령 적용 → 소형 장비 진행 → 분대 이동 → 일반 적 생성 → 보스 생성 → 목표 개체 생성 → (실내) 길 → 적·보스 이동
 * → 원거리 조준·발사 → 연결체·구역 피해 → 겹침 해소 → 공간 해시 → 능력 발동(07) → 지휘 명령·분대 스킬(18) → 대원 무기·능력 사격·발사체·장치 → 접촉 피해 → 적 탄
 * → 쓰러짐·업기·출혈 → 전리품 줍기 → 공생 겔 통 → 목표 진행 → 수송기(호출·착륙·탑승·이륙) → 정리 → 승패 판정
 */
export function step(state: RunState): void {
  if (state.phase !== 'playing') return;
  const dt = state.balance.run.fixedDt;
  state.tick += 1;
  state.time = state.tick / ticksPerSecond(state.balance);
  const lootAtStart = state.loot.drops.length; // 이번 틱에 새로 떨어진 전리품은 다음 틱부터 줍는다

  updateRadio(state);
  applyCommands(state); // 플레이어 명령 (탈출 요청·소형 장비), 결정적 입력
  updateItems(state, dt);
  updateSquadMovement(state, dt);
  updateDefendSpawn(state); // 기지 방어전: 침입 지점을 여닫고 적의 목적지를 정한다
  updateSpawning(state, dt);
  updateCommanders(state);
  updateBossSpawn(state);
  updateObjectiveSpawn(state);
  updatePaths(state); // 실내 맵의 길 (분대가 다른 칸으로 갔거나 문이 바뀌었을 때만 계산)
  moveEnemies(state, dt);
  updatePsiEnemies(state, dt); // 공포로 도망치거나 지배된 적 (감응병이 있을 때만)
  updateRival(state, dt); // 응답회 조 행동 (테스트 모드 전용)
  updateBoss(state, dt);
  updateGearField(state, dt); // 전개 장갑판에 막히는 무리, 번식 억제제 구름
  updateRangedEnemies(state, dt);
  updateChapterThreats(state, dt); // 연결체·예고 구역 피해 (챕터 4~7)
  separateEnemies(state);
  rebuildHash(state);
  updateBystanders(state, dt); // 전장의 일반인 (켠 런만, 결정 85)
  updateAbilities(state, dt);
  updateCells(state, dt); // 체력 칸 규칙 (켜진 런만)
  updateGear(state, dt); // 개인 보호막·호흡 보호구·수리 드론 (든 대원만)
  updatePsi(state, dt); // 감응 능력 (감응병이 있을 때만)
  updateMechs(state, dt); // 기갑병 슈트 능력 (기갑병이 있을 때만)
  updateCommand(state, dt); // 장교의 지휘 명령과 승계 (켠 런만)
  updateClassActs(state, dt); // 병과 능력의 새 행동: 잇달아 쏘기, 유탄과 미사일, 포탑, 드론 (19 문서 2.3)
  updateSquadSkill(state, dt); // 분대 고유 스킬 (특기를 들고 나온 런만)
  updateGarrison(state, dt); // 기지 방어전의 아군 방어조 (있을 때만)
  updateWeapons(state, dt);
  applyContactDamage(state);
  updateEnemyShots(state, dt);
  updateSquadStatus(state, dt);
  updateGenes(state, dt); // 유전자 강화: 예비 심장·재생 골수 (가진 대원만)
  updateLoot(state, dt, lootAtStart);
  updateGel(state); // 공생 겔 통 (launch.gelCans 가 있을 때만)
  updateShift(state, dt); // 뱀서 전환: 연쇄 폭발·조각 줍기·분대 레벨
  updateObjective(state);
  updateBossRelief(state); // 적 떼 속의 보스전 (뱀서 전환, 결정 98)
  updateDropship(state);
  compact(state);
  syncAnchor(state);

  const alive = countNormalAlive(state);
  if (alive > state.stats.peakEnemies) state.stats.peakEnemies = alive;

  // 지상 작전에는 런 안 레벨업·카드가 없다(결정 26). 진급은 미션 후 메타가 한다.
  checkOutcome(state);
  openTacticChoice(state); // 뱀서 전환: 전술 고르기 (고를 때까지 멈춘다)
}
