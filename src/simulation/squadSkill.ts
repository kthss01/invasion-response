// 분대 고유 스킬 (docs/design/18-identity-overhaul.md 2절). 수치는 content/squadSpecialties.ts SQUAD_SKILL [잠정].
// RunLaunch.squadPlan 이 있고 뱀서 전환이 켜진 런에서만 state.squadSkill 이 생긴다. 없으면 이 파일의 함수는 아무것도 바꾸지 않는다.
// 스킬마다 나가는 때가 다르다. 난수를 쓰지 않는다 (자리와 표적은 적의 배치에서 정한다). 처치는 대원의 기록에 넣지 않는다 (일제 사격만 대원의 탄이다).
import { squadPerks } from '../content/squadLevels';
import { SQUAD_SKILL, findSquadSpecialty, type SquadSkillRank, type SquadSpecialtyId } from '../content/squadSpecialties';
import type { Enemy, RunState } from './state';

/** 공병의 지뢰 고리에 묻힌 지뢰 */
export interface SquadMine {
  x: number;
  y: number;
  /** 0 이 되면 밟는 적에게 터진다(초) */
  arm: number;
  /** 저절로 사라질 때까지(초) */
  left: number;
  /** 고리에서의 자리 (0 = 위쪽부터 시계 방향) */
  slot: number;
  /** 옆 지뢰가 터져 이어 터지기까지 남은 시간(초). -1 이면 기다리지 않는다 */
  fuse: number;
}

/** 고유 스킬 진행 상태 (표시층은 읽기만 한다) */
export interface SquadSkillRun {
  id: SquadSpecialtyId;
  rank: SquadSkillRank;
  /** 다시 나갈 때까지 남은 시간과 전체 시간(초). 남은 시간이 0 이면 조건이 맞기를 기다린다 */
  cooldownLeft: number;
  cooldownMax: number;
  /** 이번 작전에서 나간 횟수 */
  uses: number;
  /** 바닥에 묻힌 지뢰 고리 (공병) */
  mines: SquadMine[];
  /** 진행 중인 일제 사격 (사격 통제). 아니면 null */
  volley: { target: Enemy; shot: number; of: number; timer: number } | null;

  // ─── 아래는 규칙 내부용 ───
  /** 분대 레벨이 올랐거나(전격) 대원이 다쳤다(빙결). 다음 판정에서 쓴다 */
  pending: boolean;
  /** 조건을 다시 볼 때까지 남은 시간(초) */
  checkLeft: number;
}

export type SquadSkillEvent =
  /** 고유 스킬이 나갔다. (x, y) = 분대 중심, (tx, ty) = 향한 곳(탄막의 끝, 돌파구의 끝, 일제 사격의 표적. 그 밖은 분대 중심), radius = 닿는 반경(없으면 0) */
  | { type: 'squadSkill'; id: SquadSpecialtyId; rank: SquadSkillRank; x: number; y: number; tx: number; ty: number; radius: number }
  /** 돌파구의 쐐기 충격 하나: (x, y)에서 (dirX, dirY) 쪽으로 length 만큼, 폭 width */
  | { type: 'squadWave'; x: number; y: number; dirX: number; dirY: number; length: number; width: number }
  /** 방전 폭풍의 번개 한 줄기 (points = x, y 를 차례로) */
  | { type: 'squadArc'; points: number[] }
  /** 일제 사격 한 번: of 번 가운데 shot 번째(1부터) */
  | { type: 'squadVolley'; tx: number; ty: number; shot: number; of: number };

export function createSquadSkill(state: RunState): SquadSkillRun | null {
  const plan = state.launch.squadPlan;
  const def = plan && state.shift?.levels ? findSquadSpecialty(plan.specialty) : undefined;
  if (!plan || !def) return null;
  const perks = squadPerks(plan.level);
  const cfg = SQUAD_SKILL[def.id];
  return {
    id: def.id,
    rank: perks.skillRank,
    cooldownLeft: 'firstSec' in cfg ? cfg.firstSec : 0,
    cooldownMax: def.skill.cooldownSec * perks.cooldownMul,
    uses: 0,
    mines: [],
    volley: null,
    pending: false,
    checkLeft: 0,
  };
}

/** 매 틱 한 번 (능력 뒤, 무기 앞) */
export function updateSquadSkill(state: RunState, dt: number): void {
  if (!state.squadSkill || dt <= 0) return;
}

/** 분대 레벨이 올랐다 (shift.ts) */
export function onSkillLevelUp(state: RunState): void {
  if (state.squadSkill?.id === 'storm') state.squadSkill.pending = true;
}

/** 대원의 칸이 닳거나 보호막이 깨졌다 (healthCells.ts, squad.ts) */
export function onSkillHurt(state: RunState): void {
  if (state.squadSkill?.id === 'frost') state.squadSkill.pending = true;
}

/** 긴급 냉각에 언 적이 받는 피해 배율 (abilities.ts enemyDamageTakenMul) */
export function skillDamageMul(e: Enemy): number {
  return (e.fx?.frostLeft ?? 0) > 0 ? SQUAD_SKILL.frost.damageTaken : 1;
}
