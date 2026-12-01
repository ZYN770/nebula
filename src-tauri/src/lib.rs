use base64::{engine::general_purpose::STANDARD, Engine};
use lofty::prelude::*;
use lofty::tag::ItemKey;
use serde::Serialize;
use std::path::Path;
use walkdir::WalkDir;

const AUDIO_EXT: &[&str] = &["mp3", "flac", "ogg", "opus", "m4a", "aac", "wav", "wma"];
const COVER_NAMES: &[&str] = &["cover", "folder", "front", "album", "artwork"];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Track {
    path: String,
    title: String,
    artist: String,
    album: String,
    duration: f64,
}

fn is_audio(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| AUDIO_EXT.contains(&e.to_lowercase().as_str()))
        .unwrap_or(false)
}

fn read_track(path: &Path) -> Track {
    let fallback_title = path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    let mut track = Track {
        path: path.to_string_lossy().to_string(),
        title: fallback_title,
        artist: "Desconocido".into(),
        album: String::new(),
        duration: 0.0,
    };
    if let Ok(file) = lofty::read_from_path(path) {
        track.duration = file.properties().duration().as_secs_f64();
        if let Some(tag) = file.primary_tag().or_else(|| file.first_tag()) {
            if let Some(t) = tag.title().filter(|t| !t.trim().is_empty()) {
                track.title = t.to_string();
            }
            if let Some(a) = tag.artist().filter(|a| !a.trim().is_empty()) {
                track.artist = a.to_string();
            }
            if let Some(a) = tag.album() {
                track.album = a.to_string();
            }
        }
    }
    track
}

/// Recorre una carpeta y devuelve las canciones que encuentra.
#[tauri::command]
async fn scan_folder(path: String) -> Result<Vec<Track>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut tracks: Vec<Track> = WalkDir::new(&path)
            .follow_links(true)
            .into_iter()
            .filter_map(Result::ok)
            .filter(|e| e.file_type().is_file() && is_audio(e.path()))
            .map(|e| read_track(e.path()))
            .collect();
        tracks.sort_by(|a, b| {
            (a.artist.to_lowercase(), a.album.to_lowercase(), a.title.to_lowercase())
                .cmp(&(b.artist.to_lowercase(), b.album.to_lowercase(), b.title.to_lowercase()))
        });
        tracks
    })
    .await
    .map_err(|e| e.to_string())
}

fn data_url(mime: &str, bytes: &[u8]) -> String {
    format!("data:{};base64,{}", mime, STANDARD.encode(bytes))
}

/// Devuelve la carátula de una canción (la incrustada o cover.jpg de la carpeta).
#[tauri::command]
async fn get_cover(path: String) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = Path::new(&path);
        if let Ok(file) = lofty::read_from_path(p) {
            for tag in file.tags() {
                if let Some(pic) = tag.pictures().first() {
                    let mime = pic.mime_type().map(|m| m.as_str().to_string());
                    return Some(data_url(mime.as_deref().unwrap_or("image/jpeg"), pic.data()));
                }
            }
        }
        let dir = p.parent()?;
        for entry in std::fs::read_dir(dir).ok()?.flatten() {
            let ep = entry.path();
            let stem = ep.file_stem()?.to_string_lossy().to_lowercase();
            let ext = ep.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
            if COVER_NAMES.contains(&stem.as_str()) && ["jpg", "jpeg", "png", "webp"].contains(&ext.as_str()) {
                let mime = if ext == "png" { "image/png" } else if ext == "webp" { "image/webp" } else { "image/jpeg" };
                return std::fs::read(&ep).ok().map(|b| data_url(mime, &b));
            }
        }
        None
    })
    .await
    .ok()
    .flatten()
}

/// Hosts a los que la app puede consultar (clima, letras y Jamendo).
const ALLOWED_HOSTS: &[&str] = &[
    "api.open-meteo.com",
    "geocoding-api.open-meteo.com",
    "lrclib.net",
    "api.jamendo.com",
    "www.googleapis.com",
];

/// GET a una API pública permitida. Se hace desde Rust para evitar problemas de CORS.
#[tauri::command]
async fn http_get(url: String) -> Result<String, String> {
    let parsed = url::Url::parse(&url).map_err(|e| e.to_string())?;
    let host = parsed.host_str().unwrap_or_default();
    if parsed.scheme() != "https" || !ALLOWED_HOSTS.contains(&host) {
        return Err(format!("host no permitido: {host}"));
    }
    tauri::async_runtime::spawn_blocking(move || {
        let agent = ureq::AgentBuilder::new()
            .timeout(std::time::Duration::from_secs(15))
            .user_agent("Nebula/0.1 (https://github.com/ZYN770/nebula)")
            .build();
        match agent.get(parsed.as_str()).call() {
            Ok(res) => res.into_string().map_err(|e| e.to_string()),
            Err(ureq::Error::Status(404, _)) => Err("404".into()),
            Err(ureq::Error::Status(code, res)) => {
                // Devolver el cuerpo para que la interfaz sepa el motivo (clave mala, cupo agotado…)
                let body = res.into_string().unwrap_or_default();
                Err(format!("{code}: {}", body.chars().take(600).collect::<String>()))
            }
            Err(e) => Err(e.to_string()),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Letra de una canción local: primero un .lrc con el mismo nombre, después la incrustada.
#[tauri::command]
async fn read_lyrics(path: String) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = Path::new(&path);
        for ext in ["lrc", "LRC", "txt"] {
            if let Ok(text) = std::fs::read_to_string(p.with_extension(ext)) {
                if !text.trim().is_empty() {
                    return Some(text);
                }
            }
        }
        let file = lofty::read_from_path(p).ok()?;
        for tag in file.tags() {
            if let Some(l) = tag.get_string(&ItemKey::Lyrics) {
                if !l.trim().is_empty() {
                    return Some(l.to_string());
                }
            }
        }
        None
    })
    .await
    .ok()
    .flatten()
}

/// Puerto local donde se sirve la interfaz en la versión final.
#[cfg(all(desktop, not(debug_assertions)))]
const LOCAL_PORT: u16 = 47821;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_dialog::init());

    // En la versión final la interfaz se sirve desde http://localhost: el reproductor
    // oficial de YouTube necesita un origen web normal (con tauri:// da "Error 153").
    #[cfg(all(desktop, not(debug_assertions)))]
    let builder = builder.plugin(tauri_plugin_localhost::Builder::new(LOCAL_PORT).build());

    builder
        .invoke_handler(tauri::generate_handler![scan_folder, get_cover, http_get, read_lyrics])
        .setup(|app| {
            #[cfg(all(desktop, not(debug_assertions)))]
            let url = tauri::WebviewUrl::External(
                format!("http://localhost:{LOCAL_PORT}").parse().expect("url local"),
            );
            #[cfg(not(all(desktop, not(debug_assertions))))]
            let url = tauri::WebviewUrl::default();

            let win = tauri::WebviewWindowBuilder::new(app, "main", url).title("Nebula");
            #[cfg(desktop)]
            let win = win
                .inner_size(1180.0, 760.0)
                .min_inner_size(760.0, 520.0)
                .transparent(true)
                .decorations(false)
                .shadow(false);
            win.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error al iniciar Nebula");
}
