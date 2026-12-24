import './style.css';
import { App } from './app/app';
import { audio } from './audio';
import { warmUpHudShader } from './presentation/shaderWarmup';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLDivElement;
if (!canvas.getContext('2d')) {
  uiRoot.innerHTML = '<div class="fatal">이 브라우저에서 Canvas 2D를 사용할 수 없어 게임을 실행할 수 없습니다.<br />최신 Chrome, Edge, Firefox 에서 다시 시도해 주세요.</div>';
  throw new Error('Canvas 2D 컨텍스트를 만들 수 없습니다');
}
// 화면 흐름: 배포 빌드는 늘 캠페인 흐름(타이틀 → 지구본 ↔ 시설 화면 → 출격 → 디브리핑 → 지구본).
// 예전 타이틀·작전 선택 흐름은 런 규칙 검증 스크립트용으로 E2E 빌드의 기본(?campaign 이면 캠페인 흐름), 개발 서버의 ?legacy 에서만 쓴다.
const flowParams = new URLSearchParams(location.search);
const legacy = (import.meta.env.MODE === 'e2e' && !flowParams.has('campaign')) || (import.meta.env.DEV && flowParams.has('legacy'));
// E2E 빌드의 다른 검사들은 새 캠페인이 바로 지구본으로 간다고 본다. 프롤로그는 ?prologue 를 붙인 검사(e2e-prologue)에서만 켠다.
const prologue = import.meta.env.MODE !== 'e2e' || flowParams.has('prologue');
const app = new App(canvas, uiRoot, { legacy, prologue });
warmUpHudShader(document.body); // 출격 순간 HUD 가 처음 그려질 때 멈추지 않게
audio.install(document.body); // 첫 입력 잠금 해제·UI 클릭음·M 음소거·소리 설정 버튼

// 개발 서버와 E2E 전용 빌드(--mode e2e)에서만 검증 훅을 노출한다. 배포 빌드에는 포함되지 않는다.
if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  void import('./debug/hooks').then((m) => m.installDebugHooks(app));
  void import('./debug/airHooks').then((m) => m.installAirHooks()); // 공중전 미리보기 (?air=...)
}
