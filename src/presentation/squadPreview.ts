// 개발·E2E 전용: 분대 그래픽 미리보기용 표시 상태 (분대 시뮬레이션 연결 전 확인용). 검증 훅에서만 불러온다.
import type { SoldierDrawState } from './squadView';

/** (cx, cy) 주위에 병과 5종·무기 단계 3개·쓰러짐(출혈·위급·안정)·업기·전사를 모두 담은 분대 */
export function buildSquadPreview(cx: number, cy: number): SoldierDrawState[] {
  const base = {
    radius: 14,
    hp: 100,
    maxHp: 100,
    life: 'active' as const,
    faceX: 1,
    faceY: 0,
    moving: true,
    hitFlash: false,
    firing: false,
    carrying: false,
    carrierId: null,
    bleedLeft: 0,
    bleedMax: 40,
    stabilized: false,
    leader: false,
  };
  return [
    { ...base, id: 'p1', name: '한도윤', classId: 'assault', tier: 'conventional', x: cx - 40, y: cy - 30, leader: true, firing: true, aimX: 1, aimY: -0.2 },
    { ...base, id: 'p2', name: '마태오', classId: 'heavy', tier: 'laser', x: cx + 40, y: cy - 30, hp: 45, firing: true, aimX: 0.6, aimY: 0.8 },
    { ...base, id: 'p3', name: '서지아', classId: 'sniper', tier: 'pulse', x: cx - 40, y: cy + 34, hp: 20, faceX: -1, aimX: -1, aimY: 0.1, firing: true },
    { ...base, id: 'p4', name: '윤하린', classId: 'support', tier: 'laser', x: cx + 40, y: cy + 34, carrying: true, faceX: 0, faceY: 1, hp: 70 },
    { ...base, id: 'p5', name: '강민재', classId: 'rookie', tier: 'conventional', x: cx + 40, y: cy + 34, life: 'carried', carrierId: 'p4', hp: 0, bleedLeft: 27 },
    { ...base, id: 'p6', name: '오세린', classId: 'rookie', tier: 'conventional', x: cx - 150, y: cy + 10, life: 'downed', hp: 0, bleedLeft: 31, moving: false },
    { ...base, id: 'p7', name: '배준호', classId: 'assault', tier: 'pulse', x: cx + 150, y: cy - 10, life: 'downed', hp: 0, bleedLeft: 7, moving: false },
    { ...base, id: 'p8', name: '임가온', classId: 'sniper', tier: 'laser', x: cx + 10, y: cy + 130, life: 'downed', hp: 0, bleedLeft: 18, stabilized: true, moving: false },
    { ...base, id: 'p9', name: '문태경', classId: 'heavy', tier: 'conventional', x: cx - 130, y: cy - 110, life: 'dead', hp: 0, moving: false },
  ];
}
