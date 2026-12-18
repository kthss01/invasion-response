# 2026-12-18 Claude Code — 외계인 침공 테마 적용 작업 기록

- 작업자 역할: Claude Code (구현·테스트·배포)
- 기준 커밋: `691023a` (착수 시점 main)
- 읽은 명세: CLAUDE.md, WORKFLOW.md, [결정](../decisions/2026-12-18-alien-invasion-2d.md), [기획](../design/01-alien-invasion-2d.md), [에셋 조사](../research/alien-invasion-2d-assets.md), [작업 명세](../tasks/02-alien-invasion-2d-theme.md), [v0.1 개발 기록](2026-12-18-claude-dev.md). 참고만: [XCOM 변환 조사](../research/xcom-translation-claude.md)(이번 범위 아님)
- 범위: 작업 명세 P0 → P1 → P2. **표현만 바꾸며 시뮬레이션·수치·판정·내부 ID는 변경하지 않는다.**

## P0: 표시명·문구·자체 제작 실루엣 (규칙 변경 없음)

### 변경 내용

| 파일 | 내용 |
| --- | --- |
| `src/content/content.ts` | 기획 2절의 임시 표시명 적용(군집체·도약체·갑각체·침공 지휘체, 펄스 소총·방어 드론·충격파 장치, 기동 보조 장비·강화 전투복·화력 증폭 모듈). 부제 `침공 첫날`(미확정 후보), 한 줄 상황 설명, 색상표(청록색 시료 등). 제목 `Survivors Lab` 유지. 내부 ID 유지 |
| `src/presentation/ui.ts`, `src/style.css` | 타이틀 상황 설명·조작 안내, 레벨업 부제, 결과 제목 `임무 성공`/`임무 실패`와 사유 문구, 결과 통계 `제거한 외계체`. 키 바인딩·DOM 구조·타이머 유지 |
| `src/presentation/shapes.ts` (신규) | 자체 제작 벡터 실루엣: 요원(헬멧 바이저·소총·배낭·걸음), 군집체(다리 6개), 도약체(다트형 몸·접힌 뒷다리), 갑각체(장갑판·집게 턱), 침공 지휘체(촉수·가시 관·맥동 핵·다수의 눈), 에너지 시료(육각 결정), 방어 드론(로터 4개), 펄스 탄(빛줄기) |
| `src/presentation/renderer.ts` | 위 실루엣으로 교체. 적은 추적 방향(보스는 예고·돌진 방향)으로 회전, 총구 섬광, 충격파 이중 파면, 체액 방울 처치 효과, 도시 외곽 배경(아스팔트 이음매·균열·파편·바랜 차선·외계 오염 흔적, 타일 해시로 고정·장식 전용). 런 중 애니메이션은 `state.time` 기준이라 일시정지·레벨업 중 함께 멈춤 |
| `scripts/smoke.mjs`, `scripts/e2e.mjs` | 결과 제목 문구 변경에 맞춰 `승리/패배` → `임무 성공/임무 실패`로 동기화(검증 조건 동일) |
| `scripts/screenshots.mjs` (신규) | 타이틀·전투·레벨업·보스 예고·결과 스크린샷 (E2E 빌드 훅 사용, 촬영용 상태 조작은 이 스크립트 안에서만) |
| `eslint.config.js` | 다른 세션의 `.claude/worktrees/`가 린트 대상에 잡혀 `npm run lint`가 실패하던 문제 → `.claude/` 무시 추가 |

요원 그림은 충돌 반지름의 1.2배로 그린다(식별성). 적·보스 그림도 반지름을 조금 넘는다. **판정 반지름은 그대로**다.

### 스크린샷 (1280×720, 헤드리스 Chrome)

| 타이틀 | 전투 | 레벨업 | 보스 돌진 예고 | 결과 |
| --- | --- | --- | --- | --- |
| ![](img/2026-12-18-theme-p0/1-title.png) | ![](img/2026-12-18-theme-p0/2-combat.png) | ![](img/2026-12-18-theme-p0/3-levelup.png) | ![](img/2026-12-18-theme-p0/4-boss.png) | ![](img/2026-12-18-theme-p0/5-result.png) |

### 검증

| 종류 | 결과 |
| --- | --- |
| `npm run check` (린트·단위 41건·빌드) | 통과 |
| 스모크 (배포 빌드, `/survivors-lab/`) | 10/10 |
| E2E (e2e 빌드, `/survivors-lab/`) | 21/21 |
