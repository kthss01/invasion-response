# 2026-12-18 기술 설계 및 전체 채팅 진행 점검

- 역할: ChatGPT 기술 설계. 대상: kthss01/survivors-lab main.
- 점검 기준(본 작업 커밋 전): 9c26cbf6a2337e1ef5b662ed74c2757953875eb5, 19건 커밋, 모든 소스/설정/테스트 없음, Actions run 0건. 다른 채팅의 미커밋 작업은 확인할 수 없다. 실제 배포 소스는 GitHub Actions로 설정했다고 사용자가 통보했으며 총괄이 로드맵에 기록했다. 배포 성공/주소 접속은 미검증.
- 읽은 자료: README.md/WORKFLOW.md/AGENTS.md/CLAUDE.md, ROADMAP.md, docs/design/00-design-brief.md, docs/research/reference-analysis.md·technical-analysis.md·claude-handoff.md, docs/reviews/2026-12-18-preimplementation-review.md, docs/tasks/00-preimplementation-readiness.md 및 역할별 작업 기록.
- 변경: docs/architecture/README 및 01~06 시스템·시뮬레이션·콘텐츠/저장·성능·테스트/배포·구현 인계, docs/decisions/README 및 ADR-001~004, docs/tasks/01-v0.1-implementation.md, 본 일지. 게임 코드 또는 실제 설정 미변경. 기존 담당 경로/과거 일지 미수정.
- 주요 판단: TypeScript + Canvas 2D + Vite(작성 중 Claude 초기 코드 확인 후 최종 권장, Phaser 대안). 60Hz 순수 TS sim/공간 해시, UI와 데이터 분리, 테스트 및 Pages. 250+보스 정상 부하, 500/1000 stress; 해당 수치 목표로만 명시. 승인 전 임시 도형/수치로 T0와 기술 스파이크만 가능, 실제 게임 구현은 G0 승인 후. Canvas 유지 근거 및 엔진 재검토 기준은 ADR-001.
- 검사: Markdown 코드펜스 및 내부 링크 대상 정적 점검, 최신 GitHub tree 및 파일/커밋 비교. 애플리케이션 빌드, 테스트, 성능, 배포 검증은 이 기술 문서 작업에서 미실시.

## 역할별 상태(점검 기준 SHA까지)
| 역할 | 커밋/산출물 | 상태 / 다음 |
|---|---|---|
| 총괄 | 10건: 초기 1eac318,67beabc,cc80b60,5fb9f53,b31e80f,6ae3150,73634da + Pages 설정 기록 9e86b34,f72ce12,8e537da | 운영 초기 구축/Pages 설정 사용자 통보 완료; 최신 문서/로드맵 정합성 및 G0 승인 |
| 레퍼런스 분석 | 4건: 4de0f1f,a605fb9,41fc1b9,5d628cb; 조사 3종과 worklog | 초기 분석 완료; 필요한 추가 질의만 |
| 게임 기획 | 2건: 308945e,ca8efc7; 기획 초안과 교차점검 | 임시 도형/5~6분/3종 무기·적·패시브, 난이도 수치 승인 및 P0/P1 합의 필요 |
| 개발 검토/QA | 3건: 61d4edb,833ca69,9c26cbf; 리뷰·착수 checklist·worklog | 사전 점검 완료, QA-01~11 미실행. 기술 문서 반영 확인 및 구현 후 실제 테스트 |
| 기술 설계 | 본 작업으로 신규 architecture/decisions/tasks/worklogs 문서 커밋 예정(이력에서 확인) | 설계 문서 완료, 스택은 검증 전 제안; 기획 승인 및 T0 검증 대기 |
| Claude Code | 소스/테스트/workflow 커밋 없음 | T0부터 구현 및 worklog/커밋 제출 |
| Pages | Actions 0건 | workflow와 실제 Pages 주소 배포/플레이 미완료 |

## 다음 작업 순서
1. 기획: 최신 연구/기술 문서에 맞춰 P0(완결된 런)와 3종 무기/일반 적/패시브 목표의 관계, 300/360초 및 경계 규칙, 잠정 수치·추가 필드(보스 돌진 속도/거리/오빗 속도, 월드 규칙) 명시. 테마 미정 승인.
2. 총괄: G0 승인, 계획표 실제 진행 반영, 기술 스파이크 승인. RD-02·RD-05 해결. 엔진은 ADR-001 기준에서 T0 검증 후 확정.
3. Claude: docs/tasks/01-v0.1-implementation.md T0 실행(최소 앱, 짧은 스택 검증, CI/Pages), 결과 커밋. G0 완료 후 T1~T4, 각 단계 tests/build/log/commit.
4. QA: 실제 구현 기준 QA-01~11, 배포/성능/재현 검증 및 수정 명세. 전체 출시 여부는 총괄 확인.

총괄·기획·QA의 기존 보고서는 각자 기준 SHA의 역사 기록으로 유지. 이 문서는 기술 설계 시점 상태이며 이후 최신 main을 다시 확인한다.

## 작성 중 신규 커밋 반영 (398b5a1)
Claude가 병행 개발을 시작해 package.json/lockfile, vite.config.ts, src/main.ts(Canvas 2D placeholder), src/content/balance.ts 및 content.ts, tests/balance.test.ts, .github/workflows/deploy.yml, Claude 작업일지를 등록했다. 이전 상태 표의 Claude 미착수/워크플로 없음은 9c26cbf 시점의 기록이며 현재 초기 T0 구현 진행 중으로 바뀌었다. 실제 코드·일지를 확인한 기술 설계는 Phaser 우선 초안을 버리고 기존 Canvas 2D를 유지한다. 1280×720 및 Typed TS 데이터·상대 base='./'도 보존. Redux/ECS/JSON 변환/엔진 포팅을 강제하지 않는다. 기획 미기재 임시값과 3종씩 범위 등은 G0에서 합의. 실제 CI/빌드/플레이 성능 검증 및 코드 완성 여부는 별도 확인.
