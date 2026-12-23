// 임무 물체 재질 (models.ts, roomModels.ts 가 함께 쓴다)
import { glow, mat } from '../aliens/raster';

export const SHELL = mat('#1b1829', '#332e4b', '#565079', '#8a82b4');
export const HORN = mat('#2b2131', '#4d3c56', '#7b6584', '#b09cb6');
export const VIOLET = glow('#a457e8', '#f3e2ff');
export const HOT = glow('#ff4f3a', '#ffe6d0');
export const EMBER = glow('#c2491f', '#ffb060');
export const DEAD = mat('#121318', '#23262d', '#3b4049', '#5c626c');
export const CHAR = mat('#0b0b0d', '#191817', '#2b2826', '#443f3a');
export const STEEL = mat('#1d2127', '#383f49', '#5d6773', '#8f9ba8');
export const ORANGE_IRON = mat('#23262c', '#3c424b', '#5f6771', '#8b939d');

export const OLIVE = mat('#1e271b', '#36452e', '#566c48', '#84a06c');
export const CANVAS = mat('#3b392b', '#5f5b44', '#8b8662', '#bab488');
export const ALLY = mat('#1b3c63', '#2b609c', '#4a92dd', '#93caff');
export const WHITE = mat('#7d828a', '#a9afb8', '#d3d8de', '#f4f6f8');
export const TIRE = mat('#08090b', '#121417', '#1e2126', '#32363d');
export const HUB = mat('#2c3036', '#4a5059', '#737b86', '#a3acb8');
export const GLASS = mat('#0f1a22', '#1c303d', '#33566b', '#7fb2c9');
export const CRATE = mat('#3a2c1c', '#5e482c', '#8c6d44', '#bd9864');
export const LAMP = glow('#ffd27a', '#fff6d8');
export const AMBER = glow('#ff9d2e', '#ffe2a6');
export const RED = glow('#ff3b2e', '#ffc2b0');

export const CONCRETE = mat('#2c2e30', '#4b4e50', '#74787a', '#a2a6a6');
export const CONCRETE_WARM = mat('#2f2b27', '#524b43', '#7e756a', '#aca294');
/** 치운 조각: 바닥 잔해와 같은 밝기 */
export const DUST = mat('#1f2123', '#303335', '#45494b', '#5a5f60');
export const DUST_WARM = mat('#211e1b', '#35302b', '#4b453e', '#605a50');
export const REBAR = mat('#2b1b13', '#4a2f20', '#714a32', '#96694a');
export const WOOD = mat('#2a2018', '#473727', '#6d563c', '#947755');
export const HAZARD = mat('#5c4512', '#92701c', '#d6a62a', '#ffd76a');
export const BLACK = mat('#0d0e10', '#17191c', '#24272b', '#363a40');
