use std::{env, error::Error, time::Instant};

use objetune_innertube::{SearchClient, SearchMode};

#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), Box<dyn Error>> {
    let mut args = env::args().skip(1);
    let mode = match args.next().as_deref() {
        Some("mixed") => SearchMode::Mixed,
        Some("songs") => SearchMode::Songs,
        Some("videos") => SearchMode::Videos,
        _ => return Err("usage: search_probe <mixed|songs|videos> <query>".into()),
    };
    let query = args.collect::<Vec<_>>().join(" ");
    let client = SearchClient::new()?;
    let started = Instant::now();
    let page = client
        .search(&query, mode)
        .await
        .map_err(|error| error.to_string())?;
    println!(
        "{mode:?}: {} tracks, continuation={}, {} ms",
        page.tracks.len(),
        page.continuation.is_some(),
        started.elapsed().as_millis()
    );
    for track in page.tracks.iter().take(5) {
        println!(
            "{} | {} | {} | duration={:?} | has_thumbnail={}",
            track.video_id,
            track.title,
            track.artist.as_deref().unwrap_or("-"),
            track.duration_seconds,
            track.thumbnail.is_some()
        );
    }

    Ok(())
}
