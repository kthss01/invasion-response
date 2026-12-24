# Invasion Response 기술 설계
상태: 기술 기준 제안 (기획 초안·QA 연계 확인) · 작성: 2026-12-18 · 대상: 웹 브라우저 / GitHub Pages

> 최신 사용자 결정(2026-12-18): [외계인 침공 / 2D 뱀서류](../decisions/2026-12-18-alien-invasion-2d.md). 아래의 주제 미정 기록은 설계 당시 상태다. 기존 TS/Canvas 2D/Vite를 유지하는 [다음 테마 작업 명세](../tasks/02-alien-invasion-2d-theme.md)를 참고한다. 3D 엔진·모델 런타임 도입이 필요한 작업이 아니다.

## 목적과 확인한 범위
- 사용자 요청: 탑다운 생존 액션(뱀서류 장르), TypeScript·Phaser·Canvas 비교, GitHub Pages 배포, ChatGPT가 설계하고 Claude Code가 구현.
- 최신 문서 스냅샷 5d628cb에서 [로드맵](../planning/ROADMAP.md), [게임 기획 초안](../design/00-design-brief.md), [레퍼런스 분석](../research/reference-analysis.md), 공통 AGENTS.md/CLAUDE.md/WORKFLOW.md를 확인했다. 기획은 PC 브라우저, 5~6분, 300초 보스, 360초 제한, 1 캐릭터/3 일반 적/1 보스/3 무기/3 패시브/1 스테이지를 제안(미승인). 기술 기반은 이 제안의 범위를 모두 지원하되 실제 수치·콘텐츠·테마는 승인 전 임시 값이다.
- 레퍼런스가 제안한 TS/Canvas의 시뮬레이션·렌더링 분리, 시드 난수, 공간 해시 및 테스트를 반영한다. 독립적으로 구현하며 타 프로젝트 소스/에셋 미사용. [공개 코드 기술 분석](../research/technical-analysis.md)과 [인계 권고](../research/claude-handoff.md)도 확인했다. 연구는 Canvas 우선 실험을 권고했다. 병행 작업 중 Claude가 실제 Canvas 2D 기반 초기 코드를 등록했으므로(398b5a1) v0.1은 기존 TS/Canvas/Vite를 유지한다. 포팅보다 완결 플레이/측정 우선, Phaser/Pixi는 측정과 기능 요구에 따라 재검토.
- 기존 작품의 이름, 캐릭터, 에셋, 레벨, UI, 음악 등을 재현하지 않는다. 아래의 예시 데이터와 수치는 기술 검증 전용 임시 값이다. 실제 게임 규칙/콘텐츠는 기획 문서 우선.
- 본 기술 설계 작업은 문서만 추가한다. 다른 역할이 생성한 구현/워크플로는 수정하지 않는다. Pages Source는 사용자 통보상 설정 완료이며 실배포는 별도 확인.

## 읽는 순서
1. [시스템 구조](01-system-architecture.md) — 스택, 계층, 폴더, 상태/인터페이스
2. [게임 시뮬레이션과 전투](02-game-simulation.md) — 틱, 충돌, 시스템 처리 순서
3. [데이터와 저장](03-content-and-save.md) — 콘텐츠 스키마, 밸런스, 저장/마이그레이션
4. [성능](04-performance.md) — 목표 부하, 최적화, 벤치마크
5. [테스트와 배포](05-testing-and-deployment.md) — CI·Pages·검증 기준
6. [Claude Code 작업 명세](06-implementation-plan.md) — 순서·산출물·완료 조건
7. [개발 작업 체크리스트](../tasks/01-v0.1-implementation.md) — Claude Code 실행 기준
8. [기술 결정 기록](../decisions/README.md) — 대안, 선택 이유, 재검토 조건

## 권장 기반
TypeScript strict + Canvas 2D + Vite + npm(기존 Claude 구현 유지); Canvas/DOM은 렌더링·입력·화면, 순수 TS는 규칙·충돌·시간·난수·전투의 단일 진실 공급원. WebGL은 필요 시 검토, 정적 배포. Vitest·Playwright. v0.1 저장 미구현, 후속 LocalStorage 설정과 승인된 기록. 서버/계정/실시간 멀티/DB는 범위 밖(기획 확정 전).

## 기획 연계 게이트 G0
Claude Code는 착수 전에 최신 main의 README, AGENTS.md(있다면), 기획 및 레퍼런스 문서, docs/architecture, docs/decisions를 읽는다. 초안 기획은 확인했으나 확정되지 않았다. T0 초기 기반은 이미 커밋되었으며 T0 검증/누락 보완과 독립적인 기술 스파이크를 진행한다. 사용자의 직접 구현 요청에 따라 Claude가 임시 기획으로 병행 구현 중이므로, 이미 작성된 코드를 되돌리지 말고 G0에서 차이를 합의한다. 사용자가 주제 미정 상태의 임시 수치·콘텐츠로 v0.1 구현을 진행하도록 승인하면 T1부터 작업한다. 이후 콘텐츠나 실제 플레이 규칙 구현에 앞서 다음을 확인한다.
- 핵심 재미, 조작 방식(키보드/터치), 화면 방향과 월드 형태
- 명시적 승리·패배, 런 길이, 전투/성장/스킬 규칙, 적 종류와 스폰, 저장/해금 범위
- 목표 기기와 실제 동시 개체 수, 그래픽/사운드 에셋 원칙
- 기획 요구사항 → 문서의 해당 시스템 → 구현 태스크 매핑. 충돌하면 기획 담당과 합의 후 ADR/아키텍처 갱신.
- 기획을 바꾸지 않는 기술 기준은 본 문서로 진행하되, 범위 확대나 새로운 기능은 별도 승인.
