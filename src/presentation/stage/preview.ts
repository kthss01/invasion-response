// 장면 확인표 (scripts/stage-sheet.mjs 가 브라우저에서 연다). 게임에는 들어가지 않는다.
// 장면마다 네 순간(시작, 가운데, 멈춘 그림, 끝)을 2배로 나란히 그리고 id·이름·설명을 적는다.
import { withCellText } from '../../content/cellText';
import { findAbility, type CombatClassId } from '../../content/classes';
import { LINE_MASTERY } from '../../content/lineMastery';
import { findCommandOrder } from '../../content/commandOrders';
import { findItem } from '../../content/items';
import { findMechAbility } from '../../content/mech';
import { findPsiAbility } from '../../content/psi';
import { findTraining } from '../../content/research';
import { findSquadSpecialty } from '../../content/squadSpecialties';
import { SpriteBank, setActiveSpriteBank } from '../sprites';
import { CanvasStage, stageCellStats } from './canvasStage';
import { playScene, sceneCanvas, scenePlayerStats, seamDip, seamGap, stopScene } from './player';
import { SCENES_BY_GROUP, findScene } from './scenes';
import { SCENE_GROUPS, STAGE_H, STAGE_W, box, paintScene, type SceneGroup } from './stage';
import { wantedSceneIds } from './wanted';

/** 자료에 없는 타고난 무장 (막아서기는 능력 자료에 있다) */
const INNATE: Readonly<Record<string, readonly [string, string]>> = {
  mech_gun: ['기관포', '굵은 총구 불꽃과 예광탄'],
};

/** 장면 id 의 이름과 설명 (자료에서 찾는다) */
export function sceneText(id: string): readonly [string, string] {
  if (INNATE[id]) return INNATE[id];
  const mastery = /^mastery_(assault|infantry|rocketeer|heavy|sniper|support|engineer)_([01])$/.exec(id);
  if (mastery) {
    const def = LINE_MASTERY[mastery[1] as CombatClassId][Number(mastery[2])];
    return [def.title, `4개: ${def.stages[0]} / 5개: ${def.stages[1]}`];
  }
  const squad = id.startsWith('squad_') ? findSquadSpecialty(id.slice(6)) : undefined;
  if (squad) return [`${squad.name} · ${squad.skill.name}`, `${squad.skill.when}: ${squad.skill.ranks[0]}`];
  const gear = id.startsWith('gear_') ? findItem(id.slice(5)) : undefined;
  if (gear) return [gear.name, gear.description];
  const order = findCommandOrder(id);
  if (order) return [order.name, `${order.when}: ${order.text}`];
  const a = findAbility(id) ?? findMechAbility(id) ?? findPsiAbility(id) ?? findTraining(id);
  // 칸 규칙에서 이름·설명이 달라지는 능력은 그쪽 글을 적는다 (화면도 withCellText 를 쓴다)
  return a ? [withCellText(a, true).name, withCellText(a, true).description] : ['?', '자료에 없는 id'];
}

const K = 2;
const GAP = 6;
const HEAD = 24;
const PAD = 8;

/** 확인표 한 장: 장면마다 한 줄. PNG data URL */
function sheet(ids: readonly string[], blind = false): string {
  const rowH = HEAD + STAGE_H * K + GAP;
  const out = document.createElement('canvas');
  out.width = PAD * 2 + 4 * STAGE_W * K + 3 * GAP;
  out.height = PAD * 2 + ids.length * rowH;
  const g = out.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#0b1016';
  g.fillRect(0, 0, out.width, out.height);
  const one = document.createElement('canvas');
  one.width = STAGE_W;
  one.height = STAGE_H;
  const stage = new CanvasStage(one.getContext('2d')!);
  ids.forEach((id, row) => {
    const art = findScene(id);
    const y = PAD + row * rowH;
    // blind: 글을 가리고 그림만으로 무슨 능력인지 맞혀 볼 때 (줄 번호만 적는다)
    const [name, text] = blind ? [`${row + 1}`, ''] : sceneText(id);
    const label = blind ? '#' : id;
    g.font = "bold 14px 'Malgun Gothic', sans-serif";
    g.textBaseline = 'middle';
    g.fillStyle = art ? '#ffb84a' : '#ff6668';
    g.fillText(label, PAD, y + HEAD / 2);
    const w = g.measureText(label).width;
    g.fillStyle = '#e8eef2';
    g.fillText(name, PAD + w + 12, y + HEAD / 2);
    const w2 = g.measureText(name).width;
    g.font = "13px 'Malgun Gothic', sans-serif";
    g.fillStyle = '#9fb0bd';
    g.fillText(art ? `${text}  (${art.loop}초, 멈춤 ${art.still}초)` : '아직 그리지 않았다',PAD + w + w2 + 24, y + HEAD / 2, out.width - PAD * 2 - w - w2 - 24);
    if (!art) return;
    const times = [0, art.loop / 2, art.still, art.loop - 1 / 12];
    times.forEach((t, i) => {
      paintScene(stage, art, t);
      const x = PAD + i * (STAGE_W * K + GAP);
      g.drawImage(one, x, y + HEAD, STAGE_W * K, STAGE_H * K);
      g.font = "11px 'Malgun Gothic', sans-serif";
      g.fillStyle = i === 2 ? '#ffb84a' : '#9fb0bd';
      g.fillText(`${i === 2 ? '멈춘 그림 ' : ''}${t.toFixed(2)}초`, x + 4, y + HEAD + 8);
    });
  });
  return out.toDataURL('image/png');
}

/** 한 순간을 크게 (k 배). 도트 하나하나를 볼 때 쓴다 */
function big(id: string, t: number | null, k: number): string | null {
  const art = findScene(id);
  if (!art) return null;
  const one = document.createElement('canvas');
  one.width = STAGE_W;
  one.height = STAGE_H;
  paintScene(new CanvasStage(one.getContext('2d')!), art, t ?? art.still);
  const out = document.createElement('canvas');
  out.width = STAGE_W * k;
  out.height = STAGE_H * k;
  const g = out.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.drawImage(one, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

/**
 * 필름 띠: 재생기가 보여 주는 그대로(이음매의 어둠까지) 12fps 로 잇달아 찍어 가로로 늘어놓는다. 장면마다 한 줄, 1배.
 * 앞의 세 장은 처음 가리켰을 때(0, 1, 2번째 장), 뒤의 아홉 장은 되풀이의 이음매 앞뒤(끝의 넉 장, 처음의 다섯 장)다
 */
function strip(ids: readonly string[]): string {
  const [PAD, HEAD, GAP, FPS] = [6, 16, 2, 12];
  const arts = ids.map((id) => findScene(id)).filter((a) => a !== undefined);
  const out = document.createElement('canvas');
  out.width = PAD * 2 + 12 * (STAGE_W + GAP) + 10;
  out.height = PAD + arts.length * (HEAD + STAGE_H + PAD);
  const g = out.getContext('2d')!;
  g.fillStyle = '#0b1016';
  g.fillRect(0, 0, out.width, out.height);
  const one = document.createElement('canvas');
  one.width = STAGE_W;
  one.height = STAGE_H;
  const stage = new CanvasStage(one.getContext('2d')!);
  arts.forEach((art, row) => {
    const y = PAD + row * (HEAD + STAGE_H + PAD);
    const last = Math.round(art.loop * FPS);
    g.font = "12px 'Malgun Gothic', sans-serif";
    g.textBaseline = 'middle';
    g.fillStyle = '#ffb84a';
    g.fillText(`${art.id}   앞뒤가 다른 몫 ${(seamGap(art) * 100).toFixed(1)}%   | 처음 가리킴 0·1·2 | 이음매 −4…+4 (${art.loop}초)`, PAD, y + HEAD / 2);
    const frames = [0, 1, 2, ...Array.from({ length: 9 }, (_, i) => last - 4 + i)];
    frames.forEach((f, i) => {
      paintScene(stage, art, (f / FPS) % art.loop);
      const dip = seamDip(art, f / FPS);
      if (dip > 0) {
        stage.globalAlpha = dip;
        box(stage, '#1b1c25', 0, 0, STAGE_W, STAGE_H);
        stage.globalAlpha = 1;
      }
      g.drawImage(one, PAD + i * (STAGE_W + GAP) + (i >= 3 ? 10 : 0), y + HEAD);
    });
  });
  return out.toDataURL('image/png');
}

/** 모든 장면의 이음매가 다른 몫 (작은 것부터) */
function seams(): [string, number][] {
  return SCENE_GROUPS.flatMap((g) => SCENES_BY_GROUP[g]).map((a): [string, number] => [a.id, seamGap(a)]).sort((a, b) => a[1] - b[1]);
}

/** 재생기 확인용: 단추 안에 장면 그림을 넣어 늘어놓는다 (가리키면 움직인다) */
function cards(ids: readonly string[], width: number, autoplay?: string): void {
  const list = document.createElement('div');
  list.id = 'cards';
  list.style.cssText = `display:grid;grid-template-columns:repeat(3,${width}px);gap:12px;padding:12px;background:#0b1016`;
  if (autoplay) list.append(sceneCanvas(autoplay, undefined, { autoplay: true }));
  for (const id of ids) {
    const b = document.createElement('button');
    b.style.cssText = 'padding:8px;background:#141c24;border:0;color:#e8eef2;font:14px sans-serif;text-align:left';
    b.append(sceneCanvas(id, b), sceneText(id)[0]);
    list.append(b);
  }
  document.body.replaceChildren(list);
}

/** 모든 장면의 멈춘 그림을 한 번씩 그리는 데 드는 시간 (ms). 처음 부르면 칸을 굽는 시간이 들어간다 */
function timeStills(): { n: number; total: number; worst: number; worstId: string } {
  const one = document.createElement('canvas');
  one.width = STAGE_W;
  one.height = STAGE_H;
  const stage = new CanvasStage(one.getContext('2d')!);
  let [total, worst, worstId] = [0, 0, ''];
  const arts = SCENE_GROUPS.flatMap((g) => SCENES_BY_GROUP[g]);
  for (const art of arts) {
    const t0 = performance.now();
    paintScene(stage, art, art.still);
    const ms = performance.now() - t0;
    total += ms;
    if (ms > worst) [worst, worstId] = [ms, art.id];
  }
  return { n: arts.length, total, worst, worstId };
}

setActiveSpriteBank(new SpriteBank({ skipImages: true }));
(window as unknown as { __stageSheet: unknown }).__stageSheet = {
  groups: SCENE_GROUPS,
  ids: (group: SceneGroup): string[] => SCENES_BY_GROUP[group].map((a) => a.id),
  wanted: wantedSceneIds,
  sheet,
  big,
  strip,
  seams,
  cards,
  timeStills,
  playScene,
  stopScene,
  stats: { player: scenePlayerStats, cells: stageCellStats },
};
