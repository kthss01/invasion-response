# 문서 안내

어떤 문서를 먼저 볼지, 지금 기준이 무엇인지 정리한 목차다. 진행 상황은 [로드맵](planning/ROADMAP.md)과 [작업 08](tasks/08-identity-overhaul.md)을 본다.

## 먼저 볼 것

1. [로드맵](planning/ROADMAP.md) — 지금 상태와 다음 순서
2. [작업 10: 현대전 분대 개편](tasks/10-modern-squad.md) — **지금 하는 일. 이어서 할 때 먼저 읽는다.** 앞선 일은 [작업 09](tasks/09-identity-finish.md). 무엇을 만들었는지는 [작업 08](tasks/08-identity-overhaul.md), 그 앞의 일은 [작업 07](tasks/07-parallel-status.md)
3. [분대 시스템 결정](decisions/2026-12-18-squad-system.md) — 사용자 결정 목록(번호로 인용한다)
4. [공통 협업 규칙](../WORKFLOW.md)

## 설계 (`design/`)

07번과 08번은 문서가 두 개씩 있다. 여러 문서와 세션이 이미 참조하고 있어 이름을 바꾸지 않는다. **번호만 쓰지 말고 파일 이름으로 인용한다.**

| 문서 | 내용 |
|---|---|
| [00](design/00-design-brief.md), [01](design/01-alien-invasion-2d.md) | 초기 기획과 외계 침공 테마 |
| [02-squad-system](design/02-squad-system.md) | 분대 전투, 사격, 병과, 장비 |
| [03-enemies](design/03-enemies.md) | 적 역할, 행동, 챕터 배치, 구현 순서(5.3) |
| [04-strategy-layer](design/04-strategy-layer.md) | 기지, 공포, 위성, 자원, 공중전 |
| [05-research](design/05-research.md), [06-engineering](design/06-engineering.md) | 연구, 제작 |
| [07-game-identity-and-survivor-loop](design/07-game-identity-and-survivor-loop.md) | 게임의 정체성과 뱀서 흐름 |
| [07-soldier-progression](design/07-soldier-progression.md) | 계급, 능력, 스킬 트리 |
| [08-level-design](design/08-level-design.md) | 난이도 곡선과 측정 |
| [08-ui-design-system](design/08-ui-design-system.md) | 화면 색·글자·버튼 규칙 |
| [09-enhanced-soldiers](design/09-enhanced-soldiers.md) | 기계화·유전자·사이오닉. 기갑병과 감응병의 새 기준은 18 |
| [10-art-direction](design/10-art-direction.md) | 그림의 공통 기준 |
| [11-missions-and-maps](design/11-missions-and-maps.md) | 임무 종류, 엄폐물, 실내 맵 |
| [12-rival-faction-and-covert-ops](design/12-rival-faction-and-covert-ops.md) | 인간 적 조직, 비밀 작전 |
| [13-base-defense](design/13-base-defense.md) | 기지 방어전 (테스트 모드에만 있음) |
| [14-prologue](design/14-prologue.md) | 새 캠페인 프롤로그 |
| [15-survivor-shift](design/15-survivor-shift.md) | 뱀서 전환: 전투 중 분대 레벨과 많은 적, 전술 16종 |
| [16-squads-and-fatigue](design/16-squads-and-fatigue.md) | 분대 배속, 피로도, 모집 |
| [17-health-cells](design/17-health-cells.md) | 체력 칸 |
| [18-identity-overhaul](design/18-identity-overhaul.md) | **병과 스킬, 분대 특기와 누적 레벨, 장교 지휘, 기갑병·감응병의 특색.** 02·07·09·16과 어긋나면 이 문서가 기준이다 |
| [19-modern-squad-combat](design/19-modern-squad-combat.md) | **병과 7종, 스킬 찍기, 본부 지원, 지원 화기와 강화, 소형 장비, 시민, 기지 속도, 추락 현장.** 앞의 문서와 어긋나면 이 문서가 기준이다 |

## 작업 (`tasks/`)

| 문서 | 상태 |
|---|---|
| [00](tasks/00-preimplementation-readiness.md)~[03](tasks/03-squad-system.md) | 초기 구현 명세. 참고용 |
| [04](tasks/04-quality-and-campaign-completion.md) | 완주·디자인·소리·이펙트. 대부분 끝남 |
| [05](tasks/05-air-squadron-and-armament.md) | 공중전 편대와 무장. 진행 중 |
| [06](tasks/06-expansion-order.md) | 확장 콘텐츠의 순서와 시작 조건 |
| [07](tasks/07-parallel-status.md) | 병렬 세션 현황과 분담 (2026-12-24까지) |
| [08](tasks/08-identity-overhaul.md) | 병과 스킬, 분대, 장교, 기갑병·감응병, 캠페인 그림, 공중전 결과. 작업 브랜치에 합쳤고 고칠 것과 소리 일부가 남았다 |
| [09](tasks/09-identity-finish.md) | **08의 남은 일.** 시작하는 법, 브랜치, 순서, 맡길 때 할 말 |
| [10](tasks/10-modern-squad.md) | **현대전 분대 개편.** 세션 나누기, 파일 경계, 지킬 것 |

## 그 밖

- `architecture/`, `decisions/ADR-*` — 기술 구조와 기술 결정
- `research/` — 원작과 레퍼런스 조사
- `reviews/` — 검토 의견. 수치와 세부안은 제안이다
- `worklogs/` — 날짜별 작업 기록. 화면 캡처는 `worklogs/img/`
- `planning/archive/` — 옛 README와 로드맵
