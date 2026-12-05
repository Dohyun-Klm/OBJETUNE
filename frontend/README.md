# OBJETUNE 프런트엔드

React와 TypeScript로 작성한 라이브러리, LP 감상, 재생 제어, 플레이리스트 화면입니다. Windows 앱 설치와 전체 개발 환경은 [프로젝트 README](../README.md)를 참고하세요.

## 개발 명령

저장소 루트에서 실행합니다.

| 명령 | 용도 |
| --- | --- |
| `npm --prefix frontend ci` | 잠금 파일에 기록된 의존성을 설치합니다. |
| `npm --prefix frontend start` | 프런트엔드 개발 서버를 [localhost:3010](http://localhost:3010)에서 실행합니다. |
| `npm --prefix frontend test -- --runInBand` | 프런트엔드 테스트를 실행합니다. |
| `npm --prefix frontend run build` | Tauri 번들에 사용할 파일을 `frontend/build`에 출력합니다. |

Rust 검색과 SQLite까지 사용하려면 저장소 루트에서 `cargo tauri dev`를 실행합니다. Tauri가 프런트엔드 서버도 시작합니다.
