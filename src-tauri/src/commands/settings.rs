use crate::db::Db;
use crate::models::AppError;
use rusqlite::params;
use std::collections::HashMap;
use tauri::State;

#[tauri::command]
pub fn get_settings(db: State<'_, Db>) -> Result<HashMap<String, String>, AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    let mut stmt = conn.prepare("SELECT key, value FROM settings")?;
    let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    let mut out = HashMap::new();
    for r in rows {
        let (k, v) = r?;
        out.insert(k, v);
    }
    Ok(out)
}

#[tauri::command]
pub fn set_setting(db: State<'_, Db>, key: String, value: String) -> Result<(), AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) \
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )?;
    Ok(())
}

#[tauri::command]
pub fn reset_settings(db: State<'_, Db>) -> Result<(), AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    conn.execute_batch(
        "DELETE FROM settings; \
         INSERT INTO settings (key, value) VALUES \
         ('close_to_tray','true'), ('start_with_windows','false'), \
         ('notifications','true'), ('archiveNudge','true'), \
         ('autoUpdateCheck','true'), ('showWhatsNew','true'), \
         ('globalHotkey','true'), ('undoEnabled','true'), \
         ('markdownBody','true'), ('dailyNotes','false'), \
         ('openDailyNote','false'), ('dueLeadDays','14'), ('noteReviewDays','60');",
    )?;
    Ok(())
}
