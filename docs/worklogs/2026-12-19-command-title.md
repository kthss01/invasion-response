# 2026-12-19 지휘소(지구 상황판)·타이틀 화면

## 목표

- 사용자 요청: "지휘소 화면도 엑스컴처럼 넣어줘", "게임 시작화면도 마찬가지로", "2D니까 카툰 느낌 살짝 나도 좋을 듯해" (결정 22~24)
- 범위: 새 폴더 `src/presentation/command/`, `src/presentation/title/`의 화면과 개발용 미리보기 훅. **app.ts 통합은 chapter-system 세션이 맡는다.**
- 기준 문서: `docs/design/04-strategy-layer.md` 7.7(지휘소 뷰 모델), 0.5(시간 모델), 3(지역·공포·위성·월간 보고), 7.1(원작 모사 금지), 7.4·7.6

## 한 일

### 지휘소 화면 (`src/presentation/command/`)

| 파일 | 내용 |
| --- | --- |
| `model.ts` | 7.7 `CommandViewModel`·`AreaView`·`RegionView`·`ContactView`·`MissionPinView`·`AlertView`·`ScheduledView` 타입을 **이름·필드 그대로** 정의. 시계(`makeClock`), 남은 시간 표시, 구조 열쇠(`structureKey`), 위성 발사 가능 판정, 공포 미리보기 문구 |
| `geo.ts` | 자체 손그림 대륙 다각형 → 1.5° 격자(240×92). `lonLatToMap`(경위도 → 0~1 `mapX`·`mapY`), 같은 땅덩이 안에서 가까운 지역으로 칠하는 `regionGrid` |
| `map.ts` | 지도 캔버스(720×276, 3px 칸 점묘): 굵은 해안선, 공포 색, 지역 경계, 이탈 지역 빗금, 밤 그림자, 위성 탐지권 점선 고리, 비행체 꼬리, 선택 지역 맥동 |
| `view.ts` | 순수 렌더: 상단 띠(표장·시계·월 진행·자원·위협), 왼쪽(예정 사건·진행 중 상황), 가운데(지도·범례·권역 카드), 오른쪽(지역 상세·위성 발사·권역 보너스·전 지구 요약), 아래(기지 바로가기 6·감시 속도·감시 진행), 사건 카드 |
| `commandScreen.ts` | 컨트롤러. `show/hide/update`, rAF 루프에서 `advance(실시간×속도)`, Space=감시 진행/중지, Enter=카드 기본 행동, 키 전파 차단 |
| `pixel.ts`·`icons.ts` | 글자 격자 픽셀 아이콘 + 8방향 자동 검은 외곽선(카툰). 조직 표장(방패·행성·궤도 띠·별·갈매기) 자체 디자인 |
| `mock.ts` | 결정적 목업 캠페인(난수 없음). 내부 절대 시각 상태 → `buildVm()` → 7.7 뷰 모델. **메타 변환 함수의 본보기** |
| `preview.ts` | `__sl.commandMock()` 개발 훅 (`window.__slCommand`) |

사건 카드(시간 정지·확인 대기): 위성 가동, 비행체 탐지(요격기 출격/추적만), 연구 완료, 납치 3곳 동시 발생(작전실로/상황판으로), 제작 완료, 대원 복귀, 월간 보고. 위성 발사(재고·관제 용량 판정, 2일 뒤 가동)도 지역 상세에서 된다.

### 타이틀 화면 (`src/presentation/title/`)

- 군 지휘 단말기 분위기: 어두운 상황판 점묘 지도 배경 + 본부에서 도는 레이더 빔 + 빔이 지나갈 때 밝아지는 외계 신호(고정 위치, 결정적), 부팅 문구, 주사선
- 조직 표장 + 카툰 워드마크(굵은 외곽선·그림자·살짝 기울임). 게임 이름은 `content`의 `GAME_TITLE`
- 메뉴: 이어하기(저장 있을 때만, 이때 기본) / 새 캠페인(저장 있으면 덮어쓰기 확인) / 설정(음량 3종·화면 흔들림·움직임 줄이기) / 제작진(CC0 에셋 출처·자체 합성 사운드·비공식 팬 프로젝트 알림)
- ↑↓ 순환, Esc로 하위 패널 닫기(연 메뉴에 초점 복귀), 키 전파 차단
- `__sl.titleMock(hasSave)` 개발 훅 (`window.__slTitle`)

### 미술 방향 (결정 24 카툰 느낌 살짝)

- 굵은 검은 외곽선(`--ink`), 통통한 버튼(아래 그림자·눌림), 밝지만 읽히는 색, 픽셀 아이콘 외곽선. 공포는 6칸 막대(4 주황, 5 빨강 점멸)
- 원작의 파란 홀로그램 배색·3D 지구본·상단 자원 막대 배치·아이콘·로고·글꼴을 쓰지 않음(7.1). 지도는 평면 도법

### 2차 (같은 날): 시작 화면 "엑스컴스럽게" 보강·사운드·공중전 연결 자리

- 타이틀: 상단 기밀 등급 띠(노랑·검정 사선 테두리), 표장 옆 기밀 도장(찍히는 연출), 화면 네 귀퉁이 꺾쇠, 부팅 문구 5줄 + `> 명령 대기` 프롬프트와 깜박이는 블록 커서
- 사운드(결정 25, `src/audio`): 부팅 줄마다 단말기 타자음, ↑↓ 메뉴 이동 탭음, Esc·뒤로 버튼 뒤로음. 버튼 클릭음·확인음은 사운드 모듈이 자동으로 낸다
- 타이틀 설정 음량(전체·음악·효과음 0~100) ↔ 사운드 엔진 버스(0~1). 목업은 `preview.ts`의 `settingsFromAudio`·`applyAudioSettings`로 바로 적용한다(통합 때 그대로 쓰면 된다)
- 지휘소 사건 카드 경보음: 비행체 → `alarm_ufo`, 납치·미션 → `alarm_mission`, 월간 보고 → `alarm_report`, 연구 → `research_done`, 제작·시설 → `build_done`, 그 밖 → 확인음. Space 감시 진행/중지에도 단말기 소리
- 요격 공중전 연결 자리: 비행체 카드의 `요격기 출격` = `act(alertId, 'openIntercept')`, `alert.targetId` = contactId. `model.airContactOf(vm, contactId)`가 공중전 계약 `AirLaunch.contact`(`squad/contract`의 `AirContact`)를 만든다. 통합 측이 출격 기체·외계 진척 단계·시드를 붙여 air-combat 세션의 `startAirRun(launch)`를 부르고, `onAirEnd(report)` 결과를 메타가 반영한 뒤 `update(vm)` 한다. `UfoClass`는 공통 계약 타입을 쓴다

## 7.7 계약과의 대응 (통합 담당 참고)

- 화면은 7.7 `CommandViewModel`을 그대로 받는다. 아래는 **확장(선택 필드)** — 메타가 채우지 않아도 동작한다.
  - `orgName`, `baseName`, `hqRegionId`(본부 표장·처음 선택 지역), `alienStageMax`, `shortcuts`(바로가기 꼬리표), `report`(월간 보고 상세 서류)
  - `AlertView.targetId`: `openIntercept` → contactId, `openAbduction` → 납치 groupId. 카드 안에 비행체 정보·납치 카드 3장을 보여 주는 데 쓴다
- 7.7은 납치 선택·월간 보고를 별도 화면(`openAbduction`·`openReport`)으로 두지만, 이 화면은 카드 안에서 바로 납치 3곳 카드와 보고 서류를 보여 준다. 별도 화면이 생기면 행동 ID로 넘기면 된다.
- 콜백 (`CommandActions`): 7.7의 `toggleScan()`, `advance(hours)`, `launchSatellite(regionId)`, `act(alertId, actionId)`, `selectRegion?(regionId)` + 확장 `openFacility(id)`, `exit()`
- 감시 속도: 실시간 1초에 [2, 6, 24]시간, 기본 6시간(7.7) [잠정]
- 지역 위치: `mapX`·`mapY` = `lonLatToMap(경도, 위도)` (경도 −180~180, 위도 80~−58 평면 도법). 목업 지역 ID: `na-west na-east central-am sa-north sa-east sa-south eu-west eu-north eu-east af-north mideast af-south asia-east asia-south oceania`, 권역 `area_na area_sa area_eu area_afme area_apac`

### 통합 방법 (chapter-system 세션)

```ts
import { CommandScreen } from './presentation/command/commandScreen';
import { TitleScreen } from './presentation/title/titleScreen';

const command = new CommandScreen(uiHost, {
  toggleScan: () => { campaign.running = !campaign.running; command.update(toVm(campaign)); },
  advance: (h) => { meta.advanceUntilEvent(campaign, h); command.update(toVm(campaign)); }, // 사건 시각에서 정확히 멈춤 + running=false
  launchSatellite: (id) => { ... },
  act: (alertId, actionId) => { ... },   // openIntercept → 요격 지시/공중전 런, openAbduction → 작전실 …
  openFacility: (id) => { ... },          // 기지 화면(src/presentation/base) 열기
  exit: () => { ... },
});
command.show(toVm(campaign));
```

- `update(vm)`은 매 프레임 불러도 된다: `structureKey`가 같으면(시각·남은 시간만 다름) 글자만 고치고, 핀·카드·선택 등 구조가 바뀌면 다시 그린다.
- 루프는 `vm.running && vm.alerts.length === 0`일 때만 `advance`를 부른다. 사건이 생기면 소유자가 `running=false` + `alerts`에 카드를 넣는다(목업 `mockAdvance` 참고). 탭 전환 뒤 큰 dt는 프레임당 0.1초로 자른다.
- 타이틀: `new TitleScreen(host, { newCampaign, continueCampaign, changeSettings })`, `show(vm)` / `hide()`. 설정 저장(localStorage 등)은 소유자 몫.
- 두 화면 모두 표시 중 `document` keydown에서 `stopPropagation`으로 app.ts의 window 키 입력(Enter/Space로 런 시작)을 막는다.
- z-index: 지휘소 6, 타이틀 7. CSS는 각 컨트롤러가 import한다(`command.css`, `title.css`).

## 검증

- `npm run check` (lint + 단위 테스트 + 빌드) 통과
- 단위 테스트 `tests/command-model.test.ts`(시계, 감시 진행 결정성 — 50시간 단위와 0.37시간 단위가 같은 사건 순서, 목업 → 7.7 뷰 모델, 위성 발사, 방치 → 이탈·월간 보고, 지도 격자, 픽셀 아이콘), `tests/title-model.test.ts`
- E2E `node scripts/e2e-command.mjs <E2E 빌드 URL> [스크린샷 폴더]` — 63개 항목 모두 통과(2차: 기밀 띠·도장·꺾쇠, 커서, 설정 → 사운드 엔진 음량) (`npm run build:e2e` 후 `node scripts/serve.mjs dist-e2e <포트>`)
  - 타이틀: 메뉴 순서·초점·화살표 순환, 덮어쓰기 확인, 설정 반영, 제작진, 저장 없음 메뉴, 키 새지 않음
  - 지휘소: 지역·권역·바로가기 수, 시계, 지도 그려짐, 지역 선택(표지·캔버스·권역 카드), Space 감시 → 사건 시각 정지(3일 14:00), 카드 지역 자동 선택, Enter 기본 행동, 요격 → 추락지 핀, 연구·납치·제작·복귀·비행체·월간 보고 순서, 남은 시간 갱신, 이탈 1/7, 위성 발사(재고 0·2일 뒤 가동·막힘 이유), 좁은 화면 넘침 없음, 외부 리소스 없음, 콘솔 오류 없음

스크린샷 (`docs/worklogs/img/2026-12-19-command-title/`):

| 파일 | 장면 |
| --- | --- |
| `1-title.png` / `1b-title-nosave.png` | 타이틀 (저장 있음 / 없음) |
| `2-title-settings.png` / `3-title-credits.png` | 설정 / 제작진 |
| `4-command.png` | 지휘소 첫 화면 |
| `5-ufo-detected.png` | 비행체 탐지 카드 |
| `6-missions.png` | 납치 3곳 카드 |
| `7-map-pins.png` | 지도 핀·남은 시간 |
| `8-monthly-report.png` | 월간 보고 서류(등급 도장) |
| `9-after-report.png` | 보고 뒤 이탈 도장·위성 발사(재고 없음) |
| `10-narrow.png` | 좁은 화면(820px) |

## 남은 일

- [ ] 메타: 캠페인 상태 → `CommandViewModel` 변환 함수와 사건 시각 정지 진행 (목업 `buildVm`·`mockAdvance` 참고) — 전략층/메타 세션
- [ ] app.ts 통합: 타이틀 → 새 캠페인/이어하기 → 지휘소, 바로가기 → 기지 화면, 요격 → 공중전 런 — chapter-system 세션
- [ ] 요격 지시 화면(7.5), 납치 선택 별도 화면, 새 캠페인 시작 권역·난이도 선택 화면 (아직 없음)
- [ ] 화면 흔들림·움직임 줄이기 설정 저장·적용 (음량은 사운드 엔진에 연결됨)
- 음량 창구: 사운드 세션 결정(main e7c44bd)대로 오른쪽 아래 소리 버튼은 그대로 두고, 타이틀 설정은 같은 값을 보여 주는 두 번째 창구다. 저장은 `audio.engine.settings` 한 곳. 타이틀 소유자는 `audio.engine.onChange`를 구독해 `settingsFromAudio`로 표시를 맞추고 닫을 때 해제한다(목업 `openTitleMock` 참고)
- [ ] 실제 앱 타이틀 교체: app.ts에서 시작 시 `TitleScreen.show(vm)`(chapter-system), `ui.ts`의 기존 타이틀 숨김(alien-theme-dev) — 각 한두 줄
- [ ] 아주 좁은 화면에서 지역 이름표 겹침 (820px까지는 확인)
- [ ] `package.json`에 `test:e2e:command` 스크립트 추가 (공유 파일이라 이번에 손대지 않음)
- 명칭(조직명·기지명·요격기 이름)과 수치(감시 속도, 목업 공포·지원금)는 모두 [잠정]
