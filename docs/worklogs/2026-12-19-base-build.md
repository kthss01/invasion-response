# 2026-12-19 기지 건설 (전략층 04 1절)

- 작성: Claude (기지 건설 세션)
- 기준 문서: [전략층 설계 04](../design/04-strategy-layer.md) 1.2~1.4절·2.2~2.3절·3.4절·7.3절, [연구 05](../design/05-research.md) 3.2절·10절, [제작 06](../design/06-engineering.md) 3.3절
- 사용자 요구: "기지 건설하는 부분도 있잖아… 엑스컴 시스템은 그냥 가능하면 다 채용해줘", "디자인도 지금은 2D지만 엑스컴 느낌", "2D니까 카툰 느낌 살짝", "기지 건설도 세션 나눠서 바로 개발해줘"
- 수치·명칭은 모두 **[잠정]**이다.

## 커밋

| 커밋 | 내용 |
|---|---|
| 6590edb | 규칙: `src/content/facilities.ts`, `src/meta/facilities/*`, `tests/facilities.test.ts` |
| e778b75 | 기지 단면도 화면 `src/presentation/basebuild/*`, 검증 훅 `__sl.baseBuildMock()`, `scripts/e2e-basebuild.mjs`, `tests/facilities-view.test.ts`, 이 일지 |

| (이 커밋) | 지휘실 격자 위젯 `createHubGrid`, 희귀 원료 표시명 "공명 결정"(05·04 1471bf2와 맞춤) |

## 규칙 (`src/meta/facilities/`)

캠페인 상태와 **독립된** `BaseLayout`을 다룬다. DOM·`Math.random`·`Date.now`를 쓰지 않는다. 모든 함수는 입력을 바꾸지 않는다.

| 함수 | 하는 일 |
|---|---|
| `newBaseLayout(seed)` | 7열 × 4층(가운데 3열 = 승강 통로). 1층 승강 통로 + 위성 관제소 1 + 발전실 2(인접). 지열 분출 칸 2~3개(2~4층, 캠페인 시드) |
| `quoteExcavate` / `excavate` | 굴착 견적·주문. 비용 10/20/40/80(층), 5일. 위층 승강 통로가 완공돼야 하고, 같은 층의 굴착된 칸(또는 굴착 대기 칸)과 가로로 이어져야 한다. 동시 3칸, 넘으면 대기 |
| `quoteBuild` / `build` / `buildOptions` | 건설 견적·주문·칸별 메뉴. 조건: 통로 열은 승강 통로만, 굴착(또는 굴착 대기), 빈 칸, 지열 전용, 하나뿐, 연구 해금(`facility:<id>`), 병장 이상, 인력(순번별), 여유 전력, 자금·재료. 굴착 중인 칸에는 **건설 예약**(굴착 완료 후 시작) |
| `cancelJob` | 작업 취소, 낸 자금·재료 전액 환불. 굴착 취소는 그 칸의 건설 예약과, 이어짐이 끊긴 대기 굴착을 연쇄 취소 |
| `checkDismantle` / `dismantle` | 철거: 자금·재료는 돌려주지 않고 전력만 회수. 승강 통로·진입 관문실은 불가. 발전 시설 철거로 여유 전력이 음수가 되면 불가 |
| `advanceDays(layout, n)` | 하루씩: 진행 작업 −1일 → 끝난 작업 id 순 반영 → 대기 작업 시작. 건설 완공 순간 공작동 인접 환급(`refund`) |
| `facilityEffects(layout)` | 다른 규칙이 읽는 값: 연구동 수·인접 쌍·연구 배수, 공작동 수·인접 쌍·환급률·기술자 보너스, 위성 용량, 발전 공급·소비·여유, 유지비, 장교 훈련 시설·개량 공방·격리 수용실·통신 해독실·진입 관문실·감응 시험실 유무, 굴착 가능한 가장 깊은 층 |
| `researchStaffing(layout, scientists)` | 05의 `ResearchStaffing` 그대로 |
| `engineeringStaffing(layout, staffEngineers)` | 06의 `EngineeringStaffing` 모양 `{ engineers, workshops, workshopAdjacency }` |
| `parseBaseLayout(raw, quarantine)` | 저장값 읽기. 모양이 틀리면 `null`, 알 수 없는 시설 ID는 지우고 `facility:<id>`로 격리 목록에 알린다(ADR-003 방식) |

- 자금·재료는 `BuildContext`로 **읽기만** 한다. 결과의 `funds`·`items`(양수 = 지불, 음수 = 환불)를 호출자가 캠페인에서 빼거나 더한다.
- `BuildContext.engineers`는 공작동 보너스를 **포함한** 총 기술자다(`staff + facilityEffects().engineersBonus`).

### 결정 (04에 없거나 해석이 필요한 것, 모두 [잠정])

04 문서 1.5절에 그대로 반영됐다(main d9197b1). 이후 기준은 04 1.5절이다.

1. **전력 예약**: 소비 시설은 착공(주문) 순간부터 전력을 예약한다. 발전 시설은 완공돼야 공급한다. 그래서 "운영 중 전력 부족"(04 1.4)이 생기지 않는다.
2. **발전 인접**: "인접 전력 시설마다 +2"를 시설마다 적용한다. 맞닿은 쌍 하나 = 양쪽 +2씩 = 합계 +4. 견적의 전력 변화에도 이웃이 받는 +2를 더한다.
3. **굴착 연결**: 원작처럼 승강 통로에서 가로로 이어서만 판다(04는 "위층부터"만 적음). 통로 칸은 위층 승강 통로가 완공돼야 판다.
4. **관제소 인력 조건**: "기술자 5 + 기존 관제소당 10"의 기존 관제소에 대형 관제소와 건설 중인 것을 함께 센다. 연구동·공작동 순번도 건설 중인 것을 센다.
5. **대형 관제소·결정 발전실의 "비행체 부품 2"**: 원작 구조에 맞춰 대형 관제소 = `craft:ufo-nav` 2, 결정 발전실 = `craft:ufo-power` 2로 정했다. 진입 관문실의 "수호체 지휘 장치"는 05 G6의 `artifact:nest-device`로 연결했다.
6. **취소 환불**: 진행 중이어도 전액 환불. 원작 확인 전 단순안이다.
7. **공작동 환급**: 06 3.3대로 시설 건설비(자금)를 완공 순간 `min(35%, 7% × 쌍)`만큼 돌려준다. 완공된 그 공작동이 새로 만든 쌍도 센다.
8. **격납고 칸**은 격자 밖 시설이라(04 4.3) 여기서 다루지 않는다. **분대 확장 조건**은 `facilityEffects().officerSchool`로 읽는다.

## 화면 (`src/presentation/basebuild/`)

- `draw.ts`: Canvas 단면도. 하늘·위장 건물·안테나·격납고 문 → 지상 고정 방 5개(승강 통로 좌 2, 우 3) → 지층 4층. 픽셀 단위 U = 3px.
  - 칸: 암반(깊을수록 어두운 흙, 바위), 지열 분출(주황 균열과 김), 굴착 중(깎인 굴·비계·드릴 불꽃·진행 막대·남은 일수), 굴착 대기(점선), 빈 칸, 건설 중(철골 가새·흐릿한 시설·남은 일수), 완공(불 켜진 방 + 시설별 소품: 실험대·표본 관, 작업대·크레인, 화면 벽·케이블, 터빈, 용광로, 수용 칸 등 + 큰 머리 인원 1~2명이 오간다).
  - 인접: 같은 묶음 쌍 사이에 연결 통로와 깜빡이는 빛줄기, 꼬리표("+10%", "환급 7%", "위성 +1", "전력 +4").
  - 승강기 차량이 완공된 통로 사이를 오르내린다. 선택 칸은 앰버 모서리 괄호. 건설 메뉴에 마우스를 올리면 그 칸에 반투명 미리보기.
  - 살짝 카툰: 굵은 어두운 외곽선, 둥근 모서리, 단단한 그림자, 큰 머리 인원. 원작 홀로그램 배색·장식·배치는 쓰지 않았다.
  - `prefers-reduced-motion`이면 애니메이션을 멈춘다.
- `view.ts`: DOM. 상단 요약(날짜·자금·과학자·기술자·위성·연구 속도·제작 환급·유지비·전력 막대), 오른쪽 칸 패널(굴착/건설 목록/철거 확인/작업 취소, 비용·기간·전력 변화·유지비·인접 미리보기·부족 사유), 아래 작업 대기열(누르면 그 칸 선택).
- `screen.ts`: `BaseBuildScreen(host, actions)`. 화면 상태(선택 칸·미리보기·철거 확인)만 들고, 행동은 `BaseBuildActions`(excavate·build·cancel·dismantle·advance?·close?)로 넘긴다. 소유자가 규칙을 적용한 뒤 `update(vm)`. 방향키로 칸 이동, Esc로 선택 해제 → 닫기.
- `model.ts`: `cellStatus`, `shortageText`, `dayLabel`, **`toBaseLayoutView(layout)`**(지휘실 단면도의 `BaseLayoutView`로 변환).
- `hubGrid.ts`: **지휘실 격자 위젯** `createHubGrid(layout, { onCell(floor, col, status) })`. 지하 격자만 Canvas로 그리고(`drawBaseGrid`), 칸마다 투명 버튼(`data-cell="층-열"`, `.bb-hubcell.shaft`·`.steam`, title·aria-label)을 겹친다. 문서에 붙어 있는 동안 스스로 애니메이션하고, 다시 그려져 떨어지면 멈춘다. alien-theme-dev의 경계 제안(지휘실 지상 방 줄·"다음 행동"은 기지 화면, 지하 격자는 이 폴더)에 따른 것이다.
- `preview.ts`: 개발용 목업. 실제 규칙으로 25일 동안 지은 기지(연구동 인접, 발전 인접 3쌍, 공작동, 건설·굴착·대기 작업)를 띄운다. 시간 진행 버튼(+1일, +5일)은 목업에만 있다.

## 통합 (다른 세션 요청)

- **squad-meta: 완료 (main 2a3f3e1)**. `CampaignState.base`, `src/meta/base.ts`의 `excavateCell`·`buildFacility`·`cancelBaseJob`·`dismantleFacility`·`buildContext`·`advanceCampaignDays`, 저장 형식 4(과도기 시설을 완공 상태로 옮김). 자금은 06 임시 규칙(시료 1:1). 월 유지비와 위성 용량은 아직 쓰는 규칙이 없다. 요청했던 내용: `CampaignState.base: BaseLayout` 추가, 새 캠페인에서 `newBaseLayout(c.seed)`, 저장 마이그레이션에서 없으면 `newBaseLayout(seed)`, 있으면 `parseBaseLayout(raw, quarantineKeys)`. 자금(또는 임시 규칙의 시료)·재료 차감과 `BuildContext` 조립, 하루 경과 때 `advanceDays(c.base, n)` + `refund` 더하기, `researchStaffing`·`engineeringStaffing` 사용, 장교 훈련 과제 조건에 `facilityEffects().officerSchool`, 월간 유지비에 `facilityEffects().upkeep`.
- **alien-theme-dev: 완료 (main b1c3bc5)**. `BaseViewModel.base?: BaseBuildViewModel`이 있으면 지휘실 지하 격자를 `createHubGrid`로 그린다. 칸 클릭은 완공 시설이면 해당 탭, 아니면 건설 화면 + 그 칸 선택. "기지 건설 (B)" 버튼과 B 키, 행동은 `BaseActions.baseBuild`. 요청했던 내용: `renderHub`의 `.xs-grid` 자리에 `createHubGrid(c.base, { onCell })`를 넣는다. 완공 시설은 해당 탭으로 가고, 나머지는 `BaseBuildScreen`을 열어 `screen.select({ floor, col })`로 그 칸을 선택한다. `close`에서 지휘실로 돌아온다. 위젯을 쓰기 전까지는 `toBaseLayoutView(c.base)`로 기존 DOM 격자에 넣어도 된다.

## 검증

- `npm run check`: 311 tests 통과 (기지 건설 29개: 규칙 25, 화면 순수 함수 4).
- `scripts/e2e-basebuild.mjs`(`npm run test:e2e:basebuild -- <URL> [스크린샷 폴더]`): 32개 검사(지휘실 위젯 3개 포함) 통과. 기존 `e2e-base.mjs`도 통과.
  - 캔버스 그림·상단 요약·전력 막대·대기열, 애니메이션 프레임 진행
  - 캔버스 클릭 → 칸 선택, 이어지지 않은 칸·위층 통로 없는 칸의 부족 사유, 굴착 주문 자금 차감
  - +5일 → 굴착 완료, 건설 메뉴(과학자 부족·지열 아님·연구 해금 사유, 일반 칸에 승강 통로 없음), 미리보기, 건설 → 취소 전액 환불
  - 승강 통로 철거 불가, 연구동 철거 확인, 공작동 인접 완공 → 환급 7% 표시, 방향키·Esc, 좁은 화면(820px)

스크린샷:

- ![전체](img/2026-12-19-base-build/basebuild-1-overview.png)
- ![부족 사유](img/2026-12-19-base-build/basebuild-2-blocked.png)
- ![건설 메뉴와 미리보기](img/2026-12-19-base-build/basebuild-3-build-menu.png)
- ![공작동 인접](img/2026-12-19-base-build/basebuild-4-adjacency.png)
- ![좁은 화면](img/2026-12-19-base-build/basebuild-5-narrow.png)
- ![지휘실 격자 위젯 (개발용 미리보기 상자)](img/2026-12-19-base-build/basebuild-6-hubgrid.png)
- ![지휘실에 연결된 단면도 (b1c3bc5, e2e-base)](img/2026-12-19-base-build/basebuild-7-hub-connected.png)

## 남은 일·문제

- 캠페인 상태·저장(squad-meta, 2a3f3e1)과 지휘실 연결(alien-theme-dev, b1c3bc5)은 끝났다. 남은 것은 실제 앱(`src/app/app.ts`)이 기지 화면을 띄우면서 `vm.base = { layout: c.base, ctx: buildContext(c) }`를 채우고, `BaseActions.baseBuild`를 `excavateCell`·`buildFacility`·`cancelBaseJob`·`dismantleFacility`에 잇는 일이다. 0480c65 기준으로 app.ts는 아직 `BaseScreen`을 쓰지 않는다(통합 담당 세션 몫). 그 전에는 목업(`__sl.baseMock()` 뒤 `__slBase.enableBaseBuild()`, 또는 `__sl.baseBuildMock()`)으로만 볼 수 있다.
- 저장 형식 3 → 4 마이그레이션은 과도기 시설을 전력 조건 없이 놓는다. 그래서 시설이 3~4개인 저장은 여유 전력이 −3 ~ −8로 시작할 수 있다. 이때는 소비 시설 건설이 막히고 발전실만 지을 수 있다(squad-meta에 알림).
- 개량 공방 `foundry:construction`(건설 기간 −20%, 급속 건설 ×2 비용·×0.5 기간)은 아직 없다. 05·06이 구현되면 `quoteBuild`에 배수 입력을 더한다.
- 시설 유지비는 합계만 낸다. 월간 협약 보고에서 빼는 일은 전략층 시계가 생긴 뒤에 한다.
- 화면: 시설별 실내 소품은 단순 실루엣이다. 공작동 크레인을 "진행 중 주문이 있을 때만" 움직이는 연출(06 9절)은 제작 상태가 연결되면 넣는다.
- 공중전·연구·제작 화면에서 단면도로 바로 가는 바로가기는 없다.
