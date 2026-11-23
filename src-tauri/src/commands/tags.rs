use crate::db::Db;
use crate::models::{AppError, Tag};
use rusqlite::params;
use tauri::State;

#[tauri::command]
pub fn list_tags(db: State<'_, Db>) -> Result<Vec<Tag>, AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    let mut stmt = conn.prepare("SELECT id, name, color FROM tags ORDER BY name COLLATE NOCASE")?;
    let rows = stmt.query_map([], |r| {
        Ok(Tag {
            id: r.get(0)?,
            name: r.get(1)?,
            color: r.get(2)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

#[tauri::command]
pub fn create_tag(db: State<'_, Db>, name: String, color: Option<String>) -> Result<Tag, AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    conn.execute(
        "INSERT OR IGNORE INTO tags (name, color) VALUES (?1, ?2)",
        params![name, color],
    )?;
    let id: i64 = conn.query_row(
        "SELECT id FROM tags WHERE name = ?1 COLLATE NOCASE",
        params![name],
        |r| r.get(0),
    )?;
    let color: Option<String> = conn
        .query_row("SELECT color FROM tags WHERE id = ?1", params![id], |r| r.get(0))
        .ok();
    let name: String = conn
        .query_row("SELECT name FROM tags WHERE id = ?1", params![id], |r| r.get(0))?;
    Ok(Tag { id, name, color })
}

#[tauri::command]
pub fn set_item_tags(db: State<'_, Db>, item_id: i64, tag_ids: Vec<i64>) -> Result<(), AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    conn.execute("DELETE FROM item_tags WHERE item_id = ?1", params![item_id])?;
    for tid in tag_ids {
        conn.execute(
            "INSERT OR IGNORE INTO item_tags (item_id, tag_id) VALUES (?1, ?2)",
            params![item_id, tid],
        )?;
    }
    Ok(())
}

#[tauri::command]
pub fn item_tags(db: State<'_, Db>, item_id: i64) -> Result<Vec<Tag>, AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    let mut stmt = conn.prepare(
        "SELECT t.id, t.name, t.color FROM tags t JOIN item_tags it ON it.tag_id = t.id \
         WHERE it.item_id = ?1 ORDER BY t.name COLLATE NOCASE",
    )?;
    let rows = stmt.query_map(params![item_id], |r| {
        Ok(Tag {
            id: r.get(0)?,
            name: r.get(1)?,
            color: r.get(2)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}