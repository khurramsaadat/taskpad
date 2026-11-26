use crate::db::Db;
use crate::models::AppError;
use rusqlite::params;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use tauri::{Manager, State};

#[derive(Serialize, Deserialize)]
struct ExportBundle {
    version: i64,
    exported_at: i64,
    items: Vec<Value>,
    checklists: Vec<Value>,
    tags: Vec<Value>,
    item_tags: Vec<(i64, i64)>,
    templates: Vec<Value>,
    settings: Vec<(String, String)>,
}

fn row_to_obj(cols: &[&str], row: &rusqlite::Row<'_>) -> Result<Value, rusqlite::Error> {
    let mut m = serde_json::Map::new();
    for (i, c) in cols.iter().enumerate() {
        let v: rusqlite::types::Value = row.get(i)?;
        m.insert(c.to_string(), sqlite_value_to_json(v));
    }
    Ok(Value::Object(m))
}

fn sqlite_value_to_json(v: rusqlite::types::Value) -> Value {
    match v {
        rusqlite::types::Value::Null => Value::Null,
        rusqlite::types::Value::Integer(i) => Value::Number(i.into()),
        rusqlite::types::Value::Real(f) => serde_json::Number::from_f64(f)
            .map(Value::Number)
            .unwrap_or(Value::Null),
        rusqlite::types::Value::Text(s) => Value::String(s),
        rusqlite::types::Value::Blob(b) => {
            Value::String(base64::Engine::encode(&base64::engine::general_purpose::STANDARD, b))
        }
    }
}

fn json_to_sql(v: Value) -> Box<dyn rusqlite::ToSql> {
    match v {
        Value::Null => Box::new(Option::<String>::None),
        Value::Bool(b) => Box::new(if b { 1i64 } else { 0 }),
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                Box::new(i)
            } else {
                Box::new(n.as_f64().unwrap_or(0.0))
            }
        }
        Value::String(s) => Box::new(s),
        other => Box::new(other.to_string()),
    }
}

fn export_bundle(conn: &rusqlite::Connection) -> Result<ExportBundle, AppError> {
    let item_cols = [
        "id", "kind", "title", "body", "status", "stage", "waiting_on", "location", "priority",
        "due_on", "follow_up_on", "follow_up_note", "notified_on", "pinned", "drawing",
        "color", "body_html",
        "completed_at", "archived_at", "template_id", "occurrence_on", "sort_order", "created_at",
        "updated_at",
    ];
    let mut items = Vec::new();
    {
        let sql = format!("SELECT {} FROM items", item_cols.join(","));
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([], |r| row_to_obj(&item_cols, r))?;
        for r in rows {
            items.push(r?);
        }
    }

    let cl_cols = ["id", "item_id", "title", "done", "sort_order"];
    let mut checklists = Vec::new();
    {
        let sql = format!("SELECT {} FROM checklist_items", cl_cols.join(","));
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([], |r| row_to_obj(&cl_cols, r))?;
        for r in rows {
            checklists.push(r?);
        }
    }

    let tag_cols = ["id", "name", "color"];
    let mut tags = Vec::new();
    {
        let sql = format!("SELECT {} FROM tags", tag_cols.join(","));
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([], |r| row_to_obj(&tag_cols, r))?;
        for r in rows {
            tags.push(r?);
        }
    }

    let mut item_tags = Vec::new();
    {
        let mut stmt = conn.prepare("SELECT item_id, tag_id FROM item_tags")?;
        let rows = stmt.query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))?;
        for r in rows {
            item_tags.push(r?);
        }
    }

    let tmpl_cols = [
        "id", "title", "body", "repeat_kind", "repeat_n", "weekday_mask", "due_time", "active",
        "last_generated_on", "created_at",
    ];
    let mut templates = Vec::new();
    {
        let sql = format!("SELECT {} FROM templates", tmpl_cols.join(","));
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt.query_map([], |r| row_to_obj(&tmpl_cols, r))?;
        for r in rows {
            templates.push(r?);
        }
    }

    let mut settings = Vec::new();
    {
        let mut stmt = conn.prepare("SELECT key, value FROM settings")?;
        let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        for r in rows {
            settings.push(r?);
        }
    }

    Ok(ExportBundle {
        version: 1,
        exported_at: chrono::Utc::now().timestamp_millis(),
        items,
        checklists,
        tags,
        item_tags,
        templates,
        settings,
    })
}

#[tauri::command]
pub fn export_json(db: State<'_, Db>, path: String) -> Result<usize, AppError> {
    let conn = db.0.lock().map_err(|e| AppError { code: "lock".into(), message: e.to_string() })?;
    let bundle = export_bundle(&conn)?;
    let json = serde_json::to_string_pretty(&bundle).map_err(|e| AppError { code: "serialize".into(), message: e.to_string() })?;
    if let Some(parent) = std::path::Path::new(&path).parent() {
        let _ = fs::create_dir_all(parent);
    }
    fs::write(&path, json).map_err(|e| AppError { code: "io".into(), message: e.to_string() })?;
    Ok(bundle.items.len())
}

#[tauri::command]
pub fn import_json(db: State<'_, Db>, path: String, mode: String) -> Result<usize, AppError> {
    let raw = fs::read_to_string(&path).map_err(|e| AppError { code: "io".into(), message: e.to_string() })?;
    let bundle: ExportBundle = serde_json::from_str(&raw).map_err(|e| AppError { code: "parse".into(), message: e.to_string() })?;

    let conn = db.0.lock().map_err(|e| AppError { code: "lock".into(), message: e.to_string() })?;
    if mode == "replace" {
        conn.execute_batch(
            "DELETE FROM item_tags; DELETE FROM checklist_items; DELETE FROM items; \
             DELETE FROM tags; DELETE FROM templates; DELETE FROM settings;",
        )?;
    }

    for t in &bundle.tags {
        let name = t.get("name").and_then(|v| v.as_str()).unwrap_or("");
        let color = t.get("color").and_then(|v| v.as_str());
        if !name.is_empty() {
            conn.execute(
                "INSERT OR IGNORE INTO tags (id, name, color) VALUES (?1, ?2, ?3)",
                params![t.get("id").and_then(|v| v.as_i64()), name, color],
            )?;
        }
    }

    let item_cols = [
        "id", "kind", "title", "body", "status", "stage", "waiting_on", "location", "priority",
        "due_on", "follow_up_on", "follow_up_note", "notified_on", "pinned", "drawing",
        "color", "body_html",
        "completed_at", "archived_at", "template_id", "occurrence_on", "sort_order", "created_at",
        "updated_at",
    ];
    let mut count = 0usize;
    for it in &bundle.items {
        let placeholders: String = (1..=item_cols.len()).map(|i| format!("?{}", i)).collect::<Vec<_>>().join(",");
        let sql = format!("INSERT OR REPLACE INTO items ({}) VALUES ({})", item_cols.join(","), placeholders);
        let vals: Vec<Box<dyn rusqlite::ToSql>> = item_cols
            .iter()
            .map(|col| json_to_sql(it.get(*col).cloned().unwrap_or(Value::Null)))
            .collect();
        let params: Vec<&dyn rusqlite::ToSql> = vals.iter().map(|b| b.as_ref()).collect();
        conn.execute(&sql, params.as_slice())?;
        count += 1;
    }

    let cl_cols = ["id", "item_id", "title", "done", "sort_order"];
    for c in &bundle.checklists {
        let placeholders = (1..=cl_cols.len()).map(|i| format!("?{}", i)).collect::<Vec<_>>().join(",");
        let sql = format!("INSERT OR REPLACE INTO checklist_items ({}) VALUES ({})", cl_cols.join(","), placeholders);
        let vals: Vec<Box<dyn rusqlite::ToSql>> = cl_cols
            .iter()
            .map(|col| json_to_sql(c.get(*col).cloned().unwrap_or(Value::Null)))
            .collect();
        let params: Vec<&dyn rusqlite::ToSql> = vals.iter().map(|b| b.as_ref()).collect();
        let _ = conn.execute(&sql, params.as_slice());
    }

    for (item_id, tag_id) in &bundle.item_tags {
        let _ = conn.execute(
            "INSERT OR IGNORE INTO item_tags (item_id, tag_id) VALUES (?1, ?2)",
            params![item_id, tag_id],
        );
    }

    let tmpl_cols = [
        "id", "title", "body", "repeat_kind", "repeat_n", "weekday_mask", "due_time", "active",
        "last_generated_on", "created_at",
    ];
    for t in &bundle.templates {
        let placeholders = (1..=tmpl_cols.len()).map(|i| format!("?{}", i)).collect::<Vec<_>>().join(",");
        let sql = format!("INSERT OR REPLACE INTO templates ({}) VALUES ({})", tmpl_cols.join(","), placeholders);
        let vals: Vec<Box<dyn rusqlite::ToSql>> = tmpl_cols
            .iter()
            .map(|col| json_to_sql(t.get(*col).cloned().unwrap_or(Value::Null)))
            .collect();
        let params: Vec<&dyn rusqlite::ToSql> = vals.iter().map(|b| b.as_ref()).collect();
        let _ = conn.execute(&sql, params.as_slice());
    }

    for (k, v) in &bundle.settings {
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)",
            params![k, v],
        )?;
    }

    Ok(count)
}

#[tauri::command]
pub fn backup_now(app: tauri::AppHandle, db: State<'_, Db>) -> Result<String, AppError> {
    let conn = db.0.lock().map_err(|e| AppError { code: "lock".into(), message: e.to_string() })?;
    let base = app.path().app_data_dir().map_err(|e| AppError { code: "path".into(), message: e.to_string() })?;
    let dir = base.join("backups");
    fs::create_dir_all(&dir).map_err(|e| AppError { code: "io".into(), message: e.to_string() })?;
    let stamp = chrono::Local::now().format("%Y-%m-%d-%H%M").to_string();
    let path = dir.join(format!("data-{}.db", stamp));
    let sql = format!("VACUUM INTO '{}'", path.display().to_string().replace('\'', "''"));
    conn.execute_batch(&sql).map_err(|e| AppError { code: "db".into(), message: e.to_string() })?;
    // keep last 10
    let mut entries: Vec<_> = fs::read_dir(&dir)
        .map_err(|e| AppError { code: "io".into(), message: e.to_string() })?
        .filter_map(|e| e.ok())
        .filter(|e| e.path().extension().map(|x| x == "db").unwrap_or(false))
        .collect();
    entries.sort_by_key(|e| e.file_name());
    while entries.len() > 10 {
        if let Some(old) = entries.first() {
            let _ = fs::remove_file(old.path());
        }
        entries.remove(0);
    }
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub fn open_data_folder(app: tauri::AppHandle) -> Result<(), AppError> {
    let dir = app.path().app_data_dir().map_err(|e| AppError { code: "path".into(), message: e.to_string() })?;
    tauri_plugin_opener::open_path(dir, None::<&str>)
        .map_err(|e| AppError { code: "open".into(), message: e.to_string() })?;
    Ok(())
}