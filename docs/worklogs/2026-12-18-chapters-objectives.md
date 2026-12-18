# 2026-12-18 챕터 데이터·작전 목표 시뮬레이션 작업 기록

- 작업자 역할: Claude Code (총괄 세션이 분기한 보조 세션, 시뮬레이션·데이터 전용)
- 기준 커밋: `552e344` (스토리 아크 제안 문서)
- 기준 문서: [스토리 아크 제안](../research/story-arc-proposal-claude.md) 4절 v0.3. 작업 중 main 에 [7챕터 구성 사용자 확정](../decisions/2026-12-18-campaign-7-chapters.md)이 들어왔다. 챕터 1 = 현행 생존 규칙은 확정과 일치하고, 챕터 2·3의 제목·목표·수치는 여전히 미확정 가안이다. 이번 작업은 시뮬레이션·데이터 부분만 구현하고, 프로덕션 화면에는 노출하지 않는다.
- 충돌 회피: 다른 세션(alien-theme-dev)이 테마 적용 중이라 `src/presentation/*`, `src/style.css`, `src/app/app.ts` 화면 흐름, `src/content/content.ts`, `scripts/smoke.mjs`·`scripts/e2e.mjs`는 수정하지 않았다.

## 1. 구현 내용

| 파일 | 내용 |
| --- | --- |
| `src/content/chapters.ts` (신규) | `ChapterDef` 타입, 챕터 1~3 데이터, `resolveChapterBalance`(덮어쓰기 반영), `validateChapter` |
| `src/simulation/objectives.ts` (신규) | 목표 상태 생성·진행(`updateObjective`), 포획 대상 등장(`updateObjectiveSpawn`), 무전 송신(`updateRadio`), 승리 조건(`objectiveComplete`) |
| `src/simulation/state.ts` | `RunState`에 `chapter`, `objective`, `objectiveRng`, `radio` 추가. `Enemy`에 `captureHp`, `suppressed` 추가. 승리 사유 `extracted`·`captured`, 이벤트 `radio`·`debrisCollected`·`extractionOpen`·`eliteSpawned`·`eliteSuppressed` 추가. `createRunState(seed, balance?, chapter?)` |
| `src/simulation/boss.ts` | `checkOutcome`을 목표 종류별로 분기. 챕터가 보스를 끄면 생성하지 않음 |
| `src/simulation/combat.ts` | 포획 대상은 HP가 임계값 이하가 되면 처치 대신 제압 |
| `src/simulation/enemies.ts`, `weapons.ts` | 제압된 대상은 정지·재배치 없음·밀리지 않음, 조준·탄 충돌에서 제외 |
| `src/simulation/simulation.ts` | 스텝 순서에 무전(시간 직후), 목표 개체 생성(보스 생성 직후), 목표 진행(XP 수거 직후) 추가 |
| `src/debug/hooks.ts` | `__sl.startChapter(id 또는 번호, seed)`, `snapshot()`에 챕터·목표 요약·무전 기록 추가 |
| `tests/objectives.test.ts` (신규) | 27개: 챕터 데이터·검증, 챕터 1 동치성, 무전, 보스 설정, 회수·포획 승패·경계, 결정성 |

### 목표 규칙 (구현 기준)

| 종류 | 승리 | 패배 | 경계 처리 |
| --- | --- | --- | --- |
| `survive` (챕터 1) | 보스 처치 (`boss`) | 사망 / 제한 시간 (`death` / `timeout`) | 현행 v0.1과 같음 |
| `recover` (챕터 2) | 잔해 N개를 모두 주운 뒤 후송 지점 반경 안 (`extracted`) | 사망 / 제한 시간 | 반경은 `거리 ≤ 반경`(경계 포함). 마지막 잔해를 줍는 틱에 후송 반경 안이면 그 틱에 승리. 모두 줍기 전 후송 지점은 무효 |
| `capture` (챕터 3) | 엘리트 제압 후 반경 안 누적 T초 (`captured`) | 사망 / 제한 시간 | 일격에 HP가 0 이하가 되어도 HP 1로 제압. 제압 전 곁에 있는 시간은 세지 않음. 반경을 벗어나도 누적은 유지 |

공통: 같은 틱에 사망과 목표 달성이 겹치면 패배가 우선하고, 제한 시간 마지막 틱의 달성은 승리다(기존 보스 규칙과 같은 원칙).

## 2. 결정과 근거 (작업 중 정한 것, 미승인)

1. **목표 전용 RNG 분리**: 잔해·후송 지점·엘리트 위치는 `seed ^ 0x9e3779b9`로 만든 별도 RNG로 정한다. 전투 RNG(`state.rng`)를 건드리지 않으므로 챕터 1은 난수열이 그대로이고, 다른 챕터도 목표 배치 때문에 적 생성 순서가 바뀌지 않는다.
2. **챕터 덮어쓰기는 밸런스 복사본으로 반영**: 보스 시각·제한 시간·생성 일정·가중치 배율은 `resolveChapterBalance`가 `structuredClone` 복사본에 적용한다. 덮어쓰기가 없는 챕터 1은 원본 `BALANCE` 객체를 그대로 쓴다. 기존 시스템(`enemies.ts`의 일정 조회 등)은 수정 없이 동작한다.
3. **엘리트는 기존 적 종류의 외형을 빌린다**(`baseKind: 'brute'`): `Enemy.kind`에 새 값을 넣으면 렌더러의 `COLORS[kind]` 조회가 깨지므로, 프레젠테이션을 건드리지 않기 위해 종류는 그대로 두고 HP·속도·반경만 덮어쓴다. 전용 외형은 UI 연결 단계에서 `captureHp > 0`으로 구분해 그리면 된다.
4. **무전은 이벤트 + 상태 기록 둘 다**: `events`에 `radio` 이벤트를 넣고(렌더러는 모르는 이벤트를 무시), `state.radio.log`에도 남겨 UI가 나중에 붙을 때 놓친 무전을 다시 보여줄 수 있게 했다. 챕터 1에도 무전 3개가 있다. 이 이벤트는 게임플레이 상태에 영향이 없다.
5. **챕터 1 동치성 검증 방식**: 기능을 넣기 전 코드(`552e344`)에서 고정 입력 시나리오 4개(일반 2, 무적 1, 무적+최대 강화 1, 최장 400초)의 상태 해시(플레이어·적·젬·발사체·통계·결과 + 전투 RNG 위치)를 계산해 테스트에 기준값으로 넣었다. 변경 후 `createRunState(seed)`와 `createRunState(seed, BALANCE, CHAPTERS[0])` 모두 같은 값이다. 기존 41개 테스트는 수정 없이 통과했다.

## 3. 검증

- `npm run check`: lint 통과, 테스트 68개(기존 41 + 신규 27) 통과, 빌드 통과 (main 의 테마 P0 커밋 위로 리베이스한 뒤에도 통과)
- 스모크(`dist`, 하위 경로 서빙)·E2E(`dist-e2e`) 스크립트: 리베이스 후 모두 통과 (스크립트는 수정하지 않음)
- 브라우저(개발 서버, 별도 포트): `__sl.startChapter(3)` 70초 진행 → 엘리트 등장·무전 2개 확인, `startChapter('ch2-crash-site')` → 잔해 5개 회수 후 후송 지점 도착 시 `victory/extracted`, `startChapter(1)` → 생존 목표·무전 1개 확인. 콘솔 오류 없음
- 실제 플레이 밸런스(챕터 2·3 수치가 적절한지)는 검증하지 않았다. 수치는 모두 `[잠정]`이다.

## 4. 미완료 / 다음 작업

1. **UI 연결** (테마 세션 작업이 끝난 뒤): 챕터 선택 또는 진행 흐름, 브리핑·디브리핑 화면, 무전 배너(`radio` 이벤트 또는 `state.radio.log`), 잔해·후송 지점·엘리트·제압·확보 진행도 렌더링, HUD 목표 표시
2. **결과 화면 문구**: `src/presentation/ui.ts`는 승리면 항상 지휘체 제거 문구를 표시한다. `extracted`·`captured` 사유별 문구가 필요하다(현재는 챕터를 화면에서 고를 수 없어 노출되지 않음)
3. **E2E·스모크**: `startChapter` 훅을 써서 챕터 2·3 흐름을 `scripts/e2e.mjs`에 추가 (이번에는 충돌 회피로 손대지 않음)
4. **원거리 사격 개체** (챕터 2 신규 적, 제안 v0.4), **엘리트 보호막** (챕터 3 제안 내용, 미구현)
5. **챕터 4~7**: 구조·파괴 목표, 2부 최종 작전, 연구 해금·진행 저장 (제안 v0.4~v0.5, 스토리 방향 승인 후)
6. **밸런스**: 챕터 2·3을 `npm run sim:balance` 계열 도구로 돌려 승률 확인. 현재 시뮬레이션 도구는 챕터를 인자로 받지 않는다
7. 사용자 결정 대기: 챕터 2·3 목표 구성 승인, 스토리 아크 제안 5절의 남은 항목(최종 작전 설정, 챕터 사이 화면, 실패 처리). 캠페인 길이는 7챕터로 확정됨
