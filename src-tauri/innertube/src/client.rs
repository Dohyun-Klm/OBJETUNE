use std::collections::HashSet;
use std::fmt;
use std::sync::OnceLock;
use std::time::Duration;

use reqwest::header::{ACCEPT_LANGUAGE, RETRY_AFTER};
use reqwest::{Client, Request, Response, StatusCode, redirect};
use serde_json::{Value, json};
use tokio::sync::OnceCell;

use crate::catalog::{CatalogItem, album_artist, parse_catalog, parse_collection_page, valid_album_id, valid_playlist_id};
use crate::{SearchMode, SearchPage, SearchTrack, UnknownSearchResponse, parse_response};

use crate::web::{WebSearchPage, parse_web_search};

const BROWSE_URL: &str = "https://music.youtube.com/youtubei/v1/browse?prettyPrint=false";
const WEB_SEARCH_URL: &str = "https://www.youtube.com/youtubei/v1/search?prettyPrint=false";
const WEB_VERSION: &str = "2.20260623.01.00";
const BOOTSTRAP_URL: &str = "https://music.youtube.com/sw.js_data";
const SEARCH_URL: &str = "https://music.youtube.com/youtubei/v1/search?prettyPrint=false";
const CLIENT_NAME: &str = "WEB_REMIX";
const CLIENT_ID: &str = "67";
const CLIENT_VERSION: &str = "1.20260213.01.00";
const SEARCH_LANGUAGE: &str = "en";
const SEARCH_CATALOG: &str = "US";
const VISITOR_HEADER: &str = "x-goog-visitor-id";

#[derive(Debug)]
pub enum SearchError {
    InvalidQuery,
    InvalidContinuation,
    Transport(reqwest::Error),
    Http {
        status: StatusCode,
        retry_after: Option<String>,
    },
    Response(UnknownSearchResponse),
}

impl fmt::Display for SearchError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidQuery => f.write_str("invalid search query"),
            Self::InvalidContinuation => f.write_str("invalid search continuation"),
            Self::Transport(error) => error.fmt(f),
            Self::Http {
                status,
                retry_after,
            } => {
                write!(f, "YouTube Music returned HTTP {status}")?;
                if let Some(retry_after) = retry_after {
                    write!(f, " (Retry-After: {retry_after})")?;
                }
                Ok(())
            }
            Self::Response(error) => error.fmt(f),
        }
    }
}

impl std::error::Error for SearchError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Transport(error) => Some(error),
            Self::Response(error) => Some(error),
            _ => None,
        }
    }
}

pub struct SearchClient {
    http: Client,
    bootstrapped: OnceCell<()>,
    visitor: OnceLock<String>,
}

impl SearchClient {
    pub fn new() -> Result<Self, SearchError> {
        let http = Client::builder()
            .user_agent(concat!("OBJETUNE-InnerTube/", env!("CARGO_PKG_VERSION")))
            .redirect(redirect::Policy::none())
            .connect_timeout(Duration::from_secs(5))
            .timeout(Duration::from_secs(12))
            .build()
            .map_err(SearchError::Transport)?;
        Ok(Self {
            http,
            bootstrapped: OnceCell::new(),
            visitor: OnceLock::new(),
        })
    }

    pub async fn search(&self, query: &str, mode: SearchMode) -> Result<SearchPage, SearchError> {
        let query = checked_query(query)?;
        self.bootstrapped
            .get_or_try_init(|| self.bootstrap_visitor())
            .await?;
        let request = self.build_request(query, mode)?;
        let response = self
            .http
            .execute(request)
            .await
            .map_err(SearchError::Transport)?;
        let body: Value = successful_response(response)?
            .json()
            .await
            .map_err(SearchError::Transport)?;
        self.remember_visitor(
            body.pointer("/responseContext/visitorData")
                .and_then(Value::as_str),
        );
        parse_response(&body, mode).map_err(SearchError::Response)
    }

    pub async fn search_web(
        &self,
        query: &str,
        continuation: Option<&str>,
        audio_first: bool,
    ) -> Result<WebSearchPage, SearchError> {
        let query = checked_query(query)?;
        let mut body = json!({
            "context": { "client": { "clientName": "WEB", "clientVersion": WEB_VERSION, "hl": "ko", "gl": "KR" } }
        });
        if let Some(token) = continuation {
            if token.is_empty() || token.len() > 8192 || token.chars().any(char::is_control) {
                return Err(SearchError::InvalidContinuation);
            }
            body["continuation"] = json!(token);
        } else {
            body["query"] = json!(query);
        }

        let response = self
            .http
            .post(WEB_SEARCH_URL)
            .header("accept", "application/json")
            .header("x-youtube-client-name", "1")
            .header("x-youtube-client-version", WEB_VERSION)
            .json(&body)
            .send()
            .await
            .map_err(SearchError::Transport)?;
        let response: Value = successful_response(response)?
            .json()
            .await
            .map_err(SearchError::Transport)?;
        parse_web_search(&response, audio_first).map_err(SearchError::Response)
    }

    pub async fn search_catalog(&self, query: &str) -> Result<Vec<CatalogItem>, SearchError> {
        let request = self.build_request(query, SearchMode::Mixed)?;
        let response = self
            .http
            .execute(request)
            .await
            .map_err(SearchError::Transport)?;
        let body: Value = successful_response(response)?
            .json()
            .await
            .map_err(SearchError::Transport)?;
        self.remember_visitor(
            body.pointer("/responseContext/visitorData")
                .and_then(Value::as_str),
        );
        Ok(parse_catalog(&body))
    }

    pub async fn collection_tracks(&self, collection_id: &str) -> Result<Vec<SearchTrack>, SearchError> {
        let is_album = valid_album_id(collection_id);
        if !is_album && !valid_playlist_id(collection_id) {
            return Err(SearchError::InvalidQuery);
        }
        let mut tracks = Vec::new();
        let mut artist = None;
        let mut seen_tracks = HashSet::new();
        let mut seen_cursors = HashSet::new();
        let mut cursor: Option<String> = None;
        loop {
            let mut body = self.music_context();
            if let Some(token) = &cursor {
                body["continuation"] = json!(token);
            } else {
                body["browseId"] = json!(collection_id);
            }
            let response = self
                .music_request(BROWSE_URL, body)
                .send()
                .await
                .map_err(SearchError::Transport)?;
            let value: Value = successful_response(response)?
                .json()
                .await
                .map_err(SearchError::Transport)?;
            if is_album && cursor.is_none() {
                artist = album_artist(&value);
            }
            let page = parse_collection_page(&value).map_err(SearchError::Response)?;
            tracks.extend(
                page.tracks
                    .into_iter()
                    .filter(|track| seen_tracks.insert(track.video_id.clone()))
                    .map(|mut track| {
                        if track.artist.is_none() {
                            track.artist = artist.clone();
                        }
                        track
                    }),
            );
            let Some(token) = page.continuation else {
                break;
            };
            if !seen_cursors.insert(token.clone()) {
                return Err(SearchError::InvalidContinuation);
            }
            cursor = Some(token);
        }
        Ok(tracks)
    }

    async fn bootstrap_visitor(&self) -> Result<(), SearchError> {
        let response = self
            .http
            .get(BOOTSTRAP_URL)
            .timeout(Duration::from_secs(5))
            .send()
            .await
            .map_err(SearchError::Transport)?;
        let body = successful_response(response)?
            .text()
            .await
            .map_err(SearchError::Transport)?;
        self.remember_visitor(bootstrap_visitor_id(&body).as_deref());
        Ok(())
    }

    fn remember_visitor(&self, value: Option<&str>) {
        if let Some(value) = value.filter(|value| valid_visitor(value)) {
            let _ = self.visitor.set(value.to_owned());
        }
    }

    fn music_context(&self) -> Value {
        let mut body = json!({
            "context": {
                "client": {
                    "clientName": CLIENT_NAME,
                    "clientVersion": CLIENT_VERSION,
                    "hl": SEARCH_LANGUAGE,
                    "gl": SEARCH_CATALOG
                }
            }
        });
        if let Some(visitor) = self.visitor.get() {
            body["context"]["client"]["visitorData"] = json!(visitor);
        }
        body
    }

    fn music_request(&self, url: &str, body: Value) -> reqwest::RequestBuilder {
        let mut request = self
            .http
            .post(url)
            .header("accept", "application/json")
            .header(ACCEPT_LANGUAGE, "en-US,en;q=0.9")
            .header("x-goog-api-format-version", "1")
            .header("x-youtube-client-name", CLIENT_ID)
            .header("x-youtube-client-version", CLIENT_VERSION);
        if let Some(visitor) = body
            .pointer("/context/client/visitorData")
            .and_then(Value::as_str)
        {
            request = request.header(VISITOR_HEADER, visitor);
        }
        request.json(&body)
    }

    fn build_request(&self, query: &str, mode: SearchMode) -> Result<Request, SearchError> {
        let mut body = self.music_context();
        body["query"] = json!(checked_query(query)?);
        match mode {
            SearchMode::Mixed => {}
            SearchMode::Songs => body["params"] = json!("EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D"),
            SearchMode::Videos => body["params"] = json!("EgWKAQIQAWoKEAkQChAFEAMQBA%3D%3D"),
        }
        self.music_request(SEARCH_URL, body)
            .build()
            .map_err(SearchError::Transport)
    }
}

fn checked_query(query: &str) -> Result<&str, SearchError> {
    let query = query.trim();
    if query.is_empty()
        || query.chars().take(257).count() > 256
        || query.chars().any(char::is_control)
    {
        return Err(SearchError::InvalidQuery);
    }
    Ok(query)
}

fn successful_response(response: Response) -> Result<Response, SearchError> {
    let status = response.status();
    if status.is_success() {
        return Ok(response);
    }
    Err(SearchError::Http {
        status,
        retry_after: response
            .headers()
            .get(RETRY_AFTER)
            .and_then(|header| header.to_str().ok())
            .map(str::to_owned),
    })
}

fn bootstrap_visitor_id(body: &str) -> Option<String> {
    let json = body.strip_prefix(")]}'").unwrap_or(body);
    let value: Value = serde_json::from_str(json.trim_start()).ok()?;
    if value.pointer("/0/0")?.as_str()? != "yt.sw.adr" {
        return None;
    }
    value
        .pointer("/0/2")?
        .as_array()?
        .iter()
        .filter_map(Value::as_str)
        .find(|candidate| {
            (candidate.starts_with("Cgt") || candidate.starts_with("Cgs"))
                && valid_visitor(candidate)
        })
        .map(str::to_owned)
}

fn valid_visitor(value: &str) -> bool {
    (16..=512).contains(&value.len())
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"-_.%=/+".contains(&byte))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn requests_use_the_same_public_client_with_distinct_filters() {
        let client = SearchClient::new().unwrap();
        let params = [SearchMode::Mixed, SearchMode::Songs, SearchMode::Videos].map(|mode| {
            let request = client
                .build_request(checked_query("  창모 METEOR  ").unwrap(), mode)
                .unwrap();
            assert_eq!(request.method(), reqwest::Method::POST);
            assert_eq!(request.url().as_str(), SEARCH_URL);
            assert!(!request.headers().contains_key("authorization"));
            assert!(!request.headers().contains_key("cookie"));
            let body: Value =
                serde_json::from_slice(request.body().unwrap().as_bytes().unwrap()).unwrap();
            assert_eq!(body["query"], "창모 METEOR");
            assert_eq!(body["context"]["client"]["clientName"], CLIENT_NAME);
            assert_eq!(body["context"]["client"]["gl"], "US");
            assert_eq!(body["context"]["client"]["hl"], "en");
            assert!(!request.headers().contains_key(VISITOR_HEADER));
            body["params"].as_str().map(str::to_owned)
        });
        assert!(params[0].is_none());
        assert!(params[1].is_some());
        assert!(params[2].is_some());
        assert_ne!(params[1], params[2]);
    }

    #[test]
    fn invalid_queries_never_build_a_network_request() {
        for query in [String::from(" "), String::from("a\nb"), "가".repeat(257)] {
            assert!(matches!(
                checked_query(&query),
                Err(SearchError::InvalidQuery)
            ));
        }
        assert!(checked_query(&"가".repeat(256)).is_ok());
    }

    #[test]
    fn reads_only_a_valid_visitor_id_from_the_public_bootstrap() {
        let guarded = ")]}'\n[[\"yt.sw.adr\",null,[\"ignore\",\"CgsExampleVisitor123%3D\"]]]";
        assert_eq!(
            bootstrap_visitor_id(guarded).as_deref(),
            Some("CgsExampleVisitor123%3D")
        );
        assert_eq!(
            bootstrap_visitor_id(r#"[["yt.sw.adr",null,["unrelated"]]]"#),
            None
        );
        assert_eq!(
            bootstrap_visitor_id(r#"[["wrong",null,["CgsExampleVisitor123"]]]"#),
            None
        );
        assert_eq!(bootstrap_visitor_id("<html>unavailable</html>"), None);
    }

    #[test]
    fn attaches_a_remembered_anonymous_visitor_to_later_requests() {
        let client = SearchClient::new().unwrap();
        client.remember_visitor(Some("invalid\r\nheader123456"));
        assert!(client.visitor.get().is_none());
        client.remember_visitor(Some("CgsExampleVisitor123"));
        client.remember_visitor(Some("CgsDifferentVisitor456"));
        let request = client.build_request("Aqua", SearchMode::Songs).unwrap();
        assert_eq!(request.headers()[VISITOR_HEADER], "CgsExampleVisitor123");
        assert!(!request.headers().contains_key("cookie"));
        assert!(!request.headers().contains_key("authorization"));
        let body: Value =
            serde_json::from_slice(request.body().unwrap().as_bytes().unwrap()).unwrap();
        assert_eq!(
            body["context"]["client"]["visitorData"],
            "CgsExampleVisitor123"
        );
    }

    #[tokio::test]
    #[ignore = "requires access to YouTube's public search"]
    async fn live_web_audio_first_and_more() {
        let client = SearchClient::new().unwrap();
        let english = client
            .search_web("Daft Punk Get Lucky", None, true)
            .await
            .unwrap();
        let audio = english.tracks.first().expect("no WEB search results");
        assert_eq!(audio.track.video_id, "5NV6Rdv1a3I");
        assert_eq!(audio.search_priority, 0);
        let token = english.continuation.as_deref().expect("no page token");
        let continuation = client
            .search_web("Daft Punk Get Lucky", Some(token), true)
            .await
            .unwrap();
        let new_count = continuation
            .tracks
            .iter()
            .filter(|next| {
                !english
                    .tracks
                    .iter()
                    .any(|first| first.track.video_id == next.track.video_id)
            })
            .count();
        assert!(new_count > 0);
        println!(
            "English: {} results, official audio first, {} additional results",
            english.tracks.len(),
            new_count
        );

        let korean = client.search_web("창모 METEOR", None, true).await.unwrap();
        assert!(!korean.tracks.is_empty());
        let found_audio = korean
            .tracks
            .iter()
            .any(|row| row.track.video_id == "_50jtkDnObw");
        let found_mv = korean
            .tracks
            .iter()
            .position(|row| row.track.video_id == "lOrU0MH0bMk")
            .map(|i| i + 1);
        println!(
            "Korean: {} results, distributor audio present={}, official MV rank={:?}",
            korean.tracks.len(),
            found_audio,
            found_mv
        );
    }
}
