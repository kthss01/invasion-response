# 공개 소스 기반 기술 분석

조사일: 2026-12-18. 정적 소스 열람. 실제 실행/프레임 측정, 전체 코드 감사를 하지 않았다. 링크는 각 프로젝트 main의 열람 경로(향후 변동 가능)이며 식별용 blob SHA 앞 8자를 표로 남겼다. 원작이 아닌 경우 명시한다. 구현 코드·에셋을 복사하지 않는다.

## 1. Pokémon Survivors (pedrobarretto) — 직접 확인한 브라우저 구조

[README](https://github.com/pedrobarretto/pokemon-survivors)와 아래 파일의 내용을 GitHub에서 직접 조회했다.

| 실제 확인 파일 | 관찰 | blob SHA(앞 8자) |
|---|---|---|
| [package.json](https://github.com/pedrobarretto/pokemon-survivors/blob/main/package.json) | TypeScript, Vite, Vitest, Playwright; build/typecheck/test/determinism/soak/roster/credits 명령 | aba88eef |
| [src/main.ts](https://github.com/pedrobarretto/pokemon-survivors/blob/main/src/main.ts) | 브라우저 셸, requestAnimationFrame, 고정 timestep 누적기, 런 상태/입력과 표시 제어(5028행 이후) | 77b273f0 |
| [src/game/game.ts](https://github.com/pedrobarretto/pokemon-survivors/blob/main/src/game/game.ts) | state 생성 및 step/stepTeam에서 스폰/이동/충돌/공격/픽업 계열 순서를 조율(1096행 이후) | c604078e |
| [src/engine/spatial.ts](https://github.com/pedrobarretto/pokemon-survivors/blob/main/src/engine/spatial.ts) | uniform spatial hash, 재사용 버킷, 경계 및 좌표 캐시, 후보 쿼리 | d2b3b260 |
| [src/game/separation.ts](https://github.com/pedrobarretto/pokemon-survivors/blob/main/src/game/separation.ts) | 적끼리 분리; 평탄 그리드와 재사용 typed arrays, 겹침쌍 처리 | b319a186 |
| [src/game/enemies.ts](https://github.com/pedrobarretto/pokemon-survivors/blob/main/src/game/enemies.ts) | 적 상태·생성·이동·사망 및 공간 인덱스 재구성 | 39a88772 |
| [src/game/attacks.ts](https://github.com/pedrobarretto/pokemon-survivors/blob/main/src/game/attacks.ts) | 공격 범위 근처 버킷 조회 및 정밀 겹침 판단 | 184b86d3 |
| [src/game/spawner.ts](https://github.com/pedrobarretto/pokemon-survivors/blob/main/src/game/spawner.ts) | 시간/난이도/압력과 스폰 예산; 오래된 화면 밖 적 교체 | 4c5314b6 |
| [src/game/horde.ts](https://github.com/pedrobarretto/pokemon-survivors/blob/main/src/game/horde.ts) | 무한 모드에서 상한 초과 압력을 적 수가 아닌 개별 적의 가중치로 변환 | 8a2e9ab7 |
| [src/data/starters.ts](https://github.com/pedrobarretto/pokemon-survivors/blob/main/src/data/starters.ts) | 캐릭터와 진화 단계의 타입·정의 | 88144692 |
| [src/data/waves.ts](https://github.com/pedrobarretto/pokemon-survivors/blob/main/src/data/waves.ts) | 웨이브 단계·시각 이벤트 타입과 테이블 | 8f46eca7 |
| [src/data/bosses.ts](https://github.com/pedrobarretto/pokemon-survivors/blob/main/src/data/bosses.ts) | 패턴·조건·위상 설정을 타입으로 관리 | 7746a41e |
| [src/game/moves.ts](https://github.com/pedrobarretto/pokemon-survivors/blob/main/src/game/moves.ts) | 공격 스탯·분기/모디파이어·등록 테이블 | 87cd36eb |
| [src/render/sprites.ts](https://github.com/pedrobarretto/pokemon-survivors/blob/main/src/render/sprites.ts) | 스프라이트 로딩, 캐시 및 셰이딩 | 09a54c6d |
| [vite.config.ts](https://github.com/pedrobarretto/pokemon-survivors/blob/main/vite.config.ts) | Vite 빌드, 시뮬레이션 빌드 식별자 처리 | e57dc5d0 |
| [CLAUDE.md](https://github.com/pedrobarretto/pokemon-survivors/blob/main/CLAUDE.md) | AI 작업자용 규약, 테스트·핫루프·결정론·UI 분리 설명 | branch 링크 |

### 구성 관계 (개념도; 원본 코드를 옮긴 것이 아님)

    입력/브라우저 프레임 → 상태 전이/고정 간격 시뮬레이션 → 순서가 있는 각 게임 시스템
                                                 ↑
                               콘텐츠 정의 및 시드 난수
                                                 ↓
                             이벤트 → HUD/화면/사운드/저장 (표현층)

README의 추가 디렉터리 구분: engine(수학·입력 등), data(순수 규칙/데이터), game(시뮬레이션), render(표현), ui(DOM), determinism, i18n, net/coop, server, relay, worker. 서버·릴레이는 정적 웹 자체가 아니라 별도 서비스. 이 전체 디렉터리 구조를 그대로 모방할 필요는 없다.

### 데이터 관리와 테스트
- 캐릭터/적/웨이브를 타입이 지정된 정의로 관리하고 공통 공격 타입·발동 함수·업그레이드 차이를 조합한다. 상황별 새로운 스킬이 동일한 시뮬레이션을 재활용할 수 있다.
- README에 외부 종 목록 생성 스크립트, 스프라이트 준비, 크레딧 생성, 충돌체 측정 스크립트가 설명되어 있다. 우리 프로젝트는 외부 IP 데이터나 스프라이트를 다운로드하지 않고 자체 데이터 검증기와 제작 에셋으로 대체한다.
- 보스 특수 패턴은 정의된 형태와 조건을 조합한다. 데이터 타입/공통 효과와 별도 예외 훅의 경계를 갖는 방식이 콘텐츠 추가에 유용하다.
- README/CLAUDE.md에서 시드 난수, 고정 60Hz 스텝, 플랫폼 차이 난수/수학 방지, 리플레이·스냅샷 해시 및 브라우저 간 검증을 제시한다. 실제 프레임 루프와 해시 기반 빌드 구분도 코드로 확인. 우리 싱글 MVP는 시드·순서·순수 규칙 테스트부터, 완전한 크로스엔진 비트 결정론·리플레이 네트워크 검증은 필요에 따라.
- 제작자는 서비스에 Cloudflare Worker 정적 빌드, Hono/Postgres/인증 API, 별도 릴레이를 사용한다고 설명한다. 게임 실행의 핵심과 계정·온라인 인프라를 분리한 사례이지 GitHub Pages에서 서버 구동이 가능하다는 근거가 아니다.

### 군중 처리에서 직접 확인된 것
1. **공간 해시**. 매 스텝 적 인덱스를 셀에 등록하고 공격 주위의 셀만 후보로 조회한다. 게임 코드에서 32 단위 셀로 초기화한다. 셀 내부 경계와 좌표·반경을 별도 캐시하고, 경계 밖 버킷이면 좁은 충돌 계산을 건너뛴다. 쿼리 배열을 재사용하고 오래 지나치며 쌓인 셀은 정리한다. 일반적인 전수 검사 N×M보다 후보가 줄지만 적이 한 셀에 몰리면 여전히 최악에 가까워질 수 있다.
2. **군중 분리**. 적끼리의 근접 충돌은 전용 평탄 그리드와 재사용 배열을 쓰며, 한 겹침쌍을 중복 처리하지 않는 방향으로 최적화했다. 각 적을 완전 물리 시뮬레이션할 필요가 없음을 보여준다.
3. **스폰 예산/상한**. 스폰 발생률을 누적 예산으로 바꾸어 시간에 따른 생성량을 조절하며, 상한 도달 시 일정 조건에서 오래된 화면 밖 적을 교체한다. 무한 모드에서는 한 적이 대표하는 압력을 높여 수만 무한히 늘리지 않는다.
4. **프레임/스텝 분리**. requestAnimationFrame은 화면 리듬에 맞추고 고정 간격 업데이트를 누적기로 돌린다. 렌더 품질 governor와 장시간 프레임 캡이 존재한다. 레벨업 등 단계 전환은 시뮬레이션을 멈춘다.
5. **이미지 메모리**. README에서 다음 스테이지 에셋을 준비하고 이전 것은 해제, 디코딩 동시성 제한과 아틀라스를 설명한다. sprites.ts의 실제 로더와 캐시 구조 확인. 정확한 성능 개선율은 측정하지 않았다.
6. **확인 한계**. GPU 인스턴싱·WebGPU·객체 풀을 이 게임의 핵심으로 단정하면 안 된다. 확인된 것은 CPU 공간 분할·할당 절감·Canvas 렌더링·가시성/수량 제한과 품질 대응이다. 성능 목표를 달성했다는 독립 검증은 없음.

## 2. Azeroth Survivors RE (OutThisLife) — 원작이 아님

| 실제 확인 파일 | 관찰 | blob SHA(앞 8자) |
|---|---|---|
| [Cargo.toml](https://github.com/OutThisLife/azeroth-survivors-re/blob/main/Cargo.toml) | Rust workspace, Bevy 0.18.1/wgpu 27, 빌드 프로필 | 75c826db |
| [survivors/mod.rs](https://github.com/OutThisLife/azeroth-survivors-re/blob/main/crates/benilla-app/src/survivors/mod.rs) | plugin, phase와 resource, 입력/게임 스케줄 순서 | fc9acfdf |
| [survivors/data.rs](https://github.com/OutThisLife/azeroth-survivors-re/blob/main/crates/benilla-app/src/survivors/data.rs) | 타입이 있는 클래스/스킬/적/맵·시간 스케일 설정 | 6ecf5321 |
| [survivors/enemies.rs](https://github.com/OutThisLife/azeroth-survivors-re/blob/main/crates/benilla-app/src/survivors/enemies.rs) | 스폰, 분리, 추적, 접촉, 사망·보상 | 32725bc2 |
| [survivors/abilities.rs](https://github.com/OutThisLife/azeroth-survivors-re/blob/main/crates/benilla-app/src/survivors/abilities.rs) | 쿨다운 발동, 장판, 지연 타격, 실제 피해 적용 | dfbe80f4 |
| [survivors/units.rs](https://github.com/OutThisLife/azeroth-survivors-re/blob/main/crates/benilla-app/src/survivors/units.rs) | 일반 유닛/오브젝트 생성과 시각효과 연계 | 3d5c1ee0 |

- 모드가 Bevy plugin으로 등록되며 화면/입력/시뮬레이션을 여러 system으로 나눈다. Entity/Component, Resource, Message를 사용해서 실행 상태·플레이어·피해/보상 이벤트를 정의한다. 전체 엔진이 모두 새로 작성된 게임 로직이라는 뜻은 아니다.
- data.rs에는 정적 Rust 타입/테이블로 캐릭터/스킬/패시브/맵과 웨이브 규칙이 있으며, 동작이 분류된 효과/스탯을 여러 콘텐츠가 공유한다.
- enemies.rs 206~295행: 시간 간격과 생존 수 목표 기준으로 소규모 묶음의 적을 스폰. 실제 위치를 x/z 셀에 넣고 자기 셀 및 인접 셀의 적만 밀어낸다. data.rs 1331행에는 생존 일반 적 수 목표가 진행도에 따라 증가하며 220에서 제한되는 정의가 있다. 일반 스폰 목표의 수치이지 모든 이벤트 적 합계의 절대 최대나 성능 실측이 아니다.
- 현재 분리 루프는 HashMap과 Vec를 재생성하는 부분을 볼 수 있다. 이 사례는 ECS라서 자동으로 최적이라는 증거가 아니다. 밀집도 및 할당 측정이 필요하다. 공격 시스템 전부가 공간 해시를 사용한다고 확인하지 않았다.
- README의 빌드 절차는 원 게임 데이터를 별도로 요구하고 WASM 빌드를 준비한다. 우리는 3D 원작 자산 로딩/해석 기능을 도입하지 않으며 모델링·데이터 독립 원칙만 참고한다.

## 3. JayElDragon 포트 (Godot) — 원본 JS와 구분

- [project.godot](https://github.com/JayElDragon/poke-survivor/blob/main/project.godot) blob 71c33c9c: 프로젝트 버전 7.1, Godot 4.7 feature, mobile renderer/텍스처 압축 및 2D 배칭 설정.
- [scripts/main.gd](https://github.com/JayElDragon/poke-survivor/blob/main/scripts/main.gd) blob a1c1cac1: 조회 시 약 13,702줄. 여러 이동/스킬/저장/특성 스크립트를 preload하고, 큰 중앙 GDScript가 전투와 모드를 조정한다. README의 scripts/scenes/data/assets/tests 디렉터리와 일치.
- main.gd 60행의 일반 적 한도 설정 64, 1317~1332행 부하가 큰 이펙트 품질을 FPS에 따라 낮추거나 회복하며 FX 자식 노드도 한도 초과 시 정리. 다른 모드/소환에서는 한도 예외가 있어 총 최대 개체수 보장은 아님.
- 노드 구성/2D 배칭과 효과 레벨 조절의 조합은 모바일에서 참고할 만하나 체감 성능 비교를 하지 않았다. 화면에 효과를 줄여도 피해·타이밍·적 반응은 변하지 않도록 자체 게임에서 보장할 것.
- 별도 Android/PC 배포; 원본 온라인 서버의 구현은 이 포트로 판단할 수 없다.

## 4. 구현이 확인되지 않은 원작

SC Survivors, Azeroth Survivors(Aethus), 현 Pokémon Survivor Burst의 소스·성능 내부는 확인 불가. Burst의 과거 mkxp-z/SDL Android 래퍼는 본체 미포함이라 Godot판 분석 자료에서 제외. JPTER78 원본 공개 링크가 404이며 상품 엔진 소개는 공개 설명뿐이다. 이름, 엔진, AI 크레딧, 영상만으로 해당 제작자가 어떤 공간 인덱스/객체 풀/ECS를 실제 썼다고 간주하지 않는다.

## 5. 군중 기술 비교와 독자적인 적용

| 기술 | 근거 | 자체 구현 시 추천 |
|---|---|---|
| 고정 tick + 렌더 분리 | Pedro 코드 및 가이드 | 처음부터 (예: 60Hz), 느린 프레임의 최대 catch-up과 탭 복귀 테스트 |
| 공간 인덱스 + 거리 검사 | Pedro, Azeroth RE 실제 코드 | 적 이동/투사체 충돌에서 후보 수를 측정; 경계·순서·죽은 적 제외 테스트 |
| 스폰 예산/현재 수 상한 | 세 공개 프로젝트 확인 | 스폰 발생 유량 + 동시 활성 적 수 상한 + 보스 예약 슬롯, 경험치 손실 검증 |
| 근접 적과 보상 결합 | Pedro horde의 가중치 발상 | 후반 이후 압력은 수 외에 HP·속도·패턴·보상 조절; 손맛이 나빠지면 보류 |
| 효율적 스프라이트/FX | Pedro 및 Godot 포트 | 가시성 검사/아틀라스·파티클 cap; 연출 품질만 내려도 로직은 동일 |
| 오브젝트 풀/SoA | 일반 설계 대안; 원작 사용 여부 대부분 미확인 | GC가 병목이면 투사체·파티클부터 재사용, 필요 시 typed array. 우선 복잡한 ECS 프레임워크 도입 보류 |
| WebGL/인스턴싱 | 선택 가능 기술, 팬 원작 근거 아님 | Canvas 2D가 성능 목표 미달일 때 PixiJS/WebGL 실험으로 비교하거나 구조만 먼저 준비 |

### CPU/GPU 최적화 순서 (제안)
1. 시뮬레이션, 드로우 호출, 화면 파티클 수 구분 계측 → 재현 가능한 고정 seed 스트레스 시나리오.
2. 전수 타격/분리 연산부터 제거 → 스폰·FX 수량 제한 → 드로우/텍스처 비용 감소.
3. 이후 GC/메모리 문제면 풀·버퍼 재사용 적용. 투사체 충돌 누락/중복, 풀 초기화 누락 회귀 테스트.
4. 반복 실험으로 병목이 렌더링이라면 WebGL 기반으로 옮길 가치를 검증. GPU가 향상되어도 CPU 병목이나 같은 셀 내 밀집 문제는 별개.

> 성능 수치와 설계 목표는 어디까지나 자체 검증 기준이며 레퍼런스의 사용자 PC FPS를 의미하지 않는다.
