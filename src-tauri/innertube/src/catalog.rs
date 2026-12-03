use std::collections::HashSet;

use serde::Serialize;
use serde_json::Value;

use crate::{SearchPage, UnknownSearchResponse, continuation, linked_artist, parse_row, thumbnail};

#[derive(Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum CatalogKind {
    Album,
    Playlist,
    Artist,
}

#[derive(Debug, Serialize)]
pub struct CatalogItem {
    pub id: String,
    pub title: String,
    pub kind: CatalogKind,
    pub thumbnail: Option<String>,
}

pub(crate) fn parse_catalog(value: &Value) -> Vec<CatalogItem> {
    let mut items = Vec::new();
    let mut seen = HashSet::new();
    scan_catalog(&value["contents"], &mut seen, &mut items);
    items
}

fn scan_catalog(value: &Value, seen: &mut HashSet<String>, items: &mut Vec<CatalogItem>) {
    if let Some(fields) = value.as_object() {
        for key in [
            "musicCardShelfRenderer",
            "musicResponsiveListItemRenderer",
            "musicTwoRowItemRenderer",
        ] {
            if let Some(row) = fields.get(key) {
                collect_entities(row, seen, items);
            }
        }
        for node in fields.values() {
            scan_catalog(node, seen, items);
        }
    }
    if let Some(rows) = value.as_array() {
        for row in rows {
            scan_catalog(row, seen, items);
        }
    }
}

fn collect_entities(row: &Value, seen: &mut HashSet<String>, items: &mut Vec<CatalogItem>) {
    let title = row
        .get("title")
        .or_else(|| row.pointer("/flexColumns/0/musicResponsiveListItemFlexColumnRenderer/text"));
    let image = row
        .pointer("/thumbnail/musicThumbnailRenderer/thumbnail/thumbnails")
        .or_else(|| row.pointer("/thumbnailRenderer/musicThumbnailRenderer/thumbnail/thumbnails"));
    if let Some(title) = title {
        let text = title["runs"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|run| run["text"].as_str())
            .collect::<String>();
        let endpoint = title
            .pointer("/runs/0/navigationEndpoint")
            .or_else(|| row.get("navigationEndpoint"))
            .or_else(|| row.get("onTap"));
        if let Some(item) = endpoint.and_then(|endpoint| entity(&text, endpoint, image))
            && seen.insert(item.id.clone())
        {
            items.push(item);
        }
    }
    for run in [
        row.pointer("/subtitle/runs"),
        row.pointer("/flexColumns/1/musicResponsiveListItemFlexColumnRenderer/text/runs"),
    ]
    .into_iter()
    .flatten()
    .filter_map(Value::as_array)
    .flatten()
    {
        if let Some(item) = run["text"]
            .as_str()
            .and_then(|text| entity(text, &run["navigationEndpoint"], None))
            && seen.insert(item.id.clone())
        {
            items.push(item);
        }
    }
}

fn entity(title: &str, endpoint: &Value, image: Option<&Value>) -> Option<CatalogItem> {
    let browse = endpoint.get("browseEndpoint")?;
    let id = browse["browseId"].as_str()?;
    let kind = match browse
        .pointer(
            "/browseEndpointContextSupportedConfigs/browseEndpointContextMusicConfig/pageType",
        )?
        .as_str()?
    {
        "MUSIC_PAGE_TYPE_ALBUM" if valid_album_id(id) => CatalogKind::Album,
        "MUSIC_PAGE_TYPE_PLAYLIST" if valid_playlist_id(id) => CatalogKind::Playlist,
        "MUSIC_PAGE_TYPE_ARTIST" if id.starts_with("UC") && safe_browse_id(id) => {
            CatalogKind::Artist
        }
        _ => return None,
    };
    let title = title.trim();
    if title.is_empty() {
        return None;
    }
    Some(CatalogItem {
        id: id.to_owned(),
        title: title.to_owned(),
        kind,
        thumbnail: thumbnail(image),
    })
}

pub(crate) fn valid_album_id(id: &str) -> bool {
    id.starts_with("MPREb_") && safe_browse_id(id)
}

pub(crate) fn valid_playlist_id(id: &str) -> bool {
    id.starts_with("VL") && safe_browse_id(id)
}

fn safe_browse_id(id: &str) -> bool {
    (8..=100).contains(&id.len())
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
}

pub(crate) fn album_artist(value: &Value) -> Option<String> {
    let outer = value.pointer("/header/musicDetailHeaderRenderer/subtitle/runs");
    let inner = [
        "/contents/twoColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents",
        "/contents/singleColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents",
        "/contents/sectionListRenderer/contents",
    ].into_iter().filter_map(|path| value.pointer(path)?.as_array()).flatten().flat_map(|section| [
        section.pointer("/musicResponsiveHeaderRenderer/straplineTextOne/runs"),
        section.pointer("/musicResponsiveHeaderRenderer/subtitle/runs"),
    ]);
    std::iter::once(outer)
        .chain(inner)
        .flatten()
        .filter_map(Value::as_array)
        .find_map(|runs| linked_artist(runs))
}

pub(crate) fn parse_collection_page(value: &Value) -> Result<SearchPage, UnknownSearchResponse> {
    let mut page = SearchPage {
        tracks: Vec::new(),
        continuation: None,
    };
    let mut saw_tracks = false;
    for path in [
        "/contents/twoColumnBrowseResultsRenderer/secondaryContents/sectionListRenderer/contents",
        "/contents/singleColumnBrowseResultsRenderer/tabs/0/tabRenderer/content/sectionListRenderer/contents",
        "/contents/sectionListRenderer/contents",
    ] {
        if let Some(sections) = value.pointer(path).and_then(Value::as_array) {
            for section in sections {
                for key in ["musicShelfRenderer", "musicPlaylistShelfRenderer"] {
                    if let Some(shelf) = section.get(key) {
                        saw_tracks |= append_collection_rows(&mut page, shelf, &shelf["contents"]);
                    }
                }
            }
        }
    }
    for key in ["musicShelfContinuation", "musicPlaylistShelfContinuation"] {
        if let Some(shelf) = value["continuationContents"].get(key) {
            saw_tracks |= append_collection_rows(&mut page, shelf, &shelf["contents"]);
        }
    }
    for action in ["onResponseReceivedActions", "onResponseReceivedCommands"]
        .iter()
        .filter_map(|key| value[*key].as_array())
        .flatten()
    {
        if let Some(rows) = action.pointer("/appendContinuationItemsAction/continuationItems") {
            saw_tracks |= append_collection_rows(&mut page, &Value::Null, rows);
        }
    }
    if !saw_tracks {
        return Err(UnknownSearchResponse);
    }
    Ok(page)
}

fn append_collection_rows(page: &mut SearchPage, shelf: &Value, rows: &Value) -> bool {
    let Some(rows) = rows.as_array() else {
        return false;
    };
    page.tracks.extend(rows.iter().filter_map(parse_row));
    if let Some(token) = continuation(shelf, rows) {
        page.continuation = Some(token.to_owned());
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn catalog_reads_typed_entities_nested_in_search_sections() {
        let artist = json!({"musicCardShelfRenderer": {
            "title": {"runs":[{"text":"Artist"}]},
            "onTap": {"browseEndpoint": {
                "browseId": "UCtestArtist",
                "browseEndpointContextSupportedConfigs": {"browseEndpointContextMusicConfig": {"pageType": "MUSIC_PAGE_TYPE_ARTIST"}}
            }}
        }});
        let album = json!({"musicResponsiveListItemRenderer":{
            "flexColumns":[{"musicResponsiveListItemFlexColumnRenderer":{"text":{"runs":[{
                "text":"Album",
                "navigationEndpoint": {"browseEndpoint":{
                    "browseId":"MPREb_testAlbum",
                    "browseEndpointContextSupportedConfigs": {"browseEndpointContextMusicConfig": {"pageType": "MUSIC_PAGE_TYPE_ALBUM"}}
                }}
            }]}}}]
        }});
        let playlist = json!({"musicTwoRowItemRenderer":{
            "title":{"runs":[{"text":"Playlist"}]},
            "navigationEndpoint":{"browseEndpoint":{
                "browseId":"VLPL_testPlaylist",
                "browseEndpointContextSupportedConfigs":{"browseEndpointContextMusicConfig":{"pageType":"MUSIC_PAGE_TYPE_PLAYLIST"}}
            }}
        }});
        let result = parse_catalog(
            &json!({"contents": {"itemSectionRenderer": {"contents": [artist, album.clone(), album, playlist]}}}),
        );
        assert_eq!(result.len(), 3);
        assert!(matches!(result[2].kind, CatalogKind::Playlist));
        assert!(!valid_playlist_id("VLPL_bad?path"));
        assert!(!valid_playlist_id("MPREb_testAlbum"));
        assert_eq!(result[0].title, "Artist");
        assert_eq!(result[1].title, "Album");
    }

    #[test]
    fn album_artist_uses_linked_artist_without_assuming_descriptive_text_is_an_artist() {
        let linked = json!({
            "text": "Album Artist",
            "navigationEndpoint": { "browseEndpoint": {
                "browseEndpointContextSupportedConfigs": {
                    "browseEndpointContextMusicConfig": {"pageType": "MUSIC_PAGE_TYPE_ARTIST"}
                }
            }}
        });
        let value = json!({"contents":{"twoColumnBrowseResultsRenderer":{"tabs":[{"tabRenderer":{
            "content":{"sectionListRenderer":{"contents":[{"musicResponsiveHeaderRenderer":{
                "straplineTextOne":{"runs":[{"text":"Album"},linked]}
            }}]}}
        }}]}}});
        assert_eq!(album_artist(&value).as_deref(), Some("Album Artist"));
        assert_eq!(
            album_artist(&json!({"header":{"musicDetailHeaderRenderer":{
                "subtitle":{"runs":[{"text":"Various Artists · 2025"}]}
            }}})),
            None
        );
    }

    #[test]
    fn album_uses_track_shelf_in_order_and_ignores_recommendations() {
        let row = |id, title| {
            json!({"musicResponsiveListItemRenderer":{
                "playlistItemData":{"videoId":id},
                "flexColumns":[{"musicResponsiveListItemFlexColumnRenderer":{"text":{"runs":[{"text":title}]}}}]
            }})
        };
        let result = parse_collection_page(&json!({"contents":{"twoColumnBrowseResultsRenderer":{"secondaryContents":{"sectionListRenderer":{"contents":[
            {"musicShelfRenderer":{"contents":[row("TestSong_02","First"),row("TestSong_01","Second")]}},
            {"musicCarouselShelfRenderer":{"contents":[row("TestSong_03","Recommendation")]}}
        ]}}}}})).unwrap();
        assert_eq!(
            result
                .tracks
                .iter()
                .map(|track| track.title.as_str())
                .collect::<Vec<_>>(),
            ["First", "Second"]
        );
    }

    #[test]
    fn playlist_reads_tracks_and_continuation_in_shelf_order() {
        let row = |id, title| json!({"musicResponsiveListItemRenderer":{
            "playlistItemData":{"videoId":id},
            "flexColumns":[{"musicResponsiveListItemFlexColumnRenderer":{"text":{"runs":[{"text":title}]}}}]
        }});
        let page = parse_collection_page(&json!({"contents":{"sectionListRenderer":{"contents":[
            {"musicPlaylistShelfRenderer":{
                "contents":[row("TestSong_02","First"),row("TestSong_01","Second")],
                "continuations":[{"nextContinuationData":{"continuation":"playlist-next"}}]
            }},
            {"musicCarouselShelfRenderer":{"contents":[row("TestSong_03","Recommendation")]}}
        ]}}})).unwrap();
        assert_eq!(page.tracks.iter().map(|track| track.title.as_str()).collect::<Vec<_>>(), ["First", "Second"]);
        assert_eq!(page.continuation.as_deref(), Some("playlist-next"));
    }

    #[tokio::test]
    #[ignore = "requires access to public YouTube Music metadata"]
    async fn live_search_catalog_and_load_album_in_order() {
        use crate::SearchClient;

        let client = SearchClient::new().unwrap();
        let catalog = client.search_catalog("창모 METEOR").await.unwrap();
        let artists = catalog
            .iter()
            .filter(|item| matches!(item.kind, CatalogKind::Artist))
            .count();
        let albums = catalog
            .iter()
            .filter(|item| matches!(item.kind, CatalogKind::Album))
            .count();
        let album = catalog
            .iter()
            .find(|item| item.title.eq_ignore_ascii_case("Boyhood"))
            .or_else(|| {
                catalog
                    .iter()
                    .find(|item| matches!(item.kind, CatalogKind::Album))
            })
            .expect("no album result");
        let tracks = client.collection_tracks(&album.id).await.unwrap();
        assert!(artists > 0);
        assert!(tracks.len() > 1);
        println!(
            "albums={albums}, artists={artists}, tested album={}, tracks={}, first={}",
            album.title,
            tracks.len(),
            tracks[0].title
        );
    }
}
