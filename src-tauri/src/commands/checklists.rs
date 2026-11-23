use crate::db::Db;
use crate::models::{AppError, ChecklistItem};
use rusqlite::params;
use tauri::State;

#[tauri::command]
pub fn add_checklist_item(
    db: State<'_, Db>,
    item_id: i64,
    title: String,
) -> Result<ChecklistItem, AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    conn.execute(
        "INSERT INTO checklist_items (item_id, title, done, sort_order) VALUES (?1, ?2, 0, \
         (SELECT COALESCE(MAX(sort_order),0)+1 FROM checklist_items WHERE item_id=?1))",
        params![item_id, title],
    )?;
    let id = conn.last_insert_rowid();
    Ok(ChecklistItem {
        id,
        item_id,
        title,
        done: false,
        sort_order: 0.0,
    })
}

#[tauri::command]
pub fn toggle_checklist_item(db: State<'_, Db>, id: i64) -> Result<(), AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    conn.execute(
        "UPDATE checklist_items SET done = CASE WHEN done=0 THEN 1 ELSE 0 END WHERE id = ?1",
        params![id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn rename_checklist_item(db: State<'_, Db>, id: i64, title: String) -> Result<(), AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    conn.execute(
        "UPDATE checklist_items SET title = ?1 WHERE id = ?2",
        params![title, id],
    )?;
    Ok(())
}

#[tauri::command]
pub fn delete_checklist_item(db: State<'_, Db>, id: i64) -> Result<(), AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    conn.execute("DELETE FROM checklist_items WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn list_checklist_items(
    db: State<'_, Db>,
    item_id: i64,
) -> Result<Vec<ChecklistItem>, AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    let mut stmt = conn.prepare(
        "SELECT id, item_id, title, done, sort_order FROM checklist_items WHERE item_id = ?1 ORDER BY sort_order, id",
    )?;
    let rows = stmt.query_map(params![item_id], |r| {
        Ok(ChecklistItem {
            id: r.get(0)?,
            item_id: r.get(1)?,
            title: r.get(2)?,
            done: r.get::<_, i64>(3)? != 0,
            sort_order: r.get(4)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}