# 2026-12-18 레퍼런스 분석 작업 및 전체 진행 점검

담당: ChatGPT 레퍼런스 분석 채팅. 브랜치 main. 검토 기준: 41fc1b98796f81bf11619a741e1a6c20e635641f (2026-12-18 19:16 KST까지 조회한 15건 커밋; 다른 채팅의 미커밋 작업은 확인 불가).

## 작업 완료 및 커밋

| 문서 | 커밋 |
|---|---|
| docs/research/reference-analysis.md — 대상 팬게임 식별, 비교, 출처, 사실·추정 구분, AI·배포 | [4de0f1f](https://github.com/kthss01/survivors-lab/commit/4de0f1fa0f76fcc16444f34549ffb71a705ddae4) |
| docs/research/technical-analysis.md — 공개 코드 경로/blob, 성능·데이터 관리 실제 구현 근거 | [a605fb9](https://github.com/kthss01/survivors-lab/commit/a605fb9640d1c95728bf57253cb8311ed89a8468) |
| docs/research/claude-handoff.md — 자체 설계 권고, 성능 목표 예시, AI 협업, 정적 배포 참고 | [41fc1b9](https://github.com/kthss01/survivors-lab/commit/41fc1b98796f81bf11619a741e1a6c20e635641f) |

세 문서를 GitHub에서 재조회하여 작성 내용과 일치함을 확인했다. 레퍼런스 분석 담당의 최초 조사 범위는 완료. 게임 구현/빌드/배포 변경 및 성능 실측은 없음. 타 게임 원본 코드나 에셋은 저장소로 가져오지 않았다.

근거 제한: SC Survivors, Azeroth Survivors 원작, 현 Burst의 원본 소스 미확인. JPTER78 원본 소스 조회 실패. 공개된 별도 포트/재구현의 언어/구조를 원작에 귀속하지 않았다. AI 활용도는 직접 공개 또는 공동작성 표시만 근거로 기록했다. 기술 선택·수량/벤치마크는 제안으로 남김.

## 다른 채팅 산출물 점검 (위 SHA까지)

| 역할 | 커밋 건수 / 결과 | 상태 |
|---|---|---|
| 총괄 | 10건: 1eac318, 67beabc, cc80b60, 5fb9f53, b31e80f, 6ae3150, 73634da, 9e86b34, f72ce12, 8e537da. README, WORKFLOW, AGENTS, CLAUDE, ROADMAP, project-init 작업일지 | 초기 협업 기반 완료. Pages Actions 소스 설정은 사용자 통보 확인; 실제 workflow/배포 검증 미완료 |
| 레퍼런스 분석 | 3건: 위 3개 문서 | 조사 완료, 구현 없음 |
| 게임 기획 | 설계 308945e + 교차 점검 ca8efc7. docs/design/00-design-brief.md와 docs/worklogs/2026-12-18-cross-chat-status.md | 세부 6분 런, 3일반 적/3무기/3패시브, 1보스, 세계관 후보 및 수치는 협의용 초안 |
| 기술 설계 | 위 커밋 경로 기준 docs/architecture, docs/tasks 변경 없음 | 커밋된 기술 명세 미확인 |
| 개발 검토/QA | 위 커밋 경로 기준 docs/reviews 변경 없음 | 커밋된 QA 기준 미확인 |
| Claude Code | 구현·설정·테스트 변경 없음 | 개발 착수 및 배포 확인 전 |

기획 채팅이 먼저 작성한 교차 점검 보고서는 4de0f1f 기준이었다. 이후 연구 문서 2건을 추가하여 당시 미완료 항목을 해소했다. 기존 타 역할 작업일지는 역사적 기록으로 남기고 덮어쓰지 않는다.

## 다음 요청 순서

1. 기술 설계 채팅: 최신 연구/기획/로드맵을 함께 읽고 Canvas 2D 또는 Phaser 등 스택 결정 근거, 책임 경계와 데이터 정의, v0.0.1~v0.1.0 작업 순서, Pages Actions workflow 명세, 성능/테스트 기준을 docs/architecture 및 docs/tasks에 커밋 요청. 연구의 Canvas 제안은 확정이 아니다.
2. 게임 기획: 현재 6분·1캐릭터/3일반 적/3무기/3패시브 초안을 로드맵 P0/P1과 정합하게 갱신. 초기 임시 도형 사용, 최소 필수 콘텐츠 및 승패 규칙을 사용자/총괄과 확정. 테마 자체는 확정 필수 선행 조건으로 두지 않는 안을 권고한다.
3. QA 채팅: 위 단계와 병행, 타이머/피해/보스/XP/입력 및 재시작, 하위경로·리소스·배포 검증 체크리스트 작성. 실행/빌드 전 항목은 미실시로 명시.
4. 총괄: 최신 커밋과 문서를 다시 확인하고 P0 기능, 개발 순서, 기술택, 미확정 항목을 일치시켜 인계 준비 여부 승인. 본 문서는 기획·기술 운영 결정을 대체하지 않는다.
5. Claude Code: 확정 P0를 단계별로 구현, 테스트, 커밋·푸시, 실제 GitHub Pages 플레이 결과와 남은 항목 기록. 이후 QA에서 재현 가능한 개선 요청.

## 연구 추가 작업

새로운 레퍼런스가 필요하거나 엔진/최적화 판단이 실제로 막힐 때만 목적별 후속 조사. 지금은 기존 문서 기반 구현 설계를 우선하며 무한 조사로 MVP를 지연시키지 않는다.
