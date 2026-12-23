# 2026-12-18 분대 메타(작업 B: 기지·미션·저장) 구현

- 담당: Claude Code (메타 세션), 기준: [tasks/03 작업 B](../tasks/03-squad-system.md), [설계](../design/02-squad-system.md) 3.2·3.3절 포함, [결정](../decisions/2026-12-18-squad-system.md), 공통 계약 `src/squad/contract.ts`(791337f 기준: 8계급·장교, 대원 능력치·사격 기록. 메타 쪽 계약 추가는 결정 11·12), 연구 확장: [연구 설계 05](../design/05-research.md)(개정 2, bb94fb2), [제작 설계 06](../design/06-engineering.md) 5.2 재고 ID, [적 설계 03](../design/03-enemies.md) 3.3
- 모든 명칭과 수치는 **[잠정]**이다. 원작 명칭(병과·능력·장비·시설·인물)은 쓰지 않았다.

## 만든 것

| 파일 | 내용 |
|---|---|
| `src/content/classes.ts` | 계급 8단계 경험치 기준(표시명은 `content.ts`의 `RANK_NAMES`), 병과별 진급 성장(조준·체력·의지·기동력)과 병과 특성, 신병 능력치 범위, 능력 48개(4병과 × [일병 고정 1 + 상병~대위 2택 × 5 + 소령 고정 1]), 병과별 별명, 모집 비용·명단 상한·시작 인원 |
| `src/content/items.ts` | 무기 단계 재고(레이저·펄스), 방어구 4종(최상위는 결정 대기), 소형 장비 21종(기본 4 + 연구로 열리는 17: 제압 충격기·해부 해금 장비 등, 일부는 병과 전용), 제작품 위치 해독 장치(장착 안 함), 해금 키 `unlock`(`craft:<id>`), 효과 수치(시뮬레이션용), 시작 재고 |
| `src/content/research.ts` | 05 연구 트리: 기술·장비·스토리 16종 + 적 24종(03 안정 ID) 표 `ENEMY_RESEARCH`에서 해부 22·심문 12 자동 생성. 속도·크레딧·대기열·작전당 일수 상수, 시작 인력, 폭발 처치 손실 표 `EXPLOSIVE_KILL_LOSS`와 `explosiveDropMultiplier`, 수용 한도. 분대 확장 I·II, 장교 훈련 과제 4종, 시작 자원 |
| `src/content/missions.ts` | 스토리 미션 7개(챕터 id, **관문 0~6 조건**, **보장 노획물**), 일반 미션 생성 규칙(3개)과 확장 재료 보상, 위협도 변화, 권역 4개·지역 15개(id 보유), 작전명 목록 |
| `src/content/names.ts` | 자체 성·이름 목록 |
| `src/meta/*` | 캠페인 상태·규칙·저장 (아래 API) |
| `tests/meta-*.test.ts` | 콘텐츠 21, 캠페인·진급·장비·장교 24, 미션·결과 반영 20, 연구 16, 저장 15 = **96개** |
| `eslint.config.js` | 결정성 제한 대상에 `src/meta/**` 추가, 저장 어댑터 `src/meta/storage.ts`만 예외 (2줄) |

## 공개 API (`src/meta/index.ts`)

규칙 함수는 입력 캠페인을 **바꾸지 않고** `MetaResult` = `{ ok: true, campaign, ...추가값 } | { ok: false, error: MetaError }`를 돌려준다. 오류 문구는 `META_ERROR_TEXT[error]`.

| 분류 | 함수 | 설명 |
|---|---|---|
| 캠페인 | `newCampaign(seed, { rosterSize? }) → CampaignState` | 신병 6~8명, 자원·재고, 분대 4칸, 미션 목록 |
| 병영 | `recruit(c) → { soldier }` | 시료 25 [잠정] |
| | `dismissSoldier(c, id)` | 해고(장비는 재고로, 추모 등록 없음) |
| | `findSoldier(c, id)`, `toDeployed(record)` | |
| 진급 | `pendingAbilityChoices(soldier) → AbilityDef[]` | 고를 능력 2개 (가장 낮은 미선택 2택 계급) |
| | `pendingAbilityRanks(soldier)`, `nextRankXp(soldier)` | |
| | `chooseAbility(c, soldierId, abilityId)` | |
| | `classAssignmentWeights(roster)` | 첫 진급 병과 가중치(표시·검증용) |
| 장비 | `equip(c, soldierId, 'weapon'｜'armor'｜'item', value｜null, itemSlot=0)` | weapon 값은 무기 단계, null=기본값/해제 |
| 정비소 | `craft(c, itemId, count=1)`, `craftableItems(c)` | |
| | `itemUnlocked(c, item)`, `weaponTierUnlocked(c, tier)` | |
| 연구실 | `listResearch(c) → ResearchView[]`(보이는 연구만), `researchView(c, def)`, `researchStatus(c, def)` | status: done/active/queued/available/blocked(재료 부족)/locked. view: progress, required, daysLeft, credits, paid, queuePos |
| | `startResearch(c, id)`, `enqueueResearch(c, id)`, `dequeueResearch(c, id)`, `passDays(c, days) → { completed }` | 전환 시 진행 보존·재료 1회, 대기열 3칸, 하루 1건 |
| | `researchPointsPerDay(staff)`, `researchRate(c)`, `requiredRp(c, def)`, `creditsApplied(c, def)` | |
| | `unlockedSet(c)`, `isUnlocked(c, unlockId)`, `builtFacilities(c)`, `hasFacility(c, id)`, `containmentCapacity(c)`, `captiveCount(c)` | 해금은 끝낸 연구에서 계산 |
| 재료 | `bagCount(c, key)`, `canAffordBag(c, bag)` | 기본 3종 + `stores`(파편·결정·유해·포로·노획 무기·노획물) |
| 훈련 시설 | `upgradeSquadSize(c) → { size }`, `nextSquadUpgrade(c)`, `squadUpgradeRankMet(c, u)`, `squadUpgradeRankName(u)` | |
| | `listTraining(c) → { def, state }[]`, `purchaseTraining(c, id)`, `trainingEffects(c)`, `hasRank(c, rank)` | state: done/available/locked |
| 장교 | `squadLeader(squad)` | 출격 분대에서 가장 높은 장교(소위 이상), 없으면 null |
| 표시 | `effectiveStats(soldier)` | 장비 효과를 더한 조준·체력·기동력·의지·방어(%) |
| 작전실 | `listMissions(c) → MissionOffer[]`, `nextStoryMission(c) → { def, playable, gate }｜null`, `storyGateStatus(c, def)`, `missionExtraRewards(offer)`, `campaignComplete(c)` | gate: met, missingResearch/Facilities/Items, pendingStrategy |
| 출격 | `chooseMission(c, missionId, squadIds) → { launch: RunLaunch, threatDelta }` | |
| 결과 | `applyMissionReport(c, report) → { debrief: MissionDebrief }` | 디브리핑 요약(경험치, 진급 `PromotionNotice`(능력치 상승·배정 병과·자동 능력·별명), 전사, 부상, 회복, 자원, 연구 재료 `loot`, 생포 보너스 장비 `items`, 유해로 바뀐 포로 `captivesConverted`, 분실 장비, 끝난 연구 `researchCompleted[]`, 위협도, 스토리) |
| | `abandonActiveMission(c)` | 런 도중 새로고침 복구용 |
| 저장 | `save(c, port?) → SaveResult`, `load(port?) → LoadResult` | 기본 포트는 브라우저 localStorage |
| | `createCampaignSavePort({ storage?, now? })` → `{ load, save, reset }` | |
| | `parseSave(raw)`, `serializeSave(c, updatedAt)`, `validateCampaign`, `MIGRATIONS`, `SCHEMA_VERSION`, `SAVE_KEY`, `BACKUP_KEY` | |

`LoadResult.status`: `success`(+ `repaired`, `migratedFrom`) / `missing` / `invalid` / `futureVersion` / `unavailable`.
`SaveResult`: `{ ok: true, bytes }` 또는 `{ ok: false, reason: 'unavailable'｜'quota'｜'futureVersion'｜'error' }`.

### 화면·통합 쪽 사용 순서 (작업 A·C 참고)

1. 타이틀: `load()` → `success`면 이어하기, `missing`이면 `newCampaign(seed)`. `invalid`·`futureVersion`이면 경고 후 사용자가 고르게 하고, 초기화는 `createCampaignSavePort().reset()`(원본은 `BACKUP_KEY`로 보존).
2. 불러온 캠페인에 `activeMission`이 있으면(런 도중 새로고침) `abandonActiveMission`으로 정리한다.
3. 기지 행동마다 결과의 `campaign`으로 상태를 바꾸고 `save()`.
4. 출격: `chooseMission` → `save()` → `launch`로 `createRunState(seed, balance, launch)`.
5. 런 종료: `applyMissionReport(campaign, report)` → `save()` → `debrief`로 디브리핑 화면.

## 규칙 요약 [잠정]

- **신병·능력치**: 이등병(`rookie`)으로 시작. 조준 60~70, 체력 90~110, 기동력 210~230 wu/s, 의지 30~45, 방어 0(시드마다 다름). 사격·명중 수는 작전마다 누적(명중 ≤ 사격으로 보정).
- **병과 배정**: 첫 진급(일병) 때 네 병과 중 무작위, 가중치 `1 / (1 + 명단의 그 병과 인원)`(적은 병과 우대). 병과 특성을 더한다(돌격 체력 +10·기동 +15, 중화기 체력 +10·기동 −20·방어 +5, 저격 체력 −10, 지원 기동 +5).
- **진급**: 경험치 = min(처치, 60) + 결과 보너스(성공 30, 철수 10, 전멸 0). 계급 기준 40/120/250/420/650/950/1350(일병~소령). **작전당 최대 1계급**(남은 경험치는 이월). 진급마다 병과 성장 범위만큼 조준·체력·의지·기동력 상승(조준·의지 상한 100).
- **능력**: 일병 = 병과 기본 능력 자동, 상병~대위 = 2택 1(고르지 않아도 출격은 막지 않는다), 소령 = 병과 최종 능력 자동(설계 3.2). 병장이 되면 병과별 별명이 붙는다.
- **장교**: 소위(4) 이상. 추모 명단에 `officer: true`로 남는다. 분대장·지휘 보너스는 시뮬레이션(작업 A)·화면(작업 C) 몫이다.
- **장비**: 재래식 무기·기본 방탄복은 무한 지급. 레이저·펄스 무기는 "단계 재고" 하나로 어느 병과든 자기 무기 종류를 쓴다(병과가 종류, 재고가 단계). 장착하면 재고에서 빠지고, 교체·해제하면 돌아온다. 출격 중인 대원은 장비를 바꿀 수 없다.
- **연구 → 제작** (05 설계, 아래 "연구 확장" 절): 연구량(RP)·크레딧·대기열·하루 1건. 연구는 해금 키만 열고, 장비는 `unlock`이 열린 뒤 정비소에서 만든다. 조준경·구급 키트·수류탄·방탄 조끼는 처음부터 제작 가능.
- **분대 확장**(장교 훈련 시설): 5명(시료 60·합금 15, 소위 이상 보유), 6명(시료 100·합금 40·핵심 2, 대위 이상 보유) — 설계 3.2.
- **장교 훈련 과제**(설계 3.2의 나머지): 야전 재활 과정(부상 기간 −1, 최소 1, 소위), 선발 입대 과정(새 신병이 일병으로 입대: 병과 배정·기본 능력, 소위), 전투 사후 분석(처치 경험치 상한 +20, 중위). 한 번 이수하면 끝까지 유지된다.
- **분대장**: 출격 분대에서 계급이 가장 높은 장교. 같은 계급이면 출격 순서가 앞선 대원. 지휘 보너스 수치·적용은 시뮬레이션 몫이다.
- **실효 능력치**: 방어구·소형 장비 효과(체력, 피해 감소 → 방어 %, 조준, 기동력)를 더한 값은 표시용 `effectiveStats`로만 계산한다. 런에 넘기는 `DeployedSoldier`는 기본 능력치이고, 시뮬레이션이 `findItem(id).effect`를 직접 더한다(이중 적용 방지). 무거운 방어구는 기동력이 준다(강화 방호복 −5, 외계 합금 장갑 −10).
- **미션**: 목록 = 다음 스토리 미션(챕터 데이터가 있고 **관문이 열렸을 때만**) + 일반 3개(원작처럼 세 곳, `SUPPORTED_MISSION_KINDS` 안, **서로 다른 권역**의 지역). 지역·권역은 id를 가진 데이터(`REGIONS`, `AREAS`, `findRegionByName`)라 전략층이 지역 공포(고르지 않은 곳 +2, 같은 권역 +1, 고른 곳 감소)를 넣을 때 그대로 쓸 수 있다. 일반 미션을 고르면 나머지 일반 미션이 사라지고 그 `threatOnIgnore`(난이도 1·2 → 1, 3 → 2) 합만큼 위협도 상승. 스토리 미션을 고르면 일반 미션은 남는다. 일반 미션이 다 떨어지면 결과 반영 때 새로 만든다.
- **결과 반영**: 출격하지 않은 부상자 회복 1 진행 → 전사자 처리(명단 삭제, 추모 등록, 장착 장비 분실) → 생존자 기록·경험치·부상(1 + 쓰러진 횟수 + 받은 피해/100, 1~5작전)·진급 → 자원(성공: 보상 + 수거, 철수: 수거만, 전멸: 없음) → 연구 재료(런 노획 보고, 성공 시 확장 재료·스토리 보장 노획물) → 위협도(철수 +1, 전멸 +2, 일반 미션 성공 −1, 0 미만 없음) → 스토리 진행 → 연구 3일 진행 → 기록 → 목록 갱신(관문 판정).
- **결정성**: 캠페인은 `(seed, rngCounter)`만 저장하고 무작위가 필요할 때마다 섞은 시드로 `core/rng.ts`의 `Rng`를 새로 만든다. 저장·불러오기 뒤에도 같은 결과가 나온다(테스트로 확인).
- **저장**: 키 `survivors-lab:save:campaign`, `schemaVersion: 3`, `contentVersion: 'squad-meta-4'`(능력 트리 개정으로 올림, 저장 형식은 그대로). 순차 마이그레이션 표 `MIGRATIONS`: 1 → 2는 장교 훈련 과제 `training`과 요격기 명단 자리 `interceptors`(계약의 `InterceptorRecord[]`, 지금은 항상 빈 배열)를 더한다. 2 → 3은 연구 확장(결정 17). 여러 단계 연쇄는 가상의 3 → 4로 테스트했다. 전략층·연구 확장도 같은 방식으로 필드를 더한다. 미래 버전은 읽지도 덮어쓰지도 않는다. 손상된 저장은 덮어쓰기 전에 `BACKUP_KEY`로 옮긴다. 알 수 없는 장비·연구·능력 ID는 지우지 않고 `campaign.quarantine`에 격리한다(능력이 빠지면 그 계급은 다시 고를 수 있다). 저장소 예외(차단, 용량 초과)는 던지지 않고 결과로 알린다. 명단 20명·기록 100개·추모 40명 기준 64KiB 미만 확인.

## 연구 확장 (2026-12-19, 05 설계 기반) [잠정]

- **속도**: 일일 연구량 = 과학자 × (1 + 0.2 × 연구동 + 0.1 × 맞닿은 연구동 쌍). 시작 인력 과학자 5·연구동 0 → 하루 5 RP. 전략층 시계 전까지 **작전 1회 = 3일**(`DAYS_PER_MISSION`).
- **필요 연구량**: 기본 RP × 0.5^(맞는 크레딧 수) × 다른 연구 보정(예: 침공 지휘체 해부 → 추락선 잔해 분석 −20%, 겹치면 곱), 하한 기본의 25%. 크레딧은 심문으로 얻고(같은 분야 중복 가능, `all`은 전부에 맞음), 진행 중 연구에도 바로 적용된다.
- **진행**: 진행 중 0~1개. 다른 연구로 바꿔도 연구량이 남고(`research.started`), 재료는 처음 착수할 때 한 번만 낸다. 예약 대기열 3칸: 진행 중 연구가 없으면 앞에서부터 자동 시작, 재료가 모자란 항목은 건너뛰고 남긴다. 하루에 하나만 끝나고, 남는 연구량은 다음 연구로 넘긴다.
- **보이기**: 해부는 그 적의 유해, 심문은 포로, 스토리 연구는 노획물을 가졌거나 이미 착수했을 때만 목록에 보인다. 심문은 격리 수용실이 있어야 한다.
- **해금 키**(계약 `UnlockId`): `tier:*`(무기 단계), `craft:<itemId>`(정비 본부 제작, 진입 열쇠만 05 표기 `craft:nest-key`), `facility:<04 FacilityId>`(kebab-case, 과도기: 해금 즉시 있음, 결정 발전실은 두 연구 모두), `chapter:<chapterId>`(관문 연구 표시용, 판정은 관문 표), `foundry:*`·`part:<04 부품 ID>`·`codex:*`(기록만). `weapon:*`처럼 끝이 `:*`인 비용은 그 종류 아무거나 이름순으로 쓴다(노획 무기 분석).
- **적별 연구**: 03 문서의 24종 안정 ID 표 `ENEMY_RESEARCH`(생포 가능·무장·해부 RP와 해금·심문 RP와 크레딧·생포 보너스 장비)에서 생성한다. 숙주·근원체는 해부가 없고, 생포 불가 적은 심문이 없다. 05의 예전 가안 ID(`boss`/`elite`/거점 수호체 `warden`)는 `invasion_leader`/`warden`/`nest_controller`로 바뀌었다.
- **연구 재료 반영**(05 개정 3, 결정 27): 회수 규칙(성공 = 확보분 + 현장 전부, 철수 = 확보분만, 전멸 = 없음)은 시뮬레이션이 적용해 `loot`를 확정해 보내고, 메타는 그대로 받는다. `loot.items`에서 창고 키(파편, 공명 결정 `rare`, 비행체 부품 `craft:ufo-power`·`craft:ufo-nav`, 노획물 `artifact:*`, 유해 `specimen:*`, 노획 무기 `weapon:*`)만 받고, 포로는 `captives`로만 받는다(수용실 자리 2, 넘치면 유해, 강습체 생포 시 투척탄 2개). `killsByEnemy`는 기록용이라 유해를 계산하지 않는다(초판 규칙 폐기). 성공하면 일반 미션 확장 재료(회수: 파편 2·공명 결정 1, 파괴: 공명 결정 1, 포획: 파편 2, 섬멸·방어: 파편 3, 모두 × 난이도)와 스토리 보장 노획물(결정 16)을 더 받는다. 알 수 없는 적 ID·키는 무시한다.
- **스토리 관문 G1~G6**(05 4.6, 결정 15): G1 → 챕터 2 = 침공 신호 분석(+ 첫 격추, 전략층), G2 → 3 = 추락선 잔해 분석 + 외계 생체 기초(군집체 해부) + 제압 충격기 + 격리 수용실, G3 → 4 = 지휘 개체 심문, G4 → 5 = 외계 통신 해독 + 통신 해독실, G5 → 6 = 거점 핵 분석 + 진입 열쇠(`nest_key`) 제작, G6 → 7 = 근원 좌표 계산 + 진입 관문실(+ 자원 대원 지정, 전략층).
- **폭발 처치**(결정 20 확정): 무기 파편만 파괴. 메타는 `EXPLOSIVE_KILL_LOSS = { fragment: 1 }`과 `explosiveDropMultiplier(material, { salvage })`(정밀 회수 기법이면 손실 절반)를 시뮬레이션에 제공한다. 결정이 다시 바뀌면 이 표만 고친다.

## 검증

- `npm run check` 통과: lint, vitest 전체 591개, 빌드.
- `src/meta/probe.ts`에 `Math.random`·`localStorage`를 넣으면 lint 오류, `src/meta/storage.ts`는 예외임을 stdin lint로 확인.
- 화면 연결은 작업 C·A 범위라 브라우저 확인은 하지 않았다.

## 결정과 근거 (사용자 확인 필요, 모두 [잠정])

1. **작전당 1계급 제한**: XCOM: EU의 진급 감각을 따른 것이다([추정], 원작 규칙 미검증). 뱀서 특성상 처치 수가 많아 처치 경험치에 상한 60을 뒀다.
2. **무기 단계 재고를 병과 공용으로**: 계약 `Loadout.weaponTier`가 단계만 가지므로, 신병이 진급해 병과가 바뀌어도 무기 재고를 바꿀 필요가 없도록 했다. 원작은 무기 종류별로 따로 제작한다.
3. **연구 시간 단위 = 작전 수**: 기지에 날짜 개념이 없어 작전을 시간 단위로 썼다.
4. **스토리 미션 선택 시 일반 미션 유지**: "하나만 고를 수 있다"는 일반 미션끼리의 규칙으로 해석했다.
5. **런 도중 새로고침 = 전원 무사 철수**(`abandonActiveMission`): 관대한 처리다. 엄격하게(전원 전사 등) 바꿀지는 사용자 결정.
6. **일반 미션 성공 시 위협도 −1**: 설계 8절의 원작 규칙(대응한 지역 공포 감소)을 단일 위협도로 옮겼다. 원작의 "고르지 않은 곳 +2, 같은 권역 +1"은 전략층(지역·위성) 설계 전까지 `threatOnIgnore`(난이도 1·2 → 1, 3 → 2)로 단순화했다.
7. **소령 계급 능력은 고정 1개**: 설계 3.2 표의 "병과 최종 능력"을 고정으로 해석했다. 일병도 고정(병과 기본 능력)이라 2택은 상병~대위 5계급이다.
8. **챕터 4~7 chapterId 가안**: `ch4-night-of-fear`, `ch5-backtrace`, `ch6-nest`, `ch7-source`. 시뮬레이션이 챕터를 추가할 때 이 id를 쓰면 스토리 미션이 자동으로 열린다. 다른 id를 쓰면 `src/content/missions.ts`를 맞춘다.
9. **챕터 1은 섬멸(eliminate) 종류**로 표시(설계 8절: "지휘체 처치 → 탈출").
10. **표시명 원본은 `content.ts`**: 병과·계급·무기 단계·자원·미션 종류 이름은 작업 C가 `content.ts`에 둔 것을 쓰고, 메타 콘텐츠에는 규칙 데이터만 둔다(중복 정의 없음).
11. **계약 변경: `RunLaunch.campaignMods?`(`CampaignMods.bleedOutBonusSec?`)**: 장교 훈련 과제 "출혈 시간 연장"(분대 설계 3.2)을 런에 전달할 입력이 없었다. 총괄 세션이 선택 필드 추가를 승인했다(2026-12-18). 선택 필드라 기존 런 코드는 그대로 동작하고, 메타는 보정 값이 0보다 클 때만 필드를 채운다. 앞으로 캠페인 보정(파운드리 개량 등)은 이 객체에 선택 필드로 더한다.
12. **계약 추가: 연구 타입과 `MissionReport.loot?: RunLoot`**: 05 문서 9.3 제안을 추가만 했다(09c4533: `ResearchKind`, `ResearchId`, `CreditCategory`, `ExtraMaterialId = 'fragment'｜'rare'`, `ItemKey`(`craft:<partId>` 비행체 부품 포함), `ResourceBag`, `UnlockId`, `ResearchStaffing { scientists, labs, labAdjacency }`, `RunLoot`). 기존 타입은 바꾸지 않았다. 05 개정 1(d075658)이 `crystal`·`labAdjacentPairs`로 바꾸려 했으나 개정 2(bb94fb2)가 09c4533 형태로 되돌렸으므로 계약 타입은 그대로 두고 주석 두 줄만 다듬었다.
13. **05 개정 2(bb94fb2)를 기준으로 했다**: 개정 1 기준으로 만든 로컬 커밋(관문 0~6, `crystal`, 연구 ID `story:signal-shard` 등)은 푸시 전에 개정 2로 다시 맞췄다. 04·05·06·계약이 모두 G1~G6, `rare`(공명 결정), `craft:ufo-power`·`craft:ufo-nav`, kebab-case 시설 ID, 진입 열쇠 `craft:nest-key`로 일치한다. 06 5.2의 재고 ID(`reflex_stim`, `thrust_pack`, `mimic_sensor`, `stealth_smoke`, `nest_key`)를 장비 ID로 썼다. 05가 이름만 적은 둥지 통제체 해부의 "지휘 체계 분석 2단계"는 ID가 없어 `foundry:command-link-2`로 가안을 두었다.
14. **시설은 과도기 규칙**: 전략층(04)의 기지 건설이 없으므로 연구가 `facility:<id>`를 열면 그 시설이 지어진 것으로 본다(`builtFacilities`). 해금·시설은 저장하지 않고 끝낸 연구 목록에서 계산한다. 전략층이 들어오면 지은 시설 목록을 상태로 두고 `hasFacility`만 바꾸면 된다.
15. **스토리 관문**: 각 스토리 미션에 05 4.6의 관문 조건(연구·시설·제작품)을 데이터로 두고, 충족해야 작전실에 나온다. 전략층이 더할 조건(`pendingStrategy`: G1 첫 격추, G6 자원 대원 지정)은 지금 검사하지 않고 표시만 한다. G5의 진입 열쇠는 지금 제작 규칙(즉시 제작)으로 만든다(06의 기술자 15명 조건은 06 구현 때). 한 번 나온 스토리 미션은 조건이 나중에 깨져도 목록에 남는다.
16. **스토리 보장 노획물**: 런 노획 보고(`loot`)가 아직 구현되지 않아도 이야기가 막히지 않도록, 스토리 미션 성공 시 05 관문 표의 노획물(챕터 1 에너지 시료 + 과도기 보장 군집체·침공 지휘체 유해, 2 추락선 핵심 잔해, 3 지휘 개체 포로·노획 무기, 4 외계 통신 장치, 5 거점 핵, 6 둥지 통제 장치)을 모자란 만큼 채워 준다. 스토리 포로는 수용 한도와 상관없이 들어온다.
17. **저장 마이그레이션 2 → 3**: 단순형 연구 ID를 05 ID로 옮긴다(`research_laser` → `tier:laser`, `research_pulse` → `tier:pulse`, `research_reinforced_armor` → `analysis:alloy`, `research_alloy_armor` → `armor:alloy`, `research_optics`는 대응이 없어 격리 — 조준경은 이제 처음부터 제작 가능). 진행 중 연구의 작전 수는 작전 × 3일 × 5 RP로 바꾼다. 노획한 외계 무기는 `weapon:warden`으로 옮긴다. 이미 진행한 스토리가 새 관문에 막히지 않도록 다음 챕터까지의 관문 연구는 끝낸 것으로, 관문 제작품은 재고에 있는 것으로 둔다. 날짜 = 출격 수 × 3.
18. **훈련 과제 "지혈 숙달 과정"과 개량 공방 `foundry:bleed-out`이 겹친다**: 02 설계 3.2(장교 훈련 시설)와 05 5.2(개량 공방)가 같은 효과를 둘 다 적었다. 지금은 훈련 과제만 효과가 있고(개량 공방 실행은 06 이후), 둘 다 남기면 합산된다. 하나로 정할지는 사용자 결정.
19. **경험치 재조정 (결정 26)**: 경험치가 미션 뒤 대원별로만 생기므로 `MISSION_XP`를 처치 1당 1(상한 25) + 생환 완료 보너스(성공 15, 철수 5, 전멸 0)로 줄이고 `RANK_XP = [0, 100, 240, 420, 640, 900, 1200, 1540]`로 다시 잡았다. 최대 40/작전이면 일병은 3번째, 보통 30 안팎이면 4번째 작전에 오른다. 훈련 과제 "전투 사후 분석"의 처치 상한 보너스도 +20 → +10으로 줄였다.
20. **사격·장전 데이터 (결정 21·28)**: 병과 주무기 종류와 무기 단계 배율은 시뮬레이션 수치(`balance.ts`)를 읽어 `weaponInfo(classId, tier, mods)`로 노출한다(중복 정의 없음). 탄창·장전 시간 표(`WEAPON_MAGAZINES`)와 장전 보정 값(`RELOAD_MODS`)은 표시용이고 런 적용은 시뮬레이션이 한다. 소형 장비 "확장 탄창"(`extended_mag`, 탄창 +50%, 처음부터 제작)을 넣었다. 능력은 계급마다 2택 1 구조를 지키려고, 시뮬레이션이 아직 구현하지 않은 능력 셋을 바꿨다: 돌격병 5계급 `assault_momentum` → `assault_quick_hands`(빠른 손, 장전 −25%), 저격병 5계급 `sniper_low_profile` → `sniper_quick_hands`, 지원병 5계급 `support_aid_drone` → `support_ammo_share`(탄약 분배, 주변 장전 −30%). 예전 ID를 가진 저장은 격리되고 그 계급을 다시 고른다. 병과 무기 표시명은 `content.ts`(작업 C)의 `CLASS_WEAPON_NAMES`가 원본인데 신병·지원병이 아직 "소총"이다. 결정 21의 "돌격소총"으로 바꾸는 것은 작업 C 확인 사항이다.
21. **대원 육성 설계 07 (결정 31)**: `docs/design/07-soldier-progression.md`를 새로 썼다. 원작 진급·병과·능력 구조를 2차 출처(UFOpaedia 경험치·능력치 표, 공략 사이트)로 정리하고, 병과 4종 × 계급 1~7(일병 고정, 상병~대위 2택 1, 소령 최종) 능력 48개를 **기존 ID 그대로** 효과·발동 방식(패시브 / 쿨다운 조건 자동 / 작전당 횟수)으로 다시 정의했다. 데이터: `AbilityDef.trigger`·`icon`, `COMMAND_BONUS`·`commandBonus`, `hudAbilities`, `HUD_ABILITY_SLOTS`. 공통 계약에 HUD 실시간 상태 `AbilityHudState`를 추가만 했다(시뮬레이션 → 초상화 HUD, 07 9.2). 진급 경험치를 `[0, 100, 220, 360, 520, 700, 900, 1120]`로 줄이고 스토리 성공 +15·전사자 없음 +5를 더했다(캠페인 40~50작전에 주력이 소령). 훈련 과제 "의지 단련 과정"(진급 때 의지 +2)을 추가했다. 능력 ID를 바꾸지 않았으므로 저장 마이그레이션은 필요 없다(콘텐츠 버전만 올림). 시뮬레이션 발동 구현은 07 10절 명세로 챕터 시스템 세션에 넘겼다.
22. **기지 건설 연결 (기지 건설 세션 요청, main e778b75 규칙)**: `CampaignState.base: BaseLayout`을 추가하고 `src/meta/base.ts`에서 캠페인과 잇는다. 규칙 본체(`src/meta/facilities/`)는 고치지 않았다.
    - 자금: 캠페인에 아직 자금이 없어 06 임시 규칙 **자금 = 에너지 시료 1:1**로 낸다 `[잠정]`. 시설 재료(합금·희귀 결정·artifact 등)는 materials/stores 에서 낸다. 취소 환불·공작동 인접 환급도 시료로 돌려준다.
    - 기술자: 06 임시 규칙 5 + 4 × 스토리 진행 + 공작동 보너스. 과학자: `staffing.scientists`. `staffing.labs·labAdjacency`는 기지에서 다시 계산한다(`syncStaffing`, 불러올 때도).
    - 시간: `advanceCampaignDays`가 날마다 연구 → 공사 순서로 진행한다(그날 완공된 연구동은 다음 날부터 반영). 작전 1회 = 3일 동안 공사도 진행되고, 디브리핑에 `baseEvents`가 붙는다. `passDays`는 `research.ts`에서 `base.ts`로 옮겼다(같은 이름, 반환에 `baseEvents` 추가).
    - **과도기 규칙 폐지**: 연구의 `facility:<id>` 해금은 이제 건설 허가일 뿐이고, `hasFacility`·`builtFacilities`·`containmentCapacity`(수용실 수 × 2)는 기지에 완공된 시설만 본다. 스토리 관문의 시설 조건도 같다.
    - 장교 훈련 시설: 분대 확장과 훈련 과제는 시설 완공이 먼저다(오류 `no_facility`). 시설 건설 조건은 병장 이상 대원(04 1.3).
    - 저장 형식 4: 3 → 4 마이그레이션이 `newBaseLayout(seed)`에 **과도기 규칙으로 이미 쓰던 시설**(훈련·분대 확장을 했으면 장교 훈련 시설, 해금된 수용실·해독실·관문실)을 1층 4~6열 → 2층(승강 통로 포함) 순서로 완공 상태로 놓는다. 그 뒤 여유 전력이 음수면 남은 칸에 발전실(지열 칸이면 지열 발전소)을 더 놓아 0 이상으로 맞춘다(기지 건설 세션 지적 반영). 불러올 때 `parseBaseLayout`으로 검증하고, 모양이 틀리면 손상, 모르는 시설은 `facility:<id>`로 격리한다.
    - 오류 코드 `base_blocked`는 `BaseActionResult.shortages`(사유 목록)와 함께 돌려준다. 화면은 사유별 문구를 만든다.
23. **계약 추가 `CampaignMods.salvage?: boolean` (챕터 시스템 요청)**: 개량 공방 "정밀 회수 기법"을 마쳤는지 런에 알리는 선택 필드. 시뮬레이션은 `explosiveDropMultiplier(key, { salvage })`에 넘긴다. 개량 공방 프로젝트(06, `foundry:*` 완료 상태)가 아직 메타에 없어 지금은 채우지 않는다(= false). 같은 이유로 `RELOAD_MODS`의 급탄 장치·대용량 탄창도 런에 넘길 값이 아직 없다.
24. **개량 공방 과제 (총괄 지시, 05 5.2 과제 목록 + 06 6.2 실행 규칙)**: `src/content/foundry.ts`(과제 16개), `src/meta/foundry.ts`(규칙), `CampaignState.foundry {active, done}`, 저장 형식 5.
    - 조건: 연구 해금 키 `foundry:<id>`, 개량 공방 완공, 최소 기술자(소모 안 함, 과제끼리 공유), 자금·재료. 동시 진행 제한 없음.
    - 자금 = 기본 일수 × 10 (06 6.1 제안), 캠페인 자금이 없어 시료 1:1 `[잠정]`. 시작할 때 모두 내고, 완료하면 공작동 인접 환급, 취소하면 50%(내림) 환불.
    - 기간 = ceil(기본 × max(0.25, 0.5^크레딧) × max(0.5, 1 − 0.02 × (기술자 − 최소))), 시작 순간 고정. 하루 진행 순서는 연구 → 개량 공방 → 기지 공사. 작전 1회 = 3일.
    - 공방이 없으면(철거) 진행이 멈추고 완료 효과도 꺼진다. 다시 지으면 돌아온다.
    - 효과 전달: 계약 `CampaignMods`에 `reloadMul`·`magazineMul`·`commandBonusMul`·`foundry`(켜진 과제 ID 목록)를 추가했다. `salvage`, `bleedOutBonusSec`(훈련 과제와 합산)도 채운다. 숫자로 오지 않는 효과(구급 키트·조준경·냉각 총열·충격기·로켓·산성 코팅)는 시뮬레이션이 `foundry` 목록으로 적용한다. 건설 공법(기지), 요격기 3종(공중전·제작 해금)은 해당 영역이 `foundryEffectOn`으로 읽는다.
    - 데이터 정리: 05 안에서 `foundry:stun-plus`의 선행이 둘로 적혀 있다(4절 보수 드론 해부 "선택지", 5.2 표 `equipment:stun-device`). 둘 다 해금 키를 열게 했다. `tier:laser`에 빠져 있던 `foundry:extended-mag` 해금을 넣었다.
    - 화면 데이터: `listFoundry(c)` → `FoundryView {status, effectOn, funds, items, days, daysLeft?, paused?, shortages}`. 연결은 기지 화면 세션에 요청.
25. **요격기·비행체 접촉·공중전 결과 (챕터 시스템 요청, 04 8.2가 메타 몫으로 정한 "비행체 생성과 접촉, applyAirReport")**: `src/content/ufos.ts`(메타 쪽 비행체 데이터), `src/meta/air.ts`, 저장 형식 6.
    - 시작 요격기: 04 4.3대로 **2기**(요청은 1기였으나 설계를 따름). 기본 요격기 ±5% 편차와 자체 호출명. 시드 소금으로 따로 굴려 rngCounter 를 쓰지 않는다. 형식 5 저장에 요격기가 없으면 같은 2기를 준다.
    - 접촉 생성(메타가 맡음, 과도기 [잠정]): 달(30일)마다 시드와 월 번호로 2~4기, 그 달 3일째 이후 날짜와 등급(04 4.5 등장 단계)을 미리 정한다. 하루 창(탐지일 + 1일) 안에 요격하지 않으면 사라지고 위협도 +1. 저장 자리 `CampaignState.contacts`(04 8.3 UfoContact 의 지역·목적 없는 판).
    - 외계 진척 단계 = 경과 개월 + 외계 거점 습격 후 +1 (04 5.3, 0~8). `AirLaunch.alienStage`에 쓴다. 지상 `RunLaunch.threat`는 아직 기존 위협도 그대로.
    - `airLaunchFor(c, contactId, interceptorId)` → AirLaunch(런 시드는 캠페인 RNG). `applyAirReport(c, report)`:
      - 귀환하면 내구 반영, airRepairAfter 로 정비(격납고 정비 교범 ×0.7).
      - 손실이면 명단에서 빼고 `interceptorMemorial`에 남긴다.
      - 격추하면 격추 수 +1, 접촉 제거, 위협도 −1, `ufosShotDown` +1, 추락지 회수 미션을 추가한다.
      - 이탈·철수는 보스 남은 HP 를 접촉에 남겨 재교전에 쓴다.
      - 요격정 처치·피해 누계는 요격기 기록의 선택 필드다.
    - 계약 추가(선택 필드만): `MissionOffer.origin('crash')·ufoClass·expiresAtHour·salvageFrac`(04 8.3 제안에서 필요한 것만), `InterceptorRecord.escortKills·damageTaken`.
    - 추락지 미션: 대응 시한이 지나면 사라진다(시각 = 일 × 24). 일반 미션을 골라도 사라지지 않고 위협도 계산에도 들어가지 않는다. 성공하면 합금(등급별) + 비행체 부품 × 보존 비율(내림)을 준다.
    - 아직 안 한 것: G1 관문의 "첫 격추"는 여전히 표시만 한다(`ufosShotDown`으로 판정할 수 있게 자리만 두었다). 착륙지 미션, 지역·권역, 공포, 격납고 권역 배치는 전략층 범위로 남긴다.
26. **적 외형 안 A 표시 문구 (결정 32, 05 개정 4)**: 표시명만 바꿨다. 적 대상명 군집체 → 잿빛 척후체, 도약체 → 추진 척후체, 갑각체 → 갑주 돌격체, 침공 지휘체 → 선봉 돌파체, 산성 사격체 → 잿빛 사수. 개량 "산성 중화 코팅" → "플라스마 분산 코팅"(ID `foundry:acid-coating` 유지, 저장 호환), 소형 장비 "갑각 보강판" → "갑주 보강판"(ID `carapace_plate` 유지), 합금 장갑 보고서 문장. 다른 세션 테스트 4곳(base-model, campaign-adapter, debrief, campaign-mods)의 기대 문자열도 새 이름으로 맞췄다.
27. **전략층(2b7a6f1, 저장 형식 7) 점검**: 메타 파일에 들어온 변경을 확인했다. 문제 없음.
    - 공중전 결과는 지역 공포로 바뀌었다(격추 −1, 이탈·철수·손실 +1). 교전한 접촉은 만료돼도 "미요격 +2"를 다시 받지 않는다(`engaged`).
    - 추락지 미션은 납치 묶음 처리에 지워지지 않고, 시한 만료도 공중전 쪽에서 그대로 처리한다. 지역은 접촉 지역을 따른다.
    - 위협도는 파생값이라 메타 규칙이 직접 올리거나 내리지 않는다. `staffEngineers`에 월간 보고 기술자가 더해진다.
    - 다음 저장 형식은 7 → 8로 잇는다.
28. **총기 종류 확장 (결정 35, 02 12.3)**: 메타 쪽을 구현했다. 수치·비용·해금 배치는 모두 [잠정]이다.
    - 계약에 추가한 것: `GunFamily`, `GunId`(9종), `CLASS_DEFAULT_GUN`, `Loadout.gun?`.
      - `Loadout.gun?`은 선택 필드라 기존 코드가 그대로 동작한다. 메타가 만드는 출격 데이터(`toDeployed`)에는 항상 들어 있다.
      - 기존 4종과의 대응: rifle → assaultRifle, shotgun → pumpShotgun, sniperRifle → sniperRifle, mg → lmg.
    - 데이터 `src/content/guns.ts`:
      - 총기 정의: 계열, 병과 제한, 계열 기본 총(standard), 연구 해금 키.
      - 단계별 제작 비용: 재래식 시료 8, 레이저와 펄스는 이전 단계 재고와 같은 값.
      - 표시 수치 `gunStats`: 시뮬레이션 `BALANCE.squadWeapons`를 총기 ID로 찾는다. 아직 없으면 계열 기본 총 수치를 빌려 쓰고 `borrowed`로 표시한다.
    - 재고 단위는 "총기 × 단계"다.
      - 장비 ID는 `gun_<총기 snake_case>_<단계>`다. 예: `gun_assault_rifle_laser`, `gun_hmg_conventional`.
      - 계열 기본 총(돌격소총, 펌프 산탄총, 저격총, 경기관총)의 재래식은 무한 지급이다.
      - 해금 조건은 단계 해금(`craft:weapon_laser`, `craft:weapon_pulse`)과 총기 해금(`gun:<id>`) 둘 다다. 이를 위해 `ItemDef.requires`를 추가했다.
    - 재래식 해금:
      - 처음부터 제작: 전투소총, 카빈.
      - 무기 파편 분석(`analysis:fragments`)이 자동 산탄총과 지정사수 소총을 연다.
      - 외계 합금 분석(`analysis:alloy`)이 중기관총을 연다.
      - 05 문서 반영은 research-tree 세션에 요청했다.
    - 장착 `equip(c, id, 'weapon', value)`:
      - value는 총기 × 단계 장비 ID 또는 단계 이름(지금 총의 단계만 바꿈)이다.
      - 병과가 쓸 수 없는 총은 `class_restricted`로 막는다. 출격 준비 화면용 목록은 `gunOptions`가 준다.
    - 병과가 정해질 때 `adoptClassGun`이 총을 맞춘다.
      - 신병 기본 총이면 새 병과의 기본 총으로 바꾼다.
      - 새 병과가 쓸 수 없는 제작 총이면 재고로 돌리고 기본 총(재래식)을 든다.
    - 저장 형식 8 (7 → 8):
      - 대원은 병과 기본 총을 든다. 이전 저장의 기관총은 경기관총이 된다.
      - 병과 구분 없던 단계 재고(`weapon_laser`, `weapon_pulse`)는 어느 총인지 정할 수 없어 제작 비용을 재료로 돌려준다.
      - 검증 단계에서 쓸 수 없는 총은 병과 기본 총으로 고치고, 모르는 총은 격리한다.
29. **일병 진급 때 병과 선택 (결정 37)**: 원작의 무작위 배정을 플레이어 선택으로 바꿨다.
    - 신병은 일병 경험치에 닿아도 저절로 진급하지 않고 병과 선택 대기(`classChoicePending`, `pendingClassChoices`)가 된다.
    - 병영에서 `chooseClass(c, 대원, 병과)`를 부르면 일병이 되고, 병과 특성·첫 진급 능력치·고정 능력·기본 총(`adoptClassGun`)을 받는다.
    - 디브리핑 `classChoiceReady`에 이번 작전으로 대기가 된 신병이 들어간다. 오류는 `no_class_choice`, `invalid_class`, `mission_in_progress`다.
    - 저장 형식은 바뀌지 않는다. 대기 상태는 계급과 경험치에서 계산한다.
    - 선발 입대 과정은 일병 진급 대기로 입대하게 바꿨다. `classAssignmentWeights`는 부족한 병과 추천 표시용으로 남겼다.
30. **07 능력 트리 점검 (07 개정 2)**: 병과 특색은 그대로 두고, 두 가지를 고쳤다. ID는 바꾸지 않았다.
    - 2택이 같은 축이던 곳: 돌격 전력 질주는 돌입 쿨다운 단축, 저격 흔들림 없는 손은 이동 중 퍼짐 증가 없음을 더했다.
    - 총기 종류와 맞지 않던 곳: 돌격 4계급 두 능력에 소총일 때 효과를 더했고, 중화기 거치 사격은 중기관총 거치 대기를 없앤다.
    - 시뮬레이션 구현은 chapter-system에 요청했다.
31. **대원별 사격 방식·표적 우선순위 (결정 38·39, 02 12.5·12.6)**: 값 이름과 기본값을 정해 메타에 넣었다.
    - 계약에 추가했다(모두 선택 필드, 메타는 항상 채움).
      - `FireMode` 9종: single, burst, auto, buckshot, slug, aimed, rapid, shortBurst, sustained.
      - `TargetPriority` 6종: nearest, dangerous, ranged, tough, finisher, cluster.
      - `CLASS_DEFAULT_TARGET`: 신병·돌격 nearest, 중화기 tough, 저격 dangerous, 지원 ranged.
      - `Loadout.fireMode?`, `SoldierRecord.targetPriority?`, `DeployedSoldier.targetPriority?`.
    - 총기별 허용 방식과 기본값은 `GunDef.fireModes`·`defaultFireMode`(12.5 표)다. 표시 이름은 `FIRE_MODES`·`TARGET_PRIORITIES`(src/content/guns.ts)에 있다.
    - 메타 규칙:
      - `setFireMode`, `setTargetPriority`로 바꾼다. 출격 중에는 바꿀 수 없다.
      - 총을 바꾸면 새 총이 못 쓰는 방식은 그 총의 기본 방식으로 돌아간다.
      - 병과를 고를 때, 신병 때 우선순위를 바꾸지 않았으면 병과 기본값을 채운다.
    - 저장 형식 9 (8 → 9): 총 기본 방식과 병과 기본 우선순위로 채운다. 검증 단계에서 맞지 않는 값은 기본값으로 고친다.
32. **병과 대표 무기·의무병 개편 (결정 43·45, 02 12.7·12.10, 07 개정 3)**:
    - 총기 병과 제한:
      - 돌격병은 펌프·자동 산탄총만 쓴다.
      - 중화기병 기본 총은 중기관총(재래식 무한 지급)이고, 경기관총은 대안이다.
      - 의무병은 돌격소총·전투소총·카빈, 신병은 돌격소총·카빈을 쓴다.
    - 계약 변경(기본값 변경이라 근거를 남김): `CLASS_DEFAULT_GUN.heavy`를 lmg에서 hmg로 바꿨다. 결정 43으로 중화기병 대표 무기가 바뀌었기 때문이다.
    - 해금 키 `gun:hmg`를 `gun:lmg`로 옮겼다. 연구 위치(외계 합금 분석)는 그대로 두고 research-tree에 알렸다.
    - `gunStats`는 시뮬레이션 수치 키를 총기별로 찾는다. 경기관총은 mg 키, 중기관총은 hmg 키다.
    - 병과 표시 이름 지원병을 의무병으로 바꿨다(짧은 표식 '의무', ID support 유지). src·tests·docs/design의 문구도 바꿨고, 결정 기록과 작업 일지는 당시 표현 그대로 둔다.
    - 의무병 트리:
      - 일병 고정 능력은 의무 장비와 야전 지휘(오라) 두 개다. 고정 계급의 능력은 모두 얻도록 진급 규칙을 바꿨다.
      - 2~6계급은 회복·보호 계열과 강화 계열(전투 자극제, 표적 공유, 탄약 분배, 사기 진작, 전투 처치)의 2택이다.
      - 원격 지혈, 짙은 연막, 튼튼한 등은 뺐다.
      - 새 아이콘 4종은 도안이 생길 때까지 기존 아이콘을 빌려 쓴다.
    - 돌격 4계급 두 능력의 소총 효과를 슬러그 사격 효과로 옮겼다.
    - 저장 형식 10 (9 → 10):
      - 돌격병의 소총 장착은 펌프 산탄총으로 바꾸고, 재고로 세던 소총은 창고에 돌려준다.
      - 중화기병의 경기관총은 같은 단계 중기관총으로 바꾼다.
      - 제작해 둔 재래식 중기관총은 재료로 환급한다.
      - 의무병은 선택 능력을 비워 다시 고르게 한다. 검증 단계가 고정 계급 능력을 채운다.
    - 다른 세션 테스트 3곳(squad, squad-command, guns-fire)은 기관총 수치를 검사하는 대원에 경기관총을 명시하고, 중화기 기본 총 기대값을 hmg로 바꿨다.
33. **병과 능력 두 갈래 재설계 (결정 54, 07 개정 4, 2026-12-23)**:
    - 2~6계급의 두 능력을 갈래 0·1 한 쌍으로 정리했다(`AbilityDef.line`, `CLASS_LINES`). 돌격 돌파/생존, 중화기 로켓/기관총, 저격 한 발 처치/분대 엄호, 의무 치료·보호/강화.
    - 단순 수치 능력 7개를 행동형으로 바꿨다: 투지, 치고 빠지기, 반격 충격, 가속 사격, 탄막, 경직탄, 급소 사격. 효과만 바꾼 능력은 돌파 사격(밀어내기), 재빠른 몸놀림(피격 뒤 이동), 광란 돌격(돌입 연장), 엄호 경계(분대 주변 응사)다.
    - 시뮬레이션: 이 세션이 직접 넣었다(총괄 지시). abilities.ts에 `onSoldierHit`, `onProjectileHit`, `updateSpinUp`, `closeGuardTarget` 분대 판정을 더했다. squad.ts에는 반격 충격, weapons.ts에는 급소 사격 탄 표시, ranged.ts에는 탄막 조준 봉쇄를 넣었다. EnemyFx에는 `stunLeft`·`jamLeft`, SoldierFx에는 `frenzyExtra`·`sustain`을 더했다.
    - 수치는 `BALANCE.abilityFx`의 새 항목(breachPush, quickRecover, grit, hitAndRun, counter, frenzy, spinUp, suppress, stagger)에 [잠정]으로 뒀다. 병과 균형은 level-design이 측정한다.
    - 저장 형식 11 (10 → 11): `V11_ABILITY_MAP`으로 같은 계급·같은 갈래의 새 능력에 옮긴다. 짝이 없는 능력은 기존 검증이 격리하고 그 계급을 다시 고르게 한다. 마이그레이션 순서 테스트는 형식 번호가 올라도 고치지 않게 `SCHEMA_VERSION + 1`로 센다.
    - 총기 궁합(`AbilityDef.gunFit`)을 기관총·산탄총·저격총 전용 능력에 붙였다.
    - 새 아이콘 5종(sprint-fire, counter, suppress, stagger, execute)을 abilityIcons.ts에 기존 도안 조합과 새 도안 하나(ring)로 넣었다.
    - `RELOAD_MODS.quickHandsReloadMul`은 쓰는 곳이 없어 뺐다. 다른 세션 테스트(abilities, sandbox, squad-command, meta-content)의 옛 능력 ID를 새 ID로 바꿨다.
    - 11절 열린 항목: 소령 고정 유지, 능력 재선택은 훈련 시설 과제(후속 구현), 병과 변경 없음, 분대장 자동 유지 [잠정].
    - 커밋 8f52c3b. 처음 푸시가 거절된 것을 늦게 알아채 챕터 4~7(ef32841) 위로 rebase했다. 충돌은 `enemySpeedMul`의 연결체 감속 한 곳이었다.
34. **스킬 트리 화면 (결정 54, 07 9.3, 2026-12-23)**:
    - 새 폴더 `src/presentation/skilltree/`를 만들었다.
      - `model.ts`: 순수 표시 모델. 칸 상태는 고름·안 고름·지금 고를 수 있음·차례 대기·잠김이다. 그 밖에 발동 문구, 총기 궁합(지금 총 기준), 고르면 바뀌는 수치(대원 현재 값 → 고른 뒤 값)를 만든다.
      - `view.ts`: `SkillTreeOverlay`. 고르기 전 확인 단계가 있다.
      - `skilltree.css`: 문서 08 토큰과 `.ui-card`/`.ui-btn`을 쓴다.
      - `preview.ts`: 귀환 결과 미리보기.
    - 진입점:
      - `BaseScreen.openSkillTree(soldierId, previewClass?)`
      - `BaseCallbacks.onOpenSkillTree?`: 병영 대원 상세 버튼과 병과 선택 미리보기 줄. 기지 view.ts에는 버튼 몇 줄만 더했다.
      - `DebriefScreen.show(view, onDone, onSkillTree?)`와 `DebriefSoldierView.abilityChoiceReady`. campaignFlow가 병영으로 가서 트리를 연다.
    - 고르기는 기존 `actions.promote` → 메타 `chooseAbility`를 그대로 쓴다. 트리가 떠 있으면 기지 단축키를 막는다.
    - 디버그 훅 `__sl.skillTreeDebriefPreview()`를 더했다.
    - 검증:
      - 단위 테스트 `tests/skilltree-model.test.ts` 9개.
      - E2E `npm run test:e2e:skilltree`: 실제 캠페인 병영 → 트리 → 확인 → 확정 → 메타 반영, Esc 동작, 총기 궁합, 병과 미리보기, 귀환 결과 진입, 1366·1920·1024 가로 스크롤 없음.
      - 기존 e2e-base(84 PASS)와 e2e-campaign도 다시 통과했다.
      - 전후 스크린샷: `docs/reviews/img/2026-12-23-skilltree/` (before-*, after-*).
    - 오버레이가 `#ui`(pointer-events: none) 아래에 붙어 클릭이 병영으로 새던 문제를 `pointer-events: auto`로 고쳤다.
    - 확인하지 못한 것: 실제 작전을 마친 뒤 귀환 결과 버튼 흐름의 수동 플레이(디브리핑은 미리보기 훅으로만 확인), 키보드만으로 칸 고르기(칸은 버튼이라 Tab으로 가능하나 별도 검사는 안 함).
35. **능력 재훈련 (결정 54, 07 11절 4 → 7.1, 2026-12-23, 사용자 요청)**:
    - 새 훈련 과제 `training_retrain` 전술 재훈련 과정을 만들었다(`TrainingEffect.abilityRetrain`).
      - 이수하면 대원마다 `retrainAbilities`로 2~6계급 선택을 비운다.
      - 비용은 선택 하나에 시료 10이고, 권역 훈련 할인을 받는다(`RETRAIN_COST_PER_CHOICE`) [잠정].
    - 메타 API: `retrainableAbilities`, `retrainInfo`, `retrainAbilities`.
      - 오류 `retrain_locked`·`nothing_to_retrain`를 더했다.
      - 출격 중인 대원은 `soldier_unavailable`로 막는다.
      - 저장 형식은 그대로다.
    - 화면:
      - 기지 뷰 모델 `retrain`(대원별)과 `BaseActions.retrain`, 어댑터 `campaignActions.retrain`(알림 문구)을 더했다.
      - 스킬 트리 아래 줄에 재훈련 칸을 넣었다. 과정 미이수면 안내만 보인다. 이수했으면 비용, 버튼, 확인 단계를 보인다. Esc는 확인만 취소한다.
    - 재훈련 기간(대원이 며칠 빠지는 규칙)은 넣지 않았다. 전략층 시계와 함께 볼 일이다.
    - 검증:
      - 단위 테스트 `tests/meta-retrain.test.ts` 5개.
      - E2E `e2e-skilltree`에 재훈련 5항목을 더했다: 미이수 안내, 훈련소 이수, 확인 단계, Esc, 확정 뒤 비움·비용 50·상병 칸 다시 고르기.
      - e2e-base(86)와 e2e-campaign이 통과했다.
36. **측정용 갈래 지정과 약한 능력 조정 (2026-12-23)**:
    - cebc664: `abilitiesForLines(classId, rank, pick)`를 만들었다. level-design 측정 도구가 시드 홀짝으로만 능력을 골라 능력별 비교가 안 되던 문제를 풀려는 것이다.
    - level-design 능력별 측정(소령 6인, 승률 차이, ±4%p)을 반영했다.
      - 넓은 살포(−20%p): `{ coneMul: 1.25, pellets: 2 }`로 바꿨다.
      - 쌍발(+26%p): `{ shots: 1, damageMul: 0.6 }`으로 바꿨다.
      - 스킬 트리 "바뀌는 수치"에 한 발 피해·산탄 원뿔 줄을 더했다.
      - 테스트 2개를 더했고(ability-lines), guns-fire 기대값을 고쳤다.
    - 남은 일:
      - 같은 시드로 재측정(level-design 요청).
      - 돌파 사격·예비 로켓이 짝보다 크게 앞서는 문제는 재측정 결과를 보고 판단한다.
    - 재측정 뒤(level-design 360판):
      - 넓은 살포가 살아났고, 생존 갈래 소탕 승률이 70 → 95%가 됐다.
      - 쌍발은 우선 표적과 오차 범위 안이라 ×0.6을 유지한다.
      - 짝을 올렸다: 재빠른 몸놀림은 `quickRecover.damageCut: 0.3`(빠져나오는 동안 받는 피해 −30%), 제압 사격은 `pinning: { sec: 1.5, slowMul: 0.55 }`.
      - 제압 사격이 약했던 원인: 기관총 기본 제압(×0.8)과 겹치지 않고 강한 쪽만 적용돼, 예전 ×0.75는 효과가 거의 없었다.
      - 테스트 2개를 더했다.
    - 2026-12-24 (level-design 720판):
      - 제압 사격은 마무리했다.
      - 재빠른 몸놀림에 `quickRecover.closeRadius: 150, closeCut: 0.15`를 더했다. 반경 안에 적이 있는 동안 받는 피해가 줄어든다. `quickRecoverDamageMul`(abilities.ts)이 피격 뒤 −30%와 곱한다.
      - 테스트 1개를 더했다.
    - 2026-12-24 두 번째 (level-design: 아직 −16%p, 원인은 돌파 사격 밀어내기가 분대 전체를 지키는 것):
      - `quickRecoverDamageMul`의 근접 감소 대상을 반경 150 안 동료까지 넓혔다. 겹쳐도 한 번만 적용한다.
      - 결과: 재빠른 − 돌파 −1.7 ±4.1%p(360판). 돌격·중화기 두 쌍 모두 기준 안이라 능력 조정을 마무리했다. 남은 일은 7계급 고정 능력 점검이다(level-design 회신 대기).
      - `quickRecover.allyRadius`(150)를 따로 두었다. 0으로 하면 동료 감소를 끄고 자신만 받는다(측정 비교용). 밀어내기는 14로 유지한다(level-design: 7로 줄여도 격차 대부분이 남는다).
      - 테스트 1개를 더했다.
      - level-design이 알려 준 참고 사항: 7계급 고정 능력이 붙으면 후반이 갑자기 쉬워진다(계급 6 45% → 계급 7 4%, 받은 피해 ÷ 분대 HP). 7계급 능력을 손볼 때 본다.

## 미완료 / 후속

- 위협도 최대치의 결과(캠페인 패배 여부)는 미결정(설계 10절 4). `THREAT.display = 10`은 표시 기준일 뿐 규칙이 없다.
- 능력 40개와 장비 효과는 **ID·설명·수치 데이터만** 있다. 실제 효과 적용은 시뮬레이션(작업 A)이 ID로 해석해야 한다.
- 일반 미션의 런 구성(목표 수치·스폰)은 시뮬레이션이 `kind`·`difficulty`·`threat`로 만든다(일반 미션에는 `chapterId`가 없다).
- 멀티탭 동시 저장(storage 이벤트 감지)은 하지 않았다(ADR-003: 지원 대상 아님, 후속 안내).
- 캠페인 엔딩(스토리 7 완료) 처리 화면은 작업 C·A 범위. 메타는 `campaignComplete(c)`와 `debrief.campaignComplete`만 제공한다.
- 훈련 과제 "출혈 시간 연장"(`training_bleed_control`, +10초 [잠정])은 메타가 `RunLaunch.campaignMods.bleedOutBonusSec`로 넘긴다. 런에서 출혈 시간에 더하는 일은 시뮬레이션(챕터 시스템 세션)에 요청했다.
- 전략층(지역 공포·위성·월말 보고·요격 공중전·자금·기지 건설)은 설계 04 문서가 나온 뒤 범위다. 캠페인 상태에는 요격기 명단 자리만 있다.
- 폭발 처치(결정 20: 무기 파편만 파괴)의 드롭 판정은 시뮬레이션 규칙이다. 메타는 손실 표 `EXPLOSIVE_KILL_LOSS`와 `explosiveDropMultiplier(material, { salvage })`를 제공한다(결정이 바뀌면 표만 고친다). 유해는 메타가 `killsByEnemy`로 종류마다 1구를 주므로 폭발과 무관하다.
- 런 쪽 노획 보고(`MissionReport.loot`: 적 ID별 처치, 폭발 처치, 업어 온 포로, 주운 파편·결정·노획물)와 제압 충격기·제압 창·포로 업기는 시뮬레이션(챕터 시스템 세션) 몫이다. 보고가 없으면 메타는 일반 미션 확장 재료와 스토리 보장 노획물만 준다.
- 개량 공방(`foundry:*`)과 요격기 부품(`part:*`), 외계체 기록(`codex:*`)은 해금 키만 기록한다. 실행 규칙은 06 제작 설계·04 격납고·기지 UI 범위다.
- 해부 후 전투 약점 보너스(05 결정 필요 2), 방어구 4단계(`armor:top`, 결정 필요 3), 재료 지불 방식(결정 필요 4)은 사용자 결정 대기. 지금은 05 제안대로 4단계 데이터를 두고 시작 시 지불한다.
- 넘치는 포로는 05 4.2의 "처분 선택지" 대신 자동으로 유해가 된다(선택 화면은 기지 UI 이후).
- 전략층 시계가 들어오면 `applyMissionReport`의 3일 진행을 빼고 시계가 `passDays`를 부르게 바꾼다. 연구 인력(`staffing`)도 전략층이 갱신한다.
- 사용자 결정 18(XCOM식 장비 제작)은 제작 설계 06(main에 있음)의 레시피·기술자·자금·기간 규칙으로 후속 반영한다. 진입 열쇠는 06대로라면 둥지 작전 **성공 시 소모**되지만 지금은 소모하지 않는다. 지금 제작은 데이터 레시피 구조다: `ItemDef.craftCost`(자원) + `ItemDef.unlock`(연구가 여는 해금 키 `craft:<id>`)로 정의하고 `craft(c, itemId, count)`가 즉시 재고를 더한다. 06이 나오면 레시피에 기술자 조건·자금·노획물 비용·제작 시간을 필드로 더하고, 진행 중 제작 목록을 저장 형식 마이그레이션으로 추가하면 된다.
- 사용자 결정 17(XCOM식 연구)은 05 설계로 반영했다(결정 12~17).
- 공통 계약 변경: 결정 11 참고.

### 37. 중화기 4명 분대 약함 점검 (총괄 요청, 2026-12-24) [잠정]

- 측정: `scripts/level-sim.mjs`, 표준 봇, 16시드. 칸은 B1·B2·C2·C3(1~2개월 스토리), Bdestroy·Bdefuse·Cescort(일반 작전).
- 같은 병과 4명 분대의 승률:
  - 중화기: B1 88, B2 75, C2 38, C3 19, 호위 75.
  - 돌격: 모두 100.
  - 저격: C2만 81.
  - 지원: C3 0(시간 초과 15판, 처치 속도 부족).
  - 섞은 분대: 모두 100.
- 원인 가리기 (같은 칸·시드):
  - 이동 벌칙(연사·퍼짐·이동 감소)을 모두 없애면 100%다.
  - 적이 55 안에 올 때까지 멈춰 쏘는 봇은 C2 0%로 오히려 더 약하다. 따라서 봇의 움직임보다 수치 문제다.
- 후보와 승률:
  - 걸으며 연사 0.6: C2 31~38.
  - 0.7: C2 94~100.
  - 0.65·퍼짐 1.4: C2 88.
- 0.7을 골랐다.
  - 섞은 분대(D2·E3·F3·G2, 12시드)는 오차 안이다. 중화기 피해 비중은 +3~6%p다.
  - G2가 92→75%로 낮아졌지만, 12시드라 오차 안이다. level-design이 후반 물결을 맞출 때 같이 본다.
- 바로잡음 (level-design 재측정, 일지 3.24절): 섞은 분대가 오차 안이라고 쓴 것은 틀렸다. 6명 분대에 중화기병이 한 명만 있어도 계속 걸어 다니는 챕터 5에서는 차이가 크다.
  - 챕터 5: 승률 85 → 100%. 받은 피해는 분대 HP의 0.97 → 0.42배다.
  - level-design이 새 적 돌파체 2기로 채웠다(초보 봇 96%). 210일 소탕은 81 → 69%(±11)다.
  - 값은 유지한다. 앞으로 중화기를 만질 때는 챕터 5도 같이 보고, 총기나 능력 수치를 바꾸면 커밋 해시를 level-design에 알린다.
- 지원 4명의 C3 시간 초과는 따로 남긴다(처치가 느림, 한 병과 분대라 허용 범위인지 총괄 판단).

### 38. 7계급 고정 능력 점검 (총괄 요청, 2026-12-24) [잠정]

- 측정 도구 추가:
  - `level-sim.mjs --drop <능력 id,…>`: 분대 전원에서 그 능력을 뺀다.
  - `tools/covert.sim.ts`에 `DROP`, `PATCH` 환경 변수를 더했다.
- 하나씩 끄기 (표준 봇, 24시드, 받은 피해 ÷ 분대 HP, 승률):

| 조건 | R1 120일 | S1 150일 | T1 210일 |
|---|---|---|---|
| 그대로 | 0.13 / 100 | 0.04 / 100 | 0.33 / 100 |
| 선봉 끔 | 0.36 / 100 | 0.09 / 100 | 0.58 / 96 |
| 화력 폭풍 끔 | 0.33 / 100 | 0.07 / 100 | 0.55 / 88 |
| 연쇄 저격 끔 | 0.36 / 100 | 0.18 / 100 | 0.60 / 100 |
| 생명선 끔 | 0.13 / 100 | 0.04 / 100 | 0.33 / 100 |
| 넷 다 끔 | 0.77 / 96 | 0.50 / 92 | 1.40 / 88 |
| 계급 6 | 0.75 / 96 | 0.44 / 100 | 1.36 / 88 |

- 화력 배율: 연쇄 저격 ×2.9, 화력 폭풍 ×1.4, 선봉 ×1.3. 연쇄 저격만 지나쳤으므로 최대 연쇄를 3 → 1로 낮췄다(연쇄 2는 ×2.4).
- 전후 (40시드, 같은 시드):

| 칸 | 전 | 후 |
|---|---|---|
| R1 120일 상한 | 100%, 0.18 | 100%, 0.33 |
| S1 150일 상한 | 100%, 0.04 | 100%, 0.10 |
| T1 210일 상한 | 100%, 0.32 | 93%, 0.54 |
| G1 7개월 (위협도 9) | 88%, 0.92 | 80%, 1.20 |

  - 계급 6 이하 분대와 신병 분대는 이 능력이 없어 바뀌지 않는다.
- 저격 4명 본부 습격 61초는 다른 원인이다.
  - 그 측정은 계급 2(C 단계) 분대여서 7계급 능력이 없다.
  - 관통을 0으로 해도 61초 그대로, 사거리 420이면 66초, 정밀 사수를 빼면 72초다.
  - 한 발 피해 30이면 94초, 피해 43이다. 인간 적의 체력(요원 60, 저격수 55)을 저격총 한 발 50이 거의 한 번에 쓰러뜨리는 것이 주 원인이다. rival-faction 영역이라 고치지 않았다.
- 210일 상한 소탕 60~80%는 능력만으로 맞추지 않았다. 넷을 다 꺼도 88%다.

