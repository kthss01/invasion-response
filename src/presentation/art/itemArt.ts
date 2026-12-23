// 품목 ID → 그림 (순수 계산). 무기·방어구·소형 장비·재료·노획물·유해·포로·위성·항공 부품·개량 과제가 모두 이 표를 거친다.
// 화면에서는 artView.ts 의 itemPicture 를 쓴다. 그림이 없는 품목은 hasItemArt 가 false 이고 tests/item-art.test.ts 가 알려 준다.
import { parseGunItemId } from '../../content/guns';
import { armorTierOf } from '../soldier/armorLook';
import { alienModel, alienLook, type AlienPose } from './alienModel';
import { ENHANCED_MODELS } from '../enhanced/itemModels';
import { GEAR_MODELS, armorModel } from './gearModels';
import { gunModel } from './gunModels';
import { AIR_MODELS, ALIEN_GUN, MATERIAL_MODELS, PROJECT_MODELS, UPGRADE_MARK } from './thingModels';
import { Plate, bake, type Model } from './paint';

/** 개량 과제 → 보여 줄 물건 */
const FOUNDRY_SUBJECT: Readonly<Record<string, Model>> = {
  'foundry:medkit-plus': GEAR_MODELS.medkit,
  'foundry:scope-plus': GEAR_MODELS.scope,
  'foundry:mag-feed': PROJECT_MODELS['mag-feed'],
  'foundry:extended-mag': GEAR_MODELS.extended_mag,
  'foundry:heavy-barrel': PROJECT_MODELS['heavy-barrel'],
  'foundry:salvage': MATERIAL_MODELS.fragment,
  'foundry:stun-plus': GEAR_MODELS.stun_device,
  'foundry:bleed-out': PROJECT_MODELS['bleed-out'],
  'foundry:rocket-plus': PROJECT_MODELS['rocket-plus'],
  'foundry:acid-coating': PROJECT_MODELS['acid-coating'],
  'foundry:command-link': PROJECT_MODELS['command-link'],
  'foundry:construction': PROJECT_MODELS.construction,
  'foundry:autocannon': AIR_MODELS['air-cannon'],
  'foundry:fire-control': PROJECT_MODELS['fire-control'],
  'foundry:interceptor-guns': AIR_MODELS['air-pulse'],
  'foundry:air-repair': PROJECT_MODELS['air-repair'],
};

const ALIEN_ITEM: Readonly<Record<string, AlienPose>> = { specimen: 'float', captive: 'stand' };

/** 품목 모형 (없으면 null) */
export function itemModel(id: string): Model | null {
  const gun = parseGunItemId(id);
  if (gun) return gunModel(gun.gun, gun.tier);
  if (id.startsWith('armor_') && (id === 'armor_basic' || armorTierOf(id) > 0)) return armorModel(armorTierOf(id));
  for (const [table, key] of [[ENHANCED_MODELS, id], [GEAR_MODELS, id], [MATERIAL_MODELS, id], [FOUNDRY_SUBJECT, id], [AIR_MODELS, id.replace(/^part:/, '')]] as const) if (Object.hasOwn(table, key)) return table[key];
  const [prefix, enemy] = id.split(':');
  // 'weapon:*' = 노획 무기 아무거나 (연구 비용 표기)
  if (id === 'weapon:*') return ALIEN_GUN;
  if (!enemy || !alienLook(enemy)) return null;
  if (prefix === 'weapon') return ALIEN_GUN;
  return Object.hasOwn(ALIEN_ITEM, prefix) ? alienModel(enemy, ALIEN_ITEM[prefix]) : null;
}

export function hasItemArt(id: string): boolean {
  return itemModel(id) !== null;
}

/** 품목 그림을 w × h 칸에 굽는다. 배경은 투명 */
export function renderItem(id: string, w: number, h: number): Plate | null {
  const model = itemModel(id);
  if (!model) return null;
  const out = new Plate(w, h);
  const kind = id.split(':')[0];
  if (kind === 'specimen') {
    // 유해는 표본 통 안에 담긴 모습
    const m = Math.max(1, Math.round(w * 0.08));
    out.rect(m, 2, w - m * 2, h - 4, '#0e2a33', 0.85);
    out.blit(bake(model, w - m * 2, h - 6, { pad: 2, body: true }), m, 3);
    out.rect(m, 2, w - m * 2, h - 4, '#54c8b8', 0.16);
    out.frame(m, 2, w - m * 2, h - 4, '#7ba3b6', 0.9);
    out.rect(m - 1, 1, w - m * 2 + 2, 2, '#59636f');
    out.rect(m - 1, h - 3, w - m * 2 + 2, 2, '#59636f');
    return out;
  }
  out.blit(bake(model, w, h, { pad: 2, body: kind === 'captive' }), 0, 0);
  if (kind === 'captive') {
    // 포로는 수용 창살 뒤
    const gap = Math.max(5, Math.round(w / 5));
    for (let x = Math.round(gap / 2); x < w; x += gap) {
      out.rect(x, 0, 1, h, '#93a0ad');
      out.rect(x + 1, 0, 1, h, '#1c2127');
    }
  }
  if (kind === 'foundry') {
    const s = Math.max(9, Math.round(w * 0.3));
    out.blit(bake(UPGRADE_MARK, s, s, { pad: 1 }), w - s, 0);
  }
  return out;
}
