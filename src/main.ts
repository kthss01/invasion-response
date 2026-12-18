import './style.css';
import { GAME_SUBTITLE, GAME_TITLE } from './content/content';

// v0.0.1: 실행 화면 확인용 최소 진입점. 이후 단계에서 게임 루프로 교체한다.
const canvas = document.getElementById('game') as HTMLCanvasElement;
const ui = document.getElementById('ui') as HTMLDivElement;
const ctx = canvas.getContext('2d')!;

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.fillStyle = '#11141b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

window.addEventListener('resize', resize);
resize();

ui.innerHTML = `
  <div class="screen">
    <div class="panel">
      <h1>${GAME_TITLE}</h1>
      <p class="subtitle">${GAME_SUBTITLE}</p>
      <p class="subtitle">개발 중입니다.</p>
    </div>
  </div>`;
