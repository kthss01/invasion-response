# 뱀서류 팬게임 레퍼런스 조사 (2026-12-18)

> 범위: 게임의 재미, 시스템·기술·콘텐츠 운영, AI 개발 및 배포 사례를 조사한다. 타 작품과 동일한 게임을 만드는 것이 목적이 아니다. 자체 세계관·캐릭터·스킬·맵·그래픽·음향을 사용한다. 실제 개발은 Claude Code 담당이며 이 문서는 조사 결과다.

## 0. 결론과 근거 등급

- **실제 구현 최우선 기술 레퍼런스**: pedrobarretto/pokemon-survivors. 브라우저에서 엔진 없이 TypeScript/Canvas 2D로 동작하며 데이터와 시뮬레이션, UI/렌더를 구분하고 공간 해시·시드 난수·테스트를 사용한다.
- **게임 디자인 참고**: SC Survivors의 전략적 사전 준비/출격, Azeroth Survivors의 직업별 역할과 보스, Burst의 도전 기반 개방과 능동 필살기, Pokémon 계열의 장기 수집·성장. 각각의 추상 원리를 참고하되 결합 방식은 독자적으로 설계한다.
- **우선순위**: 작은 싱글플레이 웹 실험 → 프레임타임 측정 → 데이터 추가 → 정적 배포. 서버, 랭킹, 멀티플레이는 후속 검토.

표시 규칙: **[코드]** 실제 공개 파일 열람, **[1차]** 제작자가 공개한 페이지/README/변경 이력, **[2차]** 커뮤니티·제3자 소개, **[추정]** 외부 관찰로부터의 가설, **[미확인]** 원본 근거를 찾지 못함, **[제안]** 우리 프로젝트에서 검토할 설계. 원본/이식판/재구현은 별도 프로젝트이다. 소스 열람은 정적 분석이며 실행·성능 실측은 하지 않았다. 각 사실은 조사 당일 읽을 수 있었던 자료에 한한다. 날짜와 제공 콘텐츠는 버전별로 달라질 수 있다.

## 1. 비교 요약

| 작품 / 식별자 | 주요 재미 (분석) | 엔진·언어 | 소스 | 배포·업데이트 | AI |
|---|---|---|---|---|---|
| SC Survivors / scsurvivors.lol | 병력 선택·출격과 생존의 결합 | [미확인] 웹 게임임만 확인 | 원본 공개 저장소 미발견 | [1차] 웹 주소, 업데이트 방식 미확인 | 미확인 |
| Azeroth Survivors / Aethus | 직업 기반 빌드·지역별 웨이브·보스 | [1차] WebGPU 필요, 언어/엔진 미확인 | 원작 소스 미발견 | 웹 및 Windows 다운로드, Discord | 미확인 |
| Azeroth Survivors RE / OutThisLife | 3D 생존 전투의 별도 재구현 | [코드] Rust, Bevy, wgpu, WASM | 공개 / 자체 엔진 MIT 또는 Apache-2.0 | 로컬 소스 빌드 | 미확인 |
| PokéSurvivor Burst / ClessioTV | 능동 필살기, 패시브, 공격 조합, 도전 개방 | [1차] 현 버전 Godot 4.7, 언어 미확인 | 원본 미발견; 과거 Android wrapper 별도 | itch.io, 다중 OS 다운로드, devlog | Codex 크레딧, 사용 범위 불명 |
| Pokémon Survivors / pedrobarretto | 성장, 진화 분기, 랜덤 빌드, 수집·재도전 | [코드] TypeScript + Vite + Canvas 2D, 전용 엔진 없음 | 공개, 원본 소스 MIT; 에셋 별도 | 웹/PWA, Cloudflare Worker; 온라인 API 별도 | CLAUDE.md 및 공동작성 커밋 |
| PokéSurvivor / JPTER78 | 간단 조작, 많은 플레이어 캐릭터, 군중 유형, 수집 | [1차] HTML5, 순수 JS/Canvas (파생 엔진 소개 포함) | 제작진은 공개 링크를 명시했으나 현재 원본 접근 실패 | 웹 사이트, 과거 오프라인 HTML, co-op 옵션 | 제작진 공개: 코딩·음악·일부 UI 아이콘 보조 |
| Pokémon Survivors port / JayElDragon | 오프라인/터치·패드 접근성 | [코드] Godot 4.x/GDScript | 공개, 코드 MIT; 에셋 별도 | GitHub Releases APK 및 PC 이식 | 미확인 |

## 2. SC Survivors (스타크래프트 팬게임)

- [1차] [게임 사이트](https://scsurvivors.lol/)는 비공식 팬 프로젝트라고 명시한다. 텍스트 조회에서 엔진·제작자·버전은 드러나지 않았다.
- [2차] [MINIGAME 소개](https://minigame.kr/games/sc-survivors)는 2026-11-07 등록, 11-05 커뮤니티 소개를 기재한다. 제한 시간 생존 전투 전 기지에서 자원을 사용해 병력을 고르는 흐름, 키보드/마우스 싱글플레이가 소개된다. 출시일 자체는 확인되지 않았다. [12월 플레이 영상](https://www.youtube.com/watch?v=QuCAj1LQ0K4)도 공개 사례로 확인했다(영상 설명과 목록 확인, 플레이 실측 없음).
- [2차] [인벤 소개](https://www.inven.co.kr/board/webzine/2097/2751100)는 D2 Survivors 제작자 관련이라고 주장한다. 제작자의 직접 확인은 없으므로 동일 개발자·엔진·AI 사용의 증거가 아니다.
- [미확인] 공개 원본 코드, 엔진·언어, 유닛/웨이브 정의 포맷, AI 제작, 충돌 최적화, 구체 빌드/호스팅/패치 체계. GitHub 이름 검색에서도 식별되는 원본을 찾지 못했다. 웹 페이지에 JS가 들어있다고 해서 특정 엔진이나 오픈소스 여부를 단정하지 말 것.
- [분석] 런 이전 전략 선택이 전투 내 성장과 다른 의사결정 층을 만든다. 익숙한 전략 게임 문법을 단순 이동 생존에 결합하면 전투 외 준비의 기대감이 생긴다.
- [제안] 기존 종족/병력/건물/자원 명칭·UI·아트를 복제하지 않고, 자체 전투원과 임무 전 장비 슬롯/지원 선택이라는 넓은 원리만 후보로 삼는다. 초기에는 준비 화면 없이 전투 재미부터 검증해도 된다.

## 3. Azeroth Survivors (워크래프트 팬게임)

### A. 원작 (Aethus)
- [1차] [원작 페이지](https://wow.aethus.pl/)는 WebGPU 지원 브라우저, Windows 빌드, Discord를 안내한다.
- [2차] [원작/재구현 구분 가이드](https://opengame.app/blog/azeroth-survivors-original-webgpu-guide), [2026-10-23 구역 가이드](https://cozygameguides.com/azeroth-survivors/)에 따르면 직업·지역 선택, 자동 발동 능력, 레벨업, 웨이브와 보스 전투가 중심이다. 해당 가이드의 직업 수·지역 수는 버전 고정치로 보지 않는다. 2026년 10월 공개 알파라는 소개가 있으나 정확한 최초 출시일 미확인.
- [미확인] WebGPU는 그래픽 API이지 게임 언어/엔진명이 아니다. 원작에 Rust·Bevy가 쓰였다고 결론 내릴 수 없다. 콘텐츠 파일 및 군중 처리 방법, AI 도구와 개발 비율, 원작 소스의 공개 라이선스 미확인. 원작과 비슷한 이름의 다운로드 미러 및 WoW 애드온을 혼동하지 않는다.
- [분석] 직업의 고유 능력이 플레이 방식의 차이를 만드는 것, 지역마다 적 조합과 보스가 달라 난도와 전투 맥락을 바꾸는 것이 재미.
- [제안] 클래스별 독자적인 장점/상쇄 약점, 거리 유지형·포위형·돌진형 등 전투 역할, 화면에 예고되는 보스 공격이라는 원리만 참고.

### B. 별도 재구현 (OutThisLife)
- [1차/코드] [azeroth-survivors-re](https://github.com/OutThisLife/azeroth-survivors-re)는 Aethus 원작이 아니라고 스스로 명시한다. benilla/wenilla 기반으로 Rust/Bevy/WASM을 사용한다. Cargo workspace에서 여러 crate를 관리하고, 게임 실행 모듈·스폰·이동·스킬·데이터·HUD 등을 나눈다. 상세는 [technical-analysis.md](technical-analysis.md).
- [코드] ECS와 인접 공간 셀 기반 적 분리, 시간 기반 생존 적 목표 수, 주기적 스폰; 모든 3D 적에 동일한 중량 물리/경로 탐색을 부여해야 한다는 근거는 없다.
- [1차] README는 원래 WoW 클라이언트 데이터가 별도로 필요하며 프로젝트 엔진 코드의 라이선스와 Blizzard 데이터의 권리가 다름을 명시한다. 우리 프로젝트에서는 해당 데이터 획득/추출/배포 과정을 사용하지 않는다.
- [1차] 스크립트와 Makefile이 로컬 빌드/WebAssembly 산출물을 준비하며, 설치 부담이 정적 2D 웹 게임보다 크다. 원작 패치 이력으로 간주하지 않는다. AI 사용 미확인.
- [제안] ECS 개념(상태 분리, 시스템 별 업데이트)과 근접 이웃 처리만 참고. 우리의 작은 웹 MVP에 3D 클라이언트·Rust/WASM을 직접 도입할 이유는 아직 없다.

## 4. Pokémon Survivor Burst (ClessioTV)

- [1차] [개발자 포럼 글](https://www.pokecommunity.com/threads/pok%C3%A9mon-survivor-burst-multi-languages-11-4-0.543514/)의 게시 시작일은 2026-08-23이다(검색 색인 확인, 직접 본문 접근은 제한됨). [itch.io 현 페이지](https://clessio.itch.io/poksurvivor-burst)는 2026-12-07 개설, [11.4.1](https://clessio.itch.io/poksurvivor-burst/devlog/1855735/1141)은 12-12 공개. [새 페이지 공지](https://clessio.itch.io/poksurvivor-burst/devlog/1840441/update)가 있으므로 12-07을 최초 출시일로 해석하면 안 된다.
- [1차] 도전과제에 따른 캐릭터 해금, 서로 조합하는 공격/패시브, 전투 중 성장, 강한 필살기, 리더보드가 핵심. 11.4.1 업데이트에서는 모드 난이도·팀 구성·투사체 표시 문제 등 지속 보완이 확인된다.
- [1차] 현 itch.io 크레딧에 Godot 4.7과 프로그래밍 부문의 Codex가 표기된다. 같은 페이지에는 생성 AI를 사용하지 않았다는 콘텐츠 표시도 존재한다. Codex가 어느 제품·버전인지, 무엇을 생성했는지, 코드량/아트 사용 여부는 단정하지 않는다.
- [미확인] Godot 기반 원본 소스 저장소, 실제 스크립트 언어(GDScript 또는 C# 등), 데이터 파일과 노드 구조, 몬스터 최적화 기법, 온라인 서버 구현 및 비용.
- [코드/1차] [이전 Android wrapper](https://github.com/TryTheSauceBoss/pokemon-survivorburst-android)는 v5.37.8 호환판에서 mkxp-z/SDL을 사용하는 Android 래퍼만 공개한다. 게임 본체가 제외되어 현 Godot 판의 내부 구조 근거로 볼 수 없다.
- [1차] itch.io에서 Windows/macOS/Linux/Android 패키지를 외부 다운로드로 제공하고 Discord 피드백을 devlog에 반영한다.
- [분석] 능동 필살기와 자동공격의 역할 분리, 동일 캐릭터의 다른 빌드, 도전 해금이 반복 플레이 동기를 형성한다. 다중 모드가 콘텐츠 소비를 분산시키지만 작은 팀의 QA 부담도 커진다.
- [제안] 자동 전투의 접근성과 선택적인 능동 버튼 하나를 검토. 해금 과제는 이후 추가하고, 초기에는 단일 모드로 충분한 재미를 입증한다.

## 5. Pokémon Survivors (동명 프로젝트 구분)

### A. pedrobarretto/pokemon-survivors — 기술 기준
- [1차] [공개 저장소](https://github.com/pedrobarretto/pokemon-survivors), [플레이 페이지](https://www.pokemonsurvivors.com/). 자동전투·경험치·성장 선택·보스·중간 진화·캐릭터 해금 등. 제작자 README를 기준으로 버전별로 콘텐츠가 자주 달라진다.
- [코드] package.json은 Vite·TS·Vitest를 확인하며 README는 Canvas 2D 기반, 별도 게임 엔진이 없음을 명시한다. 시뮬레이션과 렌더러/DOM이 분리되고 캐릭터·적·무기 규칙과 데이터를 관리한다. 공간 해시, 타격 후보 축소, 재사용 배열, 스폰 한도, 레벨업/전투 규칙 테스트가 직접 확인된다(별도 기술 문서).
- [코드] CLAUDE.md는 AI 작업용 규칙 문서로 보이며, [공동작성자 표시된 2026-12-05 커밋](https://github.com/pedrobarretto/pokemon-survivors/commit/3f4643a90fac5fc25a0f55cc4df0272bd7f4dbf6)은 Claude 공동작성 표기를 실제로 기록한다. 이는 AI 보조 협업의 직접 근거이되 Claude가 전체 게임을 작성했다는 증거는 아니다.
- [1차/코드] Vite 빌드, 테스트, 변경 이력, Cloudflare 정적 사이트 Worker와 별도 API·릴레이 구성을 README/package.json이 설명한다. 단독 로컬 저장과 옵션 계정/온라인 기능을 분리한다.
- [1차] 원본 코드 MIT와 외부 캐릭터·스프라이트 등 별도 권리. 에셋은 CC BY-NC 4.0으로 표기된 부분과 원 IP 권리가 뒤섞여 있다. 코드가 MIT여도 게임 콘텐츠의 사용 허가가 아니다.
- [분석] 전투 성장과 영구 수집의 이중 루프, 재사용 가능한 타격 형태와 빌드의 조합이 핵심. 우리 규모에 맞춰 시스템만 단순화한다.

### B. JPTER78 / PokéSurvivor
- [1차] [itch.io 소개](https://jpter78.itch.io/pokesurvivor)의 출시일 표기는 11/10/2026(지역별 표기 모호), 자동 공격과 이동, 9개 지역 콘텐츠, 성격이 다른 군중, 수집/일일 과제·협동을 소개한다.
- [1차] 개발자가 코드와 자체 음악·일부 UI 아이콘에 AI 보조를 사용했다고 직접 공개했으며 포켓몬 스프라이트는 AI 생성물이 아니라고 밝힌다.
- [1차] [Survivors Engine 상품 소개](https://jpter78.itch.io/survivors-engine)는 본 게임의 기반을 다듬은 JS/Canvas 엔진이라 설명한다. 데이터 편집, 공통 무기 유형, 정적 파일·별도 협동 서버 구조를 소개하나 상품의 소스 본문은 보지 않았다. 이 상품의 코드는 유료/별도 라이선스이므로 가져오지 않는다.
- [미확인] [제작자가 기재한 소스 링크](https://github.com/JPTER78/pokesurvivor)는 GitHub 조회 404 및 웹 접근 실패. [커뮤니티 글](https://jpter78.itch.io/pokesurvivor/community)에도 소스와 zip 제거 관련 질문이 있다. 제거 원인이나 현재 라이선스는 미확인; 미러나 복제본으로 원본을 대체하지 않는다.
- [1차] 웹 플레이 및 itch 설명상 오프라인 HTML(솔로)과 온라인 협동/랭킹 분리. 다운로드 현재 가용성은 확인되지 않았다.
- [제안] 가벼운 브라우저 엔진과 역할형 적 패턴, 오프라인 기본 구조만 참고.

### C. JayElDragon / poke-survivor — 별도 포트
- [코드] [공개 저장소](https://github.com/JayElDragon/poke-survivor) 프로젝트 Godot/GDScript, data/scripts/scenes/assets/tests 분리. 메인 스크립트에 여러 시스템이 집약되어 있다. 터치/패드, 오프라인, 해상도와 효과 부하 대응.
- [코드] 일반 적 수 제한과 낮은 FPS 시 이펙트 부하를 감소시키는 코드 확인(상세 기술 문서). 원본 웹판의 성능 기법이라는 뜻은 아니다.
- [1차] APK 등 GitHub Releases, Android export preset, 원본 코드 라이선스 MIT/외부 스프라이트 별도. AI 사용 미확인.
- [분석] 포터블 빌드와 접근성은 장점이지만 너무 긴 단일 메인 스크립트는 AI 협업과 유지보수에서 분리 필요성이 커진다.

### D. 기타 동명 참고
[CheswickDEV/Pokemon-Survivors README](https://github.com/CheswickDEV/Pokemon-Survivors/blob/main/README.md)는 트레이너와 동료 팀의 브라우저 모험 게임을 별도로 소개하며 원본 코드 GPL-3.0-only, 제3자 미디어 별도 권리라고 명시한다. 직접 소스 접근은 제한되어 기술 분석 근거로 채택하지 않았다. 제목만 보고 위 A/B/C와 동일한 게임으로 분류하지 않는다.

## 6. 추가 레퍼런스

| 작품 | 확인된 정보·참고할 포인트 | 한계 |
|---|---|---|
| [Vampire Survivors (poncle)](https://store.steampowered.com/app/1794680/Vampire_Survivors/) | 2021 공개, 단순 조작과 시간 생존, 런 보상으로 영구 성장. 초기 플레이 경험을 작게 검증할 기준 | 내부 코드/성능 수치 미확인 |
| [Brotato](https://store.steampowered.com/app/1942280/Brotato/Brotato) | 짧은 구간별 웨이브와 전투 사이 상점, 다양한 직업/빌드. 중간 휴식과 계획의 템포 | 공개 소스 분석 안 함 |
| [HoloCure](https://store.steampowered.com/app/2420510/HoloCure__Save_the_Fans/) | 2023 Steam 출시, 비공식 팬 게임. 캐릭터 차별화와 빌드 실험 | 팬게임 IP 사용을 허가받았다고 일반화하지 말 것 |
| [D2 Survivors](https://d2rsurvivors.com/patch-notes/) | 2026-11-13 기존 독립판에서 D2R 모드로 재구축했다는 패치 기록; 원작 설치와 런처 업데이트에 의존 | [구판 릴리스](https://github.com/zombodotcom/d2survivors-releases)는 바이너리만 공개. 유사 이름의 PixiJS 웹 미러와 구분. 우리 배포에는 부적합 |
| [TU Berlin HordeSurvivalGame](https://github.com/ProMedi24-1/HordeSurvivalGame) | 2024 연구용 Godot 프로젝트, 고정 난도/동적 난도 비교 사례 | README 수준 참고, 라이선스·실제 구현 상세 추가 확인 필요 |

## 7. 우리 게임이 취할 설계 원리 / 피할 것

- 간단한 입력, 자동 공격, 명확한 적 예고, 위험을 감수해 보상을 얻는 이동 결정, 전략적인 성장 분기라는 장르 원리.
- 콘텐츠 수와 게임 재미는 동일하지 않다. 첫 캐릭터 및 몇 개 스킬 조합을 먼저 검증하고, 시스템으로 조합 가능한 확장성을 만든다.
- 참고 대상의 아트·고유 이름·설정·스토리·특정 레벨·캐릭터 스킬셋·수치표·화면 구성·소스·음악은 이 저장소로 가져오지 않는다. 원작을 똑같이 재현하는 요구가 생겨도 추상 설계로 되돌린다.
- 무료 비상업 팬게임 표시나 오픈소스 코드 라이선스가 원 IP 사용 권리를 보장하지 않는다. 자체 제작, 사용권 확인된 외부 리소스만 사용하고 출처/라이선스/AI 여부를 기록한다.
- 원본 엔진과 AI 개발 정보가 확인되지 않은 게임은 추측을 사실로 쓰지 않는다. 커뮤니티 주장과 1차 증거를 구분한다.

다음 읽을 문서: [공개 코드 기술 분석](technical-analysis.md), [Claude Code 개발 인계 권고사항](claude-handoff.md).
