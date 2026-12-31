// 총 비교 측정 작업자: 부모(scripts/gun-bench.mjs)가 보낸 (총, 상황) 하나를 재고 돌려준다
import { GUNS } from '../src/content/guns';
import { SITUATIONS, benchGun, type Situation } from './gunBench';
import type { GunId } from '../src/squad/contract';

process.on('message', (m: { gun: GunId; sit: Situation }) => process.send!({ ...m, ...benchGun(m.gun, m.sit) }));
process.send!({ guns: GUNS.map((g) => [g.id, g.name]), sits: SITUATIONS });
