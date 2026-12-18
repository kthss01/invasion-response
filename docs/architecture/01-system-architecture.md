# 01. 시스템 및 코드 구조
상태: 권장 기술 기준(기획 초기안 연계, 검증 및 G0 대기)

## 기술 구성
| 영역 | 선택 | 역할 |
|---|---|---|
| 언어 | TypeScript strict, ESM | 데이터/이벤트/모듈 계약, 컴파일 타임 오류 검사 |
| 게임 렌더링 | Canvas 2D (기존 Claude 구현 유지) | 렌더러·카메라·도형/스프라이트; Phaser/PixiJS는 향후 비교 |
| 빌드 | Vite + npm + package-lock.json | 개발서버·정적 번들; Node LTS(초기 검증 후보 24, 패키지 호환성 확인) |
| UI | HTML/CSS DOM 오버레이 + Canvas 세계 렌더링 | 메뉴/HUD/선택창, 키보드 포커스·접근성. React 등 별도 프레임워크 미사용 |
| 규칙/충돌 | 순수 TS fixed-step simulation, 공간 해시 | 렌더러에 종속되지 않는 테스트 가능한 도메인 |
| 데이터 | 기존 typed TS balance/content + validator (JSON은 확장 후보) | 기획 데이터 편집 및 빌드 시 검증 |
| 테스트 | Vitest, Playwright(Chromium 우선), ESLint/tsc | 규칙·통합·정적 검사 |
| 저장/배포 | 후속 LocalStorage adapter, GitHub Actions/Pages | 서버 없는 배포; 기록 범위는 기획 확정 후 |

버전은 패키지 호환 및 보안 상태를 T0에서 검증하고 정확한 버전/lockfile/Node 버전을 기록한다. 현재 Canvas 2D 구현을 유지하는 이유와 Phaser 3.90/4.x 등 대안 재검토 조건은 ADR-001 참조. 엔진 도입을 위해 정상 코드를 되돌리지 않는다.

## 의존 방향
```mermaid
flowchart TD
  DOM[DOM UI / 사용자 입력] --> CMD[입력 명령 어댑터]
  PH[Canvas / 키보드 / 카메라] --> CMD
  CMD --> RUN[RunController: 상태 전이 / 고정 틱]
  CATALOG[검증한 ContentCatalog] --> RUN
  RUN --> SIM[순수 TS World + Systems]
  SIM --> EVT[읽기 전용 Snapshot / GameEvent]
  EVT --> VIEW[Canvas RenderAdapter / Audio]
  EVT --> HUD[DOM HUD / 메뉴]
  EVT --> SAVE[SavePort / LocalStorageAdapter]
```
- core 및 simulation은 Canvas/Phaser, DOM, window, localStorage, setTimeout, Date.now, Math.random을 직접 참조하지 않는다. runtime이 시간·입력·시드·콘텐츠를 전달한다.
- UI는 선택지/입력 명령으로만 세계를 바꾼다. canvas 좌표나 DOM 값이 게임 판정의 원본이 아니다.
- 콘텐츠는 ID 기반, 저장에도 ID와 버전만 참조. 엔티티와 렌더 객체/시각 리소스 간 매핑은 renderer가 관리.
- 초기엔 entity-wide inheritance와 외부 ECS 프레임워크를 피하고, World + entity registry/pools + 시스템 함수로 구현한다. 병목이 측정되면 내부 스토리지만 SoA/typed arrays로 교체한다.

## 폴더 (제안, 소스 작성은 Claude Code)
```text
.github/workflows/deploy.yml
docs/{architecture,decisions}/
index.html
package.json, package-lock.json, vite.config.ts, tsconfig.json
public/assets/{sprites,audio,fonts}/  # 라이선스 확인한 원본/정적 에셋
src/
  main.ts                       # bootstrap, 한 번만
  app/
    RunController.ts            # FSM, fixed-step, 명령 전달
    input.ts                    # 포커스/키보드 → InputFrame
    clock.ts                    # accumulator, visibility
  core/
    math/{vec2,geometry,spatial-hash,rng}.ts
  simulation/
    model/{types,world,entity-store}.ts
    systems/{spawn,movement,targeting,weapons,projectiles,collision,damage,pickups,progression,cleanup}.ts
    events.ts                   # discriminated union
    simulation.ts               # tick 순서의 유일한 정의
  content/
    balance.ts, content.ts       # 기존 구조 유지; schema/validator 추가
    validate.ts, catalog.ts
    # 규모 증가 시 JSON 카탈로그 분리
  presentation/
    render/{WorldRenderer,AssetRegistry}.ts
    ui/{hud,menu,upgrade-dialog}.ts
    audio/AudioAdapter.ts
  style.css
  persistence/{SavePort,save-schema,migrations,LocalStorageAdapter}.ts
  debug/{metrics,stress-scenario}.ts
tests/{unit,integration,e2e,fixtures}/
```
파일명은 예시 구조를 유지하되 구현하는 파일만 만든다. UI 스타일/에셋 실제 형태는 기획의 고유 디자인에 맞춰야 한다.

## 핵심 계약(명세용 TS; 그대로 구현하라는 전체 구현 코드가 아님)
```ts
type EntityId = number; // 런 내 단조 증가, 풀 슬롯 재사용과 ID 분리
type InputFrame = Readonly<{ moveX: number; moveY: number }>;
type RunCommand =
 | { type: 'pause' } | { type: 'resume' } | { type: 'chooseUpgrade'; optionId: string };
type RunStatus = 'ready'|'running'|'paused'|'choosingUpgrade'|'won'|'lost';
interface RunConfig { seed: number; characterId: string; stageId: string; contentVersion: string }
interface Simulation {
  init(config: RunConfig, catalog: ContentCatalog): void;
  step(input: InputFrame): void;  // 1/60초, running일 때만 호출
  command(command: RunCommand): void;
  getStatus(): RunStatus;
  getSnapshot(): Readonly<WorldSnapshot>;
  drainEvents(): readonly GameEvent[]; // 호출 뒤 소비됨
  dispose(): void;
}
```
RunController가 시뮬레이션과 clock을 보유; step 수와 명령 순서를 정함. Snapshot은 재사용 가능한 read-only view(다음 step에서 내용이 바뀔 수 있고 프레임 내에서만 사용), 디버그/테스트용 복제는 명시적으로 수행. GameEvent 예: EntitySpawned/EntityRemoved, DamageApplied, PickupCollected, LevelChanged, UpgradeOffered, RunEnded. 이벤트는 tick과 id/순번 포함. UI의 선택은 offered option ID가 현재 세트에 있는지 검증. 오디오/VFX는 이벤트를 소비하되 게임 상태를 수정하지 않는다. step 사이 사건 순서 보존, UI는 최종 스냅샷을 기준으로 갱신.

## 화면·상태·자원
- Boot: 데이터/에셋 검증 후 Menu, 실패 시 오류 및 다시 시도 버튼. Menu: 런 시작 요청. Play: RunController + Renderer + HUD; Result: 완주/실패 요약 및 재시작/메뉴.
- 화면 상태와 런 상태 분리. running → paused(사용자/visibility) 또는 choosingUpgrade(선택 대기), running → won/lost(종료), choosingUpgrade → running(선택), paused → running(명시적 재개). 종료는 한 번만 발생. 숨김 중 choosingUpgrade 유지; 돌아와도 자동 진행하지 않음.
- 게임이 pause되어도 DOM 메뉴/버튼은 동작. 렌더 프레임 자체를 멈추기보다 RunController가 step 차단. ESC로 pause; 메뉴 키 중복 입력 방지. blur 시 입력 초기화. 사용자 제스처 후 오디오 시작.
- 초기 Claude 잠정 viewport 1280×720(16:9), 논리 좌표 world units(wu; 1wu = 1 논리 px, 기획 단위)와 CSS px 구분, aspect-fit letterbox + devicePixelRatio 상한(품질 설정; 실제 pixel ratio 기록), camera offset으로 화면 변환. PC WASD/방향키, 1~3 선택 및 클릭, 16:9 우선; 터치는 v0.1 제외. CSS에 맞춘 스케일링, 화면 크기가 game world의 판정 수치를 바꾸지 않음.
- 화면 종료 시 listener, 단일 RAF 취소 또는 재사용, 이미지/오디오/DOM subscription 제거, world와 pool을 reset/dispose. 재시작은 새 RunController, 새 seed. renderer/persistence 실패는 게임 규칙 상태에 직접 전파하지 않는다. getContext 실패 시 플레이 불가 안내.

## 비범위
서버, 로그인, DB, 멀티플레이, 서비스워커, 물리 기반 복잡한 지형, 사용자 결제, 엔진 에디터, 전체 ECS 프레임워크는 MVP 기본 제외. 필요 시 기획 승인·ADR 갱신.
