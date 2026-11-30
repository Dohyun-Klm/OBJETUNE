//! Offline parsing for OBJETUNE's YouTube Music search prototype.

use std::collections::HashSet;
use std::fmt;

use serde_json::Value;

mod catalog;
pub use catalog::{CatalogItem, CatalogKind};
mod client;
pub use client::{SearchClient, SearchError};
mod web;
pub use web::{WebSearchPage, WebSearchTrack};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SearchMode {
    Mixed,
    Songs,
    Videos,
}

#[derive(Debug, PartialEq, Eq, serde::Serialize)]
pub struct SearchTrack {
    pub video_id: String,
    pub title: String,
    pub artist: Option<String>,
    pub thumbnail: Option<String>,
    pub url: String,
    pub duration_seconds: Option<u32>,
}

#[derive(Debug, PartialEq, Eq)]
pub struct SearchPage {
    pub tracks: Vec<SearchTrack>,
    pub continuation: Option<String>,
}

#[derive(Debug, PartialEq, Eq)]
pub struct UnknownSearchResponse;

impl fmt::Display for UnknownSearchResponse {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("unrecognized YouTube Music search response")
    }
}

impl std::error::Error for UnknownSearchResponse {}

pub fn parse_response(
    value: &Value,
    mode: SearchMode,
) -> Result<SearchPage, UnknownSearchResponse> {
    let mut page = SearchPage {
        tracks: Vec::new(),
        continuation: None,
    };

    let mut appended_shelves = value["onResponseReceivedActions"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|action| {
            action["appendContinuationItemsAction"]["continuationItems"].as_array()
        })
        .peekable();

    if let Some(shelf) = value.pointer("/continuationContents/musicShelfContinuation") {
        let rows = shelf["contents"].as_array().ok_or(UnknownSearchResponse)?;
        page.tracks.extend(rows.iter().filter_map(parse_row));
        page.continuation = continuation(shelf, rows).map(str::to_owned);
    } else if appended_shelves.peek().is_some() {
        for rows in appended_shelves {
            page.tracks.extend(rows.iter().filter_map(parse_row));
            if let Some(token) = continuation(&Value::Null, rows) {
                page.continuation = Some(token.to_owned());
            }
        }
    } else {
        let section_list = value["contents"]["tabbedSearchResultsRenderer"]["tabs"]
            .as_array()
            .and_then(|tabs| {
                tabs.iter()
                    .find_map(|tab| tab.pointer("/tabRenderer/content/sectionListRenderer"))
            })
            .or_else(|| value.pointer("/contents/sectionListRenderer"))
            .ok_or(UnknownSearchResponse)?;
        let sections = section_list["contents"]
            .as_array()
            .ok_or(UnknownSearchResponse)?;
        let mut shelf_tokens = Vec::new();
        for section in sections {
            if let Some(shelf) = section.get("musicShelfRenderer") {
                let rows = shelf["contents"].as_array().ok_or(UnknownSearchResponse)?;
                page.tracks.extend(rows.iter().filter_map(parse_row));
                shelf_tokens.push(continuation(shelf, rows));
            }
            if let Some(card) = section.get("musicCardShelfRenderer") {
                page.tracks.extend(parse_card(card));
                if let Some(rows) = card["contents"].as_array() {
                    page.tracks.extend(rows.iter().filter_map(parse_row));
                }
            }
        }

        // A shelf token can continue a filtered search even when no page token is given.
        let single_shelf_token = match (mode, shelf_tokens.as_slice()) {
            (SearchMode::Songs | SearchMode::Videos, [token]) => *token,
            _ => None,
        };
        page.continuation = continuation(section_list, sections)
            .or(single_shelf_token)
            .map(str::to_owned);
    }

    let mut seen = HashSet::new();
    page.tracks
        .retain(|track| seen.insert(track.video_id.clone()));
    Ok(page)
}

fn continuation<'a>(shelf: &'a Value, rows: &'a [Value]) -> Option<&'a str> {
    rows.iter()
        .rev()
        .filter_map(|row| {
            row.pointer("/continuationItemRenderer/continuationEndpoint/continuationCommand/token")
                .and_then(Value::as_str)
        })
        .chain(
            shelf
                .pointer("/continuations/0/nextContinuationData/continuation")
                .and_then(Value::as_str),
        )
        .find(|token| !token.trim().is_empty())
}

fn parse_row(row: &Value) -> Option<SearchTrack> {
    let item = row.get("musicResponsiveListItemRenderer")?;
    let title = item.pointer("/flexColumns/0/musicResponsiveListItemFlexColumnRenderer/text")?;
    let metadata = item
        .pointer("/flexColumns/1/musicResponsiveListItemFlexColumnRenderer/text/runs")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or_default();
    let title_watch = &title["runs"][0]["navigationEndpoint"]["watchEndpoint"];
    let overlay_watch = item
        .pointer("/overlay/musicItemThumbnailOverlayRenderer/content/musicPlayButtonRenderer/playNavigationEndpoint/watchEndpoint")
        .unwrap_or(&Value::Null);
    if is_podcast_episode(title_watch) || is_podcast_episode(overlay_watch) {
        return None;
    }
    let video_id = item
        .pointer("/playlistItemData/videoId")
        .or_else(|| title_watch.get("videoId"))
        .or_else(|| overlay_watch.get("videoId"));
    let fixed_duration = item
        .pointer("/fixedColumns/0/musicResponsiveListItemFixedColumnRenderer/text/runs/0/text")
        .and_then(Value::as_str)
        .and_then(parse_duration);
    track(
        video_id?,
        title,
        artist(metadata, 0),
        item.pointer("/thumbnail/musicThumbnailRenderer/thumbnail/thumbnails"),
        fixed_duration.or_else(|| metadata_duration(metadata)),
    )
}

fn parse_card(card: &Value) -> Option<SearchTrack> {
    let title = card.get("title")?;
    let title_watch = &title["runs"][0]["navigationEndpoint"]["watchEndpoint"];
    let on_tap_watch = &card["onTap"]["watchEndpoint"];
    if is_podcast_episode(title_watch) || is_podcast_episode(on_tap_watch) {
        return None;
    }
    let video_id = title_watch
        .get("videoId")
        .or_else(|| on_tap_watch.get("videoId"))?;
    let metadata = card
        .pointer("/subtitle/runs")
        .and_then(Value::as_array)
        .map(Vec::as_slice)
        .unwrap_or_default();
    track(
        video_id,
        title,
        artist(metadata, 1),
        card.pointer("/thumbnail/musicThumbnailRenderer/thumbnail/thumbnails"),
        metadata_duration(metadata),
    )
}

fn is_podcast_episode(watch: &Value) -> bool {
    watch
        .pointer("/watchEndpointMusicSupportedConfigs/watchEndpointMusicConfig/musicVideoType")
        .and_then(Value::as_str)
        == Some("MUSIC_VIDEO_TYPE_PODCAST_EPISODE")
}

fn track(
    id: &Value,
    title: &Value,
    artist: Option<String>,
    images: Option<&Value>,
    duration_seconds: Option<u32>,
) -> Option<SearchTrack> {
    let id = id.as_str()?;
    if id.len() != 11
        || !id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"-_".contains(&byte))
    {
        return None;
    }
    let title = title["runs"]
        .as_array()?
        .iter()
        .filter_map(|run| run["text"].as_str())
        .collect::<String>();
    let title = title.trim();
    if title.is_empty() {
        return None;
    }

    let thumbnail = thumbnail(images);

    Some(SearchTrack {
        video_id: id.to_owned(),
        title: title.to_owned(),
        artist,
        thumbnail,
        url: format!("https://www.youtube.com/watch?v={id}"),
        duration_seconds,
    })
}

fn thumbnail(images: Option<&Value>) -> Option<String> {
    images.and_then(Value::as_array).and_then(|images| {
        images
            .iter()
            .filter_map(|image| {
                let url = image["url"].as_str()?;
                // Keep image URLs on YouTube's public artwork hosts.
                let trusted = [
                    "https://i.ytimg.com/",
                    "https://i9.ytimg.com/",
                    "https://lh3.googleusercontent.com/",
                    "https://yt3.googleusercontent.com/",
                    "https://yt3.ggpht.com/",
                ];
                (trusted.iter().any(|prefix| url.starts_with(prefix))
                    && !url.contains(|c: char| c.is_whitespace() || c.is_control() || c == '\\'))
                .then_some((image["width"].as_u64().unwrap_or(0), url))
            })
            .max_by_key(|(width, _)| *width)
            .map(|(_, url)| url.to_owned())
    })
}

fn linked_artist(metadata: &[Value]) -> Option<String> {
    let linked = metadata
        .iter()
        .filter(|run| {
            matches!(
                run.pointer("/navigationEndpoint/browseEndpoint/browseEndpointContextSupportedConfigs/browseEndpointContextMusicConfig/pageType")
                    .and_then(Value::as_str),
                Some("MUSIC_PAGE_TYPE_ARTIST" | "MUSIC_PAGE_TYPE_USER_CHANNEL")
            )
        })
        .filter_map(|run| run["text"].as_str().map(str::trim))
        .filter(|text| !text.is_empty())
        .collect::<Vec<_>>();

    (!linked.is_empty()).then(|| linked.join(", "))
}

fn artist(metadata: &[Value], fallback_segment: usize) -> Option<String> {
    if let Some(linked) = linked_artist(metadata) {
        return Some(linked);
    }
    let segment = metadata
        .split(|run| matches!(run["text"].as_str().map(str::trim), Some("•" | "·")))
        .nth(fallback_segment)?;
    let text = segment
        .iter()
        .filter_map(|run| run["text"].as_str())
        .collect::<String>();
    let text = text.trim();
    (!text.is_empty() && parse_duration(text).is_none()).then(|| text.to_owned())
}

fn metadata_duration(runs: &[Value]) -> Option<u32> {
    runs.iter()
        .rev()
        .filter_map(|run| run["text"].as_str())
        .find_map(parse_duration)
}

fn parse_duration(input: &str) -> Option<u32> {
    let mut parts = input.trim().split(':');
    let first = parts.next()?;
    let second = parts.next()?;
    let parse_tail = |part: &str| {
        if part.len() != 2 || !part.bytes().all(|byte| byte.is_ascii_digit()) {
            return None;
        }
        part.parse::<u32>().ok().filter(|value| *value < 60)
    };
    if first.is_empty() || !first.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    let first = first.parse::<u32>().ok()?;
    let second = parse_tail(second)?;
    match (parts.next(), parts.next()) {
        (None, None) => first.checked_mul(60)?.checked_add(second),
        (Some(third), None) => first
            .checked_mul(3600)?
            .checked_add(second * 60)?
            .checked_add(parse_tail(third)?),
        _ => None,
    }
}

#[cfg(test)]
mod tests;
