//! SQLite 데이터베이스 저장소
//! 로컬 메타데이터 및 사용자 컬렉션 관리

use rusqlite::{Connection, Result as SqlResult, TransactionBehavior, params};
use serde::{Serialize, Deserialize};
use std::sync::Mutex;
use once_cell::sync::Lazy;
use std::time::{SystemTime, UNIX_EPOCH};

pub static DB_CONNECTION: Lazy<Mutex<Option<Connection>>> = Lazy::new(|| Mutex::new(None));
const DEMO_LIBRARY: &str = include_str!("demo_library.sql");

/// 트랙 모델
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Track {
    pub id: String,
    pub platform: String,
    pub platform_id: String,
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub duration: u32,
    pub thumbnail: Option<String>,
    pub url: Option<String>,
    pub embed_url: String,
    pub cover_art_url: Option<String>,
    pub added_at: i64,
    pub updated_at: i64,
}

impl Track {
    pub fn from_parts(
        platform: &str,
        platform_id: &str,
        title: String,
        artist: String,
        embed_url: String,
        duration: u32,
        thumbnail: Option<String>,
        url: Option<String>,
        cover_art_url: Option<String>,
        album: Option<String>,
    ) -> Self {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64;
        
        let id = format!("{}-{}", platform, platform_id);
        
        Track {
            id,
            platform: platform.to_string(),
            platform_id: platform_id.to_string(),
            title,
            artist,
            album,
            duration,
            thumbnail,
            url,
            embed_url,
            cover_art_url,
            added_at: now,
            updated_at: now,
        }
    }
}

/// 플레이리스트 모델
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Playlist {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub cover_image: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

impl Playlist {
    pub fn new(name: String) -> Self {
        use std::sync::atomic::{AtomicU64, Ordering};
        static SEQUENCE: AtomicU64 = AtomicU64::new(0);

        let time = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
        let now = time.as_secs() as i64;
        let id = format!("playlist-{}-{}-{}", time.as_nanos(), std::process::id(), SEQUENCE.fetch_add(1, Ordering::Relaxed));
        
        Playlist {
            id,
            name,
            description: None,
            cover_image: None,
            created_at: now,
            updated_at: now,
        }
    }
}

/// 히스토리 엔트리 모델
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistoryEntry {
    pub track_id: String,
    pub played_at: i64,
}

/// 설정 모델
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Setting {
    pub key: String,
    pub value: String,
    pub updated_at: i64,
}

/// 데이터베이스 초기화 및 스키마 생성
pub fn init_database(db_path: &str) -> SqlResult<()> {
    let mut connection = Connection::open(db_path)?;
    initialize_schema(&mut connection, DEMO_LIBRARY)?;
    *DB_CONNECTION.lock().unwrap() = Some(connection);
    Ok(())
}

fn initialize_schema(connection: &mut Connection, demo_library: &str) -> SqlResult<()> {
    
    // 외장 키 제약조건 활성화
    connection.execute("PRAGMA foreign_keys = ON;", [])?;
    let conn = connection.transaction_with_behavior(TransactionBehavior::Immediate)?;
    
    // 스키마 버전 테이블
    conn.execute(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            applied_at INTEGER NOT NULL
        )",
        [],
    )?;
    
    // 현재 스키마 버전 (0.1.0 기준)
    let fresh_library = !schema_exists(&conn)?;
    if fresh_library {
        conn.execute("INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?1)", 
            params![current_timestamp()])?;
    }
    
    // Track 테이블
    conn.execute(
        "CREATE TABLE IF NOT EXISTS tracks (
            id TEXT PRIMARY KEY,
            platform TEXT NOT NULL,
            platform_id TEXT NOT NULL,
            title TEXT NOT NULL,
            artist TEXT NOT NULL,
            album TEXT,
            duration INTEGER NOT NULL,
            thumbnail TEXT,
            url TEXT,
            embed_url TEXT NOT NULL,
            cover_art_url TEXT,
            added_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        )",
        [],
    )?;
    
    // Playlist 테이블
    conn.execute(
        "CREATE TABLE IF NOT EXISTS playlists (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT,
            cover_image TEXT,
            is_folder INTEGER DEFAULT 0,
            parent_id INTEGER,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        )",
        [],
    )?;
    
    // PlaylistTrack 테이블 (플레이리스트의 트랙 관계)
    conn.execute(
        "CREATE TABLE IF NOT EXISTS playlist_tracks (
            playlist_id TEXT NOT NULL,
            track_id TEXT NOT NULL,
            position INTEGER NOT NULL,
            added_at INTEGER NOT NULL,
            PRIMARY KEY (playlist_id, track_id),
            FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
            FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
        )",
        [],
    )?;
    
    conn.execute(
        "CREATE TABLE IF NOT EXISTS soundcloud_collections (
            id TEXT PRIMARY KEY,
            payload TEXT NOT NULL
        )",
        [],
    )?;

    // Favorites 테이블
    conn.execute(
        "CREATE TABLE IF NOT EXISTS favorites (
            track_id TEXT PRIMARY KEY,
            created_at INTEGER NOT NULL,
            FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
        )",
        [],
    )?;
    
    // History 테이블
    conn.execute(
        "CREATE TABLE IF NOT EXISTS history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            track_id TEXT NOT NULL,
            played_at INTEGER NOT NULL,
            FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
        )",
        [],
    )?;
    
    // Settings 테이블
    conn.execute(
        "CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at INTEGER NOT NULL
        )",
        [],
    )?;
    
    // Queue 테이블 (세션별 임시 대기열)
    conn.execute(
        "CREATE TABLE IF NOT EXISTS queue (
            position INTEGER PRIMARY KEY,
            track_id TEXT NOT NULL,
            added_at INTEGER NOT NULL,
            FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
        )",
        [],
    )?;
    
    // 인덱스 생성
    conn.execute("CREATE INDEX IF NOT EXISTS idx_tracks_platform ON tracks(platform)", [])?;
    conn.execute("CREATE INDEX IF NOT EXISTS idx_tracks_artist ON tracks(artist)", [])?;
    conn.execute("CREATE INDEX IF NOT EXISTS idx_history_played_at ON history(played_at DESC)", [])?;
    conn.execute("CREATE INDEX IF NOT EXISTS idx_playlist_tracks_position ON playlist_tracks(playlist_id, position)", [])?;
    conn.execute("CREATE INDEX IF NOT EXISTS idx_favorites_created_at ON favorites(created_at DESC)", [])?;
    
    // Older imports stored direct SoundCloud links with no album metadata.
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS registered_soundcloud_tracks (
            track_id TEXT PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE
        );
        INSERT OR IGNORE INTO registered_soundcloud_tracks (track_id)
            SELECT id FROM tracks
            WHERE platform = 'soundcloud' AND url LIKE 'https://soundcloud.com/%'
                AND trim(COALESCE(album, '')) = ''
                AND NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = 2);",
    )?;
    conn.execute("INSERT OR IGNORE INTO schema_migrations VALUES (2, ?1)", [current_timestamp()])?;

    // Use the schema's first creation so deleted demo entries stay deleted.
    if fresh_library {
        conn.execute_batch(demo_library)?;
    }
    conn.commit()
}

fn schema_exists(conn: &Connection) -> SqlResult<bool> {
    let found: i64 = conn.query_row(
        "SELECT COUNT(*) FROM schema_migrations WHERE version >= 1",
        [],
        |row| row.get(0),
    )?;
    Ok(found > 0)
}

fn current_timestamp() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;
    use std::fs;

    #[test]
    fn test_track_id_generation() {
        let track = Track::from_parts(
            "youtube",
            "dQw4w9WgXcQ",
            "Test Track".to_string(),
            "Test Artist".to_string(),
            "https://www.youtube.com/embed/dQw4w9WgXcQ".to_string(),
            180,
            None,
            None,
            None,
            None,
        );
        
        assert_eq!(track.id, "youtube-dQw4w9WgXcQ");
        assert_eq!(track.platform, "youtube");
        assert_eq!(track.platform_id, "dQw4w9WgXcQ");
    }

    #[test]
    fn test_playlist_id_generation() {
        let playlist = Playlist::new("Test Playlist".to_string());
        
        assert!(playlist.id.starts_with("playlist-"));
        assert_eq!(playlist.name, "Test Playlist");
    }

    #[test]
    fn demo_library_is_added_only_on_first_initialization() {
        fn count(connection: &Connection, table: &str) -> i64 {
            connection.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |row| row.get(0)).unwrap()
        }

        let mut fresh = Connection::open_in_memory().unwrap();
        initialize_schema(&mut fresh, DEMO_LIBRARY).unwrap();
        assert_eq!(count(&fresh, "playlists"), 2);
        assert_eq!(count(&fresh, "playlist_tracks"), 10);
        assert_eq!(count(&fresh, "registered_soundcloud_tracks"), 4);
        assert_eq!(count(&fresh, "soundcloud_collections"), 2);

        fresh.execute_batch("DELETE FROM playlists; DELETE FROM registered_soundcloud_tracks; DELETE FROM soundcloud_collections;").unwrap();
        initialize_schema(&mut fresh, DEMO_LIBRARY).unwrap();
        assert_eq!(count(&fresh, "playlists"), 0);
        assert_eq!(count(&fresh, "registered_soundcloud_tracks"), 0);
        assert_eq!(count(&fresh, "soundcloud_collections"), 0);

        let mut existing = Connection::open_in_memory().unwrap();
        initialize_schema(&mut existing, "").unwrap();
        existing.execute("INSERT INTO playlists (id, name, created_at, updated_at) VALUES ('existing', 'My playlist', 1, 1)", []).unwrap();
        initialize_schema(&mut existing, DEMO_LIBRARY).unwrap();
        assert_eq!(count(&existing, "playlists"), 1);
        assert_eq!(count(&existing, "registered_soundcloud_tracks"), 0);
        assert_eq!(count(&existing, "soundcloud_collections"), 0);
    }

    #[test]
    fn failed_demo_import_rolls_back_and_can_be_retried() {
        let mut connection = Connection::open_in_memory().unwrap();
        let invalid = format!("{DEMO_LIBRARY}\nINSERT INTO missing_table VALUES (1);");
        assert!(initialize_schema(&mut connection, &invalid).is_err());
        initialize_schema(&mut connection, DEMO_LIBRARY).unwrap();
        let playlists: i64 = connection.query_row("SELECT COUNT(*) FROM playlists", [], |row| row.get(0)).unwrap();
        assert_eq!(playlists, 2);
    }

    #[test]
    fn test_local_library_persists_lists_and_migrates_soundcloud_once() {
        let db_path = env::temp_dir().join(format!("objetune-local-library-{}.sqlite", std::process::id()));
        let mut connection = Connection::open(&db_path).unwrap();
        initialize_schema(&mut connection, "").unwrap();
        *DB_CONNECTION.lock().unwrap() = Some(connection);
        let album = serde_json::json!({
            "id": "https://soundcloud.com/user/sets/album",
            "kind": "album", "title": "Album", "thumbnail": null,
            "tracks": [{"id": "sc-first", "title": "First", "artist": "Artist", "platform": "soundcloud"},
                       {"id": "sc-second", "title": "Second", "artist": "Artist", "platform": "soundcloud"}]
        });
        assert_eq!(crate::get_soundcloud_collections(vec![album.clone()]).unwrap(), vec![album.clone()]);
        let mut refreshed = album.clone();
        refreshed["title"] = "Updated album".into();
        crate::save_soundcloud_collection(refreshed.clone()).unwrap();

        tauri::async_runtime::block_on(async {
            let list = crate::create_playlist(crate::CreatePlaylistRequest {
                name: " Test list ".to_owned(), description: None, cover_image: None,
            }, None).await.unwrap();
            assert_eq!(list.name, "Test list");
            let make_track = |platform_id: &str| crate::create_track(crate::CreateTrackRequest {
                platform: "youtube".to_owned(), platform_id: platform_id.to_owned(),
                title: platform_id.to_owned(), artist: "Artist".to_owned(), duration: 125,
                thumbnail: None, url: None, embed_url: "https://www.youtube.com/embed/example".to_owned(),
                cover_art_url: None, album: None,
            }, None);
            let first = make_track("first").await.unwrap();
            let second = make_track("second").await.unwrap();
            crate::add_track_to_playlist(list.id.clone(), second.id.clone()).await.unwrap();
            crate::add_track_to_playlist(list.id.clone(), first.id.clone()).await.unwrap();
            crate::add_track_to_playlist(list.id.clone(), second.id.clone()).await.unwrap();
            assert!(crate::move_playlist_track(list.id.clone(), first.id.clone(), "missing".into()).is_err());
            crate::move_playlist_track(list.id.clone(), first.id.clone(), second.id.clone()).unwrap();

            let sc_track = |platform_id: &str, album: Option<&str>| crate::CreateTrackRequest {
                platform: "soundcloud".to_owned(), platform_id: platform_id.to_owned(),
                title: platform_id.to_owned(), artist: "Artist".to_owned(), duration: 125,
                thumbnail: None, url: Some(format!("https://soundcloud.com/user/{platform_id}")),
                embed_url: "https://w.soundcloud.com/player/".to_owned(), cover_art_url: None,
                album: album.map(str::to_owned),
            };
            crate::create_track(sc_track("direct", None), None).await.unwrap();
            crate::create_track(sc_track("album-track", Some("An album")), None).await.unwrap();
            let registered_track = crate::create_track(sc_track("registered", None), Some(true)).await.unwrap();
            crate::create_track(sc_track("registered", Some("Later album metadata")), None).await.unwrap();
            {
                let guard = DB_CONNECTION.lock().unwrap();
                guard.as_ref().unwrap().execute("DELETE FROM schema_migrations WHERE version = 2", []).unwrap();
            }
            DB_CONNECTION.lock().unwrap().take();
            init_database(&db_path.to_string_lossy()).unwrap();
            let actual = crate::get_soundcloud_collections(vec![album]).unwrap();
            assert_eq!(actual, vec![refreshed.clone()]);
            assert_eq!(crate::get_all_tracks(None).await.unwrap().len(), 5);
            let registered = crate::get_all_tracks(Some(true)).await.unwrap();
            assert_eq!(registered.len(), 2);
            assert!(registered.iter().any(|track| track.platform_id == "direct"));
            assert!(registered.iter().any(|track| track.platform_id == "registered"));
            let tracks = crate::get_playlist_tracks(list.id.clone()).await.unwrap();
            assert_eq!(tracks.into_iter().map(|track| track.id).collect::<Vec<_>>(), [first.id.clone(), second.id.clone()]);
            crate::remove_track_from_playlist(list.id.clone(), second.id).await.unwrap();
            let tracks = crate::get_playlist_tracks(list.id.clone()).await.unwrap();
            assert_eq!(tracks.len(), 1);
            assert_eq!(tracks[0].id, first.id);
            let request = |id: &str| crate::CreateTrackRequest {
                platform: "youtube".to_owned(), platform_id: id.to_owned(), title: id.to_owned(),
                artist: "Artist".to_owned(), duration: 125, thumbnail: None, url: None,
                embed_url: "https://www.youtube.com/embed/example".to_owned(), cover_art_url: None, album: None,
            };
            assert!(crate::add_tracks_to_playlist(list.id.clone(), vec![request("rollback"), request("")]).is_err());
            assert!(!crate::get_all_tracks(None).await.unwrap().iter().any(|track| track.platform_id == "rollback"));
            let added = crate::add_tracks_to_playlist(list.id.clone(), vec![request("first"), request("fourth"), request("third"), request("fourth")]).unwrap();
            assert_eq!(added, 2);
            DB_CONNECTION.lock().unwrap().take();
            init_database(&db_path.to_string_lossy()).unwrap();
            let tracks = crate::get_playlist_tracks(list.id.clone()).await.unwrap();
            assert_eq!(tracks.into_iter().map(|track| track.platform_id).collect::<Vec<_>>(), ["first", "fourth", "third"]);

            let queue_list = |name: &str| crate::CreatePlaylistRequest {
                name: name.to_owned(), description: None, cover_image: None,
            };
            assert!(crate::create_playlist(queue_list("Rollback"), Some(vec![request("first"), request("")])).await.is_err());
            assert_eq!(crate::get_playlists().await.unwrap().len(), 1);
            let saved = crate::create_playlist(queue_list("Queue"), Some(vec![request("third"), request("first"), request("fourth")])).await.unwrap();
            assert_eq!(saved.track_count, 3);
            crate::rename_playlist(saved.id.clone(), " Renamed queue ".into()).unwrap();
            let ordered = crate::get_playlist_tracks(saved.id.clone()).await.unwrap();
            assert_eq!(ordered.iter().map(|track| track.platform_id.as_str()).collect::<Vec<_>>(), ["third", "first", "fourth"]);
            let ids: Vec<_> = ordered.into_iter().map(|track| track.id).collect();
            let remaining = vec![ids[1].clone()];
            crate::replace_playlist_tracks(saved.id.clone(), ids.clone(), remaining.clone()).unwrap();
            assert!(crate::replace_playlist_tracks(saved.id.clone(), ids.clone(), vec![]).is_err());
            assert!(crate::replace_playlist_tracks(saved.id.clone(), remaining.clone(), vec!["missing".into()]).is_err());
            assert_eq!(crate::get_playlist_tracks(saved.id.clone()).await.unwrap()[0].id, ids[1]);
            crate::replace_playlist_tracks(saved.id.clone(), remaining, ids.clone()).unwrap();
            DB_CONNECTION.lock().unwrap().take();
            init_database(&db_path.to_string_lossy()).unwrap();
            assert!(crate::get_playlists().await.unwrap().iter().any(|list| list.id == saved.id && list.name == "Renamed queue"));
            let restored = crate::get_playlist_tracks(saved.id.clone()).await.unwrap();
            assert_eq!(restored.into_iter().map(|track| track.id).collect::<Vec<_>>(), ids);

            crate::add_track_to_playlist(list.id.clone(), registered_track.id.clone()).await.unwrap();
            crate::remove_soundcloud_registration(registered_track.id.clone(), false).unwrap();
            crate::remove_soundcloud_registration(refreshed["id"].as_str().unwrap().to_owned(), true).unwrap();
            DB_CONNECTION.lock().unwrap().take();
            init_database(&db_path.to_string_lossy()).unwrap();
            assert_eq!(crate::get_all_tracks(Some(true)).await.unwrap()[0].platform_id, "direct");
            assert_eq!(crate::get_all_tracks(Some(true)).await.unwrap().len(), 1);
            assert!(crate::get_soundcloud_collections(vec![]).unwrap().is_empty());
            assert!(crate::get_playlist_tracks(list.id.clone()).await.unwrap().iter().any(|track| track.id == registered_track.id));

            assert!(crate::delete_playlist(saved.id).await.unwrap());
            assert!(crate::delete_playlist(list.id.clone()).await.unwrap());
            DB_CONNECTION.lock().unwrap().take();
            init_database(&db_path.to_string_lossy()).unwrap();
            assert!(crate::get_playlists().await.unwrap().is_empty());
            assert!(crate::get_playlist_tracks(list.id).await.unwrap().is_empty());
            assert_eq!(crate::get_all_tracks(None).await.unwrap().len(), 7);
        });

        DB_CONNECTION.lock().unwrap().take();
        fs::remove_file(db_path).unwrap();
    }
}
