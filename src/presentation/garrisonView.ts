// 기지 방어전의 아군 방어조 표시 (결정 83) [잠정]. 몸은 대원 그림(squadView)을 같이 쓰고, 플레이어 분대와 헷갈리지 않게
// 옅게 그리고 조 색의 발밑 고리와 머리 위 역삼각형을 붙인다. HP 막대는 다쳤을 때만, 탄약·이름은 보이지 않는다.
import { ALLY } from '../content/garrison';
import { garrisonCounts, type Ally } from '../simulation/garrison';
import type { RunState } from '../simulation/state';
import { formatClock } from './objectiveText';
import { drawSquadBodies, type SoldierDrawState } from './squadView';
import type { SpriteBank } from './sprites';

/** 조 색 (차례대로). 분대 카드의 병과 색·적의 붉은색과 겹치지 않는 색 */
export const GARRISON_COLORS = ['#4fe0c8', '#b79bff', '#ffd166'] as const;
const FIRE_FLASH_TICKS = 4;
const BODY_ALPHA = 0.8;

function drawState(state: RunState, a: Ally): SoldierDrawState {
  return {
    id: `ally-${a.id}`, name: '', classId: 'rookie', tier: 'conventional', x: a.x, y: a.y, radius: a.radius, hp: a.hp, maxHp: a.maxHp, life: a.state,
    faceX: a.faceX, faceY: a.faceY, aimX: a.faceX, aimY: a.faceY, moving: a.moving, hitFlash: a.invuln > ALLY.invulnTime - 0.1, firing: a.firedTick >= 0 && state.tick - a.firedTick < FIRE_FLASH_TICKS,
    carrying: false, carrierId: null, bleedLeft: a.state === 'downed' ? a.bleed : 0, bleedMax: ALLY.bleedTime, stabilized: a.stabilized, leader: false, armor: a.kind === 'reserve' ? 1 : 0,
  };
}

export function drawGarrison(ctx: CanvasRenderingContext2D, bank: SpriteBank | null, state: RunState, time: number, inView: (x: number, y: number, margin: number) => boolean): void {
  if (!state.garrison) return;
  const shown = state.garrison.groups.flatMap((g) => g.members.filter((a) => inView(a.x, a.y, 40)));
  if (shown.length === 0) return;
  ctx.save();
  ctx.lineWidth = 2;
  for (const a of shown) {
    if (a.state !== 'active') continue;
    ctx.strokeStyle = GARRISON_COLORS[a.group % GARRISON_COLORS.length];
    ctx.beginPath();
    ctx.ellipse(a.x, a.y + a.radius * 0.7, a.radius + 4, (a.radius + 4) * 0.45, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  // 몸은 옅게: 진하게 보이는 쪽이 내가 움직이는 분대다. drawSquadBodies 가 globalAlpha 를 1 로 되돌리므로 한 사람씩 그린다
  for (const a of shown.sort((p, q) => Number(p.state === 'active') - Number(q.state === 'active') || p.y - q.y)) {
    ctx.globalAlpha = a.state === 'dead' ? 1 : BODY_ALPHA;
    drawSquadBodies(ctx, bank, [drawState(state, a)], time);
  }
  ctx.globalAlpha = 1;
  for (const a of shown) {
    if (a.state === 'dead') continue;
    const top = a.y - a.radius - 16;
    ctx.fillStyle = GARRISON_COLORS[a.group % GARRISON_COLORS.length];
    if (a.state === 'active') {
      ctx.beginPath();
      ctx.moveTo(a.x - 5, top - 4);
      ctx.lineTo(a.x + 5, top - 4);
      ctx.lineTo(a.x, top + 3);
      ctx.fill();
    }
    // 다쳤으면 체력, 쓰러졌으면 남은 출혈 시간, 일으키는 중이면 그 진행
    const helping = a.state === 'downed' && a.reviveFor > 0;
    const k = a.state === 'active' ? a.hp / a.maxHp : helping ? a.reviveFor / ALLY.reviveTime : a.bleed / ALLY.bleedTime;
    if (a.state === 'active' && k >= 1) continue;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.fillRect(a.x - 13, top + 5, 26, 5);
    ctx.fillStyle = a.state === 'active' || helping ? '#6cf08a' : '#ff5d5d';
    ctx.fillRect(a.x - 12, top + 6, 24 * k, 3);
  }
}

/** 구역 지도의 아군 줄: 조 색으로 '경비 3/4'. 아직 오지 않은 조는 도착까지 남은 시간을 흐리게 */
export function drawGarrisonRow(ctx: CanvasRenderingContext2D, state: RunState, width: number, y: number): void {
  const counts = garrisonCounts(state);
  counts.forEach((c, i) => {
    ctx.fillStyle = c.arrived && c.active > 0 ? GARRISON_COLORS[i % GARRISON_COLORS.length] : '#8d96a5';
    ctx.textAlign = i === 0 ? 'left' : i === counts.length - 1 ? 'right' : 'center';
    ctx.fillText(`${c.name.replace(/조$/, '')} ${c.arrived ? `${c.active}/${c.total}` : formatClock(Math.ceil(c.eta))}`, (width * i) / Math.max(1, counts.length - 1), y);
  });
}
