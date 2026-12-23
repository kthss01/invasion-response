# 작업 04 — 캠페인 완주·디자인·사운드·이펙트 강화 (병렬 세션)

- 작성: 2026-12-23, 총괄 세션
- 기준: main `bb8b999`
- 사용자 원문(2026-12-23): "현재 문서 커밋된 거 확인해서 작업 더 진행해야 할 거 세션 추가해서 진행해 줘. 그리고 전반적인 디자인과 사운드 개선을 진행해 줘. 그리고 이펙트 효과도 좀 더 강화해 줘"
- 근거 문서: [공중 편대·지도·구조·경제 검토](../reviews/2026-12-19-air-fleet-worldmap-rescue-economy.md), [전투·음향·디자인 리뷰](../reviews/2026-12-19-gameplay-audio-visual-review.md), [진행 재검토](../reviews/2026-12-19-progress-and-repo-rename.md), 각 작업 일지의 "남은 일"

검토 문서의 수치와 세부안은 제안이다. 구현에 쓰면 [잠정]으로 표시한다. 사용자 의견(검토 문서 0절)은 결정 47~51로 옮겼다.

## 1. 현재 확인된 문제 (총괄이 코드와 화면 캡처로 확인)

1. **캠페인을 끝까지 할 수 없다.** 시뮬레이션 작전 정의(`src/content/chapters.ts`)가 챕터 1~3뿐이다. 4~7과 엔딩이 없다.
2. **전장이 단조롭다.** 어두운 격자 바닥에 같은 장식이 반복되고, 장소를 알아볼 지형이 없다.
3. **전투 글자가 겹친다.** 피해 숫자와 "치명!"이 한자리에 쌓여 적과 대원을 가린다.
4. **화면 버튼이 겹친다.** 오른쪽 아래 소리 버튼이 작전 화면의 일시정지, 지휘소의 감시 진행 버튼과 겹친다.
5. **지휘소 지도가 작다.** 지도 패널 높이의 절반 정도만 지도가 차지한다.
6. **기지 화면이 비어 보인다.** 대부분이 굴착 전 지층이고, 다음에 할 일이 첫 화면에 없다.
7. **CI가 일부 E2E만 돌린다.** campaign·air·command·basebuild·squad-hud·tactical·sandbox·portraits·fire-fx는 CI에 없다. README는 v0.1 안내로 남아 있다.

## 2. 1차 작업과 담당

| 담당 세션 | 범위 | 주 소유 파일 | 로컬 포트 |
|---|---|---|---|
| chapter-system | 챕터 4~7 작전·보스, 연결체 행동, 엔딩까지 완주 | `src/simulation/*`, `src/content/chapters.ts` | 4401~4409 |
| air-combat | 결정 47·48: 런 중 카드 제거, 파일럿·기체 육성, 추락 연출, 공중전 이펙트 | `src/air/*`, `src/presentation/air/*`, `src/meta/air.ts` | 4411~4419 |
| command-center | 결정 49: 지도에서 미션 선택, 시작 권역·난이도 선택 | `src/presentation/command/*`, `src/presentation/title/*` | 4421~4429 |
| strategy-layer | 결정 51: 자원 장부 측정, 자원 수급 미션, 시한 계산 | `src/meta/strategy/*`, `src/meta/missions.ts` | 4431~4439 |
| alien-theme-dev | 화면 디자인: 기지·병영·출격 준비·작전 HUD 배치 | `src/presentation/base/*`, `src/presentation/ui.ts` | 4441~4449 |
| sound | 효과음 타격감·믹싱·장면 음악·환경음 | `src/audio/*` | 4451~4459 |
| combat-fx (신규) | 지상 전투 이펙트 | `src/presentation/fx/*` (신규) | 4461~4469 |
| battlefield-art (신규) | 전장 지형과 장소감 | `src/presentation/terrain/*` (신규) | 4471~4479 |
| qa-ci (신규) | E2E의 CI 편입, README·ROADMAP 갱신, 완주 회귀 검사 | `.github/workflows/*`, `scripts/*`, `README.md` | 4481~4489 |
| level-design (신규) | 결정 53: 캠페인 전체 난이도 곡선, 몬스터 난이도, 작전 안의 흐름 | `src/content/balance.ts`의 난이도·생성 수치, `docs/design/08-level-design.md`(신규) | 4491~4499 |

난이도 역할 나눔: 챕터 4~7의 작전·적 행동은 chapter-system이 만들고, 그 난이도 수치와 병과 균형 조정은 level-design이 맡는다. 자원 보상은 strategy-layer, 공중전 난이도는 air-combat이 맡고 level-design은 전체 곡선에 맞는지 검토한다.

## 3. 2차 작업 (1차 결과가 필요한 것)

- 결정 50 구조 미션과 영입 선택: squad-meta. chapter-system의 챕터 4~7이 끝난 뒤 목표 시스템 위에 만든다.
- 편대 전투와 무장 검토: air-squadron. [작업 05](05-air-squadron-and-armament.md)로 옮겼다.
- 테스트 모드에 새 챕터·이펙트·구조·자원 미션 프리셋 추가: sandbox.

## 4. 공통 규칙

- `renderer.ts`와 `app.ts`는 여러 세션이 만진다. 새 코드는 자기 폴더에 두고, 이 두 파일에는 호출 한두 줄만 넣는다. 넣기 직전에 rebase한다.
- 저장 형식 번호(현재 10)는 여러 세션이 올릴 수 있다. **푸시 직전에 rebase해서 비어 있는 다음 번호**를 쓰고, 마이그레이션을 순서대로 잇는다.
- 이펙트·지형·화면 작업은 시뮬레이션 결과를 바꾸지 않는다. 연출용 난수는 게임 RNG와 분리한다.
- 여러 세션이 한 컴퓨터를 쓴다. 측정 스크립트는 1분 안팎으로 나누고, 서버는 자기 포트만 쓰며 자기가 띄운 것만 끈다.
- 그림과 화면은 [디자인 공통 기준](../design/10-art-direction.md)을 따른다. 확장 콘텐츠 순서는 [작업 06](06-expansion-order.md)에 있다.
- 원작의 이름·그림·UI·곡을 베끼지 않는다. 외부 파일은 사용자 승인 전에 내려받지 않는다.
- 확인하지 않은 것(직접 플레이, 청취)은 하지 않았다고 적는다.

## 5. 완료 조건

- 새 캠페인에서 챕터 7과 엔딩까지 자동 완주가 되고, 저장·이어하기가 유지된다.
- 바뀐 화면마다 전후 스크린샷이 있다(1366×768, 1920×1080). 버튼 겹침과 가로 스크롤이 없다.
- 이펙트를 켠 상태에서 적 350, 분대 6명 장면의 프레임 비용을 전후로 비교해 기록한다.
- 모든 E2E가 CI에서 돈다. `npm run check`가 통과한다.
