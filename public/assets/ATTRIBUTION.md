# 그래픽·에셋 출처 기록

- 최종 갱신: 2026-12-18 KST (Claude Code, 외계인 침공 테마 P1)
- 이 파일은 배포 사이트(`/survivors-lab/assets/ATTRIBUTION.md`)에도 함께 공개된다.

## 현재 사용 중인 그래픽

| 대상 | 제작 | 형식 | 라이선스·권리 | 위치 |
| --- | --- | --- | --- | --- |
| 요원, 군집체, 도약체, 갑각체, 침공 지휘체, 에너지 시료, 방어 드론, 펄스 탄, 바닥 타일 | 이 프로젝트에서 직접 작성한 코드(Canvas 2D 벡터 도형) | 실행 시 오프스크린 캔버스에 한 번 구워 쓰는 스프라이트. 이미지 파일 없음 | 프로젝트 자체 제작물. 외부 에셋·원작 게임 자료·팬아트·생성형 이미지 미사용 | `src/presentation/shapes.ts`(그림), `src/presentation/sprites.ts`(굽기·폴백), `src/content/visuals.ts`(셀·프레임 데이터) |
| 글꼴 | 사용자 시스템 글꼴(Pretendard/Apple SD Gothic Neo/Malgun Gothic/system-ui) | CSS `font-family` 지정만 함. 글꼴 파일 미포함 | 배포물에 포함하지 않음 | `src/style.css` |
| 사운드 | 없음 | — | — | — |

외부 에셋 파일(이미지·타일셋·사운드)은 **아직 하나도 포함하지 않았다.**

## 외부 에셋을 추가할 때 지킬 것

후보와 권리 검토는 [에셋 조사](../../docs/research/alien-invasion-2d-assets.md)와 [에셋 후보 검증](../../docs/research/asset-vetting-claude.md)에 있다. 채택은 사용자 승인 후에만 한다(다운로드·구매 포함).

추가하는 파일마다 아래 표에 한 줄씩 남긴다.

| 파일 (`public/assets/` 기준) | 제작자 | 원 배포 페이지 | 확인일 | 라이선스 (원문 링크) | 표기 의무 | 수정 내용 | SHA-256 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| (없음) | | | | | | | |

- 로딩 URL은 `import.meta.env.BASE_URL` 기준 상대 경로로 만든다(루트 절대 경로 금지 — GitHub Pages 하위 경로에서 깨짐).
- 로딩 실패 시 `sprites.ts`의 폴백(같은 실루엣을 직접 그리는 도형 경로)으로 게임이 계속 진행돼야 한다.
- CC BY 계열은 화면 크레딧과 이 파일 양쪽에 표기한다. XCOM 상표·캐릭터·UI·추출 모델·팬아트는 채택하지 않는다.
