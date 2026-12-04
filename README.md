# OBJETUNE

OBJETUNE은 YouTube에서 음악을 찾고 SoundCloud의 공개 링크를 등록해 감상하는 Windows 음악 플레이어입니다. **라이브러리**에서 곡을 고르고 대기열이나 플레이리스트를 만든 뒤, 재생을 이어 가며 **LP 모드**로 전환할 수 있습니다. 플레이리스트와 SoundCloud 등록 정보는 PC의 SQLite 데이터베이스에 저장됩니다.

Windows 앱의 검색과 재생에는 개인 YouTube Data API 키나 별도 API 서버가 필요 없습니다. 음원과 동영상은 각 서비스의 공식 플레이어에서 재생됩니다.

**[Windows x64 설치 파일 다운로드](https://github.com/Dohyun-Klm/OBJETUNE/releases/download/v0.1.1/OBJETUNE_0.1.1_x64-setup.exe)** · [v0.1.1 릴리스](https://github.com/Dohyun-Klm/OBJETUNE/releases/tag/v0.1.1)

## 설치와 첫 시연

설치 파일을 실행한 뒤 Windows 시작 메뉴에서 **OBJETUNE**을 엽니다. 새 라이브러리를 처음 만들 때 시연 플레이리스트 2개(수록곡 10개), SoundCloud 등록 트랙 4개와 앨범 2개가 한 번 추가됩니다. 기존 설치의 라이브러리는 그대로 사용합니다.

1. **내 플레이리스트**를 열고 **코드쿤스트** 또는 **BTS**를 선택합니다. 수록곡의 순서와 전체 재생 시간을 확인할 수 있습니다.
2. **목록 재생**을 누른 뒤 오른쪽 위 **LP** 버튼으로 감상 화면을 엽니다. 왼쪽 위의 스위치로 **LP 앞**과 **커버 앞**을 바꿔 봅니다.
3. **라이브러리**로 돌아와 **SoundCloud**로 전환합니다. 이미 등록된 곡과 앨범이 보이며, 앨범 제목이나 커버를 누르면 수록곡이 열립니다.
4. **YouTube**로 전환해 좋아하는 곡을 검색하고 **대기열에 추가**를 눌러 봅니다. 대기열에서 곡 순서를 바꾸거나 현재 순서를 플레이리스트에 저장할 수 있습니다.

### SoundCloud 등록 예시

**SoundCloud**로 전환한 뒤 아래 주소를 입력창에 붙여 넣고 추가 버튼을 누릅니다.

| 등록 유형 | 예시 | 붙여 넣을 주소 |
| --- | --- | --- |
| 개별 트랙 | V – 풍경 | <https://soundcloud.com/bangtan/kimv01> |
| 앨범·플레이리스트 | Daniel Caesar – Praise Break | <https://soundcloud.com/danielcaesar/sets/daniel-caesar-praise-break> |

### YouTube 추천 검색어

**YouTube**로 전환해 **음원 우선**에서 아래 검색어를 입력합니다.

- `code kunst love is blind`
- `George Benson - Nothing's Gonna Change My Love For You`
- `Redbone - Come And Get Your Love`
- `Earth, Wind & Fire - September`
- `Gilbert O'Sullivan - Alone Again (Naturally)`
- `김현철 Vol.1` · 개별 곡은 `김현철 오랜만에` 또는 `김현철 동네`로 검색합니다.

## 화면

### 라이브러리

![OBJETUNE 라이브러리에서 아티스트·앨범·음원 검색 결과와 대기열이 열린 화면](docs/images/library.png)

YouTube 검색 결과를 아티스트, 앨범, 음원·영상 순으로 봅니다. 오른쪽 아래 **대기열**을 누르면 이어 들을 곡을 확인하거나 플레이리스트로 저장할 수 있습니다.

### LP 모드

| LP 앞 | 앨범 커버 앞 |
| --- | --- |
| ![앨범 커버 앞에 LP가 놓인 감상 화면](docs/images/turntable.png) | ![같은 곡에서 앨범 커버가 LP 앞에 놓인 감상 화면](docs/images/turntable-cover-front.png) |
| **LP 앞**을 선택하면 레코드와 톤암을 중심으로 감상할 수 있습니다. | 왼쪽 위 스위치를 **커버 앞**으로 바꾸면 앨범 아트가 앞으로 옵니다. |

화면은 OBJETUNE의 프런트엔드에 시연 데이터와 예시 커버, 모의 재생 상태를 넣어 캡처했습니다.

## 기능과 사용법

### 검색과 라이브러리

- **YouTube 검색**은 기본값인 **음원 우선**과 **관련도순**을 제공합니다. 결과에 아티스트와 앨범이 있으면 음원·영상 위에 표시하고, 다음 페이지가 있으면 **더 보기**로 불러옵니다. 아티스트 카드의 돋보기로 해당 이름을 다시 검색할 수 있습니다.
- **SoundCloud 등록**은 공개 트랙이나 앨범·플레이리스트의 주소를 입력하고 추가 버튼을 누릅니다. 등록 내용은 SoundCloud 라이브러리에 저장되며, 여기서 이름으로 찾거나 `×`로 등록을 제거할 수 있습니다. 재생과 대기열 추가는 등록한 뒤 각 카드에서 조작합니다.
- **수록곡 보기**는 YouTube 앨범·공개 플레이리스트 또는 등록한 SoundCloud 앨범·플레이리스트의 커버나 제목을 눌러 엽니다. 넓은 창에서는 왼쪽에 커버, 오른쪽에 수록곡을 표시합니다. 곡별로 재생, 대기열 추가, 내 플레이리스트 추가를 할 수 있습니다.
- 헤더의 **OBJETUNE 로고**를 누르면 검색 결과와 상세 화면을 닫고 라이브러리의 초기 화면으로 돌아갑니다. 재생 중인 곡은 계속 재생됩니다.

![SoundCloud 모드에서 공개 URL 입력창과 등록된 트랙 4개 및 앨범 2개가 보이는 화면](docs/images/soundcloud.png)

**SoundCloud**로 전환하고 입력창에 공개 URL을 넣어 등록합니다. 같은 입력창에 곡명이나 아티스트를 입력하면 저장된 항목을 찾을 수 있습니다.

### 재생과 대기열

- **재생**을 누르면 현재 대기열을 선택한 곡 또는 앨범 수록곡으로 바꾸고 재생합니다. **대기열에 추가**는 기존 순서 끝에 붙입니다. 빈 대기열에 추가하면 첫 곡부터 바로 재생됩니다.
- 두 모드가 **같은 대기열**을 사용합니다. 곡을 눌러 선택하고, 드래그로 순서를 바꾸거나 각 행의 `×`로 곡을 제거합니다. 이전·다음 버튼은 현재 대기열을 기준으로 이동합니다.
- 두 모드에서 **재생·일시정지**, **재생 위치 이동**, **볼륨 조절**을 할 수 있습니다. 재생 도중 모드를 전환해도 같은 플레이어를 사용합니다.

### LP 감상

- LP 라벨과 광택을 표현한 원판이 약 **33⅓ RPM**으로 회전합니다. 톤암은 재생 위치에 따라 안쪽으로 이동하고 일시정지하면 판 밖으로 복귀합니다.
- 왼쪽 위 스위치로 **LP 앞 / 커버 앞**을 바꿉니다. 뒤쪽에 있는 요소를 누르고 있으면 잠시 앞으로 오고, 놓으면 선택한 배치로 돌아갑니다.
- **LP 전체화면**은 앨범 커버, LP, 곡명과 아티스트에 집중할 수 있는 화면입니다. `Esc`로 일반 모드로 돌아옵니다.

### 내 플레이리스트

- 이름을 입력해 목록을 만들고, 곡·앨범 카드 또는 대기열에서 수록곡을 저장합니다. 앨범을 추가하면 수록 순서를 따르고, 이미 목록에 있는 곡은 건너뜁니다.
- 목록 선택 창은 **이름 검색**과 **최근 사용 목록**을 제공합니다. 상세 화면에는 목록 이름, 곡 수, 재생 시간과 수록곡이 표시됩니다.
- 상세 화면에서 **목록 재생**과 **대기열 끝에 추가**를 선택할 수 있습니다. 목록 이름을 바꾸거나 삭제하고, 수록곡을 드래그로 정렬하거나 곡명·아티스트로 찾을 수 있습니다.
- 여러 곡을 골라 **일괄 제거**하거나 **다른 목록에 복사**할 수 있습니다. 수록곡 제거는 상세 화면에서 실행 취소할 수 있습니다. 저장된 순서, 곡명순, 아티스트순 보기를 제공합니다.
- 앱을 다시 열어도 저장한 플레이리스트와 SoundCloud 등록 항목을 불러옵니다. 현재 대기열의 순서를 보관하려면 플레이리스트로 저장합니다.

![코드쿤스트 플레이리스트에서 두 곡을 선택해 일괄 제거와 복사 버튼이 보이는 화면](docs/images/playlist-edit.png)

**내 플레이리스트**에서 목록을 열고 곡 왼쪽의 체크박스를 선택하면 **선택 곡 제거**와 **다른 목록에 복사**가 나타납니다. 저장된 순서로 볼 때는 곡을 드래그해 재배치할 수 있습니다.

### 키보드 조작

| 키 | 동작 |
| --- | --- |
| `Space` | 재생과 일시정지를 전환 |
| `←` / `→` | 재생 위치를 5초 뒤로 / 앞으로 이동 |
| `↑` / `↓` | 볼륨을 100 기준으로 5씩 높임 / 낮춤 |
| `Alt` + `↑` / `↓` | 대기열 또는 저장된 수록곡 목록에서 포커스한 곡의 순서를 바꿈 |
| `Esc` | LP 전체화면에서 돌아옴 |

재생 단축키는 빈 화면을 클릭해 검색창·버튼·슬라이더에서 포커스를 뗀 상태에서 사용합니다. 수록곡을 키보드로 옮기려면 해당 곡의 행에 포커스를 둡니다.

## 기술 구성

| 구성 | 역할 |
| --- | --- |
| [React · TypeScript · CSS](frontend/) | 라이브러리, LP, 재생 조작부와 플레이리스트 UI |
| [Rust · Tauri 2](src-tauri/) | Windows 앱과 네이티브 명령 연결 |
| [Rust 검색 모듈](src-tauri/innertube/) | YouTube WEB 검색, 음악 카탈로그 조회, 응답 파싱과 페이지네이션 |
| [Player Manager](frontend/src/services/playerManager.ts) | YouTube IFrame과 SoundCloud Widget의 재생 상태, 진행 위치, 볼륨 관리 |
| [SQLite](src-tauri/src/database.rs) | 플레이리스트·수록 순서와 SoundCloud 등록 메타데이터의 로컬 저장 |

YouTube 검색은 React에서 Tauri IPC를 통해 Rust 검색 모듈을 호출합니다. 검색 모듈이 반환한 메타데이터를 앱의 트랙 모델에 연결하고, 실제 재생은 별도의 공식 플레이어가 맡습니다. SoundCloud 등록 정보는 Widget과 공개 메타데이터에서 읽습니다. 저장 경로는 기본적으로 `%APPDATA%\com.objetune.innertube\db.sqlite`입니다.

### 두 화면에서 이어지는 재생

라이브러리와 LP 모드는 하나의 Player Manager와 대기열을 공유합니다. 화면을 바꿔도 현재 곡과 재생 위치가 이어집니다. LP 화면은 재생 위치를 톤암의 이동 범위에 대응시켜, 곡이 진행될수록 바늘이 안으로 이동하고 진행바로 탐색하면 바늘도 새 위치를 반영하게 했습니다.

## 소스에서 실행하거나 설치 파일 만들기

Git, Node.js와 npm, Rust의 MSVC 도구 체인, Tauri CLI 2.x가 필요합니다. Windows용 **Microsoft C++ Build Tools**와 **Microsoft Edge WebView2 Runtime**은 [Tauri Windows 개발 환경 안내](https://v2.tauri.app/start/prerequisites/#windows)에 따라 준비합니다.

```powershell
git clone https://github.com/Dohyun-Klm/OBJETUNE.git
cd OBJETUNE
npm --prefix frontend ci
cargo install tauri-cli --version '^2' --locked
cargo tauri dev
```

Tauri 개발 모드는 프런트엔드 개발 서버를 `3010` 포트에서 시작합니다. 설치 파일을 만들려면 저장소 루트에서 다음을 실행합니다.

```powershell
cargo tauri build --ci --bundles nsis
```

Windows x64 설치 파일 위치는 `src-tauri\target\release\bundle\nsis\OBJETUNE_0.1.1_x64-setup.exe`입니다.

## 검증과 알려진 제한

React 테스트 47개, Rust 검색 모듈 테스트 19개, Tauri의 SQLite 테스트 5개와 TypeScript 검사를 통과했습니다. 이전 v0.1.0에서는 Windows 재설치와 앱 실행을 확인했습니다. 검색 모듈의 실제 네트워크 테스트 2개는 이 테스트 결과에서 제외했습니다. 검증 범위는 [검증 기록](docs/innertube/VALIDATION.md)에 있습니다.

v0.1.1 Windows x64 NSIS 빌드를 마친 뒤 공개 설치 파일을 다시 내려받아 원본과 SHA-256이 일치하는지 확인했습니다. SQLite 테스트는 시연 데이터의 최초 추가, 기존 라이브러리 보존, 삭제 후 재등록 방지, 가져오기 실패 시 롤백을 검증합니다. [v0.1.1 SHA-256 목록](https://github.com/Dohyun-Klm/OBJETUNE/releases/download/v0.1.1/SHA256SUMS.txt)

```powershell
npm --prefix frontend test -- --runInBand
cargo test --manifest-path src-tauri/innertube/Cargo.toml --lib
npm --prefix frontend run build
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

- 검색·재생에는 인터넷이 필요합니다. YouTube 검색 응답이나 카탈로그에 따라 일부 앨범 또는 트랙이 표시되지 않을 수 있습니다.
- 검색되거나 등록된 항목도 지역·공개 범위·임베드 제한에 따라 재생이 실패할 수 있습니다. SoundCloud 위젯이 지역 제한을 알리면 전용 메시지를 표시하며, 원인을 받지 못하면 원본에서 재생 가능 여부를 확인하도록 안내합니다.
- SoundCloud 입력창은 공개 URL 등록과 이미 등록한 항목 검색을 지원합니다. 등록한 항목의 메타데이터와 목록이 로컬에 남으며, 음악은 연결된 서비스에서 재생합니다.

## 참고 자료와 라이선스

Limusic의 익명 YouTube Music 검색 구조, ytmusicapi의 검색 응답과 페이지네이션 처리, YouTube.js의 검색 필터와 결과 구조를 참고했습니다. OBJETUNE의 검색 모듈은 독립 구현입니다. 검토한 커밋, 코드 위치, 외부 프로젝트의 라이선스와 서비스 정책은 [참고 소스와 정책](docs/innertube/SOURCES.md)에 기록했습니다.

OBJETUNE에서 작성한 코드는 [MIT 라이선스](LICENSE)로 공개합니다. 외부 구성요소의 라이선스와 원본 소스, 로고·아이콘의 적용 범위는 [외부 구성요소 고지](THIRD_PARTY_NOTICES.md)에서 확인할 수 있습니다.
