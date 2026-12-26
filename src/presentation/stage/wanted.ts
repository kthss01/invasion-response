// 그려야 할 장면의 id 를 자료에서 센다. 시험과 확인표가 "아직 그리지 않은 장면"을 찾는 데 쓴다.
import { ABILITIES, type CombatClassId } from '../../content/classes';
import { COMMAND_ORDER_LIST } from '../../content/commandOrders';
import { ITEMS } from '../../content/items';
import { LINE_MASTERY } from '../../content/lineMastery';
import { MECH_ABILITIES } from '../../content/mech';
import { PSI_ABILITIES } from '../../content/psi';
import { TRAINING_PROJECTS } from '../../content/research';
import { SQUAD_SPECIALTY_IDS } from '../../content/squadSpecialties';
import type { SceneGroup } from './stage';

/** 능력 자료에 없는 기갑병의 타고난 무장: 기관포 (막아서기는 능력 자료에 있다) */
export const MECH_INNATE_SCENES = ['mech_gun'] as const;

/** 갈래 전문화 장면의 id: 병과와 갈래 번호(CLASS_LINES 순서) */
export const masterySceneId = (classId: CombatClassId, line: 0 | 1): string => `mastery_${classId}_${line}`;

/** 소형 장비 장면의 id (장비를 고르는 화면의 "언제 쓰나" 그림) */
export const gearSceneId = (itemId: string): string => `gear_${itemId}`;

/** 묶음에 있어야 할 장면 id (소형 장비 24, 병과 능력 91, 기갑 15, 감응 6, 분대 6, 명령 9, 훈련 6, 갈래 전문화 14) */
export function wantedSceneIds(group: SceneGroup): string[] {
  switch (group) {
    case 'mastery':
      return (Object.keys(LINE_MASTERY) as CombatClassId[]).flatMap((classId) => [masterySceneId(classId, 0), masterySceneId(classId, 1)]);
    case 'mech':
      return [...MECH_INNATE_SCENES, ...MECH_ABILITIES.map((a) => a.id)];
    case 'psi':
      return PSI_ABILITIES.map((a) => a.id);
    case 'squad':
      return SQUAD_SPECIALTY_IDS.map((id) => `squad_${id}`);
    case 'command':
      return COMMAND_ORDER_LIST.map((o) => o.id);
    case 'gear':
      return ITEMS.filter((i) => i.slot === 'item').map((i) => gearSceneId(i.id));
    case 'training':
      return TRAINING_PROJECTS.map((p) => p.id);
    default:
      return ABILITIES.filter((a) => a.classId === group).map((a) => a.id);
  }
}
