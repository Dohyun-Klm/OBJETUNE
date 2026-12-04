# 외부 구성요소 고지

OBJETUNE에서 작성한 코드에는 [MIT 라이선스](LICENSE)가 적용됩니다. 외부에서 가져온 코드와 파일에는 각 원본의 라이선스와 저작권 고지가 적용됩니다. OBJETUNE 이름, 로고, 앱 아이콘과 이를 담은 스크린샷은 프로젝트 코드의 MIT 공개 범위에서 제외합니다.

## 참고 프로젝트

Limusic(GPL-3.0)의 요청 방식, ytmusicapi(MIT)와 YouTube.js(MIT)의 검색 결과 처리 구조를 참고했습니다. 기록된 원본 커밋과 OBJETUNE의 현재 코드 및 검색 모듈 최초 커밋을 비교했습니다. 공통으로 나타난 부분은 주로 YouTube 응답 필드나 테스트에서 그 구조를 표현하는 방식이었으며, 검색 구현을 복사한 부분은 확인되지 않았습니다. 비교한 파일과 커밋은 [참고 소스와 정책](docs/innertube/SOURCES.md)에 있습니다.

## 프런트엔드와 기반 라이브러리

| 구성요소 | 라이선스 및 원본 |
| --- | --- |
| React, React DOM | MIT. [저작권 고지와 라이선스](docs/licenses/react-MIT.txt) · [원본](https://github.com/facebook/react) |
| Create React App | MIT. 일부 초기 템플릿 파일과 기본 이미지가 남아 있습니다. [저작권 고지와 라이선스](docs/licenses/create-react-app-MIT.txt) · [v5.0.1 원본](https://github.com/facebook/create-react-app/tree/v5.0.1/packages/cra-template/template) |
| Tauri 2 | MIT 또는 Apache-2.0. [원본](https://github.com/tauri-apps/tauri) |
| reqwest | MIT 또는 Apache-2.0. [원본](https://github.com/seanmonstar/reqwest) |
| rusqlite와 SQLite | rusqlite는 MIT이며 SQLite는 퍼블릭 도메인으로 제공됩니다. [rusqlite 원본](https://github.com/rusqlite/rusqlite) · [SQLite 저작권 안내](https://www.sqlite.org/copyright.html) |

설치 환경에서 사용하는 버전은 [프런트엔드 잠금 파일](frontend/package-lock.json)과 [Windows 앱의 Rust 잠금 파일](src-tauri/Cargo.lock)에 기록돼 있습니다. React 번들의 저작권 고지는 프런트엔드 빌드의 `*.LICENSE.txt`에도 포함됩니다.

## Windows Rust 의존성의 MPL-2.0 구성요소

Windows x64의 Rust 의존성 해석 결과에서 확인한 구성요소와 해당 버전의 소스입니다. [MPL-2.0 라이선스](docs/licenses/MPL-2.0.txt)의 조건은 해당 구성요소에 적용됩니다.

| 구성요소 | 배포 소스 |
| --- | --- |
| cssparser 0.37.0 | [소스 아카이브](https://static.crates.io/crates/cssparser/cssparser-0.37.0.crate) |
| cssparser-macros 0.7.1 | [소스 아카이브](https://static.crates.io/crates/cssparser-macros/cssparser-macros-0.7.1.crate) |
| dtoa-short 0.3.5 | [소스 아카이브](https://static.crates.io/crates/dtoa-short/dtoa-short-0.3.5.crate) |
| option-ext 0.2.0 | [소스 아카이브](https://static.crates.io/crates/option-ext/option-ext-0.2.0.crate) |
| selectors 0.38.0 | [소스 아카이브](https://static.crates.io/crates/selectors/selectors-0.38.0.crate) |

Windows 설치 파일을 배포할 때는 배포물에 포함된 외부 구성요소의 원본 고지와 라이선스를 함께 제공하고, MPL-2.0 구성요소의 소스를 받을 위치를 받는 사람에게 안내합니다. [Mozilla 배포 안내](https://www.mozilla.org/en-US/MPL/2.0/FAQ/#q8)
