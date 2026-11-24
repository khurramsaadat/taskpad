use crate::db::Db;
use crate::models::{AppError, Item, ItemEvent, ItemFilter, ItemPatch, NewItem};
use rusqlite::{params, OptionalExtension};
use tauri::State;

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

fn row_to_item(row: &rusqlite::Row<'_>) -> rusqlite::Result<Item> {
    Ok(Item {
        id: row.get(0)?,
        kind: row.get(1)?,
        title: row.get(2)?,
        body: row.get(3)?,
        status: row.get(4)?,
        stage: row.get(5)?,
        waiting_on: row.get(6)?,
        location: row.get(7)?,
        priority: row.get(8)?,
        due_on: row.get(9)?,
        follow_up_on: row.get(10)?,
        follow_up_note: row.get(11)?,
        notified_on: row.get(12)?,
        pinned: row.get::<_, i64>(13)? != 0,
        drawing: row.get(14)?,
        drawing_thumb: row
            .get::<_, Option<Vec<u8>>>(15)?
            .map(|b| base64::Engine::encode(&base64::engine::general_purpose::STANDARD, b)),
        completed_at: row.get(16)?,
        archived_at: row.get(17)?,
        template_id: row.get(18)?,
        occurrence_on: row.get(19)?,
        sort_order: row.get(20)?,
        created_at: row.get(21)?,
        updated_at: row.get(22)?,
        checklist_count: row.get(23)?,
    })
}

const SELECT_COLS: &str =
    "id, kind, title, body, status, stage, waiting_on, location, priority, due_on, \
     follow_up_on, follow_up_note, notified_on, pinned, drawing, drawing_thumb, completed_at, archived_at, \
     template_id, occurrence_on, sort_order, created_at, updated_at, \
     (SELECT COUNT(*) FROM checklist_items WHERE item_id = items.id) AS checklist_count";

#[tauri::command]
pub fn list_items(db: State<'_, Db>, filter: Option<ItemFilter>) -> Result<Vec<Item>, AppError> {
    let f = filter.unwrap_or_default();
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;

    let mut sql = format!("SELECT {} FROM items WHERE 1=1", SELECT_COLS);
    let mut args: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();

    match f.view.as_deref() {
        Some("archive") => sql.push_str(" AND archived_at IS NOT NULL"),
        Some("board") => {
            sql.push_str(" AND kind = 'task' AND archived_at IS NULL");
        }
        _ => {
            // wall / today / default: non-archived
            sql.push_str(" AND archived_at IS NULL");
        }
    }

    if let Some(k) = &f.kind {
        sql.push_str(" AND kind = ?");
        args.push(Box::new(k.clone()));
    }
    if let Some(s) = &f.status {
        sql.push_str(" AND status = ?");
        args.push(Box::new(s.clone()));
    }
    if let Some(p) = f.pinned {
        sql.push_str(" AND pinned = ?");
        args.push(Box::new(if p { 1i64 } else { 0 }));
    }
    if let Some(q) = &f.search {
        sql.push_str(" AND (title LIKE ? OR body LIKE ?)");
        let like = format!("%{}%", q);
        args.push(Box::new(like.clone()));
        args.push(Box::new(like));
    }
    if let Some(t) = &f.tag {
        sql.push_str(" AND id IN (SELECT item_id FROM item_tags JOIN tags ON tags.id = item_tags.tag_id WHERE tags.name = ?)");
        args.push(Box::new(t.clone()));
    }

    // today view: only items relevant today
    if f.view.as_deref() == Some("today") {
        let today = chrono::Local::now().format("%Y-%m-%d").to_string();
        sql.push_str(" AND ( (kind='task' AND status IN ('todo','in_progress','waiting') AND (due_on IS NULL OR due_on <= ?)) \
                      OR (due_on IS NOT NULL AND due_on <= ? AND due_on >= date(?, '-14 days') AND status != 'done') \
                      OR (follow_up_on IS NOT NULL AND follow_up_on <= ?) )");
        args.push(Box::new(today.clone()));
        args.push(Box::new(today.clone()));
        args.push(Box::new(today.clone()));
        args.push(Box::new(today));
    }

    sql.push_str(" ORDER BY pinned DESC, sort_order ASC, id ASC");

    let mut stmt = conn.prepare(&sql)?;
    let params: Vec<&dyn rusqlite::ToSql> = args.iter().map(|b| b.as_ref()).collect();
    let rows = stmt.query_map(params.as_slice(), row_to_item)?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

#[tauri::command]
pub fn list_item_events(db: State<'_, Db>, item_id: i64) -> Result<Vec<ItemEvent>, AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    let mut stmt = conn.prepare(
        "SELECT id, item_id, kind, from_value, to_value, body, at FROM item_events \
         WHERE item_id = ?1 ORDER BY at DESC",
    )?;
    let rows = stmt.query_map(params![item_id], |r| {
        Ok(ItemEvent {
            id: r.get(0)?,
            item_id: r.get(1)?,
            kind: r.get(2)?,
            from_value: r.get(3)?,
            to_value: r.get(4)?,
            body: r.get(5)?,
            at: r.get(6)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

#[tauri::command]
pub fn get_item(db: State<'_, Db>, id: i64) -> Result<Item, AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    let sql = format!("SELECT {} FROM items WHERE id = ?1", SELECT_COLS);
    let item = conn
        .query_row(&sql, params![id], row_to_item)
        .optional()?
        .ok_or_else(|| AppError {
            code: "not_found".into(),
            message: format!("item {} not found", id),
        })?;
    Ok(item)
}

#[tauri::command]
pub fn create_item(db: State<'_, Db>, input: NewItem) -> Result<Item, AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    let kind = input.kind.unwrap_or_else(|| "note".to_string());
    let status = if kind == "task" {
        Some(input.status.unwrap_or_else(|| "todo".to_string()))
    } else {
        None
    };
    let now = now_ms();
    conn.execute(
        "INSERT INTO items (kind, title, body, status, stage, waiting_on, location, priority, \
         due_on, follow_up_on, follow_up_note, pinned, sort_order, created_at, updated_at) \
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,0,?13,?13)",
        params![
            kind,
            input.title,
            input.body.unwrap_or_default(),
            status,
            input.stage,
            input.waiting_on,
            input.location,
            input.priority.unwrap_or(1),
            input.due_on,
            input.follow_up_on,
            input.follow_up_note,
            if input.pinned.unwrap_or(false) { 1 } else { 0 },
            now
        ],
    )?;
    let id = conn.last_insert_rowid();
    let sql = format!("SELECT {} FROM items WHERE id = ?1", SELECT_COLS);
    Ok(conn.query_row(&sql, params![id], row_to_item)?)
}

#[tauri::command]
pub fn update_item(db: State<'_, Db>, id: i64, patch: ItemPatch) -> Result<Item, AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    // capture a JSON snapshot of the item before editing (for version history)
    let before_json: Option<String> = {
        let sql = format!("SELECT {} FROM items WHERE id = ?1", SELECT_COLS);
        conn.query_row(&sql, params![id], row_to_item)
            .ok()
            .and_then(|it| serde_json::to_string(&it).ok())
    };

    let mut sets: Vec<&str> = Vec::new();
    // We'll build dynamically with a small helper using positional params.
    // Collect values into a Vec of ToSql boxes.
    let mut values: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();

    // title
    if let Some(v) = patch.kind {
        sets.push("kind = ?");
        values.push(Box::new(v.clone()));
        if v == "note" {
            sets.push("status = NULL");
            sets.push("completed_at = NULL");
        }
    }
    if let Some(v) = patch.title {
        sets.push("title = ?");
        values.push(Box::new(v));
    }
    if let Some(v) = patch.body {
        sets.push("body = ?");
        values.push(Box::new(v));
    }
    if let Some(v) = patch.stage {
        sets.push("stage = ?");
        values.push(Box::new(v));
    }
    if let Some(v) = patch.waiting_on {
        sets.push("waiting_on = ?");
        values.push(Box::new(v));
    }
    if let Some(v) = patch.location {
        sets.push("location = ?");
        values.push(Box::new(v));
    }
    if let Some(v) = patch.priority {
        sets.push("priority = ?");
        values.push(Box::new(v));
    }
    if let Some(v) = patch.due_on {
        sets.push("due_on = ?");
        values.push(Box::new(v));
    }
    if let Some(v) = patch.follow_up_on {
        sets.push("follow_up_on = ?");
        values.push(Box::new(v));
    }
    if let Some(v) = patch.follow_up_note {
        sets.push("follow_up_note = ?");
        values.push(Box::new(v));
    }
    if let Some(v) = patch.pinned {
        sets.push("pinned = ?");
        values.push(Box::new(if v { 1i64 } else { 0 }));
    }
    if let Some(v) = patch.status {
        sets.push("status = ?");
        values.push(Box::new(v));
        // promote a note to a task when a status is assigned
        sets.push("kind = CASE WHEN kind = 'note' THEN 'task' ELSE kind END");
    }
    if let Some(archived) = patch.archived {
        if archived {
            sets.push("archived_at = ?");
            values.push(Box::new(now_ms()));
        } else {
            sets.push("archived_at = NULL");
        }
    }

    if sets.is_empty() {
        let sql = format!("SELECT {} FROM items WHERE id = ?1", SELECT_COLS);
        return Ok(conn.query_row(&sql, params![id], row_to_item)?);
    }

    sets.push("updated_at = ?");
    values.push(Box::new(now_ms()));
    values.push(Box::new(id));

    let sql = format!(
        "UPDATE items SET {} WHERE id = ?",
        sets.join(", ")
    );
    // fix placeholder: we used ? not ?N; rusqlite supports ? repeated? use ?1? simpler: replace trailing ? with ?{}? 
    // Actually rusqlite supports unnamed ? placeholders sequentially. Fine.
    let params: Vec<&dyn rusqlite::ToSql> = values.iter().map(|b| b.as_ref()).collect();
    conn.execute(&sql, params.as_slice())?;

    if let Some(snapshot) = before_json {
        let _ = conn.execute(
            "INSERT INTO item_events (item_id, kind, from_value, to_value, body, at) \
             VALUES (?1, 'note', 'edited', 'edited', ?2, ?3)",
            params![id, snapshot, now_ms()],
        );
    }

    let sql = format!("SELECT {} FROM items WHERE id = ?1", SELECT_COLS);
    Ok(conn.query_row(&sql, params![id], row_to_item)?)
}

#[tauri::command]
pub fn set_item_status(db: State<'_, Db>, id: i64, status: String) -> Result<Item, AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    // promote note -> task if needed
    let kind: String = conn.query_row("SELECT kind FROM items WHERE id = ?1", params![id], |r| r.get(0))?;
    let now = now_ms();
    if kind == "note" {
        conn.execute(
            "UPDATE items SET kind='task', status=?1, updated_at=?2 WHERE id=?3",
            params![status, now, id],
        )?;
    } else {
        conn.execute(
            "UPDATE items SET status=?1, updated_at=?2 WHERE id=?3",
            params![status, now, id],
        )?;
    }
    if status == "done" {
        conn.execute(
            "UPDATE items SET completed_at=?1, follow_up_on=NULL WHERE id=?2",
            params![now, id],
        )?;
    } else {
        conn.execute("UPDATE items SET completed_at=NULL WHERE id=?1", params![id])?;
    }
    let sql = format!("SELECT {} FROM items WHERE id = ?1", SELECT_COLS);
    Ok(conn.query_row(&sql, params![id], row_to_item)?)
}

#[tauri::command]
pub fn complete_item(db: State<'_, Db>, id: i64) -> Result<Item, AppError> {
    set_item_status(db, id, "done".to_string())
}

#[tauri::command]
pub fn reopen_item(db: State<'_, Db>, id: i64) -> Result<Item, AppError> {
    set_item_status(db, id, "todo".to_string())
}

#[tauri::command]
pub fn pin_item(db: State<'_, Db>, id: i64, pinned: bool) -> Result<Item, AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    conn.execute(
        "UPDATE items SET pinned=?1, updated_at=?2 WHERE id=?3",
        params![if pinned { 1 } else { 0 }, now_ms(), id],
    )?;
    let sql = format!("SELECT {} FROM items WHERE id = ?1", SELECT_COLS);
    Ok(conn.query_row(&sql, params![id], row_to_item)?)
}

#[tauri::command]
pub fn archive_item(db: State<'_, Db>, id: i64) -> Result<Item, AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    let now = now_ms();
    conn.execute(
        "UPDATE items SET archived_at=?1, updated_at=?2 WHERE id=?3",
        params![now, now, id],
    )?;
    let sql = format!("SELECT {} FROM items WHERE id = ?1", SELECT_COLS);
    Ok(conn.query_row(&sql, params![id], row_to_item)?)
}

#[tauri::command]
pub fn delete_item(db: State<'_, Db>, id: i64) -> Result<(), AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    conn.execute("DELETE FROM items WHERE id = ?1", params![id])?;
    Ok(())
}

#[tauri::command]
pub fn reorder_item(
    db: State<'_, Db>,
    id: i64,
    _status: Option<String>,
    before_id: Option<i64>,
) -> Result<(), AppError> {
    let conn = db.0.lock().map_err(|e| AppError {
        code: "lock".into(),
        message: e.to_string(),
    })?;
    // Simple: recompute sort_order as midpoint between neighbors. For M1 just append.
    let new_order: f64 = match before_id {
        Some(bid) => {
            let bo: f64 = conn
                .query_row("SELECT sort_order FROM items WHERE id=?1", params![bid], |r| r.get(0))
                .unwrap_or(0.0);
            bo - 1.0
        }
        None => {
            let maxo: Option<f64> = conn
                .query_row("SELECT MAX(sort_order) FROM items", [], |r| r.get(0))
                .ok();
            maxo.unwrap_or(0.0) + 1.0
        }
    };
    conn.execute(
        "UPDATE items SET sort_order=?1, updated_at=?2 WHERE id=?3",
        params![new_order, now_ms(), id],
    )?;
    Ok(())
}