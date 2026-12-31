// 챕터 4~7 전투 신호의 순간 연출: 보스 행동, 연결선 이어짐·끊김, 시민 발견·사망, 2부 전환.
// 계속 보이는 그림(연결선, 시민, 흰빛 막)은 chapterThreatsView.ts 가, 예고 구역은 hazardFx.ts 가 맡는다.
import type { Enemy, GameEvent, RunState } from '../../simulation/state';
import { COLORS } from '../../content/content';
import type { FxKit } from './kit';

/** 연결선 색 (chapterThreatsView 의 자홍과 같다) */
const LINK = '224, 92, 255';
const LINK_HEX = '#e05cff';
const PSI = '201, 139, 255';

type BossActionEvent = Extract<GameEvent, { type: 'bossAction' }>;

export function bossAction(kit: FxKit, ev: BossActionEvent, r: number): void {
  const { x, y } = ev;
  switch (ev.action) {
    case 'brood':
      // 감염체 체액을 터뜨리며 쏟아 낸다
      kit.ring(x, y, r * 1.8, 0.3, '217, 207, 174', 6);
      kit.burst(x, y, { n: 14, colors: ['#b8323c', '#d9cfae', '#7a2430'], speed: [90, 230], life: [0.3, 0.55], size: [4, 2], drag: 4, important: true });
      break;
    case 'volley':
      // 포격 발사: 등 위의 포구 화염과 연기
      kit.flash(x, y - r * 0.7, r * 0.5, 0.1, '#fff0c2');
      kit.burst(x, y - r * 0.7, { n: 10, colors: ['#ffb870', '#ffffff'], speed: [120, 280], life: [0.18, 0.34], angle: -Math.PI / 2, spread: 0.9, streak: 2, important: true });
      for (const dx of [-10, 10]) kit.smoke(x + dx, y - r * 0.8, 13, 0.7, '#6a6458', 0.4, dx * 2, -30);
      break;
    case 'link':
    case 'summon':
      kit.ring(x, y, r * 2.4, 0.4, LINK, 7);
      kit.later(0.1, () => kit.ring(x, y, r * 1.6, 0.32, '245, 220, 255', 3));
      break;
    case 'pulse':
    case 'ring':
      kit.flash(x, y, r * 0.6, 0.1, '#f0e1ff');
      kit.ring(x, y, r * 1.6, 0.3, PSI, 5);
      break;
    case 'ward':
      kit.flash(x, y, r * 1.2, 0.1, '#ffffff');
      kit.ring(x, y, r * 2, 0.35, '255, 255, 255', 7);
      break;
    // 준비 동작은 보스가 움직이는 동안 계속 보여야 해서 drawBossCharge 가 상태를 읽어 그린다
    case 'wardCharge':
    case 'ringCharge':
      break;
    case 'phase':
      kit.flash(x, y, r * 1.6, 0.14, '#ffffff');
      kit.ring(x, y, r * 5, 0.6, PSI, 11);
      kit.later(0.12, () => kit.ring(x, y, r * 3.4, 0.45, '255, 255, 255', 5));
      kit.burst(x, y, { n: 20, colors: ['#ffffff', '#c98bff', '#b4c0d0'], speed: [120, 320], life: [0.35, 0.65], size: [4, 2], streak: 1, important: true });
      kit.shake = Math.max(kit.shake, 0.2);
      break;
  }
}

function find(enemies: readonly Enemy[], id: number): Enemy | undefined {
  return enemies.find((e) => e.id === id);
}

export function linkFormed(kit: FxKit, enemies: readonly Enemy[], targetId: number): void {
  const t = find(enemies, targetId);
  if (t) kit.ring(t.x, t.y, t.radius * 2, 0.25, LINK, 4);
}

/** 연결이 끊김: 선이 있던 자리에 짧은 방전, 원천을 잡았으면 받던 적에서 크게 튄다 */
export function linkBroken(kit: FxKit, enemies: readonly Enemy[], ev: Extract<GameEvent, { type: 'linkBroken' }>): void {
  const s = find(enemies, ev.sourceId);
  const t = find(enemies, ev.targetId);
  if (s && t) kit.arc(s.x, s.y, t.x, t.y, 0.16, LINK_HEX);
  const at = t ?? s;
  if (!at) return;
  const strong = ev.cause === 'source';
  kit.burst(at.x, at.y, { n: strong ? 12 : 5, colors: [LINK_HEX, '#ffffff'], speed: [80, strong ? 260 : 140], life: [0.16, 0.36], streak: 2, important: strong });
  if (strong) kit.ring(at.x, at.y, at.radius * 2.4, 0.28, LINK, 6);
}

/** 시민: 발견은 초록 고리(아군이 됨), 사망은 흰 번쩍 고리와 옷 먼지. 피를 그리지 않는다 */
export function civilianFx(kit: FxKit, x: number, y: number, found: boolean): void {
  if (found) kit.ring(x, y, 34, 0.35, '108, 240, 138', 5);
  else {
    kit.flash(x, y, 16, 0.1, '#ffffff');
    kit.ring(x, y, 30, 0.4, '255, 255, 255', 4);
    kit.later(0.3, () => {
      // 쓰러진 자리에서 낮게 이는 먼지
      kit.smoke(x - 8, y + 14, 12, 0.8, '#8c877e', 0.35, -14, -6);
      kit.smoke(x + 8, y + 14, 12, 0.8, '#8c877e', 0.35, 14, -6);
      kit.burst(x, y + 12, { n: 6, colors: ['#b8b2a4', '#8c877e'], speed: [30, 90], life: [0.3, 0.55], size: [3, 2], drag: 4 });
    });
  }
}

/** 따라오던 시민이 맞았다: 흰 번쩍 고리와 옷에서 터는 먼지. 한 칸 남았으면 고리가 붉다 */
export function civilianHurtFx(kit: FxKit, x: number, y: number, hp: number): void {
  kit.flash(x, y, 12, 0.08, '#ffffff');
  kit.ring(x, y, 24, 0.3, hp <= 1 ? '255, 110, 120' : '255, 255, 255', 4);
  kit.burst(x, y, { n: 7, colors: ['#f1efe6', '#c9c4b6'], speed: [50, 150], life: [0.2, 0.4], size: [3, 2], drag: 4, important: true });
}

/** 2부 전환: 주재체가 쓰러진 자리에서 땅이 울린다 */
export function stageCleared(kit: FxKit, state: RunState | null): void {
  const b = state?.boss;
  kit.shake = Math.max(kit.shake, 0.25);
  if (b) for (const [t, r] of [[0.3, 6], [0.7, 9]] as const) kit.later(t, () => kit.ring(b.x, b.y, b.radius * r, 0.7, '180, 172, 158', 8));
}

/** 준비 동작이 진행된 정도 0~1 (순수 함수). 준비 중이 아니면 null */
export function chargeProgress(ai: Enemy['ai'], total: { ward: number; ring: number }): number | null {
  if (!ai?.charge || !(ai.chargeLeft && ai.chargeLeft > 0)) return null;
  return 1 - Math.min(1, ai.chargeLeft / total[ai.charge]);
}

/**
 * 보스 준비 동작 (강도 설정과 무관, 맨 위): 고리가 몸으로 조여든다.
 * 탄 고리 = 공격이라 붉은 예고색과 바깥을 향한 짧은 살, 흰빛 막 = 방어라 흰색
 */
export function drawBossCharge(ctx: CanvasRenderingContext2D, state: RunState): void {
  const b = state.boss;
  if (!b?.alive) return;
  const cfg = state.balance.chapterBosses;
  const k = chargeProgress(b.ai, { ward: cfg.overseer.wardCharge, ring: cfg.origin.ringCharge });
  if (k === null) return;
  const attack = b.ai?.charge === 'ring';
  const r = b.radius * (2.4 - 1.2 * k);
  ctx.save();
  ctx.beginPath();
  ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
  if (attack) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.moveTo(b.x + Math.cos(a) * (r + 6), b.y + Math.sin(a) * (r + 6));
      ctx.lineTo(b.x + Math.cos(a) * (r + 18), b.y + Math.sin(a) * (r + 18));
    }
  }
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = attack ? COLORS.telegraph : '#ffffff';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}
