# 참고 소스와 정책

| 자료 | 검토한 커밋과 위치 | 확인한 내용 |
|---|---|---|
| Limusic | [843dda1](https://github.com/SimoHypers/limusic/commit/843dda1cf2b760f3fcd1ef5f1ff362f5338362cc)의 `crates/innertube/src/endpoints.rs`, `transport.rs`, `clients.rs`, `models/browse.rs`, `crates/innertube/clients.json`, `ui/src/lib/components/SearchSuggest.svelte` | WEB_REMIX, 통합·필터 검색, 익명 요청, 별도 자동완성, Rust 전송 구조 |
| ytmusicapi | [28e00dd](https://github.com/sigma67/ytmusicapi/commit/28e00ddc0fffb69d65656d18af35845d656b3096)의 `ytmusicapi/mixins/search.py`, `continuations.py`, `parsers/search.py` | 검색 섹션과 필터별 Continuation 응답 구조 |
| YouTube.js | [77703fa](https://github.com/LuanRT/YouTube.js/commit/77703faa19e0214735be8db905e262c9e4a43a63)의 `src/core/clients/Music.ts`, `src/parser/ytmusic/Search.ts` | 검색 필터와 검색 선반의 다음 페이지 처리 |

Limusic은 [GPL-3.0](https://github.com/SimoHypers/limusic/blob/843dda1cf2b760f3fcd1ef5f1ff362f5338362cc/LICENSE)이다. ytmusicapi와 YouTube.js는 각각 [MIT](https://github.com/sigma67/ytmusicapi/blob/28e00ddc0fffb69d65656d18af35845d656b3096/LICENSE), [MIT](https://github.com/LuanRT/YouTube.js/blob/77703faa19e0214735be8db905e262c9e4a43a63/LICENSE)다. 코드는 독립 구현했으며 테스트 입력은 합성했다.

[YouTube 개발자 정책 §III.D.7](https://developers.google.com/youtube/terms/developer-policies)은 미문서화 API에 명시적 허가를 요구한다. [YouTube 서비스 약관](https://www.youtube.com/t/terms)도 자동화 접근을 제한한다. 앱의 실제 호출·품질 평가·배포 범위는 허가 확인 후 확정한다. YouTube IFrame 통합에는 [임베드 플레이어 요구사항](https://developers.google.com/youtube/terms/required-minimum-functionality)을 적용한다.
