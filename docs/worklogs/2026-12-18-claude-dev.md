# 2026-12-18 Claude Code 개발 작업 기록

- 작업자 역할: Claude Code (게임 구현, 테스트, 배포 구성)
- 기준 커밋: `73634da` (착수 시점) → 작업 중 `9c26cbf`까지 반영
- 읽은 문서: README.md, CLAUDE.md, AGENTS.md, WORKFLOW.md, docs/planning/ROADMAP.md, docs/design/00-design-brief.md(DRAFT), docs/research/{reference-analysis,technical-analysis,claude-handoff}.md, docs/tasks/00-preimplementation-readiness.md(PROPOSED), docs/reviews/2026-12-18-preimplementation-review.md, docs/worklogs/*

## 1. 작업 시작 시점의 문서 상태

| 경로 | 상태 |
| --- | --- |
| docs/research/ | 착수 직후 커밋됨: 분석·기술 분석·Claude 인계 권고 (권고안, 확정 아님) |
| docs/architecture/ | 없음 (기술 스택 미확정) |
| docs/design/ | `00-design-brief.md` 초안(DRAFT)만 존재 |
| docs/tasks/ | `00-preimplementation-readiness.md` (PROPOSED, 조율 체크리스트) |
| docs/decisions/ | 없음 |
| docs/reviews/ | 착수 전 검토 + QA-01~11 인수 테스트 초안 |

사용자가 이번 세션에서 개발 진행을 직접 요청했다. 기술 설계와 확정 작업 명세가 아직 없으므로, 이번 개발은 다음을 **잠정 기준**으로 진행한다. 확정 문서가 커밋되면 차이를 검토하고 맞춘다.

- 게임 규칙·수치: `docs/design/00-design-brief.md`의 시드값과 7절 인수 기준
- 범위·완료 조건: `docs/planning/ROADMAP.md`의 v0.1.0 완료 기준

## 2. 잠정 기술 결정 (Claude Code 제안, 총괄 미승인)

> ROADMAP의 "미확정 사항: 기술 스택"에 해당한다. 개발을 진행하기 위해 아래 안으로 구현하되, **확정 사항이 아니다.** 총괄/기술 설계에서 다른 스택으로 결정하면 `src/core`(순수 로직)를 유지한 채 렌더링 계층만 교체할 수 있도록 구조를 분리한다.

| 항목 | 잠정 선택 | 이유 |
| --- | --- | --- |
| 언어 | TypeScript | ROADMAP 후보 두 가지 모두 TypeScript |
| 빌드 | Vite | 정적 빌드, 상대 경로(`base: './'`)로 GitHub Pages 하위 경로 대응 |
| 렌더링 | Canvas 2D (엔진 없음) | 도형 기반 임시 그래픽에 충분, 의존성 최소, 번들 작음 |
| 테스트 | Vitest | 게임 로직을 DOM 없이 헤드리스로 검증 |
| 배포 | GitHub Actions → GitHub Pages | 사용자 요청 및 WORKFLOW 6절 |

근거: `docs/research/claude-handoff.md` 2절이 이 조합을 **1순위 실험안**으로 권고한다. 같은 문서의 권고(고정 스텝, seed RNG, 데이터/시뮬레이션/표현 분리, 공간 해시, 스폰 예산+활성 상한+보스 별도 슬롯, 선택 중 정지, 탭 복귀 시 catch-up 제한)를 구현 원칙으로 따른다. 권고의 1~2일 성능 스파이크는 이번 주 일정상 생략하고, 구현 후 적 수 부하 측정으로 대체한다(RD-04/06과 관련, 미결).

Vite `base`는 권고안의 `/survivors-lab/` 대신 `./`(상대 경로)를 사용한다. 하위 경로와 로컬 미리보기 모두에서 동작하며 저장소 이름이 바뀌어도 수정이 필요 없다.

검토 대안: TypeScript + Phaser. 물리·씬·에셋 로더가 필요해지는 v0.2 이후(스프라이트 아트, 사운드, 다수 씬) 재검토 가치가 있다.

### 구조 원칙

`docs/research/claude-handoff.md` 3절의 책임 경계를 축소 적용한다.

- `src/content/` — 수치(`balance.ts`)와 표시 문자열(`content.ts`) 분리. 수치 수정만으로 HP, 속도, 공격 주기, 생성 시간표, 요구 XP 조정 가능.
- `src/core/` — 수학, seed RNG, 공간 해시 등 범용 도구.
- `src/simulation/` — 런 상태와 순서가 있는 전투 시스템. DOM·Canvas를 호출하지 않고 이벤트만 발행. 고정 1/60초 스텝.
- `src/presentation/` — Canvas 렌더러, DOM UI(HUD·메뉴). 시뮬레이션 상태를 읽어 그리기만 한다.
- `src/app/` — 부팅, 입력, 고정 스텝 루프, 화면 상태 전환.
- persistence(저장)는 v0.1 범위 밖(기획 초안 6절 제외 항목).

## 3. 기획 초안에 없어 Claude Code가 보충한 잠정 수치

기획 초안에 명시되지 않아 구현을 위해 임의로 정한 값이다. 모두 `src/data/balance.ts`에 있으며 기획 확정 시 교체한다.

| 항목 | 값 | 비고 |
| --- | --- | --- |
| 논리 화면 크기 | 1280 × 720 wu | 화면 비율 유지(레터박스) |
| 충돌 반지름 | 플레이어 14, 추격형 12, 빠른 적 10, 맷집형 18, 보스 40 | |
| 적 생성 거리 | 플레이어로부터 780~880 wu | 화면 밖(논리 화면 반대각선 ≈ 734 wu) |
| projectile 탄속 | 640 wu/s | 사거리 400 wu 도달 시 소멸 |
| orbit 칼날 수 / 각속도 | Lv1~3: 2/2/3개, 3.2 rad/s | 기획 초안에 칼날 수 없음 |
| 보스 돌진 | 속도 620 wu/s, 거리 420 wu | 기획 초안에 "제한 거리"만 존재 |
| 접촉 피해 | 동시에 닿은 적 중 가장 높은 피해 1회 후 무적 | |
| 시간표 구간 내 생성 속도 | 구간 시작값을 구간 동안 유지 | 초안의 "생성 속도 시작값" 해석 |
| 구간별 적 비중 | 시간표의 등장 종류를 가중치로 혼합 | `spawn.schedule` 참고 |

## 4. 개발 순서와 작업 목록

ROADMAP의 마일스톤과 CLAUDE.md의 구현 우선순위를 따른다. 각 항목은 테스트 후 커밋한다.

| # | 마일스톤 | 작업 | 상태 |
| --- | --- | --- | --- |
| 1 | v0.0.1 | Vite + TS 프로젝트, 실행 화면, Pages 배포 워크플로 | 진행 중 |
| 2 | v0.0.2 | 플레이어 이동(대각선 보정), 적 생성·추적, 자동 공격(projectile), 접촉 피해·무적 | 예정 |
| 3 | v0.0.3 | XP 생성·수거, 레벨업(이월·연속), 3지선다 강화, orbit/pulse, 패시브 3종, 시간표 난이도 | 예정 |
| 4 | v0.1.0 | 보스(예고 돌진), 승리·패배(사망/360초), 결과 화면, 재도전·타이틀, 일시정지·포커스 이탈 | 예정 |
| 5 | v0.1.0 | Pages 배포 후 실제 접속·플레이 확인, 오류 수정 | 예정 |
| 6 | v0.1.1+ | 추가 개선(타격감, 연출, 밸런스 관찰 등) | 예정 |

진행 상황은 아래 "진행 기록"과 "인수인계" 절에 갱신한다.

## 5. 진행 기록

(작업하며 갱신)

## 6. 인수인계

(작업하며 갱신)
