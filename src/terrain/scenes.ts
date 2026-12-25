// 장소 ID + 시드 → 배치(Scene)
import { AlienScene } from './alien';
import { hash3 } from './noise';
import { PLACE_IDS, type PlaceId } from './places';
import type { Scene } from './scene';
import { StreetScene } from './streets';
import { STREET_STYLES } from './styles';
import { CrashScene, DebrisScene, FarmScene, ForestScene } from './wilds';

export function createScene(place: PlaceId, runSeed: number): Scene {
  // 같은 런 시드라도 장소마다 배치가 달라지게 섞는다. 게임 RNG 는 건드리지 않는다
  const seed = hash3(runSeed, PLACE_IDS.indexOf(place), 0x7e11a) | 0;
  switch (place) {
    case 'suburb':
    case 'downtown':
    case 'industrial':
    case 'research':
      return new StreetScene(seed, STREET_STYLES[place]);
    case 'crash':
      return new CrashScene(seed);
    case 'debris':
      return new DebrisScene(seed);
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
