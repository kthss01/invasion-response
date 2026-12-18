import './style.css';
import { App } from './app/app';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLDivElement;
const app = new App(canvas, uiRoot);

// ?debug 쿼리에서만 개발용 핸들을 노출한다 (수동 검증용).
if (new URLSearchParams(location.search).has('debug')) {
  (window as unknown as { __sl: unknown }).__sl = { app };
}
