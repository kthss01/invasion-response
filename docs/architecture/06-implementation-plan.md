# 06. Claude Code 구현 인계

## 사전 확인
1. 최신 main 갱신(로컬 미커밋 변경 보호), README/AGENTS/CLAUDE/WORKFLOW/ROADMAP, docs/research 및 docs/design 최신판, 본 설계/ADR, [작업 체크리스트](../tasks/01-v0.1-implementation.md)를 읽는다.
2. 문서의 DRAFT/제안을 실제 확정 수치로 오해하지 않는다. 기획 초안의 5~6분/3종 무기/3종 일반 적/3개 패시브/보스 1을 v0.1의 구현 기준으로 승인받는 G0가 먼저다. 세계관은 미정이어도 독자적인 도형으로 진행 가능. 스택의 최종 패키지 버전과 호환성은 T0 결과 기록(이미 초기 구현은 등록됐으므로 검증/누락 보완부터). P0 범위보다 내용 확장 금지.
3. 우선 T0 → T1 → T2 → T3 → T4, 각각 별도 커밋과 worklog. 구현 중 다른 문서 작성자의 파일 무단 수정 금지. 모순/기획 미확정 이슈는 사용자·총괄과 조정, 확정된 변경만 ADR에 추가.

## 진행 구간
| 태스크 | 버전/우선순위 | 의존 | 핵심 산출물 |
|---|---|---|---|
| T0 | v0.0.1 P0 | 기술 스파이크 승인 | 최소 앱, npm/lockfile, strict TS, Canvas/Vite, static deploy 파이프라인, 테스트 환경 |
| T1 | v0.0.2 P0 | G0, T0 | 한 캐릭터·추적 적·투사체 무기, fixed loop/충돌/피해/사망/HUD, grid |
| T2 | v0.0.3 P0 | T1 | 데이터 3종 적, 무기3, 패시브3(기획 확정 시), XP·레벨업과 선택, 스폰 phase |
| T3 | v0.1.0 P0 | T2 | 보스 FSM, 300/360초 승패·결과·재도전, UX 마무리 |
| T4 | v0.1.0 P0 | T3 | 자동/수동 검증, normal/stress benchmark, 실제 Pages 인수, worklog |
| T5 | v0.1.1+ P1 | T4 + 승인 | 밸런스/그림·음향/차별화/확장(기획에 맞춰 개별 작업) |

각 태스크의 요구사항 및 acceptance는 체크리스트에 정의한다. P0는 기능 수와 플레이 완결성을 우선한다. 로드맵은 v0.1.1 이후 다양화를 P1로 분류하고 기획은 3종씩을 v0.1로 제안한다. P0 필수 루프는 T1의 1개씩부터 완결하되 기획 초안의 3종씩 목표를 채택할지는 G0에서 총괄 승인. 일정상 문제가 되면 기능을 임의로 삭제하지 않고 우선순위 조정 요청.

## 인수 요청 예시
```text
https://github.com/kthss01/invasion-response 의 최신 main을 가져오고
README.md, AGENTS.md, CLAUDE.md, WORKFLOW.md, docs/planning/ROADMAP.md,
docs/research/, docs/design/, docs/architecture/, docs/decisions/,
docs/tasks/01-v0.1-implementation.md 를 읽어주세요.
기획 초안의 승인 범위와 기술 문서 정합성을 확인하고,
이번 요청은 기존 T0 실행 화면·설정 확인과 미완료 검증부터 수행합니다. 이미 완료된 작업은 보존하고, 최신 구현 진행 지점에서 이어서 작업하세요. 별도 구현 브랜치에서 작업하고
완료 조건에 따라 test/build/preview(배포 가능한 경우 실제 Pages) 검증,
작업 기록을 docs/worklogs/에 남긴 뒤 작은 단위로 GitHub에 커밋합니다.
미확정 항목과 실제 검증 실패는 숨기지 말고 다음 단계와 함께 알려주세요.
T0 검증 후 T1~T4는 순서대로, 승인된 MVP 범위에서만 진행합니다.
```

## 기술 미결정 사항과 리스크
- 기존 TS/Canvas 2D/Vite를 v0.1 권장 기준으로 유지. T0에서는 지원 브라우저/호환성 및 기존 파이프라인 검증, T4 Canvas 성능 계측. 렌더 병목 또는 기능 필요성 입증 시 Phaser/Pixi 비교(ADR-001).
- 레퍼런스 세부 분석/인계 권고는 이미 읽었으며 이후 변경 시 다시 검토. 기술 명세의 시뮬레이션 분리·공간해시·정적 배포 원칙은 유지하되 합의된 변경 반영.
- 기획 수치 모두 잠정이므로 승인된 값과 테스트 fixture를 구분. 테마 확정 전 아트 생산/저장·모바일 범위 확대 금지.
- 스택, 성능, 배포 모두 설계 기준일 현재 실행 검증되지 않음.

## QA 연계
[착수 전 리뷰](../reviews/2026-12-18-preimplementation-review.md)의 RD-01/RD-03에 기술 문서 및 태스크로 대응, RD-04/RD-06에 1~2시간 제한 스파이크와 normal/stress 측정안으로 대응(실측 미완료). RD-02는 G0 기획 승인, RD-05는 총괄/기획 문서 상태 갱신이 필요. QA-01~11은 T0~T4 완료 조건과 교차 확인한다. [착수 준비 체크리스트](../tasks/00-preimplementation-readiness.md)는 QA 담당 문서로 직접 수정하지 않는다.
