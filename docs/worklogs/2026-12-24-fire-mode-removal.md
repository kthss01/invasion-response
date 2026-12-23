# 2026-12-24 사격 방식 선택 제거 (결정 81)

총괄 요청: "대원마다 고르던 사격 방식(단발·점사·연발 등)을 게임에서 빼 주세요." 결정 문서(81)는 총괄이 쓴다. 이 일지는 구현 기록이다.

## 1. 바꾼 것

- **총마다 사격 방식 하나**: 결정 38 때의 기본 방식을 그대로 쓰고, 돌격소총만 3점사 → 연발 [잠정].
  - 돌격소총 수치(`BALANCE.squadWeapons.rifle`)에 옛 연발 보정을 접어 넣었다: 간격 0.22초, 한 발 피해 5.6, 퍼짐 0.224, 1발씩. 탄창 30·장전 1.6초는 그대로.
  - 같은 조건 분당 처치 128 → 187 (총괄 측정). 신병·의무병의 화력이 오른다.
- **없앤 것**:
  - 내용: `gunModes` 보정표, `FireModeMods`, `burstSpreadStep`·`heatRiseMul` 필드, `abilityFx.slugShot`.
  - 총 정의: `GunDef.fireModes`·`defaultFireMode`, `FIRE_MODES`, `FIRE_MODE_IDS`, `isFireMode`, `fireModeAllowed`, `fitFireMode`.
  - 계약·시뮬레이션: `FireMode` 형, `Loadout.fireMode`, `Soldier.fireMode`, `gunModeStats`·`applyFireMode`. 이제 총 수치는 `squadGunStats(balance, gun)` 하나로 읽는다.
  - 메타: `setFireMode`, `loadoutFireMode`, `invalid_fire_mode` 오류.
  - 화면: 병영 상세·출격 준비 칸의 사격 줄(`tacticsBlock`), 장비 창의 사격 줄·미리보기, 테스트 모드 대원 칸의 '사격 방식' 선택, 사격 방식 아이콘(`fireModeIcon`), 관련 CSS(`.launch .fire-desc`).
- **총 설명**: 총마다의 성격은 총 설명에 남겼다 (돌격소총 "표준 연발…", 전투소총 "반자동 단발…", 저격총 "사격 전 0.3초 조준…" 등).
- **능력**: 대구경 산탄·넓은 살포는 산탄총에만 붙는다 (슬러그 효과 삭제). 둘 다 산탄 +2알이 되어 2택이 가까워졌다 — 재조정은 후속 [잠정].
- **표적 우선순위(결정 39)** 는 그대로 고른다.

## 2. 이전 저장

- 저장 형식은 올리지 않았다 (enhanced-core 조율 불필요).
- 불러오기는 장비를 명시 필드로만 다시 짜므로 `fireMode` 가 남아 있어도 문제없이 읽고 버린다. 수리(`repaired`)로 세지 않는다.
- 8→9·9→10 마이그레이션이 옛 사격 방식을 다루던 부분은 `save.ts` 의 동결 표 `LEGACY_FIRE_MODES` 와 `legacyFireMode` 로 남겼다.
- 테스트 모드 설정의 `fireMode` 도 `normalizeSoldier` 가 읽고 버린다.

## 3. 테스트 변경

- 단위: guns-fire(사격 방식 절 → "총마다 하나" 절), loadout, meta-campaign, meta-content, meta-save(옛 값 읽고 버림), campaign-adapter, sandbox, squad-bar-model, reload(탄약 칸 6칸), squad(연발 간격·단계 피해), combat, crowd-roles, psi.
- 기준 해시 네 값 갱신 (`tests/objectives.test.ts`): ch3 시드 11 200초 판은 9971틱 → 7789틱에 끝난다.
- psi "같은 시드면 결과가 같고…" 시험은 챕터 2 90초에서 정신 능력을 한 번도 안 써(무리가 덜 모임) 챕터 1 150초로 옮겼다.
- crowd-roles "신병 소총 처치 발 수": 갑주 돌격체 HP 72는 3점사 한 발 7 기준으로 맞춘 값이다. 연발 5.6에서는 갑주 16발 · 맨몸 HP 90 17발로 한 발 어긋난다. 시험은 "한 발 안쪽"으로 풀었고 레벨 디자인에 알렸다.
- e2e: base·loadout·sandbox 는 "사격 방식 칸 없음"을 확인하게 바꾸고, 다른 스크립트의 `fireMode` 지정을 지웠다.

## 4. 다음 작업 / 남은 문제

- 레벨 디자인: 첫 작전 난이도(신병·의무병 화력 상승), 갑주 돌격체 HP 재조정 여부.
- 07 돌격 4계급 두 능력의 갈래 재조정.
