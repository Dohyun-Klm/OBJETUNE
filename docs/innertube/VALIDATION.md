# 검증 결과

## 2026-11-29 · Phase 1 로컬 Mock

Windows에서 Cargo와 Rust 1.100.0을 사용했다. 앱이나 Axum을 시작하지 않고, 새 Worktree 루트에서 다음을 실행했다.

```powershell
cargo test --manifest-path src-tauri/innertube/Cargo.toml --offline
cargo clippy --manifest-path src-tauri/innertube/Cargo.toml --offline --all-targets -- -D warnings
cargo fmt --manifest-path src-tauri/innertube/Cargo.toml --check
graphify update .
```

- 테스트 8개 통과. 통합·Songs·Videos 응답의 합성 형태, 재생 가능한 상단 카드, 한국어·일본어 제목, 아티스트와 썸네일, 영상 ID 검증, 재생시간, 페이지 내 중복 제거를 검사했다.
- 두 형태의 다음 페이지 응답, 페이지가 끝난 상태, 빈 검색 결과와 인식할 수 없는 응답의 구분을 검사했다. 통합 결과에 섹션별 토큰만 있는 경우 전체 페이지 토큰으로 취급하지 않는다. 검색 결과가 한 섹션뿐인 응답에서 발생하던 오류를 재현해 수정했다. Songs·Videos는 단일 결과 섹션의 토큰을 계속 사용할 수 있다. 페이지 간 중복 제거와 반복 토큰 차단은 세션 관리에서 검증한다.
- Clippy 경고 검사와 포맷 검사가 통과했다. 신규 Worktree의 Graphify AST 그래프를 갱신했다.
- 공식 Worktree의 브랜치와 HEAD, `git status --porcelain=v1 --untracked-files=all` 출력이 작업 전과 일치했다.

합성 데이터 검증은 응답 파서의 계약을 확인한다. 실제 서비스 요청·응답 구조, HTTP 타임아웃·재시도·요청 빈도·캐시, React·Tauri 통합, Windows 설치와 플레이어 실재생, 공식 검색 대비 품질은 미검증이다.

## 2026-11-29 · Phase 1 실제 검색

Windows에서 `src-tauri/innertube`의 Rust 클라이언트로 `WEB_REMIX` 고정 버전 `1.20260213.01.00`을 사용했다. locale은 `ko/KR`이다. 개인 Google API 키, 계정 쿠키, Axum, OCI 없이 공개 검색 응답을 받았다. 요청 본문 검증, 연결 5초 제한, 전체 12초 제한, 비정상 HTTP 상태와 `Retry-After` 전달을 구현했다.

| 검색어 | 모드 | Rust 파싱 결과 |
|---|---|---|
| 창모 METEOR | 통합 | 재생 가능한 트랙 0개 |
| 창모 METEOR | Songs | 트랙 0개. 별도 응답 분석에서 제공자의 검색 결과 없음 메시지를 확인했다. |
| 창모 METEOR | Videos | 팟캐스트 에피소드 2개를 음악으로 집계하던 오류를 수정했다. 수정 후 트랙 0개. |
| 창모 메테오 | Songs | 트랙 0개 |
| Daft Punk Get Lucky | Songs / Videos | 두 모드 모두 트랙 0개. Songs는 제공자의 검색 결과 없음 메시지를 확인했다. |
| 宇多田ヒカル First Love | Songs | 트랙 0개 |

`Daft Punk Get Lucky` Songs 필터의 두 대안도 HTTP 200과 함께 같은 빈 결과를 반환했다. 공개 홈페이지에서 현재 클라이언트 버전은 확인되지 않았다. 이번 표본에는 다음 페이지 토큰이 없어 실제 페이지 요청은 검증하지 못했다.

```powershell
cargo run --manifest-path src-tauri/innertube/Cargo.toml --offline --example search_probe -- songs 'Daft Punk Get Lucky'
cargo test --manifest-path src-tauri/innertube/Cargo.toml --offline --all-targets
cargo clippy --manifest-path src-tauri/innertube/Cargo.toml --offline --all-targets -- -D warnings
cargo fmt --manifest-path src-tauri/innertube/Cargo.toml --check
```

오프라인 테스트 11개, Clippy, 포맷 검사가 통과했다. 공식 Worktree의 `main`, HEAD, Git 작업 상태가 작업 전과 일치했다. React IPC, 캐시와 빈도 제한 및 재시도, Windows 앱 실행, 공식 검색을 대체할 검색 품질은 미검증이다.

## 2026-11-29 · Limusic 익명 초기화 적용 후

- Limusic의 [기본 검색 설정](https://github.com/SimoHypers/limusic/blob/843dda1cf2b760f3fcd1ef5f1ff362f5338362cc/crates/innertube/src/models/context.rs#L7)과 [익명 방문자 발급 경로](https://github.com/SimoHypers/limusic/blob/843dda1cf2b760f3fcd1ef5f1ff362f5338362cc/crates/innertube/src/transport.rs#L650)를 참고해 독립 구현했다. `sw.js_data`를 클라이언트별 1회 초기화한다. 응답에 식별자가 없으면 익명으로 검색하고, 검색 응답의 `visitorData`가 있으면 이후 요청의 본문과 헤더에 재사용한다. HTTP 오류와 `Retry-After`는 호출자에게 전달한다.
- 실제 bootstrap 요청은 HTTP 200이었으나 Limusic의 응답 위치에서 유효한 식별자를 찾지 못했다. 같은 Windows 연결에서 요청의 검색 카탈로그만 KR과 US로 바꾼 결과, `Daft Punk Get Lucky` Songs는 둘 다 HTTP 200과 검색 결과 없음 메시지를 반환했다.
- 수정된 Rust 예제로 `창모 METEOR`의 통합·Songs·Videos와 `Daft Punk Get Lucky` Songs를 각각 재검증했다. 네 요청 모두 트랙 0개, 다음 페이지 토큰 없음이었다. Limusic 실행 파일과 동일한 조건의 앱 대 앱 비교는 수행하지 않았다.
- `cargo test --offline --all-targets` 13개, `cargo clippy --offline --all-targets -- -D warnings`, `cargo fmt --check`가 통과했다. 신규 Worktree 그래프를 갱신했으며 공식 `main`의 HEAD와 Git 작업 상태는 작업 전과 일치했다.

## 2026-11-29 · Limusic 요청 재현 및 일반 YouTube WEB 비교

같은 Windows 연결에서 Limusic v1.4.1과 최신 고정 커밋의 WEB_REMIX 클라이언트 버전, 지역, 필터를 대조했다. Limusic의 브라우저 프로필 헤더와 요청 본문을 익명으로 재현했으며, YouTube의 공개 초기화 응답에서 방문자 식별자를 받았다. `Daft Punk Get Lucky`와 `창모 METEOR`의 Songs는 각각 HTTP 200 및 검색 결과 없음이었다. Limusic 실행 파일에서 현재 계정·저장 상태의 검색을 재현한 검증은 아니다.

| 일반 YouTube WEB 검색어 | 첫 페이지 | 확인 결과 |
|---|---:|---|
| Daft Punk Get Lucky | 19 | Daft Punk 공식 Audio `5NV6Rdv1a3I` 1위. 다음 페이지에서 중복 없는 영상 ID 20개 추가. |
| 창모 METEOR | 19 | Ambition Musik 공식 MV `lOrU0MH0bMk` 3위. Genie Music 제공 오디오 `_50jtkDnObw`는 첫 페이지와 Boyhood·공식 음원·Topic을 추가한 검색에서 확인되지 않았다. |
| 宇多田ヒカル First Love | 18 | Hikaru Utada 공식 채널 영상 `o1sUaVJUeB0` 2위. |

WEB 검색은 개인 API 키·로그인·OCI 없이 응답했다. 영상 목록과 Continuation은 확인했다. 실제 IFrame 재생과 Rust·React 연동은 검증하지 않았다. 공식 버전의 Git 작업 상태는 동일했다.

## 2026-11-29 · 음원 우선 검색과 페이지 연동

| 검사 | 결과 |
|---|---|
| Rust 오프라인 | 테스트 15개, Clippy, 포맷 검사 통과. 공식 아티스트·배급사 오디오를 앞에 두고 제목에만 Official Audio를 적은 미확인 업로드는 유지 순위로 분류한다. |
| React | TypeScript 검사와 React 테스트 34개 통과. 더 보기에서 받은 음원을 기존 영상보다 앞에 올리고 중복은 한 건으로 유지한다. 기존 플레이리스트 Mock 타입이 빌드를 막아 기존 `Playlist` 타입에 맞췄다. |
| 빌드 | 프런트엔드 프로덕션 빌드와 Tauri 검사·Windows 디버그 실행 파일 빌드 통과. 번들에 `search_youtube` IPC 호출을 확인했다. |
| 실제 검색 | `Daft Punk Get Lucky` 첫 페이지 18개 중 공식 오디오 `5NV6Rdv1a3I` 1위. 다음 페이지에서 새 영상 18개. `창모 METEOR` 첫 페이지 17개 중 공식 MV 2위. 배급 오디오 `_50jtkDnObw`는 응답에 없었다. |

Windows 실행 파일을 빌드했으며 설치와 실제 IFrame 재생은 하지 않았다. Tauri 빌드는 기존 SQLite 미사용 구조체 경고 2개를 출력했다. 공식 버전의 HEAD 및 미커밋 작업 상태는 작업 전과 동일했다.

## 2026-11-29 · NSIS 릴리스 패키지

Tauri CLI에서 `cargo tauri build --ci --bundles nsis -- --offline`을 실행했다. 프런트엔드 프로덕션 빌드와 x64 NSIS 패키지 생성이 통과했다. 패키지 이름은 `OBJETUNE InnerTube_0.1.0_x64-setup.exe`이며, 공식 앱과 구분되는 이름과 식별자 `com.objetune.innertube`를 사용한다. 별도 개발 포트는 프런트엔드 실행 스크립트에 설정했다.

## 2026-11-29 · 통합 검색, LP 플레이어와 대기열

| 검사 | 결과 |
|---|---|
| React | TypeScript 검사와 36개 테스트가 통과했다. 앨범 전체 추가, 대기열 순서 변경과 삭제, 모드 전환 시 플레이어 DOM 및 볼륨 유지, 대기열 기준 다음 곡을 Mock으로 검증했다. |
| Rust | 오프라인 테스트 17개와 InnerTube 모듈 Clippy가 통과했다. |
| 공개 검색 | `창모`에서 앨범 3개와 아티스트 3개를 받았다. 《Boyhood》의 12곡을 첫 곡 `wish`부터 공급자 순서로 조회했다. `Daft Punk Get Lucky`에서 공식 오디오 1위와 다음 페이지 새 결과 20개를 확인했다. `창모 METEOR`의 배급사 오디오는 표본 응답에 없었다. |
| Windows | React 프로덕션 빌드와 Tauri 릴리스 실행 파일 빌드가 통과했다. 기존 SQLite 구조체 경고 2개가 남아 있다. |

설치 앱의 실제 YouTube·SoundCloud 재생, 모드 전환 중 오디오, 검색 카드의 화면 표시를 다시 확인하지 않았다. 공식 Worktree의 HEAD와 작업 상태는 작업 전과 일치했다.

## 2026-11-29 · 라이브러리 큐와 LP 커버 배치

- TypeScript와 React 테스트 36개, 프런트엔드 프로덕션 빌드가 통과했다.
- 헤드리스 Edge에서 Tauri IPC와 YouTube IFrame을 Mock으로 실행했다. 가로 1226px와 518px에서 큐 버튼이 가려지지 않고, 곡 정보가 두 줄로 나오며, LP가 커버 가로 폭의 약 62%와 겹치는 것을 확인했다. 모드를 바꿔도 동일한 숨김 iframe이 유지됐다.
- 설치 앱과 실제 YouTube 영상 재생은 이번 변경에서 실행하지 않았다.

## 2026-11-29 · 검색 결과 순서, 큐 동작과 LP 확대

- TypeScript 검사, React 테스트 35개, 프로덕션 빌드가 통과했다. 앨범 재생 및 큐 추가, 검색 표시 순서, 고해상도 커버 실패 시 기본 이미지 사용을 검사했다.
- 헤드리스 Edge에서 실제 마우스 입력으로 첫 곡을 세 번째 곡 위치에 놓았다. 세 곡 순서가 바뀌고 플레이어 Mock이 호출되지 않았다.
- 헤드리스 Edge에서 하단 재생바의 왼쪽 정렬과 개별 곡 재생 시 큐 초기화를 확인했다. LP 및 커버 영역 너비는 1720px 화면에서 912px, 560px 화면에서 432px였다. LP 라벨 이미지가 없고 곡 제목과 아티스트가 원호에 표시됐다.
- Windows 설치 앱과 실제 외부 재생은 실행하지 않았다.

## 2026-11-30 · SoundCloud 등록, 큐와 LP

- TypeScript, React 테스트 36개, Rust 오프라인 테스트 18개, Clippy와 Windows NSIS 빌드를 통과했다.
- 헤드리스 Edge에서 SoundCloud 공식 위젯을 사용해 `어땠을까` 한 곡 및 `RM - mono.` 7곡의 등록, 곡별 아티스트, 수록 순서와 등록 직후 빈 큐를 확인했다.
- 그 앨범을 빈 큐에 넣어 `tokyo`의 PLAY 이벤트와 재생 시간 증가를 확인했다. LP 모드에서 고정 라벨, 재생 시 톤암 진입, 일시정지 시 거치, 재개 시 복귀를 확인했다.
- 네이티브 IPC와 사용자 데이터는 브라우저 검증에서 분리했다. Windows 설치 앱의 실제 재생과 최신 YouTube 응답은 이번 변경에서 실행하지 않았다.

## 2026-12-01 · LP와 라이브러리 반응형 보정

- TypeScript 검사, React 테스트 36개, 프런트엔드 프로덕션 빌드가 통과했다.

- 로컬 검색·플레이어 모의 데이터를 사용한 Edge 검사에서 400×300의 첫 결과 행, LP 재생·일시정지 버튼과 빈 상태 안내가 보였다. 400×300, 800×600, 1440×900에서 두 모드의 대기열을 열고 재생 위치 슬라이더를 클릭해 위치가 변경되는 것을 확인했다.

- Hallmark 전후 비교에서 링크 2개, 필드 13개, 핸들러 51개, 테스트 훅 5개, 제목 17개, 그림 3개가 모두 유지됐다. 자동 검사에는 기존 디자인 토큰과 대기열 겹침 등 경고가 남아 있다. 설치 앱과 외부 서비스 재생은 이번 화면 검증에서 실행하지 않았다.

- 같은 변경을 Windows x64 NSIS로 빌드해 기존 InnerTube 설치 경로에 재설치했다. 설치된 실행 파일에서 새 프런트엔드 자산과 응답 중인 앱 창을 확인했다. 공식 작업 폴더의 HEAD와 Git 상태는 기존과 일치했다. 실제 스트리밍은 확인하지 않았다.

- 검색 결과 아이콘 변경 후 프런트엔드 빌드와 테스트 36개가 통과했다. 모의 검색 데이터를 사용한 Edge에서 400×300과 1440×900의 버튼 스타일과 아티스트 검색 클릭을 확인했다.

- 400×300과 1440×900에서 새 로고와 원판 배치를 확인했다. 모의 재생에서 판의 회전, 고정 반사광, 일시정지 시 톤암 복귀를 확인했다. 테스트 36개와 Windows NSIS 빌드가 통과했고, Windows 앱 실행 파일에 원본 ICO의 7개 프레임이 포함됐다.

- 테스트 36개와 프런트엔드 빌드가 통과했다. Edge에서 400×300, 400×700, 800×600, 1440×900의 YouTube·SoundCloud 헤더와 모드 전환을 확인했다. LP의 구분선·로고·표시등이 빠지고 반사광이 유지되는 것을 확인했다.

## 2026-12-02 · 로컬 라이브러리와 LP 개선

- React 테스트 36개와 TypeScript 검사가 통과했다. SQLite 통합 테스트는 DB 재열기, 수록 순서, 중복 추가·이관 및 일반 곡 조회를 검증했다.
- Edge의 400×300, 800×600, 1440×900에서 결과 1·3·4개의 카드 크기와 열 수를 확인했다.
- Edge의 400×300, 800×600, 1440×900에서 로고 크기와 좌우 간격, 검색·LP 버튼의 일치, YouTube 및 SoundCloud 한 줄 배치를 확인했다.
- Edge에서 400×300, 800×600, 1440×900의 LP 지름, 바늘 끝 위치와 일시정지 범위, 대기열을 연 상태의 탐색을 검증했다. 최종 React 테스트 36개, TypeScript 검사와 Windows x64 NSIS 빌드가 통과했다.
- Windows 리소스 재생성 후 새 ICO의 일곱 해상도가 모두 실행 파일에 포함되는 것을 확인했다.

## 2026-12-03 · LP 화면과 플레이리스트

- Edge에서 400×300부터 1440×900까지 여섯 창 크기로 LP 재생 중 버튼 좌표, 화면 무스크롤, 대기열 위치와 열린 상태의 재생 위치 이동을 확인했다.
- SQLite 재열기 테스트에서 직접 등록, 기존 URL 등록 추정, 앨범 수록곡 구분을 확인했다. React 테스트 36개가 통과했다.
- SQLite 재열기 후 재정렬 결과를 확인했다. 목록 이름으로 생성, 곡 제거, 다시 열기를 포함한 React 테스트 37개와 TypeScript 검사가 통과했다.
- React 테스트 38개, TypeScript 검사, SQLite 테스트 3개와 Windows NSIS 빌드가 통과했다. Edge의 400px·1440px에서 목록 선택, 마우스 드래그, 곡 및 앨범 추가를 검증했다. 최종 빌드에서도 여섯 창 크기의 LP 배치 고정과 대기열이 열린 상태의 탐색을 확인했다.

- 플레이리스트 삭제는 Edge 920px·1440px 모의 데이터로 이름 확인, 취소, 다음 목록 선택, 마지막 목록 삭제 및 패널 다시 열기를 검증했다. 임시 SQLite 파일을 다시 열어 삭제한 목록과 수록 정보가 사라지고 곡 데이터가 남는 것을 확인했다. React 테스트 39개, Rust 테스트 3개, TypeScript 검사 및 프런트엔드 빌드가 통과했다.

- React 테스트 40개, TypeScript 검사, Rust 테스트 3개가 통과했다. 임시 SQLite에서 대기열 순서 저장, 저장 실패 시 롤백, 이름 변경, 여러 곡 제거 및 순서 복원을 검증했다.
- Edge에서 모의 데이터를 사용해 400×300과 1440×900의 목록 열기, 첫 수록곡 접근, 아티스트 검색, 제거·실행 취소와 LP 대기열 저장을 확인했다. 두 크기에서 LP 지름이 아트 영역의 72%이고 대기열을 열어도 재생 위치 슬라이더가 조작 가능한 것을 확인했다.
- Windows x64 NSIS 빌드와 InnerTube 기존 경로 재설치에 성공했다. 실행 파일은 NSIS 번들 표식을 제외하면 릴리스 빌드와 일치하며, 설치된 앱 창이 정상 응답했다. 실제 외부 서비스 스트리밍은 확인하지 않았다.

- Edge의 400×300, 800×600, 1440×900, 1920×1080에서 LP와 커버 중심 높이 차이가 0px이었다. 1920×1080에서 LP 667px, 커버 676.875px를 측정했다. 커버를 누른 상태에서 포인터를 밖으로 옮겨도 표시가 유지되고, 놓으면 원래 순서로 돌아오는 것을 확인했다. 모의 재생의 시작·끝 바늘 위치는 반지름의 85.2%·41.9%였다. React 테스트 41개, TypeScript 검사, Windows x64 NSIS 빌드가 통과했다.

- Edge의 400×300, 800×600, 1920×1080에서 두 표시 모드와 실제 마우스 눌러 보기, 포인터가 요소 밖에 있을 때 놓으면 원래 순서로 돌아오는 동작, 라이브러리를 오간 뒤 선택 유지 및 재생 조작부를 확인했다. React 테스트 41개, TypeScript 검사와 Windows x64 NSIS 빌드가 통과했다.

- Edge 400×300과 1920×1080에서 토글과 전체화면 버튼, 전체화면에서 조작부 숨김, Esc 복귀와 동일한 재생 인스턴스 유지를 모의 재생으로 확인했다. React 테스트 41개, TypeScript 검사, Rust 테스트 3개와 Windows x64 NSIS 빌드가 통과했다.

- 모의 응답에서 YouTube 앨범 및 공개 플레이리스트의 수록 순서와 다음 페이지 토큰, SoundCloud 저장 목록의 표시, 실패 후 재시도, 뒤로 가기 및 자동 재생 없이 열기를 확인했다. React 테스트 42개, TypeScript 검사, InnerTube 파서 테스트 19개, Tauri Rust 테스트 3개와 프런트엔드 빌드가 통과했다. Edge 400×300 및 1440×900에서 표지 클릭과 검색 결과 복귀를 확인했다. 실제 외부 서비스 응답은 확인하지 않았다.
- 수록곡 보기 변경이 포함된 Windows x64 NSIS 설치 프로그램 빌드가 통과했다.

- Edge 400×300과 1440×900에서 상세 화면의 커버와 곡 목록 배치, 곡별 버튼 세 개를 모의 데이터로 확인했다. React 테스트 43개, TypeScript 검사와 프런트엔드 빌드가 통과했다.

- Edge에서 400×300부터 1920×1080까지 다섯 창 크기로 LP 재생바 위치, 대기열을 연 상태의 탐색, 두 모드의 단축키와 검색창·슬라이더 포커스 예외를 모의 재생으로 확인했다. React 테스트 44개, TypeScript 검사와 프런트엔드 빌드가 통과했다.

- Edge 400×300과 1440×900에서 로고의 초기 화면 복귀, 재생 도중 홈 이동, Space 재개와 SoundCloud의 등록 항목별 × 버튼을 모의 데이터로 확인했다. 임시 SQLite 재열기 후 제거한 등록이 표시되지 않고 내 플레이리스트의 곡이 보존되는 것을 확인했다. React 테스트 46개, TypeScript 검사, Rust 테스트 3개와 프런트엔드 빌드가 통과했다.

- SoundCloud 모의 위젯의 지역 제한, 메시지 없는 오류, 재생 시작 시간 초과, 뒤늦은 재생 시작, 실패 뒤 재시도를 검증했다. 라이브러리와 LP의 오류 표시 및 대기열 다음 곡 재생을 확인했다. React 테스트 47개, TypeScript 검사와 Graphify 갱신이 통과했다. 한국 회선에서 실제 제한 곡의 재생 응답은 검증하지 않았다.

- Windows x64 NSIS 빌드를 통과했다. 기존 API판과 이름 변경 전 설치 항목을 제거하고 OBJETUNE 0.1.0 설치 항목만 남는 것을 확인했다. 새 앱 창의 제목과 응답 상태를 확인했으며, 실행 전에 기존 SQLite 파일의 해시가 설치 전과 일치했다.

- OBJETUNE 0.1.1의 SQLite 테스트 5개, 검색 모듈 테스트 19개, React 테스트 47개 및 TypeScript 검사가 통과했다. 최초 등록, 기존 라이브러리 유지, 삭제 후 재등록 방지와 초기화 오류 롤백을 확인했다. 공개 시연 데이터의 곡 순서와 URL은 원본 목록과 대조했다.
