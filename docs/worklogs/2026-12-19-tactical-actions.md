# 2026-12-19 수송기 탈출·아이템 사용 버튼·장전 외침 (결정 33·34·36)

- 담당: tactical 세션 (총괄 세션이 띄움)
- 기준: [분대 설계 02](../design/02-squad-system.md) 12.1(수송기 탈출), 12.2(장전 외침), 12.4(아이템 사용 버튼). 12.3(총기 종류)은 범위 밖이다.
- 사용자 원문: "게임 탈출 하는 것도 해줘. 시간 지나면 비행선 오는 것도 있고, 탈출 요청하면 탈출하는 것도 해줘",
  "장전할 때 리로드 이런 말 하면서 하게 해 주고",
  "수류탄이나 메디킷 이런 것도 드는 게 가능하게 해 주고, 아랫쪽에 네모 칸을 둬서 버튼 누르면 할 수 있게 해 줘. 캐릭터마다 들게 하고 버튼 누르면 해당 캐릭터가 쓰는 걸로 해 줘"
- 커밋: `e57a766` 시뮬레이션, `81b15bf` 표현·입력, (이 일지와 함께) 봇 측정 수정

## 만든 것

### 1. 수송기 탈출 (`src/simulation/dropship.ts`, 12.1)

| 단계 | 내용 |
|---|---|
| 호출 | 목표 달성 → 자동(`objectiveArrive` 20초 뒤 도착) · 탈출 요청 → `requestArrive` 30초 뒤 · 시간 초과 → 제한 시간에 도착하도록 `제한 − 20초`에 자동 출발 |
| 착륙 지점 | 회수 목표는 자기 후송 지점, 그 밖은 분대 중심에서 `objectiveRng` 극좌표(결정적). `state.extraction` 을 같은 자리로 연다 |
| 착륙 | `wait` 15초 대기. `boardInterval` 0.5초마다 구역 안 활동 대원을 착륙 지점에 가까운 순으로 한 명씩 태운다(업힌 대원 함께) |
| 이륙 | 남은 활동 대원이 없고 한 명 이상 탔으면 즉시, 아니면 대기 시간이 끝나면. 남은 대원은 전사(`soldierLeftBehind`). `takeoff` 2.5초 뒤 `gone` |
| 결과 | `gone` 에서 판정: 탑승 0 = 전멸 패배, 목표 달성 = 승리, 아니면 요청 철수(aborted) 또는 시간 초과(timeout) 패배. 이륙 중에는 판정 보류. 철수 시 회수 규칙(4.2)은 그대로 |

- 탈출 요청은 결정적 입력 명령이다: `src/simulation/commands.ts` 의 `RunCommand`(`requestExtraction`·`useItem`)를 `state.commands` 에 넣으면 다음 틱 시작에 적용하고 `state.commandLog` 에 남긴다(리플레이 가능).
- 무전: 수송기 출발·30초·10초 전·"램프 개방, 탑승!"·"이륙한다!". 시간 초과 출발 때도 무전한다.
- 예전 즉시 시간 초과 패배·즉시 후송(`openExtraction`·`updateExtraction`·`squadAtExtraction`)은 없앴다.

### 2. 아이템 사용 버튼 (`src/simulation/items.ts`, `src/presentation/tactical/`, 12.4)

- 자동 사용(수류탄 자동 투척 `updateGrenades`, 쓰러지면 구급 키트 자동 안정화 `useMedkit`)을 **명령 사용**으로 바꿨다.
- 사용 방식: 수류탄·투척탄·은폐 연막 = 투척, 구급 키트 = 대상에게 달려가 처치(서 있는 대원 최대 HP 50% 회복, 쓰러진 대원 안정화, 개량 공방 구급 키트 개량이면 일으킴), 전투 자극제 = 자기 사용(무적 5초).
  그 밖에 횟수가 있는 장비(반응 촉진제·추진 보조 장치·제압 충격기·번식 억제제·전개 장갑판)는 칸에 보이되 "아직 사용 불가"(`unsupported`).
- 사용 중(`itemBusy`)에는 사격을 멈춘다. 구급 키트는 이동 중 대형 대신 대상에게 간다.
- 불가 사유: 칸 없음·미지원·횟수 없음·쓰러짐·업는 중·사용 중·탈출함·대상 없음·중단·너무 멂 → 바에서 어둡게 + 툴팁 + 토스트.
- 화면(`tacticalControls.ts`·`itemBarModel.ts`·`itemIcons.ts`·`tactical.css`): 하단 중앙 아이템 바(대원별 초상·칸·남은 횟수·단축키), 1~6 = 대원 첫 칸, Shift+1~6 = 둘째 칸.
  투척은 조준 모드(사거리 원, 클릭 = 던짐, 우클릭·같은 칸 = 취소, 단축키 두 번 = 자동 대상), 구급 키트는 자동 대상 + 연결선. 탈출 요청 버튼(X, 한 번 더 눌러 확인).
  보스 체력 막대·작전 무전 줄은 바가 보일 때 `:has` 로 위로 올린다(상단 HUD 와 겹치지 않음).

### 3. 수송기 연출 (`dropshipSprite.ts`·`dropshipView.ts`)

- 자체 도안 수송기(64×60 저해상도 판에 기하 마스크 → 굵은 외곽선 → 픽셀 굽기, 팬 4프레임, 뒤 램프). 원작 외형을 따르지 않았다.
- 작전 시작 3.4초 이륙(분대를 내려 주고 떠나는 장면), 하강 2.5초, 착륙 램프 개방, 이륙 상승. 착륙 구역 원·연막 신호·먼지·그림자, 상단 카운트다운 표지, 떠오르는 글자.
- 렌더러에는 월드 층 훅 `addWorldLayer('under'|'over')` 와 마우스 조준용 `screenToWorld` 만 짧게 더했다.

### 4. 장전 외침 (`reloadShout.ts`, 12.2)

- 장전 시작 시 말풍선 + 무전 줄. 무기별 문구(소총·산탄총·기관총·저격총) + 가끔 엄호 요청. 대원당 3초에 1회, 화면에 동시 2개까지, 1.4초 표시.
- 문구는 표현층에서 시드 순환으로 고른다(시뮬레이션 RNG 를 쓰지 않음). `squadView.ts` 의 고정 "장전!" 말풍선은 이것으로 대체했다.

## 균형·기준 변화

- 기준 해시: ch1 시드 5 기준 플레이가 `'490aecd4:201'`·21476 으로 바뀌었다. 기준 플레이는 착륙 지점으로 가지 않으므로 수송기가 빈 채로 떠나 전멸 처리된다(예전에는 360초 즉시 시간 초과).
- 봇 측정(`npm run sim:balance`, `tools/balance.sim.ts`) 수정:
  - 착륙 뒤에는 회피 가중치를 `LZ_AVOID`(0.6) 배로 줄여 구역 안에 머문다. 그대로 두면 먼저 탄 대원 뒤로 앵커가 밀려나 남은 대원이 낙오했다(작전 2 시드 1: 3/1 → 4/0).
    → 이후 13cb281(작업 A)에서 착륙 구역 이동을 바꿨다: 비행 중 구역 둘레(`LZ_ORBIT` 160) 선회, 착륙 뒤 회피 0.25배로 접근, `LZ_NEAR` 220 안에서는 회피 없이 한가운데. `LZ_AVOID` 는 없어졌다([squad-sim-core 일지](2026-12-18-squad-sim-core.md) 6.13, 신병 작전 1 은 40 시드 35%).
  - 생존 작전에서 보스가 살아 있는 채 시간 초과 수송기가 오는 중이면 착륙 전까지 보스전을 이어 간다(바로 착륙 지점으로 뛰면 적 사이에서 전멸).
  - 소형 장비를 든 분대(`ITEMS=`)는 예전 자동 사용과 같은 기준으로 명령을 넣는다(밀집 5 이상 투척, 미안정 쓰러짐·HP 40% 아래 구급 키트). 기본 분대는 장비가 없다.
- 측정 결과(시드 10, 기본 분대):

| 작전 | 변경 전(e57a766^, 시드 8) | 변경 후 |
|---|---|---|
| 1 첫 신호(생존·보스) | 승리 6/8 (보스 처치 = 즉시 승리) | 승리 4/10 |
| 2 추락 지점(회수) | — | 승리 10/10, 전원 귀환 |
| 3 사냥(포획) | — | 승리 10/10, 전원 귀환 |

  작전 1 하락은 "보스 처치 = 즉시 승리"가 "보스 처치 → 20초 뒤 착륙 → 마지막 물량 속에서 착륙 지점 도착·탑승"으로 바뀐 탓이다(설계 12.1 의도대로).
  나머지 패배 시드(6·7)는 수송기와 무관한 보스전 전멸이다. 수치(`dropship.objectiveArrive`, 착륙 지점 거리, 착륙 뒤 적 생성)는 [잠정] — 균형 담당 판단이 필요하다.

## 검증

- `npm run check`(lint + vitest + build) 통과. 새 테스트 `tests/tactical-actions.test.ts`(13), `tests/tactical-view.test.ts`(7), 기존 테스트를 새 흐름으로 고침(`tests/helpers.ts` 의 `untilLanded`·`untilOutcome`·`flyOut`).
- 헤드리스 Chrome: smoke, e2e, chapters, base, basebuild, air, command, squad-hud, campaign 통과. 새 `scripts/e2e-tactical.mjs`(작전 시작 이륙, 바 칸·횟수·단축키, 불가 칸·툴팁, 상단 HUD 와 겹침 없음, 조준·투척·우클릭 취소·두 번 자동, Shift+1 구급 키트 회복, 장전 말풍선 2개·무전 줄, X 확인 → 탈출 요청 30초 카운트다운, 착륙·탑승·이륙, 철수 결과 전원 귀환, 콘솔 오류 없음) 통과.
- 디버그 훅(`hurryDropship`·`toExtraction`·`spawnEnemy`·`tacticalInfo`)은 e2e 빌드 전용이다. 공개 빌드에 노출하지 않는다.

| 아이템 바 | 투척 조준 | 구급 키트 |
|---|---|---|
| ![](img/2026-12-19-tactical/1-item-bar.png) | ![](img/2026-12-19-tactical/2-throw-aim.png) | ![](img/2026-12-19-tactical/4-medkit-run.png) |

| 장전 외침 | 탈출 요청 | 착륙 램프 |
|---|---|---|
| ![](img/2026-12-19-tactical/5-reload-shout.png) | ![](img/2026-12-19-tactical/6-extraction-called.png) | ![](img/2026-12-19-tactical/8-landed-ramp.png) |

| 탑승 | 이륙 |
|---|---|
| ![](img/2026-12-19-tactical/9-boarding.png) | ![](img/2026-12-19-tactical/10-takeoff.png) |

## 다른 세션 파일을 건드린 곳 (짧은 연결)

- `src/presentation/renderer.ts`(alien-theme-dev): `WorldLayer`·`addWorldLayer`·`screenToWorld`, 목표 아래층 뒤·글자 뒤에서 층 호출.
- `src/presentation/squadView.ts`(squad-hud): `drawReload` 의 고정 "장전!" 말풍선 제거(장전 외침으로 대체).
- `src/app/app.ts`(chapter-system): `TacticalControls` 생성·키 처리·이벤트 전달, 철수 버튼 → `requestExtraction` 명령.
- `src/presentation/ui.ts`·`objectiveText.ts`: 수송기 문구·철수 버튼 라벨.
- 새 이벤트(sound 세션에 알림): `dropshipInbound`·`dropshipLanded`·`soldierBoarded`·`dropshipTakeoff`·`soldierLeftBehind`·`itemUsed`·`itemFailed`.

## 남은 일

- 미지원 소형 장비 5종(반응 촉진제·추진 보조 장치·제압 충격기·번식 억제제·전개 장갑판)의 명령 사용.
- 일시정지 중 조준 유지·명령 예약 여부(지금은 일시정지하면 조준을 취소한다).
- 수송기 지원 업그레이드(도착 단축·대기 연장 등)와 기지 연결.
- 작전 1 마지막 구간 균형(위 표). 착륙 지점 거리·착륙 뒤 적 생성 조정 여부.
- 모바일·터치 조작(아이템 바 탭·조준)은 확인하지 않았다.
