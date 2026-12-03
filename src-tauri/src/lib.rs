//! OBJETUNE Tauri 백엔드
//! Tauri 2 + Rust 핵심 로직 - SQLite 저장소와 데이터 관리

use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use once_cell::sync::Lazy;
use tauri::{Emitter, Manager};
use tauri_plugin_autostart::ManagerExt;

mod database;
use database::{Track, Playlist, init_database, DB_CONNECTION};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub mode: String,
}

// Track API 응답
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrackResponse {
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
    pub is_favorite: bool,
}

// Playlist API 응답
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlaylistResponse {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub cover_image: Option<String>,
    pub track_count: u32,
    pub created_at: i64,
    pub updated_at: i64,
    pub is_favorite: bool,
}

// Create Track 요청
#[derive(Debug, Clone, Deserialize)]
pub struct CreateTrackRequest {
    pub platform: String,
    pub platform_id: String,
    pub title: String,
    pub artist: String,
    pub duration: u32,
    pub thumbnail: Option<String>,
    pub url: Option<String>,
    pub embed_url: String,
    pub cover_art_url: Option<String>,
    pub album: Option<String>,
}

// Create Playlist 요청
#[derive(Debug, Clone, Deserialize)]
pub struct CreatePlaylistRequest {
    pub name: String,
    pub description: Option<String>,
    pub cover_image: Option<String>,
}

// Error 응답
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ErrorResponse {
    pub message: String,
}

// rusqlite::Error에서 ErrorResponse로 변환
impl From<rusqlite::Error> for ErrorResponse {
    fn from(err: rusqlite::Error) -> Self {
        ErrorResponse {
            message: format!("Database error: {}", err),
        }
    }
}

impl From<std::sync::PoisonError<std::sync::MutexGuard<'_, Option<rusqlite::Connection>>>> for ErrorResponse {
    fn from(err: std::sync::PoisonError<std::sync::MutexGuard<'_, Option<rusqlite::Connection>>>) -> Self {
        ErrorResponse {
            message: format!("Database lock error: {}", err),
        }
    }
}

#[tauri::command]
fn get_app_info() -> AppInfo {
    AppInfo {
        name: env!("CARGO_PKG_NAME").to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        mode: "library".to_string(),
    }
}

// 현재 앱 모드 상태 (library 또는 turntable)
static APP_MODE: Lazy<Mutex<String>> = Lazy::new(|| Mutex::new("library".to_string()));

#[tauri::command]
fn get_current_mode() -> String {
    APP_MODE.lock().unwrap().clone()
}

#[tauri::command]
fn enter_library_mode(app: tauri::AppHandle) -> Result<String, String> {
    let mut mode = APP_MODE.lock().unwrap();
    *mode = "library".to_string();
    drop(mode);
    // Frontend에 모드 변경 이벤트 발송
    let _ = app.emit("mode_change", "library");
    Ok("Library mode activated".to_string())
}

#[tauri::command]
fn enter_turntable_mode(app: tauri::AppHandle) -> Result<String, String> {
    let mut mode = APP_MODE.lock().unwrap();
    *mode = "turntable".to_string();
    drop(mode);
    // Frontend에 모드 변경 이벤트 발송
    let _ = app.emit("mode_change", "turntable");
    Ok("Turntable mode activated".to_string())
}

#[tauri::command]
fn set_mode(app: tauri::AppHandle, mode: String) -> Result<bool, String> {
    if mode != "library" && mode != "turntable" {
        return Err("Invalid mode".to_string());
    }
    let mut app_mode = APP_MODE.lock().unwrap();
    *app_mode = mode.clone();
    drop(app_mode);
    let _ = app.emit("mode_change", mode);
    Ok(true)
}

// ============================================
// Track 관리 API
// ============================================

#[tauri::command]
async fn create_track(req: CreateTrackRequest, register_soundcloud: Option<bool>) -> Result<TrackResponse, ErrorResponse> {
    let mut guard = DB_CONNECTION.lock()?;
    let conn = guard.as_mut().ok_or_else(|| ErrorResponse { message: "Database not initialized".into() })?;
    if !register_soundcloud.unwrap_or(false) {
        return save_track(conn, req);
    }
    if req.platform != "soundcloud" || !req.url.as_deref().is_some_and(|url| url.starts_with("https://soundcloud.com/")) {
        return Err(ErrorResponse { message: "등록할 SoundCloud 곡 주소가 올바르지 않습니다.".into() });
    }
    let transaction = conn.transaction()?;
    let track = save_track(&transaction, req)?;
    transaction.execute("INSERT OR IGNORE INTO registered_soundcloud_tracks VALUES (?1)", [&track.id])?;
    transaction.commit()?;
    Ok(track)
}

fn save_track(conn: &rusqlite::Connection, req: CreateTrackRequest) -> Result<TrackResponse, ErrorResponse> {
    let track = Track::from_parts(
        &req.platform,
        &req.platform_id,
        req.title.clone(),
        req.artist.clone(),
        req.embed_url.clone(),
        req.duration,
        req.thumbnail,
        req.url,
        req.cover_art_url,
        req.album.clone(),
    );
    
    conn.execute(
        "INSERT INTO tracks
         (id, platform, platform_id, title, artist, album, duration, thumbnail, url, embed_url, cover_art_url, added_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)
         ON CONFLICT(id) DO UPDATE SET title = excluded.title, artist = excluded.artist,
         album = excluded.album, duration = excluded.duration, thumbnail = excluded.thumbnail,
         url = excluded.url, embed_url = excluded.embed_url, cover_art_url = excluded.cover_art_url,
         updated_at = excluded.updated_at",
        rusqlite::params![
            &track.id,
            &track.platform,
            &track.platform_id,
            &track.title,
            &track.artist,
            &track.album,
            track.duration as i64,
            &track.thumbnail,
            &track.url,
            &track.embed_url,
            &track.cover_art_url,
            track.added_at,
            track.updated_at,
        ],
    ).map_err(|e| ErrorResponse { 
        message: format!("Failed to create track: {}", e) 
    })?;
    
    Ok(TrackResponse {
        id: track.id,
        platform: track.platform,
        platform_id: track.platform_id,
        title: track.title,
        artist: track.artist,
        album: track.album,
        duration: track.duration,
        thumbnail: track.thumbnail,
        url: track.url,
        embed_url: track.embed_url,
        cover_art_url: track.cover_art_url,
        added_at: track.added_at,
        is_favorite: false,
    })
}

#[tauri::command]
async fn get_track(track_id: String) -> Result<TrackResponse, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    conn.query_row(
        "SELECT id, platform, platform_id, title, artist, album, duration, thumbnail, url, embed_url, cover_art_url, added_at,
                EXISTS(SELECT 1 FROM favorites WHERE track_id = id) as is_favorite
         FROM tracks WHERE id = ?1",
        rusqlite::params![&track_id],
        |row| {
            Ok(TrackResponse {
                id: row.get(0)?,
                platform: row.get(1)?,
                platform_id: row.get(2)?,
                title: row.get(3)?,
                artist: row.get(4)?,
                album: row.get(5)?,
                duration: row.get(6)?,
                thumbnail: row.get(7)?,
                url: row.get(8)?,
                embed_url: row.get(9)?,
                cover_art_url: row.get(10)?,
                added_at: row.get(11)?,
                is_favorite: row.get(12)?,
            })
        },
    ).map_err(|e| ErrorResponse { 
        message: format!("Track not found: {}", e) 
    })
}

#[tauri::command]
async fn get_all_tracks(registered_soundcloud: Option<bool>) -> Result<Vec<TrackResponse>, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    let mut stmt = conn.prepare(
        "SELECT id, platform, platform_id, title, artist, album, duration, thumbnail, url, embed_url, cover_art_url, added_at,
                EXISTS(SELECT 1 FROM favorites WHERE track_id = id) as is_favorite
         FROM tracks
         WHERE ?1 = 0 OR id IN (SELECT track_id FROM registered_soundcloud_tracks)
         ORDER BY added_at DESC"
    )?;
    
    let track_iter = stmt.query_map([registered_soundcloud.unwrap_or(false)], |row| {
        Ok(TrackResponse {
            id: row.get(0)?,
            platform: row.get(1)?,
            platform_id: row.get(2)?,
            title: row.get(3)?,
            artist: row.get(4)?,
            album: row.get(5)?,
            duration: row.get(6)?,
            thumbnail: row.get(7)?,
            url: row.get(8)?,
            embed_url: row.get(9)?,
            cover_art_url: row.get(10)?,
            added_at: row.get(11)?,
            is_favorite: row.get(12)?,
        })
    })?;
    
    let tracks: Result<Vec<_>, _> = track_iter.collect();
    tracks.map_err(|e| ErrorResponse { 
        message: format!("Failed to get tracks: {}", e) 
    })
}

// ============================================
// Playlist 관리 API
// ============================================

#[tauri::command]
async fn create_playlist(
    req: CreatePlaylistRequest,
    tracks: Option<Vec<CreateTrackRequest>>,
) -> Result<PlaylistResponse, ErrorResponse> {
    let mut guard = DB_CONNECTION.lock()?;
    let conn = guard.as_mut().ok_or_else(|| ErrorResponse { message: "Database not initialized".into() })?;
    let transaction = conn.transaction()?;

    let name = req.name.trim();
    if name.is_empty() {
        return Err(ErrorResponse { message: "플레이리스트 이름을 입력해 주세요.".into() });
    }
    let playlist = Playlist::new(name.to_owned());
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    
    transaction.execute(
        "INSERT INTO playlists (id, name, description, cover_image, is_folder, parent_id, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, 0, NULL, ?5, ?6)",
        rusqlite::params![
            &playlist.id,
            &playlist.name,
            &req.description,
            &req.cover_image,
            now,
            now,
        ],
    ).map_err(|e| ErrorResponse { 
        message: format!("Failed to create playlist: {}", e) 
    })?;
    
    let track_count = match tracks {
        Some(tracks) => save_playlist_tracks(&transaction, &playlist.id, tracks)? as u32,
        None => 0,
    };
    transaction.commit()?;

    Ok(PlaylistResponse {
        id: playlist.id,
        name: playlist.name,
        description: req.description,
        cover_image: req.cover_image,
        track_count,
        created_at: now,
        updated_at: now,
        is_favorite: false,
    })
}

#[tauri::command]
async fn get_playlists() -> Result<Vec<PlaylistResponse>, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    let mut stmt = conn.prepare(
        "SELECT id, name, description, cover_image, created_at, updated_at 
         FROM playlists ORDER BY created_at DESC"
    )?;
    
    let playlist_iter = stmt.query_map(rusqlite::params![], |row| {
        Ok(PlaylistResponse {
            id: row.get(0)?,
            name: row.get(1)?,
            description: row.get(2)?,
            cover_image: row.get(3)?,
            track_count: 0,
            created_at: row.get(4)?,
            updated_at: row.get(5)?,
            is_favorite: false,
        })
    })?;
    
    let playlists: Result<Vec<_>, _> = playlist_iter.collect();
    playlists.map_err(|e| ErrorResponse { 
        message: format!("Failed to get playlists: {}", e) 
    })
}

// ============================================
// Favorite 관리 API
// ============================================

#[tauri::command]
async fn add_favorite(track_id: String) -> Result<bool, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    let track_exists: i64 = conn.query_row(
        "SELECT 1 FROM tracks WHERE id = ?1",
        rusqlite::params![&track_id],
        |row| row.get(0),
    )?;
    
    if track_exists == 0 {
        return Err(ErrorResponse { 
            message: "Track not found".to_string() 
        });
    }
    
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    
    conn.execute(
        "INSERT OR IGNORE INTO favorites (track_id, created_at) VALUES (?1, ?2)",
        rusqlite::params![&track_id, now],
    ).map_err(|e| ErrorResponse { 
        message: format!("Failed to add favorite: {}", e) 
    })?;
    
    Ok(true)
}

#[tauri::command]
async fn remove_favorite(track_id: String) -> Result<bool, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    conn.execute(
        "DELETE FROM favorites WHERE track_id = ?1",
        rusqlite::params![&track_id],
    ).map_err(|e| ErrorResponse { 
        message: format!("Failed to remove favorite: {}", e) 
    })?;
    
    Ok(true)
}

#[tauri::command]
async fn get_favorites() -> Result<Vec<TrackResponse>, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    let mut stmt = conn.prepare(
        "SELECT t.id, t.platform, t.platform_id, t.title, t.artist, t.album, t.duration, t.thumbnail, t.url, t.embed_url, t.cover_art_url, t.added_at,
                (SELECT 1 FROM favorites WHERE track_id = t.id) as is_favorite
         FROM tracks t
         INNER JOIN favorites f ON t.id = f.track_id
         ORDER BY f.created_at DESC"
    )?;
    
    let track_iter = stmt.query_map(rusqlite::params![], |row| {
        Ok(TrackResponse {
            id: row.get(0)?,
            platform: row.get(1)?,
            platform_id: row.get(2)?,
            title: row.get(3)?,
            artist: row.get(4)?,
            album: row.get(5)?,
            duration: row.get(6)?,
            thumbnail: row.get(7)?,
            url: row.get(8)?,
            embed_url: row.get(9)?,
            cover_art_url: row.get(10)?,
            added_at: row.get(11)?,
            is_favorite: true,
        })
    })?;
    
    let tracks: Result<Vec<_>, _> = track_iter.collect();
    tracks.map_err(|e| ErrorResponse { 
        message: format!("Failed to get favorites: {}", e) 
    })
}

// ============================================
// History 관리 API
// ============================================

#[tauri::command]
async fn add_to_history(track_id: String) -> Result<bool, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    let track_exists: i64 = conn.query_row(
        "SELECT 1 FROM tracks WHERE id = ?1",
        rusqlite::params![&track_id],
        |row| row.get(0),
    )?;
    
    if track_exists == 0 {
        return Err(ErrorResponse { 
            message: "Track not found".to_string() 
        });
    }
    
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    
    conn.execute(
        "INSERT INTO history (track_id, played_at) VALUES (?1, ?2)",
        rusqlite::params![&track_id, now],
    ).map_err(|e| ErrorResponse { 
        message: format!("Failed to add to history: {}", e) 
    })?;
    
    conn.execute(
        "DELETE FROM history WHERE id NOT IN (
            SELECT id FROM history ORDER BY played_at DESC LIMIT 100
        )",
        [],
    ).ok();
    
    Ok(true)
}

#[tauri::command]
async fn get_history(limit: Option<u32>) -> Result<Vec<TrackResponse>, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    let limit_val = limit.unwrap_or(50).min(100) as i64;
    
    let mut stmt = conn.prepare(
        "SELECT t.id, t.platform, t.platform_id, t.title, t.artist, t.album, t.duration, t.thumbnail, t.url, t.embed_url, t.cover_art_url, t.added_at,
                (SELECT 1 FROM favorites WHERE track_id = t.id) as is_favorite
         FROM tracks t
         INNER JOIN history h ON t.id = h.track_id
         ORDER BY h.played_at DESC
         LIMIT ?"
    )?;
    
    let track_iter = stmt.query_map(rusqlite::params![limit_val], |row| {
        Ok(TrackResponse {
            id: row.get(0)?,
            platform: row.get(1)?,
            platform_id: row.get(2)?,
            title: row.get(3)?,
            artist: row.get(4)?,
            album: row.get(5)?,
            duration: row.get(6)?,
            thumbnail: row.get(7)?,
            url: row.get(8)?,
            embed_url: row.get(9)?,
            cover_art_url: row.get(10)?,
            added_at: row.get(11)?,
            is_favorite: row.get(12)?,
        })
    })?;
    
    let tracks: Result<Vec<_>, _> = track_iter.collect();
    tracks.map_err(|e| ErrorResponse { 
        message: format!("Failed to get history: {}", e) 
    })
}

// ============================================
// Track by Platform API
// ============================================

#[tauri::command]
async fn get_tracks_by_platform(platform: String) -> Result<Vec<TrackResponse>, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    let mut stmt = conn.prepare(
        "SELECT id, platform, platform_id, title, artist, album, duration, thumbnail, url, embed_url, cover_art_url, added_at,
                (SELECT 1 FROM favorites WHERE track_id = id) as is_favorite
         FROM tracks WHERE platform = ?1
         ORDER BY added_at DESC"
    )?;
    
    let track_iter = stmt.query_map(rusqlite::params![&platform], |row| {
        Ok(TrackResponse {
            id: row.get(0)?,
            platform: row.get(1)?,
            platform_id: row.get(2)?,
            title: row.get(3)?,
            artist: row.get(4)?,
            album: row.get(5)?,
            duration: row.get(6)?,
            thumbnail: row.get(7)?,
            url: row.get(8)?,
            embed_url: row.get(9)?,
            cover_art_url: row.get(10)?,
            added_at: row.get(11)?,
            is_favorite: row.get(12)?,
        })
    })?;
    
    let tracks: Result<Vec<_>, _> = track_iter.collect();
    tracks.map_err(|e| ErrorResponse { 
        message: format!("Failed to get tracks: {}", e) 
    })
}

// ============================================
// Playlist Track Management
// ============================================

#[tauri::command]
async fn get_playlist_tracks(playlist_id: String) -> Result<Vec<TrackResponse>, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    let mut stmt = conn.prepare(
        "SELECT t.id, t.platform, t.platform_id, t.title, t.artist, t.album, t.duration, t.thumbnail, t.url, t.embed_url, t.cover_art_url, t.added_at,
                EXISTS(SELECT 1 FROM favorites WHERE track_id = t.id) as is_favorite
         FROM tracks t
         INNER JOIN playlist_tracks pt ON t.id = pt.track_id
         WHERE pt.playlist_id = ?1
         ORDER BY pt.position"
    )?;
    
    let track_iter = stmt.query_map(rusqlite::params![&playlist_id], |row| {
        Ok(TrackResponse {
            id: row.get(0)?,
            platform: row.get(1)?,
            platform_id: row.get(2)?,
            title: row.get(3)?,
            artist: row.get(4)?,
            album: row.get(5)?,
            duration: row.get(6)?,
            thumbnail: row.get(7)?,
            url: row.get(8)?,
            embed_url: row.get(9)?,
            cover_art_url: row.get(10)?,
            added_at: row.get(11)?,
            is_favorite: row.get(12)?,
        })
    })?;
    
    let tracks: Result<Vec<_>, _> = track_iter.collect();
    tracks.map_err(|e| ErrorResponse { 
        message: format!("Failed to get playlist tracks: {}", e) 
    })
}

#[tauri::command]
async fn add_track_to_playlist(playlist_id: String, track_id: String) -> Result<bool, ErrorResponse> {
    let guard = DB_CONNECTION.lock()?;
    let conn = guard.as_ref().ok_or_else(|| ErrorResponse { message: "Database not initialized".into() })?;
    append_to_playlist(conn, &playlist_id, &[track_id])?;
    Ok(true)
}

#[tauri::command]
fn add_tracks_to_playlist(playlist_id: String, tracks: Vec<CreateTrackRequest>) -> Result<usize, ErrorResponse> {
    let mut guard = DB_CONNECTION.lock()?;
    let conn = guard.as_mut().ok_or_else(|| ErrorResponse { message: "Database not initialized".into() })?;
    let transaction = conn.transaction()?;
    let added = save_playlist_tracks(&transaction, &playlist_id, tracks)?;
    transaction.commit()?;
    Ok(added)
}

fn save_playlist_tracks(
    conn: &rusqlite::Connection,
    playlist_id: &str,
    tracks: Vec<CreateTrackRequest>,
) -> Result<usize, ErrorResponse> {
    if tracks.is_empty() {
        return Err(ErrorResponse { message: "추가할 수 있는 곡을 찾지 못했습니다.".into() });
    }
    let mut ids = Vec::with_capacity(tracks.len());
    for req in tracks {
        if !matches!(req.platform.as_str(), "youtube" | "soundcloud")
            || req.platform_id.trim().is_empty() || req.platform_id == "unknown"
        {
            return Err(ErrorResponse { message: "곡 식별자가 올바르지 않습니다.".into() });
        }
        let id = format!("{}-{}", req.platform, req.platform_id);
        let exists: bool = conn.query_row(
            "SELECT EXISTS(SELECT 1 FROM tracks WHERE id = ?1)", [&id], |row| row.get(0),
        )?;
        if !exists {
            save_track(conn, req)?;
        }
        ids.push(id);
    }
    append_to_playlist(conn, playlist_id, &ids)
}

fn append_to_playlist(conn: &rusqlite::Connection, playlist_id: &str, ids: &[String]) -> Result<usize, ErrorResponse> {
    let exists: bool = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM playlists WHERE id = ?1)", [playlist_id], |row| row.get(0),
    )?;
    if !exists {
        return Err(ErrorResponse { message: "플레이리스트를 찾을 수 없습니다.".into() });
    }
    let next: i64 = conn.query_row(
        "SELECT COALESCE(MAX(position), 0) + 1 FROM playlist_tracks WHERE playlist_id = ?1",
        [playlist_id], |row| row.get(0),
    )?;
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_secs() as i64;
    let mut insert = conn.prepare(
        "INSERT INTO playlist_tracks (playlist_id, track_id, position, added_at) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(playlist_id, track_id) DO NOTHING",
    )?;
    let mut added = 0;
    for id in ids {
        added += insert.execute(rusqlite::params![playlist_id, id, next + added as i64, now])?;
    }
    Ok(added)
}

#[tauri::command]
fn move_playlist_track(playlist_id: String, source_id: String, target_id: String) -> Result<(), ErrorResponse> {
    if source_id == target_id {
        return Ok(());
    }
    let mut guard = DB_CONNECTION.lock()?;
    let conn = guard.as_mut().ok_or_else(|| ErrorResponse { message: "Database not initialized".into() })?;
    let transaction = conn.transaction()?;
    let mut ids = playlist_track_ids(&transaction, &playlist_id)?;
    let (Some(source), Some(target)) = (
        ids.iter().position(|id| id == &source_id),
        ids.iter().position(|id| id == &target_id),
    ) else {
        return Err(ErrorResponse { message: "이 목록에서 옮길 곡을 찾지 못했습니다.".into() });
    };
    let moved = ids.remove(source);
    ids.insert(target, moved);
    {
        let mut update = transaction.prepare(
            "UPDATE playlist_tracks SET position = ?1 WHERE playlist_id = ?2 AND track_id = ?3",
        )?;
        for (position, id) in ids.iter().enumerate() {
            update.execute(rusqlite::params![position as i64 + 1, &playlist_id, id])?;
        }
    }
    transaction.commit()?;
    Ok(())
}

fn playlist_track_ids(conn: &rusqlite::Connection, playlist_id: &str) -> Result<Vec<String>, rusqlite::Error> {
    let mut stmt = conn.prepare(
        "SELECT track_id FROM playlist_tracks WHERE playlist_id = ?1 ORDER BY position, track_id",
    )?;
    let rows = stmt.query_map([playlist_id], |row| row.get(0))?;
    rows.collect()
}

#[tauri::command]
fn rename_playlist(playlist_id: String, name: String) -> Result<(), ErrorResponse> {
    let name = name.trim();
    if name.is_empty() {
        return Err(ErrorResponse { message: "플레이리스트 이름을 입력해 주세요.".into() });
    }
    let guard = DB_CONNECTION.lock()?;
    let conn = guard.as_ref().ok_or_else(|| ErrorResponse { message: "Database not initialized".into() })?;
    if conn.execute(
        "UPDATE playlists SET name = ?1, updated_at = CAST(strftime('%s', 'now') AS INTEGER) WHERE id = ?2",
        rusqlite::params![name, playlist_id],
    )? == 0 {
        return Err(ErrorResponse { message: "플레이리스트를 찾을 수 없습니다.".into() });
    }
    Ok(())
}

#[tauri::command]
fn replace_playlist_tracks(
    playlist_id: String,
    expected_ids: Vec<String>,
    track_ids: Vec<String>,
) -> Result<(), ErrorResponse> {
    let mut guard = DB_CONNECTION.lock()?;
    let conn = guard.as_mut().ok_or_else(|| ErrorResponse { message: "Database not initialized".into() })?;
    let transaction = conn.transaction()?;
    if playlist_track_ids(&transaction, &playlist_id)? != expected_ids {
        return Err(ErrorResponse { message: "수록곡이 변경되었습니다. 목록을 다시 열어 주세요.".into() });
    }
    let selected: std::collections::HashSet<_> = track_ids.iter().collect();
    {
        let mut remove = transaction.prepare("DELETE FROM playlist_tracks WHERE playlist_id = ?1 AND track_id = ?2")?;
        for id in &expected_ids {
            if !selected.contains(id) {
                remove.execute(rusqlite::params![playlist_id, id])?;
            }
        }
    }
    append_to_playlist(&transaction, &playlist_id, &track_ids)?;
    {
        let mut update = transaction.prepare(
            "UPDATE playlist_tracks SET position = ?1 WHERE playlist_id = ?2 AND track_id = ?3",
        )?;
        for (position, id) in track_ids.iter().enumerate() {
            update.execute(rusqlite::params![position as i64 + 1, playlist_id, id])?;
        }
    }
    transaction.commit()?;
    Ok(())
}

#[tauri::command]
async fn remove_track_from_playlist(playlist_id: String, track_id: String) -> Result<bool, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    conn.execute(
        "DELETE FROM playlist_tracks WHERE playlist_id = ?1 AND track_id = ?2",
        rusqlite::params![&playlist_id, &track_id],
    )?;
    
    Ok(true)
}

#[tauri::command]
async fn delete_playlist(playlist_id: String) -> Result<bool, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    conn.execute("DELETE FROM playlists WHERE id = ?1", rusqlite::params![&playlist_id])?;
    
    Ok(true)
}

// ============================================
// History API - clear history
// ============================================

#[tauri::command]
async fn clear_history() -> Result<bool, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    conn.execute("DELETE FROM history", [])?;
    
    Ok(true)
}

// ============================================
// Settings API
// ============================================

#[tauri::command]
async fn get_setting(key: String) -> Result<Option<String>, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    conn.query_row(
        "SELECT value FROM settings WHERE key = ?1",
        rusqlite::params![&key],
        |row| row.get(0),
    ).optional().map_err(|e| ErrorResponse { 
        message: format!("Failed to get setting: {}", e) 
    })
}

#[tauri::command]
async fn set_setting(key: String, value: String) -> Result<bool, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    
    conn.execute(
        "INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3)",
        rusqlite::params![&key, &value, now],
    ).map_err(|e| ErrorResponse { 
        message: format!("Failed to set setting: {}", e) 
    })?;
    
    Ok(true)
}

// ============================================
// Queue API
// ============================================

#[tauri::command]
async fn get_queue() -> Result<Vec<TrackResponse>, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    let mut stmt = conn.prepare(
        "SELECT t.id, t.platform, t.platform_id, t.title, t.artist, t.album, t.duration, t.thumbnail, t.url, t.embed_url, t.cover_art_url, t.added_at,
                (SELECT 1 FROM favorites WHERE track_id = t.id) as is_favorite
         FROM tracks t
         INNER JOIN queue q ON t.id = q.track_id
         ORDER BY q.position"
    )?;
    
    let track_iter = stmt.query_map(rusqlite::params![], |row| {
        Ok(TrackResponse {
            id: row.get(0)?,
            platform: row.get(1)?,
            platform_id: row.get(2)?,
            title: row.get(3)?,
            artist: row.get(4)?,
            album: row.get(5)?,
            duration: row.get(6)?,
            thumbnail: row.get(7)?,
            url: row.get(8)?,
            embed_url: row.get(9)?,
            cover_art_url: row.get(10)?,
            added_at: row.get(11)?,
            is_favorite: row.get(12)?,
        })
    })?;
    
    let tracks: Result<Vec<_>, _> = track_iter.collect();
    tracks.map_err(|e| ErrorResponse { 
        message: format!("Failed to get queue: {}", e) 
    })
}

#[tauri::command]
async fn add_to_queue(track_id: String) -> Result<bool, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    let track_exists: i64 = conn.query_row(
        "SELECT 1 FROM tracks WHERE id = ?1",
        rusqlite::params![&track_id],
        |row| row.get(0),
    )?;
    
    if track_exists == 0 {
        return Err(ErrorResponse { 
            message: "Track not found".to_string() 
        });
    }
    
    let already_in_queue: i64 = conn.query_row(
        "SELECT 1 FROM queue WHERE track_id = ?1",
        rusqlite::params![&track_id],
        |row| row.get(0),
    )?;
    
    if already_in_queue == 1 {
        return Ok(true);
    }
    
    let max_position: i64 = conn.query_row(
        "SELECT COALESCE(MAX(position), 0) FROM queue",
        [],
        |row| row.get(0),
    )?;
    
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    
    conn.execute(
        "INSERT INTO queue (position, track_id, added_at) VALUES (?1, ?2, ?3)",
        rusqlite::params![max_position + 1, &track_id, now],
    ).map_err(|e| ErrorResponse { 
        message: format!("Failed to add to queue: {}", e) 
    })?;
    
    Ok(true)
}

#[tauri::command]
async fn remove_from_queue(track_id: String) -> Result<bool, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    conn.execute(
        "DELETE FROM queue WHERE track_id = ?1",
        rusqlite::params![&track_id],
    ).map_err(|e| ErrorResponse { 
        message: format!("Failed to remove from queue: {}", e) 
    })?;
    
    conn.execute(
        "UPDATE queue SET position = position - 1 WHERE position > (
            SELECT position FROM queue WHERE track_id = ?1
        )",
        rusqlite::params![&track_id],
    ).ok();
    
    Ok(true)
}

#[tauri::command]
async fn clear_queue() -> Result<bool, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    conn.execute("DELETE FROM queue", [])
        .map_err(|e| ErrorResponse { 
            message: format!("Failed to clear queue: {}", e) 
        })?;
    
    Ok(true)
}

#[tauri::command]
async fn move_queue_item(track_id: String, new_position: i64) -> Result<bool, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    let current_position: i64 = conn.query_row(
        "SELECT position FROM queue WHERE track_id = ?1",
        rusqlite::params![&track_id],
        |row| row.get(0),
    )?;
    
    if current_position == 0 {
        return Err(ErrorResponse { message: "Track not in queue".to_string() });
    }
    
    let total_items: i64 = conn.query_row("SELECT COUNT(*) FROM queue", [], |row| row.get(0))?;
    
    if new_position < 1 || new_position > total_items {
        return Err(ErrorResponse { 
            message: format!("Invalid position. Must be between 1 and {}", total_items) 
        });
    }
    
    if current_position == new_position {
        return Ok(true);
    }
    
    if new_position < current_position {
        conn.execute(
            "UPDATE queue SET position = position + 1 
             WHERE position >= ?1 AND position < ?2",
            rusqlite::params![new_position, current_position],
        )?;
    } else {
        conn.execute(
            "UPDATE queue SET position = position - 1 
             WHERE position > ?1 AND position <= ?2",
            rusqlite::params![current_position, new_position],
        )?;
    }
    
    conn.execute(
        "UPDATE queue SET position = ?1 WHERE track_id = ?2",
        rusqlite::params![new_position, &track_id],
    )?;
    
    Ok(true)
}

// Database 이니셜라이저

fn soundcloud_collection_id(collection: &serde_json::Value) -> Result<&str, ErrorResponse> {
    let id = collection["id"].as_str().filter(|id| !id.is_empty());
    let valid = collection["kind"] == "album"
        && collection["title"].is_string()
        && collection["tracks"].as_array().is_some_and(|tracks| tracks.iter().all(|track| {
            track["id"].is_string() && track["title"].is_string()
                && track["artist"].is_string() && track["platform"] == "soundcloud"
        }));
    id.filter(|_| valid).ok_or_else(|| ErrorResponse {
        message: "SoundCloud 목록 데이터가 올바르지 않습니다.".into(),
    })
}

#[tauri::command]
fn get_soundcloud_collections(legacy: Vec<serde_json::Value>) -> Result<Vec<serde_json::Value>, ErrorResponse> {
    let mut guard = DB_CONNECTION.lock()?;
    let conn = guard.as_mut().ok_or_else(|| ErrorResponse { message: "Database not initialized".into() })?;
    if !legacy.is_empty() {
        let transaction = conn.transaction()?;
        for collection in &legacy {
            let id = soundcloud_collection_id(collection)?;
            transaction.execute(
                "INSERT OR IGNORE INTO soundcloud_collections (id, payload) VALUES (?1, ?2)",
                rusqlite::params![id, collection.to_string()],
            )?;
        }
        transaction.commit()?;
    }
    let mut statement = conn.prepare("SELECT payload FROM soundcloud_collections ORDER BY rowid")?;
    let rows = statement.query_map([], |row| row.get::<_, String>(0))?;
    rows.map(|row| {
        serde_json::from_str(&row?).map_err(|error| ErrorResponse { message: error.to_string() })
    }).collect()
}

#[tauri::command]
fn save_soundcloud_collection(collection: serde_json::Value) -> Result<(), ErrorResponse> {
    let id = soundcloud_collection_id(&collection)?;
    let guard = DB_CONNECTION.lock()?;
    let conn = guard.as_ref().ok_or_else(|| ErrorResponse { message: "Database not initialized".into() })?;
    conn.execute(
        "INSERT INTO soundcloud_collections (id, payload) VALUES (?1, ?2)
         ON CONFLICT(id) DO UPDATE SET payload = excluded.payload",
        rusqlite::params![id, collection.to_string()],
    )?;
    Ok(())
}

#[tauri::command]
fn remove_soundcloud_registration(id: String, collection: bool) -> Result<(), ErrorResponse> {
    let guard = DB_CONNECTION.lock()?;
    let conn = guard.as_ref().ok_or_else(|| ErrorResponse { message: "Database not initialized".into() })?;
    let query = if collection {
        "DELETE FROM soundcloud_collections WHERE id = ?1"
    } else {
        "DELETE FROM registered_soundcloud_tracks WHERE track_id = ?1"
    };
    conn.execute(query, [id])?;
    Ok(())
}

#[tauri::command]
fn init_db(app: tauri::AppHandle) -> Result<String, ErrorResponse> {
    let directory = app.path().app_data_dir().map_err(|error| ErrorResponse {
        message: error.to_string(),
    })?;
    std::fs::create_dir_all(&directory).map_err(|error| ErrorResponse {
        message: error.to_string(),
    })?;
    let db_path = directory.join("db.sqlite");
    let path = db_path.to_str().ok_or_else(|| ErrorResponse {
        message: "Invalid app data path".to_owned(),
    })?;
    init_database(path)?;
    Ok(path.to_owned())
}

#[derive(Serialize)]
struct YouTubeSearchResponse {
    #[serde(flatten)]
    page: objetune_innertube::WebSearchPage,
    catalog: Vec<objetune_innertube::CatalogItem>,
    catalog_unavailable: bool,
}

#[tauri::command]
async fn search_youtube(
    client: tauri::State<'_, objetune_innertube::SearchClient>,
    query: String,
    audio_first: bool,
    continuation: Option<String>,
) -> Result<YouTubeSearchResponse, String> {
    let page = client
        .search_web(&query, continuation.as_deref(), audio_first)
        .await
        .map_err(youtube_search_error)?;
    let (catalog, catalog_unavailable) = if continuation.is_none() {
        match client.search_catalog(&query).await {
            Ok(catalog) => (catalog, false),
            Err(_) => (Vec::new(), true),
        }
    } else {
        (Vec::new(), false)
    };
    Ok(YouTubeSearchResponse { page, catalog, catalog_unavailable })
}

#[tauri::command]
async fn get_youtube_collection_tracks(
    client: tauri::State<'_, objetune_innertube::SearchClient>,
    collection_id: String,
) -> Result<Vec<objetune_innertube::SearchTrack>, String> {
    client.collection_tracks(&collection_id).await.map_err(|error| {
        if matches!(&error, objetune_innertube::SearchError::Response(_)) {
            "수록곡 목록을 불러오지 못했습니다.".to_owned()
        } else {
            youtube_search_error(error)
        }
    })
}

fn youtube_search_error(error: objetune_innertube::SearchError) -> String {
    use objetune_innertube::SearchError;
    match error {
        SearchError::InvalidQuery => "검색어 또는 목록 정보가 올바르지 않습니다.".to_owned(),
        SearchError::InvalidContinuation => "다음 페이지 정보가 만료되었습니다.".to_owned(),
        SearchError::Http { status, .. } if status.as_u16() == 429 => {
            "검색 요청이 제한되었습니다. 잠시 후 다시 시도해 주세요.".to_owned()
        }
        SearchError::Http { status, .. } => format!("YouTube 검색 실패 ({})", status.as_u16()),
        _ => "YouTube 검색 응답을 가져오지 못했습니다.".to_owned(),
    }
}

#[tauri::command]
async fn get_window_size(app: tauri::AppHandle) -> Result<(u32, u32), ErrorResponse> {
    if let Some(window) = app.get_webview_window("main") {
        let size = window.inner_size().map_err(|e| ErrorResponse { message: e.to_string() })?;
        Ok((size.width, size.height))
    } else {
        Ok((800, 600))
    }
}

#[tauri::command]
async fn set_window_size(app: tauri::AppHandle, width: u32, height: u32) -> Result<bool, ErrorResponse> {
    if let Some(window) = app.get_webview_window("main") {
        window.set_size(tauri::Size::Logical(tauri::LogicalSize { width: width as f64, height: height as f64 }))
            .map_err(|e| ErrorResponse { message: e.to_string() })?;
    }
    Ok(true)
}

#[tauri::command]
async fn get_window_position(app: tauri::AppHandle) -> Result<(i32, i32), ErrorResponse> {
    if let Some(window) = app.get_webview_window("main") {
        let pos = window.outer_position().map_err(|e| ErrorResponse { message: e.to_string() })?;
        Ok((pos.x, pos.y))
    } else {
        Ok((0, 0))
    }
}

#[tauri::command]
async fn set_window_position(app: tauri::AppHandle, x: i32, y: i32) -> Result<bool, ErrorResponse> {
    if let Some(window) = app.get_webview_window("main") {
        window.set_position(tauri::Position::Logical(tauri::LogicalPosition { x: x as f64, y: y as f64 }))
            .map_err(|e| ErrorResponse { message: e.to_string() })?;
    }
    Ok(true)
}

#[tauri::command]
async fn set_lp_fullscreen(window: tauri::WebviewWindow, fullscreen: bool) -> Result<(), ErrorResponse> {
    window.set_fullscreen(fullscreen).map_err(|error| ErrorResponse { message: error.to_string() })
}

#[cfg(windows)]
fn apply_title_bar_theme(window: &tauri::WebviewWindow) {
    use windows::Win32::Graphics::Dwm::{DWMWA_CAPTION_COLOR, DWMWA_TEXT_COLOR, DwmSetWindowAttribute};

    let Ok(hwnd) = window.hwnd() else { return };
    let colors = [
        (DWMWA_CAPTION_COLOR, u32::from_le_bytes([0x21, 0x1a, 0x16, 0])),
        (DWMWA_TEXT_COLOR, u32::from_le_bytes([0xf4, 0xea, 0xd9, 0])),
    ];
    for (attribute, color) in colors {
        // Unsupported Windows versions keep their native title-bar colors.
        let _ = unsafe {
            DwmSetWindowAttribute(hwnd, attribute, (&color as *const u32).cast(), size_of::<u32>() as u32)
        };
    }
}

// 창 상태 저장/복원 (위치, 크기, 최대화 여부)
#[tauri::command]
async fn save_window_state(app: tauri::AppHandle) -> Result<bool, ErrorResponse> {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_fullscreen().map_err(|error| ErrorResponse { message: error.to_string() })? {
            return Ok(true);
        }
        let pos = window.outer_position().map_err(|e| ErrorResponse { message: e.to_string() })?;
        let size = window.inner_size().map_err(|e| ErrorResponse { message: e.to_string() })?;
        let is_max = window.is_maximized().map_err(|e| ErrorResponse { message: e.to_string() })?;
        
        let state = serde_json::json!({
            "x": pos.x,
            "y": pos.y,
            "width": size.width,
            "height": size.height,
            "maximized": is_max
        });
        
        let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { message: e.to_string() })?;
        if let Some(conn) = conn_guard.as_ref() {
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs() as i64;
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('window_state', ?1, ?2)",
                rusqlite::params![state.to_string(), now],
            ).map_err(|e| ErrorResponse { message: e.to_string() })?;
        }
    }
    Ok(true)
}

#[tauri::command]
async fn load_window_state(app: tauri::AppHandle) -> Result<bool, ErrorResponse> {
    let result = get_setting("window_state".to_string()).await?;
    if let Some(state_str) = result {
        if let Ok(state) = serde_json::from_str::<serde_json::Value>(&state_str) {
            if let Some(window) = app.get_webview_window("main") {
                // 창이 숨겨져 있다면 복원하지 않음 (자동 시작 시점의 상태 유지)
                if !window.is_visible().map_err(|e| ErrorResponse { message: e.to_string() })? {
                    return Ok(true);
                }
                if state.get("maximized").and_then(|value| value.as_bool()) == Some(true) {
                    return Ok(true);
                }
                
                if let (Some(x), Some(y), Some(w), Some(h)) = (
                    state.get("x").and_then(|v| v.as_i64()),
                    state.get("y").and_then(|v| v.as_i64()),
                    state.get("width").and_then(|v| v.as_u64()),
                    state.get("height").and_then(|v| v.as_u64()),
                ) {
                    let _ = window.set_position(tauri::PhysicalPosition::new(x as i32, y as i32));
                    let _ = window.set_size(tauri::PhysicalSize::new(w as u32, h as u32));
                }
            }
        }
    }
    Ok(true)
}

#[tauri::command]
async fn set_always_on_top(always_on_top: bool) -> Result<bool, ErrorResponse> {
    // 설정 저장
    let _ = set_setting("always_on_top".to_string(), always_on_top.to_string()).await;
    Ok(true)
}

#[tauri::command]
async fn get_always_on_top() -> Result<bool, ErrorResponse> {
    // 설정에서 조회하거나 기본값 false 반환
    let result = get_setting("always_on_top".to_string()).await?;
    Ok(result.map(|v| v == "true").unwrap_or(false))
}

#[tauri::command]
async fn is_minimized(app: tauri::AppHandle) -> Result<bool, ErrorResponse> {
    if let Some(window) = app.get_webview_window("main") {
        window.is_minimized().map_err(|e| ErrorResponse { message: e.to_string() })
    } else {
        Ok(false)
    }
}

#[tauri::command]
async fn minimize(app: tauri::AppHandle) -> Result<bool, ErrorResponse> {
    if let Some(window) = app.get_webview_window("main") {
        let minimize_to_tray = get_minimize_to_tray_setting().await.unwrap_or(true);
        
        if minimize_to_tray {
            window.hide().map_err(|e| ErrorResponse { message: e.to_string() })?;
        } else {
            window.minimize().map_err(|e| ErrorResponse { message: e.to_string() })?;
        }
        Ok(true)
    } else {
        Ok(true)
    }
}

async fn get_minimize_to_tray_setting() -> Result<bool, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    let result: Option<String> = conn.query_row(
        "SELECT value FROM settings WHERE key = 'minimize_to_tray'",
        [],
        |row| row.get(0),
    ).optional().map_err(|e| ErrorResponse { 
        message: format!("Failed to get minimize_to_tray setting: {}", e) 
    })?;
    
    Ok(result.map(|v| v == "true").unwrap_or(true))
}

#[tauri::command]
async fn maximize(app: tauri::AppHandle) -> Result<bool, ErrorResponse> {
    if let Some(window) = app.get_webview_window("main") {
        window.maximize().map_err(|e| ErrorResponse { message: e.to_string() })?;
        Ok(true)
    } else {
        Ok(true)
    }
}

#[tauri::command]
async fn unmaximize(app: tauri::AppHandle) -> Result<bool, ErrorResponse> {
    if let Some(window) = app.get_webview_window("main") {
        window.unmaximize().map_err(|e| ErrorResponse { message: e.to_string() })?;
        Ok(true)
    } else {
        Ok(true)
    }
}

#[tauri::command]
async fn is_maximized(app: tauri::AppHandle) -> Result<bool, ErrorResponse> {
    if let Some(window) = app.get_webview_window("main") {
        window.is_maximized().map_err(|e| ErrorResponse { message: e.to_string() })
    } else {
        Ok(false)
    }
}

#[tauri::command]
async fn toggle_always_on_top() -> Result<bool, ErrorResponse> {
    // 현재 설정을 가져와서 토글 (간단히 true 반환, 실제는 get_setting 사용)
    Ok(true)
}

// 재생 설정 API
#[tauri::command]
async fn get_shuffle() -> Result<bool, ErrorResponse> {
    let result = get_setting("shuffle".to_string()).await?;
    Ok(result.map(|v| v == "true").unwrap_or(false))
}

#[tauri::command]
async fn set_shuffle(enabled: bool) -> Result<bool, ErrorResponse> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    conn.execute(
        "INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('shuffle', ?1, ?2)",
        rusqlite::params![enabled.to_string(), now],
    ).map_err(|e| ErrorResponse { 
        message: format!("Failed to set shuffle: {}", e) 
    })?;
    
    Ok(true)
}

#[tauri::command]
async fn get_repeat() -> Result<String, ErrorResponse> {
    let result = get_setting("repeat".to_string()).await?;
    Ok(result.unwrap_or_else(|| "off".to_string()))
}

#[tauri::command]
async fn set_repeat(mode: String) -> Result<bool, ErrorResponse> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    conn.execute(
        "INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('repeat', ?1, ?2)",
        rusqlite::params![mode, now],
    ).map_err(|e| ErrorResponse { 
        message: format!("Failed to set repeat: {}", e) 
    })?;
    
    Ok(true)
}

// ============================================
// Global Shortcut API
// ============================================

#[tauri::command]
async fn register_media_shortcuts() -> Result<bool, ErrorResponse> {
    // Media shortcuts are registered globally via Tauri's globalShortcut API
    // This command enables media control shortcuts for the app
    // The actual registration happens through the plugin initialization
    Ok(true)
}

#[tauri::command] 
async fn unregister_media_shortcuts() -> Result<bool, ErrorResponse> {
    // Media shortcuts are automatically unregistered when the app closes
    // This is a placeholder for manual deregistration if needed
    Ok(true)
}

#[tauri::command]
fn emit_media_event(_event_name: String) -> Result<bool, ErrorResponse> {
    // This can be used to emit events from Rust to JS
    Ok(true)
}

// 자동 실행 관련 API
#[tauri::command]
async fn get_startup_enabled(_app: tauri::AppHandle) -> Result<bool, ErrorResponse> {
    // 설정에서 조회하거나 기본값 false 반환
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    let result: Option<String> = conn.query_row(
        "SELECT value FROM settings WHERE key = 'startup_enabled'",
        [],
        |row| row.get(0),
    ).optional().map_err(|e| ErrorResponse { 
        message: format!("Failed to get startup_enabled setting: {}", e) 
    })?;
    
    Ok(result.map(|v| v == "true").unwrap_or(false))
}

#[tauri::command]
async fn set_startup_enabled(app: tauri::AppHandle, enabled: bool) -> Result<bool, ErrorResponse> {
    // tauri-plugin-autostart를 사용한 자동 실행 설정
    let autostart_manager = app.autolaunch();
    if enabled {
        autostart_manager.enable().map_err(|e| ErrorResponse { message: e.to_string() })?;
    } else {
        autostart_manager.disable().map_err(|e| ErrorResponse { message: e.to_string() })?;
    }
    
    // 설정 저장
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    conn.execute(
        "INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('startup_enabled', ?1, ?2)",
        rusqlite::params![enabled.to_string(), now],
    ).map_err(|e| ErrorResponse { 
        message: format!("Failed to set startup_enabled: {}", e) 
    })?;
    
    Ok(true)
}

// 트레이로 최소화 설정 API
#[tauri::command]
async fn get_minimize_to_tray() -> Result<bool, ErrorResponse> {
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    let result: Option<String> = conn.query_row(
        "SELECT value FROM settings WHERE key = 'minimize_to_tray'",
        [],
        |row| row.get(0),
    ).optional().map_err(|e| ErrorResponse { 
        message: format!("Failed to get minimize_to_tray setting: {}", e) 
    })?;
    
    Ok(result.map(|v| v == "true").unwrap_or(true)) // 기본값 true
}

#[tauri::command]
async fn set_minimize_to_tray(enabled: bool) -> Result<bool, ErrorResponse> {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64;
    
    let conn_guard = DB_CONNECTION.lock().map_err(|e| ErrorResponse { 
        message: format!("Database lock error: {}", e) 
    })?;
    
    let conn = conn_guard.as_ref().ok_or_else(|| ErrorResponse { 
        message: "Database not initialized".to_string() 
    })?;
    
    conn.execute(
        "INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('minimize_to_tray', ?1, ?2)",
        rusqlite::params![enabled.to_string(), now],
    ).map_err(|e| ErrorResponse { 
        message: format!("Failed to set minimize_to_tray: {}", e) 
    })?;
    
    Ok(true)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {

    let app = tauri::Builder::default()
        .plugin(
            tauri_plugin_log::Builder::default()
                .level(log::LevelFilter::Info)
                .build(),
        )
        .plugin(
            tauri_plugin_global_shortcut::Builder::default()
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,  // --minimized 플래그 제거: 앱 시작 시 창이 보이도록
        ))
        .setup(|app| {
            app.manage(objetune_innertube::SearchClient::new()?);
            init_db(app.handle().clone()).map_err(|error| std::io::Error::other(error.message))?;
            #[cfg(windows)]
            if let Some(window) = app.get_webview_window("main") {
                apply_title_bar_theme(&window);
            }

            // 시스템 트레이 생성
            let icon = app.default_window_icon()
                .map(|i| i.clone())
                .unwrap_or_else(|| tauri::include_image!("icons/icon.png"));
            
            let _tray = tauri::tray::TrayIconBuilder::new()
                .icon(icon)
                .tooltip(" OBJETUNE")
                .menu(&tauri::menu::MenuBuilder::new(app)
                    .item(&tauri::menu::MenuItem::with_id(app, "show", "보이기", true, None::<&str>)?)
                    .item(&tauri::menu::MenuItem::with_id(app, "hide", "숨기기", true, None::<&str>)?)
                    .separator()
                    .item(&tauri::menu::MenuItem::with_id(app, "quit", "종료", true, None::<&str>)?)
                    .build()?)
                .show_menu_on_left_click(false)  // 왼쪽 클릭시 메뉴 대신 토글 동작
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                    "hide" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.hide();
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    use tauri::tray::MouseButton;
                    use tauri::tray::MouseButtonState;
                    use tauri::tray::TrayIconEvent;
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event {
                        if let Some(window) = tray.app_handle().get_webview_window("main") {
                            if window.is_visible().unwrap_or(false) {
                                let _ = window.hide();
                            } else {
                                let _ = window.show();
                                let _ = window.unminimize();
                                let _ = window.set_focus();
                            }
                        }
                    }
                })
                .build(&app.handle().clone())?;
            
            // 창 상태 복원
            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let _ = load_window_state(app_handle.clone()).await;
            });
            
            // 자동 실행 상태 확인 및 적용
            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                if let Ok(enabled) = get_startup_enabled(app_handle.clone()).await {
                    if enabled {
                        let _ = app_handle.autolaunch().enable();
                    }
                }
            });
            
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            init_db,
            search_youtube,
            get_youtube_collection_tracks,
            get_soundcloud_collections,
            save_soundcloud_collection,
            remove_soundcloud_registration,
            get_app_info,
            get_current_mode,
            set_mode,
            enter_library_mode,
            enter_turntable_mode,
            create_track,
            get_track,
            get_all_tracks,
            get_tracks_by_platform,
            create_playlist,
            get_playlists,
            get_playlist_tracks,
            add_track_to_playlist,
            add_tracks_to_playlist,
            move_playlist_track,
            rename_playlist,
            replace_playlist_tracks,
            remove_track_from_playlist,
            delete_playlist,
            add_favorite,
            remove_favorite,
            get_favorites,
            add_to_history,
            get_history,
            clear_history,
            get_setting,
            set_setting,
            get_queue,
            add_to_queue,
            remove_from_queue,
            clear_queue,
            move_queue_item,
            get_window_size,
            set_window_size,
            get_window_position,
            set_window_position,
            get_always_on_top,
            set_always_on_top,
            is_minimized,
            minimize,
            maximize,
            unmaximize,
            is_maximized,
            toggle_always_on_top,
            get_startup_enabled,
            set_startup_enabled,
            get_minimize_to_tray,
            set_minimize_to_tray,
            set_lp_fullscreen,
            save_window_state,
            load_window_state,
            get_shuffle,
            set_shuffle,
            get_repeat,
            set_repeat,
            register_media_shortcuts,
            unregister_media_shortcuts,
            emit_media_event,
        ])
        .on_window_event(|window, event| {
            // 창 상태 변경 시 자동 저장 (리사이즈/이동 시 저장)
            if matches!(event, 
                tauri::WindowEvent::Resized(_) | 
                tauri::WindowEvent::Moved(_) |
                tauri::WindowEvent::Focused(_)
            ) {
                let app_handle = window.app_handle().clone();
                tauri::async_runtime::spawn(async move {
                    let _ = save_window_state(app_handle).await;
                });
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|_, _| {});
}
