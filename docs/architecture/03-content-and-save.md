# 03. 콘텐츠 데이터, 밸런스, 저장
상태: 포맷 제안; 기획 초안에 맞춘 포맷; 실제 수치/영속 보상은 G0에서 승인.

## 콘텐츠 관리
규칙과 밸런스 값을 분리한다. v0.1은 기존 typed TS balance.ts/content.ts 유지(값과 표시 문자열 분리), 런타임 스키마를 갖춘 검증기/fixtures로 보완. 콘텐츠 규모가 늘면 아래의 JSON 카탈로그형 계약으로 이전하거나 TS 테이블 유지 여부 재검토. JSON은 static import로 번들에 포함; public/assets는 이미지/오디오/폰트만. 모든 데이터에 고유 ID, 설명용 표시명/설명, assetKey(필요 시), contentVersion을 둔다. ID는 영문 소문자 snake_case, 출시 후 의미 변경/재사용 금지. 수치는 wu(1 논리 px), wu/s, 초(기존 balance.ts) 또는 ms(확장 스키마), HP, XP, 확률 0~1 등 단위를 이름 또는 타입 주석에 명시한다. 단위 변화는 어댑터에서 변환, 기존 초 단위 데이터의 일괄 개명은 필요 없음.
| 카탈로그 | 필수 필드 예시 | 참조 |
|---|---|---|
| CharacterDef | id, name, maxHp, speedPxPerSec, radiusPx, startingWeapons[], spriteKey | weaponId |
| EnemyDef | id, maxHp, speedPxPerSec, radiusPx, contactDamage, aiKind, xpDrop, spawnWeight, spriteKey | 등록 AI |
| WeaponDef | id, name, attackKind, targetKind, maxLevel, levels[] | 등록 attack/target strategy |
| WeaponLevel | level, damage, cooldownMs, rangePx, projectileSpeedPxPerSec?, projectileRadiusPx?, ttlMs?, pierce? | attackKind별 필수 |
| SkillDef | id, name, maxLevel, prerequisites[], effectsByLevel[] | 캐릭터/무기/스킬 ID |
| StageDef | id, durationMs(확정 시), bounds, spawnPhases[], objective | enemyId/가중치 |
| SpawnPhase | startMs, endMs, intervalMs, countPerSpawn, maxAlive, enemyWeights | enemyId |
| AssetManifest | assetKey, path, type, attribution/license | 파일 경로 |

확장 시 JSON 예시(개발용 가상 무기, 현재 데이터나 최종 기획 아님):
```json
{
  "id": "test_bolt",
  "name": "검증용 투사체",
  "attackKind": "projectile",
  "targetKind": "nearest",
  "maxLevel": 1,
  "levels": [
    {"level":1,"damage":8,"cooldownMs":500,"rangePx":420,
     "projectileSpeedPxPerSec":400,"projectileRadiusPx":6,"ttlMs":1500,"pierce":0}
  ]
}
```
스킬 효과는 데이터가 handler를 선택하도록 union/schema 정의: stat_modifier(stat, op=add|mul, value), periodic_attack(attackId, intervalMs), on_event(eventKind, effectId, 조건/한도) 등. 이들 중 기획 범위에 있는 것만 등록. 현재 TS 테이블은 typed validator와 테스트로 불일치 예방. 확장 JSON의 경우 같은 스키마(예: Zod + z.infer)를 사용한다. 콘텐츠에서 eval, 임의 파일 경로 실행, 함수 문자열 금지.

## 검증과 편집 절차
- 빌드/테스트 전에 validate: 필수 필드, 중복 ID, enum, 유한 숫자, 단위/범위, 양수 cooldown/interval/radius, maxLevel과 levels 수/연속성, 참조 무결성/순환 prerequisite, spawn phase 범위·가중치 총합 및 cap, asset 존재·경로·라이선스.
- 기획/밸런스 변경은 카탈로그 diff로 명확히 리뷰. 변경이 저장 호환/행동 규칙에 영향을 주면 contentVersion 갱신 및 호환성 테스트.
- 카탈로그는 init 시 인덱싱(ReadonlyMap) 후 읽기 전용. tick 중 JSON parse, id 배열 반복 검색 금지. 런에서 스냅샷 고정; 새 버전은 새 런부터.
- 에셋은 프로젝트 자체 제작/허가된 라이선스만, 출처 및 라이선스 기록. 원작 작품의 캐릭터, 텍스트, 그래픽, 레벨, UI, 음악을 복제하지 않는다.

## 저장 설계
서버 없이 브라우저 origin의 LocalStorage를 사용한다. 사이트는 공개 정적 저장소이므로 비밀키/API key/개인정보/계정정보 저장 금지. 경로가 다르더라도 동일 origin은 저장소 공유하므로 키 prefix 'survivors-lab:save' 사용. v0.1 저장 미구현(Claude 및 기획 기준); 음량·화면 품질 저장은 사용자 승인 후 후속 선택. 기획이 저장을 후속 단계로 제안하므로 영구 강화·해금·최고점 등 진행 기록은 v0.1에 구현하지 않는다. 진행 중 런 저장/이어하기는 MVP 제외(런 snapshot/난수 상태/콘텐츠 버전까지 필요한 별도 기능).
```ts
type SaveV1 = {
  schemaVersion: 1;
  updatedAt: string; // ISO; adapter가 생성, 게임 규칙 시간 아님
  contentVersion: string;
  settings: { masterVolume: number; muted: boolean; quality: 'auto'|'low'|'high' };
  // progress는 후속 schemaVersion에서 정의
};
interface SavePort {
  load(): LoadResult; // success/missing/invalid/unavailable/futureVersion
  save(value: SaveV1): SaveResult; // success 또는 오류
}
```
- JSON parse/schema validate → schemaVersion에 맞춰 순차적 순수 migration → 현재 schema 검사 → 반환. 새 버전(현재보다 큰 schemaVersion)은 덮어쓰지 않고 읽기 전용 경고. 없는 ID는 무조건 삭제 대신 기획에 맞춘 매핑/격리 처리.
- 저장은 설정을 확정한 때만(v0.1); 이후 영속 보상이 도입되면 런 종료 후 확정, runId 중복 방지. 저장 전 새 레코드 validate 및 serialize. quota/보안/차단 try/catch, 실패해도 플레이 가능하고 명시적으로 알린다. 이전 저장값은 가능하면 유지; 잘못된 기록은 원본 보호 후 사용자 초기화/복구 선택.
- 데이터 크기 목표 64KiB 이하, 매 tick/매 프레임 I/O 금지. 멀티탭 동시 쓰기 지원 대상 아님: storage event 감지 시 충돌 안내 및 새 값 재로딩/재확인, 무음 덮어쓰기 금지. IDB는 큰 저장/리플레이 기능이 실제로 필요할 때 ADR을 통해 이동.
- 초기 단위 테스트: 미존재, 정상 roundtrip, corruption/invalid, 미래 버전 보존, migration, quota/security exception, key namespace, 후속 기록 도입 시 종료 event 중복. LocalStorage를 port로 mock; E2E 새로고침 유지 및 초기화 확인.
