// 표시용 문자열 데이터. 세계관 미확정 상태의 임시 이름이며, 주제 확정 시 이 파일만 교체한다.
import { BALANCE, type EnemyKind, type UpgradeId, type WeaponId } from './balance';

export const GAME_TITLE = 'Survivors Lab';
export const GAME_SUBTITLE = '프로토타입 v0.1 · 주제 미정';

export const ENEMY_NAMES: Record<EnemyKind | 'boss', string> = {
  chaser: '추격형',
  runner: '고속형',
  brute: '중장형',
  boss: '거대 개체',
};

export const UPGRADE_NAMES: Record<UpgradeId, string> = {
  projectile: '에너지 탄',
  orbit: '회전 칼날',
  pulse: '충격 파동',
  speed: '기동 강화',
  maxHp: '내구 강화',
  might: '출력 강화',
};

export function isWeapon(id: UpgradeId): id is WeaponId {
  return id === 'projectile' || id === 'orbit' || id === 'pulse';
}

/** 강화 카드에 표시할 효과 설명. level 은 강화 후 도달하는 레벨(1부터). */
export function describeUpgrade(id: UpgradeId, level: number): string {
  const i = level - 1;
  const w = BALANCE.weapons;
  const p = BALANCE.passives;
  switch (id) {
    case 'projectile':
      return `${w.projectile.cooldown}초마다 가장 가까운 적에게 발사 · 피해 ${w.projectile.damage[i]} · 사거리 ${w.projectile.range}`;
    case 'orbit':
      return `주위를 도는 칼날 ${w.orbit.blades[i]}개 · 피해 ${w.orbit.damage[i]} · 적마다 ${w.orbit.rehitInterval}초 간격`;
    case 'pulse':
      return `${w.pulse.cooldown}초마다 주변 파동 · 반경 ${w.pulse.radius[i]} · 피해 ${w.pulse.damage[i]}`;
    case 'speed':
      return `이동 속도 +${Math.round(p.speed.perLevel * 100)}% (합계 +${Math.round(p.speed.perLevel * 100 * level)}%)`;
    case 'maxHp':
      return `최대 HP +${p.maxHp.perLevel}, 현재 HP +${p.maxHp.perLevel} (합계 +${p.maxHp.perLevel * level})`;
    case 'might':
      return `모든 무기 피해 +${Math.round(p.might.perLevel * 100)}% (합계 +${Math.round(p.might.perLevel * 100 * level)}%)`;
  }
}

/** 고정된 시각 식별용 색상 (임시 도형 그래픽) */
export const COLORS = {
  background: '#11141b',
  grid: '#1c212c',
  player: '#5fd3ff',
  playerHurt: '#ffffff',
  chaser: '#e8635a',
  runner: '#f2b84b',
  brute: '#a46be0',
  boss: '#ff3d6e',
  xp: '#6cf08a',
  projectile: '#bff4ff',
  orbit: '#9fe3ff',
  pulse: '#7fd0ff',
  telegraph: '#ff3d6e',
};
