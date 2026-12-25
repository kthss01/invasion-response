// 움직이는 스킬 그림 (docs/design/18-identity-overhaul.md 7절). 화면은 sceneCanvas 만 쓰면 된다.
export { playScene, sceneCanvas, stopScene, type SceneCanvasOpt } from './player';
export { SCENE_IDS, findScene } from './scenes';
export { STAGE_H, STAGE_W, type SceneArt } from './stage';
export { masterySceneId } from './wanted';
