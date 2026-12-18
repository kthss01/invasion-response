# 02. 고정 틱·전투·충돌 처리
상태: 기술 설계 초안; 기획 초안의 5~6분 런 및 3종 무기/패시브에 맞춘 구현 계약. 실제 수치는 기획 승인 후 데이터로 확정.

## 게임 루프
브라우저 requestAnimationFrame의 timestamp 차이로 deltaMs를 구하는 단일 app loop가 유일한 프레임 호출자다. 첫 frame delta=0; pause/restart 후 이전 timestamp 초기화. 시뮬레이션 기준 60Hz, tick = 정수, dt=1/60초, 속도 wu/s(1wu = 1 논리 px). 쿨다운/스폰/무적/지속시간은 tick으로 변환(양수 지속시간 최소 1tick, ceil(ms / STEP_MS); 기존 balance.ts의 초 단위 값은 init에서 ×1000ms 또는 ×60으로 변환). 화면 FPS와 시간 독립.
```text
if not running:
    accumulator = 0; render snapshot; return
accumulator += clamp(deltaMs, 0, 100)
steps = 0
while accumulator >= stepMs and steps < 5 and running:
    input = latest normalized input
    sim.step(input)
    accumulator -= stepMs
    steps++
if not running: accumulator = 0
else if steps == 5 and accumulator >= stepMs:
    record droppedTicks; accumulator %= stepMs
drain events once in sequence; render latest state; update HUD only if changed
```
보이지 않는 탭/blur: 즉시 단계 정지·누른 키 초기화·누적 시간 0; 복귀 후 명시적 재개. 100ms clamp/5-step 제한은 탭 복귀 폭주 및 spiral of death 방지. 고부하에서 버린 시간만큼 게임 시간은 현실 시간보다 느려질 수 있음을 metrics로 기록; 백그라운드 보상 없음. tick은 running 때만 증가. 렌더링 보간은 후속 선택(이전/현재 positions, 판정은 현재 tick만). 모든 랜덤은 seed가 있는 PRNG 하나 또는 명시적 파생 스트림(게임용과 시각 효과용 분리).

## 한 틱의 처리 순서
| 순서 | 시스템 | 입력/산출 |
|---|---|---|
| 1 | 입력/스폰 | 정규화된 이동 벡터, stage spawn schedule, cap 검증; 신규 적 등록 |
| 2 | 이동/AI | 플레이어 입력, 적은 단순 추적/검증된 패턴; 월드 경계 적용 |
| 3 | 공간 인덱스 | 현재 위치/반지름을 enemy grid에 갱신(틱당 1회 rebuild 우선) |
| 4 | 무기/스킬/타겟팅 | 현재 tick, 효과 스탯, 탐색·공격 요청. 새 투사체 등록 |
| 5 | 투사체·범위 업데이트 | 이전/현재 좌표 및 swept bounds, TTL; 이동 |
| 6 | 충돌 후보와 이벤트 큐 | 공격-적, 적-플레이어, 플레이어-아이템; 정해진 정렬 키 |
| 7 | 피해/상태 효과 | DamageEvent를 순서대로 해석, HP clamp, 죽은 대상 무시, 중복 제거 |
| 8 | 사망/드롭/픽업 | 사망 마크, 드롭 1회, 기존 아이템만 픽업 적용(새 드롭은 다음 tick부터) |
| 9 | 성장·종료 | 기획 기준 XP/보상/선택지 생성, 종료 여부 우선 판단 |
| 10 | cleanup | 사망/만료 개체 풀 반환, 이벤트 발행; 선택 대기/종료 상태 전이 | 
#8 픽업은 #6에서 만든 후보 중 여전히 활성 상태만 소비. #9에서 사망/패배가 승리나 레벨업보다 우선(기획 초안과 동일, 승인 전 임시); 종료 상태에서는 추가 선택을 열지 않는다. 개체 삭제는 루프 중 직접 배열 splice 금지. 스킬 발동 등 새로운 명령은 tick 시작/시스템 경계에서 적용한다. 시스템 순서 수정 시 통합 테스트 갱신.

## 엔티티별 런타임 모델
- 공통: ID(kind, defId), position(prev/current), radius, active. World가 ID 관리. 풀 슬롯에 다른 엔티티가 들어가도 ID/참조가 남지 않게 reset.
- Player: HP/maxHP, baseStats, modifiers, move speed, hurtUntilTick, XP/level(승인 시), ownedWeapon levels, skills, status effects. 이동 벡터 norm ≤1. 입력이 0이면 정지; 2축 대각선도 같은 최대 속도.
- Enemy: baseStats from enemyDef, HP, speed, contactDamage, AI strategy key, status; 플레이어 방향 벡터의 길이 0이면 분모 0 방지. 초기 적끼리 단단한 물리 충돌 없음; 뭉침 방지는 성능 확인 뒤 제한 이웃 분리/오프셋. 벽/경로 탐색 필요 시 별도 ADR.
- Weapon: 소유자/defId/level, nextFireTick, targeting key, attack pattern key, modifiers. 공격을 생성하는 시스템은 HP를 직접 바꾸지 않고 Hit/Damage 요청만 생성. 기획 확정 후 단일근접/투사체/범위 등 필요한 패턴만 구현.
- Projectile: ownerId, unique attackId, prevPos, pos, velocity, radius, expiresAtTick, remainingPierce, remainingHits/피해 스냅샷, hitIds(관통 공격 대상 중복 방지). TTL 만료는 공격 단계에서 검사. 사망/재활용 시 hitIds 초기화.
- Skill: passive modifier(고정 적용), active/triggered effect(기획 요구 시 registry), cooldown/stack/target scope를 명시. 임의 JS eval/데이터에 코드 삽입 금지. 조건부 효과는 event type별 제한된 handler, 체인 최대 깊이/처리량 제한. MVP는 기획에 필요한 효과만.
- Pickup: defId, position/radius, amount. 하나의 ID가 한 번만 수집되며 만료/기능은 기획 기준.

## 충돌 및 타겟팅
- Broad phase: uniform grid cell size 64 world px(초기). 적 원의 AABB가 걸치는 모든 정수 셀(floor 좌표, 음수 대응)에 ID 삽입. 플레이어 접촉/범위/투사체 swept AABB로 후보 검색; 여러 셀에 걸친 경우 dedupe. 실제 후보 수를 기록.
- Narrow phase: circle-circle d² <= (r1+r2)². 타겟팅은 거리 제곱 및 최대 거리, 동률 시 ID 작은 적. 동적 짧은 거리 탐색은 grid, 맵 전체 최단 거리 필요 시 링 확장(확장 영역 최단 거리 하한으로 종료) 또는 측정된 O(N) scan. 0/빈 후보 안전.
- 빠른 투사체는 이전~현재 상대 위치(seg = projectileDelta - enemyDelta)를 이용한 swept circle/segment vs expanded circle; grid에는 적의 prev~current swept AABB도 등록하고 투사체 swept AABB 질의, 충돌 parameter t ∈ [0,1] 가장 이른 순서, 동률 ID로 결정. 이미 맞은 대상 제외; pierce=0이면 첫 유효 충돌에서 소멸, pierce=N이면 추가 N개까지. 적은 한 공격에 한 번(지속 범위는 target별 hit interval 명시).
- 접촉 피해: 적-플레이어 원 겹침, player hurtUntilTick 하나로 동시 접촉 피해 폭주 방지. Claude가 제안한 동시 충돌 최대 피해 1회(동률 ID 순)를 임시 기준으로 보존하고 기획 승인; 피해 적용 직전 활성/무적 재확인. 플레이어 이동이 빠른 경우 swept 접촉도 추가.
- 충돌 층: projectile/area→enemy; enemy→player; player→pickup; projectile→player / enemy→enemy는 기본 제외. 필요한 적 투사체 등은 기획 확정 후 추가.
- 이벤트 큐: tick, phase, sourceId, attackId, targetId, collisionTime. 피해는 정해진 순서대로 적용; HP=0 최초 전이만 사망/드롭. 투사체가 이미 소멸했으면 뒤 후보 무시. 타겟 사망 시 관통 소모 정책은 실제 피해가 유효할 때만 1회.
- 적 전부-적 전부, 무기 전부-적 전부 루프를 기본 구현하지 않는다. grid rebuild O(N×평균 셀 점유), 후보 검사 O(C). 군집 최악의 경우 후보 폭증은 계측; 성능 한계는 별도 문서.

## 성장/스폰
스폰 스케줄은 stage 데이터의 tick 구간/가중치/interval/cap을 기반으로 seed PRNG로 선택. 생성 위치는 카메라 바깥의 정해진 spawn 영역과 월드 경계 조건을 만족하도록 제한된 횟수 재시도; 실패 시 해당 spawn skip 및 counter. cap 초과는 누적 버스트 금지. 카메라 이탈만으로 활성 적을 제거하지 않는다. Claude balance.ts의 1600wu 바깥 적 재배치 가안은 보상·충돌 ID를 보존하고 생성 안전거리/플레이 감각을 QA하며 G0 승인 시 적용; 보스는 제외.
XP가 임계값을 넘으면 초과분 유지; 한 번에 여러 레벨이라도 한 선택창씩 큐잉(선택 필요 없는 기획이면 즉시 적용). 후보는 유효한 미획득/최대레벨 미만 ID에서 중복 없이 선택; 후보 부족 시 가능한 후보 모두, 0개면 기획 초안의 HP +10(최대 HP까지) 자동 적용 후 재개; fallback 값은 데이터화. 선택 상태에서는 tick/스폰/쿨다운/피해 정지. 스탯 계산 순서 (base + flat) × (1 + 합산 비율) → bounds; 기획 초안의 공격력·속도 보너스는 기본값 기준 합산. MaxHP 증가 시 현재 HP도 같은 양만큼 증가 후 clamp, 피해는 최종 정수 반올림. 반올림/상한은 명세로 테스트. 선택의 동일 tick 다중 클릭 방지.

## 기획 초안(00-design-brief)과의 구체 연결
| 기획 요구(임시 값) | 기술 처리 |
|---|---|
| 자동 공격 3종 | projectile: nearest target, 사거리·속도·TTL 단위; orbit: 소유자 중심 각속도·반경, 매 tick 원 위치 계산, 적별 nextHitTick으로 0.5초 재피격 제한; pulse: 3초 주기 범위 query, activationId별 1회 |
| 성장 3종, 최대 3레벨 | 무기/패시브 ID와 레벨을 공통 UpgradeOption으로 생성; 신규/강화 구별, 현재 옵션 1~3개; 사용자 선택 한 번만 허용 |
| XP | 다음 레벨 기준 6+3×(현재Lv−1) 임시 공식; 28wu 안의 아이템 중심 거리로 1회 획득; 초과 XP 유지 |
| 0~300초 5구간, 300~360초 최종 구간 | stage phase는 [startTick,endTick), tick=정확한 경계; spawn interval과 maxAlive를 데이터화; 250 일반 적 cap, 보스 별도 슬롯. 스폰 실패 누적 금지. |
| 보스 | Boss AI FSM: chase → telegraph → dash → chase. 예고 시작 시 플레이어 방향 고정, 예고 동안 약 0.8초; 거리/속도/간격 데이터화, world boundary 제한, 끝 tick에서 chase. 접촉 피해 재사용, 표시용 TelegraphStarted/Ended 이벤트·snapshot 포함, 소리/색에만 의존하지 않는 표시. 보스는 tick 18000(300초)에서 한 번 spawn. |
| 승패 | 플레이어 HP 0 → lost, 보스 처치 → won, tick 21600(360초)에서 보스 생존 시 lost; 같은 tick 보스/플레이어 사망이면 lost. 360초 마지막 tick의 보스 처치는 won으로 해석(기획 확인). RunEnded 한 번. |
| 결과 및 재도전 | run summary(승패·시간·killCount·level), 재시작은 world/seed/controllers/pools/listeners 깨끗이 초기화. 첫 시작, 승·패·재시작 E2E. |

적/무기 수치표 중복 기록을 피하기 위해 기획 문서를 참조한다. 구현 시 승인된 수치를 기존 typed TS 카탈로그에 반영하고 테이블과 비교 검증. 스폰 방향/월드 크기/카메라, 보스 돌진 속도/거리, 무기 재공격 타이밍 및 회전 속도 같이 기획 미기재 값은 Claude의 balance.ts 임시값(1280×720, 돌진 620wu/s·420wu, orbit 3.2rad/s, 2/2/3개 등)을 검토하여 합의한다.
