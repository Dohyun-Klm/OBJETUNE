use std::collections::HashSet;

use serde::Serialize;
use serde_json::Value;

use crate::{SearchTrack, UnknownSearchResponse, continuation, parse_duration, track};

#[derive(Debug, Serialize)]
pub struct WebSearchTrack {
    #[serde(flatten)]
    pub track: SearchTrack,
    pub search_priority: u8,
}

#[derive(Debug, Serialize)]
pub struct WebSearchPage {
    pub tracks: Vec<WebSearchTrack>,
    pub continuation: Option<String>,
}

pub(crate) fn parse_web_search(
    value: &Value,
    audio_first: bool,
) -> Result<WebSearchPage, UnknownSearchResponse> {
    let mut page = WebSearchPage {
        tracks: Vec::new(),
        continuation: None,
    };

    if let Some(sections) = value
        .pointer(
            "/contents/twoColumnSearchResultsRenderer/primaryContents/sectionListRenderer/contents",
        )
        .and_then(Value::as_array)
    {
        append_sections(&mut page, sections);
    } else {
        let mut has_continuation = false;
        for action in ["onResponseReceivedCommands", "onResponseReceivedActions"]
            .iter()
            .filter_map(|key| value[*key].as_array())
            .flatten()
        {
            if let Some(sections) = action
                .pointer("/appendContinuationItemsAction/continuationItems")
                .and_then(Value::as_array)
            {
                append_sections(&mut page, sections);
                has_continuation = true;
            }
        }
        if !has_continuation {
            return Err(UnknownSearchResponse);
        }
    }

    let mut seen = HashSet::new();
    page.tracks
        .retain(|row| seen.insert(row.track.video_id.clone()));
    if audio_first {
        page.tracks.sort_by_key(|row| row.search_priority);
    }
    Ok(page)
}

fn append_sections(page: &mut WebSearchPage, sections: &[Value]) {
    for section in sections {
        if let Some(rows) = section
            .pointer("/itemSectionRenderer/contents")
            .and_then(Value::as_array)
        {
            page.tracks.extend(rows.iter().filter_map(parse_video));
        } else {
            page.tracks.extend(parse_video(section));
        }
    }
    if let Some(token) = continuation(&Value::Null, sections) {
        page.continuation = Some(token.to_owned());
    }
}

fn parse_video(row: &Value) -> Option<WebSearchTrack> {
    let v = row.get("videoRenderer")?;
    let owner = joined_runs(&v["ownerText"]);
    let duration = v["lengthText"]["simpleText"]
        .as_str()
        .or_else(|| v.pointer("/lengthText/runs/0/text").and_then(Value::as_str))
        .and_then(parse_duration);
    let track = track(
        v.get("videoId")?,
        &v["title"],
        (!owner.trim().is_empty()).then(|| owner.trim().to_owned()),
        v.pointer("/thumbnail/thumbnails"),
        duration,
    )?;

    let search_priority = media_priority(v, &track.title, &owner);
    Some(WebSearchTrack {
        track,
        search_priority,
    })
}

fn joined_runs(node: &Value) -> String {
    node["runs"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|run| run["text"].as_str())
        .collect()
}

fn media_priority(video: &Value, title: &str, owner: &str) -> u8 {
    let title = title.to_lowercase();
    let styles = video["ownerBadges"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|badge| badge["metadataBadgeRenderer"]["style"].as_str());
    let artist_badge = styles
        .clone()
        .any(|style| style == "BADGE_STYLE_TYPE_VERIFIED_ARTIST");
    let publisher_badge = artist_badge
        || styles
            .clone()
            .any(|style| style == "BADGE_STYLE_TYPE_VERIFIED");
    let topic_channel = owner.trim_end().to_lowercase().ends_with(" - topic");
    let distributor_credit = video["detailedMetadataSnippets"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|item| joined_runs(&item["snippetText"]).to_lowercase())
        .any(|text| text.trim_start().starts_with("provided to youtube by"));
    let alternate = title.split(|c: char| !c.is_alphanumeric()).any(|word| {
        matches!(
            word,
            "lyrics"
                | "lyric"
                | "cover"
                | "karaoke"
                | "reaction"
                | "live"
                | "가사"
                | "커버"
                | "노래방"
                | "라이브"
                | "직캠"
                | "カバー"
        )
    });

    if (publisher_badge && title.contains("official audio"))
        || (distributor_credit && (topic_channel || artist_badge) && !alternate)
    {
        0
    } else if !alternate
        && (artist_badge || (publisher_badge && title.contains("official music video")))
    {
        1
    } else {
        2
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn video(id: &str, title: &str, owner: &str, badge: &str, description: &str) -> Value {
        json!({
            "videoRenderer": {
                "videoId": id,
                "title": {"runs": [{"text": title}]},
                "ownerText": {"runs": [{"text": owner}]},
                "ownerBadges": [{"metadataBadgeRenderer": {"style": badge}}],
                "thumbnail": {"thumbnails": [{"url": "https://i.ytimg.com/cover.jpg", "width": 480}]},
                "lengthText": {"simpleText": "3:18"},
                "detailedMetadataSnippets": [{"snippetText": {"runs": [{"text": description}]}}]
            }
        })
    }

    #[test]
    fn official_audio_leads_and_unverified_official_titles_are_not_promoted() {
        let lyrics = video(
            "TestSong_01",
            "Song / Lyrics",
            "Lyrics channel",
            "BADGE_STYLE_TYPE_VERIFIED",
            "",
        );
        let official = video(
            "TestSong_02",
            "Song (Official Audio)",
            "Artist",
            "BADGE_STYLE_TYPE_VERIFIED_ARTIST",
            "",
        );
        let topic = video(
            "TestSong_03",
            "노래",
            "Artist - Topic",
            "",
            "Provided to YouTube by Music Label",
        );
        let fake = video(
            "TestSong_04",
            "Song (Official Audio)",
            "Fan Channel",
            "",
            "",
        );
        let mv = video(
            "TestSong_05",
            "Song (Official Music Video)",
            "Label",
            "BADGE_STYLE_TYPE_VERIFIED",
            "",
        );
        let page = json!({"contents": {"twoColumnSearchResultsRenderer": {"primaryContents": {
            "sectionListRenderer": {"contents": [
                {"itemSectionRenderer": {"contents": [lyrics, fake, mv, topic.clone(), official, topic]}},
                {"continuationItemRenderer": {"continuationEndpoint": {"continuationCommand": {"token": "mock-next"}}}}
            ]}
        }}}});
        let sorted = parse_web_search(&page, true).unwrap();
        let ordered = parse_web_search(&page, false).unwrap();
        assert_eq!(
            sorted
                .tracks
                .iter()
                .map(|row| row.track.video_id.as_str())
                .collect::<Vec<_>>(),
            [
                "TestSong_03",
                "TestSong_02",
                "TestSong_05",
                "TestSong_01",
                "TestSong_04"
            ]
        );
        assert_eq!(ordered.tracks[0].track.video_id, "TestSong_01");
        assert_eq!(sorted.tracks[0].track.duration_seconds, Some(198));
        assert_eq!(sorted.continuation.as_deref(), Some("mock-next"));
    }

    #[test]
    fn page_append_keeps_the_new_videos_and_ignores_unrecognized_responses() {
        let page = json!({"onResponseReceivedCommands": [{"appendContinuationItemsAction": {
            "continuationItems": [{"itemSectionRenderer": {"contents": [
                video("TestSong_01", "Artist - Song", "Artist", "", "")
            ]}}]
        }}]});
        let result = parse_web_search(&page, true).unwrap();
        assert_eq!(result.tracks[0].track.artist.as_deref(), Some("Artist"));
        assert_eq!(result.continuation, None);
        assert!(parse_web_search(&json!({"error": {}}), true).is_err());
    }
}
