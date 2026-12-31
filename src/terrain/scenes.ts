// 장소 ID + 시드 → 배치(Scene)
import { AlienScene } from './alien';
import type { UfoClass } from '../squad/contract';
import { sceneSeed, type PlaceId } from './places';
import type { Scene } from './scene';
import { StreetScene } from './streets';
import { STREET_STYLES } from './styles';
import { CrashScene, DebrisScene, FarmScene, ForestScene } from './wilds';

/** ufoClass 는 비행체가 떨어진 장소(crash·debris)의 모양과 색을 정한다 */
export function createScene(place: PlaceId, runSeed: number, ufoClass?: UfoClass): Scene {
  const seed = sceneSeed(place, runSeed);
  switch (place) {
    case 'suburb':
    case 'downtown':
    case 'industrial':
    case 'research':
      return new StreetScene(seed, STREET_STYLES[place]);
    case 'crash':
      return new CrashScene(seed, ufoClass);
    case 'debris':
      return new DebrisScene(seed, ufoClass);
    case 'forest':
      return new ForestScene(seed);
    case 'farmland':
      return new FarmScene(seed);
    case 'outpost':
    case 'nest':
    case 'source':
      return new AlienScene(seed, place);
  }
}
