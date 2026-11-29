# 진행 상태

## 2026-11-29

- Phase 0 분석을 마치고 별도 Worktree와 로컬 Mock 검증 승인을 받았다.
- `C:\workspaces\objetune-innertube`의 `variant/innertube`는 공식 `main`의 기준 커밋 `abaef4c4ea7b10cc0008223b7671563d56714e00`에서 생성했다. 공식 Worktree의 브랜치, HEAD, Git 작업 상태가 작업 전과 일치했다.
- Phase 1의 승인 범위에 해당하는 로컬 검증을 마쳤다. `src-tauri/innertube`의 Rust 파서와 합성 테스트는 기존 Tauri나 Axum 실행 없이 동작한다. 테스트 8개, Clippy와 포맷 검사가 통과했다. 신규 Worktree의 Graphify 그래프를 재생성했다.
- 이 시점에는 실제 요청과 네트워크 동작 검증이 남아 있었다.
- 로컬 변경은 검토 가능한 상태로 남겼다. 계획에 따라 커밋은 최종 검증 단계에서 한다.

### 실제 요청 검증

- 사용자가 요청한 범위에서 Rust `SearchClient`와 `search_probe` 예제로 공개 WEB_REMIX 검색을 검증했다. HTTP 200 JSON은 받았지만 한·영·일 표본의 Songs에서 대상 곡이 나오지 않았다.
- `창모 METEOR`의 Videos 응답에 포함된 2개 항목은 제공자 유형이 팟캐스트 에피소드였다. Rust 파서에서 제외하고 실제 응답으로 재검증했다.
- Phase 1의 전송 검증은 성공했다. 목표 곡 검색과 실제 페이지네이션의 검증 기준은 미충족이다. Phase 2의 검색 교체는 유효한 곡 목록을 반환하는 요청 조건을 검증한 뒤 진행한다.
- 로컬 테스트 11개, Clippy, 포맷 검사가 통과했다. 실제 요청과 오프라인 테스트의 상세 내역은 [VALIDATION.md](VALIDATION.md)에 기록했다.

### Limusic 익명 검색 방식 적용

- Tauri 앱과 분리된 Rust 검색 모듈에 `WEB_REMIX`의 Limusic 기본 검색 설정(`hl=en`, `gl=US`)과 공개 익명 방문자 초기화를 적용했다. 검색 요청이 발급한 식별자도 이후 요청에 재사용할 수 있다. 방문자 정보는 새 검색 클라이언트의 메모리에만 유지된다.
- 같은 연결에서 KR과 US 검색 카탈로그를 비교했다. `Daft Punk Get Lucky`의 Songs는 두 경우 모두 0건이었다. 적용 후 Rust에서도 `창모 METEOR`의 통합·Songs·Videos, `Daft Punk Get Lucky`의 Songs는 모두 트랙 0개였다.
- 오프라인 테스트 13개, Clippy, 포맷 검사를 통과했다. 검색 품질과 실제 페이지네이션이 확인될 때까지 React·Tauri의 검색 교체는 미완료다.

### 같은 Windows 환경의 비로그인 검색 비교

- Limusic 안정판 v1.4.1과 master의 공개 요청 설정을 대조했다. 익명 방문자 발급은 성공했으나, 같은 Windows 연결에서 두 목표 검색어의 WEB_REMIX Songs는 모두 0개였다.
- 일반 YouTube WEB 검색은 같은 연결에서 로그인과 API 키 없이 한·영·일 검색 결과를 반환했다. 공식 업로드가 혼합 결과에 들어오며 영어 표본의 다음 페이지도 검증했다.
- WEB 검색은 공식 음원 카탈로그의 완전한 대체로 검증되지 않았다. 창모 표본은 레이블 공식 뮤직비디오를 찾았고 배급사 오디오 ID는 첫 페이지와 좁힌 검색어에서 확인하지 못했다. Rust와 UI에는 연동하지 않았다.

### 음원 우선 검색 화면 연동

- `variant/innertube`의 YouTube 검색을 React → Tauri IPC → Rust WEB으로 연결했다. 기본 정렬은 공식 오디오와 배급사 제공 트랙을 앞에 두는 **음원 우선**이다. 기존의 일반 결과는 **관련도순**에서 볼 수 있다.
- **더 보기**는 다음 페이지를 요청하고 영상 ID를 기준으로 중복을 정리한다. 뒤 페이지에서 확인한 공식 음원도 먼저 표시한다. 검색어·정렬·플랫폼 전환 시 이전 응답은 무시한다.
- 앱 이름·식별자·개발 포트·SQLite 경로를 분리했다. 신규 앱의 시작과 빌드 스크립트에서 Axum sidecar 의존성을 제거했다. 기존 YouTube IFrame과 SoundCloud Widget 재생 경로를 유지했다.
- React 테스트 34개, Rust 오프라인 테스트 15개, 외부 요청 테스트 1개, 프런트엔드 빌드와 Windows 디버그 바이너리 빌드가 통과했다. 공식 Worktree의 상태는 작업 전과 일치했다. Windows 실행·설치와 실제 IFrame 재생은 미검증이다.

### 첫 NSIS 패키지

- Windows x64 릴리스 패키지 빌드를 확인했다. 음원 우선 검색과 더 보기가 들어간 설치 파일은 `src-tauri/target/release/bundle/nsis/`에 생성된다.
