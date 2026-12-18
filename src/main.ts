import './style.css';
import { App } from './app/app';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLDivElement;
const app = new App(canvas, uiRoot);

// 개발 서버와 E2E 전용 빌드(--mode e2e)에서만 검증 훅을 노출한다. 배포 빌드에는 포함되지 않는다.
if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  void import('./debug/hooks').then((m) => m.installDebugHooks(app));
}
