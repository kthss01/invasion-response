// 그림 모음표 조립 (scripts/art-sheet.mjs 전용, 게임 코드에서는 부르지 않는다)
import { FOUNDRY_PROJECTS } from '../../content/foundry';
import { ITEMS } from '../../content/items';
import { RESEARCH } from '../../content/research';
import { ENHANCED_MODELS } from '../enhanced/itemModels';
import { AIR_MODELS, MATERIAL_MODELS } from './thingModels';
import { renderItem } from './itemArt';
import { Plate } from './paint';
import { renderResearch } from './researchArt';

const guns = ITEMS.filter((i) => i.slot === 'weapon').map((i) => i.id);
const gear = ITEMS.filter((i) => i.slot !== 'weapon').map((i) => i.id);

export const SETS: Readonly<Record<string, readonly string[]>> = {
  guns,
  gear,
  enhanced: [...Object.keys(ENHANCED_MODELS), 'gel', 'sample'],
  things: [...Object.keys(MATERIAL_MODELS), ...Object.keys(AIR_MODELS), ...FOUNDRY_PROJECTS.map((f) => f.id), 'specimen:brute', 'specimen:spitter', 'captive:warden', 'captive:trooper', 'weapon:trooper'],
};

export function itemSheet(ids: readonly string[], w: number, h: number, cols: number): Plate {
  const rows = Math.ceil(ids.length / cols);
  const out = new Plate(cols * (w + 2) + 2, rows * (h + 2) + 2);
  out.rect(0, 0, out.w, out.h, '#111a23');
  ids.forEach((id, i) => {
    const x = 2 + (i % cols) * (w + 2);
    const y = 2 + Math.floor(i / cols) * (h + 2);
    out.rect(x, y, w, h, '#18232e');
    const art = renderItem(id, w, h);
    if (art) out.blit(art, x, y);
    else out.frame(x, y, w, h, '#ff6668');
  });
  return out;
}

/** 연구 그림 모음. kind = masked 면 모두 실루엣 */
export function researchSheet(w: number, h: number, cols: number, kind = ''): Plate {
  const ids = RESEARCH.map((r) => r.id).filter((id) => (kind === '' || kind === 'masked' ? true : kind === 'static' ? !/^(autopsy|interrogate):/.test(id) : id.startsWith(kind)));
  const rows = Math.ceil(ids.length / cols);
  const out = new Plate(cols * (w + 2) + 2, rows * (h + 2) + 2);
  out.rect(0, 0, out.w, out.h, '#111a23');
  ids.forEach((id, i) => {
    const art = renderResearch(id, w, h, { masked: kind === 'masked' });
    if (art) out.blit(art, 2 + (i % cols) * (w + 2), 2 + Math.floor(i / cols) * (h + 2));
  });
  return out;
}
