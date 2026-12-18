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
| (이 커밋) | 병영 상세에 새 계약 필드(체력·기동·의지·방어·명중률·별명) 표시, 작업 일지 |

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

## 검증

- `npm run check`: 116 tests 통과.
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

- ![분대 그래픽](img/2026-12-18-squad-c/squad-run.png)
- ![출격 준비 초상](img/2026-12-18-squad-c/base-launch.png)
- ![병영 상세](img/2026-12-18-squad-c/base-barracks.png)

## 미완료

- **사람 손으로 직접 플레이한 QA: 미완료.**
  - 분대 시뮬레이션(A)이 아직 붙지 않았다. 그래서 실제 움직이는 분대의 가독성은 확인하지 못했다. 적 무리 속 식별, 6명 겹침, 업기 중 이동을 볼 수 없었다.
- 분대 HUD 목록(화면 구석의 대원별 이름·HP·출혈 시간 목록)은 만들지 않았다. 런 연결 뒤 필요성을 보고 정한다.
- 분대 연결 후 성능 측정(6명 × 무기 스프라이트)이 남았다. 대원 1명당 그리기 호출 3~4회라 부담은 작을 것으로 본다.
- 색·별명·표시명은 모두 [잠정]이다. XCOM 느낌 디자인 단계에서 다시 본다.
