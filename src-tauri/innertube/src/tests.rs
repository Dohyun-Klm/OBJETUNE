use super::*;
use serde_json::json;

fn row(id: &str, title: &str, metadata: Value) -> Value {
    json!({
        "musicResponsiveListItemRenderer": {
            "playlistItemData": { "videoId": id },
            "flexColumns": [
                { "musicResponsiveListItemFlexColumnRenderer": {
                    "text": { "runs": [{ "text": title }] }
                }},
                { "musicResponsiveListItemFlexColumnRenderer": {
                    "text": { "runs": metadata }
                }}
            ]
        }
    })
}

fn shelf(rows: Vec<Value>) -> Value {
    json!({ "musicShelfRenderer": { "contents": rows } })
}

fn initial(sections: Vec<Value>) -> Value {
    json!({
        "contents": { "tabbedSearchResultsRenderer": { "tabs": [
            { "tabRenderer": { "content": {
                "sectionListRenderer": { "contents": sections }
            }}}
        ]}}
    })
}

fn token_row(token: &str) -> Value {
    json!({
        "continuationItemRenderer": {
            "continuationEndpoint": { "continuationCommand": { "token": token } }
        }
    })
}

#[test]
fn parses_mixed_results_in_source_order_without_duplicate_tracks() {
    let duplicate = row("TestSong_01", "Duplicated title", json!([]));
    let song = row(
        "TestSong_01",
        "밤의 레코드",
        json!([{"text": "Session Artist"}, {"text": " • "}, {"text": "3:45"}]),
    );
    let video = row("TestClip_02", "ライブ映像", json!([]));
    let response = initial(vec![
        shelf(vec![song, token_row("songs-only")]),
        shelf(vec![duplicate, video, token_row("videos-only")]),
        json!({ "musicCardShelfRenderer": {
            "title": { "runs": [{"text": "Non-playable artist"}] }
        }}),
    ]);
    let page = parse_response(&response, SearchMode::Mixed).unwrap();

    assert_eq!(page.tracks.len(), 2);
    assert_eq!(page.tracks[0].title, "밤의 레코드");
    assert_eq!(page.tracks[0].artist.as_deref(), Some("Session Artist"));
    assert_eq!(page.tracks[0].duration_seconds, Some(225));
    assert_eq!(
        page.tracks[0].url,
        "https://www.youtube.com/watch?v=TestSong_01"
    );
    assert_eq!(page.tracks[1].title, "ライブ映像");
    assert_eq!(page.tracks[1].artist, None);
    assert_eq!(page.tracks[1].duration_seconds, None);
    assert_eq!(page.continuation, None);
}

#[test]
fn filtered_songs_prefer_linked_artists_and_best_trusted_thumbnail() {
    let linked_artist = |name| {
        json!({
            "text": name,
            "navigationEndpoint": { "browseEndpoint": {
                "browseEndpointContextSupportedConfigs": {
                    "browseEndpointContextMusicConfig": { "pageType": "MUSIC_PAGE_TYPE_ARTIST" }
                }
            }}
        })
    };
    let mut song = row(
        "TestSong_01",
        "After Hours",
        json!([{"text": "ノ래"}, {"text": " • "}, linked_artist("Sol"), linked_artist("Luna")]),
    );
    song["musicResponsiveListItemRenderer"]["thumbnail"] = json!({
        "musicThumbnailRenderer": { "thumbnail": { "thumbnails": [
            {"url": "https://i.ytimg.com/test-large.jpg", "width": 600},
            {"url": "https://i.ytimg.com/test-small.jpg", "width": 120},
            {"url": "https://i.ytimg.com.example.invalid/unsafe.jpg", "width": 2000}
        ]}}
    });
    let page = parse_response(
        &initial(vec![shelf(vec![song, token_row("more-songs")])]),
        SearchMode::Songs,
    )
    .unwrap();

    assert_eq!(page.tracks[0].artist.as_deref(), Some("Sol, Luna"));
    assert_eq!(
        page.tracks[0].thumbnail.as_deref(),
        Some("https://i.ytimg.com/test-large.jpg")
    );
    assert_eq!(page.continuation.as_deref(), Some("more-songs"));
}

#[test]
fn filtered_videos_read_id_from_title_and_prefer_fixed_duration() {
    let mut video = row(
        "TestClip_02",
        "Live at the Studio",
        json!([
            {"text": "Studio Channel"}, {"text": " • "}, {"text": "5:49"}
        ]),
    );
    let item = &mut video["musicResponsiveListItemRenderer"];
    item.as_object_mut().unwrap().remove("playlistItemData");
    item["flexColumns"][0]["musicResponsiveListItemFlexColumnRenderer"]["text"]["runs"][0]["navigationEndpoint"] =
        json!({ "watchEndpoint": {"videoId": "TestClip_02"} });
    item["fixedColumns"] = json!([
        { "musicResponsiveListItemFixedColumnRenderer": {
            "text": { "runs": [{"text": "1:05:08"}] }
        }}
    ]);
    let mut section = shelf(vec![video]);
    section["musicShelfRenderer"]["continuations"] =
        json!([{"nextContinuationData": {"continuation": "more-videos"}}]);
    let page = parse_response(&initial(vec![section]), SearchMode::Videos).unwrap();

    assert_eq!(page.tracks[0].video_id, "TestClip_02");
    assert_eq!(page.tracks[0].duration_seconds, Some(3908));
    assert_eq!(page.continuation.as_deref(), Some("more-videos"));
}

#[test]
fn parses_playable_top_card_and_global_mixed_continuation() {
    let card = json!({ "musicCardShelfRenderer": {
        "title": { "runs": [{"text": "Single", "navigationEndpoint": {
            "watchEndpoint": {"videoId": "TestSong_01"}
        }}]},
        "subtitle": { "runs": [
            {"text": "곡"}, {"text": " • "}, {"text": "Ari"}, {"text": " • "}, {"text": "2:50"}
        ]}
    }});
    let page = parse_response(
        &initial(vec![card, token_row("mixed-page-2")]),
        SearchMode::Mixed,
    )
    .unwrap();

    assert_eq!(page.tracks[0].artist.as_deref(), Some("Ari"));
    assert_eq!(page.tracks[0].duration_seconds, Some(170));
    assert_eq!(page.continuation.as_deref(), Some("mixed-page-2"));
}

#[test]
fn parses_legacy_and_append_continuation_responses() {
    let legacy = json!({ "continuationContents": {"musicShelfContinuation": {
        "contents": [row("TestSong_03", "Second Page", json!([]))],
        "continuations": [{"nextContinuationData": {"continuation": "third-page"}}]
    }}});
    let modern = json!({
        "onResponseReceivedActions": [
            {"unrelatedAction": {}},
            {"appendContinuationItemsAction": {"continuationItems": [
                row("TestSong_04", "Last Page", json!([])),
                row("TestSong_04", "Duplicate", json!([]))
            ]}}
        ]
    });
    let legacy_page = parse_response(&legacy, SearchMode::Songs).unwrap();
    let modern_page = parse_response(&modern, SearchMode::Songs).unwrap();

    assert_eq!(legacy_page.tracks[0].video_id, "TestSong_03");
    assert_eq!(legacy_page.continuation.as_deref(), Some("third-page"));
    assert_eq!(modern_page.tracks.len(), 1);
    assert_eq!(modern_page.tracks[0].video_id, "TestSong_04");
    assert_eq!(modern_page.continuation, None);
}

#[test]
fn distinguishes_empty_results_from_unrecognized_responses() {
    let mut empty = initial(vec![]);
    empty["onResponseReceivedActions"] = json!([{"unrelatedAction": {}}]);

    assert!(
        parse_response(&empty, SearchMode::Mixed)
            .unwrap()
            .tracks
            .is_empty()
    );
    assert_eq!(
        parse_response(&json!({"error": {"code": 403}}), SearchMode::Mixed),
        Err(UnknownSearchResponse)
    );
    assert_eq!(
        parse_response(
            &initial(vec![json!({"musicShelfRenderer": {}})]),
            SearchMode::Mixed
        ),
        Err(UnknownSearchResponse)
    );
}

#[test]
fn skips_invalid_rows_and_handles_out_of_range_durations() {
    let response = initial(vec![shelf(vec![
        row("Invalid&id!", "Invalid id", json!([])),
        row("TestSong_01", " ", json!([])),
        row("TestSong_04", "Playable", json!([{"text": "2:66"}])),
    ])]);
    let page = parse_response(&response, SearchMode::Mixed).unwrap();

    assert_eq!(page.tracks.len(), 1);
    assert_eq!(page.tracks[0].duration_seconds, None);
    for invalid in ["4294967295:00", "2:5", "1:60:00", "1:00:00:00", "1:+1"] {
        assert_eq!(parse_duration(invalid), None);
    }
    assert_eq!(parse_duration(" 90:12 "), Some(5412));
}

#[test]
fn mixed_search_ignores_continuation_for_a_single_shelf() {
    let response = initial(vec![shelf(vec![
        row("TestSong_01", "One Song", json!([])),
        token_row("next-for-songs-only"),
    ])]);
    let page = parse_response(&response, SearchMode::Mixed).unwrap();

    assert_eq!(page.tracks.len(), 1);
    assert_eq!(page.continuation, None);
}

#[test]
fn excludes_podcast_episodes_even_when_returned_in_the_videos_shelf() {
    let mut episode = row("TestClip_02", "Podcast episode", json!([]));
    let watch = json!({
        "videoId": "TestClip_02",
        "watchEndpointMusicSupportedConfigs": {
            "watchEndpointMusicConfig": { "musicVideoType": "MUSIC_VIDEO_TYPE_PODCAST_EPISODE" }
        }
    });
    episode["musicResponsiveListItemRenderer"]["overlay"] = json!({
        "musicItemThumbnailOverlayRenderer": { "content": { "musicPlayButtonRenderer": {
            "playNavigationEndpoint": { "watchEndpoint": &watch }
        }}}
    });
    let card = json!({ "musicCardShelfRenderer": {
        "title": { "runs": [{"text": "Podcast card"}] },
        "onTap": { "watchEndpoint": &watch }
    }});
    let response = initial(vec![
        card,
        shelf(vec![episode, row("TestSong_01", "Music video", json!([]))]),
    ]);

    let page = parse_response(&response, SearchMode::Videos).unwrap();

    assert_eq!(page.tracks.len(), 1);
    assert_eq!(page.tracks[0].video_id, "TestSong_01");
}
