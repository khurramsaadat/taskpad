use crate::db::Db;
use crate::models::AppError;
use base64::{engine::general_purpose::STANDARD, Engine};
use rusqlite::params;
use tauri::State;

#[tauri::command]
pub fn save_drawing(
    db: State<'_, Db>,
    id: i64,
    drawing_json: String,
    thumb_base64: Option<String>,
) -> Result<(), AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    let thumb_bytes: Option<Vec<u8>> = thumb_base64
        .as_deref()
        .and_then(|s| STANDARD.decode(s).ok());
    conn.execute(
        "UPDATE items SET drawing = ?1, drawing_thumb = ?2, updated_at = ?3 WHERE id = ?4",
        params![drawing_json, thumb_bytes, chrono::Utc::now().timestamp_millis(), id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn clear_drawing(db: State<'_, Db>, id: i64) -> Result<(), AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    conn.execute(
        "UPDATE items SET drawing = NULL, drawing_thumb = NULL, updated_at = ?1 WHERE id = ?2",
        params![chrono::Utc::now().timestamp_millis(), id],
    )?;
    Ok(())
}