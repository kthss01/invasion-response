# 2026-12-18 작업 C — 기지 화면과 분대 그래픽

- 세션: alien-theme-dev (테마 세션)
- 기준: [작업 명세 03 작업 C](../tasks/03-squad-system.md), [분대 설계](../design/02-squad-system.md), 공통 계약 `src/squad/contract.ts`
- 원칙: 현재 픽셀 스타일과 현장 단말기 톤 유지. XCOM 이름·아트·UI 복제 없음. 색·이름·수치는 모두 [잠정].

## 커밋

| 커밋 | 내용 |
| --- | --- |
| b4ac5ae | 시작 무기 표시명 "재래식 소총", 3단계 "펄스 소총". 병과·계급·무기 단계·재료·미션 표시명 (`content.ts`) |
| 21404dd | 기지 화면 7개 탭: 지휘실, 작전실, 병영, 정비소, 연구실, 장교 훈련소, 출격 준비. 상태 → DOM 순수 렌더 함수와 목업 캠페인, 출격 입력(`RunLaunch`) 조립, e2e-base |
| e753089 | 분대 그래픽: 병과 5종 대원, 무기 4종 × 단계 3개, 쓰러짐·출혈·업기 표시, 대원별 HP 막대, 분대장 표식. 기지 화면 대원 초상 |
| b2ffa6e | 병영 상세에 새 계약 필드(체력·기동·의지·방어·명중률·별명) 표시, 작업 일지 |
| 6cb5fb1 | 디브리핑(작전 보고) 화면: 대원별 처치·명중률·쓰러짐·피해·진급, 분대 합계 |
| (이 커밋) | 지휘실을 기지 단면도로(지상 고정 방 5 + 지하 7열 × 4층, 전략층 설계 1.2절 격자) |

## 결정

- **분대 그리기는 시뮬레이션 상태 모양에 묶지 않는다.**
  - `squadView.ts`는 `SoldierDrawState[]`만 받는다. 작업 A가 런 상태를 이 형태로 바꿔 `renderer.setSquad(list)`로 매 프레임 넘긴다.
  - 그래서 A의 분대 시뮬레이션이 완성되기 전에도 그래픽을 만들고 검증할 수 있었다.
- **병과 구분 = 전투복 색 치환 + 손에 든 무기 실루엣.**
  - 승인된 CC0 요원 시트의 흰색·회색 두 톤을 병과 색으로 바꾼다. 남색 장비와 피부색은 그대로 둔다.
  - 색은 `CLASS_COLORS`에 있다. `accent` 값은 기지 화면 `.cls-*` 색과 같다.
  - 새 외부 에셋은 받지 않았다.
- **무기 단계 = 동체 색 + 발광부 + 탄 모양.**
  - 재래식: 쇠·나무 동체에 짧은 노란 예광탄.
  - 레이저: 흰 동체와 붉은 발광부에 가늘고 긴 붉은 광선.
  - 펄스: 짙은 동체와 청록 발광부에 청록 빛줄기(기존 탄).
  - 총구 섬광도 단계 색을 따른다.
- **시작 무기 탄을 재래식 예광탄으로 바꿨다.**
  - "재래식 소총" 표시명과 맞추기 위해서다. 탄에 `tier` 필드가 있으면 그 단계의 탄을 그린다.
  - A가 `Projectile.tier`를 추가하면 렌더러는 그대로 따른다. 지금은 `(pr as {tier?}).tier ?? 'conventional'`로 읽는다.
- **쓰러짐 표시**
  - 아래를 보는 첫 프레임을 90° 돌려 누운 몸으로 그린다. 90° 회전이라 픽셀이 깨지지 않는다.
  - 몸 아래 핏자국은 출혈이 진행될수록 커진다.
  - 16칸 픽셀 고리가 남은 출혈 시간을 보여 주고, 위에 남은 초를 숫자로 띄운다.
  - 25% 아래로 떨어지면 빨갛게 깜박인다.
  - 안정화되면 초록 고리와 "안정" 글자를 표시한다.
  - 아래에 대원 이름을 적는다.
- **업기**
  - 업힌 대원은 업은 대원 어깨 위에 누운 몸으로 그린다.
  - 업은 대원은 무기를 그리지 않는다(사격 불가 표현).
  - 업은 대원 위에 "업힘 N"을 표시한다.
- **HP 막대**
  - 대원마다 발밑에 막대를 둔다. 왼쪽 끝 눈금은 병과 색이다.
  - 막대 색은 50% 초과 초록, 25% 초과 주황, 그 아래 빨강이다.
- **분대장 표식**
  - 머리 위에 금색 갈매기 표식을 달고, 발밑 고리도 금색으로 그린다.
- **후송 지점**은 기존 `evacPad`·`evacBeacon` 표시물을 쓴다(objectiveView에 연결됨).
- **기지 화면 HUD 겹침 수정**
  - HUD 막대 라벨의 z-index가 기지 화면 위로 비쳤다. `.bar`에 `isolation: isolate`를 주고 기지 화면은 `z-index: 5`로 올렸다.

## 작업 A·B 연결 안내

### A — 런 상태를 분대 그리기에 넘기기

```ts
import type { SoldierDrawState } from '../presentation/squadView';
// 매 프레임 (render 전)
renderer.setSquad(state.squad.map((m): SoldierDrawState => ({
  id, name, classId, tier: m.loadout.weaponTier, x, y, radius, hp, maxHp,
  life: 'active' | 'downed' | 'carried' | 'extracted',
  faceX, faceY, aimX?, aimY?, moving, hitFlash, invulnerable?, firing,
  carrying, carrierId, bleedLeft, bleedMax, stabilized, leader,
})));
```

- `life: 'extracted'`인 대원은 그리지 않는다.
- `carried` 대원의 좌표는 쓰지 않는다. 업은 대원(`carrierId`) 위에 그린다.
- 분대가 붙으면 기존 단일 요원(`drawPlayer`)을 그리지 않게 해야 한다. 렌더러에서 `this.squad`가 있으면 건너뛰는 한 줄로 처리한다.
  - 연결할 때 A가 알려 주면 내가 넣는다.
  - A가 직접 넣어도 된다(연결 한두 줄).
- 탄 단계: `Projectile`에 `tier?: WeaponTier`를 넣으면 단계별 탄이 그려진다.

### B — 캠페인 상태를 기지 화면에 넘기기

- 기지 화면은 `BaseViewModel`(`src/presentation/base/model.ts`)을 받는다. B의 캠페인 상태에서 이것을 만드는 어댑터 함수가 필요하다.
  - 위치는 `src/meta/` 쪽이 적절하다.
- 사용자 행동은 `BaseActions`(equip·promote·recruit·craft·research·squadUpgrade·launch·exit)로 들어온다. 각 행동 뒤에 B의 규칙을 적용하고 `screen.update(vm)`을 부르면 된다.
  - 예시는 `mock.ts`의 `mockActions`에 있다.

## 후속 추가 (같은 날)

### 디브리핑

- `src/presentation/base/debrief.ts`에 세 가지를 두었다.
  - `buildDebrief(report, mission, before, after?)`: 순수 함수다. 런 결과와 작전 전·후 명단을 묶는다.
  - `renderDebrief`: 보기를 DOM으로 그린다.
  - `DebriefScreen`: 화면을 띄우고, Enter나 "기지로 복귀"로 닫는다.
- 진급, 첫 병과 배정, 얻은 경험치는 작전 전·후 명단을 비교해 구한다. 그래서 B의 `applyMissionReport` 결과 명단을 `after`로 넘기면 된다.
- 전사자는 작전 후 명단에 없어도 된다.
- 명중률 = 명중 / 사격이다. 사격이 0이면 "—"로 표시해 0%와 구분한다(업기 전담 대원 등).
- 대원 행은 출격 당시 병과·계급으로 표시한다. 진급하면 "진급 → 새 계급" 칩, 첫 진급으로 병과가 배정되면 "병과 배정" 칩을 단다.
- 목업: `__slBase.debrief()`

### 지휘실 = 기지 단면도

- 지휘실을 기지 단면도로 바꿨다. 사용자 지시 "XCOM 느낌"과 전략층 설계 04 1.2절의 격자를 따른다. 원작 배치·아트는 쓰지 않았다.
- **지상 줄**: 고정 방 5개. 작전실·지구 상황판, 격납고, 병영, 연구 본부, 정비 본부.
  - 각 방에 요약 2줄을 표시하고, 누르면 해당 탭으로 간다.
  - 격납고는 지금은 출격 준비로 연결한다. 요격기 격납고 화면은 전략층 설계가 확정되면 이 방에 붙인다.
- **지하 격자**: 7열 × 4층이고, 가운데 열(3)이 승강 통로다.
  - 칸 상태: 암반, 굴착 중, 빈 칸, 건설 중, 완료.
  - 지열 분출 칸은 김 애니메이션으로 보여 준다. reduced-motion 설정이면 멈춘다.
  - 남은 일수를 칸에 표시한다.
  - 완료된 시설 칸에 `tab`이 있으면 해당 화면으로 간다(예: 장교 훈련 시설 → 장교 훈련소).
- **자리 확보**
  - `BaseViewModel.layout?: BaseLayoutView`(`cells`, `power`)는 선택 필드다.
  - 기지 건설 규칙(B·전략층)이 이 형태로 넘기면 단면도가 그대로 그린다.
  - 값이 없으면 1층 승강 통로만 그린다.
  - 목업은 설계 1.2절 시작 상태(관제소 1, 발전실 2)에 장교 훈련 시설, 건설 중인 연구동, 굴착 중인 칸을 더했다.
- **남은 화면 자리**
  - 지구 상황판은 작전실 탭을 그 화면으로 바꾸면 된다(설계 6절: 작전실 = 지구 상황판).
  - 격납고와 월간 보고는 탭을 하나씩 추가하면 된다. `TAB_ORDER`·`TAB_NAMES`에 넣으면 단축키도 따라 늘어난다.

### 계약에 없는 것

- "쓰러진 횟수"(복무 기록)는 `SoldierRunResult.downedCount`에는 있다. 하지만 `SoldierRecord`에 누적 필드가 없다.
  - 그래서 병영 상세에는 표시하지 못하고, 디브리핑에만 표시한다.
  - 계약에 `timesDowned`(가칭)가 생기면 병영 상세에 한 줄로 추가한다.

### 카툰 느낌 (결정 24, "2D니까 카툰 느낌 살짝")

픽셀 스타일은 그대로 두고 아래만 더했다. 수치는 모두 `CARTOON`(visuals.ts)에 모았다. [잠정]

- **굵은 외곽선**: 구운 스프라이트 전부(외계체·시료·드론·탄·목표 표시물·무기)의 외곽선을 1px에서 2px로 바꿨다.
  - 대원 시트는 원래 있던 1px 외곽선에 한 겹을 더했다.
- **밝지만 읽기 쉬운 색**: 양자화된 팔레트의 채도를 ×1.18, 명도를 ×1.07 올렸다.
  - 명도 상한은 0.86이라 흰색으로 날아가지 않는다.
  - 병과 전투복 색에도 같은 톤을 적용했다.
- **과장된 비율**
  - 대원: 머리(실루엣 위 6행) 폭을 2px 넓혔다. 가운데 두 열을 복제하는 방식이라 얼굴 창도 넓어진다.
  - 무기: 1.25배 크게 굽는다. 그릴 때 비정수 배율을 쓰지 않아 픽셀이 깨지지 않는다.
  - 외계체: 눈 ×1.4, 머리 ×1.12.
- **효과 글자**: 피해 숫자와 LEVEL UP에 굵은 검정 외곽선을 둘렀다.
- **초상**: 흉상(셀 위쪽 14px를 4배, 56px)으로 바꾸고, 단계 색이 보이게 무기를 가슴 앞에 2배로 겹쳤다.
- 대원 셀은 16px에서 20px로 바뀌었다. 그리는 코드는 `sheet.cell`을 쓰니 다른 세션 코드는 바꿀 필요가 없다.
- 성능 (headless, DPR1): render p95가 일반 0.5 → 0.5, 스트레스 0.6 → 0.7, 확장 0.9 → 1.0 ms. 프레임 누락은 0이다.
- 스크린샷:
  - ![카툰 분대](img/2026-12-18-squad-c/cartoon-squad.png)
  - ![카툰 외계체](img/2026-12-18-squad-c/cartoon-aliens.png)
  - ![초상](img/2026-12-18-squad-c/cartoon-portrait-assault.png)
- 타이틀 화면과 지휘소(상황판)는 command-center 세션 범위라 손대지 않았다.

### 분대 시뮬레이션 연결 후 연출 (A 5d27e64 이후)

- **탄 그림**
  - 수류탄: 올리브색 몸통에 점멸등이 있고, 날아가며 구른다.
  - 로켓: 흰 탄체와 날개, 깜박이는 꼬리 불꽃.
  - 둘 다 16방향 × 2프레임으로 미리 굽고(`ORDNANCE_SPRITE`), 나머지 탄은 단계별 탄을 그대로 쓴다.
- **이벤트 연출**
  - `explosion`: 주황 충격 고리, 불꽃·연기 파편, 그을음 자국, 화면 흔들림.
  - `squadHeal`: 녹색 고리와 녹색 픽셀 십자 6개가 떠오른다.
  - `soldierFired`(로켓): 발사 방향 뒤로 후폭풍 연기. 다른 무기의 총구 섬광은 이미 `firing` 표시로 나온다.
  - `soldierDowned`·`soldierKilled`: 화면 흔들림과 붉은 피격 번쩍임을 넣었다. 전사 쪽이 더 강하다.
- **전사자 표시**
  - `SoldierLife`에 `dead`를 추가했다.
  - 핏자국 위에 빛바랜(투명도 0.5) 누운 몸을 그리고, 그 위에 인식표를 단다. 아래에는 "이름 · 전사"를 쓴다. HP 막대는 없다.
  - A의 `squadDrawStates`가 전사자를 빼지 않고 넘기기만 하면 표시된다.
- 스크린샷: ![폭발물·치유·전사](img/2026-12-18-squad-c/fx-ordnance.png)

### 전리품·장전 표시 (결정 26·27·28, 2026-12-19)

- **드롭 스프라이트 6종**(`LootKind`, `LOOT_SPRITE`): 시료(육각 결정), 외계 합금(주괴), 무기 파편(쇳조각과 주황 전선), 핵심 부품(칩과 녹색 등), 공명 결정(보라 결정), 외계체 유해(표본통).
  - 카툰 외곽선을 입혀 2프레임(반짝임)으로 굽는다.
  - 바닥에서는 그림자와 종류 색 깜박임을 붙이고, 위아래로 살짝 뜨게 하며, 처음 떨어질 때 튀어오른다.
  - 재료 키는 `lootKindOf(key)`로 연결한다. `specimen:*`은 유해로 그린다.
- **연결 방식**: `squadView`와 같다. 시뮬레이션이 매 프레임 `renderer.setLoot(LootDropView[])`(x, y, kind, age?)를 넘긴다.
- **지상 HUD**: `ui.updateLoot(LootHudView | null)`.
  - 값이 있으면 레벨·경험치 막대를 숨기고 "확보 전리품" 줄을 보인다(종류 아이콘과 수, 오른쪽에 "현장 n").
  - null이면 경험치 막대로 돌아간다. 공중전이 카드 성장을 계속 쓸 수 있다.
  - 레벨업 카드 화면은 지우지 않았다. 지상 흐름에서 빼는 것은 A(app.ts)가 한다.
- **디브리핑**: `buildDebrief(..., lootSplit?)`에 `{ secured, recovered }`(ResourceBag)를 넘긴다.
  - "확보 (대원 수거)" 줄과 "회수반 수거" 줄을 보여 준다. 회수반 줄은 성공일 때만 나온다.
  - 결과별 안내: 성공은 회수반이 수거, 철수는 확보분만, 전멸은 없음.
  - `lootSplit`이 없으면 보고서의 재료(`materialsGained` + `loot.items`)를 모두 확보분으로 본다.
  - 대원별 경험치 증가와 진급은 이미 있다.
- **재료 표시명**: `itemName(key)`(content.ts). 기본·확장 재료, 유해·포로·무기 + 적 이름, 비행체 부품, 노획물.
- **장전**: `SoldierDrawState`에 `ammo`, `magazine`, `reload`(0~1 또는 null), `perShell`을 추가했다. 모두 선택 필드다.
  - HP 막대 아래에 탄창을 표시한다. 탄창이 8발 이하면 탄 칸으로, 그보다 크면 막대로 그린다.
  - 남은 탄이 30% 아래면 주황이고, 장전 중에는 하늘색으로 차오른다.
  - 산탄총(`perShell`)은 실제 탄 수가 한 칸씩 찬다.
  - 장전 중에는 머리 오른쪽 위에 원형 진행 표시를 두고, 장전 초반에 "장전!" 말풍선을 띄운다.
- **병영·출격 칸**: `BaseViewModel.weaponStats`(무기 종류별 탄창·장전 시간)가 있으면 "탄창 6발 · 한 발씩 0.4초"처럼 표시한다.
  - 목업은 분대 설계 3.5 표를 쓴다. 실제 수치는 balance에서 채운다.
- **검증 훅**: `__sl.lootPreview(on)`. e2e-base에 HUD 전리품 2건, 디브리핑 전리품 1건, 출격 칸 탄창 1건 검사를 추가했다.
- 스크린샷:
  - ![전리품·장전](img/2026-12-18-squad-c/loot-reload.png)
  - ![HUD](img/2026-12-18-squad-c/loot-hud.png)
  - ![디브리핑 전리품](img/2026-12-18-squad-c/debrief-loot.png)

### 지휘실 ↔ 기지 건설 연결, 무기 이름·분대 렌더링 인계 (2026-12-19)

- **지휘실 지하 격자**: `BaseViewModel.base`(BaseBuildViewModel: layout + ctx)가 있으면 기지 건설 세션의 위젯 `createHubGrid`로 그린다.
  - 지상 방 줄과 "다음 행동"은 그대로 둔다. 전력은 `toBaseLayoutView(base.layout).power`에서 읽는다.
  - `base`가 없으면 예전 DOM 격자(`vm.layout`)를 쓴다. 캠페인 `c.base`가 붙기 전까지의 대비다.
- **칸 클릭**:
  - 완공 시설이면 해당 탭으로 간다(장교 훈련 시설 → training, 연구동 → lab, 공작동·개량 공방 → engineering).
  - 그 밖의 칸이면 `BaseBuildScreen`을 열고 그 칸을 선택한다.
  - 버튼 "기지 건설 (B)"와 지휘실의 B 키로도 연다. Esc를 두 번 누르면 닫히고 지휘실로 돌아온다.
  - 건설 화면이 떠 있는 동안에는 기지 화면이 키를 받지 않는다.
- **행동 연결**: `BaseActions.baseBuild`(excavate·build·cancel·dismantle·advance?)를 받는다. 소유자가 규칙을 적용한 뒤 `update(vm)`을 부르면 건설 화면도 함께 갱신된다. close는 기지 화면이 처리한다.
  - 목업(`__slBase.enableBaseBuild()`)은 실제 규칙(src/meta/facilities)을 적용한다. 기술자 보너스는 생략했다.
- **e2e-base**: 위젯 칸 28·통로 4·지열, 연구동·공작동 칸 → 탭, 암반 칸 → 건설 화면 선택, 숫자 키 무시, Esc 두 번 닫기, 버튼 열기를 검사한다. 예전 DOM 격자 검사도 그대로 둔다.
- **무기 표시명**: 결정 21에 따라 신병·지원병 무기를 '소총'에서 '돌격소총'으로 바꿨다(`CLASS_WEAPON_NAMES`). `weaponDisplayName`이 이 이름을 쓰므로 meta-content 테스트 기대값 두 줄도 고쳤다.
- **분대 렌더링 인계**: `squadView.ts`와 발밑 탄창·장전 표시는 squad-hud-anim 세션(결정 29·30)이 넘겨받는다. 이후 작업 C는 squadView.ts를 수정하지 않는다.
- e2e.mjs가 빌드 직후 첫 실행에서 한 번 3건 실패했다. 이후 세 번 연속 통과해서 타이밍 문제로 보이며, 재현되면 확인한다.
- ![지휘실 기지 건설 위젯](img/2026-12-18-squad-c/hub-basebuild.png)

### 철수 버튼·후송 안내 (A 요청, 2026-12-19)

- **일시정지 메뉴 "철수 (X)" 버튼**: `UiCallbacks.onAbort`가 있을 때만 보인다. app.ts에는 `onAbort: () => this.requestAbort()` 한 줄을 넣었다(A 파일, 연결 한 줄).
  - 안내 문구: 후송 지점이 열리고, 탈출한 대원과 확보한 전리품만 귀환하며, 작전은 철수로 기록된다.
  - 이미 철수 중이거나, 목표를 달성했거나, 작전이 끝났으면 버튼을 비활성화한다.
- **타이머 아래 문구**:
  - 목표를 달성하면(`objectiveAchieved`) 제한 시간 대신 "목표 달성 · 후송 지점으로 이동"을 초록색으로 보인다.
  - 철수 중이면 "철수 중 · 후송 지점으로 (제한 m:ss)"를 보인다. 철수 때는 제한 시간이 그대로라고 보고 남은 시간을 함께 표시한다.
- **장전 표시 연결**: A의 Soldier 장전 필드와 `soldierReload` 이벤트는 squad-hud 세션에 전달했다. 발밑 표시는 그쪽 몫이다.
- e2e-base에 검사 3건을 추가했다(버튼 활성, 누르면 후송 지점이 열리고 재개되며 HUD에 "철수 중", 그 뒤 버튼 비활성). "목표 달성" 문구는 수동 스크립트로 확인했다.
- ![일시정지 철수](img/2026-12-18-squad-c/pause-abort.png)

### 개량 공방 화면·본부 알림 (squad-meta bfd195e, 2026-12-19)

- **정비소 탭 "개량 공방" 칸**: `BaseViewModel.foundry`(squad-meta `listFoundry(c)`의 FoundryView[] 그대로)와 `engineers`(`totalEngineers(c)`)를 표시한다.
  - 상태 표시: 시작 가능, 진행 중(남은 일수 막대와 "취소 (50% 환불)"), 조건 부족(사유를 빨간 글씨로, 버튼 비활성), 잠김(흐리게, "연구 필요: 연구 표시명"), 완료.
  - 완료했지만 효과가 꺼져 있으면 "효과 꺼짐 — 개량 공방이 철거됐다"를 보인다. 공방이 철거돼 진행이 멈췄으면 "중단"을 보인다.
  - 공방이 없으면 머리에 "기지 건설로 지어야 한다" 경고를 띄운다.
  - 비용은 자금(현재 에너지 시료 1:1 잠정)과 재료(`itemName`), 일수와 최소 기술자로 표시한다.
  - 사유 문구는 `foundryShortageText`, 연구 표시명은 `researchName`이 만든다(model.ts, 단위 테스트 있음).
- **행동**: `BaseActions.foundryStart(id)`, `foundryCancel(id)`. 소유자가 `startFoundry`·`cancelFoundry`를 적용한 뒤 `update(vm)`을 부른다. 오류 문구는 META_ERROR_TEXT를 쓴다.
- **본부 알림**: `BaseViewModel.notices?: string[]`를 기지 본문 위에 칩으로 띄운다. 예: 작전 디브리핑이나 passDays 뒤 `foundryCompleted`로 "개량 완료: 정밀 회수 기법"을 넣는다.
- **목업**: 16과제(완료 1, 진행 1, 시작 가능 2, 조건 부족 2, 잠김 10). e2e-base에 검사 4건을 추가했다(목록과 상태, 시작하면 자금 차감, 취소, 본부 알림).
- **남은 일**: 실제 앱에는 캠페인 → 기지 화면 흐름(BaseScreen)이 아직 없다. CampaignState → BaseViewModel 어댑터 담당을 총괄에게 물어 두었다.
- ![개량 공방](img/2026-12-18-squad-c/foundry.png)

### 캠페인 어댑터 (총괄 지시, 2026-12-19)

`src/presentation/base/campaignAdapter.ts`는 순수 함수로 만들었고 테스트는 `tests/campaign-adapter.test.ts`(14건)다. 메타 함수는 src/meta 공개 API 이름을 그대로 쓴다.

- **`campaignToBaseVm(c, { notices? })`**: CampaignState를 BaseViewModel로 바꾼다.
  - 명단·자원·작전(listMissions)·능력 사전·진급 대기(pendingAbilityRanks·Choices)·추모를 옮긴다.
  - 장비 보유 수는 재고 + 장착 중으로 센다.
  - 제작은 ITEMS + itemUnlocked로, 연구는 listResearch를 바꿔 넣는다. queued는 "대기열 n번", blocked는 재료 부족, locked는 선행 연구 이름으로 표시한다.
  - 기본 3종 밖의 재료 비용은 `costItems`로 넘긴다.
  - 무기 단계는 weaponTierUnlocked로, 분대 확장 조건은 계급 + 장교 훈련 시설로 정한다.
  - 기지 건설은 `{ layout: c.base, ctx: buildContext(c) }`로 넘긴다.
  - 개량 공방은 listFoundry, 기술자는 totalEngineers, 탄창·장전은 WEAPON_MAGAZINES에서 채운다.
  - 뷰 모델은 캠페인과 메모리를 공유하지 않는다(복사본).
- **`campaignActions.*`**: 화면 행동을 메타 함수로 넘긴다. 결과는 `{ ok: true, campaign, save: true, notices } | { ok: false, message }`이고, 입력 캠페인은 바꾸지 않는다.
  - 다루는 행동: equip, promote(chooseAbility), recruit, craft, squadUpgrade, foundryStart·Cancel, passDays(개발용).
  - research: 진행 중 연구가 없거나 대기열에 있는 연구면 startResearch, 그 밖에는 enqueueResearch.
  - launch: chooseMission을 쓴다. 보정이 포함된 RunLaunch는 메타가 만든다.
  - 기지 건설: excavate·build·cancelBaseJob·dismantle. 실패하면 기지 건설 shortageText 문구를 돌려준다.
- **`bindBaseActions({ getCampaign, commit, onError?, onLaunch, onExit, devAdvance? })`**: BaseScreen용 BaseActions를 만든다. 저장·화면 갱신·런 시작은 소유자(app.ts) 콜백이 맡는다.
- **`completionNotices(...)`**: 디브리핑이나 passDays의 baseEvents(built)·researchCompleted·foundryCompleted를 "완공: …", "연구 완료: …", "개량 완료: …" 문구로 바꾼다.
- **화면 보강**:
  - 연구 대기열 지원(`researchQueueMax`, 진행 중이면 "대기열에 추가").
  - 기본 3종 밖 재료 비용 칩을 보인다. 진급 조준 상승분은 0이면 숨긴다.
- **검증 훅**: `__sl.baseCampaign(seed)`로 실제 새 캠페인을 어댑터로 띄운다(저장하지 않음). e2e-base에 실제 캠페인 검사 4건을 추가했다(지휘실 위젯, 모집, 굴착, 출격 → activeMission).
- **남은 일**:
  - 장교 훈련 과제 목록(listTraining·purchaseTraining)은 아직 화면에 없다. 지금 장교 훈련소 탭에는 분대 확장만 있다.
  - app.ts 흐름(타이틀 → 기지 → 지휘소 → 출격 → 런 → 디브리핑 → 기지)은 chapter-system 세션이 맡는다.
- ![실제 캠페인 지휘실](img/2026-12-18-squad-c/campaign-hub.png)

### 능력 효과 표시 (A·squad-hud 요청, 2026-12-19)

`src/presentation/abilityFxView.ts`는 읽기 전용이고, 애니메이션은 시뮬레이션 시간을 따라 일시정지 중에는 멈춘다. 색·수치는 `ABILITY_FX`(visuals.ts)에 있다.

- **불길(squadFx.fires)**: 적보다 아래에 그린다. 그을린 바닥, 가장자리 불씨 고리(피해가 들어가는 순간 밝아짐), 흔들리는 불꽃 혀 14개로 그린다.
- **적 상태(Enemy.fx)**: 적 바로 위에 그린다.
  - 감속(slowLeft): 발밑에 파란 끊긴 고리.
  - 부식(corrodeLeft): 떨어지는 녹색 방울 3개와 몸 둘레 거품.
  - 표적 지정(markLeft): 붉은 꺾쇠 4개가 조였다 풀리고, 머리 위에 마름모가 뜬다.
- **대원 위 효과**:
  - 연막(smokes): 회색 뭉게구름이 천천히 돈다. 짙은 연막(감소율 0.5 이상)은 더 진하게 그린다.
  - 보호 장막(shelterLeft): 활동 중인 대원마다 하늘색 육각 거품과 반짝임.
  - 전투 처치 가속(careLeft): 움직이는 대원 뒤에 노란 잔상.
- 효과가 끝나기 1초 전부터 깜박인다.
- 성능(perf.mjs): 렌더 p95는 일반 1.0ms, 스트레스 1.1ms, 확장 1.2ms이고 끊긴 프레임은 0이다. 이 측정에서는 능력 효과가 거의 나오지 않으므로, 효과가 많을 때의 비용은 따로 재지 않았다.
- ![능력 효과](img/2026-12-18-squad-c/ability-fx.png)

### 적 외형 개정 1차 — 선발대(잿빛) 계통 (총괄 지시, 결정 32, 2026-12-19)

기준 문서는 03 적 설계 개정 2(5d845b0)의 2.11, 3.1·3.4, 3.5(A1~A4·B1), 4.2다. ID·수치·행동은 그대로 두고 외형과 표시명만 바꿨다.

- **스프라이트** (`src/presentation/alienShapes.ts`, 자체 벡터 → 기존 픽셀 굽기)
  - 잿빛 척후체(chaser): 물방울 몸 + 넓적한 투구형 머리 + 자홍 감각 띠 + 등 결정 + 갈퀴 팔. 몸을 그늘색 위주로 그려 밝은 머리가 먼저 읽히게 했다.
  - 추진 척후체(runner): 0.85배 몸 + 등 V자 추진기 둘 + 주황 불꽃(짧음/김 교대). 그림자 타원과 몸 띄우기(±1px)는 렌더러가 그린다(`ALIEN_SPRITES.runner.hover`).
  - 갑주 돌격체(brute): 판 3장 둥근 등껍질 + 파묻힌 머리 + 굵은 앞팔 주먹. 3번째 프레임에 판 경계가 자홍으로 맥동한다.
  - 잿빛 사수(spitter): 척후체 몸 + 오른쪽 굽은 생체 관 + 연두 발광 구. 조준 0.6초 동안은 예고 자세 열로 바뀐다(관 끝이 커지고 흰빛).
  - 선봉 돌파체(boss): 3겹 갑충 등 + 망치형 앞다리 둘 + 꼬리 갑판 + 가로 눈띠. 돌진 예고 동안은 앞다리를 모으고 등 균열 3줄이 흰빛.
  - 예고 자세는 보행 프레임 뒤에 1열을 더 굽는다(`AlienSpriteSpec.alert`). 사수는 조준 방향을 향한다.
  - 원작과 다르게 그린 구분점: 눈 없음, 손에 쥔 총 없음, 인간형 거구 대신 등껍질·갑충형.
- **플라스마 탄**: 방향 없는 산성 탄 대신 16방향 × 2프레임 길쭉한 탄이다(`drawEnemyShotSprite`, objectiveView 연결 1줄).
- **팔레트**: 03 2.11·3.5의 hex를 그대로 썼다. 색 예약(파랑·청록·초록·금색 금지)은 단위 테스트로 확인한다.
- **계통 스킨 구조** (3.4 안 A)
  - 챕터 번호로 군중 계통을 고른다(`crowdFamilyForChapter`: 1~3 선발대, 4 감염, 5 기계, 6~7 혼성). 일반 미션은 렌더러 `setCrowdFamily(f)`로 직접 정한다.
  - 혼성은 적 id 해시로 계통을 고르며 시뮬레이션 RNG를 쓰지 않는다(`skinForEnemy`).
  - 스킨 스프라이트(`ALIEN_SKIN_SPRITES` + `SKIN_DRAW['chaser@infested']` 등)가 없으면 선발대 외형으로 폴백한다. 2차에서 감염·기계 그림만 채우면 된다.
- **표시명** (content.ts): 잿빛 척후체 / 추진 척후체 / 갑주 돌격체 / 선봉 돌파체, 잿빛 사수(campaignText 1줄). 계통 이름표 `ALIEN_SKIN_NAMES`와 `alienDisplayName()`도 추가했다.
  - 연구·전리품 이름(research.ts의 '군집체' 등)은 research-tree가 맞춘다.
- **첫 조우 연출** (`firstSight.ts`, 4.2)
  - 새 외형(또는 새 군중 계통)이 화면 안에 처음 들어오면 첫 무리 둘레에 흰 고리를 두 번 펄스한다.
  - 무전 한 줄은 `renderer.takeFirstSights()` → 작전 무전 대기열로 띄운다(app.ts 연결 1줄).
  - 캠페인 "조우함" 기록은 `setKnownAliens(keys)`로 받는다.
  - **0.5초 감속은 앱 시간 진행 쪽 일이라 작업 A에 넘겼다.**
- 확인:
  - check 539, e2e·e2e-base·e2e-chapters·e2e-basebuild·e2e-campaign·e2e-command 모두 통과.
  - perf 렌더 p95: 일반 1.1ms, 스트레스 1.2ms, 확장 1.4ms이고 끊긴 프레임은 0이다.
  - 실제 런에서 척후체가 화면에 들어오자 "본부: 접촉! … 회색이다" 무전이 떴다.
- 스크린샷:
  - ![선발대 적](img/2026-12-18-squad-c/enemies-vanguard.png)
  - ![스프라이트 시트](img/2026-12-18-squad-c/enemies-sheet.png)
  - ![첫 조우 무전](img/2026-12-18-squad-c/first-sight-radio.png)
- **정예 변형·지휘 개체 표시** (A 요청, 740c130 연결)
  - `Enemy.variant === 'elite'`면 검은 외곽선 바깥에 1px 금색 테두리를 그린다(03 2.8). 정예가 나온 외형만, 시트를 금색 실루엣으로 한 번 복사해 상하좌우 1 아트 픽셀씩 4번 그린다. 벡터 폴백은 금색 원이다.
  - 추락지 지휘 개체(`commander`, 포획 대상 아님)는 warden 외형에 보호막 고리를 더한다.
  - 포획 진행 막대·제압 고리는 `objective.target`에만 붙는 것을 코드로 확인했다(objectiveView `drawElite`는 capture 목표 대상만).
  - perf 렌더 p95: 1.1/1.2/1.5ms, 끊긴 프레임 0.
  - ![정예·지휘 개체](img/2026-12-18-squad-c/enemies-elite.png)
- 남은 일(2차):
  - 챕터 4 감염(번식 유충·새끼 번식체·굳은 숙주), 5 기계(정찰 드론·돌격 드론·소형 보행기) 스킨.
  - 혼성 둥지 문양 덧그림.
  - 갑주 돌격체 첫 피격 불꽃 등 적별 등장 연출 세부.
- QA: 직접 플레이는 미완료.

### 적 외형 2차 — 감염·기계·혼성 계통 스킨 (총괄 지시, 2026-12-19)

03 3.4 안 A와 3.5 E4·F4·H 기준이다. 같은 군중 ID와 행동을 계통 외형으로 바꿔 그린다. 일반 미션과 추락지 작전은 "진행 중인 스토리 챕터의 계통을 따른다"로 정해졌고, 이 연결(`setCrowdFamily`)은 chapter-system이 맡는다.

- 감염(챕터 4):
  - 번식 유충(chaser@infested): 3마디 지네형, 갈고리 없음.
  - 새끼 번식체(runner@infested): 4마디에 갈고리 2개.
  - 굳은 숙주(brute@infested): 위에서 본 민간인 어깨와 회녹 머리, 등 전체를 상아색 혹이 덮는다. 혹 사이 붉은 틈이 발광점이다. 깜빡임은 없다(부화하지 않음).
  - 마디는 프레임마다 S자로 물결친다. 카툰 수위로 상처·피 표현은 없다.
- 기계(챕터 5):
  - 정찰 드론(chaser@machine): 삼각 판 + 주황 단안. 2프레임 깜빡이고 바닥 그림자가 있다.
  - 돌격 드론(runner@machine): 다트형 몸 + 칼날 날개 + 주황 분사, 바닥 그림자.
  - 소형 보행기(brute@machine): 게걸음 네 다리(대각 교대) + 앞 집게 2개 + 단안.
  - 다리가 셀 밖으로 잘려서 셀을 52 → 60wu로 키웠다(지시서 허용 범위).
- 혼성(챕터 6~7): 적 id 해시로 세 계통을 섞고, 그 위에 둥지 문양(짙은 자주 혈관 2줄)을 알파 0.6으로 덧그린다. 문양은 외곽선 없는 방향별 시트(`SpriteSet.nest`)로 미리 굽는다.
- 정예 금색 테두리와 첫 조우 고리·무전(계통 키 `@infested`·`@machine`)은 스킨에도 그대로 붙는다.
- 성능:
  - 군중 1000기가 모두 화면 안에 있을 때 렌더 p50: 선발대 2.0ms, 감염 1.3ms, 기계 1.7ms, 혼성 3.0ms.
  - 같은 측정의 p95는 23~33ms로 튀었다. headless의 GPU 플러시 정지로 보이며, 원인은 확인하지 않았다.
  - perf.mjs(챕터 1)는 렌더 p95 1.2/1.4/1.7ms다. 일반 시나리오의 끊긴 프레임은 한 번 1이었고 나머지는 0이다.
- 스크린샷:
  - ![감염](img/2026-12-18-squad-c/enemies-infested.png)
  - ![기계](img/2026-12-18-squad-c/enemies-machine.png)
  - ![혼성](img/2026-12-18-squad-c/enemies-mixed.png)
  - ![스킨 시트](img/2026-12-18-squad-c/enemies-skins-sheet.png)

### 정비소 위성 제작 주문 (총괄 지시, 2026-12-19)

- 정비소 탭의 재고·제작 아래에 "■ 위성 제작" 칸을 두었다.
  - 머리 줄: 창고 n기, 궤도 n/용량, 기술자 수.
  - 감시 위성 설명과 "1기 주문 (100)"·"2기 주문 (200)" 버튼. 제작 기간은 12일로 수량과 무관하고, 기술자 5명 이상이 필요하다.
  - 제작 중인 주문은 진행 막대와 "n일 남음 / 12일"로 보인다.
- 막힌 이유(`satelliteOrderBlocks`)는 메타 `orderSatellites`와 같은 순서로 검사한다. "기술자 부족 (n/5명)", "자금 부족 (에너지 시료 n/100)"을 버튼 옆에 적고, 버튼은 비활성이 된다.
- 궤도 위성과 창고 재고를 합쳐 위성 통신소 용량에 닿으면 통신소를 늘려야 한다는 안내를 띄운다. 주문 자체는 메타가 막지 않으므로 안내만 한다.
- 어댑터:
  - `vm.satellites` = 창고(satelliteStock), 궤도(satellitesInUse), 용량(satelliteCapacity), 주문 목록(satelliteOrders), SATELLITE 상수, totalEngineers, 에너지 시료.
  - `campaignActions.orderSatellites(c, qty)` → 알림 "위성 n기 제작 주문 — 12일 뒤 완성".
  - 연결 경로: BaseActions.orderSatellites → BaseCallbacks.onOrderSatellite.
- 확인: 단위 테스트 2건(막힌 이유 = 메타 결과, 주문 → 자금 −200·주문 생성), e2e-base 위성 검사 1건(주문 줄 추가, 자금 부족 비활성·사유).
- ![위성 제작](img/2026-12-18-squad-c/satellite-order.png)

### 캠페인 패배 화면 (총괄 지시, 2026-12-19)

- 새 모듈 `src/presentation/base/defeat.ts`: `DefeatScreen`(show/hide/visible), `renderDefeat`, `defeatBriefing`.
- 뷰 모델: `campaignToDefeatView(c)`(campaignAdapter). 캠페인은 바꾸지 않는다.
  - 지역 15곳(이탈·공포), 이탈 n/7.
  - 진행 일수·달, 작전 수, 스토리 n/7, 격추 수, 처치 합계(명단 + 추모).
  - 추모 명단(병과·계급·작전·처치·전사한 작전 번호와 이름), 잃은 요격기, 귀환 인원.
- 화면 구성 (단말기 분위기: 고정폭, 붉은 경보, 주사선 배경):
  - 머리: "협약 이사회 긴급 전문", 제목 "방위 협약 해체", 기운 이중 테두리 도장 "작전 종료 / 이탈 7/7".
  - 전문 6줄: 한 줄씩 타자 효과로 나타나고 커서가 깜박인다. 동작 줄이기 설정이면 바로 보인다. 문구는 모두 고유 문구다.
  - 최종 지구 상황: 권역별 지역 칸. 이탈 지역은 붉은 빗금, 잔류 지역은 공포 눈금 5칸.
  - 작전 기록: 타일 6개.
  - 추모: "돌아오지 못한 이들" 아래에 대원과 요격기 손실.
  - 하단: "새 캠페인"·"타이틀로" 버튼. Esc는 타이틀로 간다. 초점은 타이틀 버튼에 두되 스크롤하지 않는다.
  - 소리는 과도기로 audio.debrief 추모음을 쓴다.
- 미리보기: 검증 훅 `__sl.defeatPreview()`(window.__slDefeat)가 실제 새 캠페인에 패배 상태를 꾸며 넣는다. 이탈 7, 112일, 작전 23, 추모 3과 요격기 1을 넣고 저장하지 않는다.
- **연결은 chapter-system 몫이다**(campaignFlow.ts). campaignLost 카드를 확인하면 지금은 타이틀로 가는데, 이것을 `DefeatScreen.show(campaignToDefeatView(c), { restart: () => startNew(), toTitle: () => showTitle() })`로 바꾼다. 같이 할 일: hideAll에 hide를 추가하고, 패배한 저장을 이어하기로 열 때도 이 화면을 띄울지 정한다.
- 확인:
  - 단위 테스트 2건: 뷰 모델 불변·지역·통계·추모, 전문 문구.
  - e2e-base 2건: 이탈 7/15·타일·추모 4줄, Esc → 타이틀 콜백·닫힘.
- ![패배 화면](img/2026-12-18-squad-c/campaign-defeat.png)

### 총기 선택·병과 선택 UI (squad-meta 요청, 결정 35·37, 2026-12-19)

**총기 선택 (출격 준비)**
- `vm.gunOptions[대원 ID]`는 메타 `gunOptions`를 그대로 옮긴 것이다.
  - 항목: 총기 × 단계, 표시 이름(`gunDisplayName`), 성격 한 줄, 재고(무한이면 null), 해금 여부, 장착 여부, `gunStats` 수치.
  - 펌프 산탄총처럼 계열 기본 총이면서 한 발씩 장전하는 총에는 `perShell`을 붙인다.
- 출격 칸의 주무기 선택 상자는 총기 × 단계 목록이다.
  - 연구 전이면 "(연구 필요)", 재고가 없으면 "(재고 없음)"으로 표시하고 고를 수 없다. 재고가 있으면 "(재고 n)"을 붙인다.
  - 선택 상자 아래에는 들고 있는 총의 성격과 수치(피해·간격·탄창·장전·사거리·관통)를 적는다.
  - `borrowed`이면 "수치 임시: 같은 계열 기본 총 기준"을 덧붙인다.
- 장착 경로:
  - `EquipChange.weapon`에 `gun`을 추가했다. 어댑터는 `gun`이 있으면 `gunItemId(gun, tier)`를 넘기고, 없으면 예전처럼 단계 이름만 넘긴다.
  - `gunOptions`가 없는 뷰 모델에서는 예전 단계 선택을 그대로 그린다.
- 병영 상세의 주무기 이름은 `soldierGunName`(`loadout.gun`, 없으면 병과 기본 총)으로 바꿨다.

**병과 선택 (병영)**
- `vm.classChoice`: 대기 중인 대원(`pendingClassChoices`)과 네 병과 카드.
  - 카드 내용: 특성 보정(`classRule().trait`), 일병 고정 능력(`abilityOptions(cls, 1)[0]`), 쓸 수 있는 총기(`classGuns`).
  - 명단에서 가장 적은 병과에는 "부족" 배지를 단다. 기준은 `classAssignmentWeights` 최댓값이고, 모두 같으면 달지 않는다.
- 흐름: 명단 행에 "병과 선택" 배지가 뜬다. 상세에서는 경험치 바로 아래 카드 4장 → 하나를 고르면 "되돌릴 수 없다" 확인 칸(취소·확정) → `chooseClass`.
- 알림: "이름: 일병 진급 — 병과".
- 병영 탭 배지 숫자와 지휘실 "다음 행동" 안내도 병과 선택 대기를 센다.
- 디브리핑: 이번 작전으로 대기가 된 신병에 "병과 선택 대기 — 병영에서" 칩을 단다.
  - 판정은 작전 전후 명단 비교이고, 메타 `debrief.classChoiceReady`와 같은 조건이다.
  - 신병은 이제 디브리핑에서 진급하지 않는다.
- 목업도 새 규칙으로 바꿨다.
  - s8은 경험치 110이라 병과 선택 대기 상태다.
  - 목업 총기 재고: 전투소총 1, 지정사수 소총 1, 카빈 0. 해금된 총은 지정사수 소총뿐이다.
  - 목업 디브리핑에서 신병은 진급하지 않고 병과 선택 대기가 된다.

**확인**
- 단위 테스트 5건 추가(campaign-adapter): 총기 선택지, 총기 장착과 재고, 표시 문구, 병과 선택 흐름, 특성 문구와 추천.
- 디브리핑·기지 모델 테스트는 새 규칙에 맞게 고쳤다.
- e2e-base:
  - 병과 선택: 배지 → 카드 4장 → 확인 칸 → 취소 → 확정 → 저격병 일병·저격총.
  - 총기 선택: 레이저 단계 비활성, 잠긴 자동 산탄총 비활성, 전투소총 장착과 수치 표시.
- e2e-campaign은 첫 실행에서 지휘소 "외계 비행체 탐지" 모달이 클릭을 가려 시간 초과로 실패했다. 다시 돌리니 모두 통과했다. 이번 변경과 무관한 흔들림으로 보인다.
- 남은 일: 대원 무기 스프라이트를 총기마다 다른 실루엣으로 만드는 작업. 초상과 게임 화면이 지금은 병과 × 단계로만 그린다.
- ![병과 선택](img/2026-12-18-squad-c/class-choice.png) ![총기 선택](img/2026-12-18-squad-c/gun-select.png)

### 협약 요청 납품·장교 훈련 과제 (strategy-layer 안내, 2026-12-19)

- 앱 연결 상태:
  - 위성 제작 주문은 앱 흐름이 `bindBaseActions`를 그대로 펼쳐 쓰므로 실제 빌드에서도 동작한다. campaignFlow를 따로 고칠 필요가 없다.
  - 패배 화면은 chapter-system이 20da464로 연결했다.
- 정비소 "■ 협약 요청" 칸 (04 3.6, 메타 `councilRequestViews`·`fulfillCouncilRequest`):
  - 한 줄에 지역·남은 날, 요청 물품, 보상(자금·인력·공포 −1), 보유/필요 수를 적고 "납품" 버튼을 둔다.
  - 납품할 수 없으면 사유를 적고 버튼을 끈다. 사유: 보유 n/m, 이탈한 지역, 위성 재고 없음, 위성 통신소 용량 부족.
  - 기한이 3일 이하면 왼쪽 띠가 붉어진다.
  - 납품하면 알림 "협약 요청 납품: 지역 — 물품 (보상)"이 뜬다. 요청이 없으면 안내 한 줄만 둔다.
- 장교 훈련소 "■ 훈련 과제" 칸:
  - 지금까지 기지 화면에 훈련 과제 목록이 없어서 새로 만들었다. 메타 `listTraining`·`purchaseTraining`을 쓴다.
  - 과제는 이수 / 이수 가능 / 조건 부족(필요 계급·시설)으로 나뉜다.
  - 비용은 `trainingCost`로 권역 할인을 반영한다. 유럽 권역(장교 교류 협정)이 켜지면 원래 비용을 줄그어 보이고 "협정 할인" 배지를 단다.
- 할 일이 없는 항목:
  - 시설 건설비 권역 할인은 견적(quoteBuildFacility)에 이미 들어 있다.
  - 새 캠페인 옵션(`newCampaign(seed, { hqRegion, difficulty })`)을 쓰는 시작 권역·난이도 선택 화면은 이번에 만들지 않았다. 타이틀 흐름을 맡은 쪽이 정하면 만든다.
- 확인:
  - 단위 테스트 3건: 요청 줄과 부족 사유, 납품 결과와 알림, 훈련 과제 할인(유럽 본부 캠페인).
  - e2e-base 4건: 요청 2건과 비활성 사유, 납품 결과, 훈련 과제 상태·할인 표시, 이수.
- ![협약 요청](img/2026-12-18-squad-c/council-requests.png) ![훈련 과제](img/2026-12-18-squad-c/training-projects.png)

### 사격 방식·표적 우선순위 UI (총괄 지시, 결정 38·39, 2026-12-19)

- 메타는 squad-meta b5569f9를 쓴다.
  - 값: `loadout.fireMode`, `targetPriority`.
  - 변경: `setFireMode`, `setTargetPriority`.
  - 기본값 계산: `fitFireMode`, `CLASS_DEFAULT_TARGET`.
- 출격 칸(방어구 위)과 병영 상세(장비 아래)에 같은 블록을 둔다.
  - 사격: 들고 있는 총이 허용하는 2~3가지 버튼(아이콘과 이름). 아래에 고른 방식의 장단점 한 줄을 적는다.
  - 표적: 아이콘 버튼 6개. 툴팁은 이름과 설명이고, 아래에 고른 표적의 "이름 — 설명"을 적는다.
  - 고른 버튼은 호박색이다. 콜백이 없으면 버튼을 끈 채 현재 값만 보인다.
- 아이콘은 새 파일 `tacticIcons.ts`에 16×16 SVG 선 그림으로 직접 그렸다. 원작 아이콘은 쓰지 않았다.
  - 사격 방식 9종:

    | 방식 | 도안 |
    |---|---|
    | 단발 | 탄 하나 |
    | 3점사 | 탄 셋 |
    | 연발 | 점점 작아지는 탄 줄 |
    | 산탄 | 부채꼴 |
    | 슬러그 | 굵은 탄과 궤적 |
    | 조준 사격 | 조준선 |
    | 속사 | 겹친 꺾쇠 |
    | 짧은 점사 | 끊긴 선 |
    | 지속 사격 | 긴 선과 열기 |

  - 표적 우선순위 6종:

    | 표적 | 도안 |
    |---|---|
    | 가까운 적 | 나와 바로 옆 적 |
    | 위험한 적 | 경고 삼각형 |
    | 원거리 적 | 멀리 있는 적과 날아오는 탄 |
    | 단단한 적 | 방패 |
    | 마무리 | 거의 빈 체력 막대 |
    | 밀집 지역 | 모인 적 셋 |

- 연결:
  - 어댑터 `campaignActions.fireMode`·`targetPriority` → BaseActions `fireMode`·`targetPriority` → BaseCallbacks `onFireMode`·`onTargetPriority`.
  - 목업은 총을 바꾸면 `fitFireMode`로 사격 방식을 맞춘다.
- 확인:
  - 단위 테스트 2건: 기본값과 아이콘 도안 누락 없음, 어댑터 허용·거부.
  - e2e-base 3건: 전투소총 2종·표적 6종, 선택 반영과 설명, 병영 상세(저격총 2종·위험한 적 기본).
- ![사격 방식·표적](img/2026-12-18-squad-c/fire-mode-target.png) ![아이콘 확대](img/2026-12-18-squad-c/tactic-icons.png)

### 의무병 개편 화면 반영 (2026-12-19, 결정 43·45, squad-meta f1962e2 요청)

- 병과 이름: 메타가 `CLASS_NAMES.support`를 '의무병', `CLASS_SHORT.support`를 '의무'로 바꿨다. 화면은 이 표를 읽으므로 따로 고칠 곳이 없었다.
  - 화면에 남은 '지원'은 지원금·지원 철회 뜻이라 그대로 둔다.
  - `content.ts` 주석 오타 "의무병 → 의무병"은 "지원병 → 의무병"으로 고쳤다.
- 총기 선택: 병과 제한은 메타 `gunOptions`가 이미 적용한다. 화면에서 바꾼 것은 없다.
  - e2e-base의 총기 선택 검사는 돌격병(s1)에서 의무병(s4) 칸으로 옮겼다. 돌격병이 이제 전투소총을 쓸 수 없어서다.
  - "돌격병 총기는 산탄총만" 검사를 추가했다.
- 일병 능력 여러 개:
  - `ClassChoiceOption.ability`를 `abilities[]`로 바꿨다. 의무병 카드에 "첫 능력: 의무 장비"와 "첫 능력: 야전 지휘"가 함께 나온다.
  - 병과 확정 알림에 `notice.grantedAbilities` 이름을 붙인다. 예: "능력 획득: 의무 장비, 야전 지휘".
  - 목업 `chooseClass`도 일병 능력을 모두 준다.
- 디브리핑: 작전 전후 능력 차이로 `grantedAbilities`를 구해 "능력 획득: …" 칩을 능력마다 하나씩 붙인다. 소령 최종 능력이 여기에 해당한다.
  - 능력 선택은 기지에서만 하므로, 작전 전후에 생긴 차이는 자동으로 얻은 고정 능력뿐이다.
- 새 능력 아이콘 4종: `hud/abilityIcons.ts`에 자체 도안 10×10을 넣었다. `classes.ts`의 icon 4줄을 새 ID로 바꾸고 임시 공유 주석을 지웠다.

  | ID | 능력 | 도안 |
  |---|---|---|
  | `command-aura` | 야전 지휘 | 겹 계급장, 네 모서리 오라 |
  | `stim` | 전투 자극제 | 주사기, 빠름 표식 |
  | `target-share` | 표적 공유 | 신호를 쏘는 조준점 |
  | `morale` | 사기 진작 | 치켜든 주먹(호박색) |

- 확인:
  - 단위 테스트 3건: 새 도안이 서로 다르고 빌려 쓰던 아이콘과도 다른지, 의무병 카드 능력 2개와 알림, 디브리핑 능력 획득 2개.
  - e2e-base 2건 추가: 의무병 카드 능력 2개, 돌격병 산탄총만.
  - `npm run check` 742 tests, e2e·e2e-base·e2e-campaign·e2e-command·e2e-chapters·e2e-squad-hud 모두 통과.
- ![의무병 병과 카드](img/2026-12-18-squad-c/medic-class-card.png) ![새 능력 아이콘](img/2026-12-18-squad-c/medic-icons.png)

### 초상 크기 64px (2026-12-19, 초상화 세션 48a9d74 안내)

- 공용 `soldierPortrait`가 32px 원본 절차 생성 초상으로 바뀌었다. 그래서 `.portrait`를 56px에서 64px(정확히 2배)로 바꿔 픽셀 폭을 고르게 했다.
- 출격 준비·병영 상세·디브리핑 화면을 캡처해 배치가 깨지지 않는 것을 확인했고, e2e-base도 통과했다.

## 검증

- `npm run check`: 116 tests 통과 → 디브리핑·단면도 추가 후 194 tests 통과 (다른 세션 테스트 포함). e2e-base 디브리핑 3개, 단면도 3개 검사 추가.
- `scripts/e2e-base.mjs`: 모두 통과. 3회 연속 통과로 확인했다.
  - 분대 미리보기를 켜면 화면이 바뀌고 끄면 원래대로 돌아오는지 본다.
  - 출격 칸 대원 초상이 픽셀로 그려졌는지 본다.
- `scripts/e2e.mjs`, `scripts/e2e-chapters.mjs`: 모두 통과.
- 개발·E2E 빌드에서 `await __sl.squadPreview(true)`를 부르면 미리보기 분대가 플레이어 주위에 그려진다. 분대는 8명이다.
  - 병과 5종이 모두 들어 있다.
  - 단계 3개가 모두 들어 있다.
  - 분대장 1명이 있다.
  - 사격 중인 대원이 3명이다.
  - 업은 대원과 업힌 대원이 있다.
  - 쓰러짐은 출혈, 위급, 안정화 세 상태를 하나씩 둔다.

스크린샷:

- ![기지 단면도](img/2026-12-18-squad-c/base-hub-xsection.png)
- ![디브리핑](img/2026-12-18-squad-c/debrief.png)

- ![분대 그래픽](img/2026-12-18-squad-c/squad-run.png)
- ![출격 준비 초상](img/2026-12-18-squad-c/base-launch.png)
- ![병영 상세](img/2026-12-18-squad-c/base-barracks.png)

## 미완료

- **사람 손으로 직접 플레이한 QA: 미완료.**
  - 분대 시뮬레이션(A)이 아직 붙지 않았다. 그래서 실제 움직이는 분대의 가독성은 확인하지 못했다. 적 무리 속 식별, 6명 겹침, 업기 중 이동을 볼 수 없었다.
- 분대 HUD 목록(화면 구석의 대원별 이름·HP·출혈 시간 목록)은 만들지 않았다. 런 연결 뒤 필요성을 보고 정한다.
- 분대 연결 후 성능 측정(6명 × 무기 스프라이트)이 남았다. 대원 1명당 그리기 호출 3~4회라 부담은 작을 것으로 본다.
- 색·별명·표시명은 모두 [잠정]이다. XCOM 느낌 디자인 단계에서 다시 본다.
- 결정 24(카툰 느낌)는 스프라이트에 반영했다.
  - 결정 23(타이틀 XCOM 느낌)은 command-center 세션이 맡는다.
  - 카툰 강도(외곽선 두께, 색 배율, 머리 폭)는 사람이 직접 보고 조정해야 한다(수동 QA 미완료).
- 지구 상황판, 격납고(요격기 부품 교체), 월간 보고 화면은 아직 없다. 전략층 규칙 연결 후 만든다.
- 현재 기지 단면도는 DOM 격자다. 전략층 설계 7.3절에 정한 연출은 P2(전략층 계약 이후)에서 Canvas로 한다.
  - 불 켜진 방 안의 소품 실루엣과 인원 애니메이션
  - 인접 보너스 빛줄기
  - 칸을 누르면 여는 행동 패널(굴착·건설·철거)과 건설 미리보기
  - 상단 요약(날짜·자금·인력·위성)
  - `BaseLayoutView`는 그때 `src/strategy/contract.ts`의 기지 상태에 맞춰 넓힌다.
